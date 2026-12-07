// A town as a master prepares it (MECCANICHE, CIT-1, CIT-3, CIT-6): the cases of the playtest in Marenza, where the engine led the master astray. The quarter's
// point, the notes of write, the reasons of its refusals, and what move says on the way.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { write } from "../src/commands/write/write.ts";
import type { Context } from "../src/core/context.ts";
import { distanceBetween, overlapArea, quarterPoint, quarterRings } from "../src/map/index.ts";
import { loadWorld, readPosition } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Porto delle Nebbie", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Livia", "--type", "character", "--set", "role=pc");
    await ok("advance", "--to", "day 1, 18:00");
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
    expect(result.exitCode, result.output).not.toBe(0);
    return result.output;
}

/** A page's point, in metres; undefined without a position of its own. */
function pointOf(name: string): { east: number; north: number; } | undefined
{
    const page = loadWorld(folder).pages.find((one) => one.name === name);
    return readPosition(page?.fields.position);
}

/** Marenza, a town 1 km across at the map's centre, built dense on plains. */
async function marenza(): Promise<void>
{
    await ok("write", "Marenza", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
}

describe("CIT-1: what write says of a town's fabric", () => {
    it("a fabric the map does not draw is said once, with those it draws; once, when a region becomes a town, what its map is made of", async () => {
        const said = await ok("write", "Marenza", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: città portuale");
        expect(said).toContain("fabric: città portuale is not one the map draws: it stays written, and the map draws it plain. It draws dense, sparse, market, docks, industrial, park, ruins, slum.");
        expect(said).toContain("Marenza is a town now; its map holds only what you write, as it matters. Quarters: regions in it with a radius and a fabric");
        expect(said).toContain("Water: a region with biome: water, or a way of kind river or canal. Gates: places of kind gate");
        // Written again, neither comes back; a fabric the map draws says nothing, nor does a quarter, which is in a town already.
        const again = await ok("write", "Marenza", "--add", "environment=biome: plains");
        expect(again).not.toContain("is not one the map draws");
        expect(again).not.toContain("is a town now");
        expect(await ok("write", "Porto", "--type", "place", "--set", "radius=300 m", "--add", "environment=fabric: docks", "--in", "Marenza")).not.toMatch(/map draws|town now/);
    });

    it("write's description shows a town and a quarter each written at once, as the note of a new town points to", () => {
        expect(write.description).toContain(
            'A town is written at once, such as set kind=city, radius=1 km, add environment=["fabric: dense", "biome: plains"]; a quarter of it with in=Guadoscuro, the parameter that names what holds it, and set radius=300 m, add environment="fabric: docks".',
        );
        expect(write.description).not.toContain("as in [[");
    });

    it("a position written as in [[a place]] is refused with the parameter in and the command", async () => {
        await marenza();
        expect(await refused("write", "Moli", "--type", "place", "--set", "position=in [[Marenza]]", "--set", "radius=300 m")).toBe(
            '"in [[Marenza]]" is not a position: what holds a place is the parameter in, such as write Moli, type place, in [[Marenza]], with no position; in a town the engine chooses its point. Nothing changed.',
        );
    });

    it("a port or a quarter of docks in a town without water: once, how to write the water; never with a bay or a river", async () => {
        await marenza();
        const note = "Marenza has no water on its map, so Molo stands among its houses. If it lies on the sea, a lake or a river, write the water's shore: a region with biome water beside it, such as "
            + 'write "<the sea>", type place, set position="1.3 km W of [[Marenza]]", radius=500 m, add environment="biome: water"; or a way of kind river or canal through it. A place near [[<the water>]] stands on its bank. '
            + "The open sea beyond is painted on the world map with hexes, as write's description shows.";
        expect(await ok("write", "Molo", "--type", "place", "--set", "kind=port", "--in", "Marenza")).toContain(note);
        expect(await ok("write", "Moli", "--type", "place", "--set", "radius=300 m", "--add", "environment=fabric: docks", "--in", "Marenza")).not.toContain("has no water");
        expect(await ok("write", "Molo", "--set", "kind=port")).not.toContain("has no water");
        // With the sea written beside it, a new town of docks says nothing; nor does a town crossed by a river.
        await ok("write", "Mare", "--type", "place", "--set", "position=1.3 km W of [[Marenza]]", "--set", "radius=500 m", "--add", "environment=biome: water");
        await ok("write", "Chioggia", "--type", "place", "--set", "position=5 km N of [[Marenza]]", "--set", "radius=500 m", "--add", "environment=fabric: dense");
        await ok("write", "Fonte", "--type", "place", "--set", "position=5 km N of [[Marenza]]", "--in", "Chioggia");
        await ok("write", "Foce", "--type", "place", "--set", "position=6 km N of [[Marenza]]");
        await ok("write", "Canale", "--type", "place", "--set", "kind=canal", "--set", "stops=[[Fonte]], [[Foce]]");
        expect(await ok("write", "Darsena", "--type", "place", "--set", "radius=100 m", "--add", "environment=fabric: docks", "--in", "Chioggia")).not.toContain("has no water");
        await ok("write", "Lido", "--type", "place", "--set", "position=2.3 km W of [[Marenza]]", "--set", "radius=600 m", "--add", "environment=fabric: sparse");
        expect(await ok("write", "Pontile", "--type", "place", "--set", "kind=port", "--in", "Lido")).not.toContain("has no water");
    });
});

describe("CIT-3: a quarter gets its point", () => {
    beforeEach(marenza);

    it("without a hint, where its circle stays in the town and covers least of its sisters; write says where, in the town", async () => {
        expect(await ok("write", "Quartiere del Porto", "--type", "place", "--set", "radius=400 m", "--in", "Marenza")).toContain("Quartiere del Porto lies in the middle of Marenza.");
        // No point 800 m from the first leaves room for 400 m: the one that covers least, as far out as it fits.
        expect(await ok("write", "Città Alta", "--type", "place", "--set", "radius=400 m", "--in", "Marenza")).toContain(
            "Città Alta lies in the north of Marenza (600 m from its middle), over part of Quartiere del Porto: no point of Marenza leaves them whole.",
        );
        expect(pointOf("Città Alta")).toEqual({ east: 0, north: 600 });
        // A smaller one finds a free point, at the sum of the radii from each.
        expect(await ok("write", "Borgo", "--type", "place", "--set", "radius=150 m", "--in", "Marenza")).toContain("Borgo lies in the north-east of Marenza (600 m from its middle), beside Quartiere del Porto.");
        const borgo = pointOf("Borgo") ?? { east: 0, north: 0 };
        expect(distanceBetween(borgo, { east: 0, north: 0 })).toBeGreaterThanOrEqual(550);
        expect(distanceBetween(borgo, { east: 0, north: 600 })).toBeGreaterThanOrEqual(550);
    });

    it("near a region, as a bay, its circle touching it; on a way, its centre on the way; put in with add contains, as when written in", async () => {
        await ok("write", "Baia", "--type", "place", "--set", "position=1 km W of [[Marenza]]", "--set", "radius=500 m", "--add", "environment=biome: water", "--in", "Marenza");
        expect(await ok("write", "Porto", "--type", "place", "--set", "radius=300 m", "--set", "position=near [[Baia]]", "--in", "Marenza")).toContain(
            "Porto lies in the west of Marenza (199 m from its middle), beside Baia.",
        );
        expect(distanceBetween(pointOf("Porto") ?? { east: 0, north: 0 }, { east: -1000, north: 0 })).toBe(801);
        await ok("write", "Fondaco", "--type", "place", "--set", "position=600 m N of [[Marenza]]", "--in", "Marenza");
        await ok("write", "Pozzo", "--type", "place", "--set", "position=600 m S of [[Marenza]]", "--in", "Marenza");
        await ok("write", "Via Lunga", "--type", "place", "--set", "kind=street", "--set", "stops=[[Fondaco]], [[Pozzo]]");
        await ok("write", "Mercato", "--type", "place", "--set", "radius=100 m", "--set", "position=on [[Via Lunga]]", "--in", "Marenza");
        expect(pointOf("Mercato")?.east).toBe(0);
        await ok("write", "Darsena", "--type", "place", "--set", "radius=200 m");
        expect(await ok("write", "Marenza", "--add", "contains=[[Darsena]]")).toContain("Darsena lies in the");
        expect(pointOf("Darsena")).toBeDefined();
    });

    it("a place that takes a radius later keeps its position, and write says where to move it when it and a sister cover each other's middle (POS-3)", async () => {
        // As in the playtest: two quarters written as places, then given a radius each.
        await ok("write", "Quartiere del Porto", "--type", "place", "--in", "Marenza");
        await ok("write", "Città Alta", "--type", "place", "--in", "Marenza");
        expect(await ok("write", "Quartiere del Porto", "--set", "radius=400 m")).not.toContain("overlap");
        const before = pointOf("Città Alta");
        const said = await ok("write", "Città Alta", "--set", "radius=400 m");
        expect(said).toMatch(
            /Città Alta's circle and Quartiere del Porto's overlap past their middles\. A position stays as written: to move Città Alta where it covers the least of the quarters of Marenza, write Città Alta, set position="(\d+) m ([a-z-]+) of \[\[Marenza\]\]"\./,
        );
        expect(pointOf("Città Alta")).toEqual(before);
        // The command, written, puts it there: no more overlap past the middles, and nothing said at its next write.
        const position = /set position="([^"]+)"/.exec(said)?.[1] ?? "";
        await ok("write", "Città Alta", "--set", `position=${position}`);
        const [porto, alta] = [pointOf("Quartiere del Porto"), pointOf("Città Alta")];
        expect(distanceBetween(porto ?? alta ?? { east: 0, north: 0 }, alta ?? { east: 0, north: 0 })).toBeGreaterThanOrEqual(400);
        expect(await ok("write", "Città Alta", "--set", "kind=square")).not.toContain("overlap");
    });

    it("the candidates of a quarter are the centre and rings by the 16 points of the compass; the first that covers least wins", () => {
        const town = { centre: { east: 0, north: 0 }, radius: 1000 };
        const rings = quarterRings(town, 400);
        expect(rings).toHaveLength(1 + 6 * 16);
        expect(rings.every((point) => distanceBetween(point, town.centre) <= 600 + 1e-9)).toBe(true);
        const sister = { centre: { east: 0, north: 0 }, radius: 400 };
        const point = quarterPoint(rings, 400, { town, sisters: [sister], waters: [], ways: [] });
        expect(distanceBetween(point ?? town.centre, town.centre)).toBeCloseTo(600);
        expect(overlapArea({ centre: { east: 800, north: 0 }, radius: 400 }, sister)).toBe(0);
        expect(overlapArea({ centre: { east: 0, north: 0 }, radius: 100 }, sister)).toBeCloseTo(Math.PI * 100 ** 2);
        // Never with its centre in the water.
        expect(quarterPoint([town.centre], 100, { town, sisters: [], waters: [{ centre: town.centre, radius: 50 }], ways: [] })).toBeUndefined();
    });
});

