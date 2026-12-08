// Levels (MECCANICHE, LVL-1–LVL-6, with ROA-8, TRV-15, REV-3, REV-4, POS-8): tables for reading a level and the level a page is on, then the three structures
// of the rules through the commands: a palace in a town, a ship whose decks lie under its map, a network with no place on the map.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { campaignWorld } from "../src/commands/shared/campaign/world.ts";
import type { Context } from "../src/core/context.ts";
import { levelOf, levelsOf, pageNamed, readLevel } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("advance", "--to", "day 3, 08:00");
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

/** A place's level written again by hand, as Obsidian would. */
function levelByHand(file: string, value: string): void
{
    const path = join(folder, "world", "places", file);
    writeFileSync(path, readFileSync(path, "utf8").replace(/^level: .*$/m, `level: ${value}`));
}

/**
 * The Palazzo, a structure of three floors, Cantina -1, Piano terra 0 and Primo piano 1, joined by Scala; the Sala on the first floor holds a chest and Ettore,
 * whose sheet has a level of its own; the Torretta on the first floor is a structure too, of two levels; Sospeso has a level and nothing holds it.
 */
async function palace(): Promise<void>
{
    await ok("write", "Palazzo", "--type", "place");
    await ok("write", "Cantina", "--type", "place", "--set", "level=-1", "--in", "Palazzo");
    await ok("write", "Primo piano", "--type", "place", "--set", "level=1", "--in", "Palazzo");
    await ok("write", "Piano terra", "--type", "place", "--set", "level=0", "--in", "Palazzo");
    await ok("write", "Scala", "--type", "place", "--set", "kind=stairs", "--set", "stops=[[Cantina]], 8 m, [[Piano terra]], 12 m, [[Primo piano]]");
    await ok("write", "Sala", "--type", "place", "--in", "Primo piano");
    await ok("write", "Forziere", "--type", "item", "--in", "Sala");
    await ok("write", "Ettore", "--set", "level=3");
    await ok("move", "Ettore", "--to", "Sala");
    await ok("write", "Torretta", "--type", "place", "--in", "Primo piano");
    await ok("write", "Base", "--type", "place", "--set", "level=0", "--in", "Torretta");
    await ok("write", "Cima", "--type", "place", "--set", "level=1", "--in", "Torretta");
    await ok("write", "Sospeso", "--type", "place", "--set", "level=2");
}

describe("the level (LVL-1, LVL-2)", () => {
    it.each([
        [0, 0],
        [-1, -1],
        [0.5, 0.5],
        ["2", 2],
        [" -1 ", -1],
        ["due", undefined],
        ["", undefined],
        [true, undefined],
        [null, undefined],
        [[1], undefined],
    ])("LVL-1: a level written %j reads as %j", (value, level) => {
        expect(readLevel(value)).toBe(level);
    });

    it.each([
        ["Cantina", "Cantina", "Palazzo"],
        ["Sala", "Primo piano", "Palazzo"],
        ["Forziere", "Primo piano", "Palazzo"],
        // A character's own level, a number of its sheet, is no level of a structure.
        ["Ettore", "Primo piano", "Palazzo"],
        ["Torretta", "Primo piano", "Palazzo"],
        // The nearest level of the chain: a structure on a floor has levels of its own.
        ["Cima", "Cima", "Torretta"],
        ["Palazzo", undefined, undefined],
        ["Sospeso", undefined, undefined],
    ])("LVL-2: %s is on level %s of %s", async (name, level, structure) => {
        await palace();
        const world = campaignWorld(folder, context);
        const found = levelOf(world, pageNamed(world, name)!);
        expect([found?.page.name, found?.structure.name]).toEqual([level, structure]);
    });

    it("LVL-1: a structure's levels, lowest first, whatever the order of its contains", async () => {
        await palace();
        const world = campaignWorld(folder, context);
        expect(levelsOf(world, pageNamed(world, "Palazzo")!).map((level) => [level.page.name, level.number])).toEqual([["Cantina", -1], ["Piano terra", 0], ["Primo piano", 1]]);
        expect(levelsOf(world, pageNamed(world, "Sala")!)).toEqual([]);
    });
});

