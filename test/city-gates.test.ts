// A town and the roads of the world (MECCANICHE, ROA-5, CIT-3, CIT-4, CIT-5, CIT-6, CIT-8, TRV-4): journeys by its gates and nowhere else, out of a town as
// ever; who stands on the edge; the length a gate's road leaves out; the quarters a line goes through; the quickest way in one search on a large world.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { quickestAmong, quickestWay, stretchesOf } from "../src/map/index.ts";
import { loadWorld } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
});

afterEach(() => removeFolder(folder));

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function refused(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(1);
    return result.output;
}

/** A campaign with Ettore in it and a date. */
async function campaign(): Promise<void>
{
    await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("advance", "--to", "day 1, 08:00");
}

/** Vellmar, a town 1 km across at the map's centre, built dense; Rocca 20 km east, joined to the Porta Est by Via Est, 19 km. */
async function town(): Promise<void>
{
    await campaign();
    await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
    await ok("write", "Rocca", "--type", "place", "--set", "position=20 km E of [[Vellmar]]");
    await ok("write", "Porta Est", "--type", "place", "--set", "kind=gate", "--in", "Vellmar");
    await ok("write", "Via Est", "--type", "place", "--set", "stops=[[Rocca]], 19 km, [[Porta Est]]");
}

describe("from where to where (ROA-5, CIT-5)", () => {
    it("ROA-5: out of a town nothing changes: a forest that holds a stop is no way in or out, as before", async () => {
        await campaign();
        await ok("write", "Foresta", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=30 km");
        await ok("write", "Capanno", "--type", "place", "--set", "position=20 km E of [[Foresta]]", "--in", "Foresta");
        await ok("write", "Rocca", "--type", "place", "--set", "position=40 km E of [[Foresta]]");
        await ok("write", "Sentiero", "--type", "place", "--set", "stops=[[Capanno]], 20 km, [[Rocca]]");
        await ok("move", "Ettore", "--to", "Foresta");
        expect(await ok("route", "Rocca")).toContain("No road leaves from where Ettore is: none of Foresta is a stop of a road.");
        expect(await refused("travel", "Rocca")).toContain("No road reaches Ettore");
        await ok("move", "Ettore", "--to", "Rocca");
        expect(await refused("travel", "Foresta")).toContain("No road reaches Foresta");
    });

    it("ROA-5, CIT-5: in a town, a place that is no stop leaves and is reached by its gates; who goes to the town stays at the gate, to a place in it goes in", async () => {
        await town();
        await ok("write", "Locanda", "--type", "place", "--in", "Vellmar");
        await ok("move", "Ettore", "--to", "Locanda");
        expect(await ok("route", "Rocca")).toContain("Porta Est → Rocca, 19 km by Via Est.");
        await ok("move", "Ettore", "--to", "Rocca");
        expect(await ok("travel", "Vellmar")).toContain("now in Porta Est › Vellmar.");
        await ok("move", "Ettore", "--to", "Rocca");
        await ok("advance", "--to", "day 2, 08:00");
        expect(await ok("travel", "Locanda")).toContain("now in Locanda › Vellmar.");
    });

    it("ROA-5: a quarter whose streets do not reach the gate is no dead end: its places leave by the gate", async () => {
        await town();
        await ok("write", "Basso", "--type", "place", "--set", "position=400 m W of [[Vellmar]]", "--set", "radius=300 m", "--in", "Vellmar");
        await ok("write", "Pozzo", "--type", "place", "--set", "position=0.5 km W, 0 km N", "--in", "Basso");
        await ok("write", "Forno", "--type", "place", "--set", "position=0.3 km W, 0 km N", "--in", "Basso");
        await ok("write", "Vicolo", "--type", "place", "--set", "kind=alley", "--set", "stops=[[Pozzo]], [[Forno]]");
        await ok("write", "Bottega", "--type", "place", "--in", "Basso");
        await ok("move", "Ettore", "--to", "Bottega");
        expect(await ok("route", "Rocca")).toContain("Porta Est → Rocca, 19 km by Via Est.");
        // At a stop of a street that leads nowhere, the gates too.
        await ok("move", "Ettore", "--to", "Pozzo");
        expect(await ok("route", "Rocca")).toContain("Porta Est → Rocca, 19 km by Via Est.");
    });
});

describe("the edge, and the lengths a gate's road leaves out (CIT-3, CIT-4, CIT-5)", () => {
    it("CIT-4, CIT-5: a road that leaves out the length to a gate is measured to the point the road gives the gate", async () => {
        await campaign();
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: dense");
        await ok("write", "Rocca", "--type", "place", "--set", "position=20 km E of [[Vellmar]]");
        await ok("write", "Porta Est", "--type", "place", "--set", "kind=gate", "--in", "Vellmar");
        await ok("write", "Via Est", "--type", "place", "--set", "stops=[[Rocca]], [[Porta Est]]");
        expect(await ok("route", "Vellmar", "--from", "Rocca")).toContain("Rocca → Porta Est, 19 km by Via Est.");
    });

    it("CIT-3: only a gate stands on the edge; an inn on a road that leaves stands along it inside the town; on one that does not pass through, refused", async () => {
        await campaign();
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: dense");
        await ok("write", "Rocca", "--type", "place", "--set", "position=20 km E of [[Vellmar]]");
        await ok("write", "Strada del Re", "--type", "place", "--set", "stops=[[Vellmar]], [[Rocca]]");
        const inn = await ok("write", "Locanda", "--type", "place", "--set", "kind=inn", "--set", "position=on [[Strada del Re]]", "--in", "Vellmar");
        expect(inn).toContain("Locanda stands on the");
        expect(inn).not.toContain("edge");
        expect(await ok("write", "Porta Est", "--type", "place", "--set", "kind=gate", "--set", "position=on [[Strada del Re]]", "--in", "Vellmar")).toContain(
            "Porta Est stands on the edge of Vellmar, toward Rocca.",
        );
        await ok("write", "Monte", "--type", "place", "--set", "position=5 km N of [[Rocca]]");
        await ok("write", "Sentiero", "--type", "place", "--set", "stops=[[Rocca]], [[Monte]]");
        expect(await refused("write", "Mulino", "--type", "place", "--set", "position=on [[Sentiero]]", "--in", "Vellmar")).toContain("Sentiero");
    });
});

describe("the quarters a line goes through (CIT-6, CIT-8)", () => {
    it("CIT-6: route names only the quarters the line crosses: the town's own ground is none of them", async () => {
        await campaign();
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: dense");
        await ok("write", "Alto", "--type", "place", "--set", "position=600 m E of [[Vellmar]]", "--set", "radius=200 m", "--in", "Vellmar");
        await ok("write", "Basso", "--type", "place", "--set", "position=600 m N of [[Vellmar]]", "--set", "radius=200 m", "--in", "Vellmar");
        await ok("write", "Fontana", "--type", "place", "--set", "position=600 m W of [[Vellmar]]", "--in", "Vellmar");
        await ok("write", "Torre", "--type", "place", "--set", "position=650 m N of [[Vellmar]]", "--in", "Basso");
        expect(await ok("route", "Torre", "--from", "Fontana")).not.toContain("Alto");
        await ok("write", "Fondaco", "--type", "place", "--set", "position=600 m S of [[Vellmar]]", "--set", "radius=200 m", "--in", "Vellmar");
        await ok("write", "Porto", "--type", "place", "--set", "position=650 m S of [[Vellmar]]", "--in", "Fondaco");
        expect(await ok("route", "Porto", "--from", "Torre")).toContain("Through Basso, Fondaco.");
    });

    it("CIT-8, CIT-3: a quarter inside a sister's circle keeps all of it: a place written there gets a point in it, and the sister's places stand outside it", async () => {
        await campaign();
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: dense");
        await ok("write", "Vecchia", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=400 m", "--in", "Vellmar");
        await ok("write", "Mercato", "--type", "place", "--set", "position=50 m E of [[Vellmar]]", "--set", "radius=100 m", "--in", "Vellmar");
        expect(await ok("write", "Bottega", "--type", "place", "--in", "Mercato")).toContain("Bottega stands");
        const world = loadWorld(folder);

        const at = (name: string): { east: number; north: number; } => {
            const [east, north] = String(world.pages.find((page) => page.name === name)?.fields.position).split(",").map((part) => Number.parseFloat(part) * (/[WS]/.test(part) ? -1000 : 1000));
            return { east, north };
        };

        expect(Math.hypot(at("Bottega").east - 50, at("Bottega").north)).toBeLessThanOrEqual(100);
        await ok("write", "Pozzo", "--type", "place", "--in", "Vecchia");
        const pozzo = loadWorld(folder).pages.find((page) => page.name === "Pozzo")?.fields.position;
        const [east, north] = String(pozzo).split(",").map((part) => Number.parseFloat(part) * (/[WS]/.test(part) ? -1000 : 1000));
        // The Vecchia's middle is the Mercato's: its place stands out of it.
        expect(Math.hypot(east - 50, north)).toBeGreaterThan(100);
        expect(Math.hypot(east, north)).toBeLessThanOrEqual(400);
    });
});

describe("the quickest way on a large world (TRV-4, ROA-5)", () => {
    // The reviewer's world: thirty roads of ten stretches in a chain, w0 to w300, and forty streets of five stops behind w300, as a town behind its gate.
    const stretches = [
        ...Array.from({ length: 30 }, (_, road) => {
            const names = Array.from({ length: 11 }, (_, index) => `w${road * 10 + index}`);
            return stretchesOf(`road${road}`, names, names.slice(1).map(() => 5000));
        }).flat(),
        ...Array.from({ length: 40 }, (_, street) => {
            const names = ["w300", ...Array.from({ length: 5 }, (_, index) => `t${street * 5 + index}`)];
            return stretchesOf(`street${street}`, names, names.slice(1).map(() => 100));
        }).flat(),
    ];
    const goals = [...Array.from({ length: 200 }, (_, index) => `t${index}`), "w300"];

    it("TRV-4, ROA-5: one search from several starts to 201 stops ends at the first reached, the one the searches one by one find quickest", () => {
        const started = performance.now();
        const found = quickestAmong(stretches, [{ stop: "w0" }, { stop: "w5" }], goals, () => 75);
        expect(performance.now() - started).toBeLessThan(200);
        expect(found).toMatchObject({ goal: "w300", start: 1, length: 295 * 5000 });
        const one = quickestWay(stretches, { stop: "w5" }, "w300", () => 75);
        expect(found?.minutes).toBeCloseTo(one?.minutes ?? 0, 9);
    });

    it("TRV-4: as quick and as long from two starts, the first by the order of the stretches", () => {
        const twins = [...stretchesOf("Nord", ["A", "C"], [5000]), ...stretchesOf("Sud", ["B", "C"], [5000])];
        expect(quickestAmong(twins, [{ stop: "B" }, { stop: "A" }], ["C"], () => 50)).toMatchObject({ start: 1, goal: "C" });
        expect(quickestAmong(twins, [{ stop: "A" }], ["Z"], () => 50)).toBeUndefined();
    });
});
