import { z } from "zod";
import { requireCampaign } from "../campaign/index.ts";
import type { Context } from "../core/context.ts";
import { appendLogEntry, readLog } from "../core/log.ts";
import { defineCommand } from "../core/registry.ts";
import { comparableText, sameName } from "../core/text.ts";
import { closedSquare, featureAt, firstOpenSquare, type Grid, readSquare, type Square, squareName } from "../grid/index.ts";
import { distanceBetween } from "../map/index.ts";
import { bracketsHint, canHold, isInParty, kindNamed, levelOf, locate, type Page, pageCalled, pagesWithName, pageTypeNames, parsePageReference, stackName, type World, writePage } from "../pages/index.ts";
import type { Scene } from "../scene/index.ts";
import type { GameSystem } from "../systems/index.ts";
import { formatGameDate, type GameDate, minutesBetween, readGameDate } from "../time/index.ts";
import { picturesNote } from "./shared/campaign/images.ts";
import { campaignSystem, campaignWorld, missingSystemHint } from "./shared/campaign/world.ts";
import { textList, textsOf, wholeNumber } from "./shared/inputs.ts";
import { movePages } from "./shared/moves.ts";
import { shortList, skippedPagesNote } from "./shared/notes.ts";
import {
    aroundText,
    arrivalTown,
    atEntries,
    atEntry,
    builtRegionOf,
    clearCopies,
    doorInto,
    howToDrawMap,
    lengthText,
    mainStreets,
    measuredStops,
    type Measures,
    measuresOf,
    minutesText,
    moveFacts,
    networkSignal,
    noMapNote,
    offMapNote,
    passageOf,
    placeArrivals,
    placeGrid,
    pointOf,
    readJourney,
    realCitiesOf,
    realWalk,
    relationText,
    roadEndOf,
    roadsJoin,
    roadsOf,
    sameSpot,
    sharedTown,
    type Standing,
    standing,
    standingIn,
    stepWithin,
    type Surrounding,
    surroundings,
    surroundingsChange,
    walkingMinutes,
    walkLegs,
    wayPoint,
} from "./shared/places/index.ts";
import { effectsOn } from "./shared/scene/effects.ts";
import { isFoe, isStanding, stillToCome, unactedText } from "./shared/scene/foes.ts";
import { copyName, copyPlace, inReachOf, inSceneReach, readOpenScene, sceneNowText, scenePlace, updateScene } from "./shared/scene/scene.ts";
import { checkMoveRoom } from "./shared/sheet/capacity.ts";
import { heldStack, type StackMove, stackMoveSteps, writeStacks } from "./shared/sheet/stacks.ts";
import { isDated, plannedEvents } from "./shared/time/events.ts";
import { newDatedLogEntry, readPresent } from "./shared/time/time.ts";

/** What move did, as its output tells it (CON-8, ENV-5). */
interface MoveResult
{
    moved: string[];
    /** Those that were already only there. */
    already: string[];
    to: string;
    /** The destination and what holds it, nearest first. */
    chain: string[];
    /** The other characters right in the destination. */
    there: string[];
    /** What changes around the characters who moved. */
    here: string[];
    noLonger: string[];
    notes: string[];
    problems: string[];
    /** Who stands on a square of the place's map now (GRD-3), and the place; how far they went, and from where, when the game counts it (GRD-5). */
    placed?: { who: string; square: string; place: string; distance?: string; from?: string; already?: boolean; };
}

export const move = defineCommand({
    name: "move",
    description: "Move characters, items or places into a place, a character's inventory or an item. "
        + "Each ends up only there, wherever it was before, and conditions such as party in [[Ossario]] fire. Time does not pass: advance does that. "
        + "Pieces of a stack go with from and count. Example: page [Ettore, Lena], to Ossario; or page Torch, from Ettore, to Lena, count 3.",
    group: "game",
    positionals: ["page"],
    input: z.object({
        page: textList.describe("what moves: one or more characters, items or places, such as [Ettore, Lena]"),
        to: z.string().optional().describe(
            "where: a place; for characters and items also an item, such as a cart; for items also a character who carries them; for a copy of the open scene, its place, one inside it, or another level of the structure that holds it, such as the deck below; never stairs between levels",
        ),
        at: z.string().optional().describe("the square one stands on, such as E6: on the map of the place they are in, or with to of the place they go into; for one character, creature or copy of the open scene, never an item"),
        from: z.string().optional().describe("for a kind counted in stacks, such as Torch: the character, item or place it is taken from"),
        count: wholeNumber.optional().describe("for a kind: how many pieces move; without it, the whole stack"),
    }),

    run(input, context): MoveResult | Promise<MoveResult>
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);
        const { scene } = readOpenScene(root);
        const names = textsOf(input.page);

        if (names.length === 0) {
            throw new Error("Give what moves, such as page Ettore.");
        }

        if (input.at !== undefined) {
            if (input.from !== undefined || input.count !== undefined) {
                throw new Error("from and count move pieces of a stack, which stand on no square: give at alone, or to without at. Nothing moved.");
            }

            return moveOnMap(root, context, world, scene, names, input.at, input.to);
        }

        if (input.to === undefined) {
            throw new Error("Give where they go, to, such as to Ossario; or the square of the map they stand on, at, such as E6. Nothing moved.");
        }

        // A copy goes only within the scene's place, as down to a deck (CON-3).
        if (scene !== undefined && names.some((name) => copyName(world, scene, parsePageReference(name).name) !== undefined)) {
            if (input.from !== undefined || input.count !== undefined) {
                throw new Error("from and count move pieces of a stack: a copy of the open scene moves whole, with to alone. Nothing moved.");
            }

            return moveCopies(root, context, world, scene, names, input.to);
        }

        const moved = moveInto(root, context, world, scene, names, input.to, { from: input.from, count: input.count });
        // Outside real cities a move never waits for the network (CIT-13): the same call as before.
        return moved.moved.length === 0 || realCitiesOf(world).length === 0 ? moved : withRealArrivals(root, context, moved);
    },

    format(result)
    {
        if (result.placed?.already === true) {
            return `Nothing changed: ${result.placed.who} already stands on ${result.placed.square} in ${result.placed.place}.`;
        }

        const way = result.placed?.distance === undefined ? "" : `, ${result.placed.distance} from ${result.placed.from ?? "where they stood"}`;
        const placed = result.placed === undefined ? "" : `${result.placed.who}: now on ${result.placed.square} in ${result.placed.place}${way}.`;

        if (result.moved.length === 0 && result.placed !== undefined) {
            return [[placed, ...result.notes].filter((line) => line !== "").join("\n"), skippedPagesNote(result.problems)].filter((block) => block !== "").join("\n\n");
        }

        if (result.moved.length === 0) {
            return [`Nothing changed: ${result.already.join(", ")} ${result.already.length === 1 ? "is" : "are"} already in ${result.to}.`, skippedPagesNote(result.problems)].filter((block) => block !== "").join("\n\n");
        }

        const already = result.already.length === 0 ? "" : ` Already there: ${result.already.join(", ")}.`;
        const there = result.there.length === 0 ? "" : ` There: ${shortList(result.there, ", ")}.`;
        const around = [result.here.length === 0 ? "" : `Here: ${result.here.join(" · ")}.`, result.noLonger.length === 0 ? "" : `No longer: ${result.noLonger.join(" · ")}.`].filter((part) => part !== "").join(" ");
        const lines = [`Moved ${result.moved.join(", ")}: now in ${result.chain.join(" › ")}.${already}${there}`, placed, around, ...result.notes];
        return [lines.filter((line) => line !== "").join("\n"), skippedPagesNote(result.problems)].filter((block) => block !== "").join("\n\n");
    },
});

