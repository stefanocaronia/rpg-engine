// Where the places of a world are, worked out once for each world (D-194): their own positions (POS-1); a stop without one on the line between two stops of
// its road that have one (POS-4), or on the edge of the town its road leaves (CIT-5); the lengths left out between two stops with a point (CIT-4); the regions
// (POS-6). Each on its map, with the coordinates its map uses (POS-8).
import { readLength } from "../../../../core/length.ts";
import { comparableText } from "../../../../core/text.ts";
import { distanceBetween, pointAlong } from "../../../../map/index.ts";
import { environmentAt, isEmptyField, locate, mapKey, type Page, pagesWithName, type Position, readPosition, readStops, sameFrame, type Stops, type World } from "../../../../pages/index.ts";

/** A region (POS-6): a place with a position and a radius, which covers the circle. */
export interface Region
{
    page: Page;
    centre: Position;
    radius: number;
}

/** A page and the holders of its chain, nearest first, that share its coordinates (POS-8): past them, a position belongs to another map. */
export function chainOnMap(world: World, page: Page): Page[]
{
    const chain = [page, ...locate(world, page).chain];
    const other = chain.findIndex((holder) => !sameFrame(world, holder, page));
    return other === -1 ? chain : chain.slice(0, other);
}

/** A place's own position, or the one its roads give it, rather than its container's: the places that show on the map. */
export function placedPosition(world: World, page: Page): Position | undefined
{
    return page.type !== "place" || page.system !== undefined ? undefined : placedOf(world).positions.get(page.path);
}

/** The regions of the world (POS-6): places of the campaign with a radius and a position, their own or one their roads give them. */
export function regionsOf(world: World): Region[]
{
    return placedOf(world).regions;
}

/**
 * A road's stops as written (ROA-1), each length left out measured: the distance between the points of its two stops, when both have one on the same map, else
 * still undefined (CIT-4). Undefined for a page that is no road of the campaign, or whose stops do not read.
 */
export function measuredStops(world: World, road: Page): Stops | undefined
{
    return placedOf(world).roads.get(road.path);
}

/** Why a length left out between two stops, by name, cannot be measured (CIT-4): a stop without a page or a point, stops on two maps, or at one point; undefined when it can. */
export function unmeasuredWhy(world: World, first: string, second: string): string | undefined
{
    const pages = [first, second].map((name) => pagesWithName(world, name)[0]);
    const points = pages.map((page) => (page === undefined ? undefined : placedPosition(world, page)));
    const absent = [first, second].filter((_, index) => pages[index] === undefined);
    const missing = [first, second].filter((_, index) => pages[index] !== undefined && points[index] === undefined);

    if (absent.length > 0) {
        return `${absent.join(" and ")} ${absent.length === 1 ? "has" : "have"} no page yet, nor a position`;
    }

    if (missing.length > 0) {
        return `${missing.join(" and ")} ${missing.length === 1 ? "has" : "have"} no position`;
    }

    const [from, to] = points as Position[];

    if (mapKey(world, pages[0] as Page) !== mapKey(world, pages[1] as Page)) {
        return `${first} and ${second} are on different maps, which no straight line joins`;
    }

    return distanceBetween(from, to) < 0.5 ? `${first} and ${second} are at the same point` : undefined;
}

/**
 * Whether a place's environment has a fabric (CIT-1), its own or from a place around it on its map (ENV-2): a region with one is built. A map of its own, as
 * catacombs under a town, is not built by the town's fabric.
 */
export function isBuilt(world: World, place: Page): boolean
{
    const onMap = chainOnMap(world, place);
    return environmentAt(world, place).some(({ entry, place: from }) => comparableText(entry.name) === "fabric" && !isEmptyField(entry.value) && onMap.includes(from));
}

/** What the map of a world holds: the places with a position, by their file; the regions; the roads' stops with their lengths measured, by the road's file. */
interface Placed
{
    positions: Map<string, Position>;
    regions: Region[];
    roads: Map<string, Stops>;
}

