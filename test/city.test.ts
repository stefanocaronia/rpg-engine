// A town on the world map (MECCANICHE, CIT-1–CIT-6, with ROA-1, ROA-2, ROA-5, ROA-7, POS-4, POS-5, TRV-15, VIEW-7): the cases of the table through the commands,
// a town crossed by every command of the map, and laws on towns made at random.
import * as fc from "fast-check";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { runCommandLine } from "../src/cli/command-line.ts";
import { builtRegionOf, placedPosition, relationText, roadEndOf, roadsOf, wayFor } from "../src/commands/shared/places/index.ts";
import type { Context } from "../src/core/context.ts";
import { distanceBetween, pointFrom } from "../src/map/index.ts";
import { formatPosition, loadWorld, type Page, type World } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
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

/**
 * Vellmar, a town 1 km across around the map's centre, built dense on plains; the Porto, its quarter of docks, 400 m west, with the Molo 500 m west of the
 * centre and the Locanda 85 m north of it; the Alto, 400 m east, with the Mercato 300 m east of the centre. Two gates without a position, stops of the roads
 * of the world: the Porta Ovest toward Rocca, 10 km west, the Porta Est toward Fiumara, 8 km east; Via del Porto, a street without lengths, joins the gates
 * through the Molo and the Mercato. Strada lunga goes round the town. Ettore and Lena at the Locanda.
 */
async function town(): Promise<void>
{
    await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("write", "Lena", "--type", "character", "--set", "role=companion");
    await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
    await ok("write", "Porto", "--type", "place", "--set", "position=400 m W of [[Vellmar]]", "--set", "radius=400 m", "--add", "environment=fabric: docks", "--in", "Vellmar");
    await ok("write", "Alto", "--type", "place", "--set", "position=400 m E of [[Vellmar]]", "--set", "radius=400 m", "--in", "Vellmar");
    await ok("write", "Molo", "--type", "place", "--set", "position=500 m W of [[Vellmar]]", "--in", "Porto");
    await ok("write", "Locanda", "--type", "place", "--set", "position=85 m N of [[Molo]]", "--in", "Porto");
    await ok("write", "Mercato", "--type", "place", "--set", "position=300 m E of [[Vellmar]]", "--in", "Alto");
    await ok("write", "Porta Ovest", "--type", "place", "--set", "kind=gate", "--in", "Vellmar");
    await ok("write", "Porta Est", "--type", "place", "--set", "kind=gate", "--in", "Vellmar");
    await ok("write", "Rocca", "--type", "place", "--set", "position=10 km W of [[Vellmar]]");
    await ok("write", "Fiumara", "--type", "place", "--set", "position=8 km E of [[Vellmar]]");
    await ok("write", "Strada dell'ovest", "--type", "place", "--set", "stops=[[Rocca]], 9 km, [[Porta Ovest]]");
    await ok("write", "Strada dell'est", "--type", "place", "--set", "stops=[[Porta Est]], 7 km, [[Fiumara]]");
    await ok("write", "Strada lunga", "--type", "place", "--set", "stops=[[Rocca]], 25 km, [[Fiumara]]");
    await ok("write", "Via del Porto", "--type", "place", "--set", "kind=street", "--set", "stops=[[Porta Ovest]], [[Molo]], [[Mercato]], [[Porta Est]]");
    await ok("move", "Ettore", "Lena", "--to", "Locanda");
    await ok("advance", "--to", "day 3, 08:00");
}