/** Puts one on a square of the map of the place it is right in, as move with at, and what move says of it (ASK-11). */
export function placeOnMap(root: string, context: Context, name: string, square: string): string
{
    const { scene } = readOpenScene(root);
    return move.format(moveOnMap(root, context, campaignWorld(root, context), scene, [name], square, undefined));
}

/**
 * Moves pages into a place, an item or a character (CON-4), and pieces of stacks from a container (STK-6), and says what changed around them (CON-8, ENV-5). The stacks
 * are checked before anything moves.
 */
function moveInto(
    root: string,
    context: Context,
    world: World,
    scene: Scene | undefined,
    names: string[],
    to: string,
    pieces: { from?: string; count?: number; } = {},
    placing = false,
): MoveResult
{
    const source = pieces.from === undefined ? undefined : pageOf(world, scene, pieces.from, "where");
    const kinds = names.flatMap((name) => kindNamed(world, source, parsePageReference(name).name) ?? []).filter((page, index, all) => all.indexOf(page) === index);
    const pages = names.filter((name) => kindNamed(world, source, parsePageReference(name).name) === undefined).map((name) => pageOf(world, scene, name, "what"))
        .filter((page, index, all) => all.indexOf(page) === index);
    const destination = placeTo(world, scene, to, names[0]);
    const stacks = planStacks(world, kinds, pages, source, destination, pieces.count);
    // What comes in takes of the room the destination has (LIM-3), before anything is written.
    checkMoveRoom(world, destination, pages, stacks, "Nothing moved.");

    if (pages.length === 0) {
        return stacksMoved(root, context, world, stacks, destination, kinds);
    }

    // The characters who go, by themselves or inside a place that goes, such as a cart or a ship (CON-8, ENV-5).
    const riders = world.pages.filter((page) => page.type === "character" && (pages.includes(page) || locate(world, page).chain.some((holder) => pages.includes(holder))));
    const before = new Map(riders.map((page) => [page.path, surroundings(world, page)]));
    const system = campaignSystem(root, context);
    const journey = journeyNote(root, world, scene, system, riders, destination, measuresOf(root, system));
    const moved = movePages(root, context, world, pages, destination);
    const counted = stacks.length === 0 ? undefined : writeStacks(root, context, moved.world, stackMoveSteps(world, stacks));
    const done = counted === undefined ? moved : { ...moved, world: counted.world, notes: [...moved.notes, ...counted.notes] };
    const after = done.world;
    const now = (page: Page): Page => after.pages.find((other) => other.path === page.path) ?? page;
    const target = now(destination);
    const wentThere = new Set(done.moved.map((page) => page.path));
    const changes = riders.map((page) => surroundingsChange(before.get(page.path) ?? [], surroundings(after, now(page))));
    const went = riders.filter((page) => wentThere.has(page.path) || locate(world, page).chain.some((holder) => wentThere.has(holder.path)));
    const sceneNote = scene === undefined ? undefined : followParty(root, context, after, scene, went, target);
    const turnNotes = scene === undefined ? [] : byTurns(root, context, after, went.map(now));
    // Who else is there matters to characters who arrive (CON-8), not to things.
    // The party's player character arrives where the campaign wants pictures: the place gets one (D-308).
    const arrived = went.some((page) => page.fields.role === "pc") ? picturesNote(root, context, after, target) : undefined;
    const there = riders.length === 0 ? [] : after.pages.filter((page) => page.type === "character" && !pages.some((other) => other.path === page.path) && locate(after, page).chain[0] === target);
    // Who is put on a square at once needs no word on where they came in.
    const squares = placing ? undefined : squaresNote(after, target, done.moved);
    return {
        moved: [...done.moved.map((page) => page.name), ...stacks.map(movedPieces)],
        already: pages.filter((page) => !wentThere.has(page.path)).map((page) => page.name),
        to: target.name,
        chain: [target, ...locate(after, target).chain].map((page) => page.name),
        there: there.map((page) => (page.fields.status === "dead" ? `${page.name} (dead)` : page.name)),
        here: distinctTexts(changes.flatMap((change) => change.here)),
        noLonger: distinctTexts(changes.flatMap((change) => change.noLonger)),
        notes: [
            ...done.notes,
            ...(sceneNote === undefined ? [] : [sceneNote]),
            ...turnNotes,
            ...(done.moved.length === 0 || journey === undefined ? [] : [journey]),
            ...(arrived === undefined ? [] : [arrived]),
            ...(squares === undefined ? [] : [squares]),
        ],
        problems: world.problems,
    };
}

