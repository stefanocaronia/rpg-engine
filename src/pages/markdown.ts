import { rememberedByText } from "../core/memo.ts";
import { comparableText, linkTargetName } from "../core/text.ts";

const headingPattern = /^(#{1,6})[ \t]+(.+?)(?:[ \t]+#+)?[ \t]*$/;
// A callout may stand up to three spaces in, as under an item of a list, and Obsidian still draws it as one.
const secretPattern = /^[ \t]{0,3}>[ \t]*\[!secret\][+-]?[ \t]*(.*?)[ \t]*$/i;
const quotePattern = /^[ \t]{0,3}>[ \t]?/;
// Comments as Obsidian hides them in reading view: between %% marks, and HTML ones.
const htmlCommentPattern = /<!--[\s\S]*?(?:-->|$)/g;
const fencePattern = /^[ \t]*(`{3,}|~{3,})(.*)$/;
// Inline code, as `x` or ``x``: a run of backticks closed by a run just as long.
const inlineCodePattern = /(?<!`)(`+)(?!`)(.*?)(?<!`)\1(?!`)/g;
const linkPattern = /\[\[([^\]|#^]+)(?:#([^\]|^]*))?(?:\^[^\]|]*)?(?:\|[^\]]*)?\]\]/g;
// A link with what it shows, an embed's mark included: its target, its section and its words.
const wordedLinkPattern = /!?\[\[([^\]|#^]+)(?:#([^\]|^]*))?(?:\^[^\]|]*)?(?:\|([^\]]*))?\]\]/g;
// A goal as a quest lists it, a checkbox: - [ ] to do, - [x] done; in a quote or a secret too.
const goalPattern = /^[ \t>]*[-*+][ \t]+\[([ xX])\]/;
// The row of dashes under a table's header, as |---|:--:| or --- | ---.
const tableDividerPattern = /^\|?[ \t]*:?-+:?[ \t]*(?:\|[ \t]*:?-+:?[ \t]*)*\|?$/;
// The files a link may name besides a page, as Obsidian embeds them: pictures, sounds, videos, documents.
const attachmentExtensions = new Set(["png", "jpg", "jpeg", "webp", "svg", "gif", "bmp", "avif", "pdf", "mp3", "wav", "m4a", "ogg", "flac", "mp4", "webm", "mov", "mkv", "canvas", "base"]);

/** Where a link points: a page, and a section or secret of it. */
export interface Link
{
    page: string;
    section?: string;
}

interface Heading
{
    line: number;
    level: number;
    title: string;
}

/** A line as links and titles read it: code, begun inside a comment, and what is left of it outside code and comments. */
interface LineView
{
    code: boolean;
    commented: boolean;
    prose: string;
}

/** A block of lines: from `start` up to, not including, `end`. */
interface Range
{
    start: number;
    end: number;
}

/** The titles of the sections in a markdown text. Read once for each text: rules looks through every page's (RUL-6). */
export function sectionTitles(text: string): string[]
{
    return rememberedTitles(text);
}

const rememberedTitles = rememberedByText((text: string): string[] => headingsOf(text.split("\n")).map((heading) => heading.title), 20_000);

/** A text with the title of each section as `change` gives it, the rest as it is. */
export function withTitles(text: string, change: (title: string) => string): string
{
    const lines = text.split("\n");

    for (const heading of headingsOf(lines)) {
        const title = change(heading.title);

        if (title !== heading.title) {
            lines[heading.line] = `${"#".repeat(heading.level)} ${title}`;
        }
    }

    return lines.join("\n");
}

/** The names of the secret blocks, written `> [!secret] Name`, in a markdown text. */
export function secretNames(text: string): string[]
{
    return secretsOf(text.split("\n")).map((secret) => secret.title);
}

/**
 * The secret blocks of a text, in order: each with its name, or for one without, the title of the section it is in, else Secret and its number on the page; and
 * its lines without the callout's marks.
 */
export function secretBlocks(text: string): { name: string; text: string; }[]
{
    const lines = text.split("\n");
    const headings = headingsOf(lines);
    return secretsOf(lines).map((secret, index) => ({
        name: secret.title.trim() !== "" ? secret.title.trim() : (headings.findLast((heading) => heading.line < secret.start)?.title ?? `Secret ${index + 1}`),
        text: trimBlankLines(unquotedSecret(lines.slice(secret.start + 1, secret.end)).join("\n")),
    }));
}

/** A text without its secret blocks: what anyone reading the page sees. */
export function withoutSecretBlocks(text: string): string
{
    const lines = text.split("\n");
    const secrets = secretsOf(lines);
    return lines.filter((_, index) => !secrets.some((secret) => index >= secret.start && index < secret.end)).join("\n");
}

/** Names that a text gives to more than one section or secret, ignoring case; each is listed once, as first written. */
export function repeatedNames(text: string): string[]
{
    const names = [...sectionTitles(text), ...secretNames(text)];
    const keys = names.map(comparableText);
    return names.filter((name, index) => keys.indexOf(keys[index]) === index && keys.lastIndexOf(keys[index]) !== index);
}

/** The sections and secrets of a text, in order, each with its own text: a section's heading and lines up to the next heading, without the secrets in them, which are parts of their own. */
export function textParts(text: string): { name: string; text: string; }[]
{
    const lines = text.split("\n");
    const headings = headingsOf(lines);
    const secrets = secretsOf(lines);
    const inSecret = (index: number): boolean => secrets.some((secret) => index >= secret.start && index < secret.end);
    const sections = headings.map((heading, index) => {
        const own = lines.slice(heading.line, headings[index + 1]?.line ?? lines.length).filter((_, offset) => !inSecret(heading.line + offset));
        return { start: heading.line, name: heading.title, text: trimBlankLines(own.join("\n").replace(/\n{3,}/g, "\n\n")) };
    });
    const blocks = secrets.map((secret) => ({ start: secret.start, name: secret.title, text: lines.slice(secret.start, secret.end).join("\n") }));
    return [...sections, ...blocks].sort((first, second) => first.start - second.start).map(({ name, text: partText }) => ({ name, text: partText }));
}

/** The introduction of a text, before the first heading, without its secrets. */
export function introductionText(text: string): string
{
    const lines = text.split("\n");
    const end = headingsOf(lines)[0]?.line ?? lines.length;
    const secrets = secretsOf(lines);
    const own = lines.slice(0, end).filter((_, index) => !secrets.some((secret) => index >= secret.start && index < secret.end));
    return trimBlankLines(own.join("\n").replace(/\n{3,}/g, "\n\n"));
}

/** The own text of a section, without its heading, subsections and secrets, or of a secret, without its mark and quotes; undefined when the text has no part with that name. */
export function partContent(text: string, name: string): { secret: boolean; content: string; } | undefined
{
    const lines = text.split("\n");
    const section = findSection(lines, name, "own");

    if (section !== undefined) {
        const secrets = secretsWithin(lines, { start: section.start + 1, end: section.end });
        const own = lines.slice(section.start + 1, section.end).filter((_, offset) => !secrets.some((secret) => section.start + 1 + offset >= secret.start && section.start + 1 + offset < secret.end));
        return { secret: false, content: trimBlankLines(own.join("\n").replace(/\n{3,}/g, "\n\n")) };
    }

    const secret = findSecret(lines, name);
    return secret === undefined ? undefined : { secret: true, content: trimBlankLines(lines.slice(secret.start + 1, secret.end).map((line) => line.replace(quotePattern, "")).join("\n")) };
}

/** The section a section is written under: the nearest heading above its own, of a higher level; undefined for one at the top, a secret, or a name the text lacks. */
export function sectionAbove(text: string, name: string): string | undefined
{
    const headings = headingsOf(text.split("\n"));
    const index = headings.findIndex((heading) => comparableText(heading.title) === comparableText(name.trim()));
    return index === -1 ? undefined : headings.slice(0, index).findLast((other) => other.level < headings[index].level)?.title;
}

/** Every section a section is written under, the nearest first; none for one at the top, a secret, or a name the text lacks. */
export function sectionsAbove(text: string, name: string): string[]
{
    const headings = headingsOf(text.split("\n"));
    const index = headings.findIndex((heading) => comparableText(heading.title) === comparableText(name.trim()));
    const above: string[] = [];
    let level = index === -1 ? 0 : headings[index].level;

    for (const heading of headings.slice(0, Math.max(index, 0)).toReversed()) {
        if (heading.level < level) {
            above.push(heading.title);
            level = heading.level;
        }
    }

    return above;
}

/** A section with its subsections, down to the next heading of the same or a higher level, or a secret block. Names ignore case. */
export function readSection(text: string, title: string): string | undefined
{
    const lines = text.split("\n");
    const range = findSection(lines, title, "whole") ?? findSecret(lines, title);
    return range === undefined ? undefined : trimBlankLines(lines.slice(range.start, range.end).join("\n"));
}

/** How text is written: in place of the old text, added at its end, or, empty, removing a section or secret. */
export type TextMode = "replace" | "append" | "remove";

/**
 * Writes the introduction (the text before the first heading), a section's own text (its subsections stay) or a secret block.
 * Secret blocks inside a rewritten text stay, after the new text. A missing section is added at the end: at the page's top heading level, or as a secret block;
 * with `under`, a section the text has, at the end of that one, a level below it.
 */
export function writeText(text: string, newText: string, options: { section?: string; mode: TextMode; secret?: boolean; under?: string; }): string
{
    const lines = text.split("\n");

    if (options.section === undefined) {
        const introduction = { start: 0, end: headingsOf(lines)[0]?.line ?? lines.length };
        return joinBlocks(newContent(lines, introduction, newText, options.mode), lines.slice(introduction.end).join("\n"));
    }

    const title = options.section.trim();
    const section = findSection(lines, title, "own");

    if (section !== undefined) {
        if (options.secret) {
            throw new Error(`"${title}" is a section, not a secret: write it without secret, or give the secret another name.`);
        }

        if (options.mode === "remove") {
            return removeSection(lines, title, section);
        }

        const content = newContent(lines, { start: section.start + 1, end: section.end }, newText, options.mode);
        return joinBlocks(lines.slice(0, section.start).join("\n"), lines[section.start], content, lines.slice(section.end).join("\n"));
    }

    const secret = findSecret(lines, title);

    if (secret !== undefined) {
        if (options.mode === "remove") {
            return joinBlocks(lines.slice(0, secret.start).join("\n"), lines.slice(secret.end).join("\n"));
        }

        const content = lines.slice(secret.start + 1, secret.end).map((line) => line.replace(quotePattern, "")).join("\n");
        const quoted = quoteLines(options.mode === "append" ? joinBlocks(content, newText) : newText);
        return [...lines.slice(0, secret.start + 1), ...quoted, ...lines.slice(secret.end)].join("\n");
    }

    if (options.mode === "remove") {
        throw new Error(`There is no section or secret "${title}" to remove: show the page to see their names, or give some text to create it.`);
    }

    const parent = options.under === undefined || options.secret ? undefined : findSection(lines, options.under, "whole");

    if (parent !== undefined) {
        const level = Math.min(6, (headingPattern.exec(lines[parent.start])?.[1].length ?? 1) + 1);
        return joinBlocks(lines.slice(0, parent.end).join("\n"), `${"#".repeat(level)} ${title}\n\n${newText}`, lines.slice(parent.end).join("\n"));
    }

    const block = options.secret ? [`> [!secret] ${title}`, ...quoteLines(newText)].join("\n") : `${"#".repeat(topHeadingLevel(lines))} ${title}\n\n${newText}`;
    return joinBlocks(text, block);
}

/** The pages a text links to, as in [[Page]], [[Page#Section]], [[Page|label]] or [[folder/Page.md]]. Links in code and in %% comments %% do not count. */
export function linkedPages(text: string): string[]
{
    return links(text).map((link) => link.page);
}

/**
 * The links of a text, with the section or secret they point to, as in [[Page#Section]]. Links in code and in %% comments %%, and attachments as ![[map.png]],
 * do not count. Read once for each text.
 */
export function links(text: string): Link[]
{
    return rememberedLinks(text);
}

const rememberedLinks = rememberedByText((text: string): Link[] => {
    return lineViews(text.split("\n")).flatMap((view) => [...view.prose.matchAll(linkPattern)].filter((match) => !isAttachment(match[1])).map((match) => linkOf(match[1], match[2])));
}, 20_000);

/** Removes the blank lines at the start and the white space at the end. */
export function trimBlankLines(text: string): string
{
    return text.replace(/^(?:[ \t]*\n)+/, "").trimEnd();
}

/** A text without its comments, as Obsidian shows it in reading view: what lies between %% marks, also across lines, and HTML comments; code stays as it is (LNK-2). */
export function withoutComments(text: string): string
{
    const lines = text.split("\n");
    const views = lineViews(lines);
    const shown = lines.map((line, index) => {
        const parts = line.split("%%");
        // A line that loses a comment loses the space before it too.
        return views[index].code || (parts.length === 1 && !views[index].commented) ? line : parts.filter((_, part) => (part % 2 === 0) === !views[index].commented).join("").trimEnd();
    });
    return trimBlankLines(shown.join("\n").replace(htmlCommentPattern, "").replace(/\n[ \t]*(?:\n[ \t]*){2,}/g, "\n\n"));
}

/** The lines, counted from 1, that mark a secret the engine does not read as one, as a callout four spaces in: written for a secret, read as public text. */
export function unreadSecretLines(text: string): number[]
{
    const lines = text.split("\n");
    const views = lineViews(lines);
    return lines.flatMap((line, index) => (isProse(views[index]) && /\[!secret\]/i.test(line) && !secretPattern.test(line) ? [index + 1] : []));
}

/** A text without the secrets the engine does not read as ones (unreadSecretLines), each with the rest of its quoted block: in doubt, hidden from the player. */
export function withoutUnreadSecrets(text: string): string
{
    const unread = new Set(unreadSecretLines(text));

    if (unread.size === 0) {
        return text;
    }

    // The secret's block goes on while its lines are quoted as deep as its first, as > > for one inside a callout; one in a line of prose is that line alone.
    let level = 0;
    return text.split("\n").filter((line, index) => {
        const quotes = (/^\s*((?:>\s*)*)/.exec(line)?.[1].match(/>/g) ?? []).length;

        if (unread.has(index + 1)) {
            level = quotes;
            return false;
        }

        if (level > 0 && quotes >= level) {
            return false;
        }

        level = 0;
        return true;
    }).join("\n");
}

/** The goals a text lists as checkboxes, outside code blocks, each with whether it is ticked; and the text without them, for a quest's card (VIEW-8). */
export function goalsIn(text: string): { goals: { text: string; done: boolean; }[]; rest: string; }
{
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    const views = lineViews(lines);
    const goals: { text: string; done: boolean; }[] = [];
    const rest = lines.filter((line, index) => {
        const match = isProse(views[index]) ? goalPattern.exec(line) : null;

        if (match !== null) {
            goals.push({ text: line.slice(match[0].length).trim(), done: match[1] !== " " });
        }

        return match === null;
    });
    return { goals, rest: trimBlankLines(rest.join("\n")) };
}

/**
 * A text with the links that keep refuses written as their words (VIEW-3): [[Re Nero|il sovrano]] as il sovrano, [[Re Nero]] and ![[Re Nero]] as Re Nero; links in
 * code blocks and attachments, as ![[map.png]], stay as written.
 */
export function withLinksAsWords(text: string, keep: (link: Link) => boolean): string
{
    const lines = text.split("\n");
    const views = lineViews(lines);
    return lines.map((line, index) =>
        views[index].code ? line : line.replace(wordedLinkPattern, (whole: string, target: string, section: string | undefined, words: string | undefined) => {
            if (isAttachment(target) || keep(linkOf(target, section))) {
                return whole;
            }

            return words?.trim() || linkTargetName(target);
        })
    ).join("\n");
}

/** A text with `change` made to its prose alone: never in code, fenced or inline, nor in %% comments %%, as links are read (LNK-2). */
export function inProse(text: string, change: (prose: string) => string): string
{
    const lines = text.split("\n");
    const views = lineViews(lines);
    return lines.map((line, index) => (views[index].code ? line : changedOutside(line, views[index].commented, change))).join("\n");
}

/** A text without its fenced blocks, as a map or code, which say nothing as prose. */
export function withoutFencedBlocks(text: string): string
{
    const lines = text.split("\n");
    const views = lineViews(lines);
    return lines.filter((_, index) => !views[index].code).join("\n");
}

/**
 * The cells of the first table of a text, outside code, its header row first and without the row of dashes under it; in a quote or a secret too. A link
 * written [[Page\|words]], as tables need, has its | back; whether it stands in a secret block. Undefined when the text has no table.
 */
export function firstTable(text: string): { rows: string[][]; secret: boolean; } | undefined
{
    const written = text.split("\n");
    const lines = written.map((line) => line.replace(/^[ \t]{0,3}(?:>[ \t]?)*/, ""));
    const views = lineViews(lines);
    const isRow = (index: number): boolean => index < lines.length && isProse(views[index]) && lines[index].includes("|");
    const start = lines.findIndex((_, index) => isRow(index) && isRow(index + 1) && tableDividerPattern.test(lines[index + 1].trim()));

    if (start === -1) {
        return undefined;
    }

    const rows = [lines[start]];

    for (let index = start + 2; isRow(index) && lines[index].trim() !== ""; index++) {
        rows.push(lines[index]);
    }

    const secret = secretsOf(written).some((block) => start >= block.start && start < block.end);
    return { rows: rows.map(tableCells), secret };
}

/** Whether a text lists goals as checkboxes, outside code blocks, and every one is ticked. */
export function everyGoalTicked(text: string): boolean
{
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    const views = lineViews(lines);
    const marks = lines.flatMap((line, index) => (isProse(views[index]) ? (goalPattern.exec(line)?.slice(1) ?? []) : []));
    return marks.length > 0 && marks.every((mark) => mark !== " ");
}

/** Whether a link's target is a file of another kind, as ![[map.png]]: an attachment, not a page, which may have a dot in its name, as Lettera n.7 (LNK-1). */
function isAttachment(target: string): boolean
{
    const extension = /\.([a-z0-9]+)$/i.exec(target.trim())?.[1]?.toLowerCase();
    return extension !== undefined && attachmentExtensions.has(extension);
}

/** The new text of a range: added to the old one, or in its place, keeping the secret blocks that the new text does not write again. */
function newContent(lines: string[], range: Range, newText: string, mode: TextMode): string
{
    if (mode === "append") {
        return joinBlocks(lines.slice(range.start, range.end).join("\n"), newText);
    }

    const rewritten = secretNames(newText).map(comparableText);
    const kept = secretsWithin(lines, range).filter((secret) => !rewritten.includes(comparableText(secret.title)));
    return joinBlocks(newText, ...kept.map((secret) => lines.slice(secret.start, secret.end).join("\n")));
}

/** Removes a section with its own text; one with subsections or secrets is refused, so that nothing ends up elsewhere or is lost. */
function removeSection(lines: string[], title: string, own: Range): string
{
    if (findSection(lines, title, "whole")?.end !== own.end) {
        throw new Error(`"${title}" has subsections: remove them first, then the section.`);
    }

    const [secret] = secretsWithin(lines, { start: own.start + 1, end: own.end });

    if (secret !== undefined) {
        throw new Error(`"${title}" holds the secret "${secret.title}": remove or move it first, then the section.`);
    }

    return joinBlocks(lines.slice(0, own.start).join("\n"), lines.slice(own.end).join("\n"));
}

/** Text as the quoted lines of a secret block. */
function quoteLines(text: string): string[]
{
    return trimBlankLines(text).split("\n").map((line) => (line === "" ? ">" : `> ${line}`));
}

function joinBlocks(...blocks: string[]): string
{
    return blocks.map(trimBlankLines).filter((block) => block !== "").join("\n\n");
}

/** The lines of a section: the whole of it, or only its own text, up to its first subsection. */
function findSection(lines: string[], title: string, scope: "whole" | "own"): Range | undefined
{
    const headings = headingsOf(lines);
    const index = headings.findIndex((heading) => comparableText(heading.title) === comparableText(title.trim()));

    if (index === -1) {
        return undefined;
    }

    const heading = headings[index];
    const next = headings.slice(index + 1).find((other) => scope === "own" || other.level <= heading.level);
    return { start: heading.line, end: next?.line ?? lines.length };
}

function secretsWithin(lines: string[], range: Range): (Range & { title: string; })[]
{
    return secretsOf(lines).filter((secret) => secret.start >= range.start && secret.start < range.end);
}

function findSecret(lines: string[], title: string): Range | undefined
{
    return secretsOf(lines).find((secret) => comparableText(secret.title) === comparableText(title.trim()));
}

function topHeadingLevel(lines: string[]): number
{
    const levels = headingsOf(lines).map((heading) => heading.level);
    return levels.length > 0 ? Math.min(...levels) : 2;
}

function headingsOf(lines: string[]): Heading[]
{
    const views = lineViews(lines);
    const headings: Heading[] = [];

    lines.forEach((line, index) => {
        const match = isProse(views[index]) ? headingPattern.exec(line) : null;

        if (match) {
            headings.push({ line: index, level: match[1].length, title: match[2].trim() });
        }
    });
    return headings;
}

/** A secret's lines without the callout's marks; a secret nested in it as its name in bold over its own lines, unmarked as well. */
function unquotedSecret(lines: string[]): string[]
{
    const unquoted = lines.map((line) => line.replace(/^\s*>\s?/, ""));
    const nested = secretsOf(unquoted);
    return unquoted.flatMap((line, index) => {
        const secret = nested.find((one) => one.start === index);

        if (secret !== undefined) {
            const title = secret.title.trim();
            return [...(title === "" ? [] : [`**${title}**`]), ...unquotedSecret(unquoted.slice(secret.start + 1, secret.end))];
        }

        return nested.some((one) => index > one.start && index < one.end) ? [] : [line];
    });
}

/** The secret blocks: a `> [!secret] Name` line and the quoted lines after it. */
function secretsOf(lines: string[]): (Range & { title: string; })[]
{
    const views = lineViews(lines);
    const secrets: (Range & { title: string; })[] = [];

    lines.forEach((line, index) => {
        const match = isProse(views[index]) ? secretPattern.exec(line) : null;

        if (match) {
            let end = index + 1;

            while (end < lines.length && quotePattern.test(lines[end]) && !secretPattern.test(lines[end])) {
                end++;
            }

            secrets.push({ start: index, end, title: match[1] });
        }
    });
    return secrets;
}

/**
 * Each line as links and titles read it (LNK-2): whether it is code, a fence or a line of a block, which only a fence of the same character, at least as long and
 * with nothing after it, closes; whether it begins inside a %% comment, which may span lines; and its prose, without inline code and comments.
 */
function lineViews(lines: string[]): LineView[]
{
    let fence: string | undefined;
    let comment = false;

    return lines.map((line) => {
        const [, marks, rest] = fencePattern.exec(line) ?? [];
        const closes = fence !== undefined && marks?.[0] === fence[0] && marks.length >= fence.length && rest.trim() === "";

        if (marks !== undefined && !comment && (fence === undefined || closes)) {
            fence = fence === undefined ? marks : undefined;
            return { code: true, commented: false, prose: "" };
        }

        if (fence !== undefined) {
            return { code: true, commented: false, prose: "" };
        }

        const commented = comment;
        const parts = line.replace(inlineCodePattern, "").split("%%");
        comment = parts.length % 2 === 0 ? !comment : comment;
        return { code: false, commented, prose: parts.filter((_, index) => (index % 2 === 0) === !commented).join("") };
    });
}

/** A line with `change` made outside its inline code and its comments, as lineViews reads it; begun inside a comment when `commented`. */
function changedOutside(line: string, commented: boolean, change: (prose: string) => string): string
{
    const parts: string[] = [];
    let inside = commented;
    let at = 0;

    const outsideCode = (piece: string): void => {
        piece.split("%%").forEach((part, index) => {
            if (index > 0) {
                parts.push("%%");
                inside = !inside;
            }

            parts.push(inside ? part : change(part));
        });
    };

    for (const code of line.matchAll(inlineCodePattern)) {
        outsideCode(line.slice(at, code.index));
        parts.push(code[0]);
        at = code.index + code[0].length;
    }

    outsideCode(line.slice(at));
    return parts.join("");
}

/** The cells of a table's row, without the pipes at its ends; a pipe written \| stays in its cell, as in [[Page\|words]], and loses its backslash. */
function tableCells(row: string): string[]
{
    const inner = row.trim().replace(/^\|/, "").replace(/(?<!\\)\|$/, "");
    return inner.split(/(?<!\\)\|/).map((cell) => cell.replaceAll("\\|", "|").trim());
}

/** Whether a line can hold a title, a secret or a goal: neither code nor begun inside a comment. */
function isProse(view: LineView): boolean
{
    return !view.code && !view.commented;
}

/** The page and section a link points to: [[folder/Page.md]], and [[Page\|label]] as written in tables, point to Page. */
function linkOf(target: string, section: string | undefined): Link
{
    const page = linkTargetName(target);
    const title = section?.replace(/\\$/, "").trim();
    return title === undefined || title === "" ? { page } : { page, section: title };
}
