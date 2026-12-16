// A town's blocks (CIT-8): drawing, never data. Fixed cells of 80 m aligned to the map's origin, each split by its own seed, so that the same coordinates give
// the same blocks at every drawing; cut where a way the character knows passes, so that a new way changes only the blocks near it; only around what the
// character knows. The cells made are kept, so that moving the map does not make them again.
import type { MapPoint } from "../../data.ts";
import { seeded } from "../map/courses.ts";
import { type Area } from "../map/layout.ts";
import { area, centroid, circle, clip, clipTo, type Corner, distance, inset, inside, overlaps, type Polygon, toSegment } from "./polygons.ts";

/** How a town is drawn at a zoom (D-619, D-622): the quarters as a scheme far, nearer its blocks. */
export type TownLevel = "scheme" | "blocks";

/** What a town's drawing knows: the town, its quarters the character knows with their tiles, the places and the ways it knows in it, the water. */
export interface TownScene
{
    town: Area;
    quarters: Area[];
    places: (MapPoint & { kind?: string; })[];
    ways: { kind: string; course: MapPoint[]; }[];
    waters: Area[];
}

/** A block: its outline in km, the look of its fabric and its own seed. */
export interface Block
{
    polygon: MapPoint[];
    fabric: string;
    seed: string;
}

// From how near, in pixels a km, the blocks show.
export const blocksFrom = 90;
// The side of a cell of blocks, in km; how far knowledge lights the fabric around a place and along a way.
export const cellKm = 0.08;
export const placeReach = 0.09;
export const wayReach = 0.07;
// How wide each kind of way is, in km, as the engine's water (map/placing.ts) and the page's streets; a pavement each side.
export const wayWidths: Record<string, number> = { avenue: 0.022, street: 0.012, alley: 0.006, stairs: 0.007, canal: 0.014, river: 0.03, road: 0.01, path: 0.004 };
const pavement = 0.002;
// A town's streets far, as lines by their kind: their weight on the screen, not their width in metres; near, at least this wide in pixels.
export const streetWeights: Record<string, number> = { avenue: 3.4, street: 2.2, alley: 1.3, stairs: 4 };
export const streetLeast: Record<string, number> = { avenue: 5, street: 3.6, alley: 2.4, stairs: 3 };
// How wide an alley of the texture is drawn at most, in pixels: near, the blocks' gaps stay hairlines, so that only the ways read as streets.
const alleyPixels = 2.6;
// Where the blocks begin to thin toward the town's edge, as a share of its radius, and how many are left at the edge: a town fades, it has no wall.
const thinFrom = 0.8;
const thinTo = 0.15;
// How lanes, joins and splits go in each fabric (CIT-1); another is drawn neutral.
export const fabrics = ["dense", "sparse", "market", "docks", "industrial", "park", "ruins", "slum"];
const lanes: Record<string, number> = { dense: 0.0024, slum: 0.0014, sparse: 0.004, market: 0.004, docks: 0.005, industrial: 0.005, park: 0.002, ruins: 0.003, neutral: 0.003 };
const joins: Record<string, number> = { dense: 0.4, slum: 0.55, ruins: 0.3, sparse: 0.05, market: 0.1, docks: 0.2, industrial: 0.25, park: 0.6, neutral: 0.2 };
const warp = 0.012;
// The cells already made, by cell, zoom and all that lies near them; emptied when it grows past a big city's.
const madeCells = new Map<string, Block[]>();
const mostCells = 40_000;

/** The drawing's level at a zoom. */
export function townLevel(s: number): TownLevel
{
    return s < blocksFrom ? "scheme" : "blocks";
}

/** The look of a fabric: its own when the page draws it, neutral for another (CIT-1). */
export function fabricLook(fabric: string | undefined): string
{
    return fabric !== undefined && fabrics.includes(fabric) ? fabric : "neutral";
}

/**
 * The blocks in a box of the map, in km, at a zoom: cell by cell inside the town and the box, lit by what the character knows, cut by its ways and kept out of
 * the water and the squares; fewer toward the town's edge. Also how many cells it looked at and how many it had to make anew: a cell made is kept by all that
 * touches it, so that moving the map makes only the cells coming into sight, and a new way only those it passes near.
 */