/**
 * After places with no position moved into a real city (CIT-11): each searched by its title, at its true point when found, else with no point and how to give
 * it one, as a place that moves, such as a ship, stops on no point chosen for it. The move as it was when none did.
 */
function withRealArrivals(root: string, context: Context, moved: MoveResult): MoveResult | Promise<MoveResult>
{
    const after = campaignWorld(root, context);
    const arrivals = after.pages.filter((page) => moved.moved.includes(page.name) && arrivalTown(after, page) !== undefined).map((page) => ({ page, chosen: false }));

    if (arrivals.length === 0) {
        return moved;
    }

    const measures = measuresOf(root, campaignSystem(root, context));
    return placeArrivals(root, context, after, measures, arrivals, networkSignal(context)).then((placed) => ({ ...moved, notes: [...moved.notes, ...placed.notes] }));
}

/**
 * Puts one page or copy of the open scene on a square of a place's map (GRD-3): of the place it goes to with `to`, or of the one it is right in; the place's
 * `at` changes, and a line goes in the log, kept out of the diary. Refused before anything moves: outside the map, on a wall or on what blocks, or for a place
 * without a map.
 */
function moveOnMap(root: string, context: Context, world: World, scene: Scene | undefined, names: string[], at: string, to: string | undefined): MoveResult
{
    const square = readSquare(at);

    if (square === undefined) {
        throw new Error(`Give the square as the map names it, a letter and a number, such as E6. Nothing moved.`);
    }

    if (names.length > 1) {
        throw new Error(`Put one at a time on the map: each stands on its own square, such as page ${names[0]}, at ${squareName(square)}. Nothing moved.`);
    }

    const copy = copyName(world, scene, parsePageReference(names[0]).name);
    const page = copy === undefined ? pageOf(world, scene, names[0], "what") : undefined;
    const who = copy ?? page?.name ?? names[0];

    // Only who acts stands on a square; a thing that matters there is part of the place, drawn on its map (GRD-3, T-358).
    if (page?.type === "item") {
        throw new Error(
            `${who} is an item, and items stand on no square: where it matters, as a cart or a crate, draw it on the place's map, a symbol in its rows and a legend line inside the block, such as "k ${who}: vehicle". Nothing moved.`,
        );
    }

    // The place whose map they stand on: the one they go into with to, a copy only within the scene's place; else the one they stand in.
    const into = to === undefined ? undefined : copy !== undefined && scene !== undefined ? copyDestination(world, scene, copy, to) : placeTo(world, scene, to, who);
    const place = into ?? standingIn(world, scene, { ...(page === undefined ? {} : { page }), ...(copy === undefined ? {} : { copy }) });

    if (place === undefined || place.type !== "place") {
        throw new Error(
            to === undefined
                ? notInPlaceText(world, scene, who, page, place, square)
                : `${place?.name ?? to} is not a place, so ${who} would stand on no square of it: give at only with a place, or move without at. Nothing moved.`,
        );
    }

    const map = placeGrid(place);

    if (map === undefined) {
        // One inside a place with no map, as a coach in a yard that has one, may mean to step out onto the yard's (T-551).
        const outer = to === undefined ? locate(world, place).chain.find((holder) => holder.type === "place" && placeGrid(holder) !== undefined) : undefined;
        const out = outer === undefined ? "" : `: to have ${who} step out onto the map of ${outer.name}, give to and at together, such as page ${who}, to ${outer.name}, at ${squareName(square)}; to stand in ${place.name}, `;
        const draw = howToDrawMap(outer === undefined ? "Draw it first" : "draw its map first", world, campaignSystem(root, context));
        throw new Error(`${place.name} has no map, so ${who} has no square to stand on${out === "" ? ". " : out}${draw} Nothing moved.`);
    }

    const closed = closedSquare(map.grid, square);

    if (closed !== undefined) {
        throw new Error(`${closed}: ${who} cannot stand there. Give a square of the floor. Nothing moved.`);
    }

    const moved = to === undefined ? undefined : copy !== undefined && scene !== undefined ? moveCopies(root, context, world, scene, [copy], to, true) : moveInto(root, context, world, scene, names, to, {}, true);
    const now = moved === undefined ? world : campaignWorld(root, context);
    const fresh = page === undefined ? undefined : now.pages.find((other) => other.path === page.path);
    const here = now.pages.find((other) => other.path === place.path) ?? place;
    // Where everyone stood before: the mover's square, from which the way is counted, the one it came in by when it just came in (GRD-5).
    const before = standing(now, here, scene);
    const isMover = (one: Standing): boolean => (copy === undefined ? one.page === fresh : one.copy === copy);
    const from = before.find((one) => isMover(one) && one.square !== undefined)?.square;
    const empty = { moved: [], already: [], to: here.name, chain: [here.name], there: [], here: [], noLonger: [], notes: [], problems: world.problems };

    // Already on that square, and not just come in: nothing to write.
    if (from !== undefined && squareName(from) === squareName(square) && (moved === undefined || moved.moved.length === 0)) {
        return { ...empty, placed: { who, square: squareName(square), place: here.name, already: true } };
    }

    const entry = atEntry({ ...(fresh === undefined ? {} : { page: fresh }), ...(copy === undefined ? {} : { copy }) }, square);
    const kept = atEntries(here).filter((other) => !before.some((one) => one.entry === other && isMover(one)));
    writePage(now, here.name, undefined, { set: { at: [...kept, entry] } });
    const party = fresh !== undefined && (isInParty(fresh) || locate(now, fresh).chain.some(isInParty));
    appendLogEntry(root, newDatedLogEntry(root, context, "placed", party ? "public" : "hidden", { page: who, place: here.name, square: squareName(square) }));
    const system = campaignSystem(root, context);
    const mover: Standing = { entry, name: who, ...(fresh === undefined ? {} : { page: fresh }), ...(copy === undefined ? {} : { copy }), square };
    const others = before.filter((one) => !isMover(one));
    const facts = from === undefined ? undefined : moveFacts(now, system, measuresOf(root, system), scene, { grid: map.grid, who: mover, from, to: square, others });

    if (facts?.moved !== undefined) {
        updateScene(root, [[["moved"], facts.moved]]);
    }

    const cameIn = moved !== undefined && moved.moved.length > 0;
    const ground = groundNote(map.grid, square);
    return {
        ...(moved ?? empty),
        notes: [...(moved?.notes ?? []), ...(ground === undefined ? [] : [ground]), ...(facts?.notes ?? [])],
        placed: {
            who,
            square: squareName(square),
            place: here.name,
            ...(facts?.distance === undefined || from === undefined ? {} : { distance: facts.distance, from: cameIn ? `${squareName(from)}, where ${who} came in` : squareName(from) }),
        },
    };
}