describe("the fabric (CIT-1)", () => {
    beforeEach(async () => {
        await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        inPlay(folder);
        await ok("write", "Guado", "--type", "place", "--set", "position=0 km E, 0 km N");
    });

    it("CIT-1, POS-7: write reminds a fabric when a region that may be a town comes without one; a forest with its biome hears nothing of it", async () => {
        const fabric = 'If Vellmar is built, a town or a quarter of one, give its environment a fabric too, how it is built, as add environment="fabric: dense": '
            + "dense, sparse, market, docks, industrial, park, ruins, slum; what it holds shares it.";
        const town = await ok("write", "Vellmar", "--type", "place", "--set", "position=2 km N of [[Guado]]", "--set", "radius=1 km");
        expect(town).toContain("give Vellmar's environment a biome");
        expect(town).toContain(fabric);
        expect(await ok("write", "Selva", "--type", "place", "--set", "position=9 km S of [[Guado]]", "--set", "radius=5 km", "--add", "environment=biome: forest")).not.toContain("fabric");
        // A town by its kind, with a biome already: the fabric alone.
        const village = await ok("write", "Borgo", "--type", "place", "--set", "kind=village", "--set", "position=6 km E of [[Guado]]", "--set", "radius=300 m", "--add", "environment=biome: hills");
        expect(village).toContain("If Borgo is built");
        expect(village).not.toContain("a biome");
        // A quarter of a built town shares its fabric: nothing to remind.
        await ok("write", "Vellmar", "--add", "environment=fabric: dense");
        expect(await ok("write", "Darsena", "--type", "place", "--set", "position=300 m W of [[Vellmar]]", "--set", "radius=200 m", "--in", "Vellmar")).not.toContain("fabric");
    });

    it("CIT-1: a fabric the map does not draw is written all the same, and validate says nothing of it", async () => {
        await ok("write", "Vellmar", "--type", "place", "--set", "position=2 km N of [[Guado]]", "--set", "radius=1 km", "--set", 'environment=["fabric: canali", "biome: water"]');
        expect(await ok("validate")).not.toContain("canali");
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--add", "knows=[[Vellmar]]");
        await ok("move", "Ettore", "--to", "Guado");
        expect(JSON.parse(await ok("view", "--map", "--json")).places.find((place: { name: string; }) => place.name === "Vellmar")).toMatchObject({ fabric: "canali", biome: "water" });
    });
});

