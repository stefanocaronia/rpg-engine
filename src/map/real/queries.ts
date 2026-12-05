// What is asked of a real city's lines (CIT-11, CIT-12): those with a name, as a street of many pieces is one street; those near a point; those cut to a
// polygon, as the cells the character knows; pieces joined where they meet; whether a point is inside an area; a grid that finds the lines near a point fast.
import { comparableText } from "../../core/text.ts";
import type { Point } from "../geometry.ts";
import { distanceToLine, lineLength } from "../lines.ts";
import type { RealLine } from "./extract.ts";

/** The lines with a name, by comparable text: a real street is often many lines of one name, and they count together. */
export function linesNamed(lines: RealLine[], name: string): RealLine[]
{
    const wanted = comparableText(name);
    return wanted === "" ? [] : lines.filter((line) => line.name !== undefined && comparableText(line.name) === wanted);
}

/** The lines within `reach` metres of a point, the nearest first, each with its distance. */
export function linesNear(lines: RealLine[], point: Point, reach: number): { line: RealLine; distance: number; }[]
{
    return lines.map((line) => ({ line, distance: distanceToLine(point, line.points) })).filter((found) => found.distance <= reach).sort((first, second) => first.distance - second.distance);
}

/**
 * The lines cut to a convex polygon, its corners counter-clockwise, as a cell (CIT-8): an open line in the pieces inside it, a closed one, an area, cut as an
 * area; none outside.
 */
export function clipLines(lines: RealLine[], polygon: Point[]): RealLine[]
{
    if (polygon.length < 3) {
        return [];
    }

    return lines.flatMap((line) => {
        if (line.closed) {
            const area = clipArea(line.points, polygon);
            return area.length < 3 ? [] : [{ ...line, points: area }];
        }

        return clipOpen(line.points, polygon).map((points) => ({ ...line, points, closed: false }));
    });
}

/** Pieces of lines joined where an end of one is an end of another, as the ways of a relation make its rings: the chains, the longest in metres first. */
export function joinLines(pieces: Point[][]): Point[][]
{
    const left = [...pieces].sort((first, second) => second.length - first.length);
    const joined: Point[][] = [];

    while (left.length > 0) {
        let chain = left.shift() ?? [];
        let found = true;

        while (found) {
            found = false;

            for (const [index, piece] of left.entries()) {
                const attached = attach(chain, piece);

                if (attached !== undefined) {
                    chain = attached;
                    left.splice(index, 1);
                    found = true;
                    break;
                }
            }
        }

        joined.push(chain);
    }

    return joined.sort((first, second) => lineLength(second) - lineLength(first));
}

/** Whether a point is inside an area, a ring of any shape, by the crossings of a ray to the east. */
export function insideArea(point: Point, ring: Point[]): boolean
{
    let inside = false;

    for (const [index, corner] of ring.entries()) {
        const previous = ring[(index + ring.length - 1) % ring.length];

        if ((corner.north > point.north) !== (previous.north > point.north)) {
            const east = corner.east + ((point.north - corner.north) * (previous.east - corner.east)) / (previous.north - corner.north);
            inside = east > point.east ? !inside : inside;
        }
    }

    return inside;
}

/** A grid of square cells of `size` metres over the lines of some items: what it gives for a point are the items whose lines pass within `reach` of its cells. */
export function lineGrid<Item>(items: Item[], lineOf: (item: Item) => Point[], size: number): (point: Point, reach: number) => Item[]
{
    const cells = new Map<string, Item[]>();
    const key = (east: number, north: number): string => `${east},${north}`;

    for (const item of items) {
        const line = lineOf(item);
        const keys = new Set<string>();

        // Each stretch marks the cells of its box: a stretch longer than a cell marks a few more, never fewer.
        for (const [index, start] of line.entries()) {
            const end = line[index + 1] ?? start;
            const [west, east] = [Math.floor(Math.min(start.east, end.east) / size), Math.floor(Math.max(start.east, end.east) / size)];
            const [south, north] = [Math.floor(Math.min(start.north, end.north) / size), Math.floor(Math.max(start.north, end.north) / size)];

            for (let column = west; column <= east; column++) {
                for (let row = south; row <= north; row++) {
                    keys.add(key(column, row));
                }
            }
        }

        for (const one of keys) {
            cells.set(one, [...(cells.get(one) ?? []), item]);
        }
    }

    return (point, reach) => {
        const found = new Set<Item>();
        const [west, east] = [Math.floor((point.east - reach) / size), Math.floor((point.east + reach) / size)];
        const [south, north] = [Math.floor((point.north - reach) / size), Math.floor((point.north + reach) / size)];

        for (let column = west; column <= east; column++) {
            for (let row = south; row <= north; row++) {
                for (const item of cells.get(key(column, row)) ?? []) {
                    found.add(item);
                }
            }
        }

        return [...found];
    };
}

