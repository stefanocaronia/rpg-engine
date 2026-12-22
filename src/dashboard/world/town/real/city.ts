// A real city on the map (CIT-12): its streets, squares, water, parks and railways as OpenStreetMap gave them, drawn where an invented town has its blocks (CIT-8),
// at the level its zoom asks for (D-619, D-622). Made ready once for each version of them: its lines in paths of a square of the map for each kind, in km,
// so that near only the squares in sight are drawn; its areas one path a kind; each named way's pieces joined into runs, so that its name is written once.
// Pure, so the tests read it.
import type { MapPoint, RealStreets } from "../../../data.ts";
import { type Box, visiblePart } from "../../map/screen.ts";
import { blocksFrom } from "../blocks.ts";

/** A real city made ready to draw. */
export interface RealCity
{
    town: string;
    credit: string;
    /** The open lines of each kind, a path for each square of the map they start in, in km, north up: the page turns them onto the screen with a transform. */
    lines: Map<string, RealPiece[]>;
    /** The water's shores as the engine works them out, with no side on a tile's cut or the extract's edge, a path for each square of the map, in km. */
    shores: RealPiece[];
    /** The areas of each kind, the water, the parks and the squares, one path a kind: the pieces their tiles cut them in fill as one, with no edge on the cuts, and a hole stays a hole. */
    areas: Map<string, string>;
    /** The named ways and waters, the most important first, each with its pieces joined where they meet. */
    names: RealName[];
}

/** Lines as one path, in km, with the square they start in and the box they take. */
export interface RealPiece
{
    square: string;
    box: KmBox;
    d: string;
}

/** A box of the map, in km. */
export interface KmBox
{
    left: number;
    right: number;
    low: number;
    high: number;
}

/** A name of a real city: its kind, the most important of its pieces', and its runs in km, each with its box. */
export interface RealName
{
    name: string;
    kind: string;
    runs: { points: MapPoint[]; box: KmBox; }[];
    length: number;
}

/** A name placed on the screen: its run, left to right, as long as the name and a little more. */
export interface PlacedName
{
    name: string;
    kind: string;
    run: MapPoint[];
}

// The kinds of a real city's lines, as the engine names them (CIT-4, CIT-10): ways, the most important first, then the water's and the railways.
const wayKinds = ["avenue", "street", "alley", "stairs"];
const waterKinds = ["river", "canal"];
const shoreKind = "shore";
// From how near, in pixels a km, the alleys and the stairs show: nearer than the streets, as a real city has as many footpaths as streets.
export const alleysFrom = 320;
// The size of a street's name, in pixels, as the CSS writes it; how much a name's letters take of it across; the room left at its ends.
const nameSizes: Record<string, number> = { avenue: 12, street: 11, alley: 10.5, stairs: 10.5, river: 12, canal: 12 };
const letterShare = 0.56;
const nameRoom = 24;
// How much a name's run may turn, in radians in all, and how big the cells of the grid the names keep apart in are, in pixels.
const mostTurn = 0.7;
const gridCell = 40;
// The side of the squares a city's lines are drawn by, in km: near, those out of sight are not drawn.
const squareKm = 0.5;

