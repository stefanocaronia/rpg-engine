// The geography the master paints (D-637, POS-9): the region each hex of the grid takes, 6 km wide and wider on a far map, the water as one body with its
// shore drawn by hand, and the way round painted water. Pure, as the rest of the map's working; the shore's waves are fixed in the world, the same at every drawing.
import type { MapPoint } from "../../data.ts";
import type { Area } from "./layout.ts";

/** How wide a hex is at the nearest, in km: the grid the master paints on. */
export const hexKm = 6;

/** A hex of a grid: its column, west to east, and its row, south to north, as hexCentre takes them. */
export interface GridHex
{
    column: number;
    row: number;
}

/** The hexes a region paints, 6 km wide, and the circle its page gives it too, the shore beside a town (CIT-3), where it has one. */
export interface Painted
{
    hexes: GridHex[];
    keys: Set<string>;
    circle?: MapPoint & { radius: number; };
    /** How wide it is, in km, east to west or north to south, the wider. */
    across: number;
}

/** A region of the map: by its circle, or by the hexes the master paints, its x, y and radius then those of its hexes: where the map brings it, how wide. */
export type Region = Area & { painted?: Painted; };

/** What a world's regions make of the grid. */
export interface Geography
{
    /** The region a hex of a grid `across` km wide takes; none for the bare land. */
    regionAt: (column: number, row: number, across: number) => Region | undefined;
    /** The hexes of water of a grid, by their key. */
    water: (across: number) => Map<string, GridHex>;
    /** The 6 km hexes of water a region paints, by their key: those a road goes round. */
    paintedWater: () => Set<string>;
    /** The water as drawn on a grid: its shore by hand, as an SVG path in km; that of one region alone with `only`. */
    shore: (across: number, only?: string) => string;
}

/** The painted water a way goes round: its 6 km hexes, by their key; the towns, where the painting stops (CIT-3). */
export interface PaintedWater
{
    wet: Set<string>;
    towns: Area[];
}

// How much land a hex of 6 km covers, in square km: a painted region's size is its hexes', as the engine measures it (POS-9).
const hexArea = hexKm * hexKm * Math.sqrt(3) / 2;
// How far a way keeps off painted water where it can, in km; how far a way may go round it, as times the straight line, before it is taken to cross it.
const shoreKeep = 0.9;
const longestDetour = 3;
// How many hexes the way round water looks at, at most: about 270 km around.
const searchedHexes = 6000;
// The geographies worked out last, by their regions and towns: a drawing asks for its own again at every move.
const recent: { regions: Region[]; towns: Area[]; geography: Geography; }[] = [];

/** The centre of a hex of the grid, in km: flat on top, its odd columns half a hex north. */
export function hexCentre(column: number, row: number, across: number): MapPoint
{
    return { x: column * across / Math.sqrt(3) * 1.5, y: row * across + (isOdd(column) ? across / 2 : 0) };
}

/** The corners of a hex flat on top, in km, from its centre and how wide it is, counterclockwise from the east one. */
export function hexCorners(hex: MapPoint, across: number): MapPoint[]
{
    const radius = across / Math.sqrt(3);
    return Array.from({ length: 6 }, (_, corner) => ({ x: hex.x + radius * Math.cos(Math.PI / 3 * corner), y: hex.y + radius * Math.sin(Math.PI / 3 * corner) }));
}

export function hexKey(column: number, row: number): string
{
    return `${column},${row}`;
}

/** The hex of a grid a point stands in: the one whose centre is nearest. */
export function hexOfPoint(point: MapPoint, across: number): GridHex
{
    const step = across / Math.sqrt(3) * 1.5;
    const near = Math.round(point.x / step);
    let found: GridHex = { column: near, row: 0 };
    let nearest = Infinity;

    for (let column = near - 1; column <= near + 1; column++) {
        const middle = Math.round((point.y - (isOdd(column) ? across / 2 : 0)) / across);

        for (let row = middle - 1; row <= middle + 1; row++) {
            const centre = hexCentre(column, row, across);
            const distance = Math.hypot(centre.x - point.x, centre.y - point.y);

            if (distance < nearest) {
                [found, nearest] = [{ column: column + 0, row: row + 0 }, distance];
            }
        }
    }

    return found;
}

/** The six hexes around one, by its sides, from the north-east one counterclockwise: side n runs from corner n to the next. */
export function hexNeighbours(hex: GridHex): GridHex[]
{
    const { column, row } = hex;
    const up = isOdd(column) ? 1 : 0;
    return [
        { column: column + 1, row: row + up },
        { column, row: row + 1 },
        { column: column - 1, row: row + up },
        { column: column - 1, row: row + up - 1 },
        { column, row: row - 1 },
        { column: column + 1, row: row + up - 1 },
    ];
}