describe("a town on the world map (CIT-2, CIT-4, CIT-5, CIT-6)", () => {
    beforeEach(town);

    it("CIT-5, POS-4: a gate without a position is on the edge of its town, toward the stop outside; the street's lengths left out are the distances", async () => {
        await ok("write", "Ettore", "--add", "knows=[[Porta Ovest]]", "--add", "knows=[[Porta Est]]", "--add", "knows=[[Via del Porto]]", "--add", "knows=[[Mercato]]", "--add", "knows=[[Molo]]");
        const map = JSON.parse(await ok("view", "--map", "--json"));
        const place = (name: string): { x?: number; y?: number; } => map.places.find((one: { name: string; }) => one.name === name);
        expect([place("Porta Ovest"), place("Porta Est")]).toMatchObject([{ x: -1, y: 0 }, { x: 1, y: 0 }]);
        expect(map.roads.find((road: { name: string; }) => road.name === "Via del Porto")).toEqual({
            name: "Via del Porto",
            kind: "street",
            points: [{ name: "Porta Ovest", x: -1, y: 0, km: 0 }, { name: "Molo", x: -0.5, y: 0, km: 0.5 }, { name: "Mercato", x: 0.3, y: 0, km: 0.8 }, { name: "Porta Est", x: 1, y: 0, km: 0.7 }],
        });
        expect(await ok("route", "Mercato", "--from", "Molo")).toContain("Molo → Mercato, 800 m by Via del Porto.");
    });

    it("CIT-5, ROA-5: a journey to the town, or to a place in it, arrives at its quickest gate, the same both ways; from inside, it leaves by the quickest", async () => {
        expect((await ok("route", "Vellmar", "--from", "Rocca")).split("\n")[0]).toBe("Rocca → Porta Ovest, 9 km by Strada dell'ovest.");
        expect(await ok("route", "Rocca", "--from", "Vellmar")).toContain("Porta Ovest → Rocca, 9 km by Strada dell'ovest.");
        expect((await ok("route", "Vellmar", "--from", "Fiumara")).split("\n")[0]).toBe("Fiumara → Porta Est, 7 km by Strada dell'est.");
        // The Locanda is no stop: the town's gates, the quickest, then into it; the Molo, a stop of a way of the town, no longer (ROA-5).
        expect(await ok("route", "Locanda", "--from", "Fiumara")).toContain("Fiumara → Porta Est, 7 km by Strada dell'est, then into Locanda.");
        expect(await ok("route", "Fiumara")).toContain("Porta Est → Fiumara, 7 km by Strada dell'est.");
        expect(await ok("route", "Fiumara", "--from", "Rocca")).toContain("Rocca → Porta Ovest → Molo → Mercato → Porta Est → Fiumara, 18 km by Strada dell'ovest (9 km), Via del Porto (2 km) and Strada dell'est (7 km).");
        // From the Locanda, by the town's gates, to the Mercato inside it: one spot for a journey, the way on foot alone (CIT-6).
        expect(await ok("route", "Mercato", "--from", "Locanda")).not.toContain("By its ways");
        expect(await ok("route", "Vellmar", "--from", "Mercato")).toBe("Mercato and Vellmar are one spot for a journey, in Vellmar: no road to travel, move is enough.");
    });

    it("ROA-5, CIT-5, TRV-7: who arrives by a stop the goal holds stays there, as at a town's gate; into a place that holds no stop of the way, they go in", async () => {
        await ok("move", "Ettore", "Lena", "--to", "Rocca");
        expect(await ok("travel", "Vellmar")).toContain("Arrived at day 3, 10:00: now in Porta Ovest › Vellmar.");
        expect(await ok("show", "Ettore")).toContain("Is in: Porta Ovest › Vellmar");
        await ok("move", "Ettore", "Lena", "--to", "Rocca");
        // The Alto is no stop: by the quickest gate, then into it; the Mercato it holds, a stop of a way of the town, is no gate (ROA-5).
        expect(await ok("travel", "Alto")).toContain("Rocca → Porta Ovest, 9 km by Strada dell'ovest.");
        expect(await ok("show", "Ettore")).toContain("Is in: Alto › Vellmar");
        // The Mercato is a stop: there the way ends, through the town by its way.
        await ok("move", "Ettore", "Lena", "--to", "Rocca");
        expect(await ok("travel", "Mercato")).toContain("Rocca → Porta Ovest → Molo → Mercato, 10.3 km by Strada dell'ovest (9 km) and Via del Porto (1.3 km).");
        await ok("move", "Ettore", "Lena", "--to", "Fiumara");
        expect(await ok("route", "Locanda")).toContain("Fiumara → Porta Est, 7 km by Strada dell'est, then into Locanda.");
        expect(await ok("travel", "Locanda")).toContain("now in Locanda › Porto › Vellmar.");
        // A region without a fabric, a moor with a tower on a road: out of a town the stops it holds are no way in, as ever; to the tower, the way ends there.
        await ok("write", "Brughiera", "--type", "place", "--set", "position=6 km S of [[Fiumara]]", "--set", "radius=3 km", "--add", "environment=biome: moor");
        await ok("write", "Torre", "--type", "place", "--set", "position=4 km S of [[Fiumara]]", "--in", "Brughiera");
        await ok("write", "Sentiero", "--type", "place", "--set", "stops=[[Fiumara]], 5 km, [[Torre]]");
        await ok("move", "Ettore", "Lena", "--to", "Fiumara");
        expect(await ok("route", "Brughiera")).toContain("No road reaches Brughiera");
        expect(await ok("route", "Torre")).toContain("Fiumara → Torre, 5 km by Sentiero.");
    });

    it("POS-4, CIT-5: only a town's edge takes a stop: a gate in a quarter is on the town's edge, a stop in a moor stays where its region is", async () => {
        await ok("write", "Porta del Mare", "--type", "place", "--set", "kind=gate", "--in", "Porto");
        await ok("write", "Faro", "--type", "place", "--set", "position=2 km S of [[Vellmar]]");
        await ok("write", "Strada del faro", "--type", "place", "--set", "stops=[[Porta del Mare]], 1.2 km, [[Faro]]");
        await ok("write", "Brughiera", "--type", "place", "--set", "position=6 km S of [[Fiumara]]", "--set", "radius=3 km", "--add", "environment=biome: moor");
        await ok("write", "Guado", "--type", "place", "--in", "Brughiera");
        await ok("write", "Pista", "--type", "place", "--set", "stops=[[Fiumara]], 5 km, [[Guado]]");
        await ok("write", "Ettore", "--add", "knows=[[Porta del Mare]]", "--add", "knows=[[Guado]]", "--add", "knows=[[Brughiera]]");
        const places = JSON.parse(await ok("view", "--map", "--json")).places as { name: string; x?: number; y?: number; within: string[]; }[];
        expect(places.find((place) => place.name === "Porta del Mare")).toMatchObject({ x: 0, y: -1 });
        expect(places.find((place) => place.name === "Guado")).toEqual({ name: "Guado", within: ["Brughiera"] });
    });

    it("CIT-4: a length left out between stops without a position is refused, with the fix; one that a position written later leaves unmeasured is said by write and validate", async () => {
        expect(await refused("write", "Vicolo", "--type", "place", "--set", "stops=[[Molo]], [[Faro]]")).toBe(
            "Vicolo leaves out the length from Molo to Faro, but Faro has no page yet, nor a position: a length left out is the distance between two stops with a position. "
                + "Write it, such as [[Molo]], 300 m, [[Faro]], or give them positions first. Nothing changed.",
        );
        await ok("write", "Faro", "--type", "place");
        expect(await refused("write", "Vicolo", "--type", "place", "--set", "stops=[[Molo]], [[Faro]]")).toContain("but Faro has no position:");
        await ok("write", "Banco", "--type", "place", "--set", "position=120 m S of [[Molo]]", "--in", "Porto");
        await ok("write", "Vicolo", "--type", "place", "--set", "kind=alley", "--set", "stops=[[Molo]], [[Banco]]");
        expect(await ok("route", "Banco", "--from", "Molo")).toContain("Molo → Banco, 120 m by Vicolo.");
        expect(await ok("write", "Banco", "--unset", "position")).toContain("Vicolo leaves out the length from Molo to Banco, but Banco has no position: the stretch leads nowhere. Fix: write Vicolo,");
        expect(await ok("validate")).toContain("Vicolo leaves out the length from Molo to Banco, but Banco has no position");
    });

    it("ROA-2, ROA-7, CIT-4: a town's kinds of way are the engine's own, travelled as roads; a kind nobody knows is still said by validate", async () => {
        await ok("write", "Scalinata", "--type", "place", "--set", "kind=stairs", "--set", "stops=[[Molo]], 90 m, [[Locanda]]");
        await ok("write", "Corso", "--type", "place", "--set", "kind=Avenue", "--set", "stops=[[Mercato]], [[Vellmar]]");
        await ok("write", "Viale", "--type", "place", "--set", "kind=boulevard", "--set", "stops=[[Mercato]], 700 m, [[Porta Est]]");
        // The passages between levels the page draws are the engine's own too (LVL-3).
        await ok("write", "Botola", "--type", "place", "--set", "kind=trapdoor", "--set", "stops=[[Mercato]], 3 m, [[Vellmar]]");
        await ok("write", "Pioli", "--type", "place", "--set", "kind=ladder", "--set", "stops=[[Mercato]], 3 m, [[Vellmar]]");
        const problems = await ok("validate");
        expect(problems).not.toMatch(/Via del Porto has kind|Scalinata has kind|Corso has kind|Botola has kind|Pioli has kind/);
        expect(problems).toContain("Viale has kind boulevard, which the game system does not know: it is travelled as a road.");
        expect(await ok("route", "Locanda", "--from", "Molo")).toContain("Molo → Locanda, 90 m by Scalinata.");
    });

    it("CIT-6, TRV-15: move inside one built region says how far, never travel; out of the town to a stop, travel as before", async () => {
        const inside = await ok("move", "Ettore", "Lena", "--to", "Mercato");
        expect(inside).not.toContain("joined by roads");
        expect(inside).toContain("Mercato is 805 m east of Locanda (about 11 minutes on foot), in Alto, by Strada lunga and Via del Porto.");
        // Into a quarter, an area: no point to measure to.
        expect(await ok("move", "Ettore", "Lena", "--to", "Porto")).not.toMatch(/joined by roads| of Mercato, in Vellmar/);
        expect(await ok("move", "Ettore", "Lena", "--to", "Rocca")).toContain("Vellmar and Rocca are joined by roads: a journey goes with travel");
    });

    it("CIT-2, POS-5: a road shorter than the straight line is said only past a few metres; positions are written to the metre", async () => {
        await ok("write", "Banco", "--type", "place", "--set", "position=85 m E of [[Molo]]", "--in", "Porto");
        expect(await ok("show", "Banco")).toContain("position: 0.415 km W, 0 km N");
        expect(await ok("write", "Calle", "--type", "place", "--set", "stops=[[Molo]], 80 m, [[Banco]]")).not.toContain("shorter");
        expect(await ok("write", "Calle", "--set", "stops=[[Molo]], 60 m, [[Banco]]")).toContain("Calle is 60 m from Molo to Banco, shorter than the 85 m between them in a straight line");
        expect(await ok("validate")).toContain("Calle is 60 m from Molo to Banco, shorter than the 85 m between them");
        // A long road of the world, as before: 1% of 18 km, 180 m, is no fault; more is.
        expect(await ok("write", "Scorciatoia", "--type", "place", "--set", "stops=[[Rocca]], 17.85 km, [[Fiumara]]")).not.toContain("shorter");
        expect(await ok("write", "Scorciatoia", "--set", "stops=[[Rocca]], 17.8 km, [[Fiumara]]")).toContain("Scorciatoia is 17.8 km from Rocca to Fiumara, shorter than the 18 km between them");
        await ok("write", "Pozzo", "--type", "place", "--set", "position=4 m W of [[Molo]]", "--in", "Porto");
        expect(await ok("show", "Pozzo")).toContain("position: 0.504 km W, 0 km N");
    });

    it("VIEW-7, CIT-2: here is the party's place and what holds it, never a neighbour however near; the regions with their fabric", async () => {
        await ok("write", "Banco", "--type", "place", "--set", "position=4 m E of [[Locanda]]", "--in", "Porto");
        await ok("write", "Ettore", "--add", "knows=[[Molo]]", "--add", "knows=[[Banco]]", "--add", "knows=[[Alto]]");
        const map = JSON.parse(await ok("view", "--map", "--json"));
        const from = (name: string): unknown => map.places.find((one: { name: string; }) => one.name === name)?.from;
        expect([from("Locanda"), from("Porto"), from("Vellmar")]).toEqual([{ km: 0 }, { km: 0 }, { km: 0 }]);
        expect([from("Banco"), from("Molo")]).toEqual([{ km: 0.004, direction: "east" }, { km: 0.085, direction: "south" }]);
        // The quarters nearest first, their own fabric or the town's.
        expect(map.places.filter((one: { radius?: number; }) => one.radius !== undefined).map((one: { name: string; fabric?: string; }) => `${one.name}: ${one.fabric}`)).toEqual([
            "Porto: docks",
            "Vellmar: dense",
            "Alto: dense",
        ]);
        const text = await ok("view", "--map");
        expect(text).toContain("- Locanda: here");
        expect(text).toContain("- Banco: 4 m east");
        expect(text).toContain("- Molo: 85 m south");
        // A place at the party's very point that does not hold it: no way to point at, as at the same point.
        await ok("write", "Cortile", "--type", "place", "--set", "position=0.5 km W, 0.085 km N", "--in", "Porto");
        await ok("write", "Ettore", "--add", "knows=[[Cortile]]");
        const near = JSON.parse(await ok("view", "--map", "--json"));
        expect(near.places.find((one: { name: string; }) => one.name === "Cortile").from).toEqual({ km: 0 });
        expect(await ok("view", "--map")).toContain("- Cortile: here");
    });

    it("a town crossed by every command of the map: validate, route, travel, move, view and reveal agree", async () => {
        expect(await ok("validate")).not.toMatch(/Vellmar|Porta|Via del Porto|Molo|Mercato/);
        expect(await ok("route", "Rocca")).toContain("Porta Ovest → Rocca, 9 km by Strada dell'ovest.");
        const went = await ok("travel", "Rocca");
        expect(went).toContain("Porta Ovest → Rocca");
        expect(await ok("show", "Ettore")).toContain("Is in: Rocca");
        expect(await ok("travel", "Mercato")).toContain("Rocca → Porta Ovest → Molo → Mercato");
        expect(await ok("show", "Lena")).toContain("Is in: Mercato › Alto › Vellmar");
        expect(await ok("move", "Ettore", "Lena", "--to", "Locanda")).toContain("Locanda is 805 m west of Mercato (about 11 minutes on foot), in Porto; near it Molo (85 m south).");
        await ok("reveal", "Via del Porto", "Porta Est");
        const map = JSON.parse(await ok("view", "--map", "--json"));
        expect(map.party).toEqual({ x: -0.5, y: 0.085, place: "Locanda" });
        expect(map.trail.slice(-2)).toEqual([{ x: 0.3, y: 0 }, { x: -0.5, y: 0.085 }]);
        expect(await refused("travel", "Vellmar")).toBe("Ettore and Vellmar are one spot for a journey, in Vellmar: no road to travel, use move. Nothing changed.");
        // Places written without a position (CIT-3): each its own point, and every command still agrees.
        await ok("write", "Bottega", "--type", "place", "--in", "Porto");
        await ok("write", "Forno", "--type", "place", "--set", "position=on [[Via del Porto]]", "--in", "Alto");
        await ok("write", "Barbiere", "--type", "place", "--set", "position=near [[Locanda]]", "--in", "Porto");
        expect(await ok("validate")).not.toMatch(/Bottega|Forno|Barbiere|Vellmar|Porta|Via del Porto/);
        expect(await ok("route", "Forno")).toMatch(/^Locanda to Forno, in Vellmar: \d+ m east in a straight line, about \d+ minutes? on foot\.\nThrough Porto, Alto\./);
        expect(await ok("move", "Ettore", "Lena", "--to", "Bottega")).toMatch(/Bottega is \d+ m [a-z-]+ of Locanda( \(about \d+ minutes? on foot\))?, in Porto/);
        expect(await ok("route", "Rocca")).toContain("Porta Ovest → Rocca, 9 km");
        await ok("write", "Ettore", "--add", "knows=[[Bottega]]", "--add", "knows=[[Forno]]", "--add", "knows=[[Barbiere]]");
        const known = JSON.parse(await ok("view", "--map", "--json")).places as { name: string; x?: number; from?: { km: number; }; }[];
        expect(["Bottega", "Forno", "Barbiere"].map((name) => known.find((place) => place.name === name)?.x !== undefined)).toEqual([true, true, true]);
        expect(known.find((place) => place.name === "Bottega")?.from).toEqual({ km: 0 });
        // Lena knows no way she was not told of, but the ways beside where she went (CIT-7); a map of the town teaches what it shows (REV-4).
        expect(await ok("view", "Via del Porto", "--as", "Lena")).not.toContain("does not know");
        expect(await ok("reveal", "Vellmar", "--map", "--to", "Lena")).toBe("Lena now knows from the map of Vellmar: 3 regions, 1 way, 8 places.");
        expect(await ok("validate")).not.toMatch(/Vellmar|Via del Porto|Lena/);
        await ok("reveal", "Vellmar", "--map");
        const mapped = (JSON.parse(await ok("view", "--map", "--json")).places as { name: string; }[]).map((place) => place.name);
        expect(mapped).toEqual(expect.arrayContaining(["Porta Ovest", "Porta Est", "Molo", "Mercato", "Bottega", "Forno", "Barbiere", "Porto", "Alto"]));
    });
});

