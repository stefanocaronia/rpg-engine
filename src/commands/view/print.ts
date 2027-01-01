// The adventure as its print lays it: the document of the Adventure section with what paper needs beside it, composed from the pages with no rewriting.
// Each entry's own data in words, each place's map for the master and, with nothing given away, for the players, the game system's pages the adventure uses once
// each with who uses them, and what is owed to others. Apart from the document, which its author's page reads again at every news.
import type { AdventureData } from "../../adventures/index.ts";
import { comparableText } from "../../core/text.ts";
import { formatAmount, readAmount } from "../../money/index.ts";
import {
    baseChain,
    containerFieldOf,
    declaredKind,
    environmentAt,
    isCoreField,
    isEmptyField,
    isStandardField,
    links,
    linksIn,
    type Page,
    pagesWithName,
    pagesWithNameOrAlias,
    parsePageReference,
    secretBlocks,
    systemPageNamed,
    textsIn,
    withoutComments,
    withoutSecretBlocks,
    type World,
} from "../../pages/index.ts";
import { broughtCredits, broughtThere, changesMade, creditsOnce, holdsSystemNumbers, isSourced } from "../shared/books/adventure-credits.ts";
import { installedAdventures } from "../shared/books/adventures.ts";
import { translatingTexts, wantTexts } from "../shared/books/system-texts.ts";
import { fights } from "../shared/campaign/gaps.ts";
import { campaignCoins } from "../shared/campaign/money.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { drawnKinds, placeGrid } from "../shared/places/index.ts";
import { authorBlock, type SheetGroupData } from "../shared/sheet/shown/index.ts";
import { type AdventureChapter, adventureDocument } from "./adventure.ts";
import { shownPage } from "./page.ts";
import { type PlaceSight, type ShownGrid, shownGrid } from "./place/index.ts";

/** A page of the adventure as its print lays it. Its texts keep their links as the pages write them, for the print to give each its page number. */
export interface PrintEntry
{
    name: string;
    type?: string;
    /** What a place, a road or a document is. */
    kind?: string;
    /** The place that holds it, the nearest. */
    within?: string;
    text: string;
    picture?: { file: string; version: number; };
    voice?: string;
    /** Where the adventure starts, by the opening page; or that this place is the one. */
    start?: string | true;
    main?: true;
    deadline?: string;
    clock?: { value: number; max: number; name?: string; };
    /** Its lists and links, each as the page writes it: who gives it, where it is, who brings it about, what it holds, what holds there, its coins. */
    giver?: string;
    place?: string;
    by?: string[];
    holds?: string[];
    around?: string[];
    coins?: string;
    /** The fields its author gave it that the engine and the game system do not read, as a reward: their names and their words. */
    more?: { name: string; value: string; }[];
    /** Those who may come to blows in a place, each with the numbers at hand in a fight. */
    fighters?: PrintFighter[];
    /** A road's stops, each with the km from the one before. */
    stops?: { name?: string; km: number; }[];
    /** Its numbers, when it has some of its own; else the page of the game system or of the adventure whose numbers it takes. */
    numbers?: SheetGroupData[];
    numbersOf?: string;
    /** A place's map as its author sees it, and as a sheet for the players: no name, no way, nothing hidden. */
    map?: ShownGrid;
    playersMap?: ShownGrid;
    /** A document's text without its secrets, as a sheet for the players. */
    playersText?: string;
}

/** Someone who may come to blows in a place: the values the game system keeps at hand in a fight, none where it names none, and the page with all their numbers. */
export interface PrintFighter
{
    name: string;
    values: SheetGroupData["values"];
    sheet: string;
}

/** A chapter of the print, with at least one entry. */
export interface PrintChapter
{
    id: Exclude<AdventureChapter["id"], "secrets">;
    entries: PrintEntry[];
}

/** A page of the game system the adventure uses, printed once, with the pages of the adventure that name it. */
export interface PrintUsed
{
    name: string;
    type?: string;
    by: string[];
    sheet: SheetGroupData[];
    text: string;
}

/** What the print owes to others: the game system's credit where its material is there, those of the adventures brought in, whether parts come from documents. */
export interface PrintCredits
{
    system?: string;
    brought: string[];
    sourced: boolean;
}

