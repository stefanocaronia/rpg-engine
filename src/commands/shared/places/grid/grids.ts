// The map of a place in play (GRD-1–GRD-3, D-324): its grid from the page's text, who stands where on it as the place's `at` lists them, what of them is
// wrong, and the squares a move leaves and takes.
import { formatStep } from "../../../../core/length.ts";
import { rememberedByText } from "../../../../core/memo.ts";
import type { Problem } from "../../../../core/problem.ts";
import { comparableText, sameName } from "../../../../core/text.ts";
import { builtIn, closedSquare, type Feature, firstOpenSquare, type Grid, mapBlock, readGrid, readSquare, type Square, squareName } from "../../../../grid/index.ts";
import { type DeclaredKind, playedKinds, squareKindIssues, squareKinds } from "../../../../map/index.ts";
import { environmentAt, findPage, levelsOf, links, locate, type MovePlan, nearestPlace, type Page, pagesWithName, parsePageReference, type World, writePage } from "../../../../pages/index.ts";
import type { Scene } from "../../../../scene/index.ts";
import type { GameSystem } from "../../../../systems/index.ts";
import { copyPlace, inSceneReach, sceneMembers, scenePlace } from "../../scene/scene.ts";
import { measuresOf } from "../world/measures.ts";

/** Someone or something on a place's map (GRD-3): the entry of `at` as written, the page or the copy of the open scene it names, and its square. */
export interface Standing
{
    entry: string;
    name: string;
    page?: Page;
    copy?: string;
    square?: Square;
}

/** The map of a place (GRD-1): its grid, and what of it cannot be read; none for a page that is no place or has no map block. */
export function placeGrid(page: Page): { grid: Grid; problems: string[]; } | undefined
{
    return page.type === "place" ? readMap(page.body) : undefined;
}

/**
 * The grid as the place draws it (D-325): the walls of a cave or a mine as rock, unless the legend says otherwise; and how its ground looks: the legend's own
 * floor or ground, else a cave's rock, a building's floor where it has walls, a town's paving, the biome the place has or inherits, or plain ground. Where it
 * is a floor and the legend names a ground, as the grass round a hut, how the place's open ground looks too (GRD-2).
 */
export function placeLook(world: World, place: Page, grid: Grid): { grid: Grid; ground: string; openGround?: string; }
{
    const kindOf = (page: Page): string | undefined => (typeof page.fields.kind === "string" ? page.fields.kind.trim().toLowerCase() : undefined);
    const underground = ["cave", "mine"].includes(kindOf(place) ?? "");
    const named = (symbol: string): boolean => !builtInLook(grid, symbol);
    const features = grid.features.map((feature) => (feature.symbol === "#" && underground && !named("#") ? { ...feature, kind: "rock" } : feature));
    const floor = features.find((feature) => feature.symbol === ".")?.kind ?? "floor";
    const walled = grid.lines.some((line) => line.includes("#")) && features.find((feature) => feature.symbol === "#")?.kind === "wall";
    const town = [place, ...locate(world, place).chain].some((page) => ["city", "town", "village"].includes(kindOf(page) ?? ""));
    const biome = environmentAt(world, place).find(({ entry }) => comparableText(entry.name) === "biome")?.entry.value;
    const openGround = underground ? "cave" : town ? "paving" : (biome ?? "plain");
    const floored = floor === "floor" && (named(".") || (walled && !underground));
    return { grid: { ...grid, features }, ground: floored ? "floor" : openGround, ...(floored && features.some((feature) => feature.kind === "ground") ? { openGround } : {}) };
}

/**
 * A word on a place just written (GRD-2): what of its map does not read, at every write while it does not, as a fix written outside the block changes nothing
 * of it; and, when the map changed, what the legend gives no kind, or one neither the engine nor the game draws, which the dashboard draws neutral, the characters drawn as squares, and,
 * at the open scene's place or one inside it, who of the scene acts there on no square.
 */
