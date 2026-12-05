// The way on foot along a real city's ways (CIT-12): a graph of their lines, the points of two lines joined where they meet within a couple of metres, as the
// tiles cut and round them, an end that stops on another line joined to it; the shortest walk between two points by it, each from the nearest point of a way.
import { comparableText } from "../../core/text.ts";
import { directionTo, distanceBetween, type Point } from "../geometry.ts";
import { nearestOnLine } from "../lines.ts";
import { lineGrid } from "./queries.ts";

/** A line a walk may follow: its points in metres, its name when it has one. */
export interface WalkLine
{
    points: Point[];
    name?: string;
}

/** A walk: its length in metres, from the first point to the last, and the stretches of it by way, in order, a stretch without a name having none. */
export interface Walk
{
    metres: number;
    legs: WalkLeg[];
}

/** A stretch of a walk along one way: its name when it has one, its length, and its points in the order walked. */
export interface WalkLeg
{
    name?: string;
    metres: number;
    points: Point[];
}

/** How a walk turns from one stretch into the next (CIT-12): left, right, or straight on within 30 degrees. */
export function turnBetween(before: WalkLeg, after: WalkLeg): "left" | "right" | "straight"
{
    const [from, to] = [headingAt(before.points, "end"), headingAt(after.points, "start")];
    const turn = ((((to - from) % 360) + 540) % 360) - 180;
    return Math.abs(turn) <= straightDegrees ? "straight" : turn > 0 ? "right" : "left";
}

/** Where a stretch heads at its start, as degrees clockwise from north: from its first point to one some metres along it. */
function headingAt(points: Point[], where: "start" | "end"): number
{
    const ordered = where === "start" ? points : [...points].reverse();
    const first = ordered[0];
    let walked = 0;
    let far = ordered[ordered.length - 1];

    for (let index = 1; index < ordered.length; index++) {
        walked += distanceBetween(ordered[index - 1], ordered[index]);

        if (walked >= headingMetres) {
            far = ordered[index];
            break;
        }
    }

    return where === "start" ? directionTo(first, far) : directionTo(far, first);
}

/** The ways of a city as a graph: its points, its stretches between them with their names, and a grid that finds the stretches near a point. */
export interface StreetGraph
{
    points: Point[];
    edges: Edge[];
    /** The edges of each point, by index. */
    around: number[][];
    /** The part of the graph of each point, by index: two points in different parts are joined by no way. */
    parts: Int32Array;
    near: (point: Point, reach: number) => Edge[];
}

/** Where a point enters the graph: the stretch, the point on it, how far from it, and how far along it to each of its ends. */
interface Entry
{
    edge: Edge;
    at: Point;
    off: number;
    toFrom: number;
    toTo: number;
}

/** A stretch between two points of the graph: their indexes, its length, its name. */
interface Edge
{
    from: number;
    to: number;
    metres: number;
    name?: string;
}

// How near two points are to be one, in metres: the tiles cut lines at their edges and round every point to the metre.
const joinMetres = 2;

// How far a point may be from the nearest way for a walk to start or end there, in metres.
export const walkReach = 150;

// The side of a cell of the grid of stretches, in metres.
const gridMetres = 50;

// How much farther than the nearest way another may be for a walk to start or end on it, in metres.
const sideMetres = 5;

// How far along a stretch its heading is judged, in metres, and within how many degrees a turn goes straight on.
const headingMetres = 15;
const straightDegrees = 30;

