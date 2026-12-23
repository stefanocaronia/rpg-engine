import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { comparableText } from "../../core/text.ts";
import { closedSquare, featureAt, firstOpenSquare, type Grid, readSquare, type Square, squareName } from "../../grid/index.ts";
import { isInParty, levelOf, locate, type Page, parsePageReference, type World, writePage } from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import { campaignSystem, campaignWorld } from "../shared/campaign/world.ts";
import { atEntries, atEntry, clearCopies, doorInto, howToDrawMap, measuresOf, moveFacts, placeGrid, type Standing, standing, standingIn } from "../shared/places/index.ts";
import { copyName, copyPlace, inSceneReach, scenePlace, updateScene } from "../shared/scene/scene.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { pageOf, placeTo } from "./destination.ts";
import { moveInto } from "./into.ts";
import type { MoveResult } from "./result.ts";

/**
 * Puts one page or copy of the open scene on a square of a place's map (GRD-3): of the place it goes to with `to`, or of the one it is right in; the place's
 * `at` changes, and a line goes in the log, kept out of the diary. Refused before anything moves: outside the map, on a wall or on what blocks, or for a place
 * without a map.
 */
export function moveOnMap(root: string, context: Context, world: World, scene: Scene | undefined, names: string[], at: string, to: string | undefined): MoveResult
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
 * Takes copies of the open scene into a place inside the scene's, as a pirate down to the hold, or back to the scene's own (CON-3, GRD-3): the scene keeps where
 * each stands in `within`; they leave their squares, and come in on the square that leads from where they were. A line goes in the log, hidden.
 */
export function moveCopies(root: string, context: Context, world: World, scene: Scene, names: string[], to: string, placing = false): MoveResult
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

/** A word to the master on the square one now stands on (GRD-5): what it is, when it is difficult or hidden from the player. */
function groundNote(grid: Grid, square: Square): string | undefined
{
    const feature = featureAt(grid, square);
    const marks = [feature?.difficult ? "difficult ground" : "", feature?.hidden ? "hidden: the player does not know it is there" : ""].filter((mark) => mark !== "");
    return feature === undefined || marks.length === 0 ? undefined : `${squareName(square)} is ${feature.name}, ${marks.join(", ")}.`;
}
