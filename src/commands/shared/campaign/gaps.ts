// What an adventure being written still lacks (D-629, D-630): the gaps the engine counts, each with a stable code the dashboard translates and a sentence for the
// co-author; status says the certain ones, the adventure's document shows them all, and the export waits for those that make it unplayable.
import { type AdventureData, readAdventureData } from "../../../adventures/index.ts";
import { readOneSetting, readSettings } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { comparableText, withArticle } from "../../../core/text.ts";
import { mapBlock } from "../../../grid/index.ts";
import { goalsIn, links, linksIn, mapOf, missingLinks, type Page, pagesWithName, readMapField, secretNames, textsIn, withoutSecretBlocks, type World } from "../../../pages/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { positionOf } from "../places/index.ts";
import { authorBlock } from "../sheet/shown/index.ts";
import { campaignSystem } from "./world.ts";

/** The chapters of an adventure's document, in its order (D-630); other holds every page none of the others does. */
export const adventureChapters = ["opening", "quests", "people", "places", "events", "creatures", "items", "documents", "secrets", "other"] as const;

export type AdventureChapterId = (typeof adventureChapters)[number];

/** What an adventure lacks, most important first: those that stop the export, the opening's, the quests', names without a page, then the pages' own. */
export const gapCodes = [
    "no-opening",
    "opening-no-start",
    "start-not-a-place",
    "two-openings",
    "opening-no-text",
    "opening-no-links",
    "opening-no-secret",
    "no-quest",
    "quest-no-steps",
    "no-page",
    "creature-no-numbers",
    "fighter-no-numbers",
    "no-voice",
    "no-secret",
    "place-no-text",
    "no-area",
    "place-no-position",
    "place-no-map",
    "unsaid",
] as const;

export type GapCode = (typeof gapCodes)[number];

// How a gap's value lists names, as pages="Bruna; Oste".
const listSeparator = "; ";

/**
 * Something the adventure lacks: its code and values, which the dashboard says in its language; the page it is of, the chapter it shows in, none for the
 * adventure's data; whether it stops the export; whether status says it (D-629), and the co-author's sentence.
 */
export interface Gap
{
    code: GapCode;
    values?: Record<string, string>;
    page?: string;
    chapter?: AdventureChapterId;
    stops?: true;
    certain?: true;
    text: string;
}

/**
 * The adventure's opening page (ADV-7): the first by name of the campaign's pages tagged opening, all of which `tagged` lists; the place its start names, else
 * the page of another type it names; and the pages its text links outside its secrets, to read first.
 */
export interface Opening
{
    page: Page;
    tagged: Page[];
    start?: string;
    place?: Page;
    notAPlace?: Page;
    readFirst: Page[];
}

/** Everything the adventure of a campaign for writing still lacks, most important first. */
export function adventureGaps(root: string, context: Context, world: World): Gap[]
{
    const system = campaignSystem(root, context);
    const opening = openingOf(world);
    const own = world.pages.filter((page) => page.system === undefined);
    const quests = own.filter((page) => page.type === "quest");
    const matter = mattering(world, opening);
    // Each gap of a page shows in the one chapter that page is in.
    const of = (page: Page): { page: Page; chapter: AdventureChapterId; } => ({ page, chapter: chapterOf(page, opening) });
    const gaps = [
        ...openingGaps(opening),
        ...(quests.length === 0 ? [gap("no-quest", { chapter: "quests" })] : []),
        ...quests.filter((page) => goalsIn(page.body).goals.length === 0).map((page) => gap("quest-no-steps", of(page))),
        ...unwrittenNames(world).map(({ name, pages }) => gap("no-page", { ...of(pages[0]), values: { name, pages: pages.map((page) => page.name).join(listSeparator) } })),
        ...(declaresNumbers(system) ? own.filter((page) => page.type === "creature" && !hasNumbers(world, system, page)).map((page) => gap("creature-no-numbers", of(page))) : []),
        // A character is asked numbers only once tagged as one who may fight (D-634 (3)): one who only speaks needs none.
        ...(declaresNumbers(system) ? own.filter((page) => page.type === "character" && fights(page) && !hasNumbers(world, system, page)).map((page) => gap("fighter-no-numbers", of(page))) : []),
        ...own.filter((page) => matter.has(page) && isEmpty(page.fields.voice)).map((page) => gap("no-voice", of(page))),
        ...own.filter((page) => matter.has(page) && secretNames(page.body).length === 0).map((page) => gap("no-secret", of(page))),
        // Every faction is asked its secret, never a voice: a faction speaks through its people.
        ...own.filter((page) => page.type === "faction" && secretNames(page.body).length === 0).map((page) => gap("no-secret", { ...of(page), values: { type: "faction" } })),
        ...own.filter((page) => page.type === "place" && page.fields.stops === undefined && page.body.trim() === "").map((page) => gap("place-no-text", of(page))),
        ...mapGaps(world, own).map(({ code, page }) => gap(code, page === undefined ? { chapter: "places" } : of(page))),
        // Where a foe waits, the map is ready, as the author's plan would have it (D-635).
        ...own.filter((page) => page.type === "place" && mapBlock(page.body) === undefined && holdsAFight(world, page)).map((page) => gap("place-no-map", of(page))),
        ...unsaid(adventureData(root), takesLevels(root, context)).map((entry) => gap("unsaid", { values: { entry } })),
    ];
    return gaps.sort((one, other) => gapCodes.indexOf(one.code) - gapCodes.indexOf(other.code));
}

