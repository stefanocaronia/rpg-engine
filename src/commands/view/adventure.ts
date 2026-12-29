// The adventure's document on its author's dashboard (D-630): by chapters, composed by the engine from the pages with no rewriting, each page whole, secrets in
// the clear, and beside each part what it still lacks (D-629), for the author to ask the co-author.
import type { AdventureData } from "../../adventures/index.ts";
import { readSettings } from "../../campaign/index.ts";
import { comparableText } from "../../core/text.ts";
import { mapBlock } from "../../grid/index.ts";
import { type Page, pagesWithName, secretBlocks, textsIn } from "../../pages/index.ts";
import { minutesBetween, readGameDate } from "../../time/index.ts";
import { adventureChapters, adventureData, adventureGaps, chapterOf, type Gap, mattering, type Opening, openingOf } from "../shared/campaign/gaps.ts";
import { shownImage } from "../shared/campaign/images.ts";
import { type QuestMeasures, questMeasures } from "../shared/campaign/quests.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { measuresOf, roadsOf } from "../shared/places/index.ts";
import { authorBlock } from "../shared/sheet/shown/index.ts";
import { readPresent } from "../shared/time/time.ts";
import { authorQuests, type ShownQuest } from "./journal.ts";
import { authorMap, type MapRoad } from "./map.ts";
import { placeLook, shownName, shownPage } from "./page.ts";
import type { PlaceSight } from "./place/index.ts";
import type { ViewResult } from "./result.ts";
import { knownDocuments, knownEntries, type KnownEntry, type ShownDocument } from "./world.ts";

/**
 * A page as the author's view gives it (AUT-6), with its name, its type (none for a free page), its picture, a character's voice, whether a character matters,
 * an event's clock as the journal gives a quest's, and what it lacks.
 */
export type PageEntry = Extract<ViewResult, { kind: "page"; }> & {
    name: string;
    type?: string;
    picture?: { file: string; version: number; };
    voice?: string;
    matters?: true;
    clock?: QuestMeasures["clock"];
    gaps: Gap[];
};

/** The opening page, with the starting place's name and the pages its text links, to read first. */
export type OpeningEntry = PageEntry & { start?: string; readFirst: string[]; };

/** A quest as the journal gives it, with what it lacks. */
export type QuestEntry = ShownQuest & { gaps: Gap[]; };

/** A place as the world's list gives it, its page whole as the author reads it (AUT-6), whether it has a map, which look gives, whether the adventure starts there, and what it lacks. */
export type PlaceEntry = KnownEntry & { text: string; mapped?: true; start?: true; gaps: Gap[]; };

/** A road as the map gives it, with its stops and the km between them. */
export type RoadEntry = MapRoad & { road: true; gaps: Gap[]; };

/** A document as the world's list gives it, with what it lacks. */
export type DocumentEntry = ShownDocument & { gaps: Gap[]; };

/** A secret of a page: the page, the secret's name and its text. */
export interface SecretEntry
{
    page: string;
    name: string;
    text: string;
    gaps: Gap[];
}

/** A chapter of the document: its entries, and what it lacks that is no page's, as no quest at all. */
export type AdventureChapter =
    | { id: "opening"; entries: OpeningEntry[]; gaps: Gap[]; }
    | { id: "quests"; entries: QuestEntry[]; gaps: Gap[]; }
    | { id: "people" | "events" | "creatures" | "items" | "other"; entries: PageEntry[]; gaps: Gap[]; }
    | { id: "places"; entries: (PlaceEntry | RoadEntry)[]; gaps: Gap[]; }
    | { id: "documents"; entries: DocumentEntry[]; gaps: Gap[]; }
    | { id: "secrets"; entries: SecretEntry[]; gaps: Gap[]; };

/** The adventure's document (D-630): its title, premise and data for whoever runs it, the data not yet given, and its chapters; other only with entries. */
export interface AdventureDocument
{
    title: string;
    premise?: string;
    data: AdventureData;
    gaps: Gap[];
    chapters: AdventureChapter[];
}

