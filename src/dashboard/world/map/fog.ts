// What the fog lifts and the hexes drawn: around the places, over the regions, along the ways and the trail; the hexes of the drawing, which grow as the
// map goes farther, the regions' edges and the marks of their biomes. Hexes are only the drawing, never a measure.
import type { MapPoint, WorldMap } from "../../data.ts";
import { seeded, type WayShape } from "./courses.ts";
import { geographyOf, hexCentre, hexCorners, hexKey, hexKm, hexOfPoint, ownCircle, type Region } from "./geography.ts";
import type { Area, MapLayout } from "./layout.ts";
import type { MapView } from "./view.ts";

/** What the fog lifts, in km: around each place, over each region, along the known roads and the trail; the 6 km hexes of painted regions, by key. */
export interface Lifted
{
    circles: { x: number; y: number; r: number; }[];
    lines: MapPoint[][];
    hexes?: Map<string, MapPoint>;
}

/** A hex of the drawing: its centre in km, whether something known is near, the smallest region over it and its biome, and its tone, from 0 to 1. */
export interface Hex
{
    x: number;
    y: number;
    lit: boolean;
    region?: string;
    biome?: string;
    tone: number;
}

// How many marks a hex of each biome holds, and where, as shares of its radius from its centre.
const markCounts: Record<string, number> = { forest: 3, moor: 3, swamp: 2, hills: 2, mountains: 2, plains: 2, desert: 2, snow: 2, water: 2 };

const markPattern: [number, number][] = [[-0.36, -0.18], [0.34, -0.12], [0.0, 0.36]];

// How near a place, in km, the fog lifts around it, and along a road or the trail.
export const placeReach = 5;

const lineReach = 3.4;

// How near what the character knows a painted region's hexes are lit, in km: three hexes, as far as one sees across a sea or a plain.
const paintedReach = 18;

// The narrowest a hex is drawn, in pixels: past it, the hexes double.
const narrowestHex = 20;

/** What the fog lifts: around the places and over the regions, along the ways as drawn and their beginnings toward the unknown, and along the trail. */
export function liftedOf(map: WorldMap, layout: MapLayout, ways: WayShape[], trails: MapPoint[][]): Lifted
{
    const beginnings = map.roads.flatMap((road) => [
        ...(road.before === undefined || road.points[0] === undefined ? [] : [[road.points[0], road.before]]),
        ...(road.after === undefined || road.points.at(-1) === undefined ? [] : [[road.points.at(-1) as MapPoint, road.after]]),
    ]);
    const lifted: Lifted = {
        circles: [...layout.spots.map((spot) => ({ x: spot.x, y: spot.y, r: placeReach })), ...layout.regions.flatMap((region) => ownCircle(region) ?? []).map((circle) => ({ x: circle.x, y: circle.y, r: circle.radius }))],
        lines: [...ways.map((way) => way.course), ...beginnings, ...trails].filter((line) => line.length > 0),
    };
    // A region painted is lit near what the character knows, a place, a way or the trail; never whole, as a sea would light its far coasts. One known only
    // by its name, far from all that, is lit at its middle, where its name goes.
    const grid = segmentGrid(lifted);
    const hexes = new Map(layout.regions.flatMap((region) => {
        const centres = (region.painted?.hexes ?? []).map((hex) => [hexKey(hex.column, hex.row), hexCentre(hex.column, hex.row, hexKm)] as const);
        const seen = centres.filter(([, centre]) => layout.spots.some((spot) => Math.hypot(spot.x - centre.x, spot.y - centre.y) <= paintedReach) || nearSegment(grid, centre, paintedReach));
        const middle = hexOfPoint(region, hexKm);
        return seen.length > 0 || region.painted === undefined ? seen : [[hexKey(middle.column, middle.row), hexCentre(middle.column, middle.row, hexKm)] as const];
    }));
    return hexes.size === 0 ? lifted : { ...lifted, hexes };
}

/**
 * Where the map brings a region chosen: its own point; for one it paints (D-637), the hex of it the character sees nearest the middle of those it sees, never
 * its shore by a town.
 */
export function paintedFocus(region: Region, lifted: Lifted): MapPoint
{
    const seen = (region.painted?.hexes ?? []).flatMap((hex) => lifted.hexes?.get(hexKey(hex.column, hex.row)) ?? []);

    if (seen.length === 0) {
        return region;
    }

    const middle = { x: seen.reduce((sum, point) => sum + point.x, 0) / seen.length, y: seen.reduce((sum, point) => sum + point.y, 0) / seen.length };
    return seen.reduce((best, point) => (Math.hypot(point.x - middle.x, point.y - middle.y) < Math.hypot(best.x - middle.x, best.y - middle.y) ? point : best));
}

