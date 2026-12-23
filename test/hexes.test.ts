// The hexes a region paints (MECCANICHE, POS-9, D-637): the grid and its lines through the map's API, then write, validate and view through the commands.
import * as fc from "fast-check";
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { hexCentre as pageHexCentre, hexKm, hexOfPoint as pageHexOf } from "../src/dashboard/world/map/geography.ts";
import { type Hex, hexCentre, hexOf, hexRow, hexSteps, hexWidth, paintedHexes, type Point } from "../src/map/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

const km = (east: number, north: number): Point => ({ east: east * 1000, north: north * 1000 });
const hex = (column: number, row: number): Hex => ({ column, row });
const sorted = (hexes: Hex[]): Hex[] => [...hexes].sort((first, second) => first.column - second.column || first.row - second.row);
const gap = (first: Point, second: Point): number => Math.hypot(first.east - second.east, first.north - second.north);

describe("the grid and its lines (POS-9)", () => {
    it.each([
        ["the hex at the map's centre", [0, 0], hex(0, 0)],
        ["an odd column, half a hex north", [5.196, 3], hex(1, 0)],
        ["a hex south-west, of an odd column west", [-5.196, -3], hex(-1, -1)],
        ["a point near a side, the nearer centre's", [2.9, 0], hex(0, 0)],
        ["a point north of the sea's coast", [-3, 40], hex(-1, 6)],
    ])("POS-9: a point paints the hex whose centre is nearest: %s", (_, [east, north], expected) => {
        expect(paintedHexes([km(east, north)])).toEqual([expected]);
    });

    it("POS-9: the grid is the page's: 6 km between the flat sides, the odd columns half a hex north, 0, 0 on the map's centre", () => {
        expect(hexCentre(hex(0, 0))).toEqual({ east: 0, north: 0 });
        expect(hexCentre(hex(0, -1))).toEqual({ east: 0, north: -6000 });
        expect(hexCentre(hex(1, 0)).north).toBe(3000);
        expect(hexCentre(hex(-1, 0)).north).toBe(3000);
        // The page keeps its own copy of the hex, in km: it cannot import src/map, outside the page's build.
        expect(hexKm * 1000).toBe(hexWidth);

        for (let column = -4; column <= 4; column++) {
            for (let row = -3; row <= 3; row++) {
                const [engine, page] = [hexCentre(hex(column, row)), pageHexCentre(column, row, hexKm)];
                expect(engine.east / 1000).toBeCloseTo(page.x, 9);
                expect(engine.north / 1000).toBeCloseTo(page.y, 9);
            }
        }
    });

    it("POS-9: two points paint the row between their hexes, a hex for each step, in order; the same hex twice is one", () => {
        expect(paintedHexes([km(0, 0), km(0, 18)])).toEqual([hex(0, 0), hex(0, 1), hex(0, 2), hex(0, 3)]);
        expect(paintedHexes([km(0, 0), km(15.6, 1)])).toEqual([hex(0, 0), hex(1, 0), hex(2, 0), hex(3, 0)]);
        expect(paintedHexes([km(0, 18), km(0, 0)])).toEqual([hex(0, 3), hex(0, 2), hex(0, 1), hex(0, 0)]);
        expect(paintedHexes([km(1, 1), km(-1, -1)])).toEqual([hex(0, 0)]);
    });

    it("POS-9: three or more points paint the hexes whose centre is inside their outline, of any shape, by column and row", () => {
        // A square of 12 by 14 km round the centre: the hex there and the six around it.
        expect(paintedHexes([km(-6, 7), km(6, 7), km(6, -7), km(-6, -7)])).toEqual([hex(-1, -1), hex(-1, 0), hex(0, -1), hex(0, 0), hex(0, 1), hex(1, -1), hex(1, 0)]);
        // An L: the corner north-east of it is left out, as no centre there is inside.
        const shape = paintedHexes([km(-1, -1), km(17, -1), km(17, 5), km(5, 5), km(5, 20), km(-1, 20)]);
        expect(shape).toContainEqual(hex(0, 3));
        expect(shape).toContainEqual(hex(3, 0));
        expect(shape).not.toContainEqual(hex(3, 3));
        expect(shape).toEqual(sorted(shape));
        // An outline round no centre paints nothing: write refuses it.
        expect(paintedHexes([km(1, 1), km(1.5, 1), km(1.2, 1.4)])).toEqual([]);
    });

    it("POS-9, laws: a point is in the hex nearest it; a hex's centre is in that hex", async () => {
        const point = fc.record({ east: fc.double({ min: -500_000, max: 500_000, noNaN: true }), north: fc.double({ min: -500_000, max: 500_000, noNaN: true }) });
        await fc.assert(fc.property(point, (at) => {
            const found = hexOf(at);
            const nearest = gap(hexCentre(found), at);

            for (let column = found.column - 2; column <= found.column + 2; column++) {
                for (let row = found.row - 2; row <= found.row + 2; row++) {
                    expect(gap(hexCentre(hex(column, row)), at)).toBeGreaterThanOrEqual(nearest - 1e-6);
                }
            }

            expect(nearest).toBeLessThanOrEqual(6000 / Math.sqrt(3) + 1e-6);
        }));
        await fc.assert(fc.property(fc.integer({ min: -300, max: 300 }), fc.integer({ min: -300, max: 300 }), (column, row) => {
            expect(hexOf(hexCentre(hex(column, row)))).toEqual(hex(column, row));
        }));
    });

    it("POS-9, laws: a row goes from the first point's hex to the last one's, a hex a step, each beside the one before", async () => {
        const point = fc.record({ east: fc.integer({ min: -200_000, max: 200_000 }), north: fc.integer({ min: -200_000, max: 200_000 }) });
        await fc.assert(fc.property(point, point, (from, to) => {
            const row = hexRow(from, to);
            expect(row[0]).toEqual(hexOf(from));
            expect(row.at(-1)).toEqual(hexOf(to));
            expect(row).toHaveLength(hexSteps(hexOf(from), hexOf(to)) + 1);
            row.slice(1).forEach((next, index) => expect(gap(hexCentre(next), hexCentre(row[index]))).toBeCloseTo(6000, 3));
        }));
    });

    it("POS-9, laws: an outline holds every hex whose centre is inside it and no other", async () => {
        // Rectangles, whose inside is plain to say: a centre on a side counts on the west and south ones, so that two outlines sharing a side share no hex.
        const rectangle = fc.record({
            west: fc.integer({ min: -60_000, max: 60_000 }),
            south: fc.integer({ min: -60_000, max: 60_000 }),
            width: fc.integer({ min: 1, max: 50_000 }),
            height: fc.integer({ min: 1, max: 50_000 }),
        });
        await fc.assert(fc.property(rectangle, ({ west, south, width, height }) => {
            const outline = [{ east: west, north: south }, { east: west + width, north: south }, { east: west + width, north: south + height }, { east: west, north: south + height }];
            const expected: Hex[] = [];

            for (let column = -20; column <= 25; column++) {
                for (let row = -20; row <= 25; row++) {
                    const centre = hexCentre(hex(column, row));
                    const inside = centre.east >= west && centre.east < west + width && centre.north >= south && centre.north < south + height;

                    if (inside) {
                        expected.push(hex(column, row));
                    }
                }
            }

            expect(paintedHexes(outline)).toEqual(expected);
        }));
    });
});