export function blocksOf(scene: TownScene, box: { left: number; right: number; low: number; high: number; }, s: number): { blocks: Block[]; cells: number; made: number; }
{
    const { town } = scene;
    const cap = alleyPixels / s;
    const index = nearIndex(scene);
    const sceneKey = hashOf(`${town.x} ${town.y} ${town.radius} ${town.fabric ?? ""} ${cap.toPrecision(6)} ${scene.quarters.map(quarterKey).join(" ")}`);
    const blocks: Block[] = [];
    let [cells, made] = [0, 0];
    const [left, right] = [Math.max(box.left, town.x - town.radius), Math.min(box.right, town.x + town.radius)];
    const [low, high] = [Math.max(box.low, town.y - town.radius), Math.min(box.high, town.y + town.radius)];

    for (let column = Math.floor(left / cellKm) - 1; column <= Math.ceil(right / cellKm); column++) {
        for (let row = Math.floor(low / cellKm) - 1; row <= Math.ceil(high / cellKm); row++) {
            const middle = { x: (column + 0.5) * cellKm, y: (row + 0.5) * cellKm };
            const near = index.get(`${column} ${row}`);

            if (near === undefined || distance(middle, town) > town.radius + cellKm || !lit(near, middle, cellKm)) {
                continue;
            }

            cells++;
            near.key ??= hashOf(near.keys.sort().join(" "));
            const key = `${column} ${row} ${sceneKey} ${near.key}`;
            let kept = madeCells.get(key);

            if (kept === undefined) {
                made++;
                kept = cellBlocks(scene, near, column, row, cap);

                if (madeCells.size >= mostCells) {
                    madeCells.clear();
                }

                madeCells.set(key, kept);
            }

            blocks.push(...kept);
        }
    }

    return { blocks, cells, made };
}

/** What lies near a cell, within a cell of its reach: the places and the stretches of ways that light it, the corridors, the squares and the water. */
interface Near
{
    places: MapPoint[];
    lights: { from: MapPoint; to: MapPoint; half: number; }[];
    corridors: Corridor[];
    squares: MapPoint[];
    waters: Area[];
    keys: string[];
    key?: string;
}

/** Each cell with what lies near it: built once a drawing, so that a cell looks only at its neighbours. */
function nearIndex(scene: TownScene): Map<string, Near>
{
    const index = new Map<string, Near>();

    const stamp = (points: MapPoint[], reach: number, key: string, add: (near: Near) => void): void => {
        const xs = points.map((point) => point.x);
        const ys = points.map((point) => point.y);

        for (let column = Math.floor((Math.min(...xs) - reach) / cellKm); column <= Math.floor((Math.max(...xs) + reach) / cellKm); column++) {
            for (let row = Math.floor((Math.min(...ys) - reach) / cellKm); row <= Math.floor((Math.max(...ys) + reach) / cellKm); row++) {
                const cell = `${column} ${row}`;
                const near = index.get(cell) ?? { places: [], lights: [], corridors: [], squares: [], waters: [], keys: [] };
                add(near);
                near.keys.push(key);
                index.set(cell, near);
            }
        }
    };

    const at = (point: MapPoint): string => `${point.x.toFixed(5)},${point.y.toFixed(5)}`;

    for (const place of scene.places) {
        const square = place.kind === "square";
        stamp([place], placeReach + cellKm, `p${square ? "s" : ""} ${at(place)}`, (near) => {
            near.places.push(place);

            if (square) {
                near.squares.push(place);
            }
        });
    }

    for (const way of scene.ways) {
        const half = (wayWidths[way.kind] ?? 0.01) / 2 + wayReach;

        for (const [step, to] of way.course.slice(1).entries()) {
            const from = way.course[step];
            stamp([from, to], half + cellKm, `l ${at(from)} ${at(to)} ${half}`, (near) => near.lights.push({ from, to, half }));
        }
    }

    for (const corridor of corridorsOf(scene)) {
        stamp([corridor.from, corridor.to], corridor.half + cellKm, `c ${corridor.key}`, (near) => near.corridors.push(corridor));
    }

    for (const water of scene.waters) {
        stamp([{ x: water.x - water.radius, y: water.y - water.radius }, { x: water.x + water.radius, y: water.y + water.radius }], cellKm, `w ${at(water)} ${water.radius}`, (near) => near.waters.push(water));
    }

    return index;
}

