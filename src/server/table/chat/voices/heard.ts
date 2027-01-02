// What a character heard of the story (D-681): the chat's messages while they were there, as the campaign's files keep them, without what was never said in
// the story or never reached them.
import type { PageMessage } from "../../../dashboard/index.ts";

/** A message of the chat with the chat's file it is in and when it was written, in milliseconds. */
export interface Dated
{
    flow: string;
    at: number;
    message: PageMessage;
}

/** A stretch of real time, in milliseconds; one that goes on has no end; `began`, as a scene opened, `after` one without them ended, or as they came into it. */
export interface Span
{
    from: number;
    to?: number;
    began?: "scene" | "entry";
    after?: number;
}

// Words out of the game, as the instructions say they are written, with the marks around them; the player's stop and pause.
const offGame = /[*_]*\\?\[\s*OOC\s*:(?:[^[\]]|\[[^\]]*\])*\\?\][*_]*/gi;
const stopMarks = /\\?\[\s*(?:stop|pause)\s*\\?\]/gi;
// The engine's own marks in the story, a roll's or a clock's, which no one hears.
const engineMarks = /\\?\[\s*(?:roll|clock|turns)\b[^\]\n]*\\?\]/gi;
// How a passage quoted by its ends parts them.
const gap = /\s*(?:\[?(?:…|\.\.\.)\]?)\s*/;
// How long before a scene opens the player's words still begin it, in milliseconds: the master opens it in answer to them.
export const beginsWithin = 10 * 60_000;
// How many characters of the scene so far a chat that opens is given, the latest.
export const mostHeard = 60_000;

// A word, as a passage is looked for by: in a script written without spaces, a sign.
const unspaced = "\\p{Script=Han}\\p{Script=Hiragana}\\p{Script=Katakana}\\p{Script=Thai}";
const word = new RegExp(`[${unspaced}]|(?:(?![${unspaced}])[\\p{L}\\p{N}\\p{M}])+`, "gu");

/** Under this name a message keeps what no character hears, as words said in earnest, out of the story. */
export const noOne = "*";

/** A message's key, unique among the campaign's chats: a chat's ids begin again with each table. */
export function keyOf(one: Dated): string
{
    return `${one.flow}#${String(one.message.id)}`;
}

/** The player's words and the story's, those that are said in the world: never the master's work, the table's lines, a question's buttons nor a roll. */
export function isSaid(message: PageMessage): message is Extract<PageMessage, { from: "player" | "master" | "table"; }>
{
    return message.from === "player" || (message.from === "master" && message.work !== true);
}

/**
 * The messages begun while the character was there, from the player's words a scene opened on: nothing said before they came in or after they left, nor in a
 * stretch a load undid, nor what the player said for the master alone, as one who is truly unwell, which the master answered out of the game and with nothing
 * of the story; `all` gives these too.
 */
export function saidWhileThere(messages: Dated[], there: Span[], undone: Span[] = [], all = false): Dated[]
{
    const said = messages.filter((one) => isSaid(one.message));
    const spans = there.map((span) => {
        const words = span.began === "scene" ? lastWords(said, span.from)?.at : undefined;
        // Said in the scene before, they began no other: who was not there never heard them.
        return words === undefined || words <= (span.after ?? 0) ? span : { ...span, from: words };
    });
    const within = (at: number, span: Span): boolean => at >= span.from && (span.to === undefined || at <= span.to);

    // The answers to the player's words, once they wrote again: before, the master may still tell the story.
    const answered = (index: number): Dated[] => {
        const next = said.findIndex((one, at) => at > index && one.message.from === "player");
        return next < 0 ? [] : said.slice(index + 1, next);
    };

    const forMaster = (one: Dated, index: number): boolean => one.message.from === "player" && answered(index).length > 0 && answered(index).every((answer) => !worded(inStory(answer.message.text)));
    return said.filter((one, index) => spans.some((span) => within(one.at, span)) && !undone.some((span) => within(one.at, span)) && (all || !forMaster(one, index)));
}

// A number to call for help, as the master gives one who is truly unwell, in any language: an emergency's, or a helpline's in its groups of digits.
const helpNumber = /(?<![\d.,])(?:11[0-389]|911|988|999|116[ -]?\d{3})(?![.,]?\d)|(?<!\d)(?=(?:[ -]?\d){9})\d{2,5}(?:[ -]\d{2,4}){2,}(?!\d)/;

/**
 * The exchanges that seem out of the story though nothing marks them so, each message by its first and last words: the player's words that stop the game,
 * or those the master answered with a number to call for help, and what was answered.
 */