/** A real city's streets made ready to draw. */
export function realCity(streets: RealStreets): RealCity
{
    const squares = new Map<string, Map<string, { box: KmBox; paths: string[]; }>>();
    const areas = new Map<string, string[]>();
    const named = new Map<string, { name: string; kinds: Set<string>; pieces: MapPoint[][]; }>();

    for (const line of streets.lines) {
        if (line.closed) {
            const paths = areas.get(line.kind) ?? [];
            paths.push(pathInKm(turnedAs(line.points, line.hole === true), true));
            areas.set(line.kind, paths);
        } else {
            const byKind = squares.get(line.kind) ?? new Map<string, { box: KmBox; paths: string[]; }>();
            const square = `${Math.floor(line.points[0].x / squareKm)} ${Math.floor(line.points[0].y / squareKm)}`;
            const piece = byKind.get(square) ?? { box: boxOf(line.points), paths: [] };
            piece.box = joinedBox(piece.box, boxOf(line.points));
            piece.paths.push(pathInKm(line.points, false));
            byKind.set(square, piece);
            squares.set(line.kind, byKind);
        }

        const key = line.name?.trim().toLocaleLowerCase();

        if (!line.closed && line.name !== undefined && key !== undefined && key !== "" && [...wayKinds, ...waterKinds].includes(line.kind)) {
            const one = named.get(key) ?? { name: line.name.trim(), kinds: new Set<string>(), pieces: [] };
            one.kinds.add(line.kind);
            one.pieces.push(line.points);
            named.set(key, one);
        }
    }

    const names = [...named.values()].map(({ name, kinds, pieces }) => {
        const runs = joinPieces(pieces);
        return {
            name,
            kind: [...wayKinds, ...waterKinds].find((kind) => kinds.has(kind)) ?? "street",
            runs: runs.map((points) => ({ points, box: boxOf(points) })),
            length: runs.reduce((sum, run) => sum + lengthOf(run), 0),
        };
    }).sort((first, second) => nameRank(first.kind) - nameRank(second.kind) || second.length - first.length);
    const lines = new Map([...squares].map(([kind, byKind]) => [kind, [...byKind].map(([square, { box, paths }]) => ({ square, box, d: paths.join("") }))]));
    // The shores apart from the lines: no way, name or key entry is made of them.
    const shores = lines.get(shoreKind) ?? [];
    lines.delete(shoreKind);
    return { town: streets.town, credit: streets.credit, lines, shores, areas: new Map([...areas].map(([kind, paths]) => [kind, paths.join("")])), names };
}

/** The paths of a kind's lines in a box of the map: near, only those in sight. */
export function piecesIn(city: RealCity, kind: string, box: KmBox): RealPiece[]
{
    return (city.lines.get(kind) ?? []).filter((piece) => meets(piece.box, box));
}

/** The paths of a real city's shores in a box of the map: near, only those in sight. */
export function shoresIn(city: RealCity, box: KmBox): RealPiece[]
{
    return city.shores.filter((piece) => meets(piece.box, box));
}

/** Whether a kind of a real city's lines shows at a zoom: water, parks, railways and avenues as soon as the city opens; the streets with the blocks; nearer, the alleys and stairs. */
export function realShown(kind: string, s: number): boolean
{
    if (kind === "street") {
        return s >= blocksFrom;
    }

    return kind === "alley" || kind === "stairs" ? s >= alleysFrom : true;
}

/** The kinds of ways in the order their lines are drawn: the smallest under, so that where a lane meets an avenue the avenue's paving goes over. */
export function realWayOrder(): string[]
{
    return [...wayKinds].reverse();
}

/** Whether a kind is one of the water's lines, drawn under every way. */
export function isWaterKind(kind: string): boolean
{
    return waterKinds.includes(kind);
}

/**
 * The names that fit on the screen, the most important first: each once, on the longest part of its runs in sight, where the run is long enough and turns
 * little, keeping off the boxes `taken` and the names placed before; none for a kind not drawn at this zoom, nor for a name the page writes already.
 */
export function placeRealNames(
    city: RealCity,
    s: number,
    screen: (points: MapPoint[]) => MapPoint[],
    size: { width: number; height: number; },
    taken: Box[],
    skip: Set<string>,
    sight: KmBox,
): PlacedName[]
{
    const grid = new BoxGrid(taken);
    const placed: PlacedName[] = [];

    for (const one of city.names) {
        if (!realShown(one.kind, s) || skip.has(one.name.toLocaleLowerCase()) || one.length * s < minimumRun(one)) {
            continue;
        }

        const seen = one.runs.filter((run) => meets(run.box, sight)).map((run) => visiblePart(screen(run.points), size.width, size.height)).filter((run) => run.length >= 2)
            .sort((first, second) => lengthOf(second) - lengthOf(first))[0];

        if (seen === undefined || lengthOf(seen) < minimumRun(one)) {
            continue;
        }

        const fontSize = nameSizes[one.kind] ?? 11;
        const run = windowOf(seen, minimumRun(one), (window) => turnOf(window) <= mostTurn && grid.free(boxesAlong(window, fontSize)));

        if (run !== undefined) {
            grid.add(boxesAlong(run, fontSize));
            placed.push({ name: one.name, kind: one.kind, run: run[0].x <= (run.at(-1)?.x ?? 0) ? run : [...run].reverse() });
        }
    }

    return placed;
}