/** The adventure's document of a campaign for writing, composed from its pages (D-630). */
export function adventureDocument(sight: PlaceSight): AdventureDocument
{
    const { root, context, world, knowledge } = sight;
    const settings = readSettings(root);
    const gaps = adventureGaps(root, context, world);
    const opening = openingOf(world);
    const matter = mattering(world, opening);
    const own = world.pages.filter((page) => page.system === undefined);
    const ofChapter = (id: string): Page[] => own.filter((page) => chapterOf(page, opening) === id).sort(byName);
    const gapsOf = (name: string): Gap[] => gaps.filter((gap) => gap.page === name);
    const entry = (page: Page): PageEntry => pageEntry(sight, page, matter.has(page), gapsOf(page.name));

    const ownGaps = (id: string): Gap[] => gaps.filter((gap) => gap.chapter === id && gap.page === undefined);

    // The opening page is in its own chapter alone, whatever else it is.
    const notOpening = (one: { name: string; }): boolean => one.name !== opening?.page.name;
    const characters = ofChapter("people").filter((page) => page.type === "character").sort((one, other) => Number(matter.has(other)) - Number(matter.has(one)));
    const documents = knownDocuments(root, context, world, knowledge).filter(notOpening);
    const chapters: AdventureChapter[] = [
        { id: "opening", entries: opening === undefined ? [] : [openingEntry(opening, entry(opening.page))], gaps: ownGaps("opening") },
        { id: "quests", entries: questEntries(sight, gapsOf).filter(notOpening), gaps: ownGaps("quests") },
        { id: "people", entries: [...characters, ...ofChapter("people").filter((page) => page.type !== "character")].map(entry), gaps: ownGaps("people") },
        { id: "places", entries: placeEntries(sight, opening, gapsOf).filter(notOpening), gaps: ownGaps("places") },
        { id: "events", entries: ofChapter("events").sort(byWhen).map(entry), gaps: ownGaps("events") },
        { id: "creatures", entries: ofChapter("creatures").map(entry), gaps: ownGaps("creatures") },
        { id: "items", entries: ofChapter("items").map(entry), gaps: ownGaps("items") },
        { id: "documents", entries: documents.map((document) => ({ ...document, gaps: gapsOf(document.name) })), gaps: ownGaps("documents") },
    ];
    // Every page no chapter holds, so that none is left out of the document: topics but the opening, free pages.
    const held = new Set(chapters.flatMap((chapter) => chapter.entries.map((one) => one.name)));
    const other = own.filter((page) => !held.has(page.name)).sort(byName);
    // The secrets of the pages in the order of the chapters.
    const pages = [...new Set(chapters.flatMap((chapter) => chapter.entries.map((one) => one.name)).concat(other.map((page) => page.name)))]
        .flatMap((name) => own.filter((page) => page.name === name).slice(0, 1));
    const secrets = pages.flatMap((page) => secretBlocks(page.body).map((secret) => ({ page: page.name, ...secret, gaps: [] })));
    return {
        title: settings.name,
        ...(settings.premise === undefined ? {} : { premise: settings.premise }),
        data: adventureData(root),
        gaps: gaps.filter((gap) => gap.chapter === undefined),
        chapters: [
            ...chapters,
            { id: "secrets", entries: secrets, gaps: [] },
            ...(other.length === 0 ? [] : [{ id: "other" as const, entries: other.map(entry), gaps: ownGaps("other") }]),
        ],
    };
}

/** The document in the chat's words: each chapter with how many entries and their names, and each thing it lacks on a line of its own. */
export function adventureText(document: AdventureDocument): string
{
    const lacks = (gaps: Gap[]): string[] => gaps.map((gap) => `  - still to write: ${gap.text}`);
    const titles: Record<(typeof adventureChapters)[number], string> = {
        opening: "Opening",
        quests: "Quests",
        people: "Characters and factions",
        places: "Places",
        events: "Events",
        creatures: "Creatures",
        items: "Items and treasure",
        documents: "Documents",
        secrets: "Secrets",
        other: "Other pages",
    };
    return [
        `${document.title}: the adventure's document.`,
        ...lacks(document.gaps),
        ...document.chapters.flatMap((chapter) => {
            const names = chapter.entries.map((one) => ("road" in one ? `${one.name} (road)` : "page" in one ? `${one.page}#${one.name}` : one.name));
            return [
                `${titles[chapter.id]} (${names.length})${names.length === 0 ? "" : `: ${[...new Set(names)].join(", ")}`}`,
                ...lacks([...chapter.gaps, ...chapter.entries.flatMap((one) => one.gaps)]),
            ];
        }),
    ].join("\n");
}

/** A page as the author's page view gives it: its text whole with secrets and comments, a character's or a creature's numbers, an item's data, its picture and voice. */
function pageEntry(sight: PlaceSight, page: Page, matters: boolean, gaps: Gap[]): PageEntry
{
    const { root, context, world, knowledge } = sight;
    const shown = shownPage(root, context, world, knowledge, page, page.type === "character" || page.type === "creature", authorBlock);
    const picture = shownImage(root, context, world, page);
    const voice = textsIn(page.fields.voice).join(" ").trim();
    const clock = page.type === "event" ? questMeasures(page, undefined).clock : undefined;
    return {
        ...shown,
        name: page.name,
        ...(page.type === undefined ? {} : { type: page.type }),
        ...(picture === undefined ? {} : { picture }),
        ...(voice === "" ? {} : { voice }),
        ...(matters ? { matters: true as const } : {}),
        ...(clock === undefined ? {} : { clock }),
        gaps,
    };
}