/** The adventure's print: its title, premise and data for whoever runs it, its chapters, the secrets a link may lead to, the system's pages it uses, the credits. */
export interface AdventurePrint
{
    title: string;
    premise?: string;
    data: AdventureData;
    chapters: PrintChapter[];
    secrets: { page: string; name: string; }[];
    used: PrintUsed[];
    credits: PrintCredits;
    /** The campaign's language, while the system's pages are being translated into it. */
    translating?: string;
}

/** The print of a campaign for writing's adventure, composed from its pages. */
export function adventurePrint(sight: PlaceSight): AdventurePrint
{
    const { root, context, world } = sight;
    const { title, premise, data, chapters } = adventureDocument(sight);
    const used = usedPages(world);
    const printed = chapters.flatMap((chapter): PrintChapter[] => (chapter.id === "secrets" || chapter.entries.length === 0 ? [] : [{ id: chapter.id, entries: chapterEntries(sight, chapter) }]));
    // The system's pages in the campaign's language, as the page that shows one asks for them.
    wantTexts(root, context, world, used.map((one) => one.page));
    const translating = translatingTexts(context, world);
    return {
        title,
        ...(premise === undefined ? {} : { premise }),
        data,
        chapters: printed,
        // Those of the texts it prints: a comment may hold one more.
        secrets: printed.flatMap((chapter) => chapter.entries).flatMap((entry) => secretBlocks(entry.text).map(({ name }) => ({ page: entry.name, name }))),
        used: used.map(({ page, by }) => usedEntry(sight, page, by)),
        credits: printCredits(sight, used.map((one) => one.page)),
        ...(translating === undefined ? {} : { translating }),
    };
}

/** The print in the chat's words: what it holds, for whoever asks from a terminal; the dashboard lays it. */
export function printText(print: AdventurePrint): string
{
    return `${print.title}, to print from the dashboard: ${print.chapters.map((chapter) => `${chapter.entries.length} in ${chapter.id}`).join(", ")}; ${print.used.length} pages of the game system.`;
}

/** A chapter's entries, each with what its page says that the document does not carry. */
function chapterEntries(sight: PlaceSight, chapter: Exclude<AdventureChapter, { id: "secrets"; }>): PrintEntry[]
{
    return chapter.entries.map((entry): PrintEntry => {
        const page = ownPage(sight.world, entry.name);
        const { picture, clock, main, deadline, start } = entry as Partial<{ picture: PrintEntry["picture"]; clock: PrintEntry["clock"]; main: boolean; deadline: { date: string; }; start: string | true; }>;
        const document = "document" in entry ? entry.document : undefined;
        const within = "within" in entry ? entry.within?.[0] : undefined;
        return {
            name: entry.name,
            ...(page?.type === undefined ? {} : { type: page.type }),
            ...("road" in entry || "kind" in entry && chapter.id === "places" ? kindOf(entry.kind) : kindOf(document)),
            ...(within === undefined ? {} : { within }),
            text: page === undefined ? "" : withoutComments(page.body).trim(),
            ...(picture === undefined ? {} : { picture }),
            ...("voice" in entry && entry.voice !== undefined ? { voice: entry.voice } : {}),
            ...(start === undefined ? {} : { start }),
            ...(main === true ? { main: true as const } : {}),
            ...(deadline === undefined ? {} : { deadline: deadline.date }),
            ...(clock === undefined ? {} : { clock }),
            ...("road" in entry ? { stops: entry.points.map(({ name, km }) => ({ ...(name === undefined ? {} : { name }), km })) } : {}),
            ...(page === undefined ? {} : pageData(sight, page)),
            ...(document === undefined || page === undefined ? {} : { playersText: withoutComments(withoutSecretBlocks(page.body)).trim() }),
        };
    });
}

function kindOf(kind: string | undefined): { kind?: string; }
{
    return kind === undefined || kind === "page" ? {} : { kind };
}

