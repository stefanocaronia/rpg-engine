// A page's text as the player may read it, from its markdown (D-275): headings, paragraphs, lists, quotes, a secret discovered as a note of its own, bold and
// italics, links as their names, or as links where the page reading it says where they lead. Never HTML: every piece is text, so nothing in a page can run in
// the dashboard. A place may draw parts of a line its own way, as the chat the marks its master writes in brackets.
import { type ComponentChildren, Fragment } from "preact";
import { writing } from "../kind.ts";
import { foldedText, listText, t } from "../text.ts";
import { linkedName } from "../world/known.ts";

/** Where a link of the text leads: the address of the page it names, or nothing, and the link stays its words. */
export type LinkTo = (name: string) => string | undefined;

/** Who of the player characters found out a secret, by the title the text gives it, when not all of them did (VIEW-12); none when they all did. */
export type SecretKnowers = (title: string) => string[] | undefined;

/**
 * What a place draws of its own within a line: the line's words in pieces, each words for the text to go on reading, or what the place draws in their
 * stead. Bold or italics around one drawn piece alone are left out, but around one `emphasized`.
 */
export type OwnParts = (words: string) => (string | { drawn: ComponentChildren; emphasized?: true; })[];

/**
 * What a place that is no page of the dashboard draws of a text its own way, as a print: a link with its words, the page's map where its block stands, a
 * secret's box. What it leaves out is drawn as everywhere: a map is not, as the Scene draws it.
 */
export interface TextPieces
{
    link?(target: string, words: string): ComponentChildren;
    map?(): ComponentChildren;
    secret?(title: string, body: ComponentChildren): ComponentChildren;
}

/**
 * A text; with `lines`, a paragraph keeps its line breaks, as words written line by line in a chat: a page's own are joined, as markdown reads them. With
 * `own`, what the place draws its own way within the lines; with `pieces`, whole parts of the text.
 */
export function Markdown(
    { text, link, secretKnowers, lines = false, own, pieces }: { text: string; link?: LinkTo; secretKnowers?: SecretKnowers | undefined; lines?: boolean; own?: OwnParts | undefined; pieces?: TextPieces | undefined; },
)
{
    return <div class="markdown">{blocks(text, { link, own, pieces }, true, secretKnowers, lines).map((block, index) => <Fragment key={index}>{block}</Fragment>)}</div>;
}

/** A line of a page that is not a whole text, as a value of its fields: its links and its bold and italics, as the text reads them. */
export function InlineText({ text, link, own, pieces }: { text: string; link?: LinkTo | undefined; own?: OwnParts | undefined; pieces?: TextPieces | undefined; })
{
    return <>{inline(text, { link, own, pieces })}</>;
}

/** Who found out each secret, from what the view gives of a page: its secrets that only some of the player characters discovered; none when it gives none. */
export function knowersOf(knownBy: { secret: string; who: string[]; }[] | undefined): SecretKnowers | undefined
{
    return knownBy === undefined || knownBy.length === 0 ? undefined : (title) => knownBy.find((one) => foldedText(one.secret.trim()) === foldedText(title))?.who;
}

/**
 * The first line of a page's text that is not a heading nor in a fenced block, as plain words: what a closed card shows of it. A line that opens a list with
 * its colon goes on with the next.
 */
export function plainLine(text: string): string | undefined
{
    let fenced = false;
    const lines = text.split("\n");
    const at = lines.findIndex((candidate) => {
        if (fenced ? fenceEnd.test(candidate) : fenceStart.test(candidate)) {
            fenced = !fenced;
            return false;
        }

        return !fenced && candidate.trim() !== "" && !/^\s*#/.test(candidate);
    });

    if (at < 0) {
        return undefined;
    }

    const line = lines[at];
    // A quote's words, a secret's with its word, as the text reads them.
    const quoted = quoteLine.exec(line)?.[1];
    const words = quoted === undefined ? line.replace(/^\s*[-*]\s+/, "") : quoted.replace(secretStart, (_, title: string) => secretWords(title.trim()));
    const plain = linkWords(words).replace(/[*_]/g, "").trim();
    const next = plain.endsWith(":") ? plainLine(lines.slice(at + 1).join("\n")) : undefined;
    return next === undefined ? plain : `${plain} ${next}`;
}