/** The opening of the adventure, as status, the document and the export find it (ADV-7); undefined while no page is tagged opening. */
export function openingOf(world: World): Opening | undefined
{
    const tagged = taggedOpening(world.pages.filter((one) => one.system === undefined));
    const page = tagged[0];

    if (page === undefined) {
        return undefined;
    }

    const start = linkOrText(page.fields.start);
    const named = start === undefined ? [] : pagesWithName(world, start).filter((one) => one.system === undefined);
    const place = named.find((one) => one.type === "place");
    const notAPlace = place === undefined ? named[0] : undefined;
    const readFirst = linkedPages(world, withoutSecretBlocks(page.body)).filter((one) => one !== page);
    return { page, tagged, ...(start === undefined ? {} : { start }), ...(place === undefined ? {} : { place }), ...(notAPlace === undefined ? {} : { notAPlace }), readFirst };
}

/** The pages tagged opening among these, by name: the first is the adventure's opening, wherever it is looked for. */
export function taggedOpening<Tagged extends { name: string; fields: Record<string, unknown>; }>(pages: Tagged[]): Tagged[]
{
    return pages.filter((page) => textsIn(page.fields.tags).some((tag) => comparableText(tag) === "opening")).toSorted((one, other) => one.name.localeCompare(other.name));
}

/** The chapter of the adventure's document a page of the campaign belongs to (D-630). */
export function chapterOf(page: Page, opening: Opening | undefined): Exclude<AdventureChapterId, "secrets">
{
    if (page === opening?.page) {
        return "opening";
    }

    const byType: Record<string, Exclude<AdventureChapterId, "secrets">> = { quest: "quests", character: "people", faction: "people", place: "places", event: "events", creature: "creatures" };
    // An item is a document where it has one to read, else among the adventure's items and treasure (D-634 (2)).
    return byType[page.type ?? ""] ?? (page.type === "item" ? (isEmpty(page.fields.document) ? "items" : "documents") : "other");
}

/** The characters who matter to an adventure (D-629): the main ones, those its opening links, its secrets included, and the givers of its quests. */
export function mattering(world: World, opening: Opening | undefined): Set<Page>
{
    const own = world.pages.filter((page) => page.system === undefined);
    const givers = new Set(own.filter((page) => page.type === "quest").map((page) => linkOrText(page.fields.giver)).filter((name) => name !== undefined).map(comparableText));
    const linked = new Set(opening === undefined ? [] : linkedPages(world, opening.page.body));
    const main = (page: Page): boolean => textsIn(page.fields.kind).some((kind) => comparableText(kind) === "main");
    return new Set(own.filter((page) => page.type === "character" && (main(page) || linked.has(page) || givers.has(comparableText(page.name)))));
}

/** Whether a character tagged fights may come to blows, and so needs numbers as a creature does (D-634 (3)). */
export function fights(page: Page): boolean
{
    return textsIn(page.fields.tags).some((tag) => comparableText(tag) === "fights");
}

