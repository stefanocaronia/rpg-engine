// A strict reader of XML, our own, for a drawing made by someone else: elements, attributes, text, comments and CDATA, and the XML declaration at the top.
// Anything else, a DOCTYPE, an entity of its own, a processing instruction, a name it does not know how to read, is refused: it fails closed.

/** An element as read: its name as written, its attributes in order, their values with entities read, and what it holds. */
export interface XmlElement
{
    name: string;
    attributes: [string, string][];
    children: XmlNode[];
    line: number;
}

/** Text as read, entities and CDATA read; the line it starts on. */
export interface XmlText
{
    text: string;
    line: number;
}

export type XmlNode = XmlElement | XmlText;

/** What a reading gives: the root element, or what keeps the text from being read, with its line. */
export type XmlReading = { root: XmlElement; } | { problem: string; };

// How deep elements may sit inside each other, and how many there may be: a drawing is never deeper, and the page draws it by recursion.
const deepest = 64;
const most = 20_000;

// A name as XML writes it, in ASCII alone: a prefix, perhaps, then the local name.
const namePattern = /^[A-Za-z_][\w.-]*(:[A-Za-z_][\w.-]*)?/;

const predefined: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" };

/** Reads a drawing's text as XML; a problem, with its line, when it is not XML this reader takes. */
export function readXml(text: string): XmlReading
{
    try {
        return { root: new Reader(text.replace(/^\uFEFF/, "")).document() };
    } catch (error) {
        if (error instanceof XmlProblem) {
            return { problem: error.message };
        }

        throw error;
    }
}

/** Whether a node is an element. */
export function isElement(node: XmlNode): node is XmlElement
{
    return "name" in node;
}

class XmlProblem extends Error
{
}

class Reader
{
    private at = 0;
    private count = 0;
    // The line `at` was on when last asked, and where: lines are counted onward from there, as the reader only moves forward.
    private counted = { at: 0, line: 1 };

    private readonly text: string;

    constructor(text: string)
    {
        this.text = text;
        const bad = /[^\t\n\r\u0020-\uD7FF\uE000-\uFFFD\u{10000}-\u{10FFFF}]/u.exec(text);

        if (bad !== null) {
            this.at = bad.index;
            this.fail(`the character U+${(bad[0].codePointAt(0) ?? 0).toString(16).toUpperCase().padStart(4, "0")} cannot be in XML; save the file again from the drawing program`);
        }
    }

    /** The document: the XML declaration, perhaps, comments and spaces, one root element, then comments and spaces alone. */
    document(): XmlElement
    {
        if (this.text.startsWith("<?xml") && /\s/.test(this.text.charAt(5))) {
            this.declaration();
        }

        this.misc();

        if (!this.text.startsWith("<", this.at) || !namePattern.test(this.text.slice(this.at + 1, this.at + 2))) {
            this.fail("the drawing must start with its <svg> element");
        }

        const root = this.element(1);
        this.misc();

        if (this.at < this.text.length) {
            this.fail("nothing may follow the <svg> element but comments");
        }

        return root;
    }

    private declaration(): void
    {
        const end = this.text.indexOf("?>");

        if (end < 0) {
            this.fail("the XML declaration <?xml ...?> is not closed");
        }

        const encoding = /\bencoding\s*=\s*["']([^"']*)["']/.exec(this.text.slice(0, end))?.[1];

        if (encoding !== undefined && !/^utf-?8$/i.test(encoding)) {
            this.fail(`the drawing is written in ${encoding}; save it as UTF-8`);
        }

        this.at = end + 2;
    }

    /** Spaces and comments; a DOCTYPE or a processing instruction refused. */
    private misc(): void
    {
        for (;;) {
            this.spaces();

            if (this.text.startsWith("<!--", this.at)) {
                this.comment();
            } else if (this.text.startsWith("<!", this.at)) {
                this.fail("a DOCTYPE or an entity declaration is never allowed in a drawing; take it out (a drawing program's export has an option to leave it out)");
            } else if (this.text.startsWith("<?", this.at)) {
                this.fail("a processing instruction <?...?> is never allowed in a drawing but the XML declaration at its top; take it out");
            } else {
                return;
            }
        }
    }

    private element(depth: number): XmlElement
    {
        if (depth > deepest) {
            this.fail(`elements sit more than ${deepest} deep; flatten the groups`);
        }

        if (++this.count > most) {
            this.fail(`the drawing has more than ${most} elements; simplify it`);
        }

        const line = this.line();
        this.at++;
        const name = this.name("an element");
        const attributes: [string, string][] = [];

        for (;;) {
            const spaced = this.spaces();

            if (this.text.startsWith("/>", this.at)) {
                this.at += 2;
                return { name, attributes, children: [], line };
            }

            if (this.text.charAt(this.at) === ">") {
                this.at++;
                break;
            }

            if (!spaced) {
                this.fail(`<${name}> has no space before an attribute, or a character that cannot be there`);
            }

            const attribute = this.name("an attribute");

            if (attributes.some(([given]) => given === attribute)) {
                this.fail(`<${name}> gives ${attribute} twice`);
            }

            attributes.push([attribute, this.attributeValue(name, attribute)]);
        }

        return { name, attributes, children: this.content(name, depth), line };
    }