// A fenced block opens on a line of its own, with its language, and closes on a line of its own; one left open runs to the text's end.
const fenceStart = /^\s*```\s*([\w-]*)\s*$/;
const fenceEnd = /^\s*```\s*$/;
// A quote, as the engine reads a secret (VIEW-3): at most three spaces before its mark.
const quoteLine = /^[ \t]{0,3}>[ \t]?(.*)$/;
const secretStart = /^[ \t]*\[!secret\][-+]?[ \t]*(.*)$/i;
// A picture embedded in a page, which the text does not show.
const pictureFile = /\.(?:png|jpe?g|gif|webp|avif|bmp|svg)$/i;

// A row of a table, a line between two bars; the row of dashes under its header, which makes a table of them.
const tableRow = /^\s*\|.*\|\s*$/;
const tableDivider = /^\s*\|(?:\s*:?-+:?\s*\|)+\s*$/;

/** How a place draws the lines of a text: where its links lead, what it draws its own way within them and of the whole. */
interface Drawn
{
    link?: LinkTo | undefined;
    own?: OwnParts | undefined;
    pieces?: TextPieces | undefined;
}

/** The blocks of a text; `outer` for the text itself, where alone a quote may be a secret, as for the engine. */
function blocks(text: string, as: Drawn, outer: boolean, knowers?: SecretKnowers, lines = false): ComponentChildren[]
{
    const all = text.split("\n");
    const shown: ComponentChildren[] = [];
    let paragraph: string[] = [];
    // A list, with its first number when its items are numbered; a table's rows as written.
    let list: string[] = [];
    let first: number | undefined;
    let table: string[] = [];
    let quote: string[] = [];
    // A fenced block, its language and lines until it closes. A heading waits for what it heads: one with nothing under it is left out.
    let fence: { language: string; lines: string[]; } | undefined;
    let headings: { level: number; shown: ComponentChildren; }[] = [];

    const show = (block: ComponentChildren): void => {
        shown.push(...headings.map((one) => one.shown), block);
        headings = [];
    };

    const close = (): void => {
        if (paragraph.length > 0) {
            show(<p dir="auto" class={lines ? "md-lines" : undefined}>{inline(paragraph.map((line) => line.trim()).join(lines ? "\n" : " "), as)}</p>);
        }

        if (list.length > 0) {
            const items = list.map((item, index) => <ListItem key={index} text={item} as={as} />);
            show(first === undefined ? <ul>{items}</ul> : <ol start={first}>{items}</ol>);
        }

        if (table.length > 0) {
            show(<Table rows={table} as={as} />);
        }

        if (quote.length > 0) {
            show(<Quote lines={quote} as={as} outer={outer} knowers={knowers} kept={lines} />);
        }

        paragraph = [];
        list = [];
        table = [];
        quote = [];
    };

    for (const [index, line] of all.entries()) {
        if (fence !== undefined) {
            if (!fenceEnd.test(line)) {
                fence.lines.push(line);
                continue;
            }

            // A place's map is drawn, by the Scene or where the place says, never read as text.
            const block = fence.language !== "map" ? <pre class="md-pre">{fence.lines.join("\n")}</pre> : as.pieces?.map?.();

            if (block !== undefined && block !== null) {
                show(block);
            }

            fence = undefined;
            continue;
        }

        const opening = fenceStart.exec(line);

        if (opening !== null) {
            close();
            fence = { language: opening[1], lines: [] };
            continue;
        }

        const title = /^(#{1,6})\s+(.*)$/.exec(line);
        // In a chat the numbers are the words': choices the player answers by number. Within a paragraph, only a 1 starts a list: 30. is a line of prose.
        const counted = lines ? null : /^\s*(\d{1,3})[.)]\s+(.*)$/.exec(line);
        const count = paragraph.length > 0 && Number(counted?.[1]) !== 1 ? null : counted;
        const item = count?.[2] ?? /^\s*[-*]\s+(.*)$/.exec(line)?.[1];
        const quoted = quoteLine.exec(line);

        if (quoted !== null) {
            // A secret's mark starts another block, under a quote's words or another secret, as for the engine.
            if (quote.length === 0 || (outer && secretStart.test(quoted[1]))) {
                close();
            }

            quote.push(quoted[1]);
        } else if (line.trim() === "") {
            close();
        } else if (tableRow.test(line) && (table.length > 0 || tableDivider.test(all[index + 1] ?? ""))) {
            if (table.length === 0) {
                close();
            }

            table.push(line);
        } else if (title !== null) {
            close();
            // A page's own headings sit below the sheet's: the first level is a box's, and its sections come after.
            const level = Math.max(2, title[1].length);
            headings = [...headings.filter((one) => one.level < level), { level, shown: level === 2 ? <h4 dir="auto">{inline(title[2], as)}</h4> : <h5 dir="auto">{inline(title[2], as)}</h5> }];
        } else if (item !== undefined) {
            if (paragraph.length > 0 || quote.length > 0 || table.length > 0 || (list.length > 0 && (first !== undefined) !== (count !== null))) {
                close();
            }

            first = list.length > 0 ? first : count === null ? undefined : Number(count[1]);
            list.push(item);
        } else {
            // A line that opens in bold after one ended as a sentence is a paragraph of its own, as a creature's actions written one a line; a chat keeps its lines.
            if (list.length > 0 || quote.length > 0 || table.length > 0 || (!lines && /^\s*\*\*/.test(line) && /[.!?:;]["»”)*]*\s*$/.test(paragraph.at(-1) ?? ""))) {
                close();
            }

            paragraph.push(line);
        }
    }

    close();

    // A block left open is shown as it is: nothing of the text is lost.
    if (fence !== undefined) {
        show(<pre class="md-pre">{fence.lines.join("\n")}</pre>);
    }

    return shown;
}

/**
 * A quote; at the text's own level, a secret the character discovered, written as a callout: a note of its own with its title, and who found it out, by name,
 * when not all the player characters did (D-480 (7)).
 */
function Quote({ lines, as, outer, knowers, kept }: { lines: string[]; as: Drawn; outer: boolean; knowers: SecretKnowers | undefined; kept: boolean; })
{
    const secret = outer ? secretStart.exec(lines[0]) : null;

    if (secret === null) {
        return <blockquote>{blocks(lines.join("\n"), as, false, undefined, kept)}</blockquote>;
    }

    const title = secret[1].trim();
    const body = blocks(lines.slice(1).join("\n"), as, false).map((block, index) => <Fragment key={index}>{block}</Fragment>);

    if (as.pieces?.secret !== undefined) {
        return <>{as.pieces.secret(title, body)}</>;
    }

    return (
        <aside class="md-secret">
            <p class="eyebrow" dir="auto">{[foundOut(knowers?.(title) ?? []), title].filter((part) => part !== "").join(" · ")}</p>
            {body}
        </aside>
    );
}

/** An item of a list; one written as a task, [ ] or [x], with its box. */
function ListItem({ text, as }: { text: string; as: Drawn; })
{
    const task = /^\[([ xX])\]\s+(.*)$/.exec(text);
    return task === null ? <li dir="auto">{inline(text, as)}</li> : (
        <li dir="auto" class="md-task">
            <span class={task[1] === " " ? "md-box" : "md-box done"} role="img" aria-label={task[1] === " " ? t("To do") : t("Done")} />
            {inline(task[2], as)}
        </li>
    );
}

/** A table: its header, the row of dashes, its rows. */
function Table({ rows, as }: { rows: string[]; as: Drawn; })
{
    // A bar within a link's own words, [[Page|words]], is no side of a cell.
    const [header, , ...body] = rows.map((row) => row.trim().slice(1, -1).split(/(?<!\\)\|(?![^[\]]*\]\])/).map((cell) => cell.trim().replaceAll("\\|", "|")));
    return (
        <div class="md-table">
            <table>
                <thead>
                    <tr>{header.map((cell, index) => <th key={index} dir="auto">{inline(cell, as)}</th>)}</tr>
                </thead>
                <tbody>
                    {body.map((row, index) => <tr key={index}>{row.map((cell, at) => <td key={at} dir="auto">{inline(cell, as)}</td>)}</tr>)}
                </tbody>
            </table>
        </div>
    );
}