/** Pages written as files in a campaign's folder, each of a type with its fields. */
function writeWorld(root: string, pages: Record<string, Record<string, unknown>>, type = "places"): void
{
    mkdirSync(join(root, "world", type), { recursive: true });

    for (const [name, fields] of Object.entries(pages)) {
        writeFileSync(join(root, "world", type, `${name}.md`), `---\n${stringify(fields)}---\n`);
    }
}

/** A world of places written as files, read as the engine reads it. */
function worldOf(places: Record<string, Record<string, unknown>>): World
{
    const root = makeTempFolder();
    writeWorld(root, places);
    return loadWorld(root);
}

function named(world: World, name: string): Page
{
    return world.pages.find((page) => page.name === name) as Page;
}

describe("towns at random (CIT-5, ROA-5, POS-4, CIT-2)", () => {
    // A town at the centre with two to four gates, each toward a village of its own, every village with a road on to the goal, 20 km east.
    const towns = fc.record({
        radius: fc.integer({ min: 300, max: 3000 }),
        gates: fc.uniqueArray(fc.integer({ min: 0, max: 35 }), { minLength: 2, maxLength: 4 }).chain((sectors) =>
            fc.tuple(...sectors.map((sector) => fc.record({ degrees: fc.constant(sector * 10), out: fc.integer({ min: 200, max: 5000 }), extra: fc.integer({ min: 0, max: 3000 }), on: fc.integer({ min: 0, max: 9000 }) })))
        ),
    });

    // Each gate's village `out` metres past the edge, its road `extra` metres longer than the straight line, then on to the goal `on` metres longer.
    const placesOf = ({ radius, gates }: { radius: number; gates: { degrees: number; out: number; extra: number; on: number; }[]; }): { places: Record<string, Record<string, unknown>>; lengths: number[]; } => {
        const goal = { east: 20000, north: 0 };
        const places: Record<string, Record<string, unknown>> = {
            Citta: { position: "0 km E, 0 km N", radius: `${radius} m`, environment: ["fabric: dense"], contains: gates.map((_, index) => `[[Porta ${index}]]`) },
            Meta: { position: "20 km E, 0 km N" },
        };
        const lengths = gates.map(({ degrees, out, extra, on }, index) => {
            const village = pointFrom({ east: 0, north: 0 }, degrees, radius + out);
            const [toVillage, toGoal] = [out + extra, Math.ceil(distanceBetween(village, goal)) + on];
            places[`Borgo ${index}`] = { position: formatPosition(village) };
            places[`Porta ${index}`] = {};
            places[`Strada ${index}`] = { stops: [`[[Porta ${index}]]`, `${toVillage} m`, `[[Borgo ${index}]]`, `${toGoal} m`, "[[Meta]]"] };
            return toVillage + toGoal;
        });
        return { places, lengths };
    };

    const built = (drawn: Parameters<typeof placesOf>[0]): { world: World; lengths: number[]; } => {
        const { places, lengths } = placesOf(drawn);
        return { world: worldOf(places), lengths };
    };

    it("ROA-5, CIT-5, TRV-7: after travel to a town the party stands at one of its gates, the quickest one", async () => {
        await fc.assert(
            fc.property(towns, async (drawn) => {
                const { places, lengths } = placesOf(drawn);
                const best = lengths.indexOf(Math.min(...lengths));
                fc.pre(lengths.filter((length) => length === lengths[best]).length === 1);
                const root = makeTempFolder();
                const run = testContext(root);
                await runCommandLine(["init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], run);
                inPlay(root);
                writeWorld(root, { ...places, Meta: { ...places.Meta, contains: ["[[Eroe]]"] } });
                writeWorld(root, { Eroe: { role: "pc" } }, "characters");
                await runCommandLine(["advance", "--to", "day 1, 08:00"], run);
                const went = await runCommandLine(["travel", "Citta", "--hours", "24"], run);
                expect(went.exitCode, went.output).toBe(0);
                expect(went.output).toContain(`now in Porta ${best} › Citta.`);
                removeFolder(root);
            }),
            { numRuns: 8 },
        );
    });

    it("CIT-5, ROA-5, TRV-4: the way to a town with several gates goes by the quickest, and the way back by the same gate, as long", async () => {
        await fc.assert(
            fc.property(towns, (drawn) => {
                const { world, lengths } = built(drawn);
                const best = lengths.indexOf(Math.min(...lengths));
                fc.pre(lengths.filter((length) => length === lengths[best]).length === 1);
                const roads = roadsOf(world);
                const going = { pace: { speed: 4500 } };
                const [town, goal] = [roadEndOf(world, roads, named(world, "Citta")), roadEndOf(world, roads, named(world, "Meta"))];
                expect(town?.stops.map((stop) => stop.name)).toEqual(drawn.gates.map((_, index) => `Porta ${index}`));
                const there = wayFor(world, undefined, roads, (goal?.stops ?? []).map((stop) => ({ stop: stop.name })), town as NonNullable<typeof town>, going);
                const back = wayFor(world, undefined, roads, (town?.stops ?? []).map((stop) => ({ stop: stop.name })), goal as NonNullable<typeof goal>, going);
                expect(there?.goal.name).toBe(`Porta ${best}`);
                expect(back?.start).toEqual({ stop: `Porta ${best}` });
                expect(back?.length).toBeCloseTo(there?.length ?? 0, 6);
                expect(back?.length).toBeCloseTo(lengths[best], 6);
            }),
            { numRuns: 40 },
        );
    });

    it("POS-4, CIT-5: a gate without a position is on the edge of its town, at the radius from the centre, toward its village; it is built (CIT-1)", async () => {
        await fc.assert(
            fc.property(towns, (drawn) => {
                const { world } = built(drawn);

                for (const index of drawn.gates.keys()) {
                    const point = placedPosition(world, named(world, `Porta ${index}`));
                    const village = placedPosition(world, named(world, `Borgo ${index}`));
                    expect(point).toBeDefined();
                    expect(distanceBetween({ east: 0, north: 0 }, point ?? { east: 0, north: 0 })).toBeCloseTo(drawn.radius, 6);
                    // On the line from the centre to the village: the village is as far from it as the radius and the rest of the way add up.
                    expect(distanceBetween(point ?? { east: 0, north: 0 }, village ?? { east: 0, north: 0 }) + drawn.radius).toBeCloseTo(distanceBetween({ east: 0, north: 0 }, village ?? { east: 0, north: 0 }), 6);
                    expect(builtRegionOf(world, named(world, `Porta ${index}`))?.page.name).toBe("Citta");
                }
            }),
            { numRuns: 40 },
        );
    });
});

describe("here and near, to the metre (CIT-2)", () => {
    it("CIT-2: a point is here only at the same point, to the metre; a neighbour a few metres off has its distance and direction", () => {
        const metric = { units: "metric" as const, imperial: { mile: 1609.344, foot: 0.3048 } };
        expect(relationText({ east: 0, north: 0 }, { east: 0.3, north: 0.3 }, metric)).toBe("here");
        expect(relationText({ east: 0, north: 0 }, { east: 4, north: 0 }, metric)).toBe("4 m east");
        expect(relationText({ east: 0, north: 0 }, { east: 0, north: -40 }, metric)).toBe("40 m south");
    });
});