    private attributeValue(element: string, attribute: string): string
    {
        this.spaces();

        if (this.text.charAt(this.at) !== "=") {
            this.fail(`<${element}> has ${attribute} without a value; write ${attribute}="..."`);
        }

        this.at++;
        this.spaces();
        const quote = this.text.charAt(this.at);

        if (quote !== '"' && quote !== "'") {
            this.fail(`<${element}> has ${attribute} without quotes round its value`);
        }

        const end = this.text.indexOf(quote, this.at + 1);

        if (end < 0) {
            this.fail(`<${element}>'s ${attribute} has no closing quote`);
        }

        const raw = this.text.slice(this.at + 1, end);

        if (raw.includes("<")) {
            this.fail(`<${element}>'s ${attribute} has a < in its value; write &lt;`);
        }

        const value = this.entities(raw.replace(/[\t\n\r]/g, " "));
        this.at = end + 1;
        return value;
    }

    /** What an element holds until its closing tag: elements, text, comments and CDATA. */
    private content(name: string, depth: number): XmlNode[]
    {
        const children: XmlNode[] = [];
        let text = "";
        let textLine = this.line();

        const keepText = (): void => {
            if (text !== "") {
                children.push({ text, line: textLine });
                text = "";
            }
        };

        for (;;) {
            if (this.at >= this.text.length) {
                this.fail(`<${name}> is never closed; add </${name}>`);
            }

            if (this.text.startsWith("</", this.at)) {
                this.at += 2;
                const closing = this.name("a closing tag");
                this.spaces();

                if (closing !== name || this.text.charAt(this.at) !== ">") {
                    this.fail(`</${closing}> closes <${name}>; the tags do not match`);
                }

                this.at++;
                keepText();
                return children;
            }

            if (this.text.startsWith("<!--", this.at)) {
                this.comment();
            } else if (this.text.startsWith("<![CDATA[", this.at)) {
                const end = this.text.indexOf("]]>", this.at);

                if (end < 0) {
                    this.fail("a CDATA section is never closed; add ]]>");
                }

                textLine = text === "" ? this.line() : textLine;
                text += this.text.slice(this.at + 9, end);
                this.at = end + 3;
            } else if (this.text.startsWith("<!", this.at)) {
                this.fail("a DOCTYPE or an entity declaration is never allowed in a drawing; take it out");
            } else if (this.text.startsWith("<?", this.at)) {
                this.fail("a processing instruction <?...?> is never allowed in a drawing; take it out");
            } else if (this.text.charAt(this.at) === "<") {
                keepText();
                children.push(this.element(depth + 1));
                textLine = this.line();
            } else {
                const end = this.text.indexOf("<", this.at);
                const raw = this.text.slice(this.at, end < 0 ? this.text.length : end);

                if (raw.includes("]]>")) {
                    this.fail("]]> cannot stand in text; write ]]&gt;");
                }

                textLine = text === "" ? this.line() : textLine;
                text += this.entities(raw);
                this.at += raw.length;
            }
        }
    }

    private comment(): void
    {
        const end = this.text.indexOf("-->", this.at + 4);

        if (end < 0) {
            this.fail("a comment is never closed; add -->");
        }

        if (this.text.slice(this.at + 4, end).includes("--") || this.text.charAt(end - 1) === "-") {
            this.fail("a comment holds --, which XML refuses; take it out");
        }

        this.at = end + 3;
    }

    /** Text with its references read: the five XML names and numbers alone, each a character XML allows. */
    private entities(raw: string): string
    {
        return raw.replace(/&([^;&\s]*);?/g, (whole: string, name: string) => {
            const number = /^#(x[0-9a-fA-F]{1,6}|[0-9]{1,7})$/.exec(name);

            if (!whole.endsWith(";")) {
                this.fail(`a & stands alone; write &amp;`);
            }

            if (number !== null) {
                const code = number[1].startsWith("x") ? Number.parseInt(number[1].slice(1), 16) : Number.parseInt(number[1], 10);
                const allowed = code === 0x9 || code === 0xa || code === 0xd || (code >= 0x20 && code <= 0xd7ff) || (code >= 0xe000 && code <= 0xfffd) || (code >= 0x10000 && code <= 0x10ffff);

                if (!allowed) {
                    this.fail(`&${name}; is no character XML allows`);
                }

                return String.fromCodePoint(code);
            }

            const known = predefined[name];

            if (known === undefined) {
                this.fail(`&${name}; is no entity a drawing may use; write the character itself, or one of &amp; &lt; &gt; &quot; &apos;`);
            }

            return known as string;
        });
    }

    private name(what: string): string
    {
        const found = namePattern.exec(this.text.slice(this.at, this.at + 200));

        if (found === null) {
            this.fail(`${what} has a name this reader does not take; names are written in ASCII letters, digits, _, - and .`);
        }

        const name = (found as RegExpExecArray)[0];
        this.at += name.length;
        return name;
    }

    /** Skips spaces; whether there were any. */
    private spaces(): boolean
    {
        const from = this.at;

        while (/[ \t\r\n]/.test(this.text.charAt(this.at))) {
            this.at++;
        }

        return this.at > from;
    }

    private line(): number
    {
        const from = this.at < this.counted.at ? { at: 0, line: 1 } : this.counted;
        let line = from.line;

        for (let index = this.text.indexOf("\n", from.at); index >= 0 && index < this.at; index = this.text.indexOf("\n", index + 1)) {
            line++;
        }

        this.counted = { at: this.at, line };
        return line;
    }

    private fail(why: string): never
    {
        throw new XmlProblem(`line ${this.line()}: ${why}`);
    }
}
