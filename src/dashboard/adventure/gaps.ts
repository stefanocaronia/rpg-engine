// What the adventure's document still lacks (D-629, D-630), in the page's own words by the engine's codes: the dashed line under a page or a chapter, and the
// request the author may put in the chat for the co-author. The data for whoever runs it that is not said yet makes one line, not one each.
import type { AdventureChapter, AdventureDocument, Gap } from "../data.ts";
import { capitalized, listText, t } from "../text.ts";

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
        "no-voice": t("How they speak: still to write."),
        "no-secret": values.type === "faction" ? t("Its secret, what the faction wants, fears and hides: still to write.") : t("Their secret, what they want, fear, hide and will do: still to write."),
        "place-no-text": t("What there is to do here: still to write."),
    };
    return lines[gap.code] ?? gap.text;
}

/** What the author asks the co-author for a line, as it goes into the chat's field; for a code the page does not know, the engine's own sentence. */
export function lackRequest(lack: Lack): string
{
    const [gap] = lack;
    const values = gap?.values ?? {};
    const page = gap?.page ?? "";

    if (gap === undefined || gap.code === "unsaid") {
        return t("Let's say for whoever runs the adventure: {entries}.", { entries: unsaidList(lack) });
    }

    const start = values.start ?? "";
    const requests: Partial<Record<Gap["code"], string>> = {
        "no-opening": t("Let's write the opening page: where the adventure starts, and how."),
        "opening-no-start": t("Let's decide where the adventure starts."),
        "start-not-a-place": values.type === undefined
            ? t("Let's write the page of {start}, where the adventure starts.", { start })
            : t("Let's decide where the adventure starts: {start} is no place ({type}).", { start, type: typeLabel(values.type) }),
        "two-openings": t("Let's choose which of {pages} is the opening page, and keep it the only one.", { pages: namesList(values.pages) }),
        "opening-no-text": t("Let's write the opening, {page}: the situation, the hooks, what happens if no one steps in.", { page }),
        "opening-no-links": t("In the opening, {page}, let's link the pages to read first.", { page }),
        "opening-no-secret": t("Let's write the secret of the opening, {page}: the truths the characters may find out, with the pages that lead to each.", { page }),
        "no-quest": t("Let's write a quest, with its goal and its steps."),
        "quest-no-steps": t("Let's write the steps of {page}.", { page }),
        "no-page": t("Let's write the page of {name}, which {page} names.", { name: values.name ?? "", page }),
        "creature-no-numbers": t("Let's give {page} its numbers.", { page }),
        "no-voice": t("Let's write how {page} speaks.", { page }),
        "no-secret": values.type === "faction"
            ? t("Let's write the secret of {page}: what the faction wants, fears and hides.", { page })
            : t("Let's write the secret of {page}: what they want, fear, hide and will do.", { page }),
        "place-no-text": t("Let's write what there is to do at {page}.", { page }),
    };
    return requests[gap.code] ?? gap.text;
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