let folder: string;
let context: Context;

// Porto at the map's centre, the Faro 20 km west of it; Ettore at Porto.
beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await runCommandLine(["init", "--name", "Costa", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("write", "Porto", "--type", "place", "--set", "kind=port", "--add", "contains=[[Ettore]]");
    await ok("write", "Faro", "--type", "place", "--set", "kind=tower", "--set", "position=20 km W of [[Porto]]");
});

afterEach(() => removeFolder(folder));

function rpg(...args: string[])
{
    return runCommandLine(args, context);
}

async function ok(...args: string[]): Promise<string>
{
    const result = await rpg(...args);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function refused(...args: string[]): Promise<string>
{
    const result = await rpg(...args);
    expect(result.exitCode, result.output).toBe(1);
    return result.output;
}

function page(path: string): string
{
    return readFileSync(join(folder, "world", path), "utf8");
}

describe("hexes written and shown (POS-9)", () => {
    it("POS-9: write takes positions and relations and writes coordinates, a line at a time; says how many hexes the place paints; reminds a biome", async () => {
        const written = await ok("write", "Mare", "--type", "place", "--add", "hexes=3 km W, 7 km N to 15 km W, 7 km N to 15 km W, 7 km S to 3 km W, 7 km S");
        expect(written).toContain("Mare paints 5 hexes of the map's 6 km grid.");
        expect(written).toContain("For the map, give Mare's environment a biome");
        expect(written).not.toContain("a kind");
        expect(await ok("write", "Mare", "--add", "hexes=1 km W of [[Faro]] to 13 km NW of [[Faro]]", "--add", "environment=biome: water")).toContain("Mare paints 8 hexes of the map's 6 km grid.");
        expect(page("places/Mare.md")).toContain(
            "hexes:\n  - 3 km W, 7 km N to 15 km W, 7 km N to 15 km W, 7 km S to 3 km W, 7 km S\n  - 21 km W, 0 km N to 29.192 km W, 9.192 km N\n",
        );
        // A line taken away as it was given, a relation too.
        expect(await ok("write", "Mare", "--remove", "hexes=1 km W of [[Faro]] to 13 km NW of [[Faro]]")).toContain("Mare paints 5 hexes");
        expect(await ok("write", "Mare", "--unset", "hexes")).toContain("Mare paints no hexes now: the map draws its circle, if it has a radius.");
        // A link with "to" in its name is one point.
        await ok("write", "Strada to Roma", "--type", "place", "--set", "position=30 km N of [[Porto]]");
        expect(await ok("write", "Mare", "--set", "hexes=5 km E of [[Strada to Roma]]")).toContain("Mare paints 1 hex of");
        expect(page("places/Mare.md")).toContain("hexes:\n  - 5 km E, 30 km N\n");
    });

    it("POS-9: write refuses a line it cannot read, too wide, round no hex's centre, or from a place with no position, saying how to write it", async () => {
        const how = 'A line is one point, which paints its hex of the map\'s 6 km grid; two, as "A to B", the row of hexes from one to the other;';
        expect(await refused("write", "Mare", "--type", "place", "--add", "hexes=da qui al largo")).toContain(`In the hexes line "da qui al largo": "da qui al largo" is not a position`);
        expect(await refused("write", "Mare", "--type", "place", "--add", "hexes=da qui al largo")).toContain(how);
        expect(await refused("write", "Mare", "--type", "place", "--add", "hexes=3 km W, 4 km N to 900 km W, 4 km N")).toBe(
            'The hexes line "3 km W, 4 km N to 900 km W, 4 km N" is wider than 600 km: a length is surely wrong. Paint a larger land or sea in several lines, each no wider. Nothing changed.',
        );
        expect(await refused("write", "Mare", "--type", "place", "--add", "hexes=1 km W, 1 km N to 1.5 km W, 1 km N to 1.2 km W, 1.4 km N")).toContain(
            "closes an outline around no hex's centre, smaller than a hex of 6 km: paint its hex with one point. Nothing changed.",
        );
        await ok("write", "Isola", "--type", "place");
        expect(await refused("write", "Mare", "--type", "place", "--add", "hexes=3 km N of [[Isola]]")).toContain("Isola has no position yet");
        expect(page("places/Faro.md")).not.toContain("hexes");
        expect(() => page("places/Mare.md")).toThrow();
    });

    it("POS-9: validate says a line written by hand that does not read, which the map leaves out", async () => {
        await ok("write", "Mare", "--type", "place", "--add", "hexes=3 km W, 7 km N to 15 km W, 7 km N to 15 km W, 7 km S to 3 km W, 7 km S", "--add", "environment=biome: water");
        await ok("write", "Ettore", "--add", "knows=[[Mare]]");
        const path = join(folder, "world", "places", "Mare.md");
        writeFileSync(path, readFileSync(path, "utf8").replace("hexes:\n", "hexes:\n  - 20 km W of [[Porto]]\n"));
        expect(await ok("validate")).toContain('"hexes" does not read at "20 km W of [[Porto]]"');
        const map = JSON.parse(await ok("view", "--map", "--json"));
        expect(map.places.find((place: { name: string; }) => place.name === "Mare").hexes).toHaveLength(5);
    });

    it("POS-9, VIEW-7: the map gives a known region's hexes with its biome, a region without a point among them; one unknown, never; a circle stays a circle", async () => {
        await ok("write", "Mare", "--type", "place", "--add", "hexes=3 km W, 7 km N to 15 km W, 7 km N to 15 km W, 7 km S to 3 km W, 7 km S", "--add", "environment=biome: water");
        await ok("write", "Scoglio", "--type", "place", "--add", "hexes=6 km W, 0 km N", "--add", "environment=biome: hills");
        await ok("write", "Colli", "--type", "place", "--set", "position=10 km E of [[Porto]]", "--set", "radius=4 km", "--add", "environment=biome: hills");
        await ok("write", "Ettore", "--add", "knows=[[Mare]]", "--add", "knows=[[Colli]]");
        const map = JSON.parse(await ok("view", "--map", "--json"));
        expect(map.places.find((place: { name: string; }) => place.name === "Mare")).toEqual({
            name: "Mare",
            within: [],
            biome: "water",
            hexes: [{ column: -2, row: -1 }, { column: -2, row: 0 }, { column: -2, row: 1 }, { column: -1, row: -1 }, { column: -1, row: 0 }],
        });
        expect(map.places.find((place: { name: string; }) => place.name === "Colli")).not.toHaveProperty("hexes");
        expect(JSON.stringify(map)).not.toContain("Scoglio");
        expect(await ok("view", "--map")).toContain("Regions: Colli (hills), Mare (water).");
    });
});

describe("travel through painted regions (POS-6, D-637)", () => {
    it("POS-6, TRV-12: a forest painted without a radius slows the march across it, by the length of the line through its hexes", async () => {
        await ok("advance", "--to", "day 3, 08:00");
        const open = await ok("travel", "Faro", "--across");
        expect(open).toContain("20 km through the open (20 km); 4h 27m of travel.");
        await ok("move", "Ettore", "--to", "Porto");
        await ok("write", "Bosco", "--type", "place", "--add", "hexes=6 km W, 7 km N to 15 km W, 7 km N to 15 km W, 7 km S to 6 km W, 7 km S", "--add", "environment=terrain: difficult");
        expect(await ok("travel", "Faro", "--across")).toContain("20 km through the open (7 km), Bosco (6.8 km), the open (6.3 km); 5h 57m of travel.");
    });

    it("POS-6, TRV-13: an island painted in a painted sea gives the island's terrain, the smaller by its hexes; the sea's all around it", async () => {
        await ok("advance", "--to", "day 3, 08:00");
        await ok("write", "Mare", "--type", "place", "--add", "hexes=3 km W, 10 km N to 40 km W, 10 km N to 40 km W, 10 km S to 3 km W, 10 km S", "--add", "environment=biome: water");
        await ok("write", "Isola", "--type", "place", "--add", "hexes=20.78 km W, 0 km N", "--add", "environment=terrain: difficult");
        expect(await ok("travel", "--toward", "W", "--distance", "20.5 km")).toContain("In Isola, terrain difficult.");
        expect(await ok("travel", "--toward", "N", "--distance", "6 km")).toContain("In Mare.");
    });
});

describe("a town on painted hexes (POS-6, POS-9, CIT-1, CIT-3)", () => {
    // Porto, a town, on the hex the sea paints; the party in it.
    async function portoOnTheSea(radius = "1 km"): Promise<void>
    {
        await ok("advance", "--to", "day 3, 08:00");
        await ok("write", "Porto", "--set", "kind=city", "--set", `radius=${radius}`, "--add", "environment=fabric: dense");
        await ok("write", "Mare", "--type", "place", "--add", "hexes=0 km E, 0 km N", "--add", "environment=biome: water");
    }

    it("POS-6, POS-9: inside a town's circle the town is the ground, though a hex painted over it is smaller; past its circle the painted hex is", async () => {
        // A town of 5 km, 78 km², over a sea of one hex, 31 km²; hills painted 10 km north, past its edge.
        await portoOnTheSea("5 km");
        await ok("write", "Colli", "--type", "place", "--add", "hexes=0 km E, 12 km N", "--add", "environment=terrain: difficult");
        expect(await ok("travel", "--toward", "E", "--distance", "2 km")).toContain("In Porto.");
        expect(await ok("write", "Campo", "--type", "place", "--here")).toContain("in Porto;");
        await ok("move", "Ettore", "--to", "Porto");
        expect(await ok("travel", "--toward", "N", "--distance", "10 km")).toContain("In Colli, terrain difficult.");
    });

    it("POS-9, CIT-3: a place written in the town on a hex painted water is valid; write asks its shore, which near asks too, and then takes", async () => {
        await portoOnTheSea();
        const hint = 'Write its shore beside Porto: give Mare a circle there, such as write Mare, set position="1.3 km W of [[Porto]]", radius=500 m; '
            + 'or a region of its own with biome water, such as write "<the shore>", type place, set position="1.3 km W of [[Porto]]", radius=500 m, add environment="biome: water". '
            + "A place near [[Mare]] then stands on its bank.";
        expect(await ok("write", "Molo", "--type", "place", "--set", "kind=port", "--in", "Porto")).toContain(
            `Porto has no shore on its map, so Molo stands among its houses: Mare is painted around it, in hexes of 6 km. ${hint}`,
        );
        expect(await refused("write", "Banchina", "--type", "place", "--in", "Porto", "--set", "position=near [[Mare]]")).toBe(
            `Mare is painted in hexes of 6 km, with no point beside Porto: near takes a place with one. ${hint} Nothing changed.`,
        );
        await ok("write", "Mare", "--set", "position=1.3 km W of [[Porto]]", "--set", "radius=500 m");
        expect(await ok("write", "Banchina", "--type", "place", "--in", "Porto", "--set", "position=near [[Mare]]")).not.toContain("has no");
    });
});

describe("the page's hexes (POS-9)", () => {
    it("POS-9: the engine and the page find the same hex for a point on a side or a corner, where two or three centres are as near", () => {
        const corner = 6000 / Math.sqrt(3);

        for (let column = -30; column <= 30; column++) {
            for (let row = -30; row <= 30; row++) {
                const centre = hexCentre(hex(column, row));
                const sides = [hex(column + 1, row), hex(column, row + 1), hex(column + 1, row - 1)].map(hexCentre).map((other) => ({ east: (centre.east + other.east) / 2, north: (centre.north + other.north) / 2 }));
                const corners = [0, 1, 2, 3, 4, 5].map((index) => ({ east: centre.east + corner * Math.cos(Math.PI / 3 * index), north: centre.north + corner * Math.sin(Math.PI / 3 * index) }));

                for (const point of [...sides, ...corners]) {
                    expect(hexOf(point)).toEqual(pageHexOf({ x: point.east / 1000, y: point.north / 1000 }, hexKm));
                }
            }
        }
    });
});

describe("what the second review of the towns found (POS-9, REV-3, REV-4, CIT-3)", () => {
    it("REV-3, REV-4: a region painted on the map shows there by its hexes: reveal never says it has no position; what it holds without a point it says", async () => {
        await ok("write", "Mare", "--type", "place", "--add", "hexes=3 km W, 7 km N to 15 km W, 7 km N to 15 km W, 7 km S to 3 km W, 7 km S", "--add", "environment=biome: water");
        await ok("write", "Scoglio", "--type", "place", "--in", "Mare");
        expect(await ok("reveal", "Mare", "--map")).toBe("Ettore now knows from the map of Mare: 1 region. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it.");
        await ok("write", "Lago", "--type", "place", "--add", "hexes=30 km E, 0 km N", "--add", "environment=biome: water");
        await ok("write", "Isolotto", "--type", "place", "--in", "Lago");
        expect(await ok("reveal", "Lago", "Isolotto")).toBe(
            'Ettore now knows Lago, Isolotto. Isolotto has no position, so the map does not show it yet: give one from a place that has one, such as write Isolotto, set position="12 km NE of [[Porto]]". Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it.',
        );
    });

    it("POS-9, CIT-3: the shore asked of a town looks toward the nearest painted hex but its own, which is land", async () => {
        await ok("write", "Porto", "--set", "kind=city", "--set", "radius=1 km", "--add", "environment=fabric: dense");
        await ok("write", "Mare", "--type", "place", "--add", "hexes=0 km E, 0 km N", "--add", "hexes=6 km E, 1 km N", "--add", "environment=biome: water");
        expect(await refused("write", "Banchina", "--type", "place", "--in", "Porto", "--set", "position=near [[Mare]]")).toContain(
            'give Mare a circle there, such as write Mare, set position="1.3 km east-north-east of [[Porto]]", radius=500 m;',
        );
    });
});