/**
 * Why one not right in a place stands on no square, and the move that puts it on a map (GRD-3, T-551): one in no place comes in with to; one inside what is no
 * place, as a prisoner in a cart, acts from where that is, and steps out with to; both into the nearest place round it, else the scene's.
 */
function notInPlaceText(world: World, scene: Scene | undefined, who: string, page: Page | undefined, holder: Page | undefined, square: Square): string
{
    const around = (page === undefined ? [] : locate(world, page).chain).find((one) => one.type === "place") ?? scenePlace(world, scene);
    const example = `such as page ${who}, to ${around?.name ?? "the place it goes into"}, at ${squareName(square)}`;
    return holder === undefined
        ? `${who} is in no place, so it has no square to stand on: bring it in and onto the map in one move, with to and at, ${example}. Nothing moved.`
        : `${who} is inside ${holder.name}, which is not a place: ${who} has no square of its own and acts from where ${holder.name} is. To have ${who} step out onto the map, give to and at together, ${example}. Nothing moved.`;
}

/**
 * Takes copies of the open scene into a place inside the scene's, as a pirate down to the hold, or back to the scene's own (CON-3, GRD-3): the scene keeps where
 * each stands in `within`; they leave their squares, and come in on the square that leads from where they were. A line goes in the log, hidden.
 */
function moveCopies(root: string, context: Context, world: World, scene: Scene, names: string[], to: string, placing = false): MoveResult
{
    const copies = names.map((name) => {
        const copy = copyName(world, scene, parsePageReference(name).name);

        if (copy === undefined) {
            throw new Error(`${parsePageReference(name).name} is no copy of the open scene: move the copies apart from the pages, one call for each. Nothing moved.`);
        }

        return copy;
    }).filter((copy, index, all) => all.indexOf(copy) === index);
    const destination = copyDestination(world, scene, copies[0], to);
    const from = copies.map((copy) => ({ copy, place: copyPlace(world, scene, copy) })).filter((one) => one.place !== destination);
    const going = from.map((one) => one.copy);
    const chain = [destination, ...locate(world, destination).chain].map((page) => page.name);
    const result: MoveResult = { moved: going, already: copies.filter((copy) => !going.includes(copy)), to: destination.name, chain, there: [], here: [], noLonger: [], notes: [], problems: world.problems };

    if (going.length === 0) {
        return result;
    }

    clearCopies(world, scene, going);
    const kept = Object.entries(scene.within ?? {}).filter(([name]) => !going.some((copy) => comparableText(copy) === comparableText(name)));
    const within = [...kept, ...(destination === scenePlace(world, scene) ? [] : going.map((copy) => [copy, `[[${destination.name}]]`]))];
    updateScene(root, [[["within"], within.length === 0 ? undefined : Object.fromEntries(within)]]);
    appendLogEntry(root, newDatedLogEntry(root, context, "moved", "hidden", { pages: going, from: Object.fromEntries(from.map((one) => [one.copy, one.place?.name ?? null])), to: destination.name }));
    // In by the square that leads from where they were (GRD-3); the master puts the others on the map.
    const now = campaignWorld(root, context);
    const here = now.pages.find((page) => page.path === destination.path) ?? destination;
    const doors = from.flatMap(({ copy, place }) => {
        const door = place === undefined ? undefined : doorInto(here, [place, ...locate(now, place).chain]);
        return door === undefined ? [] : [{ copy, door }];
    });

    if (doors.length > 0) {
        writePage(now, here.name, undefined, { set: { at: [...atEntries(here), ...doors.map(({ copy, door }) => atEntry({ copy }, door))] } });
    }

    const map = placeGrid(here);
    const off = going.filter((copy) => !doors.some((one) => one.copy === copy));
    const entered = doors.length === 0 ? "" : `They stand where they came in: ${doors.map(({ copy, door }) => `${copy} on ${squareName(door)}`).join(", ")}.`;
    const missing = map === undefined || placing || off.length === 0 ? "" : `${here.name} has a map: put ${off.join(", ")} on it, such as page ${off[0]}, at ${squareName(firstOpenSquare(map.grid))}.`;
    const note = [entered, missing].filter((part) => part !== "").join(" ");
    return { ...result, notes: note === "" ? [] : [note] };
}

/**
 * Where a copy of the open scene may go (CON-3): the scene's place or a place inside it, or another level of the structure that holds it, as the deck below the
 * one where the fight opened (D-649); refused anywhere else, with what to do.
 */
