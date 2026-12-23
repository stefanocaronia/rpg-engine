// The geometry of a town (MECCANICHE, CIT-3, CIT-8): the cells of sister regions, and where the engine puts a place, from the data alone.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import {
    alongCandidates,
    cellOf,
    cellOwner,
    type Circle,
    circlePolygon,
    cornerCandidates,
    distanceBetween,
    distanceToLine,
    firstFree,
    type Ground,
    insidePolygon,
    isFree,
    nearCandidates,
    type Point,
    spacingOf,
    spiralCandidates,
    type TownWay,
} from "../src/map/index.ts";

// The area of a polygon, in square metres.
const polygonArea = (polygon: Point[]): number => {
    return Math.abs(polygon.reduce((sum, corner, index) => {
        const next = polygon[(index + 1) % polygon.length];
        return sum + corner.east * next.north - next.east * corner.north;
    }, 0)) / 2;
};

const town: Circle = { centre: { east: 0, north: 0 }, radius: 1000 };
const ground = (more: Partial<Ground> = {}): Ground => ({ area: town, held: [], points: [], ways: [], waters: [], spacing: spacingOf(town.radius), ...more });
const street = (line: [number, number][], water = 0): TownWay => ({ line: line.map(([east, north]) => ({ east, north })), water });

describe("the cells of sister regions (CIT-8)", () => {
    const circles = (sisters: { east: number; radius: number; }[]): Circle[] => sisters.map(({ east, radius }) => ({ centre: { east, north: 0 }, radius }));

    it.each([
        { name: "two apart keep their circles; between them, no one", sisters: [{ east: -400, radius: 300 }, { east: 400, radius: 300 }], at: [-400, 0, 400], owners: [0, undefined, 1] },
        { name: "two alike that overlap split in halves, by the nearer centre", sisters: [{ east: -200, radius: 300 }, { east: 200, radius: 300 }], at: [-1, 1, 600], owners: [0, 1, undefined] },
        { name: "two alike to the metre split by the nearer centre too", sisters: [{ east: -200, radius: 300 }, { east: 200, radius: 300.4 }], at: [-1, 1], owners: [0, 1] },
        { name: "two a metre apart are not alike: the smaller has the point", sisters: [{ east: -200, radius: 300 }, { east: 200, radius: 299 }], at: [-1, 1], owners: [1, 1] },
        { name: "where two overlap the smaller has the point, as a region (POS-6)", sisters: [{ east: -200, radius: 400 }, { east: 200, radius: 200 }], at: [-50, 140], owners: [0, 1] },
        { name: "a smaller one inside a larger keeps all its circle; the larger the rest", sisters: [{ east: 0, radius: 400 }, { east: 150, radius: 100 }], at: [150, 60, -100], owners: [1, 1, 0] },
        { name: "one alone has its circle, never the whole town", sisters: [{ east: 300, radius: 100 }], at: [300, -990], owners: [0, undefined] },
    ])("CIT-8: $name", ({ sisters, at, owners }) => {
        expect(at.map((east) => cellOwner({ east, north: 0 }, circles(sisters)))).toEqual(owners);
    });

    it("CIT-8: a cell is the circle cut to the town; against a sister alike, to its side; a smaller one inside does not cut it; of two alike with one centre, the first", () => {
        const apart = circles([{ east: -400, radius: 300 }, { east: 400, radius: 300 }]);
        expect(apart.map((_, index) => polygonArea(cellOf(index, apart, town)))).toEqual(apart.map((circle) => polygonArea(circlePolygon(circle))));
        const edge = circles([{ east: 900, radius: 300 }]);
        const cut = cellOf(0, edge, town);
        expect(cut.every((corner) => distanceBetween(corner, town.centre) <= town.radius + 1e-6)).toBe(true);
        expect(polygonArea(cut)).toBeLessThan(polygonArea(circlePolygon(edge[0])) * 0.75);
        const nested = circles([{ east: 0, radius: 400 }, { east: 150, radius: 100 }]);
        expect(nested.map((_, index) => polygonArea(cellOf(index, nested, town)))).toEqual(nested.map((circle) => polygonArea(circlePolygon(circle))));
        const halves = circles([{ east: -200, radius: 300 }, { east: 200, radius: 300 }]);
        expect(cellOf(0, halves, town).every((corner) => corner.east <= 1e-6)).toBe(true);
        const twins = circles([{ east: 0, radius: 200 }, { east: 0, radius: 200 }]);
        expect([polygonArea(cellOf(0, twins, town)), polygonArea(cellOf(1, twins, town))]).toEqual([polygonArea(circlePolygon(twins[0])), 0]);
        expect(circlePolygon(town)).toHaveLength(48);
    });

    it("CIT-8: radii of 598, 599 and 600 m, nearly one centre, are not alike two by two: a point is the smallest's, and in its cell", () => {
        // Found by a random seed in CI: alike within a metre, 600 kept 599's cell, 598 beat 600 and 599 beat 598, and a point went to the empty cell of 599.
        const nested: Circle[] = [
            { centre: { east: 0, north: 0 }, radius: 600 },
            { centre: { east: 0, north: -1 }, radius: 598 },
            { centre: { east: 0, north: 0 }, radius: 599 },
            { centre: { east: 0, north: 0 }, radius: 50 },
        ];
        const point = { east: 0, north: 51 };
        const owner = cellOwner(point, nested);
        expect(owner).toBe(1);
        expect(insidePolygon(point, cellOf(1, nested, town))).toBe(true);
        expect(nested.map((_, index) => cellOf(index, nested, town).length)).toEqual([48, 48, 48, 48]);
    });

    const sisterArbitrary = fc.record({ east: fc.integer({ min: -900, max: 900 }), north: fc.integer({ min: -900, max: 900 }), radius: fc.integer({ min: 50, max: 600 }) }).map((
        { east, north, radius },
    ) => ({ centre: { east, north }, radius }));
    const sample = fc.array(fc.tuple(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: -1000, max: 1000 })), { minLength: 30, maxLength: 30 });

    it("CIT-8: each cell lies in its circle and the town's, no corner twice; a point is in its owner's cell, and in no cell when no circle holds it", async () => {
        await fc.assert(
            fc.property(fc.array(sisterArbitrary, { minLength: 1, maxLength: 6 }), sample, (sisters, samples) => {
                const cells = sisters.map((_, index) => cellOf(index, sisters, town));

                for (const [index, cell] of cells.entries()) {
                    expect(cell.every((corner) => distanceBetween(corner, sisters[index].centre) <= sisters[index].radius + 1e-6)).toBe(true);
                    expect(cell.every((corner) => distanceBetween(corner, town.centre) <= town.radius + 1e-6)).toBe(true);
                    expect(cell.every((corner, at) => distanceBetween(corner, cell[(at + 1) % cell.length]) > 0)).toBe(true);
                }

                for (const [east, north] of samples) {
                    const point = { east, north };
                    const owner = cellOwner(point, sisters);

                    // Well inside the town and its owner's circle, it is in the owner's cell; in no circle, in no cell.
                    if (owner !== undefined && deepInside(point, circlePolygon(town), 0.5) && deepInside(point, circlePolygon(sisters[owner]), 0.5)) {
                        expect(insidePolygon(point, cells[owner])).toBe(true);
                    }

                    if (owner === undefined) {
                        expect(cells.some((cell) => deepInside(point, cell, 0.01))).toBe(false);
                    }
                }
            }),
        );
    });

    it("CIT-8: no quarter is left without ground: its centre is its own, unless a sister smaller, or alike and nearer, holds it", async () => {
        await fc.assert(
            fc.property(fc.array(sisterArbitrary, { minLength: 1, maxLength: 6 }), (sisters) => {
                for (const [index, sister] of sisters.entries()) {
                    const owner = cellOwner(sister.centre, sisters);
                    const other = owner === undefined ? undefined : sisters[owner];
                    const before = other !== undefined && (other.radius < sister.radius - 1 || (Math.abs(other.radius - sister.radius) <= 1 && owner !== index));
                    expect(owner === index || before).toBe(true);
                }
            }),
        );
    });

    it("CIT-8: a new sister changes the owner of no point outside its circle, and leaves as they were the cells of those its circle does not touch", async () => {
        await fc.assert(
            fc.property(fc.array(sisterArbitrary, { minLength: 1, maxLength: 5 }), sisterArbitrary, sample, (sisters, added, samples) => {
                const more = [...sisters, added];

                for (const [east, north] of samples) {
                    if (distanceBetween({ east, north }, added.centre) > added.radius) {
                        expect(cellOwner({ east, north }, more)).toBe(cellOwner({ east, north }, sisters));
                    }
                }

                for (const [index, sister] of sisters.entries()) {
                    if (distanceBetween(sister.centre, added.centre) > sister.radius + added.radius) {
                        expect(cellOf(index, more, town)).toEqual(cellOf(index, sisters, town));
                    }
                }
            }),
        );
    });
});