/** How wide a hex is drawn, in km: 6, or twice as much as often as it takes to stay wider than narrowestHex pixels. */
export function hexAcross(s: number): number
{
    let across = hexKm;

    while (across * s < narrowestHex) {
        across *= 2;
    }

    return across;
}

/**
 * The hexes on the screen, flat on top: lit when something known is near their centre, or a painted hex lit is in them; coloured by the region the
 * geography gives them (D-637), the hex of a town never water. A place lights the hex it stands in at least, however wide the hexes are.
 */
export function hexesOf(view: MapView, width: number, height: number, lifted: Lifted, regions: Region[], towns: Area[] = []): { across: number; hexes: Hex[]; }
{
    const across = hexAcross(view.s);
    const radius = across / Math.sqrt(3);
    const [halfWidth, halfHeight] = [width / 2 / view.s, height / 2 / view.s];
    const [firstColumn, lastColumn] = [Math.floor((view.x - halfWidth) / (radius * 1.5)) - 1, Math.ceil((view.x + halfWidth) / (radius * 1.5)) + 1];
    const [firstRow, lastRow] = [Math.floor((view.y - halfHeight) / across) - 1, Math.ceil((view.y + halfHeight) / across) + 1];
    const geography = geographyOf(regions, towns);
    const paintedLit = litOn(lifted, across);
    const hexes: Hex[] = [];

    for (let column = firstColumn; column <= lastColumn; column++) {
        for (let row = firstRow; row <= lastRow; row++) {
            const centre = hexCentre(column, row, across);
            const lit = lifted.circles.some((circle) => Math.hypot(centre.x - circle.x, centre.y - circle.y) <= Math.max(circle.r, radius))
                || nearSegment(segmentGrid(lifted), centre, Math.max(lineReach, radius * 0.9)) || paintedLit.has(hexKey(column, row));
            const region = geography.regionAt(column, row, across);
            hexes.push({ ...centre, lit, ...(region === undefined ? {} : { region: region.name }), ...(region?.biome === undefined ? {} : { biome: region.biome }), tone: toneOf(column, row) });
        }
    }

    return { across, hexes };
}

/**
 * The edges between a region's lit hexes and those outside it, by region: the ink line around a region, as a hexcrawl map draws it. An edge at the screen's
 * border, with no hex beyond it, is not drawn, nor one by the water, whose shore is drawn by hand (D-637).
 */
export function regionEdges(hexes: Hex[], across: number): Map<string, [MapPoint, MapPoint][]>
{
    const key = (point: MapPoint): string => `${Math.round(point.x * 10)},${Math.round(point.y * 10)}`;
    const byPlace = new Map(hexes.map((hex) => [key(hex), hex]));
    const edges = new Map<string, [MapPoint, MapPoint][]>();

    for (const hex of hexes) {
        const region = hex.region;

        if (!hex.lit || region === undefined || hex.biome === "water") {
            continue;
        }

        const corners = hexCorners(hex, across);

        for (let side = 0; side < 6; side++) {
            const angle = Math.PI / 6 + Math.PI / 3 * side;
            const neighbour = byPlace.get(key({ x: hex.x + across * Math.cos(angle), y: hex.y + across * Math.sin(angle) }));

            if (neighbour !== undefined && (neighbour.region !== region || !neighbour.lit) && !(neighbour.lit && neighbour.biome === "water")) {
                edges.set(region, [...(edges.get(region) ?? []), [corners[side], corners[(side + 1) % 6]]]);
            }
        }
    }

    return edges;
}

/**
 * Where a region's name may go, as shares of its radius north of its centre, below its middle first, then above, across it: those over its own hexes, not
 * over a region inside it, as a lake; all of them when none is.
 */
export function nameShares(region: Area, hexes: Hex[]): number[]
{
    const shares = [-0.55, 0.55, 0, -0.8, 0.8];
    const own = shares.filter((share) => hexAt(hexes, { x: region.x, y: region.y + region.radius * share })?.region === region.name);
    return own.length > 0 ? own : shares;
}