/** A cell's blocks: its pieces cut by the corridors near it, clipped to the town's edge, their alleys drawn in, those in the open or unlit left out. */
function cellBlocks(scene: TownScene, near: Near, column: number, row: number, cap: number): Block[]
{
    const { town } = scene;
    const middle = { x: (column + 0.5) * cellKm, y: (row + 0.5) * cellKm };
    const corridors = near.corridors.filter((corridor) => toSegment(middle, corridor.from, corridor.to) <= corridor.half + cellKm);
    const pieces = corridors.reduce((all, corridor) => all.flatMap((piece) => cutBy(piece, corridor)), cellPieces(column, row, fabricAt(scene, middle)));
    const edge = distance(middle, town) > town.radius - cellKm * 2 ? circle(town, town.radius, 160) : undefined;
    const blocks: Block[] = [];

    for (const [index, whole] of pieces.entries()) {
        const seed = `${column} ${row} ${index}`;
        const polygon = inset(edge !== undefined && distance(centroid(whole), town) > town.radius - cellKm ? clipTo(whole, edge, 0.004) : whole, cap);

        if (polygon.length === 0) {
            continue;
        }

        const point = centroid(polygon);
        const open = near.corridors.some((corridor) => toSegment(point, corridor.from, corridor.to) < corridor.half)
            || near.squares.some((square) => distance(square, point) < 0.03)
            || near.waters.some((water) => distance(point, water) < water.radius);

        if (!open && lit(near, point, 0) && keptAtEdge(seed, distance(point, town) / town.radius)) {
            blocks.push({ polygon, fabric: fabricAt(scene, point), seed });
        }
    }

    return blocks;
}

/** The fabric at a point: of the smallest known quarter whose tile holds it, as the ground where two overlap is the smaller's (CIT-8), else of the town. */
function fabricAt(scene: TownScene, point: MapPoint): string
{
    const quarter = scene.quarters.filter((one) => one.cell !== undefined && inside(point, one.cell)).sort((first, second) => first.radius - second.radius)[0];
    return fabricLook(quarter?.fabric ?? scene.town.fabric);
}

/** Whether the character's knowledge lights a point: near a place it knows in the town, or along a way it knows. */
function lit(near: Near, point: MapPoint, slack: number): boolean
{
    return near.places.some((place) => distance(place, point) < placeReach + slack) || near.lights.some((light) => toSegment(point, light.from, light.to) < light.half + slack);
}

function quarterKey(quarter: Area): string
{
    return `${quarter.name} ${quarter.fabric ?? ""} ${(quarter.cell ?? []).map((point) => `${point.x.toFixed(4)},${point.y.toFixed(4)}`).join(";")}`;
}

/** A short fingerprint of a long key, FNV-1a. */
function hashOf(text: string): string
{
    let hash = 0x811c9dc5;

    for (let index = 0; index < text.length; index++) {
        hash = Math.imul(hash ^ text.charCodeAt(index), 0x01000193);
    }

    return (hash >>> 0).toString(36) + text.length.toString(36);
}

/** Whether a block at this share of the town's radius from its centre stays: all of them inside, fewer toward the edge, the same ones at every drawing. */
function keptAtEdge(seed: string, share: number): boolean
{
    if (share <= thinFrom) {
        return true;
    }

    const left = Math.max(thinTo, 1 - (share - thinFrom) / (1 - thinFrom) * (1 - thinTo));
    return seeded(`edge ${seed}`)() < left;
}

interface Corridor
{
    from: MapPoint;
    to: MapPoint;
    half: number;
    tag: number;
    key: string;
}

/** The strips the blocks leave free: each stretch of a way the character knows, its width and a pavement each side. */
function corridorsOf(scene: TownScene): Corridor[]
{
    return scene.ways.flatMap((way) => {
        const water = way.kind === "river" || way.kind === "canal";
        const tag = water ? 0.004 : pavement;
        const half = (wayWidths[way.kind] ?? 0.01) / 2 + tag;
        return way.course.slice(1).map((to, index) => {
            const from = way.course[index];
            return { from, to, half, tag, key: `${from.x.toFixed(5)},${from.y.toFixed(5)},${to.x.toFixed(5)},${to.y.toFixed(5)},${half}` };
        });
    }).filter((corridor) => distance(corridor.from, corridor.to) > 1e-6);
}