describe("validate (LVL-5)", () => {
    beforeEach(palace);

    it("LVL-5: a level that is not a number is refused by write and told by validate when written by hand", async () => {
        expect(await refused("write", "Cantina", "--set", "level=giù")).toContain('"level" must be a number, the level\'s place in what holds it, higher above, such as -1 for a cellar.');
        levelByHand("Cantina.md", "giù");
        expect(await ok("validate")).toContain('world/places/Cantina.md: "level" must be a number');
    });

    it("LVL-5: two levels of one structure with the same number; one number in two structures, and a character's level, are no problem", async () => {
        expect(await ok("validate")).toBe("No problems.");
        await ok("write", "Cima", "--set", "level=0");
        expect(await ok("validate")).toContain("Cima is level 0 of Torretta, as Base is: each level of a structure has a number of its own.");
        await ok("write", "Cima", "--set", "level=-1");
        expect(await ok("validate")).toBe("No problems.");
    });
});

describe("a palace in a town (LVL-3, LVL-6, TRV-15, ROA-8, REV-4)", () => {
    /**
     * Vellmar, a town of 1 km; the Locanda 400 m west of its centre, the Palazzo 300 m east with its three floors and Scala; the Bottega 100 m north, whose floor
     * Terreno lies under its map, with the Retro 10 m east of the Bottega. Ettore at the Locanda.
     */
    beforeEach(async () => {
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await ok("write", "Locanda", "--type", "place", "--set", "position=400 m W of [[Vellmar]]", "--in", "Vellmar");
        await ok("write", "Palazzo", "--type", "place", "--set", "position=300 m E of [[Vellmar]]", "--in", "Vellmar");
        await ok("write", "Cantina", "--type", "place", "--set", "level=-1", "--in", "Palazzo");
        await ok("write", "Piano terra", "--type", "place", "--set", "level=0", "--in", "Palazzo");
        await ok("write", "Primo piano", "--type", "place", "--set", "level=1", "--in", "Palazzo");
        await ok("write", "Scala", "--type", "place", "--set", "kind=stairs", "--set", "stops=[[Cantina]], 8 m, [[Piano terra]], 12 m, [[Primo piano]]");
        await ok("write", "Bottega", "--type", "place", "--set", "position=100 m N of [[Vellmar]]", "--in", "Vellmar");
        await ok("write", "Terreno", "--type", "place", "--set", "level=0", "--set", "map=under [[Bottega]]", "--in", "Bottega");
        await ok("write", "Retro", "--type", "place", "--set", "position=10 m E of [[Bottega]]", "--in", "Terreno");
        await ok("move", "Ettore", "--to", "Locanda");
    });

    it("LVL-3, TRV-15: from floor to floor move says no journey; the stairs are a road route measures", async () => {
        await ok("move", "Ettore", "--to", "Cantina");
        const output = await ok("move", "Ettore", "--to", "Primo piano");
        expect(output).not.toContain("travel");
        expect(await ok("route", "Cantina")).toContain("Primo piano → Piano terra → Cantina, 20 m by Scala.");
        expect(await ok("validate")).toBe("No problems.");
    });

    it("LVL-6: route and travel across go to the point of the structure on the map outside it, then into the place; inside it, a step", async () => {
        expect(await ok("route", "Retro", "--across")).toBe(
            "Straight from Locanda to Bottega, 412 m through Vellmar (412 m), then into Retro.\nAt a steady pace (4.5 km an hour): 5m of travel.\nTo go: travel to Retro, across.",
        );
        const travel = await ok("travel", "Retro", "--across");
        expect(travel).toContain("straight from Locanda to Bottega, 412 m through Vellmar (412 m), then into Retro;");
        expect(travel).toContain("now in Retro › Terreno › Bottega › Vellmar.");
        // And out of it, from the map outside: the floor's map shares its coordinates.
        expect(await ok("route", "Locanda", "--across")).toContain("Straight from 10 m east of Bottega to Locanda, 422 m through Vellmar (422 m).");
        expect(await ok("travel", "Locanda", "--across")).toContain("now in Locanda › Vellmar.");
        await ok("move", "Ettore", "--to", "Bottega");
        expect(await ok("route", "Retro", "--across")).toBe("Ettore and Retro are both in Bottega: going in and changing level is a step, move is enough.");
        expect(await refused("travel", "Retro", "--across")).toBe("Ettore is already in Bottega: going in and changing level is a step, no journey: use move. Nothing changed.");
    });

    it("LVL-6: write reminds a map under the structure when a place with a position comes onto a level without one; once, and never on a level with one", async () => {
        const reminder = 'Sala has a position on Primo piano, a level of Palazzo: a level whose places stand on a map holds one under its structure, apart from the other levels\' places: write Primo piano, set map="under [[Palazzo]]".';
        expect(await ok("write", "Sala", "--type", "place", "--set", "position=5 m N of [[Palazzo]]", "--in", "Primo piano")).toContain(reminder);
        expect(await ok("write", "Sala", "--set", "position=6 m N of [[Palazzo]]")).not.toContain("a level whose places");
        // Put in from the level's side.
        await ok("write", "Studio", "--type", "place", "--set", "position=8 m N of [[Palazzo]]");
        expect(await ok("write", "Piano terra", "--add", "contains=[[Studio]]")).toContain("Studio has a position on Piano terra, a level of Palazzo:");
        expect(await ok("write", "Magazzino", "--type", "place", "--set", "position=5 m W of [[Bottega]]", "--in", "Terreno")).not.toContain("a level whose places");
        // A level without a place of its own on it hears nothing.
        expect(await ok("write", "Soffitta", "--type", "place", "--set", "level=2", "--in", "Palazzo")).not.toContain("a level whose places");
    });

    it("ROA-8, LVL-3: stairs between floors under the structure's map are no passage; a road from a floor out of the structure still is", async () => {
        await ok("write", "Retrobottega", "--type", "place", "--set", "level=1", "--set", "map=under [[Bottega]]", "--in", "Bottega");
        await ok("write", "Ripostiglio", "--type", "place", "--set", "position=10 m W of [[Bottega]]", "--in", "Retrobottega");
        await ok("write", "Scaletta", "--type", "place", "--set", "kind=stairs", "--set", "stops=[[Retro]], 6 m, [[Ripostiglio]]");
        expect(await ok("validate")).toBe("No problems.");
        await ok("write", "Uscita", "--type", "place", "--set", "stops=[[Retro]], 400 m, [[Locanda]]");
        expect(await ok("validate")).toContain("Uscita joins places of different maps, as only a passage does.");
    });

    it("REV-4, LVL-4: the map of a structure shows all its levels", async () => {
        expect(await ok("reveal", "Palazzo", "--map")).toBe("Ettore now knows from the map of Palazzo: 1 way, 4 places.");
        const page = readFileSync(join(folder, "world", "characters", "Ettore.md"), "utf8");
        expect(["Palazzo", "Cantina", "Piano terra", "Primo piano", "Scala"].every((name) => page.includes(`[[${name}]]`))).toBe(true);
    });
});