/** How much land a region covers, in square km: its hexes' when it paints them, else its circle's. */
export function regionSize(region: Region): number
{
    return region.painted === undefined ? Math.PI * region.radius ** 2 : region.painted.keys.size * hexArea;
}

/** A region's own circle: its own; for one that paints hexes, the one its page gives it too (CIT-3), else none. */
export function ownCircle(region: Region): Region | undefined
{
    const circle = region.painted === undefined ? region : region.painted.circle;
    return circle === undefined ? undefined : { ...region, x: circle.x, y: circle.y, radius: circle.radius };
}

/**
 * What the regions make of the grid (D-637): at 6 km a hex takes the smallest region over it, by its circle round the hex's centre or by the hexes it paints;
 * a wider hex takes the region of most of the 6 km hexes in it, the land outside every painted one by its centre, as before painting. The hex a town's
 * centre is in is never water; inside a town's circle its own drawing holds, which the map draws over the painting.
 */
export function geographyOf(regions: Region[], towns: Area[]): Geography
{
    const known = recent.find((one) => same(one.regions, regions) && same(one.towns, towns));

    if (known !== undefined) {
        return known.geography;
    }

    const geography = workedOut(regions, towns);
    recent.unshift({ regions: [...regions], towns: [...towns], geography });
    recent.length = Math.min(recent.length, 4);
    return geography;
}

/** The shore of a body of hexes, as loops of their outer sides, each a ring of corners; islands are loops of their own. */
export function shoreLoops(hexes: Map<string, GridHex>, across: number): MapPoint[][]
{
    const pointKey = (point: MapPoint): string => `${Math.round(point.x * 1000)},${Math.round(point.y * 1000)}`;
    const sides = new Map<string, [MapPoint, MapPoint]>();

    for (const hex of hexes.values()) {
        const corners = hexCorners(hexCentre(hex.column, hex.row, across), across);

        for (const [side, other] of hexNeighbours(hex).entries()) {
            if (!hexes.has(hexKey(other.column, other.row))) {
                sides.set(pointKey(corners[side]), [corners[side], corners[(side + 1) % 6]]);
            }
        }
    }

    const loops: MapPoint[][] = [];

    for (const [start, first] of sides) {
        if (!sides.has(start)) {
            continue;
        }

        const loop: MapPoint[] = [];
        let side: [MapPoint, MapPoint] | undefined = first;
        let at = start;

        while (side !== undefined) {
            loop.push(side[0]);
            sides.delete(at);
            at = pointKey(side[1]);
            side = sides.get(at);
        }

        loops.push(loop);
    }

    return loops;
}

/**
 * A loop of hexes' sides drawn by hand (D-637, variant B): rounded, then taken every so often and moved by waves fixed in the world, so that a coast looks
 * the same at every drawing; on a wider grid, the same waves wider.
 */
export function byHand(loop: MapPoint[], across: number): MapPoint[]
{
    let points = loop;

    for (let pass = 0; pass < 4; pass++) {
        points = points.flatMap((point, index) => {
            const next = points[(index + 1) % points.length];
            return [{ x: point.x * 0.75 + next.x * 0.25, y: point.y * 0.75 + next.y * 0.25 }, { x: point.x * 0.25 + next.x * 0.75, y: point.y * 0.25 + next.y * 0.75 }];
        });
    }

    const wide = across / hexKm;
    const step = across / 120;
    const fine: MapPoint[] = [];

    for (const [index, from] of points.entries()) {
        const to = points[(index + 1) % points.length];
        const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / step));

        for (let at = 0; at < steps; at++) {
            fine.push({ x: from.x + (to.x - from.x) * at / steps, y: from.y + (to.y - from.y) * at / steps });
        }
    }

    const wave = (x: number, y: number): number => 0.42 * Math.sin(x * 0.45 + y * 0.31 + 1.3) + 0.12 * Math.sin(x * 1.7 - y * 1.3 + 0.4) + 0.045 * Math.sin(x * 5.1 + y * 4.3) + 0.018 * Math.sin(x * 13 - y * 11);
    return fine.map((point) => {
        const [x, y] = [point.x / wide, point.y / wide];
        return { x: point.x + wave(x, y) * wide, y: point.y + wave(y + 7, x - 3) * wide };
    });
}

/**
 * The points a way goes through round painted water it would cross, in km: along the land's hexes, as straight as the water lets it, keeping off the shore;
 * none when the straight line stays on land, or when the way round is so long that the way must cross it, as a ferry.
 */