/** A secret's title in a line, as the text reads it: You found out: the cellar; for the author of a campaign for writing, Secret: the cellar (AUT-6). */
function secretWords(title: string): string
{
    if (writing()) {
        return title === "" ? t("Secret") : t("Secret: {what}", { what: title });
    }

    return title === "" ? t("You found out") : t("You found out: {what}", { what: title });
}

/**
 * Who found out a secret: you, or with more than one player character the ones who did when not all of them did: Mira found out. The author of a campaign
 * for writing reads every secret, found out by no one yet (AUT-6): Secret.
 */
function foundOut(who: string[]): string
{
    if (writing()) {
        return t("Secret");
    }

    return who.length === 0 ? t("You found out") : who.length === 1 ? t("{name} found out", { name: who[0] }) : t("{names} found out", { names: listText(who) });
}

/**
 * Links, and pages embedded, as their words; a link where the page says where it leads and its words do not hide whom: none, or the page's own name. A picture
 * embedded is left out. Then bold and italics, and within them what the place draws its own way.
 */
function inline(text: string, { link, own, pieces }: Drawn): ComponentChildren[]
{
    // The links are read within the bold and italics, as drawn pieces of their own, so that emphasis around or across a link holds.
    const withLinks: OwnParts = (words) =>
        words.split(/(!?\[\[[^\]]*\]\])/).filter((piece) => piece !== "").flatMap((piece) => {
            const found = /^(!?)\[\[([^\]|]*)(?:\|([^\]]*))?\]\]$/.exec(piece);

            if (found === null) {
                return own?.(piece) ?? [piece];
            }

            const [, embed, target, said] = found;

            if (embed !== "" && pictureFile.test(target.split("#")[0].trim())) {
                return [];
            }

            const name = linkedName(target);
            const shown = said?.trim() || targetWords(target);

            if (pieces?.link !== undefined) {
                return [{ drawn: pieces.link(target, shown), emphasized: true }];
            }

            const plain = said === undefined || foldedText(said.trim()) === foldedText(name);
            const address = name === "" || !plain ? undefined : link?.(name);
            return address === undefined ? own?.(shown) ?? [shown] : [{ drawn: <a class="md-link" href={address}>{shown}</a>, emphasized: true }];
        });
    return emphasis(text, 0, withLinks);
}