/** The graph of some lines: their points joined within two metres, and each end of a line that stops on another, within as much, joined to it there. */
export function streetGraph(lines: WalkLine[]): StreetGraph
{
    const points: Point[] = [];
    const cells = new Map<string, number[]>();
    const cellOf = (point: Point): [number, number] => [Math.floor(point.east / joinMetres), Math.floor(point.north / joinMetres)];

    const pointIndex = (point: Point): number => {
        const [column, row] = cellOf(point);

        for (let east = column - 1; east <= column + 1; east++) {
            for (let north = row - 1; north <= row + 1; north++) {
                const found = cells.get(`${east},${north}`)?.find((index) => distanceBetween(points[index], point) <= joinMetres);

                if (found !== undefined) {
                    return found;
                }
            }
        }

        points.push(point);
        cells.set(`${column},${row}`, [...(cells.get(`${column},${row}`) ?? []), points.length - 1]);
        return points.length - 1;
    };

    const edges: Edge[] = [];

    for (const line of lines) {
        const indexes = line.points.map(pointIndex);

        for (let index = 1; index < indexes.length; index++) {
            const [from, to] = [indexes[index - 1], indexes[index]];

            if (from !== to) {
                edges.push({ from, to, metres: distanceBetween(points[from], points[to]), ...(line.name === undefined ? {} : { name: line.name }) });
            }
        }
    }

    const joined = withEndsJoined(points, edges);
    const around = aroundOf(points.length, joined);
    return { points, edges: joined, around, parts: partsOf(points.length, joined, around), near: lineGrid(joined, (edge) => [points[edge.from], points[edge.to]], gridMetres) };
}

/**
 * The shortest walk between two points along the graph, from the nearest point of a way to each, the stretch to it counted; undefined when either is past
 * 150 m from every way, or no way joins them.
 */
export function walkBetween(graph: StreetGraph, from: Point, to: Point): Walk | undefined
{
    const [starts, ends] = [entriesOf(graph, from), entriesOf(graph, to)];
    // The ways that join both, the nearest to them: a square or a station's own paths may stand apart from the streets around.
    const nearest = (entries: Entry[] | undefined): number => entries?.[0]?.off ?? Number.POSITIVE_INFINITY;
    const shared = [...starts.keys()].filter((part) => ends.has(part)).sort((first, second) => {
        const sum = (part: number): number => nearest(starts.get(part)) + nearest(ends.get(part));
        return sum(first) - sum(second) || first - second;
    })[0];
    // Of that part, the ways as near as the nearest, give or take a few metres: of two that meet beside the point, the one that leads there.
    const near = (entries: Entry[] | undefined): Entry[] => (entries ?? []).filter((entry) => entry.off <= nearest(entries) + sideMetres);
    const [starting, ending] = shared === undefined ? [[], []] : [near(starts.get(shared)), near(ends.get(shared))];

    if (starting.length === 0 || ending.length === 0) {
        return undefined;
    }

    const count = graph.points.length;
    const distance = new Float64Array(count).fill(Number.POSITIVE_INFINITY);
    const cameBy = new Int32Array(count).fill(-1);
    const startedBy: (Entry | undefined)[] = [];
    const queue = new PointQueue();

    for (const start of starting) {
        for (const [point, metres] of [[start.edge.from, start.toFrom], [start.edge.to, start.toTo]] as const) {
            if (start.off + metres < distance[point]) {
                distance[point] = start.off + metres;
                startedBy[point] = start;
                queue.push(point, distance[point]);
            }
        }
    }

    const goals = new Map<number, { metres: number; end: Entry; }>();

    for (const end of ending) {
        for (const [point, metres] of [[end.edge.from, end.toFrom + end.off], [end.edge.to, end.toTo + end.off]] as const) {
            if (metres < (goals.get(point)?.metres ?? Number.POSITIVE_INFINITY)) {
                goals.set(point, { metres, end });
            }
        }
    }

    // Two points on one stretch walk along it alone, when that is shortest.
    let best: { metres: number; last: number; start?: Entry; end?: Entry; } = { metres: Number.POSITIVE_INFINITY, last: -1 };

    for (const start of starting) {
        for (const end of ending.filter((one) => one.edge === start.edge)) {
            const metres = start.off + Math.abs(start.toFrom - end.toFrom) + end.off;
            best = metres < best.metres ? { metres, last: -1, start, end } : best;
        }
    }

    for (let next = queue.pop(); next !== undefined; next = queue.pop()) {
        const [point, metres] = next;

        if (metres > distance[point] || metres >= best.metres) {
            continue;
        }

        const goal = goals.get(point);

        if (goal !== undefined && metres + goal.metres < best.metres) {
            best = { metres: metres + goal.metres, last: point, end: goal.end };
        }

        for (const index of graph.around[point]) {
            const edge = graph.edges[index];
            const other = edge.from === point ? edge.to : edge.from;
            const reached = metres + edge.metres;

            if (reached < distance[other]) {
                distance[other] = reached;
                cameBy[other] = index;
                queue.push(other, reached);
            }
        }
    }

    const end = best.end;

    if (end === undefined) {
        return undefined;
    }

    if (best.last === -1) {
        const start = best.start ?? end;
        return { metres: best.metres, legs: merged([{ ...named(start.edge.name), metres: Math.abs(start.toFrom - end.toFrom), points: [start.at, end.at] }]) };
    }

    // The path walked back from its last point; then each edge in the order walked, from the point it is entered by.
    const path: { edge: Edge; from: number; }[] = [];
    let first = best.last;

    while (cameBy[first] !== -1) {
        const edge = graph.edges[cameBy[first]];
        const before = edge.from === first ? edge.to : edge.from;
        path.unshift({ edge, from: before });
        first = before;
    }

    const start = startedBy[first] ?? end;
    const at = (index: number): Point => graph.points[index];
    const legs = [
        { ...named(start.edge.name), metres: first === start.edge.from ? start.toFrom : start.toTo, points: [start.at, at(first)] },
        ...path.map(({ edge, from: entered }) => ({ ...named(edge.name), metres: edge.metres, points: [at(entered), at(entered === edge.from ? edge.to : edge.from)] })),
        { ...named(end.edge.name), metres: best.last === end.edge.from ? end.toFrom : end.toTo, points: [at(best.last), end.at] },
    ];
    return { metres: best.metres, legs: merged(legs) };
}

