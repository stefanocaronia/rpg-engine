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
        const route = await ok("route", "Cantina");
        expect(route).toContain("Primo piano → Piano terra → Cantina, 20 m by Scala.");
        expect(route).toContain(": under a minute of travel.");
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
        expect(await ok("reveal", "Palazzo", "--map")).toBe(
            "Ettore now knows from the map of Palazzo: 1 way, 4 places. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it.",
        );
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

    it("LVL-6: validate tells a deck with a map of its own and a place on it, with how to put it under its ship's; a deck with no place on it, nothing", async () => {
        await ok("write", "Ponte 2", "--set", "map=own");
        expect(await ok("validate")).toBe("No problems.");
        await ok("write", "Ponte 1", "--set", "map=own");
        const output = await ok("validate");
        expect(output).toContain("Ponte 1, a level of Nave with places on its map (Plancia), has a map of its own: a level whose places stand on a map holds one under its structure");
        expect(output).toContain('write Ponte 1, set map="under [[Nave]]"');
        expect(output).not.toContain("Ponte 2");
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
        expect(await ok("reveal", "Livello 3")).toBe("Ettore now knows Livello 3. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it.");
        const output = await ok("reveal", "Rete", "--map");
        expect(output).toContain("Ettore now knows from the map of Rete: 1 way, 4 places.");
        expect(output).not.toContain("Livello");
        expect(output).not.toContain("no position");
        const page = readFileSync(join(folder, "world", "characters", "Ettore.md"), "utf8");
        expect([1, 2, 3, 4].every((level) => page.includes(`[[Livello ${level}]]`))).toBe(true);
    });

    it("REV-3, LVL-6: a structure of levels without a place on the map asks for no position, alone or by its map; one with a place on a level still does", async () => {
        expect(await ok("reveal", "Rete")).toBe("Ettore now knows Rete. Ettore knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ettore learns it.");
        await ok("write", "Faro", "--type", "place");
        await ok("write", "Cella", "--type", "place", "--set", "level=0", "--set", "map=under [[Faro]]", "--in", "Faro");
        await ok("write", "Branda", "--type", "place", "--set", "position=0 km E, 0 km N", "--in", "Cella");
        expect(await ok("reveal", "Faro")).toContain("Faro has no position, so the map does not show it yet");
    });
});