/** Whether a point is inside a convex polygon, counter-clockwise, at least a margin in metres from each of its sides. */
function deepInside(point: Point, polygon: Point[], margin: number): boolean
{
    return polygon.length >= 3 && polygon.every((corner, index) => {
        const next = polygon[(index + 1) % polygon.length];
        const length = Math.hypot(next.east - corner.east, next.north - corner.north);
        return length === 0 || ((next.east - corner.east) * (point.north - corner.north) - (next.north - corner.north) * (point.east - corner.east)) / length > margin;
    });
}

describe("where the engine puts a place (CIT-3)", () => {
    it("the spacing: a tenth of the radius, at least 10 m", () => {
        expect([spacingOf(400), spacingOf(50)]).toEqual([40, 10]);
    });

    it.each([
        { name: "free in the open", point: [100, 100], more: {}, free: true },
        { name: "outside the region's circle", point: [990, 200], more: {}, free: false },
        { name: "nearer another place than the spacing", point: [100, 100], more: { points: [{ east: 120, north: 110 }] }, free: false },
        { name: "on the line of a street", point: [100, 5], more: { ways: [street([[-500, 0], [500, 0]])] }, free: false },
        { name: "in a river, its half width and 8 m", point: [100, 20], more: { ways: [street([[-1000, 0], [1000, 0]], 30)] }, free: false },
        { name: "across the river from the region's centre", point: [100, 200], more: { ways: [street([[-1000, 100], [1000, 100]], 30)] }, free: false },
        { name: "outside its cell", point: [-300, 0], more: { cell: [{ east: 0, north: -1000 }, { east: 1000, north: -1000 }, { east: 1000, north: 1000 }, { east: 0, north: 1000 }] }, free: false },
        { name: "in the cell of a quarter it holds", point: [300, 0], more: { held: [circlePolygon({ centre: { east: 300, north: 0 }, radius: 100 })] }, free: false },
        { name: "beside the cell of a quarter it holds", point: [150, 0], more: { held: [circlePolygon({ centre: { east: 300, north: 0 }, radius: 100 })] }, free: true },
        { name: "in a lake", point: [500, 500], more: { waters: [{ centre: { east: 500, north: 480 }, radius: 50 }] }, free: false },
        { name: "across a lake from the region's centre", point: [500, 600], more: { waters: [{ centre: { east: 250, north: 300 }, radius: 50 }] }, free: false },
        { name: "beside a lake", point: [500, 600], more: { waters: [{ centre: { east: 700, north: 600 }, radius: 50 }] }, free: true },
    ])("$name: free $free", ({ point: [east, north], more, free }) => {
        expect(isFree({ east, north }, ground(more as Partial<Ground>))).toBe(free);
    });

    it("on a street: beside its line at 12 m, from the point nearest the centre, the left side first; on a river, at its bank and 12 m", () => {
        const way = street([[-500, 300], [500, 300]]);
        expect(alongCandidates(ground(), way, town.centre).slice(0, 4)).toEqual([{ east: 0, north: 312 }, { east: 0, north: 288 }, { east: 100, north: 312 }, { east: 100, north: 288 }]);
        const river = street([[-500, 300], [500, 300]], 30);
        expect(firstFree(alongCandidates(ground({ ways: [river] }), river, town.centre), ground({ ways: [river] }), [river])).toEqual({ east: 0, north: 273 });
    });

    it("at a corner: the four points 12 m from both lines, the nearest the centre first; two ways that do not cross have no corner", () => {
        const [first, second] = [street([[-500, 300], [500, 300]]), street([[200, -500], [200, 500]])];
        const corners = cornerCandidates(ground(), first, second) ?? [];
        expect(corners[0].east).toBeCloseTo(188);
        expect(corners[0].north).toBeCloseTo(288);
        expect(corners).toHaveLength(4);
        expect(cornerCandidates(ground(), first, street([[-500, 400], [500, 400]]))).toBeUndefined();
    });

    it("near a place: the first ring at the spacing and a metre, toward the region's centre", () => {
        const [first] = nearCandidates(ground(), { east: 0, north: 500 });
        expect(first.east).toBeCloseTo(0);
        expect(first.north).toBeCloseTo(399);
        expect(nearCandidates(ground(), { east: 0, north: 500 })).toHaveLength(6 + 12 + 18);
    });

    const worldArbitrary = fc.record({
        points: fc.array(fc.tuple(fc.integer({ min: -900, max: 900 }), fc.integer({ min: -900, max: 900 })), { maxLength: 30 }),
        streets: fc.array(fc.tuple(fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: -1000, max: 1000 }), fc.integer({ min: -1000, max: 1000 })), {
            maxLength: 4,
        }),
        river: fc.option(fc.integer({ min: -600, max: 600 }), { nil: undefined }),
        lake: fc.option(fc.record({ east: fc.integer({ min: -900, max: 900 }), north: fc.integer({ min: -900, max: 900 }), radius: fc.integer({ min: 20, max: 300 }) }), { nil: undefined }),
    }).map(({ points, streets, river, lake }): Ground =>
        ground({
            points: points.map(([east, north]) => ({ east, north })),
            waters: lake === undefined ? [] : [{ centre: { east: lake.east, north: lake.north }, radius: lake.radius }],
            ways: [
                ...streets.filter(([a, b, c, d]) => a !== c || b !== d).map(([a, b, c, d]) => street([[a, b], [c, d]])),
                ...(river === undefined ? [] : [street([[-1000, river], [1000, river + 300]], 30)]),
            ],
        })
    );

    it("CIT-3: the spiral's first free point is free, in the circle, on the centre's bank, out of the lake and not across it, and the same each time", async () => {
        await fc.assert(fc.property(worldArbitrary, (world) => {
            const chosen = firstFree(spiralCandidates(world), world);

            if (chosen !== undefined) {
                expect(isFree(chosen, world)).toBe(true);
                expect(distanceBetween(chosen, town.centre)).toBeLessThanOrEqual(town.radius);
                expect(world.waters.every((water) => distanceToLine(water.centre, [town.centre, chosen]) > water.radius)).toBe(true);
                expect(firstFree(spiralCandidates(world), world)).toEqual(chosen);
            }
        }));
    });

    it("CIT-3: a place on a straight street stands 12 m from its line; on a river, its half width and 12 m", async () => {
        await fc.assert(fc.property(worldArbitrary, fc.boolean(), (world, water) => {
            const way = street([[-800, -200], [700, 400]], water ? 30 : 0);
            const on = { ...world, ways: [...world.ways, way] };
            const chosen = firstFree(alongCandidates(on, way, town.centre), on, [way]);

            if (chosen !== undefined) {
                expect(distanceToLine(chosen, way.line)).toBeCloseTo(water ? 27 : 12, 6);
                expect(isFree(chosen, on, [way])).toBe(true);
            }
        }));
    });
});