describe("CIT-3: every refusal of a position says what is true, and the fix", () => {
    beforeEach(async () => {
        await marenza();
        await ok("write", "Porto", "--type", "place", "--set", "position=400 m W of [[Marenza]]", "--set", "radius=400 m", "--in", "Marenza");
        await ok("write", "Alto", "--type", "place", "--set", "position=400 m E of [[Marenza]]", "--set", "radius=400 m", "--in", "Marenza");
        await ok("write", "Molo", "--type", "place", "--set", "position=500 m W of [[Marenza]]", "--in", "Porto");
        await ok("write", "Mercato", "--type", "place", "--set", "position=300 m E of [[Marenza]]", "--in", "Alto");
        await ok("write", "Via del Porto", "--type", "place", "--set", "kind=street", "--set", "stops=[[Molo]], [[Mercato]]");
        await ok("write", "Vallebruna", "--type", "place", "--set", "position=14 km E of [[Marenza]]");
        await ok("write", "Strada del Sale", "--type", "place", "--set", "stops=[[Vallebruna]], 14 km, [[Porta del Sale]]");
        await ok("write", "Porta del Sale", "--type", "place", "--set", "kind=gate", "--set", "position=on [[Strada del Sale]]", "--in", "Alto");
    });

    it("near a place that stands outside the quarter: how far past its edge, and to write the place in the town, which then puts it there", async () => {
        expect(await refused("write", "Bottega", "--type", "place", "--set", "position=near [[Porta del Sale]]", "--in", "Alto")).toBe(
            "No free point near Porta del Sale in Alto: Porta del Sale stands outside Alto, 200 m past its edge. Write Bottega in [[Marenza]] to put it near Porta del Sale. Nothing changed.",
        );
        expect(await ok("write", "Bottega", "--type", "place", "--set", "position=near [[Porta del Sale]]", "--in", "Marenza")).toContain("near Porta del Sale (11 m west)");
    });

    it.each([
        { name: "near a place of another quarter", hint: "near [[Mercato]]", in: "Porto", says: "No free point near Mercato in Porto: Mercato is in Alto. Write Fabbro in [[Alto]] to put it near Mercato" },
        { name: "near a page that does not exist", hint: "near [[Nessuno]]", in: "Porto", says: "No page is called Nessuno: near takes a place with a point on the map of Porto." },
        { name: "a hint that does not read", hint: "near the sea in [[Marenza]]", in: "Porto", says: "is not a position. Write a hint: on [[a way]], beside it" },
        { name: "a corner, for a quarter", hint: "on [[Via del Porto]], [[Strada del Sale]]", in: "Marenza", radius: "100 m", says: "A quarter lies across one way, not at a corner of two" },
        {
            name: "a quarter near a place too far to touch inside the town",
            hint: "near [[Vallebruna]]",
            in: "Marenza",
            radius: "300 m",
            says: "Fabbro, 300 m around its middle, cannot touch Vallebruna and stay inside Marenza out of the water: Vallebruna is 14 km from the middle of Marenza, which is 1 km around.",
        },
        {
            name: "a quarter on a way that passes nowhere it fits",
            hint: "on [[Strada del Sale]]",
            in: "Marenza",
            radius: "300 m",
            says: "Strada del Sale passes nowhere in Marenza where Fabbro's circle, 300 m around its middle, stays inside Marenza out of the water",
        },
        { name: "a way without a line on the map", hint: "on [[Vicolo]]", in: "Porto", says: "Vicolo has no line on this map: two of its stops need a point there." },
    ])("$name", async ({ hint, in: holder, radius, says }) => {
        await ok("write", "Vicolo", "--type", "place", "--set", "stops=[[Cantina]], 100 m, [[Soffitta]]");
        const output = await refused("write", "Fabbro", "--type", "place", "--set", `position=${hint}`, "--in", holder, ...(radius === undefined ? [] : ["--set", `radius=${radius}`]));
        expect(output).toContain(says);
        expect(output).toContain("Nothing changed.");
    });

    it("near a place on ground a sister quarter has: whose, and to write the place there", async () => {
        // Porto grows past the middle: where it and Alto overlap, the ground is the smaller's, Alto's (CIT-8).
        await ok("write", "Porto", "--set", "radius=450 m");
        await ok("write", "Fontana", "--type", "place", "--set", "position=40 m E of [[Marenza]]", "--in", "Marenza");
        expect(await refused("write", "Fabbro", "--type", "place", "--set", "position=near [[Fontana]]", "--in", "Porto")).toBe(
            "No free point near Fontana in Porto: the ground around Fontana is Alto's, as its quarters share the town. Write Fabbro in [[Alto]] to put it near Fontana. Nothing changed.",
        );
        await ok("write", "Pila Nord", "--type", "place", "--set", "position=0.045 km E, 0.3 km N", "--in", "Marenza");
        await ok("write", "Pila Sud", "--type", "place", "--set", "position=0.045 km E, 0.3 km S", "--in", "Marenza");
        await ok("write", "Calle Stretta", "--type", "place", "--set", "kind=alley", "--set", "stops=[[Pila Nord]], [[Pila Sud]]");
        expect(await refused("write", "Fabbro", "--type", "place", "--set", "position=on [[Calle Stretta]]", "--in", "Porto")).toContain(
            "Calle Stretta does not pass through Porto but only on ground other quarters have: put Fabbro on a way that does",
        );
    });

    it("an edge in a direction of the compass, not a hint: the edge as a relation from the town's middle, which then reads", async () => {
        const output = await refused("write", "Porta del Mare", "--type", "place", "--set", "position=on the west edge of [[Marenza]]", "--in", "Marenza");
        expect(output).toContain('The west edge of Marenza is position="900 m west of [[Marenza]]".');
        expect(output).toContain("or a relation: a distance, a direction and a place with a position, such as 300 m NE of [[Marenza]]; or no position, and the engine chooses a point");
        await ok("write", "Porta del Mare", "--type", "place", "--set", "position=900 m west of [[Marenza]]", "--in", "Marenza");
        expect(pointOf("Porta del Mare")).toEqual({ east: -900, north: 0 });
        // A word of the campaign's language that reads as a direction is no direction: "e" is Italian for and.
        expect(await refused("write", "Molo Nuovo", "--type", "place", "--set", "position=near the edge e [[Marenza]]", "--in", "Marenza")).not.toContain("edge of Marenza is");
    });
});

