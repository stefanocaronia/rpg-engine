// Lines of the map (CIT-3, CIT-8): a way drawn straight through the points of its stops, as a list of points; how far a point is from it, where along it, and
// where two of them cross.
import { crossingAlong, distanceBetween, type Point, pointAlong } from "./geometry.ts";

/** The point of a line nearest to another point: the point, its distance, and how far along the line it is, in metres from its first point. */
export interface OnLine
{
    point: Point;
    distance: number;
    along: number;
}

/** The point of a line nearest to a point; undefined for a line without points. */
export function nearestOnLine(point: Point, line: Point[]): OnLine | undefined
{
    let best: OnLine | undefined;
    let walked = 0;

    for (const [index, start] of line.entries()) {
        const end = line[index + 1] ?? start;
        const length = distanceBetween(start, end);
        const share = length === 0 ? 0 : Math.min(Math.max(((point.east - start.east) * (end.east - start.east) + (point.north - start.north) * (end.north - start.north)) / (length * length), 0), 1);
        const nearest = pointAlong(start, end, share);
        const distance = distanceBetween(point, nearest);

        if (best === undefined || distance < best.distance) {
            best = { point: nearest, distance, along: walked + share * length };
        }

        walked += length;
    }

    return best;
}

/** How far a point is from a line, in metres; infinite for a line without points. */
export function distanceToLine(point: Point, line: Point[]): number
{
    return nearestOnLine(point, line)?.distance ?? Number.POSITIVE_INFINITY;
}

/** The length of a line, in metres. */
export function lineLength(line: Point[]): number
{
    return line.slice(1).reduce((sum, point, index) => sum + distanceBetween(line[index], point), 0);
}

/** The point a length along a line, and the unit vector to its left there; undefined for a line without a stretch, or past its ends. */
export function pointAtLength(line: Point[], metres: number): { point: Point; left: Point; } | undefined
{
    let walked = 0;

    for (const [index, start] of line.slice(0, -1).entries()) {
        const end = line[index + 1];
        const length = distanceBetween(start, end);

        if (length > 0 && metres >= walked - 1e-9 && metres <= walked + length + 1e-9) {
            const left = { east: -(end.north - start.north) / length, north: (end.east - start.east) / length };
            return { point: pointAlong(start, end, Math.min(Math.max((metres - walked) / length, 0), 1)), left };
        }

        walked += length;
    }

    return undefined;
}

/** Where two lines first cross, along the first; undefined when they do not, or run side by side. */
export function crossingOfLines(first: Point[], second: Point[]): Point | undefined
{
    for (const [index, start] of first.slice(0, -1).entries()) {
        for (const [other, otherStart] of second.slice(0, -1).entries()) {
            const along = crossingAlong(start, first[index + 1], otherStart, second[other + 1]);

            if (along !== undefined) {
                return pointAlong(start, first[index + 1], along);
            }
        }
    }

    return undefined;
}

/** Whether a segment crosses a line. */
export function crossesLine(from: Point, to: Point, line: Point[]): boolean
{
    return crossingsAlong(from, to, line).length > 0;
}

/** Where a segment crosses a line, as fractions of the way along the segment, in order. */
export function crossingsAlong(from: Point, to: Point, line: Point[]): number[]
{
    return line.slice(0, -1).flatMap((start, index) => crossingAlong(from, to, start, line[index + 1]) ?? []).sort((first, second) => first - second);
}