describe("a ship whose decks lie under its map (LVL-3, LVL-6, ROA-8, TRV-15, POS-8)", () => {
    // The Nave, a map of its own; Ponte 1 and Ponte 2 under it, the Plancia on the first, the Stiva 20 m north on the second, joined by the Boccaporto.
    beforeEach(async () => {
        await ok("write", "Porto", "--type", "place", "--set", "position=0 km E, 0 km N");
        await ok("write", "Nave", "--type", "place", "--set", "map=own");
        await ok("write", "Ponte 1", "--type", "place", "--set", "level=1", "--set", "map=under [[Nave]]", "--in", "Nave");
        await ok("write", "Ponte 2", "--type", "place", "--set", "level=2", "--set", "map=under [[Nave]]", "--in", "Nave");
        await ok("write", "Plancia", "--type", "place", "--set", "position=0 km E, 0 km N", "--in", "Ponte 1");
        await ok("move", "Ettore", "--to", "Plancia");
    });

    it("POS-8, LVL-6: a room placed from another deck's room is told nothing about the map, as its deck shares the coordinates", async () => {
        expect(await ok("write", "Stiva", "--type", "place", "--set", "position=20 m N of [[Plancia]]", "--in", "Ponte 2")).not.toContain("nothing holds it there");
    });

    it("ROA-8, LVL-3, TRV-15: the ladder between decks is a road and no passage; move goes as a step, travel along it with its time", async () => {
        await ok("write", "Stiva", "--type", "place", "--set", "position=20 m N of [[Plancia]]", "--in", "Ponte 2");
        await ok("write", "Boccaporto", "--type", "place", "--set", "stops=[[Plancia]], 6 m, [[Stiva]]");
        expect(await ok("validate")).toBe("No problems.");
        expect(await ok("move", "Ettore", "--to", "Stiva")).not.toContain("joined by roads");
        expect(await ok("route", "Plancia", "--across")).toBe("Ettore and Plancia are both in Nave: going in and changing level is a step, move is enough.");
        expect(await refused("travel", "Plancia", "--across")).toContain("Ettore is already in Nave: going in and changing level is a step");
        expect(await ok("travel", "Plancia")).toContain("Stiva → Plancia, 6 m by Boccaporto.");
        expect(await ok("status")).toContain("in Plancia");
        // From a deck to a place off the ship: a passage still.
        await ok("write", "Passerella", "--type", "place", "--set", "stops=[[Plancia]], 10 m, [[Porto]]");
        expect(await ok("validate")).toContain("Passerella joins places of different maps, as only a passage does.");
    });
});