/** The data for whoever runs the adventure, as campaign.yaml keeps them; none where they do not read. */
export function adventureData(root: string): AdventureData
{
    try {
        return readAdventureData(readOneSetting(root, "adventure"));
    } catch {
        return {};
    }
}

/** Whether the adventure says its levels: a game system without levels takes an adventure without them (D-163), and one not yet chosen may have them. */
export function takesLevels(root: string, context: Context): boolean
{
    return readSettings(root).system === undefined || campaignSystem(root, context)?.progression?.level !== undefined;
}

/** A gap with its sentence, built here alone. */
function gap(code: GapCode, where: { page?: Page; chapter?: AdventureChapterId; values?: Record<string, string>; } = {}): Gap
{
    const values = where.values ?? {};
    const page = where.page?.name;
    const stops = code === "no-opening" || code === "opening-no-start" || code === "start-not-a-place";
    const certain = !["no-voice", "no-secret", "place-no-text"].includes(code);
    return {
        code,
        ...(Object.keys(values).length === 0 ? {} : { values }),
        ...(page === undefined ? {} : { page }),
        ...(where.chapter === undefined ? {} : { chapter: where.chapter }),
        ...(stops ? { stops: true as const } : {}),
        ...(certain ? { certain: true as const } : {}),
        text: gapText(code, page ?? "", values),
    };
}

/** What the adventure lacks, in the co-author's words, as a thing still to write. */
function gapText(code: GapCode, page: string, values: Record<string, string>): string
{
    const texts: Record<GapCode, string> = {
        "no-opening": "an opening page, tagged opening, with start naming the starting place",
        "opening-no-start": `a start on the opening ${page}, naming the starting place`,
        "start-not-a-place": values.type === undefined
            ? `a place page for ${values.start ?? ""}, which the opening ${page} starts in`
            : `a place for start on the opening ${page}: ${values.start ?? ""} is ${withArticle(values.type)}, and start names the place the adventure starts in`,
        "two-openings": `the tag opening on one page alone, where ${namesText(values.pages)} have it: the adventure opens with ${page}`,
        "opening-no-text": `the text of the opening ${page}: the situation, the hooks, what happens if no one steps in`,
        "opening-no-links": `links in the opening ${page} to the pages to read first`,
        "opening-no-secret": `a secret in the opening ${page}: every truth the characters may find out, a line each, linking the pages that lead to it`,
        "no-quest": "a quest, with its goal and its steps",
        "quest-no-steps": `the steps of the quest ${page}, as goals to tick (- [ ] …)`,
        "no-page": `a page for ${values.name ?? ""}, which ${namesText(values.pages)} ${values.pages?.includes(listSeparator) === true ? "link" : "links"}: ask the author who or what it is`,
        "creature-no-numbers": `the numbers of the creature ${page}, its own or from a creature of the game system`,
        "fighter-no-numbers": `the numbers of ${page}, who may fight, their own or from a creature of the game system`,
        "no-voice": `a line in voice on how ${page} speaks`,
        "no-secret": values.type === "faction" ? `a secret of the faction ${page}: what it wants, fears and hides` : `a secret of ${page}'s part in it: what they want, fear, hide and will do`,
        "place-no-text": `the text of the place ${page}: what there is to do there`,
        "no-area": "the adventure's area, a place that holds all its places, as the valley or the coast it is set in, never a town, with map own: the adventure's own map, apart from any world",
        "place-no-position": `the position of ${page} on the adventure's map, inside its area, from another place there, such as 300 m NE of [[…]]`,
        "place-no-map": `the map of ${page}, where a fight may happen: a map block, the author's plan if there is one, with what stands there in its legend`,
        unsaid: `the ${values.entry ?? ""} for whoever runs it`,
    };
    return texts[code];
}

/** The opening's gaps (D-629): none tagged, its start missing or naming no place, which stop the export; its text, its links and its secret. */
function openingGaps(opening: Opening | undefined): Gap[]
{
    if (opening === undefined) {
        return [gap("no-opening", { chapter: "opening" })];
    }

    const { page, tagged, start, place, notAPlace } = opening;
    const where = { page, chapter: "opening" as const };
    const kind: Record<string, string> = notAPlace === undefined ? {} : { type: notAPlace.type ?? "page" };
    return [
        ...(start === undefined ? [gap("opening-no-start", where)] : place === undefined ? [gap("start-not-a-place", { ...where, values: { start, ...kind } })] : []),
        ...(tagged.length > 1 ? [gap("two-openings", { ...where, values: { pages: tagged.map((one) => one.name).join(listSeparator) } })] : []),
        ...(page.body.trim() === "" ? [gap("opening-no-text", where)] : []),
        ...(opening.readFirst.length === 0 ? [gap("opening-no-links", where)] : []),
        ...(secretNames(page.body).length === 0 ? [gap("opening-no-secret", where)] : []),
    ];
}

