// The author's view of a campaign for writing (D-625, AUT-6): the map, the world and the characters in the clear, as to a player who knows everything; nothing
// is played there, so no party, place, scene, diary nor rolls.
import { basename } from "node:path";
import { readSettings } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { comparableText } from "../../core/text.ts";
import { pagesWithName, parsePageReference, systemPagesTitled, titledMessage } from "../../pages/index.ts";
import { formatGameDate } from "../../time/index.ts";
import { translatingTexts, wantTexts } from "../shared/books/system-texts.ts";
import { campaignProblems } from "../shared/campaign/problems.ts";
import { campaignSystem, campaignWorld } from "../shared/campaign/world.ts";
import { authorKnowledge, knownPart } from "../shared/characters/knowledge.ts";
import { masterMood } from "../shared/characters/moods.ts";
import { importShown } from "../shared/imports/progress.ts";
import { measuresOf } from "../shared/places/index.ts";
import { authorBlock, sheetGroup } from "../shared/sheet/shown/index.ts";
import { calendarDayOf, readPresent } from "../shared/time/time.ts";
import { adventureDocument } from "./adventure.ts";
import { authorQuests } from "./journal.ts";
import { shownLayers } from "./layers.ts";
import { authorMap } from "./map.ts";
import { knownPage, placeLook, shownName, shownPage } from "./page.ts";
import { type PlaceSight, shownPlaceGrid } from "./place/index.ts";
import { adventurePrint } from "./print.ts";
import type { ViewResult } from "./result.ts";
import { streetsShown } from "./streets.ts";
import { shownWords } from "./words.ts";
import { knownDocuments, knownEntries, shownCalendar } from "./world.ts";

/** What view takes that the author's view reads; the diary and the rolls are ignored, as nothing is played. */
export interface AuthorInput
{
    page?: string;
    map?: boolean;
    streets?: string;
    journal?: boolean;
    world?: boolean;
    adventure?: boolean;
    print?: boolean;
    look?: string;
    as?: string;
    focus?: string;
}

/** The setup of a campaign for writing (AUT-6): its name and whether it is still its folder's; no mode, nothing missing, no questions. */
export function authorSetup(root: string): Extract<ViewResult, { kind: "setup"; }>
{
    const name = readSettings(root).name;
    return { kind: "setup", writing: true, name, folderName: comparableText(name) === comparableText(basename(root)), missing: [], questions: [] };
}

/**
 * The view of a campaign for writing (AUT-6): every page and secret in the clear, the quests planned too, the map without a party; alone, the campaign with no
 * party. Never a character's view: as and focus are refused.
 */
export function authorView(root: string, context: Context, input: AuthorInput): ViewResult
{
    if (input.as !== undefined || input.focus !== undefined) {
        throw new Error(`Leave ${input.as === undefined ? "focus" : "as"} out: while an adventure is written there is no character's view: its author sees everything.`);
    }

    const world = campaignWorld(root, context);
    const knowledge = authorKnowledge(world);
    const sight: PlaceSight = { root, context, world, knowledge, party: [] };
    const system = campaignSystem(root, context);
    const now = readPresent(root).date;
    const named = (name: unknown): string | undefined => shownName(world, knowledge, name);
    const quests = (): ReturnType<typeof authorQuests> => authorQuests(root, world, knowledge, now, named, (name) => placeLook(root, context, world, knowledge, name));

    if (input.adventure === true) {
        refuseMixed([input.page, input.map, input.streets, input.journal, input.world], "Give adventure alone: it is the whole adventure by chapters, apart from the page, the map, the journal and the world.");
        return { kind: "adventure", ...adventureDocument(sight) };
    }

    // The adventure laid for paper, whole and heavier than the document, asked once by the page that prints it.
    if (input.print === true) {
        refuseMixed([input.page, input.map, input.streets, input.journal, input.world, input.look], "Give print alone: it is the whole adventure for its print, apart from the page, the map, the journal and the world.");
        return { kind: "print", ...adventurePrint(sight) };
    }

    if (input.look !== undefined) {
        refuseMixed([input.page, input.map, input.streets, input.journal, input.world], "Give look alone: it is a place's map, apart from the page, the map, the journal and the world.");
        return lookAt(sight, input.look);
    }

    if (input.world === true) {
        refuseMixed([input.page, input.map, input.journal], "Give world alone: it is every page of the adventure and the calendar, apart from the page, the map and the journal.");
        return {
            kind: "world",
            known: knownEntries(root, context, world, knowledge, true),
            documents: knownDocuments(root, context, world, knowledge),
            calendar: shownCalendar(root, context, { quests: quests(), chapters: [] }, true),
        };
    }

    if (input.journal === true) {
        refuseMixed([input.page, input.map], "Give journal alone: it is every quest of the adventure, apart from the page and the map.");
        return { kind: "journal", ...(now === undefined ? {} : { now: formatGameDate(now) }), quests: quests(), chapters: [], thoughts: [], diarists: [], book: [] };
    }

    if (input.map === true || input.streets !== undefined) {
        refuseMixed([input.page], "Give map alone: it is the world map, apart from the page.");
    }

    if (input.page !== undefined && input.page.trim() !== "") {
        return authorPage(root, context, sight, input.page);
    }

    if (input.map === true) {
        return { kind: "map", ...authorMap(sight, measuresOf(root, system), readSettings(root).name) };
    }

    if (input.streets !== undefined) {
        const streets = streetsShown(sight, input.streets);

        if (streets === undefined) {
            throw new Error(`${input.streets} is no real city of this adventure: the map's real names them.`);
        }

        return { kind: "streets", ...streets };
    }

    const settings = readSettings(root);
    const words = shownWords(root, context, world, settings.language);
    const today = now === undefined ? undefined : calendarDayOf(root, context, now.day);
    const importing = importShown(root);
    const textsTranslating = translatingTexts(context, world);
    const layers = shownLayers(world, knowledge, system, measuresOf(root, system));
    return {
        kind: "overview",
        campaign: settings.name,
        ...(settings.language === undefined ? {} : { language: settings.language }),
        ...(words === undefined ? {} : { words }),
        ...(system === undefined || Object.keys(system.sheetVerbs).length === 0 ? {} : { verbs: system.sheetVerbs }),
        ...(system === undefined ? {} : { system: { name: system.name, title: system.title, ...(system.attribution === undefined ? {} : { attribution: system.attribution }) } }),
        ...(now === undefined ? {} : { now: formatGameDate(now) }),
        ...(today === undefined ? {} : { calendar: today }),
        master: { mood: masterMood(root) },
        party: [],
        quests: [],
        diary: [],
        total: 0,
        rolls: [],
        rollsTotal: 0,
        problems: campaignProblems(root, world, context).length,
        ...(importing === undefined ? {} : { importing }),
        ...(textsTranslating === undefined ? {} : { textsTranslating }),
        ...(layers.length === 0 ? {} : { layers }),
        writing: true,
    };
}

