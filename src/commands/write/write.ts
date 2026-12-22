// The write command
import { z } from "zod";
import { campaignKind, requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { defineCommand } from "../../core/registry.ts";
import { comparableText, valueNamed, withArticle } from "../../core/text.ts";
import { formatCounter, readCounter } from "../../counters/index.ts";
import type { LatLon } from "../../map/index.ts";
import type { Coin } from "../../money/index.ts";
import {
    alwaysInList,
    baseFieldOf,
    baseValue,
    bracketsHint,
    changedFields,
    checkFieldChange,
    concernsPlayer,
    equippedNotes,
    type FieldChange,
    findPage,
    goodsFieldProblems,
    hidesSections,
    hidingMessage,
    inheritedFields,
    isDeclaredUncounted,
    isEmptyField,
    isNeverInherited,
    isPartyMember,
    isPlayerCharacter,
    isStandardField,
    locate,
    misspelledStandardField,
    openPacks,
    ownFieldChange,
    type Page,
    pageCalled,
    pageNamed,
    type PageType,
    pageTypeNames,
    parsePageReference,
    partContent,
    readOnlyMessage,
    sameAsBase,
    type TextMode,
    withPage,
    type World,
    writePage,
} from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import { questPictureNote } from "../shared/campaign/images.ts";
import { campaignCoins } from "../shared/campaign/money.ts";
import { adventurePart, nextAdventureLead, partyPart, situationPart } from "../shared/campaign/parts.ts";
import { adventureUnderWay, logQuestChange, newQuestNotes, tickedQuestNotes } from "../shared/campaign/quests.ts";
import { deathNotes, isPlayerDead, partyDeathNotes } from "../shared/campaign/saves.ts";
import { clockMarkNote, clockOnTable, isClockField } from "../shared/campaign/table-marks.ts";
import { campaignSystem, campaignWorld, leftOutNote, missingSystemHint, systemProblems, systemSearchHint } from "../shared/campaign/world.ts";
import { knowsPage, playerKnowledge } from "../shared/characters/knowledge.ts";
import { diaryDueLine } from "../shared/characters/thoughts.ts";
import { fieldValues } from "../shared/inputs.ts";
import { followersNote, skippedPagesNote } from "../shared/notes.ts";
import {
    arrivalTown,
    builtRegionOf,
    checkLeftOutLengths,
    gridNotes,
    levelMapNotes,
    mapLookNotes,
    measuresOf,
    networkSignal,
    placeArrivals,
    realCitiesOf,
    realOf,
    realTownOf,
    regionsOf,
    shortRoadNotes,
    waterNotes,
} from "../shared/places/index.ts";
import { copyChanges, copyLink, copyName, copyPage, readOpenScene, updateScene } from "../shared/scene/scene.ts";
import { bondNotes } from "../shared/sheet/bonds.ts";
import { unseenNumberNotes } from "../shared/sheet/counters.ts";
import { effectiveFields } from "../shared/sheet/effect-layer.ts";
import { experienceOf, leastNotes, levelWay, newLevelNotes, settleChoices } from "../shared/sheet/experience.ts";
import { joiningNotes } from "../shared/sheet/sheet.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { changedFieldNames, checkClearedCounters, checkCounters, checkFieldWrite, checkLists, checkNoEffects, checkValues } from "./checks.ts";
import { cityPosition } from "./city-position.ts";
import { holderOf, placeIn } from "./held.ts";
import { hereFields, hereOf, placeHere, positionToWrite, writeOrigin } from "./here.ts";
import { hexesToWrite, paintedNotes } from "./hexes.ts";
import { bareItemNote, baseNotesOrWeight, baseSecretNotes, changedNames, droppedFromBaseNotes, followersOfWrite, keepersNotes, logCounterChanges, ownValuesNote, writtenNames } from "./inheritance.ts";
import { asAmounts, linkedThings, listsWithoutComputed, moneyNotesOf, oneItemLists, readFields, readListItems, withoutComputed } from "./input.ts";
import { checkReset, writeCampaignLayer } from "./layer.ts";
import { countedTextNotes, linkNotes, questEndNotes, questEnds, storyNotes, writtenThresholdNotes } from "./notes.ts";
import { featureSectionNotes, firstItemNotes, givenListNotes, progressionNotes, workedLimitsChange } from "./progression.ts";
import { downloadAfterWrite, saveCentre, searchBeforeWrite } from "./real.ts";
import { cameInto, placeHeld, spotToWrite } from "./spot/index.ts";

/** What a write did, on a page or on a copy in the open scene. */
interface WriteResult
{
    page: string;
    type?: PageType;
    path: string;
    created: boolean;
    changed: boolean;
    set: string[];
    /** Fields given the value the page reads from a base, which it holds no more: "ac again as Lupo" (D-125). */
    again: string[];
    unset: string[];
    add: string[];
    remove: string[];
    section?: string;
    mode?: TextMode;
    /** For a copy in the open scene: the creature it copies. */
    copyOf?: string;
    /** For a page whose type changed: what it was, and where (D-159). */
    was?: string;
    /** The pages that changed with this one, and why (INH-11). */
    followers: string[];
    followersWhy: string;
    /** What else the master should know: pages that keep their own value, values a page keeps after its creature changed. */
    notes: string[];
    problems: string[];
}

// How the output names each way of writing text.
const textChanges = { replace: "wrote", append: "added to", remove: "removed" };

// What write's description says in any campaign; then how things move and change in a game, or in a campaign for writing (D-627, AUT-5).
const writeDescription = "Create or change a page of the world. "
    + "Pages are written only with this command: use it as soon as something becomes true in the story, such as a new character, place or item, or a change. "
    + "The introduction and sections are what the player reads once their character knows the page, but of a character or creature not of the party only the introduction: "
    + "their sections stay yours until reveal Page#Section; what the character has not found out goes in a secret. "
    + 'A list field changes one item at a time with add and remove; a place\'s environment one line at a time, such as add environment="luce: fioca" in an Italian game: '
    + "the player reads its lines on the dashboard, so they are in the campaign's language, the name too, "
    + "save those the engine, the system or an extension reads by name, such as biome and terrain, kept as their outputs and instructions give them. "
    + 'A place\'s position is given from a place that has one, such as set position="12 km NE of [[Guadoscuro]]"; a region has a radius, such as set radius=10 km. '
    + 'A sea, a coast or a range of the world is painted on the 6 km hexes of its map, a line at a time: add hexes="<point>" paints its hex, "<A> to <B>" the row between, '
    + '"<A> to <B> to <C>" the outline with all inside, each point a position or given from a place; where regions meet, the smallest takes the hex. '
    + 'A town is written at once, such as set kind=city, radius=1 km, add environment=["fabric: dense", "biome: plains"]; a quarter of it with in=Guadoscuro, '
    + 'the parameter that names what holds it, and set radius=300 m, add environment="fabric: docks". In a town, a region with a fabric, the engine chooses the point of a place written in it, or follows a hint, such as position="on [[Via Larga]]" or "near [[Molo]]". '
    + 'A town of the real world takes real, where it is, such as set real="<district>, <city>": the engine fetches its streets once and finds each new place '
    + 'where it really is, or at a name or address, position="at <it>". '
    + 'A place with a map of its own, as another plane, has set map=own; map="under [[Guadoscuro]]" for the underdark, "mirror of [[Guadoscuro]]" for a plane that mirrors the land; '
    + "a passage between maps is a road with kind=portal. "
    + "A floor, a deck or a level of a dungeon is a place in its building, ship or dungeon with set level=<number>, higher above, such as -1 for a cellar; stairs between levels are roads. ";
const writeExample = 'Example: page Bruna, type character, set role=npc, text "A ferry keeper who knows every current of the river."';

export const write = defineCommand({
    name: "write",
    description: `${writeDescription}Moving someone or something goes with move, what a character learns with reveal, conditions and forms with effect. ${writeExample}`,
    writingDescription: `${writeDescription}Moving someone or something goes with move; a counter and a stack's count are set here too, since nothing is played. ${writeExample}`,
    group: "game",
    positionals: ["page"],
    input: writeInput(),

    run(input, context): WriteResult | Promise<WriteResult>
    {
        const root = requireCampaign(context.folder);
        const byHand = input.page.split("#")[0].trim();

        // The author's text by hand is read before it is written over, never lost unseen (D-642).
        if (context.handWritten?.unread(byHand) === true) {
            throw new Error(`The author wrote the text of ${byHand} by hand after you last read it: read it with show ${byHand}, then write on their text. Nothing changed.`);
        }

        const world = campaignWorld(root, context);
        // Outside a real city a write never waits for the network (CIT-13): the same call as before.
        return mayBeReal(world, input) ? writeInRealCity(root, context, world, input) : writtenPage(input, context, []);
    },

    format(result)
    {
        return formatWrite(result);
    },
});

/** What write takes. */
function writeInput()
{
    return z.object({
        page: z.string().describe("name of the page, or of a copy in the open scene; Page#Name writes one section or one secret"),
        type: z.enum(pageTypeNames).optional().describe(`type of a new page, or the new type of one that exists: ${pageTypeNames.map(typeText).join(", ")}`),
        set: fieldValues.optional().describe('fields to set: field=value, repeatable, or an object such as {"role": "npc"}. A link is [[Page]], links are [[A]], [[B]], a list is [a, b]'),
        unset: z.array(z.string()).optional().describe("fields to remove, repeatable"),
        add: fieldValues.optional().describe("items to add to list fields: field=value, repeatable, such as factions=[[Barcaioli]], or an object"),
        remove: fieldValues.optional().describe("items to remove from list fields: field=value, repeatable, or an object"),
        text: z.string().optional().describe("text of the introduction, the part before the first heading; or of the section or secret given"),
        section: z.string().optional().describe("section or secret to write; a missing one is added at the end of the page, as a secret if secret is given; empty text removes it"),
        append: z.boolean().optional().describe("add the text at the end instead of replacing"),
        secret: z.boolean().optional().describe("with a section: create it, if missing, as a secret block > [!secret] Name"),
        here: z.boolean().optional().describe("a new place where the journey stopped: on a road it becomes a stop there, in the open it takes the point; those who travel go into it"),
        in: z.string().optional().describe("for a new page, the page that holds it, such as the character who carries a new item: written and put there in one call"),
        layer: z.boolean().optional().describe("change a page of the game system for the whole campaign, in a layer that holds only what differs; unset or empty text gives back the system's"),
        reset: z.boolean().optional().describe("with layer, alone: take the whole layer off the page"),
        why: z.string().optional().describe("what the change is for, kept in the master's log"),
    });
}

type WriteInput = z.infer<ReturnType<typeof writeInput>>;

/** Whether a write may ask OpenStreetMap (CIT-9, CIT-11): in a campaign with a real city, or one that writes `real`. */
function mayBeReal(world: World, input: WriteInput): boolean
{
    try {
        const existing = findPage(world, parsePageReference(input.page).name);
        return realCitiesOf(world).length > 0 || (existing !== undefined && realOf(existing) !== undefined)
            || Object.keys(readFields(input.set ?? {})).some((field) => comparableText(field) === "real");
    } catch {
        // A set that does not read is refused by the write itself, with its reason.
        return false;
    }
}

/** A write in a campaign with a real city (CIT-11, CIT-10): the search a new place needs first, then the page, then the streets a city or a quarter needs. */
async function writeInRealCity(root: string, context: Context, world: World, input: WriteInput): Promise<WriteResult>
{
    const signal = networkSignal(context);
    const name = parsePageReference(input.page).name;
    const existing = findPage(world, name);
    // The centre the city had before this write: one found to place it, saved below, is new all the same (CIT-11).
    const anchored = existing === undefined ? undefined : realTownOf(world, existing)?.anchor;
    const fields = (() => {
        try {
            return readFields(input.set ?? {});
        } catch {
            return {};
        }
    })();
    const isPlace = (input.type ?? existing?.type) === "place" && input.here !== true && input.layer !== true && parsePageReference(input.page).section === undefined;
    const searched = isPlace ? await searchBeforeWrite(world, context, { name, existing, holder: input.in, position: fields.position, stops: fields.stops ?? existing?.fields.stops }, signal) : [];
    const city = isPlace ? await cityPosition(world, context, { name, existing, holder: input.in, set: fields, ...listChanges(input), unset: input.unset ?? [] }, signal) : undefined;
    const result = writtenPage(city?.position === undefined ? input : { ...input, set: { ...fields, position: city.position } }, context, [...searched, ...(city?.notes ?? [])], true);
    const now = campaignWorld(root, context);
    const page = findPage(now, result.page);

    // The centre found to place the city is its own: saved, so that its streets come without a search again.
    const real = page === undefined ? undefined : realOf(page);

    if (page !== undefined && real !== undefined && city?.found !== undefined) {
        saveCentre(root, page, real, city.found);
    }

    const fetched = page === undefined || page.type !== "place" ? [] : await downloadAfterWrite(now, context, page, signal);
    const arrived = page === undefined || page.type !== "place" || !result.changed ? undefined : await placeArrived(root, context, { before: world, page, anchored }, signal);
    return { ...result, notes: [...result.notes, ...fetched, ...(arrived ?? [])] };
}

/**
 * After a write in a real city, once its centre and streets are there (CIT-11): the places added to contains that waited, searched, and those not found placed
 * as in any town (CIT-3); when the city has just become real, the places with no position its regions hold, searched too. What write says of them.
 */
async function placeArrived(root: string, context: Context, written: { before: World; page: Page; anchored?: LatLon; }, signal: AbortSignal): Promise<string[]>
{
    const { before } = written;
    // Read again: the city's file has its centre and streets now.
    const now = campaignWorld(root, context);
    const page = now.pages.find((one) => one.path === written.page.path) ?? written.page;
    // What came into it by this write, by the world before and after, as a link by an alias names it too.
    const held = now.pages.filter((one) => locate(now, one).chain[0]?.path === page.path).map((one) => one.name);
    const came = cameInto(before, now, page, held).filter((one) => isEmptyField(one.fields.radius));
    const real = realTownOf(now, page);
    const newly = real?.anchor !== undefined && real.town.page.path === page.path && (written.anchored?.lat !== real.anchor.lat || written.anchored.lon !== real.anchor.lon);
    // The regions of the town: itself and its quarters, each holding its places directly.
    const regions = !newly ? [] : regionsOf(now).filter((region) => builtRegionOf(now, region.page)?.page.path === page.path).map((region) => region.page.path);
    const inside = now.pages.filter((one) => regions.includes(locate(now, one).chain[0]?.path ?? "") && !came.some((other) => other.path === one.path) && arrivalTown(now, one) !== undefined);

    if (came.length === 0 && inside.length === 0) {
        return [];
    }

    const measures = measuresOf(root, campaignSystem(root, context));
    const arrivals = [...came.map((one) => ({ page: one, chosen: true })), ...inside.map((one) => ({ page: one, chosen: false }))];
    const placed = await placeArrivals(root, context, now, measures, arrivals, signal);
    const chosen = placed.toChoose.length === 0 ? undefined : placeHeld(root, context, before, placed.world, measures, page, placed.toChoose.map((one) => one.name));
    return [...placed.notes, ...(chosen?.notes ?? [])];
}

/** The items a write adds to lists and takes from them; none when they do not read, as the write refuses them with its reason. */
function listChanges(input: WriteInput): { add: Record<string, unknown[]>; remove: Record<string, unknown[]>; }
{
    try {
        return { add: input.add === undefined ? {} : readListItems(input.add), remove: input.remove === undefined ? {} : readListItems(input.remove) };
    } catch {
        return { add: {}, remove: {} };
    }
}

/** A write, its page written at once; `real` is what the search before it says (CIT-11); with `realLater`, places added to contains in a real city wait for it. */
function writtenPage(input: WriteInput, context: Context, real: string[], realLater = false): WriteResult
{
    const root = requireCampaign(context.folder);
    const reference = parsePageReference(input.page);

    if (input.section !== undefined && reference.section !== undefined) {
        throw new Error("Give the section either in the page name (Page#Section) or as section, not both.");
    }

    const section = input.section ?? reference.section;

    if (input.reset === true) {
        checkReset(input, reference.name, section);
    }

    if ((section !== undefined || input.append) && input.text === undefined) {
        throw new Error("Give the text to write.");
    }

    const why = input.why?.trim() === "" ? undefined : input.why;
    const { coins, problem: coinsProblem } = campaignCoins(root, context);
    const world = campaignWorld(root, context);
    const system = campaignSystem(root, context);
    const open = readOpenScene(root);
    const copy = copyName(world, open.scene, reference.name);
    // A field the game system works out is never written, on a page or a copy: the rest is (FOR-7, D-200).
    const target = open.scene !== undefined && copy !== undefined ? copyPage(copy, open.scene.copies[copy]) : findPage(world, reference.name);
    const given = input.set === undefined ? undefined : withoutComputed(world, target, oneItemLists(world, readFields(input.set), input.type ?? target?.type), reference.name, input.type);
    const added = listsWithoutComputed(world, target, input.add === undefined ? undefined : readListItems(input.add));
    const removed = listsWithoutComputed(world, target, input.remove === undefined ? undefined : readListItems(input.remove));
    // A thing given by its name, an alias or its name in the campaign's language is written as a link to its name (SYS-13).
    const things = linkedThings(world, input.type ?? target?.type, {
        set: given === undefined || Object.keys(given.set).length === 0 ? undefined : asAmounts(world, given.set, coins),
        unset: input.unset,
        add: added.lists,
        remove: removed.lists,
    }, target);
    // A pack put in a list of things is what it holds, merged with the stacks there (STK-14).
    const packs = openPacks(world, target, input.type ?? target?.type, things.change);
    let fields: FieldChange = packs.change;
    const computedNotes = [given?.note, added.note, removed.note].filter((note) => note !== undefined);

    // Only fields the system works out, and nothing else to write: said as such.
    if (computedNotes.length > 0 && [fields.set, fields.add, fields.remove, input.type, input.unset, input.text].every((part) => part === undefined)) {
        throw new Error(`${computedNotes.join(" ")} Nothing changed.`);
    }

    const moneyNotes = [...computedNotes, ...things.notes, ...packs.notes, ...moneyNotesOf(world, reference.name, fields.set, coins, coinsProblem)];

    if (input.in !== undefined && (input.layer === true || input.here === true || (open.scene !== undefined && copy !== undefined))) {
        throw new Error("in puts a new page of the campaign into the page that holds it: leave it out with layer, with here, which places the page itself, and for a copy in the open scene. Nothing changed.");
    }

    if (input.layer === true) {
        const layered = writeCampaignLayer(root, context, world, open, { name: reference.name, type: input.type, text: input.text, section, append: input.append, secret: input.secret, why, copy, reset: input.reset }, fields, coins);
        return { ...layered, created: false, add: [], remove: [], notes: [...layered.notes, ...moneyNotes], problems: world.problems };
    }

    if (open.scene !== undefined && copy !== undefined) {
        checkNoEffects(fields, copyPage(copy, open.scene.copies[copy]));
        const written = writeCopy(root, world, context, open.scene, copy, { type: input.type, text: input.text, section, why }, fields, coins);
        return { ...written, notes: [...written.notes, ...moneyNotes] };
    }

    const existing = findPage(world, reference.name);

    // The campaign only reads the pages of its game system, and never hides one with a page of its own (SYS-4, SYS-6).
    if (existing?.system !== undefined) {
        const given = givenFields(fields.set, baseFieldOf(input.type ?? existing.type));
        throw new Error(input.type === undefined || alwaysInList(world, existing) !== undefined ? readOnlyMessage(existing, given, world, true) : hidingMessage(existing, input.type, given));
    }

    checkNoEffects(fields, existing);

    if (existing === undefined && input.type === undefined) {
        const copies = open.scene === undefined ? "" : ", nor a copy of that name in the open scene";
        const unreadable = open.problem === undefined ? "" : " The open scene in state.yaml cannot be read, so a copy in it cannot be written: validate shows how to fix it.";
        const aliased = pageCalled(world, reference.name);
        // An alias of a page of the system, or its name in the campaign's language (SYS-13), leads to a page that is read-only (SYS-6).
        const readOnly = aliased?.system === undefined ? "" : ` ${readOnlyMessage(aliased, [], undefined, true).replace(/ Nothing changed\.$/, "")}`;
        const how = pageNamed(world, reference.name) === undefined ? "the name in the campaign's language" : "an alias";
        const alias = aliased === undefined
            ? ""
            : readOnly !== ""
            ? ` ${reference.name} is ${how} of ${aliased.name}.${readOnly}`
            : ` ${reference.name} is an alias of ${aliased.name}: to change that page, write ${aliased.name}.`;
        throw new Error(
            `There is no page named ${reference.name}${copies}.${alias}${bracketsHint(reference.name)} To create it, give its type: ${pageTypeNames.join(", ")}.${unreadable}${missingSystemHint(world) || systemSearchHint(world)}`,
        );
    }

    const type = input.type ?? existing?.type;
    // The page that holds a new page, checked as move checks it before anything is written (CON-13).
    const holder = input.in === undefined ? undefined : holderOf(world, input.in, { name: reference.name, type, existing }, fields);
    // A place written where the journey stopped, and a position given as relations, turned into the coordinates to write (TRV-14, POS-2).
    const here = input.here === true ? hereOf(root, world, reference.name, existing, type, fields) : undefined;
    // In a town, a hint or no position at all: the engine chooses the point (CIT-3).
    const measures = measuresOf(root, system);
    const placing = { name: reference.name, page: existing, holder: holder ?? (existing === undefined ? undefined : locate(world, existing).chain[0]), kind: fields.set?.kind ?? existing?.fields.kind };
    const spot = type === "place" && here === undefined ? spotToWrite(world, measures, placing, fields) : { change: fields, notes: [] };
    const positioned = type === "place" ? positionToWrite(world, reference.name, here === undefined ? spot.change : hereFields(here, fields), holder) : { change: fields, placed: { notes: [] } };
    // A region's hexes, each point in coordinates (POS-9).
    fields = type === "place" ? hexesToWrite(world, reference.name, positioned.change) : positioned.change;

    // A length left out between stops without a point is refused before anything is written (CIT-4), on the world with the road written, as a gate takes
    // its point from it (CIT-5).
    if (type === "place" && fields.set?.stops !== undefined) {
        const draft: Page = { name: reference.name, type: "place", path: "", body: "", ...existing, fields: { ...existing?.fields, ...fields.set } };
        checkLeftOutLengths(withPage(world, existing, draft), reference.name, fields.set.stops);
    }

    // Where nothing is played, a counter and a stack's count are an adventure's starting values, which write sets (AUT-5).
    const setsCounts = campaignKind(root) === "writing";

    if (setsCounts) {
        fields = withMaximaKept(world, existing, fields);
    }

    checkFieldWrite(world, system, open, coins, { existing, name: reference.name, type }, fields, setsCounts);
    const written = writePage(world, reference.name, input.type, { ...fields, text: input.text, section, append: input.append, secret: input.secret, opened: packs.added, setsCounts });
    const { created, changed, mode, retyped } = written;

    if (changed) {
        const data = { page: written.page.name, type: written.page.type, was: retyped?.type, ...fields, section, secret: input.secret, text: input.text, mode, why };
        appendLogEntry(root, newDatedLogEntry(root, context, created ? "page-created" : "page-updated", "hidden", data));
    }

    // The maximum of a counter follows what the game system works out from the page as it is now (FOR-6).
    // While what campaign.yaml adds does not read, the maxima are not judged by the system alone (CAM-3).
    const additionsRead = systemProblems(root, context).length === 0;
    const limits = changed && additionsRead ? workedLimitsChange(system, world, existing, withPage(world, existing, written.page), written.page) : { set: {}, unset: [], notes: [] };
    const worked = Object.keys(limits.set).length > 0 || limits.unset.length > 0;
    const page = worked ? writePage(withPage(world, existing, written.page), written.page.name, undefined, { set: limits.set, unset: limits.unset }).page : written.page;

    if (page !== written.page) {
        appendLogEntry(root, newDatedLogEntry(root, context, "page-updated", "hidden", { page: page.name, set: limits.set, unset: limits.unset, why: "worked out by the game system" }));
    }

    const placed = positioned.placed.origin === undefined ? withPage(world, existing, page) : writeOrigin(root, context, withPage(world, existing, page), positioned.placed.origin);
    const hereDone = here === undefined || !changed ? undefined : placeHere(root, context, placed, page, here);
    const settled = hereDone?.world ?? placed;
    const heldDone = holder === undefined || !created ? undefined : placeIn(root, context, settled, settled.pages.find((one) => one.path === page.path) ?? page, holder);
    // The places that come into a place of a town without a position get their points there (CIT-3).
    const comingIn = changed && page.type === "place" ? (fields.add?.contains ?? []) : [];
    const pointed = comingIn.length === 0 ? undefined : placeHeld(root, context, world, heldDone?.world ?? settled, measures, page, comingIn.map(String), realLater);
    const now = pointed?.world ?? heldDone?.world ?? settled;
    const followers = changed ? followersOfWrite(now, existing, page) : { pages: [], why: "" };

    if (changed && existing !== undefined) {
        const self: [Page, Page][] = changedNames(existing, page).some((field) => comparableText(field) === baseFieldOf(page.type)) ? [[existing, page]] : [];
        logCounterChanges(root, context, world, now, [...self, ...followers.pages.map((follower): [Page, Page] => [follower, follower])], coins);
    }

    const notes = !changed
        ? []
        : existing === undefined
        ? [...baseNotesOrWeight(system, now, page), ...bareItemNote(now, page, holder)]
        : [...keepersNotes(now, existing, page), ...ownValuesNote(now, existing, page, coins)];
    const dropped = changed ? [...droppedFromBaseNotes(now, page, fields.set), ...bondNotes(now, system, existing, page)] : [];
    const story = changed && changedFieldNames(fields).length > 0 ? storyNotes(root, context, world, now, existing, page) : [];
    const was = retyped === undefined ? undefined : `${retyped.type ?? "free page"} (${retyped.path})`;
    const result = { page: page.name, type: page.type, path: page.path, created, changed, ...writtenNames(world, existing, fields, page), section, mode, was };
    // Said when the character joins the party, here or by being created in it; then status says it until the sheet is whole (DAT-2).
    const joined = changed && (created || existing?.fields.role !== page.fields.role);
    const sheet = joined ? joiningNotes(system, now, page, context) : [];
    const gained = changed && existing !== undefined ? progressionNotes(context, system, world, now, existing, page, Object.keys(fields.set ?? {})) : [];
    const thresholds = changed && isPartyMember(page) ? writtenThresholdNotes(root, system, world, now, existing, page, fields.set ?? {}) : [];
    // Points that reach a level the classes have not, or fall short of the level's (PRO-6); a field the settings leave out (DAT-10).
    const [before, after] = [existing === undefined ? undefined : experienceOf(world, effectiveFields(world, existing)), experienceOf(now, effectiveFields(now, page))];
    const companion = page.fields.role === "companion";
    const levelUp = (): string => situationPart("level-up", context, system);

    if (changed && isPartyMember(page)) {
        settleChoices(root, page.name, before, after);
    }

    const levels = changed && isPartyMember(page) ? [...newLevelNotes(page.name, before, after, companion, levelUp, levelWay(root, context, page.name)), ...leastNotes(page.name, before, after)] : [];
    const leftOut = changed ? changedFieldNames(fields).flatMap((field) => leftOutNote(root, context, field) ?? []) : [];
    const opened = newQuestNotes(existing, page);
    const picture = opened.length === 0 ? undefined : questPictureNote(root, context, now, page);
    // A quest that ends is a time to write a diary (DIA-2).
    const diary = changed && questEnds(existing, page) ? diaryDueLine(root, context, now) : "";
    // The last quest ended: the next adventure is to build (D-530 (8)).
    const next = changed && questEnds(existing, page) && !adventureUnderWay(now) ? adventurePart(nextAdventureLead(root), context, system) : "";
    const quest = changed
        ? [...questEndNotes(context, system, existing, page), ...(diary === "" ? [] : [diary]), ...(next === "" ? [] : [next]), ...tickedQuestNotes(existing, page), ...opened, ...(picture === undefined ? [] : [picture])]
        : [];

    // The story tells a quest taken, done or failed (D-369).
    if (changed) {
        logQuestChange(root, context, existing, page);
    }

    const twice = changed && page.type === "character" ? givenListNotes(now, page, changedFieldNames(fields)) : [];
    const shadows = changed && section !== undefined ? [...featureSectionNotes(now, page, section), ...baseSecretNotes(now, existing, page, section, input.secret)] : [];
    // A section of someone not of the party is the master's until revealed (VIEW-3); nothing is revealed while an adventure is written.
    const kept = changed && !setsCounts && section !== undefined && hidesSections(now, page) && partContent(page.body, section)?.secret === false ? [keptSectionNote(page.name, section)] : [];
    const links = changed ? linkNotes(now, fields) : [];
    // What a character has equipped and does not carry, as after its armor left its inventory (CON-12); what a formula reads of two items (PRO-5).
    const carried = changed && page.type === "character" && changedFieldNames(fields).some((field) => ["inventory", "equipped"].includes(comparableText(field))) ? equippedNotes(now, page) : [];
    const firsts = changed && page.type === "character" ? firstItemNotes(world, now, existing, page) : [];
    // A count inside a text, or a field named as goods, as torches: 7: what a stack counts (STK-10, STK-13).
    const counts = changed ? [...countedTextNotes(existing, page), ...goodsFieldProblems(now, page, changedFieldNames(fields)).map((problem) => `${problem.message} Fix: ${problem.fix}.`)] : [];
    // A number of the party's the player would not see, as a debt written with no coin (DAT-2).
    const unseen = changed && isPartyMember(page) && counts.length === 0 ? unseenNumberNotes(now, existing, page, changedFieldNames(fields), coins, system) : [];
    const map = changed
        ? [
            ...positioned.placed.notes,
            ...(hereDone?.notes ?? []),
            ...(heldDone?.notes ?? []),
            ...spot.notes,
            ...(pointed?.notes ?? []),
            ...(["stops", "position"].some((field) => changedFieldNames(fields).includes(field)) ? shortRoadNotes(now, page) : []),
            ...mapLookNotes(world, existing, now, page),
            ...(page.type === "place" ? [...paintedNotes(existing, page), ...levelMapNotes(world, now, page)] : []),
            ...waterNotes(world, existing, now, page, measures),
            ...(page.type === "place" ? gridNotes(existing, page, now, open.scene, system) : []),
        ]
        : [];
    // The death of the last living player character: what the saves allow, said at once (SAV-7).
    const died = changed && existing !== undefined && isPlayerCharacter(page) && page.fields.status === "dead" && existing.fields.status !== "dead";
    const death = changed && isPlayerDead(now) && !isPlayerDead(world) ? deathNotes(root, page.name) : died ? partyDeathNotes(root, page.name) : [];
    // Someone the player characters know, dead where none of them saw it: the player does not know it until reveal with status (REV-2).
    const unseenDeath = changed && existing !== undefined && existing.fields.status !== "dead" && page.fields.status === "dead" && !isPartyMember(page) ? unseenDeathNotes(root, now, page, open.scene) : [];
    // A second living player character: how to run the table for them, once in a chat (D-480).
    // Or one back from the dead (Elena, 24 October).
    const risen = changed && existing?.fields.status === "dead" && page.fields.status !== "dead";
    const partyInstructions = (joined || risen) && isPlayerCharacter(page) ? partyPart(context, system, now) : "";
    // At the table, a clock put on the table, or named anew there: its mark, shown at its value (D-586).
    const clockMark = context.chat?.atTable === true && changed && changedFieldNames(fields).some(isClockField) && clockOnTable(page) !== undefined ? clockMarkNote(page.name) : "";
    return {
        ...result,
        followers: followers.pages.map((follower) => follower.name),
        followersWhy: followers.why,
        notes: [
            ...story,
            ...notes,
            ...dropped,
            ...limits.notes,
            ...gained,
            ...thresholds,
            ...levels,
            ...leftOut,
            ...quest,
            ...twice,
            ...shadows,
            ...kept,
            ...links,
            ...carried,
            ...firsts,
            ...counts,
            ...unseen,
            ...map,
            ...real,
            ...sheet,
            ...death,
            ...unseenDeath,
            // A thing linked by its name is said only when the write changed the page: one already listed is no news.
            ...moneyNotes.filter((note) => changed || !things.notes.includes(note)),
            ...(partyInstructions === "" ? [] : [partyInstructions]),
            ...(clockMark === "" ? [] : [clockMark]),
        ],
        problems: world.problems,
    };
}

/**
 * What write says of a character or a creature the player characters know, written dead out of a scene where it is with one of them: the player does not know
 * it, and how the character learns it (REV-2).
 */
function unseenDeathNotes(root: string, world: World, page: Page, scene: Scene | undefined): string[]
{
    const knowledge = page.type === "character" || page.type === "creature" ? playerKnowledge(root, world) : undefined;

    if (knowledge === undefined || !knowsPage(knowledge, page)) {
        return [];
    }

    const players = (knowledge.each ?? [knowledge]).map((one) => one.pc);
    const there = [...(scene?.with ?? []), ...(scene?.left ?? [])].map((name) => findPage(world, parsePageReference(name).name));

    if (there.includes(page) && there.some((one) => one !== undefined && players.includes(one))) {
        return [];
    }

    return [`${page.name} died where ${players.map((one) => one.name).join(" and ")} did not see it: the player does not know it. When the character learns it, reveal ${page.name}, status.`];
}

/** What write says of a section of someone not of the party: the player does not read it until it is revealed, and how (VIEW-3, REV-2). */
function keptSectionNote(page: string, section: string): string
{
    return `"${section.trim()}" stays behind your screen: of ${page}, not of the party, the player reads only the introduction until your story tells it and you reveal ${page}#${section.trim()}.`;
}

function formatWrite(result: WriteResult): string
{
    const where = result.section === undefined ? "the introduction" : `"${result.section}"`;
    const changes = [
        result.set.length > 0 ? `set ${result.set.join(", ")}` : "",
        ...result.again,
        result.unset.length > 0 ? `removed ${result.unset.join(", ")}` : "",
        result.add.length > 0 ? `added to ${result.add.join(", ")}` : "",
        result.remove.length > 0 ? `removed from ${result.remove.join(", ")}` : "",
        result.mode === undefined ? "" : `${textChanges[result.mode]} ${where}`,
        result.was === undefined ? "" : `was ${withArticle(result.was)}`,
    ].filter((change) => change !== "");
    const summary = result.changed ? changeSummary(result, changes) : `Nothing changed on ${result.page}: it already reads like that.`;
    const followers = followersNote(result.followers, result.followersWhy, "write");
    return [[summary, followers, ...result.notes].filter((line) => line !== "").join("\n"), skippedPagesNote(result.problems)].filter((block) => block !== "").join("\n\n");
}

/**
 * Sets fields on a page for a package's code, as write --set does (D-511, D-514): the same checks; a counter the page holds changes only with game.change, and
 * one the system declares that the page lacks yet is written, with its counter-changed line; a field the system works out left out, the maxima worked out again. In the log, counter-changed for a counter, public when the page concerns the player, and
 * page-updated for the other fields; nothing for a value that stays. It throws what write refuses, with how to fix it, and writes nothing.
 */
export function writePackageFields(root: string, context: Context, world: World, page: Page, values: Record<string, number | string>, why: string): void
{
    const { coins } = campaignCoins(root, context);
    const system = campaignSystem(root, context);

    if (page.system !== undefined) {
        throw new Error(readOnlyMessage(page, Object.keys(values), world));
    }

    const kept = Object.fromEntries(
        Object.entries(values).map(([field, value]) => {
            const own = readCounter(valueNamed(page.fields, field));
            return [field, typeof value !== "number" || own?.max === undefined ? value : formatCounter({ ...own, value })];
        }),
    );
    // Text read as write --set reads it through MCP: "[a, b]" or "[[A]] 2, [[B]]" is a list.
    const given = withoutComputed(world, page, oneItemLists(world, readFields(kept), page.type), page.name, undefined);

    if (Object.keys(given.set).length === 0) {
        throw new Error(`${given.note ?? "Give the fields to set."} Nothing changed.`);
    }

    const positioned = page.type === "place" ? positionToWrite(world, page.name, { set: asAmounts(world, given.set, coins) }) : { change: { set: asAmounts(world, given.set, coins) }, placed: { notes: [] } };
    const fields = positioned.change;
    checkNoEffects(fields, page);
    checkFieldWrite(world, system, readOpenScene(root), coins, { existing: page, name: page.name, type: page.type }, fields);
    const before = effectiveFields(world, page);
    const written = writePage(world, page.name, undefined, fields);

    if (!written.changed) {
        return;
    }

    const now = withPage(world, page, written.page);
    const limits = systemProblems(root, context).length === 0 ? workedLimitsChange(system, world, page, now, written.page) : { set: {}, unset: [] };
    const after = Object.keys(limits.set).length > 0 || limits.unset.length > 0 ? writePage(now, page.name, undefined, { set: limits.set, unset: limits.unset }).page : written.page;
    const counters = Object.keys(fields.set ?? {}).filter((field) => readCounter(valueNamed(page.fields, field)) !== undefined || valueNamed(system?.fields ?? {}, field) === "counter");
    const others = Object.fromEntries(Object.entries(fields.set ?? {}).filter(([field, value]) => !counters.includes(field) && valueNamed(page.fields, field) !== value));
    const visibility = concernsPlayer(world, page) ? "public" : "hidden";

    const shown = (value: unknown): string => {
        const counter = readCounter(value);
        return value === undefined ? "0" : counter === undefined ? String(value) : String(formatCounter(counter));
    };

    for (const field of counters) {
        const [was, is] = [shown(valueNamed(before, field)), shown(valueNamed(effectiveFields(withPage(world, page, after), after), field))];

        if (was !== is) {
            appendLogEntry(root, newDatedLogEntry(root, context, "counter-changed", visibility, { page: page.name, field, before: was, after: is, why }));
        }
    }

    if (Object.keys(others).length > 0) {
        appendLogEntry(root, newDatedLogEntry(root, context, "page-updated", "hidden", { page: page.name, type: page.type, set: others, why }));
    }

    if (positioned.placed.origin !== undefined) {
        writeOrigin(root, context, withPage(world, page, after), positioned.placed.origin);
    }
}

/** A type as the parameter names it, with what tells a place from an item (D-155, D-156). */
function typeText(type: PageType): string
{
    return type === "place"
        ? "place (a room, a house, a ship, a region)"
        : type === "item"
        ? "item (a thing, even one with someone inside, such as a cart; one with words or a drawing to read again, such as a letter, a notice or a map, has document=letter, notice, map…)"
        : type;
}

/** Writes the fields of a copy in the open scene (INH-14): only what differs from its creature, never its text, the creature it copies or fixed fields. */
function writeCopy(root: string, world: World, context: Context, scene: Scene, name: string, input: { type?: PageType; text?: string; section?: string; why?: string; }, requested: FieldChange, coins: Coin[] | undefined): WriteResult
{
    const creature = copyLink(scene.copies[name]);

    if (input.type !== undefined) {
        throw new Error(`${name} is a copy of ${creature} in the open scene, not a page: leave out type to write its fields, or give the new page another name.`);
    }

    if (input.text !== undefined || input.section !== undefined) {
        throw new Error(`${name} is a copy of ${creature} in the open scene: it has no text of its own, only fields that differ from its creature, such as set frightened=true. ${promotion(name, creature, "text")}`);
    }

    const names = changedFieldNames(requested);

    if (names.length === 0) {
        throw new Error(`Nothing to write on ${name}: give fields to set, unset, add or remove.`);
    }

    names.forEach((field) => checkCopyField(name, creature, field));
    checkFieldChange("creature", requested);
    checkValues(requested);
    const before = copyPage(name, scene.copies[name]);
    checkCounters(world, before, requested.set, coins);
    const change = ownFieldChange(world, before, requested);
    checkClearedCounters(world, before, change, coins);
    checkLists(world, before, requested);

    (requested.unset ?? []).forEach((field, index) => {
        if (!Object.hasOwn(before.fields, change.unset?.[index] ?? field)) {
            const base = baseValue(world, before, field);
            throw new Error(`${name} has no field "${field}" to remove${base === undefined ? "" : `: it reads ${base.name} from ${base.base.name}, and holds no value of its own`}.`);
        }
    });

    const own = copyChanges(scene.copies[name]);
    const written = changedFields(own, change);
    const virtual = copyPage(name, { creature, ...written });
    const touched = [...Object.keys(change.set ?? {}), ...Object.keys(change.add ?? {}), ...Object.keys(change.remove ?? {})];
    const after = Object.fromEntries(Object.entries(written).filter(([field]) => !touched.includes(field) || !sameAsBase(world, virtual, field)));
    const changed = [...new Set([...Object.keys(own), ...Object.keys(after)])].filter((field) => JSON.stringify(own[field]) !== JSON.stringify(after[field]));

    if (changed.length > 0) {
        updateScene(root, changed.map((field) => [["copies", name, field], after[field]]));
        appendLogEntry(root, newDatedLogEntry(root, context, "page-updated", "hidden", { page: name, copy: true, ...requested, why: input.why }));
    }

    const result = { page: name, type: before.type, path: "state.yaml", created: false, changed: changed.length > 0, ...writtenNames(world, before, requested, copyPage(name, { creature, ...after })) };
    return { ...result, copyOf: creature, followers: [], followersWhy: "", notes: [], problems: world.problems };
}

/** A copy holds only what it would otherwise read from its creature: not the creature it copies, nor fixed fields or relations (INH-8, INH-14). */
function checkCopyField(name: string, creature: string, field: string): void
{
    if (comparableText(field) === "creature") {
        throw new Error(`creature is what ${name} copies, and it does not change: to bring in another creature, add a copy of it with scene add.`);
    }

    if (isStandardField("creature", field) || misspelledStandardField("creature", field) !== undefined || isNeverInherited(field)) {
        throw new Error(`${field} is not a field a copy holds: a copy holds only what differs from its creature, ${creature}, such as a counter (conditions and forms go with effect). ${promotion(name, creature, field)}`);
    }
}

/** How a copy becomes a page of its own, to hold text, relations or a status: it leaves the scene and comes back as a character (D-110, INH-14). */
function promotion(name: string, creature: string, what: string): string
{
    return `To give it ${what} of its own, make it a character: show it to read its values, let it leave with scene leave, write ${name} as a character with creature=${creature} and those values, then bring it back with scene add.`;
}

/** Where nothing is played, a number alone for a counter with a maximum keeps the maximum: 8 for grit 5/12 writes 8/12 (AUT-5). */
function withMaximaKept(world: World, page: Page | undefined, fields: FieldChange): FieldChange
{
    if (page === undefined || fields.set === undefined) {
        return fields;
    }

    const held = inheritedFields(world, page);
    const set = Object.entries(fields.set).map(([field, value]) => {
        const own = isDeclaredUncounted(world, field) ? undefined : readCounter(valueNamed(held, field));
        return [field, typeof value !== "number" || own?.max === undefined ? value : formatCounter({ ...own, value })];
    });
    return { ...fields, set: Object.fromEntries(set) };
}

/** "hp=15/15": the fields a refused write gave, for the call to make instead, without the base field, which that call gives. */
function givenFields(set: Record<string, unknown> | undefined, baseField: string | undefined): string[]
{
    return Object.entries(set ?? {})
        .filter(([field]) => comparableText(field) !== baseField)
        .map(([field, value]) => `${field}=${Array.isArray(value) ? `[${value.map(String).join(", ")}]` : String(value)}`);
}

function changeSummary(result: WriteResult, changes: string[]): string
{
    const what = result.copyOf === undefined ? `${result.created ? "Created" : "Updated"} ${result.page} (${result.type ?? "free page"}, ${result.path})` : `Updated ${result.page} (copy of ${result.copyOf} in the open scene)`;
    return changes.length > 0 ? `${what}: ${changes.join("; ")}.` : `${what}.`;
}