export function gridNotes(before: Page | undefined, after: Page, world: World, scene: Scene | undefined, system: GameSystem | undefined): string[]
{
    const map = placeGrid(after);

    if (map === undefined) {
        return [];
    }

    const problems = map.problems.map((problem) => `${after.name}'s map: ${problem}`);

    if (before !== undefined && mapBlock(before.body) === mapBlock(after.body)) {
        return problems;
    }

    // Who is drawn as part of the place goes, kind and all: only what stays is told its kind.
    const people = drawnPeople(world, scene, map.grid);
    const known = knownKinds(system);
    // By its kind, or by its name where the legend gives none.
    const unknown = map.grid.features.filter((feature) => !known.includes(feature.kind) && !people.includes(feature)).map((feature) => `${feature.symbol} ${feature.kind === "" ? feature.name : feature.kind}`);
    const drawn = unknown.length === 0 ? [] : [`The map draws ${unknown.join(", ")} neutral: write each with one of its kinds after its name and a colon, in English: ${known.join(", ")}.`];
    const named = people.map((feature) => `${feature.symbol} ${feature.name}`);
    const peopleNote = people.length === 0 ? [] : [`The map draws ${named.join(", ")} as part of the place: take them out of its rows and legend, and put each on their square with move --at.`];
    const here = world.pages.find((page) => page.path === after.path);
    const inScene = here !== undefined && inSceneReach(world, scene, here);
    const off = scene === undefined || !inScene ? undefined : offMapNote(world, here, scene, sceneMembers(scene));
    return [...problems, ...drawn, ...peopleNote, ...(off === undefined ? [] : [off])];
}

/** The kinds a map's legend may name (GRD-2, GRD-7): the game's own things first, then the engine's list. */
function knownKinds(system: GameSystem | undefined): string[]
{
    const own = Object.keys(gameKinds(system)).filter((kind) => !(squareKinds as readonly string[]).includes(kind));
    return [...own, ...squareKinds];
}

/** The kinds that are none of the engine's and the legends of these pages' maps name, each with the places that draw it (GRD-7). */
export function drawnKinds(pages: Page[]): Map<string, string[]>
{
    const drawn = new Map<string, string[]>();

    for (const page of pages) {
        for (const kind of new Set((placeGrid(page)?.grid.features ?? []).map((feature) => feature.kind))) {
            if (kind !== "" && !(squareKinds as readonly string[]).includes(kind)) {
                drawn.set(kind, [...(drawn.get(kind) ?? []), page.name]);
            }
        }
    }

    return drawn;
}

/** The kinds of square the game adds or redraws (GRD-7), its system's with its extensions' and the campaign's over them, without one the map refuses. */
export function gameKinds(system: GameSystem | undefined): Record<string, DeclaredKind>
{
    return playedKinds(system?.squareKinds ?? {});
}

/** What of the kinds of square a game system adds or redraws the map refuses (GRD-7), for validate: its own, as what an extension or the campaign adds is refused whole (CAM-3). */
export function squareKindProblems(system: GameSystem | undefined): Problem[]
{
    return Object.entries(system?.squareKinds ?? {}).flatMap(([name, kind]) => squareKindIssues(name, kind)).map((issue): Problem => ({
        message: `The map leaves out one of the kinds of square of the game system ${system?.name ?? ""}: ${issue}.`,
        fix: `install another version of it with package install ${system?.name ?? ""}, or tell its author`,
    }));
}

/** Who stands where in a place (GRD-3): its `at` entries, each with the page or the copy of the open scene it names, and its square when it gives one. */
export function standing(world: World, place: Page, scene: Scene | undefined): Standing[]
{
    return atEntries(place).map((entry) => {
        const match = /^(.*\S)\s+([A-Za-z]+\d+)$/.exec(entry.trim());
        const who = (match?.[1] ?? entry).trim();
        const square = match === null ? undefined : readSquare(match[2]);
        const linked = links(who)[0]?.page;
        const copy = linked === undefined ? sameName(Object.keys(scene?.copies ?? {}), who) : undefined;
        const page = copy === undefined ? pagesWithName(world, parsePageReference(linked ?? who).name)[0] : undefined;
        return { entry, name: copy ?? page?.name ?? linked ?? who, ...(page === undefined ? {} : { page }), ...(copy === undefined ? {} : { copy }), ...(square === undefined ? {} : { square }) };
    });
}

/** The entry of `at` that puts someone on a square: a page by its link, a copy by its name. */
export function atEntry(who: { page?: Page; copy?: string; }, square: Square): string
{
    return `${who.copy ?? `[[${who.page?.name ?? ""}]]`} ${squareName(square)}`;
}

/** The entries of a place's `at`, as written. */
export function atEntries(place: Page): string[]
{
    const value = place.fields.at;
    return (Array.isArray(value) ? value : value === undefined || value === null ? [] : [value]).filter((entry): entry is string => typeof entry === "string");
}

