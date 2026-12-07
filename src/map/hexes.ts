// The hexes of the world map's grid (D-318, D-637, POS-9): 6 km across, flat on top, the odd columns half a hex north, on the map's centre, as the dashboard
// draws them; the hexes a line of a region paints: a point's hex, the row between two, or an outline with all it holds.
import type { Point } from "./geometry.ts";

/** A hex of the grid: its column, west to east, and its row, south to north; column 0, row 0 is the one at the map's centre. */
export interface Hex
{
    column: number;
    row: number;
}

/** How wide a hex is between its flat sides, north to south, in metres. */
export const hexWidth = 6000;

// From a hex's centre to a corner, and from a column's centres to the next one's.
const cornerReach = hexWidth / Math.sqrt(3);
const columnStep = cornerReach * 1.5;
// A hair off every point of a row, the same for all, so that a point on the side between two hexes falls in the same one each time.
const nudge = { east: 0.001, north: 0.002 };

/** The centre of a hex, in metres east and north of the map's centre. */
export function hexCentre(hex: Hex): Point
{
    return { east: hex.column * columnStep, north: hex.row * hexWidth + (isOdd(hex.column) ? hexWidth / 2 : 0) };
}

/**
 * The hex a point stands in: the one whose centre is nearest. Worked out in km with the very sums of the dashboard's hexOfPoint, so that a point on a side,
 * where two centres are as near, falls in the same hex on the page and here: a test compares them.
 */
export function hexOf(point: Point): Hex
{
    const [x, y, across] = [point.east / 1000, point.north / 1000, hexWidth / 1000];
    const step = across / Math.sqrt(3) * 1.5;
    const near = whole(x / step);
    let found: Hex = { column: near, row: 0 };
    let nearest = Infinity;

    for (let column = near - 1; column <= near + 1; column++) {
        const middle = whole((y - (isOdd(column) ? across / 2 : 0)) / across);

        for (let row = middle - 1; row <= middle + 1; row++) {
            const centre = { x: column * across / Math.sqrt(3) * 1.5, y: row * across + (isOdd(column) ? across / 2 : 0) };
            const distance = Math.hypot(centre.x - x, centre.y - y);

            if (distance < nearest) {
                [found, nearest] = [{ column, row }, distance];
            }
        }
    }

    return found;
}

/** How many steps from a hex to another, each to a hex that shares a side. */
export function hexSteps(from: Hex, to: Hex): number
{
    const [first, second] = [axial(from), axial(to)];
    const [across, down] = [first.q - second.q, first.r - second.r];
    return (Math.abs(across) + Math.abs(down) + Math.abs(across + down)) / 2;
}

/**
 * The hexes a line of a region paints (POS-9), each once: one point, the hex it stands in; two, the row from the first one's hex to the second's, a hex for
 * each step; three or more, every hex whose centre is inside the outline they close, by column and row, as a coast drawn across hexes leaves those mostly
 * outside it to the land.
 */
export function paintedHexes(points: Point[]): Hex[]
{
    if (points.length === 0) {
        return [];
    }

    return points.length === 1 ? [hexOf(points[0])] : points.length === 2 ? hexRow(points[0], points[1]) : hexesInside(points);
}

/** The row of hexes from a point's hex to another's: a hex for each step, each sharing a side with the one before. */
export function hexRow(from: Point, to: Point): Hex[]
{
    const [first, last] = [hexOf(from), hexOf(to)];
    const steps = hexSteps(first, last);
    const [start, end] = [hexCentre(first), hexCentre(last)];
    return Array.from({ length: steps + 1 }, (_, step) => {
        const share = steps === 0 ? 0 : step / steps;
        return hexOf({ east: start.east + (end.east - start.east) * share + nudge.east, north: start.north + (end.north - start.north) * share + nudge.north });
    });
}

/**
 * The hexes whose centre is inside an outline, of any shape, by column and row: inside when a line from it eastward crosses the outline an odd number of times.
 * A centre right on a side counts on one side of it only, so that two outlines that share a side share no hex.
 */
function hexesInside(outline: Point[]): Hex[]
{
    const easts = outline.map((point) => point.east);
    const norths = outline.map((point) => point.north);
    const [firstColumn, lastColumn] = [Math.floor(Math.min(...easts) / columnStep), Math.ceil(Math.max(...easts) / columnStep)];
    const [firstRow, lastRow] = [Math.floor(Math.min(...norths) / hexWidth) - 1, Math.ceil(Math.max(...norths) / hexWidth)];
    const inside: Hex[] = [];

    for (let column = firstColumn; column <= lastColumn; column++) {
        for (let row = firstRow; row <= lastRow; row++) {
            if (encloses(outline, hexCentre({ column, row }))) {
                inside.push({ column, row });
            }
        }
    }

    return inside;
}

function encloses(outline: Point[], point: Point): boolean
{
    let crossings = 0;

    for (const [index, corner] of outline.entries()) {
        const next = outline[(index + 1) % outline.length];

        if ((corner.north > point.north) !== (next.north > point.north)) {
            const east = corner.east + (point.north - corner.north) / (next.north - corner.north) * (next.east - corner.east);
            crossings += east > point.east ? 1 : 0;
        }
    }

    return crossings % 2 === 1;
}

/** A hex in axial coordinates, where the steps between two are easy to count: the column, and the row slanted with it. */
function axial(hex: Hex): { q: number; r: number; }
{
    return { q: hex.column, r: hex.row - (hex.column - (isOdd(hex.column) ? 1 : 0)) / 2 };
}

function isOdd(column: number): boolean
{
    return Math.abs(column % 2) === 1;
}

/** The nearest whole number, never -0, which would print and compare as 0 elsewhere but not here. */
function whole(value: number): number
{
    return Math.round(value) + 0;
}