/** The hex a point stands in, of those given: the one whose centre is nearest; none when there are none. */
export function hexAt(hexes: Hex[], point: MapPoint): Hex | undefined
{
    const distance = (hex: Hex): number => Math.hypot(hex.x - point.x, hex.y - point.y);
    return hexes.reduce<Hex | undefined>((best, hex) => (best === undefined || distance(hex) < distance(best) ? hex : best), undefined);
}

/** Where a hex's marks go, in pixels from its centre, and how large, by its biome: a few, turned by the hex's tone so that no two hexes look alike. */
export function marksOf(hex: Hex, hexPixels: number): { x: number; y: number; scale: number; }[]
{
    const radius = hexPixels / Math.sqrt(3);
    const count = hex.biome === undefined ? 0 : markCounts[hex.biome] ?? 2;
    const size = Math.min(1.6, Math.max(0.75, hexPixels / 56)) * (hex.biome === "mountains" ? 1.35 : 1);
    const turn = hex.tone * Math.PI * 2;
    return markPattern.slice(0, count).map(([x, y], index) => ({
        x: (x * Math.cos(turn) - y * Math.sin(turn)) * radius,
        y: (x * Math.sin(turn) + y * Math.cos(turn)) * radius + 2,
        scale: size * (0.85 + ((hex.tone * 7 + index * 0.37) % 1) * 0.3),
    }));
}

/** A hex's tone, from 0 to 1, by its column and row: the same at every drawing. */
function toneOf(column: number, row: number): number
{
    return seeded(`${column} ${row}`)();
}

/** The hexes of a grid `across` km wide that a painted hex lit stands in, by key. */
function litOn(lifted: Lifted, across: number): Set<string>
{
    const known = paintedLits.get(lifted)?.get(across);

    if (known !== undefined) {
        return known;
    }

    const found = new Set([...(lifted.hexes?.values() ?? [])].map((centre) => hexOfPoint(centre, across)).map((hex) => hexKey(hex.column, hex.row)));
    paintedLits.set(lifted, new Map([...(paintedLits.get(lifted) ?? []), [across, found]]));
    return found;
}

const paintedLits = new WeakMap<Lifted, Map<number, Set<string>>>();

/** How far a point is from a segment, in km. */
// The segments of the known ways in square cells, built once for each lifting: a hex looks only at the cells near it, however many ways the world has.
const segmentCell = 10;

const segmentGrids = new WeakMap<Lifted, Map<string, [MapPoint, MapPoint][]>>();

function segmentGrid(lifted: Lifted): Map<string, [MapPoint, MapPoint][]>
{
    const known = segmentGrids.get(lifted);

    if (known !== undefined) {
        return known;
    }

    const grid = new Map<string, [MapPoint, MapPoint][]>();

    for (const line of lifted.lines) {
        for (let index = 1; index < line.length; index++) {
            const [from, to] = [line[index - 1], line[index]];

            for (let column = Math.floor(Math.min(from.x, to.x) / segmentCell); column <= Math.floor(Math.max(from.x, to.x) / segmentCell); column++) {
                for (let row = Math.floor(Math.min(from.y, to.y) / segmentCell); row <= Math.floor(Math.max(from.y, to.y) / segmentCell); row++) {
                    const key = `${column} ${row}`;
                    const cell = grid.get(key);

                    if (cell === undefined) {
                        grid.set(key, [[from, to]]);
                    } else {
                        cell.push([from, to]);
                    }
                }
            }
        }
    }

    segmentGrids.set(lifted, grid);
    return grid;
}

/** Whether a segment of the grid passes within `reach` of a point: the same answer as looking at every segment. */
function nearSegment(grid: Map<string, [MapPoint, MapPoint][]>, point: MapPoint, reach: number): boolean
{
    const [firstColumn, lastColumn] = [Math.floor((point.x - reach) / segmentCell), Math.floor((point.x + reach) / segmentCell)];
    const [firstRow, lastRow] = [Math.floor((point.y - reach) / segmentCell), Math.floor((point.y + reach) / segmentCell)];

    for (let column = firstColumn; column <= lastColumn; column++) {
        for (let row = firstRow; row <= lastRow; row++) {
            if ((grid.get(`${column} ${row}`) ?? []).some(([from, to]) => toSegment(point, from, to) <= reach)) {
                return true;
            }
        }
    }

    return false;
}

export function toSegment(point: MapPoint, from: MapPoint, to: MapPoint): number
{
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const share = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(point.x - from.x - share * dx, point.y - from.y - share * dy);
}
