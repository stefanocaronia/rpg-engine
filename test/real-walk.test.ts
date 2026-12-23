// The walk along a real city's ways (CIT-12): the graph of their lines, joined where the tiles cut and round them, and the shortest walk by it, with its turns.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { type Point, streetGraph, turnBetween, walkBetween, type WalkLine } from "../src/map/index.ts";

function line(name: string | undefined, ...points: [number, number][]): WalkLine
{
    return { points: points.map(([east, north]) => ({ east, north })), ...(name === undefined ? {} : { name }) };
}

const at = (east: number, north: number): Point => ({ east, north });

/** A small town: an avenue east to west, a street north from its middle, an alley east from that street; a lane apart, joined to nothing. */
const town = [
    line("Corso", [-500, 0], [0, 0], [500, 0]),
    line("Via Su", [0, 0], [0, 300], [0, 600]),
    line("Vicolo", [0, 300], [200, 300]),
    line("Viottolo", [900, 900], [1000, 900]),
];

describe("the walk along a real city's ways (CIT-12)", () => {
    it("CIT-12: the shortest walk goes along the ways, from the nearest point of a way to each end, the stretches named in order", () => {
        const walk = walkBetween(streetGraph(town), at(-300, 10), at(150, 310));
        expect(walk?.metres).toBeCloseTo(10 + 300 + 300 + 150 + 10, 6);
        expect(walk?.legs.map((leg) => [leg.name, Math.round(leg.metres)])).toEqual([["Corso", 300], ["Via Su", 300], ["Vicolo", 150]]);
    });

    it("CIT-12: points a tile cut apart and rounded, within two metres, are one; an end that stops on another way's stretch joins it there", () => {
        const cut = [
            line("Corso", [-500, 0], [0, 1]),
            line("Corso", [1, 0], [500, 0]),
            // Stops on the avenue, which has no point there.
            line("Via Giù", [250, -300], [250, -1]),
        ];
        const walk = walkBetween(streetGraph(cut), at(-400, 0), at(250, -250));
        expect(walk?.legs.map((leg) => leg.name)).toEqual(["Corso", "Via Giù"]);
        expect(walk?.metres).toBeCloseTo(650 + 249, 0);
    });

    it("CIT-12: no walk past 150 m from every way, nor between ways nothing joins", () => {
        const graph = streetGraph(town);
        expect(walkBetween(graph, at(-300, 160), at(0, 500))).toBeUndefined();
        expect(walkBetween(graph, at(0, 500), at(950, 910))).toBeUndefined();
        expect(walkBetween(graph, at(0, 500), at(-300, 140))).toBeDefined();
    });

    it("CIT-12: a point beside a way apart from the others walks from the way that joins it to the other end", () => {
        // The lane is nearer the start, but joins nothing: the walk takes the avenue, farther.
        const graph = streetGraph([...town, line("Isola", [-300, 40], [-250, 40])]);
        expect(walkBetween(graph, at(-280, 30), at(0, 500))?.legs[0].name).toBe("Corso");
    });

    it("CIT-12: a turn into the next way is left, right or straight on", () => {
        const walk = walkBetween(streetGraph(town), at(-300, 0), at(150, 300));
        const [corso, su, vicolo] = walk?.legs ?? [];
        expect(turnBetween(corso, su)).toBe("left");
        expect(turnBetween(su, vicolo)).toBe("right");
        const straight = walkBetween(streetGraph([line("A", [0, 0], [0, 100]), line("B", [0, 100], [5, 300])]), at(0, 0), at(5, 300));
        expect(turnBetween(straight?.legs[0] ?? corso, straight?.legs[1] ?? corso)).toBe("straight");
    });

    it("CIT-12: a walk comes out the same whatever the order of the lines, and never longer than going round by every way", async () => {
        await fc.assert(
            fc.property(fc.shuffledSubarray(town, { minLength: town.length, maxLength: town.length }), fc.integer({ min: -450, max: 450 }), fc.integer({ min: 50, max: 550 }), (lines, east, north) => {
                const [first, second] = [walkBetween(streetGraph(town), at(east, 5), at(5, north)), walkBetween(streetGraph(lines), at(east, 5), at(5, north))];
                expect(second?.metres).toBeCloseTo(first?.metres ?? 0, 6);
                expect(first?.metres ?? 0).toBeLessThanOrEqual(5 + Math.abs(east) + north + 5 + 1e-6);
            }),
        );
    });
});
