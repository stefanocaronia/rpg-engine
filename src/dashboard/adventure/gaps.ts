// What the adventure's document still lacks (D-629, D-630), in the page's own words by the engine's codes: the dashed line under a page or a chapter, and the
// sentence a click on it sends the co-author. The data for whoever runs it that is not said yet makes one line, not one each.
import type { SayNote } from "../api.ts";
import type { AdventureChapter, AdventureDocument, Gap } from "../data.ts";
import { capitalized, foldedText, listText, t } from "../text.ts";

/** A line of what lacks: the gaps it says, one alone but for the data not said yet, which go together. */
export type Lack = Gap[];

/** The lines of what the document lacks in a chapter: the data not said yet with the opening, then the chapter's own; each page's under it. */
export function chapterLacks(document: AdventureDocument, chapter: AdventureChapter): Lack[]
{
    const unsaid = chapter.id === "opening" && document.gaps.length > 0 ? [document.gaps] : [];
    return [...unsaid, ...chapter.gaps.map((gap) => [gap])];
}

/** How many lines of what lacks a chapter shows, its pages' included. */
export function lacksCount(document: AdventureDocument, chapter: AdventureChapter): number
{
    const entries = (chapter.entries as { gaps: Gap[]; }[]).reduce((count, entry) => count + entry.gaps.length, 0);
    return chapterLacks(document, chapter).length + entries;
}

/** What a line says is missing, as it stands under its page or its chapter; for a code the page does not know, the engine's own sentence. */
export function lackLine(lack: Lack): string
{
    const [gap] = lack;
    const values = gap?.values ?? {};

    if (gap === undefined || gap.code === "unsaid") {
        return t("Still to say for whoever runs it: {entries}.", { entries: unsaidList(lack) });
    }

    const start = values.start ?? "";
    const lines: Partial<Record<Gap["code"], string>> = {
        "no-opening": t("The opening page, with where the adventure starts: still to write."),
        "opening-no-start": t("Where the adventure starts: still to say."),
        "start-not-a-place": values.type === undefined
            ? t("A page for {start}, where the adventure starts: still to write.", { start })
            : t("{start} is no place ({type}): where the adventure starts, still to say.", { start, type: typeLabel(values.type) }),
        "two-openings": t("Which of {pages} is the opening page: still to choose.", { pages: namesList(values.pages) }),
        "opening-no-text": t("The situation, the hooks, what happens if no one steps in: still to write."),
        "opening-no-links": t("Links to the pages to read first: still to add."),
        "opening-no-secret": t("The truths the characters may find out, each with the pages that lead to it: still to write."),
        "no-quest": t("A quest, with its goal and its steps: still to write."),
        "quest-no-steps": t("Its steps, as goals to tick: still to write."),
        "no-page": t("A page for {name}, which this page names: still to write.", { name: values.name ?? "" }),
        "creature-no-numbers": t("Its numbers, its own or a creature's of the game: still to give."),
        "fighter-no-numbers": t("Their numbers, since they may fight, their own or a creature's of the game: still to give."),
        "no-voice": t("How they speak: still to write."),
        "no-secret": values.type === "faction" ? t("Its secret, what the faction wants, fears and hides: still to write.") : t("Their secret, what they want, fear, hide and will do: still to write."),
        "place-no-text": t("What there is to do here: still to write."),
        "no-area": t("The adventure's area, a place that holds all its places, with a map of its own: still to make."),
        "place-no-position": t("Where it is on the adventure's map: still to give."),
        "place-no-map": t("Its map, since a fight may happen here: still to draw."),
    };
    return lines[gap.code] ?? gap.text;
}

/** How the page asks the co-author for what lacks, where it has the chat: `send` the sentence, never shown in the chat; `waits`, why not now, as the chat is closed. */
export interface AskCoauthor
{
    /** The sentence, with the note of what it asks, which the chat shows as the table's line. */
    send(prompt: string, note?: SayNote): void;
    waits?: string | undefined;
}

/** The note of a line of what lacks, for the chat to say what the author asked: of its page, or of the whole adventure. */
export function lackNote(lack: Lack): SayNote
{
    const page = lack[0]?.page;
    return page === undefined ? { code: "lack-asked" } : { code: "lack-asked", page };
}

/**
 * What a click on a line of what lacks sends the co-author, never shown in the chat: what is missing in the engine's words, where to check it still is, and
 * how to go on as agreed with the author. In English, as the co-author's instructions are: they answer in the adventure's language.
 */
export function lackPrompt(lack: Lack): string
{
    const page = lack[0]?.page;
    const missing = lack.map((gap) => gap.text).join("; ");
    const check = page === undefined ? "status" : `show ${page}`;
    return `The author asks you, from the adventure's document, for what it says is still missing: ${missing}. Check first with ${check} that it still is: if not, `
        + "say so in a line. Else fill it as you agreed with the author: propose, then write after their yes, unless they told you to write; ask them what only "
        + "they can know. Answer in the adventure's language.";
}

/**
 * Whether the author may write by hand what a line under page `page` lacks (D-642): only its text, a secret too, never fields nor other pages; what the
 * editor adds at the end to start it, an empty secret for a secret, nothing for text. Undefined where only the co-author fills it.
 */
export function handStart(lack: Lack, page: string): string | undefined
{
    const [gap] = lack;

    if (gap === undefined || lack.length > 1 || gap.page === undefined || foldedText(gap.page) !== foldedText(page)) {
        return undefined;
    }

    if (gap.code === "no-secret" || gap.code === "opening-no-secret") {
        return `> [!secret] ${t("Secret")}\n> `;
    }

    return gap.code === "opening-no-text" || gap.code === "place-no-text" ? "" : undefined;
}

/**
 * What a click on a page written by hand sends the co-author to check it (D-642), never shown in the chat: the spelling and the grammar, and the logic and
 * coherence with the rest of the adventure, then proposals, changing nothing before the author's yes. In English, as `lackPrompt`.
 */
export function checkPrompt(page: string): string
{
    return `The author wrote the page ${page} by hand on the adventure's document and asks you to check it. Read it with show ${page}, and what it names. Check `
        + "its spelling and grammar in the adventure's language, and its logic against the rest of the adventure: names, facts, places and distances, who knows "
        + "what, its secrets, the quests and the times, links to pages that exist, and what whoever runs it needs to know. Say in the chat what you find, briefly, "
        + "and propose each correction; write nothing before the author's yes. If all is well, say so in a line. Answer in the adventure's language.";
}

/** What a page is, by its type, in the page's language: a person, a faction, an event…; a type of a package's as written. */
export function typeLabel(type: string): string
{
    const types: Record<string, string> = { character: t("Person"), faction: t("Faction"), creature: t("Creature"), item: t("Item"), event: t("Event"), topic: t("Topic"), place: t("Place") };
    return types[type] ?? capitalized(type);
}

/** The names a gap's value lists, "Bruna; Oste", as the page's language lists them. */
function namesList(value: string | undefined): string
{
    return listText((value ?? "").split("; "));
}

/** The entries of the data not said yet, as words inside a sentence: the party, the levels, the length and the strong themes. */
function unsaidList(lack: Lack): string
{
    const words: Record<string, string> = { party: t("the party"), levels: t("the levels"), length: t("the length"), content: t("the strong themes") };
    return listText(lack.map((gap) => words[gap.values?.entry ?? ""] ?? gap.values?.entry ?? ""));
}
