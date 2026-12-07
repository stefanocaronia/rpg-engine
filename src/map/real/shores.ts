// The shores of a real city's water (CIT-10): the edges of its areas where water meets land, without the straight edges its tiles cut it on. An area read
// from tiles is cut at each tile's square, and at the extract's cover; a side on a cut is no shore, and drawn as one it leaves a straight line of ink across the water or an island.
import type { Point } from "../geometry.ts";
import { distanceToLine } from "../lines.ts";
import { tilePointToLatLon, tilesCovering } from "./mvt.ts";
import { type Bounds, type LatLon, toMetres } from "./projection.ts";

/** The edges of the tiles of an extract, in whole metres from its anchor: east of each column's side, north of each row's. */
export interface Seams
{
    east: number[];
    north: number[];
}

/** The edges of the tiles that cover an extract, worked out as its lines' points are, so that a point on an edge has the edge's metres to the metre. */
export function tileSeams(extract: { bounds: Bounds; zoom: number; anchor: LatLon; }): Seams
{
    const tiles = tilesCovering(extract.bounds, extract.zoom);
    const columns = tiles.map((tile) => tile.x);
    const rows = tiles.map((tile) => tile.y);
    const corner = (x: number, y: number): Point => toMetres(extract.anchor, tilePointToLatLon({ zoom: extract.zoom, x, y }, 1, { east: 0, north: 0 }));
    const whole = (value: number): number => Math.round(value) + 0;
    const [firstRow, firstColumn] = [Math.min(...rows), Math.min(...columns)];
    return {
        east: range(firstColumn, Math.max(...columns) + 1).map((x) => whole(corner(x, firstRow).east)),
        north: range(firstRow, Math.max(...rows) + 1).map((y) => whole(corner(firstColumn, y).north)),
    };
}

/**
 * The shores of rings of water, holes too, as open lines: each run of sides that are not cut, on a seam of the tiles or along a side of an extract's cover; a
 * ring with none cut comes back whole, its first point repeated at its end.
 */
export function shoreLines(rings: Point[][], seams: Seams, covers: Point[][] = []): Point[][]
{
    const easts = new Set(seams.east);
    const norths = new Set(seams.north);
    const sides = covers.flatMap((cover) => cover.map((corner, index) => [corner, cover[(index + 1) % cover.length]]));
    // A point the cover cut an area at lies on the cover's side, then rounded to the whole metre: never farther from it than 0.71 m.
    const onSide = (point: Point, side: Point[]): boolean => distanceToLine(point, side) <= 1;
    const onSeam = (from: Point, to: Point): boolean => (from.east === to.east && easts.has(from.east)) || (from.north === to.north && norths.has(from.north));
    const cut = (from: Point, to: Point): boolean => onSeam(from, to) || sides.some((side) => onSide(from, side) && onSide(to, side));
    return rings.flatMap((ring) => runsOff(openRing(ring), cut));
}

/** The numbers from `first` to `last`, both in. */
function range(first: number, last: number): number[]
{
    return Array.from({ length: Math.max(0, last - first + 1) }, (_, index) => first + index);
}

/** A ring's points without its first repeated at the end. */
function openRing(ring: Point[]): Point[]
{
    const [first, last] = [ring[0], ring[ring.length - 1]];
    return ring.length > 1 && first.east === last.east && first.north === last.north ? ring.slice(0, -1) : ring;
}

/** The runs of a ring's sides that are not cut: started after a cut side, so that a run is never split where the ring closes. */
function runsOff(points: Point[], cut: (from: Point, to: Point) => boolean): Point[][]
{
    const count = points.length;

    if (count < 2) {
        return [];
    }

    const side = (index: number): [Point, Point] => [points[index % count], points[(index + 1) % count]];
    const firstCut = Array.from({ length: count }, (_, index) => index).find((index) => cut(...side(index)));

    if (firstCut === undefined) {
        return [[...points, points[0]]];
    }

    const runs: Point[][] = [];
    let run: Point[] = [];

    for (let step = 1; step <= count; step++) {
        const [from, to] = side(firstCut + step);

        if (cut(from, to)) {
            if (run.length >= 2) {
                runs.push(run);
            }

            run = [];
        } else if (run.length === 0) {
            run = [from, to];
        } else {
            run.push(to);
        }
    }

    return runs;
}
