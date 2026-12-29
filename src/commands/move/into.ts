import type { Context } from "../../core/context.ts";
import { firstOpenSquare, squareName } from "../../grid/index.ts";
import { canHold, kindNamed, locate, type Page, parsePageReference, stackName, type World } from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import { picturesNote } from "../shared/campaign/images.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { movePages } from "../shared/moves.ts";
import { measuresOf, placeGrid, standing, type Surrounding, surroundings, surroundingsChange } from "../shared/places/index.ts";
import { checkMoveRoom } from "../shared/sheet/capacity.ts";
import { notEquippedNotes, stackArrivals } from "../shared/sheet/equipped.ts";
import { heldStack, type StackMove, stackMoveSteps, writeStacks } from "../shared/sheet/stacks.ts";
import { pageOf, placeTo } from "./destination.ts";
import { journeyNote } from "./journey.ts";
import { byTurns, followParty } from "./party.ts";
import type { MoveResult } from "./result.ts";

/**
 * Moves pages into a place, an item or a character (CON-4), and pieces of stacks from a container (STK-6), and says what changed around them (CON-8, ENV-5). The stacks
 * are checked before anything moves.
 */
export function moveInto(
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
    const steps = stackMoveSteps(world, stacks);
    const moved = movePages(root, context, world, pages, destination, steps);
    const counted = steps.length === 0 ? undefined : writeStacks(root, context, moved.world, steps);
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
    const steps = stackMoveSteps(world, moves);
    const written = writeStacks(root, context, world, steps);
    const target = written.world.pages.find((page) => page.path === destination.path) ?? destination;
    return {
        moved: moves.map(movedPieces),
        already: kinds.filter((kind) => !moves.some((move) => move.kind === kind)).map((kind) => kind.name),
        to: target.name,
        chain: [target, ...locate(written.world, target).chain].map((page) => page.name),
        there: [],
        here: [],
        noLonger: [],
        notes: [...written.notes, ...notEquippedNotes(written.world, campaignSystem(root, context), stackArrivals(steps))],
        problems: world.problems,
    };
}

/** "3 torce": the pieces a move takes, by the name their stack goes by. */
function movedPieces(move: StackMove): string
{
    return `${move.count} ${stackName(move.from.stack)}`;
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

/** The texts of what changed around those who moved, each once. */
function distinctTexts(items: Surrounding[]): string[]
{
    return [...new Set(items.map((item) => item.text))];
}