/** A line as an SVG path in km, closed for an area. */
function pathInKm(points: MapPoint[], closed: boolean): string
{
    return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x} ${point.y}`).join("") + (closed ? "Z" : "");
}

/**
 * An area's ring turned so that the areas fill as one with the rule of non-zero: every ring one way, a hole, as an island in a lake, the other, whatever
 * way its data has it. Two areas that overlap still fill their overlap.
 */
function turnedAs(ring: MapPoint[], hole: boolean): MapPoint[]
{
    const signed = ring.reduce((sum, point, index) => {
        const next = ring[(index + 1) % ring.length];
        return sum + point.x * next.y - next.x * point.y;
    }, 0);
    return (signed < 0) === hole ? ring : [...ring].reverse();
}

/** Pieces of a way joined where an end of one is an end of another, as OpenStreetMap cuts a street at its crossings and the tiles cut it at their edges. */
export function joinPieces(pieces: MapPoint[][]): MapPoint[][]
{
    const left = pieces.filter((piece) => piece.length >= 2).map((piece) => [...piece]);
    const runs: MapPoint[][] = [];
    const same = (one: MapPoint | undefined, other: MapPoint | undefined): boolean => one !== undefined && other !== undefined && Math.abs(one.x - other.x) < 1e-6 && Math.abs(one.y - other.y) < 1e-6;

    while (left.length > 0) {
        let run = left.shift() as MapPoint[];
        let grown = true;

        while (grown) {
            grown = false;

            for (const [index, piece] of left.entries()) {
                const joined = same(run.at(-1), piece[0])
                    ? [...run, ...piece.slice(1)]
                    : same(run.at(-1), piece.at(-1))
                    ? [...run, ...[...piece].reverse().slice(1)]
                    : same(run[0], piece.at(-1))
                    ? [...piece, ...run.slice(1)]
                    : same(run[0], piece[0])
                    ? [...[...piece].reverse(), ...run.slice(1)]
                    : undefined;

                if (joined !== undefined) {
                    run = joined;
                    left.splice(index, 1);
                    grown = true;
                    break;
                }
            }
        }

        runs.push(run);
    }

    return runs;
}

function nameRank(kind: string): number
{
    const rank = [...wayKinds.slice(0, 2), ...waterKinds, ...wayKinds.slice(2)].indexOf(kind);
    return rank < 0 ? 99 : rank;
}

/** How long a run must be on the screen, in pixels, to hold a name. */
function minimumRun(one: { name: string; kind: string; }): number
{
    return one.name.length * (nameSizes[one.kind] ?? 11) * letterShare + nameRoom;
}

/** The part of a run as long as `length`, centred at the first of a few points along it that `fits`, from its middle out; none where none does. */
function windowOf(run: MapPoint[], length: number, fits: (window: MapPoint[]) => boolean): MapPoint[] | undefined
{
    const whole = lengthOf(run);

    for (const share of [0.5, 0.35, 0.65, 0.2, 0.8]) {
        const middle = whole * share;

        if (middle - length / 2 < 0 || middle + length / 2 > whole) {
            continue;
        }

        const window = cutRun(run, middle - length / 2, middle + length / 2);

        if (fits(window)) {
            return window;
        }
    }

    return undefined;
}

/** The part of a run between two distances along it. */
function cutRun(run: MapPoint[], from: number, to: number): MapPoint[]
{
    const cut: MapPoint[] = [];
    let walked = 0;

    for (let index = 1; index < run.length; index++) {
        const [one, other] = [run[index - 1], run[index]];
        const step = Math.hypot(other.x - one.x, other.y - one.y);
        const at = (distance: number): MapPoint => ({ x: one.x + (other.x - one.x) * (distance - walked) / (step || 1), y: one.y + (other.y - one.y) * (distance - walked) / (step || 1) });

        if (cut.length === 0 && walked + step >= from) {
            cut.push(at(from));
        }

        if (cut.length > 0 && walked + step >= to) {
            cut.push(at(to));
            return cut;
        }

        if (cut.length > 0) {
            cut.push(other);
        }

        walked += step;
    }

    return cut;
}

/** How much a run turns, in radians in all. */
function turnOf(run: MapPoint[]): number
{
    let turn = 0;

    for (let index = 2; index < run.length; index++) {
        const first = Math.atan2(run[index - 1].y - run[index - 2].y, run[index - 1].x - run[index - 2].x);
        const second = Math.atan2(run[index].y - run[index - 1].y, run[index].x - run[index - 1].x);
        turn += Math.abs(Math.atan2(Math.sin(second - first), Math.cos(second - first)));
    }

    return turn;
}

/** The squares a name takes along its run, one every half of its size. */
export function boxesAlong(run: MapPoint[], size: number): Box[]
{
    const boxes: Box[] = [];
    const whole = lengthOf(run);

    for (let distance = 0; distance <= whole; distance += size / 2) {
        const [point] = cutRun(run, distance, Math.min(whole, distance + 0.001));

        if (point !== undefined) {
            boxes.push({ x: point.x - size * 0.6, y: point.y - size * 0.6, width: size * 1.2, height: size * 1.2 });
        }
    }

    return boxes;
}

/** The box of the map a view shows, in km, and a margin around it in pixels. */
export function sightOf(view: { x: number; y: number; s: number; }, size: { width: number; height: number; }, margin = 40): KmBox
{
    const [across, up] = [(size.width / 2 + margin) / view.s, (size.height / 2 + margin) / view.s];
    return { left: view.x - across, right: view.x + across, low: view.y - up, high: view.y + up };
}

function boxOf(points: MapPoint[]): KmBox
{
    let [left, right, low, high] = [Infinity, -Infinity, Infinity, -Infinity];

    for (const point of points) {
        [left, right, low, high] = [Math.min(left, point.x), Math.max(right, point.x), Math.min(low, point.y), Math.max(high, point.y)];
    }

    return { left, right, low, high };
}

function joinedBox(one: KmBox, other: KmBox): KmBox
{
    return { left: Math.min(one.left, other.left), right: Math.max(one.right, other.right), low: Math.min(one.low, other.low), high: Math.max(one.high, other.high) };
}

function meets(one: KmBox, other: KmBox): boolean
{
    return one.left <= other.right && other.left <= one.right && one.low <= other.high && other.low <= one.high;
}

function lengthOf(points: MapPoint[]): number
{
    return points.reduce((sum, point, index) => (index === 0 ? 0 : sum + Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y)), 0);
}

/** Boxes on the screen in square cells, so that a name looks only at those near it, however many there are. */
class BoxGrid
{
    private readonly cells = new Map<string, Box[]>();

    constructor(boxes: Box[])
    {
        this.add(boxes);
    }

    add(boxes: Box[]): void
    {
        for (const box of boxes) {
            for (const key of this.keysOf(box)) {
                const cell = this.cells.get(key) ?? [];
                cell.push(box);
                this.cells.set(key, cell);
            }
        }
    }

    free(boxes: Box[]): boolean
    {
        return boxes.every((box) => this.keysOf(box).every((key) => !(this.cells.get(key) ?? []).some((other) => overlap(box, other))));
    }

    private keysOf(box: Box): string[]
    {
        const keys: string[] = [];

        for (let column = Math.floor(box.x / gridCell); column <= Math.floor((box.x + box.width) / gridCell); column++) {
            for (let row = Math.floor(box.y / gridCell); row <= Math.floor((box.y + box.height) / gridCell); row++) {
                keys.push(`${column} ${row}`);
            }
        }

        return keys;
    }
}

function overlap(one: Box, other: Box): boolean
{
    return one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height;
}
