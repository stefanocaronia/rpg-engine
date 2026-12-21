// A drawing's CSS, read by a tokenizer of our own as CSS Syntax reads it, escapes and comments included, held to what a drawing may use, then written
// again from what was read: the page gets exactly what was checked, never a text two parsers could read apart.
import { cssAtRules, cssFunctions, cssProperties, outwardPseudos } from "./names.ts";

/** CSS as checked and written again; or what keeps it from being used, each a line. */
export type CssReading = { css: string; } | { problems: string[]; };

/** A style sheet, a <style>'s text: its rules checked and written again. */
export function readSheet(text: string): CssReading
{
    return reading(() => {
        const parser = new Parser(tokens(text));
        return parser.rules(false).map(writeRule).join("\n");
    });
}

/** A style attribute's declarations, checked and written again as the inside of a rule. */
export function readDeclarations(text: string): CssReading
{
    return reading(() => {
        const parser = new Parser(tokens(text));
        const declarations = parser.declarations(true);
        return declarations.map(writeDeclaration).join(" ");
    });
}

/** What keeps an attribute's value, read as a CSS value, from being used, as fill="url(#shade)": undefined when it may be. */
export function valueProblem(text: string): string | undefined
{
    const read = reading(() => {
        checkValue(tokens(text));
        return "";
    });
    return "problems" in read ? read.problems[0] : undefined;
}

type Token =
    | { type: "ws"; }
    | { type: "ident" | "function" | "at" | "hash" | "string" | "url" | "delim"; value: string; }
    | { type: "number" | "percentage"; raw: string; }
    | { type: "dimension"; raw: string; unit: string; }
    | { type: ":" | ";" | "," | "[" | "]" | "(" | ")" | "{" | "}"; };

interface Declaration
{
    name: string;
    value: Token[];
    important: boolean;
}

type Rule = { kind: "style"; prelude: Token[]; declarations: Declaration[]; } | { kind: "at"; name: string; prelude: Token[]; rules: Rule[]; };

class CssProblem extends Error
{
}

function reading(read: () => string): CssReading
{
    try {
        return { css: read() };
    } catch (error) {
        if (error instanceof CssProblem) {
            return { problems: [error.message] };
        }

        throw error;
    }
}

function fail(why: string): never
{
    throw new CssProblem(why);
}

// ---- The tokenizer, as CSS Syntax Level 3 reads text.

const nameStart = /[A-Za-z_\u0080-\u{10FFFF}]/u;
const nameChar = /[\w\-\u0080-\u{10FFFF}]/u;