/** A road of the campaign whose stops read, with the page of each stop, undefined for one that is no page. */
interface ReadRoad
{
    road: Page;
    read: Stops;
    pages: (Page | undefined)[];
}

const known = new WeakMap<World, Placed>();

function placedOf(world: World): Placed
{
    let placed = known.get(world);

    if (placed === undefined) {
        placed = readPlaced(world);
        known.set(world, placed);
    }

    return placed;
}

/**
 * The places' own positions; then each stop without one between the stops of its road that have one, the first road that gives one (POS-4); then on the edge
 * of the region its road leaves (CIT-5), and again between stops, now with those on an edge; the lengths left out, measured; the regions among them.
 */
function readPlaced(world: World): Placed
{
    const own = new Map<string, Position>();

    for (const page of world.pages.filter((candidate) => candidate.type === "place" && candidate.system === undefined)) {
        const position = readPosition(page.fields.position);

        if (position !== undefined) {
            own.set(page.path, position);
        }
    }

    const roads = world.pages.filter((page) => page.type === "place" && page.system === undefined && !isEmptyField(page.fields.stops)).flatMap((road): ReadRoad[] => {
        const read = readStops(road.fields.stops);
        return "problem" in read ? [] : [{ road, read, pages: read.stops.map((name) => pagesWithName(world, name)[0]) }];
    });
    const positions = new Map(own);
    placeBetween(world, roads, positions, own);
    const edges = placeOnEdges(world, roads, positions);
    edges.forEach((point, path) => positions.set(path, point));
    placeBetween(world, roads, positions, new Map([...own, ...edges]));

    const measured = new Map(roads.map(({ road, read, pages }): [string, Stops] => {
        const lengths = read.lengths.map((length, index) => length ?? gap(world, positions, pages[index], pages[index + 1]));
        return [road.path, { stops: read.stops, lengths }];
    }));
    const regions = world.pages.flatMap((page) => {
        const radius = radiusOf(page);
        const centre = radius === undefined ? undefined : positions.get(page.path);
        return centre === undefined || radius === undefined || page.type !== "place" || page.system !== undefined ? [] : [{ page, centre, radius }];
    });
    return { positions, regions, roads: measured };
}

/**
 * Places each stop that has no point yet on the line between the nearest stops of its road with an anchor, by the lengths, on the same map (POS-4): only where
 * every length between them is written, as a length left out is measured from points.
 */
function placeBetween(world: World, roads: ReadRoad[], positions: Map<string, Position>, anchors: Map<string, Position>): void
{
    for (const { read, pages } of roads) {
        const anchored = pages.map((page) => (page === undefined ? undefined : anchors.get(page.path)));

        for (const [index, page] of pages.entries()) {
            const before = anchored.slice(0, index).findLastIndex((position) => position !== undefined);
            const after = anchored.findIndex((position, at) => at > index && position !== undefined);

            if (page === undefined || page.type !== "place" || positions.has(page.path) || before === -1 || after === -1) {
                continue;
            }

            const span = read.lengths.slice(before, after);
            // Only between stops of the same map: a passage between maps places nothing (POS-8).
            const shared = [pages[before], pages[after]].every((other) => other !== undefined && mapKey(world, page) === mapKey(world, other));

            if (shared && span.every((length) => length !== undefined)) {
                const along = (to: number): number => read.lengths.slice(before, to).reduce<number>((sum, length) => sum + (length ?? 0), 0);
                positions.set(page.path, pointAlong(anchored[before] as Position, anchored[after] as Position, along(index) / along(after)));
            }
        }
    }
}

/**
 * The points of the stops without one whose road leaves the town that holds them, its gates (POS-4, CIT-5): on the edge of the town, toward the first stop with
 * a point past the one outside it. Worked out from the points known before, so that the order of the roads does not matter.
 */
