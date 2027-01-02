// A character's answer as their chat writes it (D-681): first what they keep to themselves, a line under the word Keeps, then a rule, then the passage of the
// story, their words and gestures. What they keep comes first so that nothing of it is ever shown: the page reads what is after the rule, and nothing
// before. Or a line alone: Aside, that the words were not for them, or their diary's.

/** An answer whole: what the story shows of it and what they keep, where they say it; that what was said is not theirs to answer; or one where nothing parts the two. */
export type Passage = { passage: string; keeps?: string; } | { aside: true; } | { unparted: true; };

// The line that parts what they keep from the passage, a rule however a model draws it.
const rule = /(?:^|\n)[ \t]*(?:[-*_—–─━][ \t]*){3,}(?=\n|$)/;
// A paragraph that opens with one of our two words, whatever marks a model puts around it, a colon after it or nothing else on its line.
const ourLabel = /^[\s*_>#[(`-]*(keeps|aside)(?:[\s*_`]*[:：—–]|[ \t*_`]*(?=\n|$))[\s*_`]*/iu;
// One that opens with one word and a colon: a label in the story's language. Never one before words said, as a tale has them: She whispers: "Sit."
const label = /^[\s*_>#[(`-]*(\p{L}[\p{L}\p{M}'’]*)[\s*_`]*[:：](?![\s*_`]*[«»“”„"'‘’「『—–])[\s*_`]*/u;
// Keeps written on the passage's own line, as a model that forgets to begin a new one.
const keepsInside = /(?<=\S)[ \t]*(?<![\p{L}\p{N}])(?=[*_`[(]{0,6}Keeps[\s*_`]*[:：])/gu;
// The end of what came so far that may still turn out to be the word of what they keep, after the passage on the same line.
const keepsBegun = /(?<![\p{L}\p{N}])[*_`[(]{0,6}(?:k(?:e(?:e(?:p(?:s[\s*_`]*)?)?)?)?)?$/iu;
// A paragraph that may still turn out to open so: no word yet, or one with nothing after it but its colon.
const labelBegun = /^[\s*_>#[(`-]*(?:\p{L}[\p{L}\p{M}'’]*)?[\s*_`]*$/u;

/** An answer whole, in its parts; `name`, the character's, opens no label. With neither a rule nor a label all of it is the passage. */
export function readPassage(written: string, name: string): Passage
{
    const text = tidy(written, name);

    const { before, after, word } = parts(text, name);

    // An aside after what they keep too: who speaks in earnest is never left without an answer.
    if ([...(before ?? []), after.find((part) => !isRule(part) && labelOf(part, name) !== "keeps") ?? ""].some((part) => labelOf(part, name) === "aside")) {
        return { aside: true };
    }

    const opens = labelOf(after[0] ?? "", name);
    // What they keep written after the rule ends at the next one.
    const next = opens === "keeps" ? after.findIndex(isRule) : -1;

    if (before === undefined ? opens !== undefined : opens === "keeps" && next < 0) {
        return { unparted: true };
    }

    const first = next + 1;
    const last = Math.max(keptFrom(after, name, word), first);
    const kept = [...(before ?? []), ...after.slice(0, first), ...after.slice(last)].map((part) => part.replace(ourLabel.test(part) ? ourLabel : label, "").trim()).filter((part) => /[\p{L}\p{N}]/u.test(part));
    return { passage: joined(after.slice(first, last)), ...(kept.length === 0 ? {} : { keeps: kept.join("\n\n") }) };
}

/** What may be shown of an answer while it comes: nothing before the rule; after it, nothing that opens with a label or may still. */
export function shownSoFar(written: string, name: string): string
{
    const text = tidy(written, name);
    const parted = rule.exec(text);

    // A rule whose line is not over may still be a word's mark.
    if (parted === null || parted.index + parted[0].length >= text.length) {
        return "";
    }

    const sure = text.replace(keepsBegun, "");
    const whole = sure.slice(sure.trimEnd().length).includes("\n");
    const { after, word } = parts(sure, name);

    if (["keeps", "aside"].includes(labelOf(after[0] ?? "", name) ?? "")) {
        return "";
    }

    const last = keptFrom(after, name, word);
    return joined(after.slice(0, last === after.length && !whole && labelBegun.test(after.at(-1) ?? "") ? last - 1 : last));
}

/** What is written under a label, as a diary's; the whole text where it has none. */
export function underLabel(text: string): string
{
    return text.trim().replace(label, "").trim();
}

// An answer's paragraphs before its first rule, none of them where it has no rule, and after it; and the word they gave what they keep, where they did.
function parts(text: string, name: string): { before?: string[]; after: string[]; word?: string; }
{
    const parted = rule.exec(text);

    if (parted === null) {
        return { after: paragraphs(text) };
    }

    const before = paragraphs(text.slice(0, parted.index));
    return { before, after: paragraphs(text.slice(parted.index + parted[0].length)), word: before.map((part) => labelOf(part, name)).find((word) => word !== undefined) };
}

// Where what they keep begins again after the passage: under Keeps or the word they gave it before; or, where they gave it none, the last paragraph under any.
function keptFrom(after: string[], name: string, word: string | undefined): number
{
    const at = after.findIndex((part, index) => {
        const opens = labelOf(part, name);
        return index > 0 && opens !== undefined && (opens === "keeps" || (word === undefined ? index === after.length - 1 : opens === word));
    });
    return at < 0 ? after.length : at;
}

// An answer with its lines ended one way, and without the rule some models open it with, before Keeps.
function tidy(written: string, name: string): string
{
    const text = written.replace(/\r\n?/g, "\n").trimStart();
    const parted = rule.exec(text);
    const rest = parted?.index === 0 ? text.slice(parted[0].length) : "";
    return labelOf(rest.trim(), name) === "keeps" ? rest.trimStart() : text;
}

// A text's paragraphs, a line that opens with Keeps always one of its own.
function paragraphs(text: string): string[]
{
    return text.replace(keepsInside, "\n\n").split(
        /\n[ \t]*\n|\n(?=[*_>#[(` \t-]*keeps[*_` \t]*(?:[:：—–\n]|$))|\n(?=[ \t]*(?:[-*_—–─━][ \t]*){3,}(?:\n|$))|(?<=^[ \t]*(?:[-*_—–─━][ \t]*){3,})\n|(?<=[.!?…»”"])[ \t]+(?=[*_[(]*keeps[*_ \t]*[—–])/imu,
    ).map((part) => part.trim()).filter((part) => part !== "");
}

// The passage's paragraphs as one text, without the rules a model draws around it.
function joined(passage: string[]): string
{
    const from = passage.findIndex((part) => !isRule(part));
    const to = passage.findLastIndex((part) => !isRule(part));
    return from < 0 ? "" : passage.slice(from, to + 1).join("\n\n");
}

function isRule(part: string): boolean
{
    return part.replace(rule, "").trim() === "";
}

// The word a paragraph opens with as a label, small; none where it is the character's name, as in a play's script, or there is no label.
function labelOf(part: string, name: string): string | undefined
{
    const word = (ourLabel.exec(part) ?? label.exec(part))?.[1]?.toLowerCase();
    return word === undefined || name.toLowerCase().split(/\s+/).includes(word) ? undefined : word;
}