/**
 * The squares a move changes (GRD-3), as edits of the places' `at`: who moves leaves every square they had; who enters a place with a map from a place one of its
 * squares leads to stands on that square. The edits come first, so that the destination stays the last page written (CON-4).
 */
export function withSquares(world: World, plan: MovePlan, destination: Page | undefined): MovePlan
{
    const leaving = world.pages.filter((place) => place.type === "place").flatMap((place) => {
        const remove = standing(world, place, undefined).filter((one) => one.page !== undefined && plan.moving.includes(one.page)).map((one) => one.entry);
        return remove.length === 0 ? [] : [{ holder: place, field: "at", remove, add: [] }];
    });
    // A thing stands on no square, a cart drawn on the map among them (T-358): only who acts comes in on the door.
    const entering = destination === undefined ? [] : plan.moving.filter((page) => page.type !== "item").flatMap((page) => {
        const door = doorInto(destination, locate(world, page).chain);
        return door === undefined ? [] : [atEntry({ page }, door)];
    });
    const intoDestination = entering.length === 0 || destination === undefined ? [] : [{ holder: destination, field: "at", remove: [], add: entering }];
    return { ...plan, edits: [...leaving, ...plan.edits, ...intoDestination] };
}

/**
 * The square one enters a place's map by (GRD-3), coming from inside `holders`, its containers nearest first: the open one that leads to where it comes from;
 * none when the place has no map, no such square leads there, or it comes from inside the place itself, as up from its cellar, or put down by one who is there.
 */
export function doorInto(place: Page, holders: Page[]): Square | undefined
{
    const grid = placeGrid(place)?.grid;

    if (grid === undefined) {
        return undefined;
    }

    const inside = holders.findIndex((holder) => holder.path === place.path);
    const chain = (inside === -1 ? holders : holders.slice(0, inside)).map((holder) => comparableText(holder.name));
    const exits = grid.exits.filter((exit) => chain.includes(comparableText(exit.to)) && closedSquare(grid, exit.square) === undefined);
    return exits.sort((first, second) => chain.indexOf(comparableText(first.to)) - chain.indexOf(comparableText(second.to)))[0]?.square;
}

/** A word to the master when, in a scene at a place with a map, some stand on no square of it (GRD-3): who, and how to put them there. */
export function offMapNote(world: World, place: Page | undefined, scene: Scene, names: string[]): string | undefined
{
    const map = place === undefined ? undefined : placeGrid(place);

    if (place === undefined || map === undefined) {
        return undefined;
    }

    const placed = new Set(standing(world, place, scene).filter((one) => one.square !== undefined).map((one) => comparableText(one.name)));

    // Only who acts on this map with a square: one in a place of its own, as a floor of a network or a copy gone down to a deck, takes turns there, and one held
    // in a cart has none (GRD-3).
    const actsHere = (name: string): boolean => {
        const on = mapPlaceOf(world, scene, name);
        return on?.place.path === place.path && on.held === undefined;
    };

    const off = names.filter((name) => !placed.has(comparableText(name)) && actsHere(name));

    if (off.length === 0) {
        return undefined;
    }

    // One held by no place comes into the scene's place and onto its map in one move, as scene order says (T-551).
    const square = squareName(firstOpenSquare(map.grid));
    const outside = off.filter((name) => mapPlaceOf(world, scene, name)?.into === true);
    const example = (name: string): string => `page ${name}, ${outside.includes(name) ? `to ${place.name}, ` : ""}at ${square}`;
    const into = outside.length === 0
        ? ""
        : ` ${outside.join(", ")} ${outside.length === 1 ? "is" : "are"} in no place yet: each comes in with to ${place.name} as well${outside.includes(off[0]) ? "" : `, such as ${example(outside[0])}`}.`;
    return `${place.name} has a map: put ${off.join(", ")} on it, one at a time, such as ${example(off[0])}.${into}`;
}

/** To who stands on a square of the map they act on as their turn goes on: to move there as the story moves them, which the player sees (T-333). */
export function moveOnMapNote(world: World, scene: Scene | undefined, name: string): string | undefined
{
    const place = mapPlaceOf(world, scene, name)?.place;
    const onSquare = place !== undefined && placeGrid(place) !== undefined && standing(world, place, scene).some((one) => one.square !== undefined && comparableText(one.name) === comparableText(name));
    return onSquare ? `Where ${name} moves this turn, move them on the map first, with move ${name} --at.` : undefined;
}