function copyDestination(world: World, scene: Scene, copy: string, to: string): Page
{
    const destination = placeTo(world, scene, to, copy);
    const place = scenePlace(world, scene);

    if (place === undefined) {
        throw new Error(`${copy} is a copy in the open scene, which is in no place: it stands where the scene is, and goes nowhere else. Nothing moved.`);
    }

    if (destination.type === "place" && inSceneReach(world, scene, destination)) {
        return destination;
    }

    const structure = levelOf(world, place)?.structure;
    const where = structure === undefined ? `${place.name} or a place inside it` : `${place.name}, a place inside it, or another level of ${structure.name}, as a deck or a floor`;
    const why = destination.type !== "place" ? "is not a place" : structure === undefined ? "is not inside it" : "is none of them";
    // A fight opened before the party boards a ship or enters a building stands where the foes are not (playtest 24): it opens there, after the jump.
    const elsewhere = destination.type === "place" ? ` When the fight is there, as aboard the ship the party boards, open the scene there instead: close this one, then scene open --place ${destination.name}.` : "";
    throw new Error(
        `${copy} is a copy in the open scene, at ${place.name}: it goes only into ${where}, and ${destination.name} ${why}. One that leaves the fight for good leaves the scene: scene leave, who ${copy}.${elsewhere} Nothing moved.`,
    );
}

/**
 * The pieces of stacks a move takes (STK-6), checked before anything moves: a kind wants from, the container it is taken from, and count at most what it holds;
 * count goes with one kind alone. With from, the pages that move must be inside it.
 */
function planStacks(world: World, kinds: Page[], pages: Page[], source: Page | undefined, destination: Page, count: number | undefined): StackMove[]
{
    if (count !== undefined && (kinds.length !== 1 || pages.length > 0)) {
        const what = kinds.length === 0 ? `${pages[0]?.name ?? "a page"} is a page, which moves whole` : `give one kind at a time with count`;
        throw new Error(`count moves pieces of one kind counted in stacks: ${what}. Nothing moved.`);
    }

    for (const page of source === undefined ? [] : pages.filter((candidate) => !locate(world, candidate).chain.includes(source))) {
        throw new Error(`${page.name} is not in ${source?.name ?? ""}: move it without from, or from where it is. Nothing moved.`);
    }

    if (kinds.length === 0) {
        return [];
    }

    if (source === undefined) {
        throw new Error(`${kinds[0].name} is a kind, counted in stacks in many places: give from, the container it is taken from, such as page ${kinds[0].name}, from <who has it>, to ${destination.name}. Nothing moved.`);
    }

    if (destination.system !== undefined || !canHold(destination.type, "item")) {
        throw new Error(`${destination.name} holds no items, so no stack goes there: give a character, an item or a place. Nothing moved.`);
    }

    if (count !== undefined && count < 1) {
        throw new Error(`Give count as a whole number above 0, or leave it out to move the whole stack. Nothing moved.`);
    }

    return kinds.flatMap((kind) => {
        const held = heldStack(world, source, kind, (container) => `move, page ${kind.name}, from ${container.name}, to ${destination.name}`, count ?? 1);
        const pieces = count ?? held.stack.count;

        if (pieces > held.stack.count) {
            throw new Error(`${held.container.name} has ${held.stack.count} ${stackName(held.stack)}: cannot move ${pieces}. Nothing moved.`);
        }

        // Pieces already in the destination's own stack stay where they are.
        return held.container === destination ? [] : [{ kind, from: held, to: destination, count: pieces }];
    });
}

/** What a move of stacks alone did (STK-6), as move tells it. */
function stacksMoved(root: string, context: Context, world: World, moves: StackMove[], destination: Page, kinds: Page[]): MoveResult
{
    const written = writeStacks(root, context, world, stackMoveSteps(world, moves));
    const target = written.world.pages.find((page) => page.path === destination.path) ?? destination;
    return {
        moved: moves.map(movedPieces),
        already: kinds.filter((kind) => !moves.some((move) => move.kind === kind)).map((kind) => kind.name),
        to: target.name,
        chain: [target, ...locate(written.world, target).chain].map((page) => page.name),
        there: [],
        here: [],
        noLonger: [],
        notes: written.notes,
        problems: world.problems,
    };
}

/** "3 torce": the pieces a move takes, by the name their stack goes by. */
function movedPieces(move: StackMove): string
{
    return `${move.count} ${stackName(move.from.stack)}`;
}

/** A word to the master on the square one now stands on (GRD-5): what it is, when it is difficult or hidden from the player. */
function groundNote(grid: Grid, square: Square): string | undefined
{
    const feature = featureAt(grid, square);
    const marks = [feature?.difficult ? "difficult ground" : "", feature?.hidden ? "hidden: the player does not know it is there" : ""].filter((mark) => mark !== "");
    return feature === undefined || marks.length === 0 ? undefined : `${squareName(square)} is ${feature.name}, ${marks.join(", ")}.`;
}

/**
 * Where those who went into a place with a map stand (GRD-3): on the square they entered by, or, for those whose way in the map does not show, a word that the
 * map wants them on it.
 */
function squaresNote(world: World, place: Page, moved: Page[]): string | undefined
{
    const map = placeGrid(place);
    const characters = moved.filter((page) => page.type === "character");

    if (map === undefined || characters.length === 0) {
        return undefined;
    }

    const placed = standing(world, place, undefined);
    const on = characters.flatMap((page) => placed.flatMap((one) => (one.page?.path === page.path && one.square !== undefined ? [`${page.name} on ${squareName(one.square)}`] : [])));
    const off = characters.filter((page) => !placed.some((one) => one.page?.path === page.path)).map((page) => page.name);
    const entered = on.length === 0 ? "" : `They stand where they came in: ${on.join(", ")}.`;
    const missing = off.length === 0 ? "" : `${place.name} has a map: put ${off.join(", ")} on it, such as page ${off[0]}, at ${squareName(firstOpenSquare(map.grid))}.`;
    return [entered, missing].filter((part) => part !== "").join(" ");
}