export function roundWater(from: MapPoint, to: MapPoint, water: PaintedWater): MapPoint[]
{
    const [start, end] = [hexOfPoint(from, hexKm), hexOfPoint(to, hexKm)];
    const ends = new Set([hexKey(start.column, start.row), hexKey(end.column, end.row)]);
    // Inside a town the painting stops: its ground is its own.
    const inTown = (point: MapPoint): boolean => water.towns.some((town) => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius);
    const dry = (hex: GridHex): boolean => ends.has(hexKey(hex.column, hex.row)) || !water.wet.has(hexKey(hex.column, hex.row)) || inTown(hexCentre(hex.column, hex.row, hexKm));

    const clear = (one: MapPoint, other: MapPoint): boolean => {
        const length = Math.hypot(other.x - one.x, other.y - one.y);
        const steps = Math.max(1, Math.ceil(length / 0.5));
        return Array.from({ length: steps + 1 }, (_, step) => ({ x: one.x + (other.x - one.x) * step / steps, y: one.y + (other.y - one.y) * step / steps })).every((point) => {
            // Near the way's own ends, as a port on the shore, only the point itself.
            const free = Math.min(Math.hypot(point.x - from.x, point.y - from.y), Math.hypot(point.x - to.x, point.y - to.y)) < 2;
            const around = free ? [point] : [point, ...[0, 1, 2, 3].map((side) => ({ x: point.x + shoreKeep * Math.cos(side * Math.PI / 2), y: point.y + shoreKeep * Math.sin(side * Math.PI / 2) }))];
            return around.every((one) => inTown(one) || dry(hexOfPoint(one, hexKm)));
        });
    };

    if (clear(from, to)) {
        return [];
    }

    const path = landPath(start, end, dry);
    const straight = Math.hypot(to.x - from.x, to.y - from.y);

    if (path === undefined || path.length * hexKm > straight * longestDetour + hexKm * 2) {
        return [];
    }

    // As straight as the water lets it: from each point, on to the farthest one in sight.
    const points = [from, ...path.slice(1, -1).map((hex) => hexCentre(hex.column, hex.row, hexKm)), to];
    const through: MapPoint[] = [];

    for (let at = 0; at < points.length - 1;) {
        let next = points.length - 1;

        while (next > at + 1 && !clear(points[at], points[next])) {
            next--;
        }

        if (next < points.length - 1) {
            through.push(points[next]);
        }

        at = next;
    }

    return through;
}