export function saidInEarnest(messages: Dated[]): string[]
{
    return messages.flatMap((one, index) => {
        if (one.message.from !== "player") {
            return [];
        }

        const next = messages.findIndex((other, at) => at > index && other.message.from === "player");
        const exchange = [one, ...messages.slice(index + 1, next < 0 ? undefined : next)];
        const [{ message }, ...answers] = exchange;
        const earnest = new RegExp(stopMarks.source, "i").test(message.text ?? "") || answers.some((answer) => helpNumber.test(answer.message.text ?? ""));
        return earnest ? exchange.map((other) => byItsEnds(inStory(other.message.text ?? ""))).filter((text) => worded(text)) : [];
    });
}

/** A text by its first and last words, as a passage is quoted; whole where it is short. */
function byItsEnds(text: string): string
{
    const clean = text.replace(/\s+/g, " ").trim();
    const words = wordsOf(clean);
    return words.length <= 12 ? clean : `${clean.slice(0, words[4].to)} … ${clean.slice(words.at(-5)!.from)}`;
}

/** The player's last words before a moment, those the master was answering then; none of a chat before the one that goes on. */
export function lastWords(messages: Dated[], before: number): Dated | undefined
{
    const last = messages.findLast((one) => one.message.from === "player" && one.at <= before);
    const next = messages.find((one) => one.at > before);
    return last !== undefined && before - last.at <= beginsWithin && (next === undefined || next.flow === last.flow) ? last : undefined;
}

/**
 * A message as `name` hears it: without words out of the game, the engine's marks and what they did not hear; empty where nothing is left. Their own words
 * are given back to a chat that opens, `own`, with what they kept; one that goes on wrote them.
 */
export function heardText(message: PageMessage, name: string, caller: (speaker?: string) => string, own: boolean): string
{
    if (!isSaid(message)) {
        return "";
    }

    if (message.voice?.page === name) {
        return own ? `You: ${message.text}${message.voice.keeps === undefined ? "" : `\n\nKeeps: ${message.voice.keeps}`}` : "";
    }

    const missed = [...(message.unheard?.[name] ?? []), ...(message.unheard?.[noOne] ?? [])];
    const text = missed.reduce((rest, passage) => without(rest, passage), inStory(message.text));
    // A line of which only its marks are left, as the full stop of a sentence taken out, goes too.
    const lines = text.replace(/[ \t]{2,}/g, " ").split(/ *\n */).filter((line) => line === "" || worded(line));
    const words = lines.join("\n").replace(/\n{3,}/g, "\n\n").trim();

    if (!worded(words)) {
        return "";
    }

    return message.from === "player" ? `${caller(message.speaker)}: ${words}` : words;
}

/** A text without what is out of the game and the engine's marks. */
function inStory(text: string): string
{
    return text.replace(offGame, " ").replace(stopMarks, " ").replace(engineMarks, " ");
}

function worded(text: string): boolean
{
    return /[\p{L}\p{N}]/u.test(text);
}

/** Whether a text holds a passage, quoted whole or by its ends with … between, with the engine's marks or without. */
export function holds(text: string, passage: string): boolean
{
    return found(text, passage).length > 0 || found(inStory(text), inStory(passage)).length > 0;
}

/** A text of the story without a passage, wherever it holds it. */
function without(text: string, passage: string): string
{
    return found(text, inStory(passage)).reduceRight((rest, one) => `${rest.slice(0, one.from)} ${rest.slice(one.to)}`, text);
}

// Where a text holds a passage: its words in order, whatever the case, the spaces, the quotes and the marks between them. A passage quoted by its ends, parted
// by …, is the first stretch that holds them all.
function found(text: string, passage: string): { from: number; to: number; }[]
{
    const parts = passage.split(gap).map((part) => wordsOf(part).map((one) => one.word)).filter((part) => part.length > 0);
    const words = wordsOf(text);
    const stretches: { from: number; to: number; }[] = [];

    for (let at = 0; parts.length > 0 && at < words.length;) {
        const starts: number[] = [];

        for (const part of parts) {
            const start = words.findIndex((_, index) => index >= at && part.every((one, offset) => words[index + offset]?.word === one));

            if (start < 0) {
                return stretches;
            }

            starts.push(start);
            at = start + part.length;
        }

        stretches.push({ from: words[starts[0]].from, to: words[at - 1].to });

        if (parts.length > 1) {
            return stretches;
        }
    }

    return stretches;
}

function wordsOf(text: string): { word: string; from: number; to: number; }[]
{
    return [...text.matchAll(word)].map((one) => ({ word: one[0].normalize("NFC").toLowerCase(), from: one.index, to: one.index + one[0].length }));
}