/**
 * Where one goes, as pageOf reads it, never a passage between levels (LVL-3, D-649): no one stands on the stairs; who goes is put on the level they leave or
 * the one they reach, on the passage's square, and the way's time passes with advance.
 */
function placeTo(world: World, scene: Scene | undefined, to: string, who: string): Page
{
    const destination = pageOf(world, scene, to, "where");
    const passage = passageOf(world, roadsOf(world), destination);

    if (passage === undefined) {
        return destination;
    }

    // The stretch from the level of the one who goes, the stop they leave and the one they reach, and the square of its map that leads from the other.
    const copy = copyName(world, scene, who);
    const mover = copy === undefined ? pagesWithName(world, parsePageReference(who).name)[0] : copyPlace(world, scene, copy);
    const from = mover === undefined ? undefined : levelOf(world, mover)?.page;
    const onFrom = (stop: Page): boolean => from !== undefined && (stop === from || locate(world, stop).chain.includes(from));
    const [one, other] = passage.stops.find((stops) => stops.some(onFrom)) ?? passage.stops[0];
    const [leaving, reached] = onFrom(other) ? [other, one] : [one, other];
    const square = doorInto(reached, [leaving, ...locate(world, leaving).chain]);
    const example = `such as move ${who}, to ${reached.name}, at ${square === undefined ? "<the passage's square>" : squareName(square)}`;
    throw new Error(
        `${destination.name} is a passage between levels of ${passage.structure.name}, ${leaving.name} and ${reached.name}: no one stands on it. Put ${who} on the level they leave or the one they reach, on the passage's square, ${example}; then let the way's time pass with advance. Nothing moved.`,
    );
}

/** The page that moves, or where it goes: by name or alias, never a copy in the open scene, which has no place of its own (CON-3). */
function pageOf(world: World, scene: Scene | undefined, name: string, role: "what" | "where"): Page
{
    const reference = parsePageReference(name);

    if (reference.section !== undefined) {
        throw new Error(`Give ${reference.name} without #${reference.section}: whole pages move. Nothing moved.`);
    }

    const copy = copyName(world, scene, reference.name);

    if (copy !== undefined) {
        const why = role === "what" ? "moves alone, with to: into the scene's place or one inside it" : "holds nothing: give a place, a character or an item";
        throw new Error(`${copy} is a copy in the open scene, which ${why}. Nothing moved.`);
    }

    const page = pageCalled(world, reference.name);

    if (page === undefined) {
        // A list sent as one text, as some clients do, names no page: creating one by that name would be wrong.
        const list = reference.name.includes(",")
            ? ` For more than one, give a list, such as page [${reference.name.split(",").map((part) => part.trim()).join(", ")}].`
            : ` Look for it with find, or create it with write and its type: ${pageTypeNames.join(", ")}.`;
        throw new Error(`There is no page named ${reference.name}.${bracketsHint(reference.name) || list}${missingSystemHint(world)} Nothing moved.`);
    }

    return page;
}

/**
 * The open scene follows the party (CON-6): when all its living members in the scene went, by themselves or aboard a place that moved, into the destination and out
 * of the scene's place, the scene goes there, copies and all; when only some of them left the scene's place, they may have left the scene. Onto another level of
 * the structure that holds the scene's place, as down to the hold, it stays where it is, as its copies may go there too (D-649).
 */
function followParty(root: string, context: Context, world: World, scene: Scene, went: Page[], destination: Page): string | undefined
{
    // Read without stopping at names two pages share: the move is already done.
    const pageCalled = (link: string): Page | undefined => pagesWithName(world, parsePageReference(link).name)[0];
    const party = scene.with.map(pageCalled).filter((page): page is Page => page !== undefined && isInParty(page));
    const gone = party.filter((page) => went.some((other) => other.path === page.path));
    const place = scene.place === undefined ? undefined : pageCalled(scene.place);

    const outside = (page: Page): boolean => {
        const where = locate(world, page).chain.find((holder) => holder.type === "place");
        return place === undefined || where === undefined || !inSceneReach(world, scene, where);
    };

    if (gone.length === 0) {
        return undefined;
    }

    // A scene is in a place: into an item, such as a cart, it goes to the place the item is in.
    const spot = [destination, ...locate(world, destination).chain].find((holder) => holder.type === "place");

    if (spot !== undefined && party.every((page) => locate(world, page).chain.includes(destination) && outside(page))) {
        // A copy standing inside the new place stays there, square and all (CON-3); the others go with the scene, off its squares, and the master puts them on the new map (GRD-3).
        const copies = Object.keys(scene.copies);
        const standsIn = (copy: string): Page | undefined => copyPlace(world, scene, copy);
        const inside = (place: Page | undefined): boolean => place !== undefined && (place === spot || locate(world, place).chain.includes(spot));
        // In a fight whose turns go on, every copy stays on its square and the scene keeps the place it went out of (CON-3, CON-6, T-518).
        const fight = scene.order !== undefined && (scene.hostile ?? []).length > 0;
        const staying = copies.filter((copy) => fight || inside(standsIn(copy)));
        const going = copies.filter((copy) => !staying.includes(copy));
        const within = staying.flatMap((copy) => (standsIn(copy) === spot ? [] : [[copy, `[[${standsIn(copy)?.name ?? ""}]]`]]));
        const behind = fight ? leftBehind(world, scene, place, spot) : undefined;
        const moved = { ...scene, place: `[[${spot.name}]]`, within: within.length === 0 ? undefined : Object.fromEntries(within), behind };
        clearCopies(world, scene, going);
        updateScene(root, [[["place"], moved.place], [["within"], moved.within], [["behind"], behind]]);
        appendLogEntry(root, newDatedLogEntry(root, context, "scene-changed", "hidden", { title: scene.title, place: `[[${spot.name}]]` }));
        const onTheMap = offMapNote(world, spot, moved, going);

        // Who has not yet acted was told to close the scene and lost their turn (T-518): the fight goes on where the party went.
        if (fight) {
            const notes = [fightGoesOn(world, campaignSystem(root, context), scene, went, place), onTheMap ?? noMapNote(world, spot, campaignSystem(root, context))].filter((note) => note !== undefined).join(" ");
            return `The open scene, ${scene.title}, goes with them: now at ${spot.name}. ${notes}${sceneNowText(scene.now)}`;
        }

        const copiesToo = copies.length === 0 ? "" : `, with ${copies.join(", ")}`;
        const ended = `Close it if it ended${place === undefined ? "" : ` in ${place.name}`}; scene leave whoever stays behind.`;
        return `The open scene, ${scene.title}, goes with them: now at ${spot.name}${copiesToo}. ${ended}${sceneNowText(scene.now)}${onTheMap === undefined ? "" : ` ${onTheMap}`}`;
    }

    if (place === undefined) {
        return undefined;
    }

    const left = gone.filter(outside).map((page) => page.name);
    const who = left.length === 1 ? left[0] : `[${left.join(", ")}]`;
    return left.length === 0 ? undefined : `${left.join(", ")} left ${place.name}, where the open scene is: if they left the scene, scene leave, who ${who}.`;
}