/**
 * What one stands in, whose map move --at puts it on (GRD-3): for a copy of the open scene, the place it stands in (CON-3), else what holds its page right; a
 * level's room or deck is its own place, never its structure.
 */
export function standingIn(world: World, scene: Scene | undefined, who: { page?: Page; copy?: string; }): Page | undefined
{
    return who.copy !== undefined ? copyPlace(world, scene, who.copy) : who.page === undefined ? undefined : locate(world, who.page).chain[0];
}

/**
 * The place one of the open scene acts on, by name (GRD-3): the one it stands in; with `held`, the one where what holds it stands, as a prisoner in a cart, who
 * has no square of its own; the scene's, with `into`, for a page held by no place, which comes onto its map with move --to. None when neither is a place.
 */
export function mapPlaceOf(world: World, scene: Scene | undefined, name: string): { place: Page; into?: true; held?: true; } | undefined
{
    const copy = sameName(Object.keys(scene?.copies ?? {}), name);
    const page = copy === undefined ? findPage(world, name) : undefined;
    const holder = standingIn(world, scene, { ...(page === undefined ? {} : { page }), ...(copy === undefined ? {} : { copy }) });

    if (holder?.type === "place") {
        return { place: holder };
    }

    const holdersPlace = page === undefined ? undefined : nearestPlace(world, page);

    if (holdersPlace !== undefined) {
        return { place: holdersPlace, held: true };
    }

    const place = scenePlace(world, scene);
    return place === undefined ? undefined : { place, into: true };
}

/** The side of a square where the game system gives none, in metres (GRD-4, GRD-7). */
export const defaultSquare = 1.5;

/**
 * How a place's map is drawn, for whoever is told to draw one (GRD-1, GRD-2, GRD-7): its block, the side of a square, the legend's lines and the kinds they
 * name, the game's own first; `first` says what to draw, as Draw it. The kinds are said here, before the map is written, or the master writes ones it
 * knows from elsewhere.
 */
export function howToDrawMap(first: string, world: World, system: GameSystem | undefined): string
{
    const measures = measuresOf(world.root, system);
    // As a step is said, with its half metre: a rounded side has every car drawn a square short.
    const side = formatStep(system?.grid?.square ?? defaultSquare, measures.units, measures.imperial);
    return `${first} with write, in a new section of its page: a block that opens with \`\`\`map, one character a square, a square ${side} a side, # wall, . ground, + door, a space outside; inside the same block, after a blank line, one legend line for each other character, its name in the campaign's language then its kind, in English, one of ${
        knownKinds(system).join(", ")
    }: "r <its name, in the campaign's language>: rubble, difficult". Draw each thing as long and wide as it is.`;
}

/** For a fight or an exploration in a place with no map: to draw one, as where everyone stands matters there (D-606); never for a structure, whose levels have theirs. */
export function noMapNote(world: World, place: Page | undefined, system: GameSystem | undefined): string | undefined
{
    if (place === undefined || placeGrid(place) !== undefined || levelsOf(world, place).length > 0) {
        return undefined;
    }

    return `${place.name} has no map, and where everyone stands matters here: draw it first, then tell the scene, and only then the rest. ${
        howToDrawMap("Draw what the scene can reach now", world, system)
    } Draw no one on it: put each one in the scene on their square with move --at.`;
}

/** Takes copies of the open scene off the map of the place each stands in (GRD-3, CON-3), as they leave, go down, or the scene closes or goes elsewhere. */
export function clearCopies(world: World, scene: Scene, names: string[]): void
{
    const gone = new Set(names.map(comparableText));
    const places = names.flatMap((name) => copyPlace(world, scene, name) ?? []).filter((place, index, all) => all.indexOf(place) === index);

    for (const place of places) {
        const leaving = standing(world, place, scene).filter((one) => one.copy !== undefined && gone.has(comparableText(one.copy))).map((one) => one.entry);

        if (leaving.length > 0) {
            const kept = atEntries(place).filter((entry) => !leaving.includes(entry));
            writePage(world, place.name, undefined, kept.length === 0 ? { unset: ["at"] } : { set: { at: kept } });
        }
    }
}

