import { createHash } from "node:crypto";
import { rememberedByText } from "./memo.ts";

/** A name as it is compared: any case, accents written either way (NFC) and a curly apostrophe as a straight one (SYS-5), so that "Città" from any system matches "città". */
export function comparableText(text: string): string
{
    // Names come back at every call: a short text is remembered.
    return text.length > 200 ? comparable(text) : rememberedComparable(text);
}

const rememberedComparable = rememberedByText(comparable);

/** How many words a text has, as the spaces part them. */
export function wordCount(text: string): number
{
    return text.split(/\s+/).filter((word) => word !== "").length;
}

/** How many words of story a text tells at least, beside its brackets, for the table to take it as told: a mark alone, or a word or two, tells nothing. */
export const leastStoryWords = 6;

// The letters of Chinese and Japanese, which part no words by spaces.
const unspacedLetter = /[\u3040-\u30ff\u3400-\u9fff]/gu;

/** The words of a text that are story: those with a letter, outside any pair of square brackets, as a mark; in Chinese and Japanese about two letters a word. */
export function storyWords(text: string): number
{
    const story = text.replace(/\\?\[[^[\]\n]*\\?\]/g, " ");
    const letters = story.match(unspacedLetter)?.length ?? 0;
    return Math.ceil(letters / 2) + story.replace(unspacedLetter, " ").split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;
}

/** How long a text is, in words: a Chinese, Japanese or Korean letter counts as one, as a model reads it; else about six letters a word. */
export function textSize(text: string): number
{
    const letters = text.match(/[\u3040-\u30ff\u3400-\u9fff\uac00-\ud7af]/gu)?.length ?? 0;
    return Math.max(wordCount(text) + letters, Math.ceil(text.length / 6));
}

/** A short print of a text, which changes when the text does: a translation keeps the print of the text it was made from. */
export function textPrint(text: string): string
{
    return createHash("sha256").update(text, "utf8").digest("hex").slice(0, 16);
}

/** The first sentence of a text, up to its first ". ", as the help and the commands' reference give a command's description. */
export function firstSentence(text: string): string
{
    const end = text.indexOf(". ");
    return end === -1 ? text : text.slice(0, end + 1);
}

/** A noun with its article, as messages write it: "a character", "an item". */
export function withArticle(noun: string): string
{
    return /^[aeiou]/i.test(noun) ? `an ${noun}` : `a ${noun}`;
}

/** A language as messages name it, such as Italian for it; its code where the runtime does not know it. */
export function languageName(code: string): string
{
    try {
        return new Intl.DisplayNames(["en"], { type: "language" }).of(code) ?? code;
    } catch {
        return code;
    }
}

/** The name in `names` that `name` writes, ignoring case, how accents are written and the spaces around it; undefined when none does. */
export function sameName(names: string[], name: string): string | undefined
{
    const wanted = comparableText(name.trim());
    return names.find((candidate) => comparableText(candidate) === wanted);
}

/** Items by each of their names, as names are compared, each name's in the order given. */
export function groupedByName<Item>(items: Item[], namesOf: (item: Item) => string[]): Map<string, Item[]>
{
    const groups = new Map<string, Item[]>();

    for (const item of items) {
        for (const key of new Set(namesOf(item).map(comparableText))) {
            const group = groups.get(key);

            if (group === undefined) {
                groups.set(key, [item]);
            } else {
                group.push(item);
            }
        }
    }

    return groups;
}

/** Whether a name of the game system stands for a field, as names are compared: the field's own, or one ending in * for every field that begins so, as slots-*. */
export function standsFor(name: string, field: string): boolean
{
    return name.endsWith("*") ? comparableText(field).startsWith(comparableText(name.slice(0, -1))) : comparableText(name) === comparableText(field);
}

/**
 * Whether two names are one, as names are compared, or one is the other's word in `words`, a table from names to their words in another language: Prone and
 * Prono by {Prone: Prono}.
 */
export function sameWord(one: string, other: string, words?: Record<string, string>): boolean
{
    const wordOf = (name: string): string | undefined => {
        const key = words === undefined ? undefined : sameName(Object.keys(words), name);
        return key === undefined ? undefined : words?.[key];
    };

    const same = (first: string | undefined, second: string): boolean => first !== undefined && comparableText(first.trim()) === comparableText(second.trim());
    return same(one, other) || same(wordOf(one), other) || same(wordOf(other), one);
}

/** The value a record holds under a name, as names are compared (INH-5); undefined when it holds none. */
export function valueNamed<Value>(record: Record<string, Value> | undefined, name: string): Value | undefined
{
    const key = sameName(Object.keys(record ?? {}), name);
    return key === undefined ? undefined : record?.[key];
}

/** A field's value as the outputs show it in a line: a list as its items, anything else as written. */
export function valueText(value: unknown): string
{
    return Array.isArray(value) ? value.map(String).join(", ") : typeof value === "object" && value !== null ? JSON.stringify(value) : String(value);
}

/** The page a link's target names: [[folder/Page.md]], and [[Page\|label]] as written in tables, name Page. */
export function linkTargetName(target: string): string
{
    return (target.replace(/\\$/, "").split("/").at(-1) ?? "").replace(/\.md$/i, "").trim();
}

function comparable(text: string): string
{
    return text.normalize("NFC").toLowerCase().replace(/[‘’]/g, "'");
}