function placeOnEdges(world: World, roads: ReadRoad[], positions: Map<string, Position>): Map<string, Position>
{
    const seen = new Map<string, { page: Page; pages: (Page | undefined)[]; index: number; }[]>();

    for (const { pages } of roads) {
        for (const [index, page] of pages.entries()) {
            if (page !== undefined && page.type === "place" && page.system === undefined && !positions.has(page.path)) {
                seen.set(page.path, [...(seen.get(page.path) ?? []), { page, pages, index }]);
            }
        }
    }

    const edges = new Map<string, Position>();

    for (const [path, stops] of seen) {
        const point = edgePoint(world, stops, positions);

        if (point !== undefined) {
            edges.set(path, point);
        }
    }

    return edges;
}

/**
 * Where a stop is on the edge of its town, the outermost built region of its chain (POS-4, CIT-1), when a road of it leaves the town; undefined when none does,
 * nothing outside has a point, or it is in no town: never on the edge of a quarter, nor of a region without a fabric.
 */
function edgePoint(world: World, stops: { page: Page; pages: (Page | undefined)[]; index: number; }[], positions: Map<string, Position>): Position | undefined
{
    const page = stops[0].page;
    const isRegion = (holder: Page): boolean => holder.type === "place" && holder.system === undefined && positions.has(holder.path) && radiusOf(holder) !== undefined;
    const town = chainOnMap(world, page).slice(1).findLast((holder) => isRegion(holder) && isBuilt(world, holder));
    const [centre, radius] = town === undefined ? [undefined, undefined] : [positions.get(town.path), radiusOf(town)];

    if (town === undefined || centre === undefined || radius === undefined) {
        return undefined;
    }

    return stops.map(({ pages, index }) => edgeOfTown(world, { page: town, centre, radius }, pages, [index], (other) => positions.get(other.path))).find((edge) => edge !== undefined)?.point;
}

/** Whether a page is inside a place (CIT-5): the place itself, or held by it on the same map (POS-8). */
export function isInside(world: World, page: Page, place: Page): boolean
{
    return chainOnMap(world, page).includes(place);
}

/**
 * Where a road leaves a town (POS-4, CIT-5), from a stop inside it at one of the indexes whose neighbour is a stop outside: on the town's edge, toward the first
 * stop past it with a point on the town's map; with the neighbour outside and that stop. Undefined when the road leaves from none of them, or nothing past has a point.
 */
export function edgeOfTown(
    world: World,
    town: Region,
    pages: (Page | undefined)[],
    indexes: number[],
    pointOf: (page: Page) => Position | undefined,
): { point: Position; index: number; next: Page; beyond: Page; } | undefined
{
    for (const index of indexes) {
        for (const step of [1, -1]) {
            const [stop, next] = [pages[index], pages[index + step]];

            if (stop === undefined || !isInside(world, stop, town.page) || next === undefined || isInside(world, next, town.page)) {
                continue;
            }

            const beyond = (step > 0 ? pages.slice(index + 1) : pages.slice(0, index).reverse()).find((other) => other !== undefined && mapKey(world, other) === mapKey(world, town.page) && pointOf(other) !== undefined);
            const target = beyond === undefined ? undefined : pointOf(beyond);
            const distance = target === undefined ? 0 : distanceBetween(town.centre, target);

            if (beyond !== undefined && target !== undefined && distance > 0) {
                return { point: pointAlong(town.centre, target, town.radius / distance), index, next, beyond };
            }
        }
    }

    return undefined;
}

/** The length between two stops next to each other measured from their points (CIT-4); undefined when it cannot be. */
function gap(world: World, positions: Map<string, Position>, first: Page | undefined, second: Page | undefined): number | undefined
{
    const [from, to] = [first === undefined ? undefined : positions.get(first.path), second === undefined ? undefined : positions.get(second.path)];
    const same = first !== undefined && second !== undefined && mapKey(world, first) === mapKey(world, second);
    const distance = from === undefined || to === undefined || !same ? 0 : distanceBetween(from, to);
    return distance < 0.5 ? undefined : distance;
}

function radiusOf(page: Page): number | undefined
{
    return isEmptyField(page.fields.radius) ? undefined : readLength(page.fields.radius);
}