describe("a network with no place on the map (LVL-3, LVL-6, REV-3, REV-4, TRV-15)", () => {
    // The Rete, four levels down the Discesa, nowhere on the map; the Rifugio and the Torre, on it, by the Sentiero. Ettore on the first level.
    beforeEach(async () => {
        await ok("write", "Rifugio", "--type", "place", "--set", "position=0 km E, 0 km N");
        await ok("write", "Torre", "--type", "place", "--set", "position=2 km N of [[Rifugio]]");
        await ok("write", "Sentiero", "--type", "place", "--set", "stops=[[Rifugio]], 2 km, [[Torre]]");
        await ok("write", "Rete", "--type", "place");

        for (const level of [1, 2, 3, 4]) {
            await ok("write", `Livello ${level}`, "--type", "place", "--set", `level=${level}`, "--in", "Rete");
        }

        await ok("write", "Discesa", "--type", "place", "--set", "stops=[[Livello 1]], 100 m, [[Livello 2]], 100 m, [[Livello 3]], 100 m, [[Livello 4]]");
        await ok("move", "Ettore", "--to", "Livello 1");
    });

    it("LVL-3, TRV-15: down a level is a step; to a place no road joins, no journey either", async () => {
        expect(await ok("move", "Ettore", "--to", "Livello 3")).not.toContain("joined by roads");
        expect(await ok("move", "Ettore", "--to", "Torre")).not.toContain("joined by roads");
        expect(await ok("move", "Ettore", "--to", "Rifugio")).toContain("Torre and Rifugio are joined by roads");
    });

    it("REV-3, LVL-6: a level without a place on the map asks for no position; REV-4, LVL-4: the map of the network shows all its levels", async () => {
        expect(await ok("reveal", "Livello 3")).toBe("Ettore now knows Livello 3.");
        const output = await ok("reveal", "Rete", "--map");
        expect(output).toContain("Ettore now knows from the map of Rete: 1 way, 4 places.");
        expect(output).not.toContain("Livello");
        const page = readFileSync(join(folder, "world", "characters", "Ettore.md"), "utf8");
        expect([1, 2, 3, 4].every((level) => page.includes(`[[Livello ${level}]]`))).toBe(true);
    });
});