/**
 * Who went in or out of the reach of a scene that goes by turns out of turn (T-564), as in playtests a driver drove off in another's turn: one who went in
 * without being in the scene, with the call that brings them in; one of the order who went out before their turn of the round, as scene leave names them.
 * Read after the scene may have followed the party; nothing for a scene without turns.
 */
function byTurns(root: string, context: Context, world: World, went: Page[]): string[]
{
    const { scene } = readOpenScene(root);

    if (scene?.order === undefined) {
        return [];
    }

    const members = scene.with.map((link) => parsePageReference(link).name);
    const reached = (page: Page): boolean => locate(world, page).chain.some((holder) => holder.type === "place" && inSceneReach(world, scene, holder));
    const living = went.filter((page) => page.fields.status !== "dead");
    const names = living.filter((page) => sameName(members, page.name) === undefined && reached(page)).map((page) => page.name);
    const system = campaignSystem(root, context);
    const toCome = stillToCome(scene);
    const gone = living.filter((page) => sameName(toCome, page.name) !== undefined && !reached(page) && isStanding(world, system, scene, page.name)).map((page) => page.name);
    const unacted = gone.length === 0 ? [] : [unactedText({ names: gone, round: scene.round ?? 1 }).trimStart()];

    if (names.length === 0) {
        return unacted;
    }

    const bring = names.length === 1
        ? `${names[0]} is where ${scene.title} goes by turns, but not in it: if they act, bring them in with scene add, with ${names[0]}`
        : `${names.join(", ")} are where ${scene.title} goes by turns, but not in it: whoever of them acts, bring in with scene add, with [${names.join(", ")}]`;
    return [`${bring}, and they take their turn last.`, ...unacted];
}

/** The places a fight keeps after going out to `spot` (CON-3): those it kept, and the one it left, unless the new place already reaches them; none when empty. */
function leftBehind(world: World, scene: Scene, place: Page | undefined, spot: Page): string[] | undefined
{
    const kept = (scene.behind ?? []).flatMap((link) => pagesWithName(world, parsePageReference(link).name).slice(0, 1));
    const places = [...kept, ...(place === undefined ? [] : [place])].filter((one, index, all) => all.indexOf(one) === index && !inReachOf(world, spot, one));
    return places.length === 0 ? undefined : places.map((one) => `[[${one.name}]]`);
}

/**
 * The fight that went with the party goes on (T-518): who has not acted this round acts from where they stand; how to end it only once no foe of the round is
 * left to act, as a master read it as leave to skip three of them (T-564).
 */
function fightGoesOn(world: World, system: GameSystem | undefined, scene: Scene, went: Page[], place: Page | undefined): string
{
    const moved = new Set(went.map((page) => comparableText(page.name)));
    // Who acted in the round, kept done by a new order, acts no more in it (T-564).
    const after = stillToCome(scene).filter((name) => !moved.has(comparableText(name)));
    const round = scene.round === undefined ? "this round" : `round ${scene.round}`;
    const still = after.length === 0 ? "whoever is still in it acts on their turn" : after.length === 1 ? `${after[0]} still acts in ${round},` : `${after.join(", ")} still act in ${round}, each`;
    const behind = place === undefined ? "who stayed behind" : `who stayed behind in ${place.name}`;
    const end = after.some((name) => isFoe(world, scene, name) && isStanding(world, system, scene, name))
        ? `Tell each turn with scene next; those ${behind} leave the scene, with scene leave, only after their turn, once they can reach no one of the party.`
        : `Once it is over, scene leave ${behind}, or end the turns with scene order naming no one.`;
    return `The fight goes on and no one loses a turn: ${still} from where they stand, to follow, act on whom they still see, or stay. ${end}`;
}

/**
 * A journey made with move (TRV-15): the party taken from one stop of the roads to another, which travel would walk stop by stop, letting the time pass; undefined
 * for any other move. Inside one built region, how far it went instead, when both places have a point; into a place of one, what is around it (CIT-6).
 */