/** What is wrong with the places' maps and with who stands where on them (GRD-2, GRD-3), for validate. */
export function gridProblems(world: World, scene: Scene | undefined): Problem[]
{
    return world.pages.filter((page) => page.type === "place" && page.system === undefined).flatMap((place): Problem[] => {
        const map = placeGrid(place);
        const placed = standing(world, place, scene);

        if (map === undefined) {
            return placed.length === 0 ? [] : [{ path: place.path, message: `${place.name} says who stands where, at, but has no map.`, fix: `write its map in a map block (GRD-1), or unset at` }];
        }

        const exits = map.grid.exits.filter((exit) => pagesWithName(world, exit.to)[0] === undefined).map((exit): Problem => ({
            path: place.path,
            message: `${place.name}'s map leads from ${squareName(exit.square)} to ${exit.to}, which is no page.`,
            fix: `write ${exit.to}, or the exit with the name of a place`,
        }));
        return [
            ...map.problems.map((message): Problem => ({ path: place.path, message: `${place.name}'s map: ${message}` })),
            ...exits,
            ...placed.flatMap((one) => standingProblem(world, scene, place, map.grid, one)),
            ...twiceOn(place, placed),
        ];
    });
}

/** Whether a symbol every map has keeps its own name and drawing, the legend saying nothing of it. */
function builtInLook(grid: Grid, symbol: string): boolean
{
    const feature = grid.features.find((one) => one.symbol === symbol);
    const own = builtIn.find((one) => one.symbol === symbol);
    return feature !== undefined && own !== undefined && feature.name === own.name && feature.kind === own.kind;
}

/** The symbols of a map's legend that name a character or a creature, the campaign's or one in the open scene. */
function drawnPeople(world: World, scene: Scene | undefined, grid: Grid): Feature[]
{
    const campaign = world.pages.filter((page) => page.system === undefined && (page.type === "character" || page.type === "creature")).map((page) => page.name);
    const people = new Set([...campaign, ...(scene === undefined ? [] : sceneMembers(scene))].map(comparableText));
    return grid.features.filter((feature) => people.has(comparableText(feature.name)));
}

const readMap = rememberedByText((text: string): { grid: Grid; problems: string[]; } | undefined => {
    const block = mapBlock(text);
    return block === undefined ? undefined : readGrid(block);
});

/** What is wrong with one entry of a place's `at` (GRD-3): no square, no one by that name, someone the place does not hold, a closed square. */
function standingProblem(world: World, scene: Scene | undefined, place: Page, grid: Grid, one: Standing): Problem[]
{
    const fix = `move them there with move, at a square, or remove "${one.entry}" from ${place.name}'s at`;

    if (one.square === undefined) {
        return [{ path: place.path, message: `"${one.entry}", in ${place.name}'s at, gives no square.`, fix: `write it as [[Name]] C4` }];
    }

    if (one.page === undefined && one.copy === undefined) {
        return [{ path: place.path, message: `${one.name} stands on ${squareName(one.square)} in ${place.name}, but there is no page or copy of the open scene there by that name.`, fix }];
    }

    if ((one.page !== undefined && locate(world, one.page).chain[0] !== place) || (one.copy !== undefined && copyPlace(world, scene, one.copy) !== place)) {
        return [{ path: place.path, message: `${one.name} stands on ${squareName(one.square)} in ${place.name}, but is not in it.`, fix }];
    }

    const closed = closedSquare(grid, one.square);
    return closed === undefined ? [] : [{ path: place.path, message: `${one.name} stands on ${squareName(one.square)} in ${place.name}, but ${closed}.`, fix }];
}

/** Those who stand on more than one square of a place (GRD-3): each once, with their squares. */
function twiceOn(place: Page, placed: Standing[]): Problem[]
{
    const same = (one: Standing, other: Standing): boolean => (one.page !== undefined && one.page === other.page) || (one.copy !== undefined && one.copy === other.copy);
    return placed.filter((one, index) => placed.findIndex((other) => same(other, one)) === index).flatMap((one): Problem[] => {
        const squares = placed.flatMap((other) => (same(other, one) && other.square !== undefined ? [squareName(other.square)] : []));
        return squares.length < 2 ? [] : [{ path: place.path, message: `${one.name} stands on more than one square in ${place.name}: ${squares.join(", ")}.`, fix: "move them with move, at the one square they are on" }];
    });
}