/** An open line's pieces inside a convex polygon: each stretch cut to it (Cyrus–Beck), stretches that go on inside joined. */
export function clipOpen(line: Point[], polygon: Point[]): Point[][]
{
    return piecesWhere(line, (start, end) => {
        const inside = insideShare(start, end, polygon);
        return inside === undefined ? [] : [inside];
    });
}

/** An open line's pieces outside a convex polygon: what clipOpen leaves, as a city's main ways where a quarter has every way of its own (CIT-10). */
export function cutOpen(line: Point[], polygon: Point[]): Point[][]
{
    return piecesWhere(line, (start, end) => {
        const inside = insideShare(start, end, polygon);
        const outside: [number, number][] = inside === undefined ? [[0, 1]] : [[0, inside[0]], [inside[1], 1]];
        return outside.filter(([from, to]) => to - from > 1e-9);
    });
}

/** The share of a stretch inside a convex polygon, from where it enters to where it leaves (Cyrus–Beck); undefined when it stays outside. */
function insideShare(start: Point, end: Point, polygon: Point[]): [number, number] | undefined
{
    let [enter, leave] = [0, 1];

    for (const [side, corner] of polygon.entries()) {
        const next = polygon[(side + 1) % polygon.length];
        const [from, to] = [sideOf(start, corner, next), sideOf(end, corner, next)];

        if (from < 0 && to < 0) {
            return undefined;
        }

        if (from < 0) {
            enter = Math.max(enter, from / (from - to));
        } else if (to < 0) {
            leave = Math.min(leave, from / (from - to));
        }
    }

    return enter > leave ? undefined : [enter, leave];
}

/** The pieces of a line made of the shares of each stretch kept, in order: a share that goes on into the next stretch's continues its piece. */
function piecesWhere(line: Point[], kept: (start: Point, end: Point) => [number, number][]): Point[][]
{
    const pieces: Point[][] = [];
    let open = false;

    for (const [index, start] of line.slice(0, -1).entries()) {
        const end = line[index + 1];
        const at = (share: number): Point => ({ east: start.east + (end.east - start.east) * share, north: start.north + (end.north - start.north) * share });
        const shares = kept(start, end);

        if (shares.length === 0) {
            open = false;
        }

        for (const [from, to] of shares) {
            if (!open || from > 0) {
                pieces.push([at(from)]);
            }

            pieces[pieces.length - 1].push(at(to));
            open = to === 1;
        }
    }

    return pieces.filter((piece) => piece.length >= 2);
}

/** An area cut to a convex polygon (Sutherland–Hodgman), as its ring. */
export function clipArea(ring: Point[], polygon: Point[]): Point[]
{
    return polygon.reduce((cut, corner, index) => {
        const next = polygon[(index + 1) % polygon.length];
        return cut.flatMap((point, at) => {
            const following = cut[(at + 1) % cut.length];
            const [here, there] = [sideOf(point, corner, next), sideOf(following, corner, next)];
            const kept = here >= 0 ? [point] : [];
            const share = here / (here - there);
            const crossing = { east: point.east + (following.east - point.east) * share, north: point.north + (following.north - point.north) * share };
            return (here >= 0) !== (there >= 0) ? [...kept, crossing] : kept;
        });
    }, ring);
}

/** A chain with a piece added at one of its ends, turned as needed; undefined when no end of the piece meets one of the chain's. */
function attach(chain: Point[], piece: Point[]): Point[] | undefined
{
    const same = (first: Point, second: Point): boolean => first.east === second.east && first.north === second.north;
    const [head, tail] = [chain[0], chain[chain.length - 1]];

    if (same(tail, piece[0])) {
        return [...chain, ...piece.slice(1)];
    }

    if (same(tail, piece[piece.length - 1])) {
        return [...chain, ...[...piece].reverse().slice(1)];
    }

    if (same(head, piece[piece.length - 1])) {
        return [...piece.slice(0, -1), ...chain];
    }

    return same(head, piece[0]) ? [...[...piece].reverse().slice(0, -1), ...chain] : undefined;
}

/** How far inside a convex polygon's side a point is: positive inside, to the left of the side from a corner to the next. */
function sideOf(point: Point, corner: Point, next: Point): number
{
    return (next.east - corner.east) * (point.north - corner.north) - (next.north - corner.north) * (point.east - corner.east);
}