/** A corner of the lattice, moved a little by its own seed: the four cells around it share it, so that the blocks meet. */
function latticeCorner(column: number, row: number): Corner
{
    const random = seeded(`corner ${column} ${row}`);
    return { x: column * cellKm + (random() - 0.5) * 2 * warp, y: row * cellKm + (random() - 0.5) * 2 * warp };
}

/** The lane along an edge of the lattice: none where two blocks join, else about the fabric's. */
function laneOf(key: string, fabric: string): number
{
    const random = seeded(`edge ${key}`);
    return random() < (joins[fabric] ?? 0.2) ? 0 : (lanes[fabric] ?? 0.003) * (0.6 + random() * 0.8);
}

/** A cell before any way cuts it: its quad, split by inner lanes as its fabric wants. */
function cellPieces(column: number, row: number, fabric: string): Polygon[]
{
    const [a, b, c, d] = [latticeCorner(column, row), latticeCorner(column + 1, row), latticeCorner(column + 1, row + 1), latticeCorner(column, row + 1)];
    a.e = laneOf(`h ${column} ${row}`, fabric);
    b.e = laneOf(`v ${column + 1} ${row}`, fabric);
    c.e = laneOf(`h ${column} ${row + 1}`, fabric);
    d.e = laneOf(`v ${column} ${row}`, fabric);
    const random = seeded(`cell ${column} ${row}`);
    const splits = ({ dense: random() < 0.35 ? 1 : 2, slum: 2, ruins: 1, docks: 1, sparse: random() < 0.5 ? 0 : 1, market: 0, industrial: random() < 0.5 ? 0 : 1, park: 0 } as Record<string, number>)[fabric] ?? 1;
    let pieces: Polygon[] = [[a, b, c, d]];

    for (let split = 0; split < splits && pieces.length > 0; split++) {
        // The largest piece, across its longer side.
        pieces.sort((one, other) => area(other) - area(one));
        const piece = pieces.shift() as Polygon;
        const across = Math.max(...piece.map((p) => p.x)) - Math.min(...piece.map((p) => p.x));
        const up = Math.max(...piece.map((p) => p.y)) - Math.min(...piece.map((p) => p.y));
        const middle = centroid(piece);
        const n = across > up ? { x: 1, y: (random() - 0.5) * 0.4 } : { x: (random() - 0.5) * 0.4, y: 1 };
        const cut = n.x * middle.x + n.y * middle.y + (random() - 0.5) * 0.3 * Math.max(across, up);
        const tag = (lanes[fabric] ?? 0.003) * (0.7 + random() * 0.5);
        pieces = [...pieces, clip(piece, n, cut, tag), clip(piece, { x: -n.x, y: -n.y }, -cut, tag)].filter((one) => one.length > 0);
    }

    return pieces;
}

/** A piece cut by a corridor: what lies beyond its ends and on its two sides, the corridor left out. */
function cutBy(piece: Polygon, { from, to, half, tag }: Corridor): Polygon[]
{
    const length = distance(from, to);
    const u = { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
    const n = { x: -u.y, y: u.x };
    const aside = (end: MapPoint, side: number): MapPoint => ({ x: end.x + n.x * half * side, y: end.y + n.y * half * side });
    const band = [aside(from, -1), aside(to, -1), aside(to, 1), aside(from, 1)];

    if (!overlaps(piece, band)) {
        return [piece];
    }

    const t0 = u.x * from.x + u.y * from.y;
    const s0 = n.x * from.x + n.y * from.y;
    const before = clip(piece, u, t0, -1);
    const after = clip(piece, { x: -u.x, y: -u.y }, -(t0 + length), -1);
    const middle = clip(clip(piece, { x: -u.x, y: -u.y }, -t0, -1), u, t0 + length, -1);
    const right = clip(middle, n, s0 - half, tag);
    const left = clip(middle, { x: -n.x, y: -n.y }, -(s0 + half), tag);
    return [before, after, right, left].filter((one) => one.length >= 3 && Math.abs(area(one)) > 1e-6);
}