/**
 * Bold and italics; within them, and around them, what the place draws its own way, which bold or italics around it alone do not hold, but for a piece that
 * takes them, as a link.
 */
function emphasis(text: string, at: number | string, own?: OwnParts): ComponentChildren[]
{
    // Code first, as it is written; bold may hold italics of its own, as **the inn (by *the ford*)**.
    return text.split(/((?<!`)`[^`\n]+`(?!`)|\*\*\*[^*]+\*\*\*|\*\*(?:[^*]|\*[^*]+\*)+\*\*|\*[^*]+\*|_[^_]+_)/).filter((piece) => piece !== "").flatMap((piece, index): ComponentChildren[] => {
        const key = `${at}-${index}`;

        if (/^`[^`\n]+`$/.test(piece)) {
            return [<code key={key}>{piece.slice(1, -1)}</code>];
        }

        const marks = /^\*\*\*.+\*\*\*$/.test(piece) ? 3 : /^\*\*.+\*\*$/.test(piece) ? 2 : /^([*_]).+\1$/.test(piece) ? 1 : 0;
        const words = marks === 0 ? piece : piece.slice(marks, -marks);

        if (marks === 2 && words.includes("*")) {
            return [<strong key={key}>{emphasis(words, `${key}`, own)}</strong>];
        }

        const parts = own?.(words) ?? [words];
        const drawn = parts.map((part, place) => (typeof part === "string" ? part : <Fragment key={`${key}-${place}`}>{part.drawn}</Fragment>));

        // Plain words, or one piece of the place's own with emphasis around it alone.
        if (marks === 0 || (parts.length === 1 && typeof parts[0] !== "string" && parts[0].emphasized !== true)) {
            return drawn;
        }

        if (marks === 3) {
            return [
                <strong key={key}>
                    <em>{drawn}</em>
                </strong>,
            ];
        }

        return [marks === 2 ? <strong key={key}>{drawn}</strong> : <em key={key}>{drawn}</em>];
    });
}

/** Links as their words: [[Page|name]] reads name, [[Page]] reads Page, [[Page#Part]] Page › Part; a picture embedded reads nothing. */
function linkWords(text: string): string
{
    return text.replace(/!?\[\[([^\]|]*)(?:\|([^\]]*))?\]\]/g, (whole, target: string, said?: string) => whole.startsWith("!") && pictureFile.test(target.split("#")[0].trim()) ? "" : said?.trim() || targetWords(target));
}

/** The words of a link without its own, as Obsidian reads them: Page, Page › Part for a heading of it, Part alone for one of the same page; never a block's id. */
function targetWords(target: string): string
{
    const name = linkedName(target);
    const part = target.split("#").slice(1).join("#").trim();
    const heading = part.startsWith("^") ? "" : part;
    return [name, heading].filter((words) => words !== "").join(" › ");
}