function workedOut(regions: Region[], towns: Area[]): Geography
{
    const bySize = [...regions].sort((first, second) => regionSize(first) - regionSize(second));
    const circles = bySize.filter((region) => ownCircle(region) !== undefined);
    const painted = bySize.filter((region) => region.painted !== undefined);
    const paintedHexes = new Map(painted.flatMap((region) => region.painted?.hexes.map((hex) => [hexKey(hex.column, hex.row), hex] as const) ?? []));
    const townHexes = new Map<number, Set<string>>();
    const fine = new Map<string, Region | undefined>();
    const bins = new Map<number, Map<string, Map<Region, number>>>();
    const waters = new Map<number, Map<string, GridHex>>();
    const shores = new Map<string, string>();

    const townsAt = (across: number): Set<string> => {
        const found = townHexes.get(across) ?? new Set(towns.map((town) => hexOfPoint(town, across)).map((hex) => hexKey(hex.column, hex.row)));
        townHexes.set(across, found);
        return found;
    };

    const inCircle = (region: Region, centre: MapPoint): boolean => {
        const circle = region.painted === undefined ? region : region.painted.circle;
        return circle !== undefined && Math.hypot(centre.x - circle.x, centre.y - circle.y) <= circle.radius;
    };

    // At 6 km: the smallest region over the hex; on a town's, the smallest that is not water.
    const atFine = (column: number, row: number): Region | undefined => {
        const key = hexKey(column, row);

        if (fine.has(key)) {
            return fine.get(key);
        }

        const centre = hexCentre(column, row, hexKm);
        const over = bySize.filter((region) => region.painted?.keys.has(key) === true || inCircle(region, centre));
        const found = over[0]?.biome === "water" && townsAt(hexKm).has(key) ? over.find((region) => region.biome !== "water") : over[0];
        fine.set(key, found);
        return found;
    };

    // How many painted hexes of 6 km each region takes in each wider hex.
    const binsAt = (across: number): Map<string, Map<Region, number>> => {
        const known = bins.get(across);

        if (known !== undefined) {
            return known;
        }

        const found = new Map<string, Map<Region, number>>();

        for (const hex of paintedHexes.values()) {
            const region = atFine(hex.column, hex.row);
            const wide = hexOfPoint(hexCentre(hex.column, hex.row, hexKm), across);
            const key = hexKey(wide.column, wide.row);
            const counts = found.get(key) ?? new Map<Region, number>();

            if (region !== undefined) {
                counts.set(region, (counts.get(region) ?? 0) + 1);
            }

            found.set(key, counts);
        }

        bins.set(across, found);
        return found;
    };

    const regionAt = (column: number, row: number, across: number): Region | undefined => {
        if (across === hexKm) {
            return atFine(column, row);
        }

        const key = hexKey(column, row);
        const centre = hexCentre(column, row, across);
        const town = townsAt(across).has(key);
        const counts = binsAt(across).get(key) ?? new Map<Region, number>();
        const counted = [...counts.values()].reduce((sum, count) => sum + count, 0);
        // The hexes no region paints keep the region over the wide hex's centre, as before painting; on a tie, they win.
        const rest = circles.filter((region) => inCircle(region, centre) && !(town && region.biome === "water"))[0];
        let best = { region: rest, count: Math.max(0, (across / hexKm) ** 2 - counted) + (rest === undefined ? 0 : counts.get(rest) ?? 0) };

        for (const [region, count] of counts) {
            if (region !== rest && count > best.count && !(town && region.biome === "water")) {
                best = { region, count };
            }
        }

        return best.region;
    };

    const water = (across: number): Map<string, GridHex> => {
        const known = waters.get(across);

        if (known !== undefined) {
            return known;
        }

        const near = across === hexKm ? [...paintedHexes.values()] : [...binsAt(across).keys()].map((key) => {
            const [column, row] = key.split(",").map(Number);
            return { column, row };
        });
        const ringed = circles.filter((region) => region.biome === "water").flatMap((region) => hexesNear(region, region.radius, across));
        const found = new Map([...near, ...ringed].filter((hex) => regionAt(hex.column, hex.row, across)?.biome === "water").map((hex) => [hexKey(hex.column, hex.row), hex] as const));
        waters.set(across, found);
        return found;
    };

    const shore = (across: number, only?: string): string => {
        const key = `${across} ${only ?? ""}`;
        const known = shores.get(key);

        if (known !== undefined) {
            return known;
        }

        const body = only === undefined ? water(across) : new Map([...water(across)].filter(([, hex]) => regionAt(hex.column, hex.row, across)?.name === only));
        const path = shoreLoops(body, across).map((loop) => byHand(loop, across)).map((loop) => `M${loop.map((point) => `${point.x.toFixed(3)} ${point.y.toFixed(3)}`).join("L")}Z`).join("");
        shores.set(key, path);
        return path;
    };

    const paintedWater = (): Set<string> => new Set([...water(hexKm)].filter(([, hex]) => regionAt(hex.column, hex.row, hexKm)?.painted !== undefined).map(([key]) => key));
    return { regionAt, water, paintedWater, shore };
}

/** The hexes of a grid round a circle, a hex beyond it on every side. */
function hexesNear(centre: MapPoint, radius: number, across: number): GridHex[]
{
    const step = across / Math.sqrt(3) * 1.5;
    const hexes: GridHex[] = [];

    for (let column = Math.floor((centre.x - radius) / step) - 1; column <= Math.ceil((centre.x + radius) / step) + 1; column++) {
        for (let row = Math.floor((centre.y - radius) / across) - 1; row <= Math.ceil((centre.y + radius) / across) + 1; row++) {
            hexes.push({ column, row });
        }
    }

    return hexes;
}

/** The shortest row of dry hexes from one to another, each beside the one before; none when it is farther than searchedHexes allow. */
function landPath(start: GridHex, end: GridHex, dry: (hex: GridHex) => boolean): GridHex[] | undefined
{
    const endKey = hexKey(end.column, end.row);
    const cameFrom = new Map<string, GridHex | undefined>([[hexKey(start.column, start.row), undefined]]);
    const queue: GridHex[] = [start];

    for (let at = 0; at < queue.length && cameFrom.size < searchedHexes; at++) {
        const hex = queue[at];

        if (hexKey(hex.column, hex.row) === endKey) {
            const path: GridHex[] = [];

            for (let step: GridHex | undefined = hex; step !== undefined; step = cameFrom.get(hexKey(step.column, step.row))) {
                path.unshift(step);
            }

            return path;
        }

        for (const next of hexNeighbours(hex)) {
            const key = hexKey(next.column, next.row);

            if (!cameFrom.has(key) && dry(next)) {
                cameFrom.set(key, hex);
                queue.push(next);
            }
        }
    }

    return undefined;
}

function same<T>(first: T[], second: T[]): boolean
{
    return first.length === second.length && first.every((one, index) => one === second[index]);
}

function isOdd(column: number): boolean
{
    return Math.abs(column % 2) === 1;
}