function journeyNote(root: string, world: World, scene: Scene | undefined, system: GameSystem | undefined, riders: Page[], destination: Page, measures: Measures): string | undefined
{
    const roads = roadsOf(world);
    const member = riders.find(isInParty);
    const place = member === undefined ? undefined : locate(world, member).chain.find((holder) => holder.type === "place");
    // Right in a way of a town with no journey, from the point of its line where they stand (POS-4).
    const inWay = member === undefined || readJourney(root) !== undefined ? undefined : wayPoint(root, world, member);
    // The town is that of their place, or outside any, of the stop of the way they stand in.
    const anchor = place === undefined || builtRegionOf(world, place) !== undefined ? place : (inWay?.stop ?? place);
    const town = anchor === undefined ? undefined : sharedTown(world, anchor, destination);

    // Who arrives in a place of a town hears what is around it (CIT-6).
    const around = member === undefined || builtRegionOf(world, destination) === undefined ? undefined : aroundText(world, destination, pointOf(world, destination), measures);

    if (place !== undefined && town !== undefined) {
        const [from, to] = [inWay?.point ?? pointOf(world, place), pointOf(world, destination)];
        const relation = from === undefined || to === undefined ? "here" : relationText(from, to, measures);
        // In a real city the minutes are those of the walk along its ways (CIT-12), the way's main streets said; else of the straight line (CIT-6).
        const along = from === undefined || to === undefined ? undefined : realWalk(world, town.page, from, to);
        const walk = from === undefined || to === undefined ? undefined : walkingMinutes(system, along?.metres ?? distanceBetween(from, to));
        const time = walk === undefined || walk < 1 ? "" : ` (about ${minutesText(walk)} on foot)`;
        const streets = along === undefined ? [] : mainStreets(walkLegs(along));
        const by = streets.length === 0 ? "" : ` along ${streets.join(" and ")}`;
        const lines = [
            along === undefined
                ? `${destination.name} is ${relation} of ${place.name}${time}, ${around ?? `in ${town.page.name}`}.`
                : `${destination.name} is ${lengthText(along.metres, measures)} from ${place.name}${by}${time}, ${relation} in a straight line, ${around ?? `in ${town.page.name}`}.`,
            comingOnTheWay(root, world, scene, riders, walk),
            inWay === undefined ? wayToWrite(root, world, town.page, place, destination) : "",
        ];
        return relation === "here" ? undefined : lines.filter((line) => line !== "").join("\n");
    }

    const arrival = around === undefined ? "" : `${destination.name} is ${around}.`;
    const [from, to] = [member === undefined ? undefined : roadEndOf(world, roads, member), roadEndOf(world, roads, destination)];

    // A journey only where roads lead, and never within a structure: changing level is a step (LVL-3).
    if (member === undefined || from === undefined || to === undefined || sameSpot(world, from.spot, to.spot) !== undefined || !roadsJoin(roads, from, to) || stepWithin(world, member, destination) !== undefined) {
        return arrival === "" ? undefined : arrival;
    }

    const [start, end] = [from.stops.length === 1 ? from.stops[0] : from.spot, to.stops.length === 1 ? to.stops[0] : to.spot];
    const journey =
        `${start.name} and ${end.name} are joined by roads: a journey goes with travel, which lets the time pass and moves them stop by stop (route to ${destination.name} says how long); a short way, as across a town, goes as now with move, then advance by the time it took.`;
    return [arrival, journey].filter((line) => line !== "").join("\n");
}

/**
 * What comes within the minutes of a walk in a town (CIT-6): the planned events due, and the effects on who walks that end; for the master to let the time pass
 * when the way matters. Nothing passes here.
 */
function comingOnTheWay(root: string, world: World, scene: Scene | undefined, riders: Page[], walk: number | undefined): string
{
    const now = readPresent(root).date;

    if (now === undefined || walk === undefined || walk < 1) {
        return "";
    }

    const within = (date: GameDate | undefined): boolean => date !== undefined && minutesBetween(now, date) > 0 && minutesBetween(now, date) <= walk;
    const events = plannedEvents(world).filter(isDated).filter((event) => within(event.date)).map((event) => `${event.page.name} is due at ${formatGameDate(event.date)}`);
    const effects = riders.flatMap((rider) =>
        effectsOn(world, scene, rider.name).flatMap((effect) => {
            const end = effect.end !== undefined && "date" in effect.end ? readGameDate(effect.end.date) : undefined;
            return end !== undefined && within(end) ? [`${effect.name} on ${rider.name} ends at ${formatGameDate(end)}`] : [];
        })
    );
    const coming = [...events, ...effects];
    return coming.length === 0 ? "" : `Within those ${minutesText(walk)}: ${coming.join("; ")}. Advance if the way matters.`;
}

/**
 * The second time the party goes between the same two places of a town, by the log (CIT-6), and once more the fifth: how to write the way that joins them, in
 * the town. Nothing when a road has both as stops.
 */
function wayToWrite(root: string, world: World, town: Page, from: Page, to: Page): string
{
    const same = (first: unknown, second: string): boolean => typeof first === "string" && comparableText(first) === comparableText(second);
    const pair = (one: unknown, other: unknown): boolean => (same(one, from.name) && same(other, to.name)) || (same(one, to.name) && same(other, from.name));
    const party = new Set(world.pages.filter(isInParty).map((page) => comparableText(page.name)));
    const before = readLog(root).filter((entry) => {
        const [pages, left] = [entry.data.pages, entry.data.from];
        const movers = Array.isArray(pages) ? pages.filter((name) => typeof name === "string" && party.has(comparableText(name))) : [];
        return entry.type === "moved" && typeof left === "object" && left !== null && movers.some((name) => pair((left as Record<string, unknown>)[name], entry.data.to));
    }).length;
    const joined = [...roadsOf(world).pages.values()].some((road) => {
        const stops = measuredStops(world, road)?.stops ?? [];
        return stops.some((stop) => same(stop, from.name)) && stops.some((stop) => same(stop, to.name));
    });
    return ![1, 4].includes(before) || joined
        ? ""
        : `The party has walked between ${from.name} and ${to.name} before: if a street joins them in play, write it, such as write "<its name>", type place, in [[${town.name}]], set kind=street, stops=[[${from.name}]], [[${to.name}]].`;
}

/** The texts of what changed around those who moved, each once. */
function distinctTexts(items: Surrounding[]): string[]
{
    return [...new Set(items.map((item) => item.text))];
}