describe("CIT-3, CIT-1: words and towns on the map where they are", () => {
    beforeEach(marenza);

    it("a place told near another only within 150 m; past it, from the middle of its region", async () => {
        await ok("write", "Scoglio", "--type", "place", "--set", "position=1 km W of [[Marenza]]");
        expect(await ok("write", "Piazza", "--type", "place", "--in", "Marenza")).toMatch(/Piazza stands in Marenza \(\d+ m [a-z-]+ of its middle\)\./);
        expect(await ok("write", "Fontana", "--type", "place", "--in", "Marenza")).toMatch(/Fontana stands near Piazza \(\d+ m [a-z-]+\)\./);
    });

    it("a region with a map of its own under the town is not built by the town's fabric: what is written in it gets no point", async () => {
        await ok("write", "Catacombe", "--type", "place", "--set", "map=own", "--set", "position=0 km E, 0 km N", "--set", "radius=500 m", "--in", "Marenza");
        expect(await ok("write", "Ossario", "--type", "place", "--in", "Catacombe")).not.toContain("stands");
        expect(pointOf("Ossario")).toBeUndefined();
        expect(await refused("write", "Cripta", "--type", "place", "--set", "position=near [[Ossario]]", "--in", "Catacombe")).toContain("Catacombe is not in a town, a region with a fabric");
    });
});