/** A stretch's points and its length, joined to the stretch after it on the same way. */
export function joinedLegs(legs: WalkLeg[]): WalkLeg[]
{
    return merged(legs);
}

/** Where a point may enter the graph, by the part of it each way belongs to: the stretches within 150 m, the nearest first, how far, how far along to each end. */
function entriesOf(graph: StreetGraph, point: Point): Map<number, Entry[]>
{
    const found = new Map<number, Entry[]>();

    for (const edge of graph.near(point, walkReach)) {
        const on = nearestOnLine(point, [graph.points[edge.from], graph.points[edge.to]]);
        const part = graph.parts[edge.from];

        if (on !== undefined && on.distance <= walkReach) {
            found.set(part, [...(found.get(part) ?? []), { edge, at: on.point, off: on.distance, toFrom: on.along, toTo: edge.metres - on.along }]);
        }
    }

    for (const entries of found.values()) {
        entries.sort((first, second) => first.off - second.off);
    }

    return found;
}

/** The part of the graph each point belongs to, numbered from the first point of each: points joined by ways are in one part. */
function partsOf(count: number, edges: Edge[], around: number[][]): Int32Array
{
    const parts = new Int32Array(count).fill(-1);

    for (let first = 0; first < count; first++) {
        if (parts[first] !== -1) {
            continue;
        }

        const stack = [first];
        parts[first] = first;

        for (let point = stack.pop(); point !== undefined; point = stack.pop()) {
            for (const index of around[point]) {
                const other = edges[index].from === point ? edges[index].to : edges[index].from;

                if (parts[other] === -1) {
                    parts[other] = first;
                    stack.push(other);
                }
            }
        }
    }

    return parts;
}