function tokens(source: string): Token[]
{
    const text = source.replace(/\r\n|[\r\f]/g, "\n").replaceAll("\0", "\uFFFD");
    const read: Token[] = [];
    let at = 0;
    const char = (offset = 0): string => text.charAt(at + offset);
    const validEscape = (offset = 0): boolean => char(offset) === "\\" && char(offset + 1) !== "\n" && at + offset + 1 < text.length;

    const startsIdent = (offset = 0): boolean => {
        if (char(offset) === "-") {
            return nameStart.test(char(offset + 1)) || char(offset + 1) === "-" || validEscape(offset + 1);
        }

        return nameStart.test(char(offset)) || validEscape(offset);
    };

    const startsNumber = (): boolean => /[0-9]/.test(char()) || (char() === "." && /[0-9]/.test(char(1))) || (/[+-]/.test(char()) && (/[0-9]/.test(char(1)) || (char(1) === "." && /[0-9]/.test(char(2)))));

    const escape = (): string => {
        at++;
        const hex = /^[0-9a-fA-F]{1,6}/.exec(text.slice(at, at + 6))?.[0];

        if (hex === undefined) {
            const one = String.fromCodePoint(text.codePointAt(at) ?? 0xfffd);
            at += one.length;
            return one;
        }

        at += hex.length;

        if (/[ \t\n]/.test(char())) {
            at++;
        }

        const code = Number.parseInt(hex, 16);
        return code === 0 || (code >= 0xd800 && code <= 0xdfff) || code > 0x10ffff ? "\uFFFD" : String.fromCodePoint(code);
    };

    const name = (): string => {
        let value = "";

        for (;;) {
            if (validEscape()) {
                value += escape();
            } else if (at < text.length && nameChar.test(String.fromCodePoint(text.codePointAt(at) ?? 0))) {
                const one = String.fromCodePoint(text.codePointAt(at) ?? 0);
                value += one;
                at += one.length;
            } else {
                return value;
            }
        }
    };

    const string = (quote: string): string => {
        let value = "";
        at++;

        for (;;) {
            if (at >= text.length) {
                return value;
            }

            const one = char();

            if (one === quote) {
                at++;
                return value;
            }

            if (one === "\n") {
                fail("a string is not closed on its line; close its quote");
            }

            if (one === "\\") {
                if (char(1) === "\n") {
                    at += 2;
                } else if (at + 1 >= text.length) {
                    at++;
                } else {
                    value += escape();
                }
            } else {
                value += one;
                at++;
            }
        }
    };

    const url = (): string => {
        let value = "";

        while (/[ \t\n]/.test(char())) {
            at++;
        }

        for (;;) {
            if (at >= text.length || char() === ")") {
                at++;
                return value;
            }

            if (/[ \t\n]/.test(char())) {
                while (/[ \t\n]/.test(char())) {
                    at++;
                }

                if (char() !== ")" && at < text.length) {
                    fail("url() holds a space; a drawing's url() names an element of its own, as url(#shade)");
                }

                continue;
            }

            if (/["'(]/.test(char()) || /[\u0000-\u0008\u000B\u000E-\u001F\u007F]/.test(char())) {
                fail("url() holds a character it cannot; a drawing's url() names an element of its own, as url(#shade)");
            }

            if (char() === "\\") {
                if (!validEscape()) {
                    fail("url() holds a stray backslash");
                }

                value += escape();
            } else {
                value += char();
                at++;
            }
        }
    };

    const numeric = (): Token => {
        const raw = /^[+-]?([0-9]*\.[0-9]+|[0-9]+)([eE][+-]?[0-9]+)?/.exec(text.slice(at))?.[0] ?? "";
        at += raw.length;

        if (startsIdent()) {
            return { type: "dimension", raw, unit: name() };
        }

        if (char() === "%") {
            at++;
            return { type: "percentage", raw };
        }

        return { type: "number", raw };
    };

    const identLike = (): Token => {
        const value = name();

        if (char() !== "(") {
            return { type: "ident", value };
        }

        at++;

        if (value.toLowerCase() === "url") {
            const after = /^[ \t\n]*/.exec(text.slice(at))?.[0].length ?? 0;

            if (!/["']/.test(char(after))) {
                return { type: "url", value: url() };
            }
        }

        return { type: "function", value };
    };

    while (at < text.length) {
        const one = char();

        if (text.startsWith("/*", at)) {
            const end = text.indexOf("*/", at + 2);
            at = end < 0 ? text.length : end + 2;
        } else if (/[ \t\n]/.test(one)) {
            while (/[ \t\n]/.test(char())) {
                at++;
            }

            read.push({ type: "ws" });
        } else if (one === '"' || one === "'") {
            read.push({ type: "string", value: string(one) });
        } else if (one === "#") {
            if (nameChar.test(char(1)) || validEscape(1)) {
                at++;
                read.push({ type: "hash", value: name() });
            } else {
                at++;
                read.push({ type: "delim", value: "#" });
            }
        } else if (startsNumber()) {
            read.push(numeric());
        } else if (text.startsWith("<!--", at) || text.startsWith("-->", at)) {
            fail("<!-- and --> have no place in a drawing's CSS; take them out");
        } else if (startsIdent()) {
            read.push(identLike());
        } else if (one === "@") {
            at++;

            if (!startsIdent()) {
                read.push({ type: "delim", value: "@" });
            } else {
                read.push({ type: "at", value: name() });
            }
        } else if (one === "\\") {
            fail("a stray backslash stands in the CSS; take it out");
        } else if (":;,[](){}".includes(one)) {
            at++;
            read.push({ type: one as ":" });
        } else {
            const whole = String.fromCodePoint(text.codePointAt(at) ?? 0);
            at += whole.length;
            read.push({ type: "delim", value: whole });
        }
    }

    return read;
}

// ---- The parser: rules, at-rules and declarations, each checked against what a drawing may use.

class Parser
{
    private at = 0;
    private readonly read: Token[];

    constructor(read: Token[])
    {
        this.read = read;
    }

    /** Rules until the end, or until a } when `inBlock`; a keyframes block holds keyframes, whose preludes are from, to and percentages. */
    rules(inBlock: boolean): Rule[]
    {
        const rules: Rule[] = [];

        for (;;) {
            this.skipSpaces();
            const next = this.read[this.at];

            if (next === undefined) {
                if (inBlock) {
                    fail("a { is never closed with its }");
                }

                return rules;
            }

            if (next.type === "}") {
                if (!inBlock) {
                    fail("a } closes nothing; take it out");
                }

                this.at++;
                return rules;
            }

            rules.push(next.type === "at" ? this.atRule(next.value) : this.styleRule());
        }
    }

    /** Declarations until a } or, for a style attribute, the end. */
    declarations(attribute: boolean): Declaration[]
    {
        const declarations: Declaration[] = [];

        for (;;) {
            while (this.read[this.at]?.type === "ws" || this.read[this.at]?.type === ";") {
                this.at++;
            }

            const next = this.read[this.at];

            if (next === undefined) {
                if (!attribute) {
                    fail("a { is never closed with its }");
                }

                return declarations;
            }

            if (next.type === "}") {
                if (attribute) {
                    fail("a } stands in a style attribute; write its declarations alone, as fill: red; opacity: 0.5");
                }

                this.at++;
                return declarations;
            }

            declarations.push(this.declaration());
        }
    }

    private atRule(name: string): Rule
    {
        const lower = name.toLowerCase();

        if (!cssAtRules.has(lower)) {
            fail(`@${name} is not allowed in a drawing's CSS; it may hold @keyframes, @media and @supports, never what loads a file or a font`);
        }

        this.at++;
        const prelude = this.until("{");
        checkValue(prelude, true);
        this.at++;
        const rules = lower.endsWith("keyframes") ? this.keyframes() : this.rules(true);
        return { kind: "at", name: lower, prelude, rules };
    }

    private keyframes(): Rule[]
    {
        const frames: Rule[] = [];

        for (;;) {
            this.skipSpaces();
            const next = this.read[this.at];

            if (next === undefined) {
                fail("a @keyframes block is never closed with its }");
            }

            if (next.type === "}") {
                this.at++;
                return frames;
            }

            frames.push(this.styleRule());
        }
    }

    private styleRule(): Rule
    {
        const prelude = this.until("{");

        if (prelude.every((token) => token.type === "ws")) {
            fail("a rule has no selector before its {");
        }

        checkValue(prelude, true);
        this.at++;
        return { kind: "style", prelude, declarations: this.declarations(false) };
    }

    private declaration(): Declaration
    {
        const named = this.read[this.at];

        if (named?.type !== "ident") {
            fail("a rule holds something other than declarations, such as a rule inside a rule; write property: value; alone");
        }

        this.at++;
        this.skipSpaces();

        if (this.read[this.at]?.type !== ":") {
            const rest = this.read.slice(this.at).findIndex((token) => token.type === ";" || token.type === "}" || token.type === "{");

            if (this.read[this.at + rest]?.type === "{") {
                fail("a rule holds something other than declarations, such as a rule inside a rule; write property: value; alone");
            }

            fail(`${named.value} has no : after it; write ${named.value}: value`);
        }

        this.at++;
        const value = this.until(";", "}");
        const meaningful = value.filter((token) => token.type !== "ws");
        const last = meaningful.at(-1);
        const bang = meaningful.at(-2);
        const important = last?.type === "ident" && last.value.toLowerCase() === "important" && bang?.type === "delim" && bang.value === "!";
        const kept = important ? value.slice(0, value.lastIndexOf(bang)) : value;
        const name = named.value.startsWith("--") ? named.value : named.value.toLowerCase();

        if (!name.startsWith("--") && !cssProperties.has(name)) {
            fail(`${named.value} is not a property a drawing's CSS may set; it sets its own shapes and their motion, as fill, stroke, transform, opacity and animation`);
        }

        checkValue(kept);
        return { name, value: kept, important };
    }

    /** The tokens until one of `ends` at the outer level, which stays to be read; refused at the end of the text, unless a ; or a } may end it there. */
    private until(...ends: Token["type"][]): Token[]
    {
        const taken: Token[] = [];
        const open: Token["type"][] = [];

        for (;;) {
            const next = this.read[this.at];

            if (next === undefined) {
                if (open.length === 0 && ends.includes(";")) {
                    return taken;
                }

                fail(open.length > 0 ? "a ( or a [ is never closed" : "a rule has no { after its selector");
            }

            if (open.length === 0 && ends.includes(next.type)) {
                return taken;
            }

            if (next.type === "{" || (next.type === "}" && open.length > 0)) {
                fail("a { or a } stands where it cannot; check the braces");
            }

            if (next.type === "}" || (next.type === ";" && !ends.includes(";"))) {
                fail("a selector is cut short; give each rule its { declarations }");
            }

            if (next.type === "function" || next.type === "(") {
                open.push(")");
            } else if (next.type === "[") {
                open.push("]");
            } else if (next.type === ")" || next.type === "]") {
                if (open.pop() !== next.type) {
                    fail(`a ${next.type} closes nothing`);
                }
            }

            taken.push(next);
            this.at++;
        }
    }

    private skipSpaces(): void
    {
        while (this.read[this.at]?.type === "ws") {
            this.at++;
        }
    }
}

/** Refuses what a value or a selector may not hold: a function not on the list, a url() that is not url(#id), an at-keyword, a pseudo-class that reaches out. */
function checkValue(value: Token[], selector = false): void
{
    value.forEach((token, index) => {
        const before = value[index - 1];

        if (selector && before?.type === ":" && (token.type === "ident" || token.type === "function") && outwardPseudos.has(token.value.toLowerCase())) {
            fail(`:${token.value} reaches the page outside the drawing; a drawing's CSS styles the drawing alone`);
        }

        if (token.type === "url") {
            checkUrl(token.value);
        } else if (token.type === "function") {
            const name = token.value.toLowerCase();

            if (name === "url") {
                const inside = value.slice(index + 1, value.findIndex((one, at) => at > index && one.type === ")")).filter((one) => one.type !== "ws");

                if (inside.length !== 1 || inside[0].type !== "string") {
                    fail("url() names an element of the drawing, as url(#shade)");
                }

                checkUrl((inside[0] as { value: string; }).value);
            } else if (!cssFunctions.has(name)) {
                fail(`${token.value}() is not a function a drawing may call; it may use colours, var(), calc(), transforms, gradients, filters and url(#id)`);
            }
        } else if (token.type === "at") {
            fail(`@${token.value} cannot stand inside a rule`);
        } else if (token.type === "{" || token.type === "}") {
            fail("a { or a } stands inside a value");
        }
    });
}

function checkUrl(address: string): void
{
    if (!/^#[A-Za-z0-9_][\w.-]*$/.test(address)) {
        fail(`url(${address}) is refused: a drawing's url() names an element of its own, as url(#shade), never a file or the web`);
    }
}

// ---- Writing what was read, so that the page reads it as it was checked.

function writeRule(rule: Rule): string
{
    if (rule.kind === "at") {
        const prelude = writeTokens(rule.prelude).trim();
        return `@${rule.name}${prelude === "" ? "" : ` ${prelude}`} {\n${rule.rules.map(writeRule).join("\n")}\n}`;
    }

    return `${writeTokens(rule.prelude).trim()} { ${rule.declarations.map(writeDeclaration).join(" ")} }`;
}

function writeDeclaration(declaration: Declaration): string
{
    return `${writeIdent(declaration.name)}: ${writeTokens(declaration.value).trim()}${declaration.important ? " !important" : ""};`;
}

function writeTokens(read: Token[]): string
{
    let written = "";
    let before: Token | undefined;

    for (const token of read) {
        written += `${before !== undefined && apart(before, token) ? "/**/" : ""}${writeToken(token)}`;
        before = token;
    }

    return written;
}

function writeToken(token: Token): string
{
    switch (token.type) {
        case "ws":
            return " ";
        case "ident":
            return writeIdent(token.value);
        case "function":
            return `${writeIdent(token.value)}(`;
        case "at":
            return `@${writeIdent(token.value)}`;
        case "hash":
            return `#${writeName(token.value)}`;
        case "string":
            return writeString(token.value);
        case "url":
            return `url(${token.value})`;
        case "delim":
            return token.value;
        case "number":
            return token.raw;
        case "percentage":
            return `${token.raw}%`;
        case "dimension":
            return `${token.raw}${/^[eE][+-]?[0-9]/.test(token.unit) ? `\\${token.unit.charCodeAt(0).toString(16)} ${writeName(token.unit.slice(1))}` : writeIdent(token.unit)}`;
        default:
            return token.type;
    }
}

/** Whether two tokens written side by side would read as one: CSS Syntax's table, where a comment keeps them apart. */
function apart(first: Token, second: Token): boolean
{
    const kind = (token: Token): string => (token.type === "delim" ? token.value : token.type);
    const [one, two] = [kind(first), kind(second)];
    const wordy = ["ident", "function", "url", "number", "percentage", "dimension"];

    if (one === "ident") {
        return [...wordy, "-", "("].includes(two);
    }

    if (["at", "hash", "dimension", "#", "-"].includes(one)) {
        return [...wordy, "-"].includes(two);
    }

    if (one === "number") {
        return [...wordy, "%"].includes(two);
    }

    if (one === "@") {
        return ["ident", "function", "url", "-"].includes(two);
    }

    if (one === "." || one === "+") {
        return ["number", "percentage", "dimension"].includes(two);
    }

    return one === "/" && two === "*";
}

/** An identifier written so that it reads back the same: what is not a name's character escaped, and a start that would read as a number. */
function writeIdent(value: string): string
{
    if (value === "-") {
        return "\\-";
    }

    const start = /^-?[0-9]/.test(value) ? (value.startsWith("-") ? 1 : 0) : -1;
    return [...value].map((one, index) => (index === start ? `\\${one.charCodeAt(0).toString(16)} ` : writeChar(one))).join("");
}

function writeName(value: string): string
{
    return [...value].map(writeChar).join("");
}

function writeChar(one: string): string
{
    const code = one.codePointAt(0) ?? 0;
    return /[\w-]/.test(one) || code >= 0x80 ? one : `\\${code.toString(16)} `;
}

function writeString(value: string): string
{
    return `"${[...value].map((one) => (one === '"' || one === "\\" || (one.codePointAt(0) ?? 0) < 0x20 || one === "\u007F" ? `\\${(one.codePointAt(0) ?? 0).toString(16)} ` : one)).join("")}"`;
}