/** The data not yet given for whoever runs it that D-629 counts: the party, the levels where the system has them, the length and the strong themes. */
function unsaid(data: AdventureData, levels: boolean): string[]
{
    return (["party", "levels", "length", "content"] as const).filter((entry) => data[entry] === undefined && (entry !== "levels" || levels));
}

// The kinds of field that are numbers a foe is run with.
const numberKinds: readonly string[] = ["counter", "number", "at-least", "modifier", "bonus"];

/** Whether the game system declares numbers a creature is run with; free play declares none. */
function declaresNumbers(system: GameSystem | undefined): system is GameSystem
{
    return Object.values(system?.fields ?? {}).some((kind) => numberKinds.includes(kind));
}

/**
 * The adventure's map (D-636): its area, a place with a map of its own that holds the rest, else that gap alone; then each place that is not on that map with
 * a point, its own, its road's or a holder's there. The area itself and the roads need none.
 */
function mapGaps(world: World, own: Page[]): { code: "no-area" | "place-no-position"; page?: Page; }[]
{
    const places = own.filter((page) => page.type === "place");

    if (places.length === 0) {
        return [];
    }

    if (!places.some((page) => readMapField(page.fields.map) !== undefined)) {
        return [{ code: "no-area" }];
    }

    return places
        .filter((page) => readMapField(page.fields.map) === undefined && isEmpty(page.fields.stops) && (mapOf(world, page).root === undefined || positionOf(world, page) === undefined))
        .map((page) => ({ code: "place-no-position", page }));
}

/** Whether a fight may happen in a place: it holds a character tagged fights or made from a creature, or its text, secrets too, names a kind of creature. */
function holdsAFight(world: World, place: Page): boolean
{
    const held = linksIn(place.fields.contains).flatMap((name) => pagesWithName(world, name));
    const named = links(place.body).flatMap((link) => pagesWithName(world, link.page));
    return held.some((page) => fights(page) || !isEmpty(page.fields.creature)) || named.some((page) => page.type === "creature");
}

/** Whether a creature or a character has numbers, its own or from the creature of the system it derives from, as its author reads its block (AUT-6). */
function hasNumbers(world: World, system: GameSystem, page: Page): boolean
{
    return authorBlock(world, system, page).some((group) => group.values.some((value) => value.kind !== undefined && numberKinds.includes(value.kind)));
}

function isEmpty(value: unknown): boolean
{
    return textsIn(value).every((text) => text.trim() === "");
}

/** The page a field names: its link's, else its text as written; undefined for none. */
function linkOrText(value: unknown): string | undefined
{
    const written = textsIn(value)[0]?.trim();
    return written === undefined || written === "" ? undefined : (links(written)[0]?.page ?? written);
}

/** The campaign's pages a text links, each name once, in the order first linked. */
function linkedPages(world: World, text: string): Page[]
{
    const names = [...new Set(links(text).map((link) => comparableText(link.page)))];
    return names.flatMap((name) => pagesWithName(world, name).filter((one) => one.system === undefined).slice(0, 1));
}

/** Each name cited without a page, once however it is written (as validate counts them), with every page that cites it, the first first. */
function unwrittenNames(world: World): { name: string; pages: Page[]; }[]
{
    const names = new Map<string, { name: string; pages: Page[]; }>();

    for (const { page, name } of missingLinks(world)) {
        const known = names.get(comparableText(name)) ?? { name, pages: [] };

        if (!known.pages.includes(page)) {
            known.pages.push(page);
        }

        names.set(comparableText(name), known);
    }

    return [...names.values()];
}

/** "A", "A and B", "A, B and C": the names a value lists, as a sentence says them. */
function namesText(value: string | undefined): string
{
    const names = (value ?? "").split(listSeparator);
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1) ?? ""}`;
}