describe("CIT-6: what move says in a town", () => {
    beforeEach(async () => {
        await marenza();
        await ok("write", "Locanda", "--type", "place", "--set", "position=400 m W of [[Marenza]]", "--in", "Marenza");
        await ok("write", "Banco", "--type", "place", "--set", "position=400 m E of [[Marenza]]", "--in", "Marenza");
        await ok("move", "Livia", "--to", "Locanda");
    });

    it.each([{ held: "written outside the town" }, { held: "held by the town" }])("POS-4: one right in a way of the town, $held, stands on its line where they came from, on the map and for the next walk", async ({ held }) => {
        await ok("write", "Fontana", "--type", "place", "--set", "position=0.1 km E, 0.05 km N", "--in", "Marenza");
        await ok("write", "Riva", "--type", "place", "--set", "kind=street", "--set", "stops=[[Locanda]], [[Banco]]", ...(held === "held by the town" ? ["--in", "Marenza"] : []));
        await ok("write", "Livia", "--add", "knows=[[Marenza]]", "--add", "knows=[[Fontana]]", "--add", "knows=[[Banco]]");
        await ok("move", "Livia", "--to", "Fontana");
        await ok("move", "Livia", "--to", "Riva");
        // From the Fontana, 100 m east and 50 m north of the middle, to the nearest point of the Riva's line, 100 m east of it.
        expect(await ok("view", "--map")).toContain("- Fontana: 50 m north\n- Banco: 300 m east");
        expect(await ok("move", "Livia", "--to", "Banco")).toContain("Banco is 300 m east of Riva (about 4 minutes on foot), in Marenza");
    });

    it("the events due and the effects that end within the minutes of the walk, and nothing passes", async () => {
        await ok("write", "Incontro al Banco", "--type", "event", "--set", "status=planned", "--set", "date=day 1, 18:10", "--set", "place=[[Banco]]");
        await ok("write", "Ronda", "--type", "event", "--set", "status=planned", "--set", "date=day 1, 18:30");
        await ok("effect", "add", "Livia", "Benedizione", "--for", "5m");
        const said = await ok("move", "Livia", "--to", "Banco");
        expect(said).toContain("Banco is 800 m east of Locanda (about 11 minutes on foot), in Marenza");
        expect(said).toContain("Within those 11 minutes: Incontro al Banco is due at day 1, 18:10; Benedizione on Livia ends at day 1, 18:05. Advance if the way matters.");
        expect(said).not.toContain("Ronda");
        expect(await ok("status")).toContain("day 1, 18:00");
    });

    it("the second walk between the same two places, and once more the fifth, says how to write the way in the town; never when a way joins them", async () => {
        const way = 'write "<its name>", type place, in [[Marenza]], set kind=street, stops=[[';
        const said = [];

        for (const place of ["Banco", "Locanda", "Banco", "Locanda", "Banco", "Locanda"]) {
            said.push((await ok("move", "Livia", "--to", place)).includes(way));
        }

        expect(said).toEqual([false, true, false, false, true, false]);
        expect(await ok("move", "Livia", "--to", "Banco")).not.toContain(way);
        // The words, the second time between Locanda and Pozzo.
        await ok("write", "Pozzo", "--type", "place", "--set", "position=400 m S of [[Marenza]]", "--in", "Marenza");
        await ok("move", "Livia", "--to", "Locanda");
        await ok("move", "Livia", "--to", "Pozzo");
        expect(await ok("move", "Livia", "--to", "Locanda")).toContain(
            'The party has walked between Pozzo and Locanda before: if a street joins them in play, write it, such as write "<its name>", type place, in [[Marenza]], set kind=street, stops=[[Pozzo]], [[Locanda]].',
        );
        await ok("write", "Fondaco", "--type", "place", "--set", "position=400 m N of [[Marenza]]", "--in", "Marenza");
        await ok("write", "Via Nuova", "--type", "place", "--set", "kind=street", "--set", "stops=[[Banco]], [[Fondaco]]");
        await ok("move", "Livia", "--to", "Fondaco");
        expect(await ok("move", "Livia", "--to", "Banco")).not.toContain(way);
    });
});
