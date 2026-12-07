// The shores of a real city's water (CIT-10, CIT-12): the edges of its tiles, worked out as its points are; the sides of its areas on them left out, a hole's
// too; cut to a cell the character knows, no shore along the cell's edge. Invented rings in metres, never a real place.
import { describe, expect, it } from "vitest";
import { boundsAround, clipLines, clipOpen, distanceToLine, extractCover, type Point, shoreLines, tileSeams } from "../src/map/index.ts";

/** A ring of points from pairs of metres. */
function ring(pairs: [number, number][]): Point[]
{
    return pairs.map(([east, north]) => ({ east, north }));
}

/** The sides of open lines that lie along an east or a north, both their ends on it. */
function sidesAlong(lines: Point[][], east?: number, north?: number): number
{
    return lines.reduce(
        (count, line) => count + line.slice(1).filter((point, index) => (east !== undefined && point.east === east && line[index].east === east) || (north !== undefined && point.north === north && line[index].north === north)).length,
        0,
    );
}

describe("the seams of an extract's tiles (CIT-10)", () => {
    it("CIT-10: the edges of the tiles that cover its box, in whole metres from its anchor, every column's and every row's", () => {
        const anchor = { lat: 0, lon: 0 };
        // At zoom 2 the box around the anchor takes the tiles on both sides of longitude 0 and of the equator: edges at 90° W, 0 and 90° E; and at the latitude
        // Web Mercator gives a quarter of the world down, 0, and as far south.
        const seams = tileSeams({ anchor, zoom: 2, bounds: boundsAround(anchor, { east: 0, north: 0 }, 100) });
        const metresADegree = (6371008.8 * Math.PI) / 180;
        const quarter = (Math.atan(Math.sinh(Math.PI / 2)) * 180) / Math.PI;
        expect(seams.east).toEqual([Math.round(-90 * metresADegree), 0, Math.round(90 * metresADegree)]);
        expect(seams.north).toEqual([Math.round(quarter * metresADegree), 0, Math.round(-quarter * metresADegree)]);
    });
});

describe("the shores of real water (CIT-10, CIT-12)", () => {
    const seams = { east: [100], north: [] };

    it("CIT-10: an area cut in two tiles loses the side on the seam and keeps its coast, each piece an open line", () => {
        const west = ring([[0, 0], [100, 0], [100, 200], [0, 200], [0, 0]]);
        const east = ring([[100, 0], [200, 0], [200, 200], [100, 200], [100, 0]]);
        const shores = shoreLines([west, east], seams);
        expect(shores).toEqual([ring([[100, 200], [0, 200], [0, 0], [100, 0]]), ring([[100, 0], [200, 0], [200, 200], [100, 200]])]);
        expect(sidesAlong(shores, 100)).toBe(0);
    });

    it("CIT-10: a hole cut by a seam leaves no straight side across the island; a ring with no side on a seam comes back closed", () => {
        const island = ring([[40, 40], [100, 40], [100, 80], [40, 80]]);
        const pond = ring([[300, 300], [350, 300], [350, 350]]);
        const shores = shoreLines([island, pond], seams);
        expect(shores).toEqual([ring([[100, 80], [40, 80], [40, 40], [100, 40]]), ring([[300, 300], [350, 300], [350, 350], [300, 300]])]);
        expect(sidesAlong(shores, 100)).toBe(0);
    });

    it("CIT-10: an area cut by an extract's cover, to the whole metre as an extract keeps it, has no shore along the cover and keeps its coast", () => {
        const cover = extractCover({ around: { east: 0, north: 0 }, radius: 100 });
        const lake = ring([[50, -50], [300, -50], [300, 50], [50, 50], [50, -50]]);
        const cut = clipLines([{ kind: "water", closed: true, points: lake }], cover).map((line) => line.points.map((point) => ({ east: Math.round(point.east) + 0, north: Math.round(point.north) + 0 })));
        const alongCover = (from: Point, to: Point): boolean => cover.some((corner, index) => distanceToLine(from, [corner, cover[(index + 1) % cover.length]]) <= 1 && distanceToLine(to, [corner, cover[(index + 1) % cover.length]]) <= 1);
        const sides = (lines: Point[][]): [Point, Point][] => lines.flatMap((line) => line.slice(1).map((point, index): [Point, Point] => [line[index], point]));
        expect(sides(cut.map((points) => [...points, points[0]])).some(([from, to]) => alongCover(from, to))).toBe(true);
        const shores = shoreLines(cut, { east: [], north: [] }, [cover]);
        expect(shores).toHaveLength(1);
        expect(sides(shores).some(([from, to]) => alongCover(from, to))).toBe(false);
        // The coast: the lake's west side, and its north and south sides as far as the cover.
        expect(shores[0]).toEqual(ring([[141, 50], [50, 50], [50, -50], [141, -50]]));
    });

    it("CIT-12: an area cut to a cell known has a side along the cell's edge; its shore, cut as an open line, has none", () => {
        const lake = ring([[0, 0], [200, 0], [200, 200], [0, 200], [0, 0]]);
        const cell = ring([[-50, -50], [120, -50], [120, 250], [-50, 250]]);
        const area = clipLines([{ kind: "water", closed: true, points: lake }], cell).map((line) => line.points);
        expect(sidesAlong(area.map((points) => [...points, points[0]]), 120)).toBe(1);
        const shores = shoreLines([lake], { east: [], north: [] }).flatMap((shore) => clipOpen(shore, cell));
        expect(sidesAlong(shores, 120)).toBe(0);
        expect(shores.flat().some((point) => point.east === 0)).toBe(true);
    });
});