/** The stretches of a walk, those of one way in a row as one, their points joined, those of no length left out. */
function merged(legs: WalkLeg[]): WalkLeg[]
{
    const kept: WalkLeg[] = [];

    for (const leg of legs.filter((one) => one.metres > 0)) {
        const last = kept[kept.length - 1];

        if (last !== undefined && comparableText(last.name ?? "") === comparableText(leg.name ?? "")) {
            last.metres += leg.metres;
            last.points = [...last.points, ...(distanceBetween(last.points[last.points.length - 1], leg.points[0]) === 0 ? leg.points.slice(1) : leg.points)];
        } else {
            kept.push({ ...leg, points: [...leg.points] });
        }
    }

    return kept;
}

function named(name: string | undefined): { name?: string; }
{
    return name === undefined ? {} : { name };
}

/** Each end of a line that touches no other, joined to the stretch of another line it stops on, within two metres: the stretch cut there. */
function withEndsJoined(points: Point[], edges: Edge[]): Edge[]
{
    const degree = new Int32Array(points.length);

    for (const edge of edges) {
        degree[edge.from]++;
        degree[edge.to]++;
    }

    const near = lineGrid(edges, (edge) => [points[edge.from], points[edge.to]], gridMetres);
    const cuts = new Map<Edge, { along: number; point: number; }[]>();

    for (let point = 0; point < points.length; point++) {
        if (degree[point] !== 1) {
            continue;
        }

        const found = near(points[point], joinMetres).flatMap((edge) => {
            const on = edge.from === point || edge.to === point ? undefined : nearestOnLine(points[point], [points[edge.from], points[edge.to]]);
            return on === undefined || on.distance > joinMetres || on.along <= 0 || on.along >= edge.metres ? [] : [{ edge, along: on.along, distance: on.distance }];
        }).sort((first, second) => first.distance - second.distance)[0];

        if (found !== undefined) {
            cuts.set(found.edge, [...(cuts.get(found.edge) ?? []), { along: found.along, point }]);
        }
    }

    return edges.flatMap((edge) => {
        const along = (cuts.get(edge) ?? []).sort((first, second) => first.along - second.along);
        const chain = [edge.from, ...along.map((cut) => cut.point), edge.to];
        return along.length === 0
            ? [edge]
            : chain.slice(1).map((to, index) => ({ from: chain[index], to, metres: distanceBetween(points[chain[index]], points[to]), ...named(edge.name) }));
    });
}

/** The edges of each point, by index. */
function aroundOf(count: number, edges: Edge[]): number[][]
{
    const around: number[][] = Array.from({ length: count }, () => []);

    for (const [index, edge] of edges.entries()) {
        around[edge.from].push(index);
        around[edge.to].push(index);
    }

    return around;
}

/** The points to visit, the nearest first, and of two as near the lower index: a walk comes out the same each time. */
class PointQueue
{
    private readonly heap: [number, number][] = [];

    push(point: number, metres: number): void
    {
        this.heap.push([point, metres]);
        let index = this.heap.length - 1;

        while (index > 0) {
            const parent = (index - 1) >> 1;

            if (!this.before(this.heap[index], this.heap[parent])) {
                break;
            }

            [this.heap[index], this.heap[parent]] = [this.heap[parent], this.heap[index]];
            index = parent;
        }
    }

    pop(): [number, number] | undefined
    {
        const top = this.heap[0];
        const last = this.heap.pop();

        if (top === undefined || last === undefined || this.heap.length === 0) {
            return top;
        }

        this.heap[0] = last;
        let index = 0;

        for (;;) {
            const [left, right] = [index * 2 + 1, index * 2 + 2];
            let first = index;

            if (left < this.heap.length && this.before(this.heap[left], this.heap[first])) {
                first = left;
            }

            if (right < this.heap.length && this.before(this.heap[right], this.heap[first])) {
                first = right;
            }

            if (first === index) {
                return top;
            }

            [this.heap[index], this.heap[first]] = [this.heap[first], this.heap[index]];
            index = first;
        }
    }

    private before(first: [number, number], second: [number, number]): boolean
    {
        return first[1] < second[1] || (first[1] === second[1] && first[0] < second[0]);
    }
}
