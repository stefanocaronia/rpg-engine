// What a character knows of a town (MECCANICHE, VIEW-2, CIT-7, REV-4): the ways beside where it has been, with no reveal, and on the map only the stretches
// that pass beside those places; a found map of a place, what it shows and nothing else. The cases of the table, and laws on towns made at random.
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { distanceToLine } from "../src/map/index.ts";
import { loadWorld } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
});

afterEach(() => removeFolder(folder));

async function run(...args: string[]): Promise<{ exitCode: number; output: string; }>
{
    return runCommandLine(args, context);
}

async function ok(...args: string[]): Promise<string>
{
    const result = await run(...args);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function refused(...args: string[]): Promise<string>
{
    const result = await run(...args);
    expect(result.exitCode, result.output).toBe(1);
    return result.output;
}

interface ShownRoad
{
    name: string;
    points: { x: number; y: number; name?: string; km: number; }[];
}

/** The map as the player character knows it. */
async function shownMap(): Promise<{ places: { name: string; }[]; roads: ShownRoad[]; }>
{
    return JSON.parse(await ok("view", "--map", "--json"));
}

/** Whether the player's view knows a page, as a page it does not know gives the same answer as none (VIEW-2). */
async function knowsPage(name: string): Promise<boolean>
{
    return !(await ok("view", name)).includes(`does not know ${name}`);
}

/** What Ettore's knows holds. */
function knowsOf(): string[]
{
    const ettore = loadWorld(folder).pages.find((page) => page.name === "Ettore");
    return Array.isArray(ettore?.fields.knows) ? ettore.fields.knows.map(String) : [];
}

/**
 * Vellmar, a town 1 km across at the map's centre, built dense; the Porto, its quarter 400 m west, and the Alto 400 m east. The Molo 500 m west, the Locanda 85 m
 * north of it with its Sala and its Stalla, which has a point of its own, the Mercato 300 m east, with a secret; Via del Porto from the Molo to the Mercato. The Vicolo, 300 m south, by four corners from west
 * to east, the Pozzo 10 m from its first stretch and the Forno 10 m from its last; the Porta Nord, with no point yet. Strada lunga passes through the town with no stop in it. Ettore at the Locanda.
 */
async function town(): Promise<void>
{
    await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
    await ok("write", "Porto", "--type", "place", "--set", "position=400 m W of [[Vellmar]]", "--set", "radius=400 m", "--in", "Vellmar");
    await ok("write", "Alto", "--type", "place", "--set", "position=400 m E of [[Vellmar]]", "--set", "radius=400 m", "--in", "Vellmar");
    await ok("write", "Molo", "--type", "place", "--set", "position=0.5 km W, 0 km N", "--in", "Porto");
    await ok("write", "Locanda", "--type", "place", "--set", "position=0.5 km W, 0.085 km N", "--in", "Porto");
    await ok("write", "Sala", "--type", "place", "--in", "Locanda");
    await ok("write", "Stalla", "--type", "place", "--set", "position=0.51 km W, 0.09 km N", "--in", "Locanda");
    await ok("write", "Mercato", "--type", "place", "--set", "position=0.3 km E, 0 km N", "--in", "Alto");
    await ok("write", "Mercato#Tesoro", "--secret", "--text", "Sotto il banco.");
    await ok("write", "Via del Porto", "--type", "place", "--set", "kind=street", "--set", "stops=[[Molo]], [[Mercato]]");
    await ok("write", "Angolo", "--type", "place", "--set", "position=0.3 km W, 0.3 km S", "--in", "Porto");
    await ok("write", "Cortile", "--type", "place", "--set", "position=0.1 km W, 0.3 km S", "--in", "Vellmar");
    await ok("write", "Arco", "--type", "place", "--set", "position=0.1 km E, 0.3 km S", "--in", "Vellmar");
    await ok("write", "Torre", "--type", "place", "--set", "position=0.3 km E, 0.3 km S", "--in", "Alto");
    await ok("write", "Vicolo", "--type", "place", "--set", "kind=alley", "--set", "stops=[[Angolo]], [[Cortile]], [[Arco]], [[Torre]]");
    await ok("write", "Pozzo", "--type", "place", "--set", "position=0.2 km W, 0.29 km S", "--in", "Vellmar");
    await ok("write", "Forno", "--type", "place", "--set", "position=0.2 km E, 0.31 km S", "--in", "Vellmar");
    await ok("write", "Porta Nord", "--type", "place", "--set", "kind=gate", "--in", "Vellmar");
    await ok("write", "Rocca", "--type", "place", "--set", "position=10 km W, 0.1 km S");
    await ok("write", "Fiumara", "--type", "place", "--set", "position=8 km E, 0.1 km S");
    await ok("write", "Strada lunga", "--type", "place", "--set", "stops=[[Rocca]], [[Fiumara]]");
    await ok("move", "Ettore", "--to", "Locanda");
}

describe("the ways known by walking (VIEW-2, CIT-7)", () => {
    beforeEach(town);

    it("VIEW-2, CIT-7: a way is known once the character has been at a place beside it, within 20 m, with no reveal and nothing written in knows", async () => {
        expect(await knowsPage("Via del Porto")).toBe(false);
        expect((await shownMap()).roads.map((road) => road.name)).not.toContain("Via del Porto");
        await ok("move", "Ettore", "--to", "Mercato");
        expect(await knowsPage("Via del Porto")).toBe(true);
        expect(knowsOf()).toEqual([]);
        // Its course from the Molo, unknown, a point without a name, to the Mercato.
        expect((await shownMap()).roads.find((road) => road.name === "Via del Porto")?.points).toEqual([{ x: -0.5, y: 0, km: 0 }, { x: 0.3, y: 0, name: "Mercato", km: 0.8 }]);
    });

    it("VIEW-2, CIT-7: where it stands counts, and where it was moved from: the way beside the place it left stays known", async () => {
        await ok("move", "Ettore", "--to", "Molo");
        expect((await shownMap()).roads.map((road) => road.name)).toContain("Via del Porto");
        await ok("move", "Ettore", "--to", "Locanda");
        expect((await shownMap()).roads.map((road) => road.name)).toContain("Via del Porto");
    });

    it("CIT-7, VIEW-7: the map shows only the stretches beside where it has been, each run a piece, its stops unknown as points without a name", async () => {
        await ok("move", "Ettore", "--to", "Pozzo");
        expect((await shownMap()).roads.filter((road) => road.name === "Vicolo").map((road) => road.points)).toEqual([[{ x: -0.3, y: -0.3, km: 0 }, { x: -0.1, y: -0.3, km: 0.2 }]]);
        await ok("move", "Ettore", "--to", "Forno");
        expect((await shownMap()).roads.filter((road) => road.name === "Vicolo").map((road) => road.points)).toEqual([
            [{ x: -0.3, y: -0.3, km: 0 }, { x: -0.1, y: -0.3, km: 0.2 }],
            [{ x: 0.1, y: -0.3, km: 0 }, { x: 0.3, y: -0.3, km: 0.2 }],
        ]);
        const map = JSON.stringify(await shownMap());
        expect(map).not.toMatch(/Angolo|Cortile|Arco|Torre/);
        // Once a stop is known, the stretches between the known ones show as ever (VIEW-7).
        await ok("write", "Ettore", "--add", "knows=[[Angolo]]", "--add", "knows=[[Torre]]");
        expect((await shownMap()).roads.filter((road) => road.name === "Vicolo").map((road) => road.points.length)).toEqual([4]);
    });

    it("CIT-7: a road of the world that only passes through the town, with no stop in it, is no way of the town, known by no walk", async () => {
        await ok("write", "Fontana", "--type", "place", "--set", "position=0 km E, 0.1 km S", "--in", "Vellmar");
        expect(await ok("move", "Ettore", "--to", "Fontana")).toContain("by Strada lunga");
        expect((await shownMap()).roads.map((road) => road.name)).not.toContain("Strada lunga");
        expect(await knowsPage("Strada lunga")).toBe(false);
    });

    it("CIT-7: a road that leaves the town is no way of it: having been at its gate makes it no more known than a road of the world", async () => {
        await ok("write", "Bivio", "--type", "place", "--set", "position=15 km E, 5 km N");
        await ok("write", "Porta Est", "--type", "place", "--set", "kind=gate", "--in", "Vellmar");
        await ok("write", "Strada del Re", "--type", "place", "--set", "stops=[[Porta Est]], 17 km, [[Bivio]]");
        await ok("move", "Ettore", "--to", "Porta Est");
        await ok("move", "Ettore", "--to", "Locanda");
        expect((await shownMap()).roads.map((road) => road.name)).not.toContain("Strada del Re");
        expect(await knowsPage("Strada del Re")).toBe(false);
    });

    it("CIT-7: outside a built region, a road beside where the character has been stays unknown, as before", async () => {
        await ok("write", "Cascina", "--type", "place", "--set", "position=5 km W, 0.1 km S");
        await ok("move", "Ettore", "--to", "Cascina");
        expect((await shownMap()).roads.map((road) => road.name)).not.toContain("Strada lunga");
    });
});

describe("a found map (REV-4)", () => {
    beforeEach(town);

    it("REV-4: reveal with map teaches the place and the regions, ways and places with a point it holds, at every level, told by how many of each", async () => {
        expect(await ok("reveal", "Vellmar", "--map")).toBe(
            "Ettore now knows from the map of Vellmar: 3 regions, 2 ways, 9 places. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it.",
        );
        const knows = knowsOf();
        expect(knows).toEqual(expect.arrayContaining(["[[Vellmar]]", "[[Porto]]", "[[Alto]]", "[[Via del Porto]]", "[[Vicolo]]", "[[Molo]]", "[[Torre]]", "[[Pozzo]]"]));
        expect(knows).toHaveLength(14);
    });

    it.each([
        { name: "a room, inside a place without a radius", unwanted: "[[Sala]]" },
        { name: "a room with a point of its own, inside a place without a radius", unwanted: "[[Stalla]]" },
        { name: "a secret", unwanted: "[[Mercato#Tesoro]]" },
        { name: "a road of the world with no stop inside", unwanted: "[[Strada lunga]]" },
        { name: "a place outside", unwanted: "[[Rocca]]" },
        { name: "a place with no point, as a gate no road has yet", unwanted: "[[Porta Nord]]" },
    ])("REV-4: never $name", async ({ unwanted }) => {
        await ok("reveal", "Vellmar", "--map");
        expect(knowsOf()).not.toContain(unwanted);
    });

    it("REV-4: never a road that leaves the town, nor what lies past its gate, however far it goes", async () => {
        await ok("write", "Rocca", "--set", "position=30 km E of [[Vellmar]]");
        await ok("write", "Bivio", "--type", "place", "--set", "position=15 km E, 5 km N");
        await ok("write", "Porta Est", "--type", "place", "--set", "kind=gate", "--in", "Vellmar");
        await ok("write", "Strada del Re", "--type", "place", "--set", "stops=[[Porta Est]], 17 km, [[Bivio]], 17 km, [[Rocca]]");
        await ok("reveal", "Vellmar", "--map");
        expect(knowsOf()).toContain("[[Porta Est]]");
        expect(knowsOf().filter((link) => /Strada del Re|Bivio|Rocca/.test(link))).toEqual([]);
        expect((await shownMap()).roads.map((road) => road.name)).not.toContain("Strada del Re");
    });

    it("REV-4: never a place on a map of its own, as catacombs under the town, nor what it holds", async () => {
        await ok("write", "Catacombe", "--type", "place", "--set", "map=own", "--set", "position=0 km E, 0 km N", "--set", "radius=500 m", "--in", "Vellmar");
        await ok("write", "Cripta", "--type", "place", "--set", "position=200 m N of [[Catacombe]]", "--in", "Catacombe");
        await ok("reveal", "Vellmar", "--map");
        expect(knowsOf().filter((link) => /Catacombe|Cripta/.test(link))).toEqual([]);
    });

    it.each([
        { place: "Porto", says: "Ettore now knows from the map of Porto: 1 region, 3 places. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it." },
        { place: "Locanda", says: "Ettore now knows from the map of Locanda: 1 place. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it." },
    ])("REV-4: the map of $place shows what it holds through regions alone", async ({ place, says }) => {
        expect(await ok("reveal", place, "--map")).toBe(says);
    });

    it.each([
        { maps: ["Porto"], says: "Nothing new to record. Ettore already knew, from the map of Porto: 1 region, 3 places." },
        { maps: ["Porto", "Locanda"], says: "Nothing new to record. Ettore already knew, from the maps of Porto and Locanda: 1 region, 3 places." },
    ])("REV-4, REV-2: what each knew is skipped, by how many of each, from the maps of $maps", async ({ maps, says }) => {
        await ok("write", "Ettore", "--add", "knows=[[Molo]]");
        expect(await ok("reveal", "Porto", "--map")).toBe(
            "Ettore now knows from the map of Porto: 1 region, 2 places. Ettore already knew, from the map of Porto: 1 place. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it.",
        );
        expect(await ok("reveal", ...maps, "--map")).toBe(says);
    });

    it.each([
        { name: "a secret", page: "Mercato#Tesoro" },
        { name: "a character", page: "Ettore" },
    ])("REV-4: refused for $name, nothing recorded", async ({ page }) => {
        expect(await refused("reveal", page, "--map")).toContain("map reveals what a map of a place shows");
        expect(knowsOf()).toEqual([]);
    });
});

describe("towns walked at random (VIEW-2, CIT-7, REV-4)", () => {
    const metre = fc.integer({ min: -700, max: 700 });
    const spot = fc.record({ east: metre, north: metre }).filter(({ east, north }) => Math.hypot(east, north) < 950);
    // A way's two ends, never at one point: a length left out needs a distance (CIT-4).
    const ends = fc.tuple(spot, spot).filter(([from, to]) => Math.hypot(from.east - to.east, from.north - to.north) >= 10);

    it("VIEW-2, CIT-7: a way of the town is known after, and only after, the character has been at a place within 20 m of it", async () => {
        await fc.assert(
            fc.asyncProperty(ends, fc.array(spot, { minLength: 1, maxLength: 4 }), async ([from, to], walk) => {
                removeFolder(folder);
                folder = makeTempFolder();
                context = testContext(folder);
                await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
                inPlay(folder);
                await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
                await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: dense");
                await ok("write", "Inizio", "--type", "place", "--set", `position=${at(from)}`, "--in", "Vellmar");
                await ok("write", "Fine", "--type", "place", "--set", `position=${at(to)}`, "--in", "Vellmar");
                await ok("write", "Via", "--type", "place", "--set", "kind=street", "--set", "stops=[[Inizio]], [[Fine]]");
                let been = false;
                const line = [from, to];

                for (const [index, step] of walk.entries()) {
                    await ok("write", `Casa ${index}`, "--type", "place", "--set", `position=${at(step)}`, "--in", "Vellmar");
                    await ok("move", "Ettore", "--to", `Casa ${index}`);
                    // To the metre, as positions are written; the edge is left out.
                    const distance = distanceToLine(step, line);

                    if (Math.abs(distance - 20) < 0.01) {
                        return;
                    }

                    been ||= distance <= 20;
                    expect(await knowsPage("Via")).toBe(been);
                }
            }),
            { numRuns: 10 },
        );
    }, 120_000);

    it("REV-4: a found map never teaches a secret, nor a room of a place without a radius, nor a place outside", async () => {
        await fc.assert(
            fc.asyncProperty(fc.array(fc.tuple(spot, fc.boolean()), { minLength: 1, maxLength: 5 }), async (places) => {
                removeFolder(folder);
                folder = makeTempFolder();
                context = testContext(folder);
                await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
                inPlay(folder);
                await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
                await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: dense");
                await ok("write", "Fuori", "--type", "place", "--set", "position=5 km N of [[Vellmar]]");

                for (const [index, [point, withRoom]] of places.entries()) {
                    await ok("write", `Casa ${index}`, "--type", "place", "--set", `position=${at(point)}`, "--in", "Vellmar");
                    await ok("write", `Casa ${index}#Segreto`, "--secret", "--text", "Nascosto.");

                    if (withRoom) {
                        await ok("write", `Stanza ${index}`, "--type", "place", "--set", `position=${at(point)}`, "--in", `Casa ${index}`);
                    }
                }

                await ok("reveal", "Vellmar", "--map");
                const knows = knowsOf();
                expect(knows.filter((link) => link.includes("#") || /Stanza|Fuori/.test(link))).toEqual([]);
                expect(knows).toHaveLength(places.length + 1);
            }),
            { numRuns: 10 },
        );
    }, 120_000);
});

/** A position written from the map's centre, to the metre. */
function at(point: { east: number; north: number; }): string
{
    return `${Math.abs(point.east) / 1000} km ${point.east < 0 ? "W" : "E"}, ${Math.abs(point.north) / 1000} km ${point.north < 0 ? "S" : "N"}`;
}