/** What a page's fields say, in words with their links, and its numbers and its maps. */
function pageData(sight: PlaceSight, page: Page): Partial<PrintEntry>
{
    const { root, context, world } = sight;
    const { fields, type } = page;
    const line = (field: string): string | undefined => textsIn(fields[field])[0];
    const container = containerFieldOf(type);
    // A place's places are entries of their own, which say where they are.
    const holds = container === undefined ? [] : textsIn(fields[container]).filter((entry) => type !== "place" || !linksIn(entry).some((name) => ownPage(world, name)?.type === "place"));
    const around = type !== "place" ? [] : environmentAt(world, page).filter(({ place, entry }) => place === page && !["biome", "fabric"].includes(comparableText(entry.name))).map(({ entry }) => `${entry.name}: ${entry.value}`);
    const coins = campaignCoins(root, context).coins ?? [];
    const purse = Object.fromEntries(coins.filter((coin) => fields[coin.name] !== undefined).map((coin) => [coin.name, fields[coin.name]]));
    const amount = Object.keys(purse).length === 0 ? undefined : readAmount(Object.entries(purse).map(([coin, count]) => `${count} ${coin}`).join(" "), coins);
    const told = ["voice", "giver", "place", "by", "start", "source", "real", ...Object.keys(purse)];
    const more = Object.entries(fields)
        .filter(([name]) => !told.includes(name) && !isCoreField(name) && !isStandardField(type, name) && declaredKind(world, name) === undefined)
        .map(([name, value]) => ({ name, value: textsIn(value).join(", ") }))
        .filter(({ value }) => value.trim() !== "");
    const giver = type === "quest" ? line("giver") : undefined;
    const place = type === "quest" || type === "event" ? line("place") : undefined;
    const by = type === "event" ? textsIn(fields.by) : [];
    return {
        ...(giver === undefined ? {} : { giver }),
        ...(place === undefined ? {} : { place }),
        ...(by.length === 0 ? {} : { by }),
        ...(holds.length === 0 ? {} : { holds }),
        ...(around.length === 0 ? {} : { around }),
        ...(amount === undefined ? {} : { coins: formatAmount(amount, coins) }),
        ...(more.length === 0 ? {} : { more }),
        ...numbersOf(sight, page),
        ...(type === "place" ? fightersAt(sight, page) : {}),
        ...placeMaps(sight, page),
    };
}

/** A page's own numbers whole, with what they build on; without any, the page it derives from that has them. */
function numbersOf(sight: PlaceSight, page: Page): { numbers?: SheetGroupData[]; numbersOf?: string; }
{
    const { root, context, world, knowledge } = sight;
    const holder = isLiving(page) ? numbersPage(world, page) : page;

    if (holder !== page) {
        return holder === undefined ? {} : { numbersOf: holder.name };
    }

    const sheet = shownPage(root, context, world, knowledge, page, isLiving(page), authorBlock).sheet.filter((group) => group.values.length > 0);
    return sheet.length === 0 ? {} : { numbers: sheet };
}

/** The page that has someone's numbers: their own, else the nearest they derive from; none without any. */
function numbersPage(world: World, page: Page): Page | undefined
{
    const hasOwn = (one: Page): boolean => Object.entries(one.fields).some(([name, value]) => declaredKind(world, name) !== undefined && !isStandardField(one.type, name) && !isEmptyField(value));
    return hasOwn(page) ? page : baseChain(world, page).find((one) => one.type === "creature" && (one.system !== undefined || hasOwn(one)));
}

function isLiving(page: Page): boolean
{
    return page.type === "character" || page.type === "creature";
}

/**
 * Who may come to blows in a place, among those it holds and those its text names: a creature, or a character tagged fights. Each has the fields the game system
 * keeps at hand in a fight (sheet-cards at-hand), in its order, or what its sheet shows beside one a creature has not, as speed by the walking worked out from
 * it; the groups at hand, as the attacks, stay on the whole sheet.
 */
function fightersAt(sight: PlaceSight, place: Page): { fighters?: PrintFighter[]; }
{
    const { root, context, world, knowledge } = sight;
    const names = [...Object.values(place.fields).flatMap(linksIn), ...links(withoutComments(place.body)).map((link) => link.page)].map((link) => parsePageReference(link).name);
    const there = new Set(names.flatMap((name) => pagesWithNameOrAlias(world, name).find((one) => one.system === undefined) ?? systemPageNamed(world, name) ?? []));
    const system = campaignSystem(root, context);
    const besides = new Map((system?.sheet ?? []).flatMap((group) => group.entries).map((entry) => [comparableText(entry.field), entry.beside]));
    const atHand = (system?.sheetCards?.atHand ?? []).map((field) => [field, besides.get(comparableText(field))]);
    const fighters = [...there].filter((page) => page.type === "creature" || page.type === "character" && fights(page)).flatMap((page): PrintFighter[] => {
        const holder = numbersPage(world, page);

        if (holder === undefined) {
            return [];
        }

        const values = atHand.length === 0 ? [] : shownPage(root, context, world, knowledge, page, true, authorBlock).sheet.flatMap((group) => group.values);
        const named = (field: string | undefined): PrintFighter["values"][number] | undefined => values.find((value) => field !== undefined && comparableText(value.field) === comparableText(field));
        return [{ name: page.name, values: atHand.flatMap(([field, beside]) => named(field) ?? named(beside) ?? []), sheet: holder.name }];
    });
    return fighters.length === 0 ? {} : { fighters };
}