describe("the strip of the levels (LVL-4, D-641)", () => {
    /** The player's view as the page reads it. */
    async function seen(...args: string[]): Promise<Record<string, any>>
    {
        return JSON.parse(await ok("view", "--json", ...args)) as Record<string, any>;
    }

    /** Whether no output of the player's view, its JSON on one line, has these words: the overview, the world map, the world, as `"number":-1`; nor the map in the chat. */
    async function untold(...names: string[]): Promise<void>
    {
        const outputs = [...await Promise.all([[], ["--map"], ["--world"]].map(async (args) => JSON.stringify(await seen(...args)))), await ok("view", "--map")];
        expect(names.filter((name) => outputs.some((output) => output.includes(name)))).toEqual([]);
    }

    describe("a palace of three floors", () => {
        // The Palazzo: Cantina -1, Piano terra 0, Primo piano 1, the Scala from the bottom up; Bruna, a companion, at the Locanda, not in the Palazzo.
        beforeEach(async () => {
            await ok("write", "Locanda", "--type", "place");
            await ok("write", "Palazzo", "--type", "place");
            await ok("write", "Cantina", "--type", "place", "--set", "level=-1", "--in", "Palazzo");
            await ok("write", "Piano terra", "--type", "place", "--set", "level=0", "--in", "Palazzo");
            await ok("write", "Primo piano", "--type", "place", "--set", "level=1", "--in", "Palazzo");
            await ok("write", "Scala", "--type", "place", "--set", "kind=stairs", "--set", "stops=[[Cantina]], 8 m, [[Piano terra]], 12 m, [[Primo piano]]");
            await ok("write", "Bruna", "--type", "character", "--set", "role=companion");
            await ok("move", "Ettore", "Bruna", "--to", "Locanda");
        });

        it("LVL-4: one floor known, the one below not, the stairs known: a «?» below, never the floor's name nor number", async () => {
            await ok("move", "Ettore", "--to", "Primo piano");
            await ok("reveal", "Scala");
            expect((await seen()).place.levels).toEqual({
                structure: "Palazzo",
                levels: [{ name: "Primo piano", number: 1, here: true, party: ["Ettore"] }],
                passages: [{ road: "Scala", kind: "stairs", upper: "Primo piano" }],
            });
            // The stairs go on below the floor below: no «?» beyond it, no count.
            await untold("Piano terra", "Cantina", '"number":-1');
        });

        it("LVL-4: floors unknown above and below a known one give a «?» each side", async () => {
            await ok("move", "Ettore", "--to", "Piano terra");
            await ok("reveal", "Scala");
            expect((await seen()).place.levels.passages).toEqual([{ road: "Scala", kind: "stairs", lower: "Piano terra" }, { road: "Scala", kind: "stairs", upper: "Piano terra" }]);
            await untold("Primo piano", "Cantina");
        });

        it("LVL-4: a floor unknown between two known ones gives a «?» from each, and nothing of its own", async () => {
            await ok("move", "Ettore", "--to", "Primo piano");
            await ok("reveal", "Scala");
            await ok("reveal", "Cantina");
            const levels = (await seen()).place.levels;
            expect(levels.levels).toEqual([{ name: "Primo piano", number: 1, here: true, party: ["Ettore"] }, { name: "Cantina", number: -1 }]);
            expect(levels.passages).toEqual([{ road: "Scala", kind: "stairs", upper: "Primo piano" }, { road: "Scala", kind: "stairs", lower: "Cantina" }]);
            await untold("Piano terra", '"number":0');
        });

        it("LVL-4: stairs from room to room are known as far as the map draws a road: not past the last stop known, though both floors are", async () => {
            await ok("write", "Soffitta", "--type", "place", "--set", "level=2", "--in", "Palazzo");
            await ok("write", "Atrio", "--type", "place", "--in", "Piano terra");
            await ok("write", "Ballatoio", "--type", "place", "--in", "Primo piano");
            await ok("write", "Abbaino", "--type", "place", "--in", "Soffitta");
            await ok("write", "Scalone", "--type", "place", "--set", "kind=stairs", "--set", "stops=[[Atrio]], 10 m, [[Ballatoio]], 10 m, [[Abbaino]]");
            await ok("move", "Ettore", "--to", "Atrio");

            for (const name of ["Scalone", "Primo piano", "Soffitta"]) {
                await ok("reveal", name);
            }

            expect((await seen()).place.levels.passages).toEqual([{ road: "Scalone", kind: "stairs", upper: "Primo piano", lower: "Piano terra" }]);
            await ok("reveal", "Ballatoio");
            expect((await seen()).place.levels.passages).toEqual([
                { road: "Scalone", kind: "stairs", upper: "Soffitta", lower: "Primo piano" },
                { road: "Scalone", kind: "stairs", upper: "Primo piano", lower: "Piano terra" },
            ]);
        });

        it("LVL-4: a passage the character does not know gives no «?»; out of the structure, no strip", async () => {
            await ok("move", "Ettore", "--to", "Piano terra");
            expect((await seen()).place.levels).toEqual({ structure: "Palazzo", levels: [{ name: "Piano terra", number: 0, here: true, party: ["Ettore"] }], passages: [] });
            await untold("Scala", "Primo piano", "Cantina");
            await ok("move", "Ettore", "--to", "Locanda");
            expect((await seen()).place).not.toHaveProperty("levels");
        });

        it("GRD-6, LVL-4: an exit of a floor's map down a way the character does not know leads elsewhere, though it knows the floor; known, by name", async () => {
            // From the first floor a shaft no one has found down to the Cantina, known; the stairs, known, to the ground floor; a door to the Locanda, no road.
            await ok("write", "Pozzo", "--type", "place", "--set", "kind=shaft", "--set", "stops=[[Primo piano]], 9 m, [[Cantina]]");
            await ok("write", "Primo piano", "--text", "```map\n#####\n#O.S#\n##+##\n\nO pozzo: opening\nS scala: stairs\nB2 → [[Cantina]]\nD2 → [[Piano terra]]\nC3 → [[Locanda]]\n```");
            await ok("move", "Ettore", "--to", "Primo piano");

            for (const name of ["Scala", "Piano terra", "Cantina", "Locanda"]) {
                await ok("reveal", name);
            }

            expect((await seen()).place.map.exits).toEqual([{ square: "B2" }, { square: "D2", to: "Piano terra" }, { square: "C3", to: "Locanda" }]);
            await ok("reveal", "Pozzo");
            expect((await seen()).place.map.exits).toEqual([{ square: "B2", to: "Cantina" }, { square: "D2", to: "Piano terra" }, { square: "C3", to: "Locanda" }]);
        });

        it("VIEW-2, LVL-3: the stairs gone down with move are known, on the strip and on the map; between two floors joined twice, neither", async () => {
            await ok("write", "Primo piano", "--text", "```map\n####\n#.S#\n####\n\nS scala: stairs\nC2 → [[Piano terra]]\n```");
            await ok("move", "Ettore", "--to", "Primo piano");
            expect((await seen()).place.map.exits).toEqual([{ square: "C2" }]);
            await ok("move", "Ettore", "--to", "Piano terra");
            await ok("move", "Ettore", "--to", "Primo piano");
            expect((await seen()).place.levels.passages).toEqual([{ road: "Scala", kind: "stairs", upper: "Primo piano", lower: "Piano terra" }, { road: "Scala", kind: "stairs", upper: "Piano terra" }]);
            expect((await seen()).place.map.exits).toEqual([{ square: "C2", to: "Piano terra" }]);
            // Two ways down to the cellar: which one was taken, the master tells with reveal.
            await ok("write", "Botola", "--type", "place", "--set", "kind=trapdoor", "--set", "stops=[[Piano terra]], 3 m, [[Cantina]]");
            await ok("move", "Ettore", "--to", "Piano terra");
            await ok("move", "Ettore", "--to", "Cantina");
            expect((await seen()).place.levels.passages).toEqual([{ road: "Scala", kind: "stairs", upper: "Primo piano", lower: "Piano terra" }, { road: "Scala", kind: "stairs", upper: "Piano terra", lower: "Cantina" }]);
            await untold("Botola");
        });

        it("LVL-4: an exit of the floor's map to a floor not known gives a «?» that side, by the legend's name, by a road unknown or none", async () => {
            await ok("write", "Pozzo", "--type", "place", "--set", "kind=shaft", "--set", "stops=[[Primo piano]], 9 m, [[Cantina]]");
            await ok("write", "Primo piano", "--text", "```map\n######\n#O.SH#\n######\n\nO pozzo: opening\nS scala: stairs\nH botola: trapdoor, hidden\nB2 → [[Cantina]]\nD2 → [[Piano terra]]\nE2 → [[Cantina]]\n```");
            await ok("move", "Ettore", "--to", "Primo piano");
            expect((await seen()).place.levels.passages).toEqual([{ road: "pozzo", kind: "opening", upper: "Primo piano" }, { road: "scala", kind: "stairs", upper: "Primo piano" }]);
            await untold("Cantina", "Piano terra", "Pozzo", "botola", '"number":0', '"number":-1');
            // The stairs known: their own passage, by name, and none from the map.
            await ok("reveal", "Scala");
            expect((await seen()).place.levels.passages).toEqual([{ road: "Scala", kind: "stairs", upper: "Primo piano" }, { road: "pozzo", kind: "opening", upper: "Primo piano" }]);
            // The floor below known: no «?» toward it.
            await ok("reveal", "Cantina");
            expect((await seen()).place.levels.passages).toEqual([{ road: "Scala", kind: "stairs", upper: "Primo piano" }, { road: "Scala", kind: "stairs", lower: "Cantina" }]);
        });

        it("LVL-4: the «?» from the map of a floor where one of the party stands is the party's, whoever's view it is", async () => {
            await ok("write", "Fondo", "--type", "place", "--set", "level=-2", "--in", "Palazzo");
            await ok("write", "Cantina", "--text", "```map\n###\n#O#\n###\n\nO pozzo: opening\nB2 → [[Fondo]]\n```");
            await ok("move", "Ettore", "--to", "Primo piano");
            await ok("move", "Bruna", "--to", "Cantina");
            await ok("reveal", "Cantina");
            expect((await seen()).place.levels.passages).toEqual([{ road: "pozzo", kind: "opening", upper: "Cantina" }]);
            await untold("Fondo", '"number":-2');
        });

        it("LVL-3: move onto the stairs is refused, saying the floor and the square to put one on and advance; a road out in the open still takes one", async () => {
            await ok("write", "Piano terra", "--text", "```map\n####\n#.S#\n####\n\nS scala: stairs\nC2 → [[Primo piano]]\n```");
            await ok("move", "Ettore", "--to", "Primo piano");
            expect(await refused("move", "Ettore", "--to", "Scala")).toBe(
                "Scala is a passage between levels of Palazzo, Primo piano and Piano terra: no one stands on it. Put Ettore on the level they leave or the one they reach, on the passage's square, such as move Ettore, to Piano terra, at C2; then let the way's time pass with advance. Nothing moved.",
            );
            expect(await refused("move", "Ettore", "--to", "Scala", "--at", "B2")).toContain("Scala is a passage between levels of Palazzo");
            expect((await seen()).place.name).toBe("Primo piano");
            await ok("write", "Sentiero", "--type", "place", "--set", "kind=path", "--set", "stops=[[Locanda]], 1 km, [[Palazzo]]");
            expect(await ok("move", "Ettore", "--to", "Sentiero")).toContain("now in Sentiero");
        });

        it("LVL-4: the map of the structure revealed, every floor and the stairs between them, the highest first; the party on each it knows", async () => {
            await ok("move", "Ettore", "--to", "Piano terra");
            await ok("move", "Bruna", "--to", "Cantina");
            // Bruna on a floor the character does not know is on none of the strip.
            expect((await seen()).place.levels.levels).toEqual([{ name: "Piano terra", number: 0, here: true, party: ["Ettore"] }]);
            await ok("reveal", "Palazzo", "--map");
            expect((await seen()).place.levels).toEqual({
                structure: "Palazzo",
                levels: [{ name: "Primo piano", number: 1 }, { name: "Piano terra", number: 0, here: true, party: ["Ettore"] }, { name: "Cantina", number: -1, party: ["Bruna"] }],
                passages: [{ road: "Scala", kind: "stairs", upper: "Primo piano", lower: "Piano terra" }, { road: "Scala", kind: "stairs", upper: "Piano terra", lower: "Cantina" }],
            });
        });

        it("LVL-4: a known floor looked at from the strip: its map with the party alone on it; one unknown, or no floor, refused", async () => {
            await ok("write", "Oste", "--type", "character", "--set", "role=npc");
            await ok("write", "Cantina", "--text", "Botti.\n\n```map\n#####\n#...#\n#####\n```");
            await ok("move", "Oste", "Bruna", "--to", "Cantina");
            await ok("move", "Oste", "--at", "B2");
            await ok("move", "Bruna", "--at", "D2");
            await ok("move", "Ettore", "--to", "Piano terra");
            expect(await refused("view", "--look", "Cantina")).toBe(
                "Cantina is no level the player character knows of the structure it stands in: look takes one of those the dashboard's strip of the levels shows.",
            );
            await ok("reveal", "Cantina");
            await ok("reveal", "Oste");
            const looked = await seen("--look", "cantina");
            expect(looked.kind).toBe("look");
            expect(looked.place).toMatchObject({ name: "Cantina", within: ["Palazzo"], text: "Botti.", here: [{ name: "Bruna" }] });
            expect(looked.place.map.at.map((one: { name: string; square: string; }) => [one.name, one.square])).toEqual([["Bruna", "D2"]]);
            // Where the character stands is still the strip's here.
            expect(looked.place.levels.levels.find((level: { here?: true; }) => level.here).name).toBe("Piano terra");
            expect(await refused("view", "--look", "Locanda")).toContain("Locanda is no level the player character knows");
            expect(await refused("view", "--look", "Cantina", "--map")).toBe("Give look alone: it is a level's map, apart from the page, the diary, the rolls and the world map.");
        });
    });

    describe("a network with no place on the map", () => {
        // The Rete, four levels joined by the Discesa, nowhere on the map; Ettore on the first.
        beforeEach(async () => {
            await ok("write", "Rete", "--type", "place");

            for (const level of [1, 2, 3, 4]) {
                await ok("write", `Livello ${level}`, "--type", "place", "--set", `level=${-level}`, "--in", "Rete");
            }

            await ok("write", "Discesa", "--type", "place", "--set", "kind=ladder", "--set", "stops=[[Livello 1]], 100 m, [[Livello 2]], 100 m, [[Livello 3]], 100 m, [[Livello 4]]");
            await ok("move", "Ettore", "--to", "Livello 1");
            await ok("reveal", "Discesa");
        });

        it("LVL-4: down the known way, a «?» below the first level alone; then two levels known with one between, a «?» from each and one beyond", async () => {
            expect((await seen()).place.levels).toEqual({
                structure: "Rete",
                levels: [{ name: "Livello 1", number: -1, here: true, party: ["Ettore"] }],
                passages: [{ road: "Discesa", kind: "ladder", upper: "Livello 1" }],
            });
            await untold("Livello 2", "Livello 3", "Livello 4", '"number":-2', '"number":-3', '"number":-4');
            await ok("move", "Ettore", "--to", "Livello 3");
            expect((await seen()).place.levels).toEqual({
                structure: "Rete",
                levels: [{ name: "Livello 1", number: -1 }, { name: "Livello 3", number: -3, here: true, party: ["Ettore"] }],
                passages: [
                    { road: "Discesa", kind: "ladder", upper: "Livello 1" },
                    { road: "Discesa", kind: "ladder", lower: "Livello 3" },
                    { road: "Discesa", kind: "ladder", upper: "Livello 3" },
                ],
            });
            await untold("Livello 2", "Livello 4");
        });
    });

    describe("a ship whose decks lie under its map", () => {
        // The Nave, its decks under its map; the Plancia on Ponte 1, the Stiva on Ponte 2 down the Boccaporto. Ettore on the Plancia.
        beforeEach(async () => {
            await ok("write", "Nave", "--type", "place", "--set", "map=own");
            await ok("write", "Ponte 1", "--type", "place", "--set", "level=1", "--set", "map=under [[Nave]]", "--in", "Nave");
            await ok("write", "Ponte 2", "--type", "place", "--set", "level=0", "--set", "map=under [[Nave]]", "--in", "Nave");
            await ok("write", "Plancia", "--type", "place", "--set", "position=0 km E, 0 km N", "--in", "Ponte 1");
            await ok("write", "Stiva", "--type", "place", "--set", "position=20 m N of [[Plancia]]", "--in", "Ponte 2");
            await ok("write", "Boccaporto", "--type", "place", "--set", "kind=ladder", "--set", "stops=[[Plancia]], 6 m, [[Stiva]]");
            await ok("move", "Ettore", "--to", "Plancia");
            await ok("reveal", "Boccaporto");
        });

        it("VIEW-7, LVL-4: a deck's map carries its ship and its number, for the strip; never the number of a deck it does not know", async () => {
            expect((await seen("--map")).maps).toEqual([{ name: "Nave" }, { name: "Ponte 1", under: "Nave", level: { structure: "Nave", number: 1 } }]);
            expect((await seen()).place.levels.passages).toEqual([{ road: "Boccaporto", kind: "ladder", upper: "Ponte 1" }]);
            await untold("Ponte 2", "Stiva");
            // A place known on a deck it does not know: the deck's map is drawn for it, in the ship's group, with no name and no number.
            await ok("reveal", "Stiva");
            expect((await seen("--map")).maps).toEqual([{ name: "Nave" }, { name: "Ponte 1", under: "Nave", level: { structure: "Nave", number: 1 } }, { id: "?1", under: "Nave", level: { structure: "Nave" } }]);
            await untold("Ponte 2", '"number":0');
            await ok("move", "Ettore", "--to", "Stiva");
            expect((await seen("--map")).maps).toContainEqual({ name: "Ponte 2", under: "Nave", level: { structure: "Nave", number: 0 } });
        });

        it("VIEW-7, POS-8: a road through a deck it does not know draws that stop on a map with no name; so does a place it knows there", async () => {
            await ok("write", "Cabina", "--type", "place", "--set", "position=40 m N of [[Plancia]]", "--in", "Ponte 1");
            await ok("write", "Giro", "--type", "place", "--set", "kind=path", "--set", "stops=[[Plancia]], 20 m, [[Stiva]], 20 m, [[Cabina]]");
            await ok("reveal", "Cabina", "Giro");
            const road = (await seen("--map")).roads.find((one: { name: string; }) => one.name === "Giro");
            expect(road.points.map((point: { map?: string; }) => point.map)).toEqual(["Ponte 1", "?1", "Ponte 1"]);
            await untold("Ponte 2", "Stiva");
            await ok("reveal", "Stiva");
            const map = await seen("--map");
            expect(map.maps.map((one: { name?: string; id?: string; }) => one.name ?? one.id)).toEqual(["Nave", "Ponte 1", "?1"]);
            expect(map.places.find((place: { name: string; }) => place.name === "Stiva")).toMatchObject({ x: 0, y: 0.02, map: "?1", within: ["Nave"] });
            await untold("Ponte 2");
        });
    });

    describe("maps under others the character does not know (VIEW-7, POS-8, D-320)", () => {
        // Under the main map, the Sottosuolo with its Città 3 km south of Guadoscuro, reached down the Pozzo; under the Città, the Abisso with its Fondo.
        beforeEach(async () => {
            await ok("write", "Guadoscuro", "--type", "place", "--set", "position=0 km E, 0 km N");
            await ok("write", "Sottosuolo", "--type", "place", "--set", "map=under [[Guadoscuro]]");
            await ok("write", "Città", "--type", "place", "--set", "position=3 km S of [[Guadoscuro]]", "--in", "Sottosuolo");
            await ok("write", "Abisso", "--type", "place", "--set", "map=under [[Città]]");
            await ok("write", "Fondo", "--type", "place", "--set", "position=1 km S of [[Città]]", "--in", "Abisso");
            await ok("write", "Pozzo", "--type", "place", "--set", "kind=portal", "--set", "stops=[[Guadoscuro]], 1 km, [[Città]], 1 km, [[Fondo]]");
            await ok("move", "Ettore", "--to", "Guadoscuro");
        });

        it("VIEW-7: what it knows under a map it does not know stays on that map, at its point, with an id and no name; each such map its own", async () => {
            await ok("reveal", "Pozzo", "Fondo");
            const map = await seen("--map");
            expect(map.maps).toEqual([{ name: "Valle", main: true }, { id: "?1", under: "?2" }, { id: "?2", under: "Valle" }]);
            expect(map.roads.find((one: { name: string; }) => one.name === "Pozzo").points.map((point: { map?: string; }) => point.map)).toEqual([undefined, "?2", "?1"]);
            expect(map.places.find((place: { name: string; }) => place.name === "Fondo")).toMatchObject({ x: 0, y: -4, map: "?1" });
            expect(await ok("view", "--map")).toContain("Elsewhere, on a map the character does not know: Fondo.");
            await untold("Sottosuolo", "Abisso", "Città");
            // The map it knows under one it does not: under that one, by its id.
            await ok("reveal", "Abisso");
            expect((await seen("--map")).maps).toEqual([{ name: "Valle", main: true }, { name: "Abisso", under: "?1" }, { id: "?1", under: "Valle" }]);
            await untold("Sottosuolo", "Città");
        });

        it("VIEW-7: a map with coordinates of its own it does not know, with a place it knows on it, has an id and no name, apart from the others", async () => {
            await ok("write", "Inferi", "--type", "place", "--set", "map=own");
            await ok("write", "Porta", "--type", "place", "--set", "position=2 km E, 0 km N", "--in", "Inferi");
            await ok("reveal", "Porta", "Fondo");
            const map = await seen("--map");
            expect(map.maps).toEqual([{ name: "Valle", main: true }, { id: "?1", under: "Valle" }, { id: "?2" }]);
            expect(map.places.find((place: { name: string; }) => place.name === "Porta")).toMatchObject({ x: 2, y: 0, map: "?2", within: [] });
            expect(map.places.find((place: { name: string; }) => place.name === "Fondo")).toMatchObject({ map: "?1" });
            await untold("Inferi", "Abisso", "Sottosuolo", "?3");
        });
    });
});