/** A place of the adventure with its map as its author sees it, what is hidden marked: what its card draws, apart from its text. */
function lookAt(sight: PlaceSight, asked: string): ViewResult
{
    const place = pagesWithName(sight.world, asked).find((page) => page.system === undefined && page.type === "place");
    const map = place === undefined ? undefined : shownPlaceGrid(sight, place);

    if (place === undefined || map === undefined) {
        throw new Error(`${asked} is no place of this adventure with a map: look takes one whose page has a map block.`);
    }

    return { kind: "look", place: { name: place.name, within: [], around: [], text: "", here: [], map } };
}

/**
 * A page whole, or one section or secret of it (AUT-6): every section and secret in the clear; a character's or a creature's numbers as the party's sheets or
 * stat blocks, a thing's block.
 */
function authorPage(root: string, context: Context, sight: PlaceSight, asked: string): ViewResult
{
    const { world, knowledge } = sight;
    const reference = parsePageReference(asked);
    const page = knownPage(world, knowledge, reference.name);

    if (page === undefined) {
        return { kind: "unknown", text: missingPageText(sight, reference.name) };
    }

    const numbers = page.type === "character" || page.type === "creature";

    if (reference.section !== undefined && reference.section !== "") {
        const part = knownPart(world, knowledge, page, reference.section);
        const group = part === undefined && numbers ? sheetGroup(world, campaignSystem(root, context), page, reference.section) : undefined;

        if (part === undefined && group === undefined) {
            return { kind: "unknown", text: `${page.name} has no section, secret or group of its sheet called ${reference.section}.` };
        }

        return { kind: "section", title: `${page.name}#${group?.name ?? reference.section}`, lines: group?.lines ?? [], text: part ?? "" };
    }

    // The system's pages it shows, in the campaign's language where the system has no translation (D-539).
    wantTexts(root, context, world, [page]);
    return shownPage(root, context, world, knowledge, page, numbers, authorBlock);
}

/** Why no page answers a name: none has it, two of the campaign do, or pages of the system share it in the campaign's language (SYS-13). */
function missingPageText(sight: PlaceSight, name: string): string
{
    const { world } = sight;
    const same = pagesWithName(world, name);

    if (same.length > 1) {
        return `Two pages are called ${name}: ${same.map((page) => page.path).join(" and ")}. Names must be unique in the adventure: rename one of them by its path.`;
    }

    const titled = systemPagesTitled(world, name);
    return titled.length > 1 ? titledMessage(name, titled) : `No page is called ${name}, in the adventure or in its game system.`;
}

/** Refuses a read given with another the author's view gives apart. */
function refuseMixed(others: unknown[], message: string): void
{
    if (others.some((given) => given !== undefined)) {
        throw new Error(message);
    }
}