/**
 * A place's map for the master, and the players' sheet of it: the same squares with nothing hidden, no name of a thing, no one on it and no way told; a secret
 * door is a wall there, whether its page says it hidden or not.
 */
function placeMaps(sight: PlaceSight, page: Page): { map?: ShownGrid; playersMap?: ShownGrid; }
{
    const written = placeGrid(page)?.grid;

    if (written === undefined) {
        return {};
    }

    const { author: _author, ...knowledge } = sight.knowledge;
    const seen = shownGrid({ ...sight, knowledge }, page, { ...written, features: written.features.map((feature) => (feature.kind === "secret-door" ? { ...feature, hidden: true } : feature)) });
    return {
        map: shownGrid(sight, page, written),
        playersMap: { ...seen, legend: seen.legend.map((feature) => ({ ...feature, name: "" })), exits: seen.exits.map(({ square }) => ({ square })), at: [] },
    };
}

/** The game system's pages the adventure names, in a field or in a text, each with the pages of the adventure that do; by type, then by name. */
function usedPages(world: World): { page: Page; by: string[]; }[]
{
    const used = new Map<Page, string[]>();

    for (const page of world.pages.filter((one) => one.system === undefined)) {
        const names = [...Object.values(page.fields).flatMap(linksIn), ...links(withoutComments(page.body)).map((link) => link.page)].map((link) => parsePageReference(link).name);

        for (const name of new Set(names)) {
            const found = pagesWithNameOrAlias(world, name).some((one) => one.system === undefined) ? undefined : systemPageNamed(world, name);
            const by = found === undefined ? [] : used.get(found) ?? [];

            if (found !== undefined && !by.includes(page.name)) {
                used.set(found, [...by, page.name]);
            }
        }
    }

    const order = ["creature", "character", "item"];
    const rank = (page: Page): number => (order.includes(page.type ?? "") ? order.indexOf(page.type ?? "") : order.length);
    return [...used].map(([page, by]) => ({ page, by })).sort((one, other) => rank(one.page) - rank(other.page) || one.page.name.localeCompare(other.page.name));
}

function usedEntry(sight: PlaceSight, page: Page, by: string[]): PrintUsed
{
    const { root, context, world, knowledge } = sight;
    const shown = shownPage(root, context, world, knowledge, page, isLiving(page), authorBlock);
    return { name: page.name, ...(page.type === undefined ? {} : { type: page.type }), by, sheet: shown.sheet.filter((group) => group.values.length > 0), text: withoutComments(shown.text).trim() };
}

/** What the print owes: the system's credit only where it prints the system's material, a page of it or numbers in its fields; the others' as they came, without it. */
function printCredits(sight: PlaceSight, used: Page[]): PrintCredits
{
    const { root, context, world } = sight;
    const system = campaignSystem(root, context);
    const own = world.pages.filter((page) => page.system === undefined);
    const usesSystem = used.length > 0 || own.some((page) => holdsSystemNumbers(page.fields, system?.fields ?? {}));
    const ofSystem = usesSystem ? system?.attribution?.trim() : undefined;
    const said = new Set(creditsOnce(ofSystem === undefined ? [] : [ofSystem]));
    const paths = new Set([...own.map((page) => page.path), ...used.flatMap((page) => (page.layer === undefined ? [] : [page.layer.path]))]);
    return {
        ...(ofSystem === undefined ? {} : { system: ofSystem }),
        brought: creditsOnce(broughtCredits(broughtThere(installedAdventures(root), paths, new Set(drawnKinds(own).keys())))).filter((credit) => !said.has(credit.replace(changesMade, "").trim())),
        sourced: own.some((page) => isSourced(page.fields)) || used.some((page) => isSourced(page.fields, page)),
    };
}

/** The campaign's own page by this name. */
function ownPage(world: World, name: string): Page | undefined
{
    return pagesWithName(world, name).find((page) => page.system === undefined);
}