/** The opening page, with the name of the place it starts in and the pages to read first. */
function openingEntry(opening: Opening, page: PageEntry): OpeningEntry
{
    return { ...page, ...(opening.start === undefined ? {} : { start: opening.place?.name ?? opening.start }), readFirst: opening.readFirst.map((one) => one.name) };
}

/** Every quest as the journal gives it, the main ones first. */
function questEntries(sight: PlaceSight, gapsOf: (name: string) => Gap[]): QuestEntry[]
{
    const { root, context, world, knowledge } = sight;
    const named = (name: unknown): string | undefined => shownName(world, knowledge, name);
    const quests = authorQuests(root, world, knowledge, readPresent(root).date, named, (name) => placeLook(root, context, world, knowledge, name));
    return quests.toSorted((one, other) => Number(other.main) - Number(one.main)).map((quest) => ({ ...quest, gaps: gapsOf(quest.name) }));
}

/**
 * The places as the world's list gives them, as a tree along what holds what, the starting place's branch first; then the roads the map draws, with their stops
 * and the km between them. A road the map cannot draw, its stops without a point, stays among the places.
 */
function placeEntries(sight: PlaceSight, opening: Opening | undefined, gapsOf: (name: string) => Gap[]): (PlaceEntry | RoadEntry)[]
{
    const { root, context, world, knowledge } = sight;
    const system = campaignSystem(root, context);
    const roads = authorMap(sight, measuresOf(root, system), readSettings(root).name).roads;
    const drawn = new Set(roads.map((road) => road.name));
    const isRoad = roadsOf(world).pages;
    const places = knownEntries(root, context, world, knowledge, true).filter((place) => place.type === "place" && !(isRoad.has(place.name) && drawn.has(place.name)));
    const path = (place: KnownEntry): string[] => [...(place.within ?? [])].reverse().concat(place.name).map(comparableText);
    const start = opening?.place === undefined ? undefined : places.find((place) => place.name === opening.place?.name);
    const startPath = start === undefined ? [] : path(start);

    const compare = (one: string[], other: string[]): number => {
        const at = one.findIndex((name, index) => name !== other[index]);

        if (at < 0) {
            return one.length - other.length;
        }

        if (at >= other.length) {
            return 1;
        }

        return Number(other[at] === startPath[at]) - Number(one[at] === startPath[at]) || one[at].localeCompare(other[at]);
    };

    return [
        ...places.toSorted((one, other) => compare(path(one), path(other))).map((place) => ({
            ...place,
            ...placeText(sight, place.name),
            ...(place === start ? { start: true as const } : {}),
            gaps: gapsOf(place.name),
        })),
        ...roads.map((road) => ({ ...road, road: true as const, gaps: gapsOf(road.name) })),
    ];
}

/** A place's page whole as the author reads it, secrets and comments included, as a page entry has it, and whether it has a map. */
function placeText(sight: PlaceSight, name: string): { text: string; mapped?: true; }
{
    const { root, context, world, knowledge } = sight;
    const page = pagesWithName(world, name).find((one) => one.system === undefined);
    return page === undefined ? { text: "" } : { text: shownPage(root, context, world, knowledge, page, false, authorBlock).text, ...(mapBlock(page.body) === undefined ? {} : { mapped: true as const }) };
}

function byName(one: Page, other: Page): number
{
    return one.name.localeCompare(other.name);
}

/** Events in the order a master needs them (AUT-8): those with a date, earliest first; then those with a clock, the fullest first; then the others by name. */
function byWhen(one: Page, other: Page): number
{
    const [oneDate, otherDate] = [readGameDate(one.fields.date), readGameDate(other.fields.date)];
    const [oneClock, otherClock] = [questMeasures(one, undefined).clock, questMeasures(other, undefined).clock];
    const rank = (date: unknown, clock: unknown): number => (date !== undefined ? 0 : clock !== undefined ? 1 : 2);
    const fullness = (clock: QuestMeasures["clock"]): number => (clock === undefined ? 0 : clock.value / clock.max);

    if (rank(oneDate, oneClock) !== rank(otherDate, otherClock)) {
        return rank(oneDate, oneClock) - rank(otherDate, otherClock);
    }

    if (oneDate !== undefined && otherDate !== undefined) {
        return minutesBetween(otherDate, oneDate) || byName(one, other);
    }

    return fullness(otherClock) - fullness(oneClock) || byName(one, other);
}
