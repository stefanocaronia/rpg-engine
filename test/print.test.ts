// The adventure as its print lays it, view print: only while an adventure is written, no empty chapter, each place's map for the master and for the players, the
// game system's pages it uses once each, and what it owes to others: the system's credit, those of the adventures brought in, the author's own documents.
import { existsSync, mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { ShownPlace } from "../src/commands/view/place/index.ts";
import type { AdventurePrint, PrintEntry } from "../src/commands/view/print.ts";
import type { Context } from "../src/core/context.ts";
import { makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function print(): Promise<AdventurePrint>
{
    return JSON.parse(await ok("view", "--print", "--json")) as AdventurePrint;
}

const entry = (read: AdventurePrint, name: string): PrintEntry | undefined => read.chapters.flatMap((chapter) => chapter.entries).find((one) => one.name === name);

const cellar = ["Una cantina.", "", "```map", "##+##", "#..T#", "#.S.#", "#####", "", "T table: table", "S secret door in the floor: trapdoor, hidden", "```", "", "> [!secret] Sotto", "> Un passaggio."].join("\n");

beforeEach(async () => {
    folder = makeTempFolder();
    context = { ...testContext(folder), confirm: { ask: () => Promise.resolve("yes") } };
    await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
});

afterEach(() => removeFolder(folder));

describe("view print", () => {
    it("is refused in a game to play, and with another read", async () => {
        const game = makeTempFolder();
        await runCommandLine(["init", "--name", "Ferro", "--system", "fake", "--language", "en"], testContext(game));
        const refused = await runCommandLine(["view", "--print"], testContext(game));
        expect([refused.exitCode, refused.output]).toEqual([1, expect.stringContaining("print is the document of a campaign for writing")]);
        removeFolder(game);
        const mixed = await runCommandLine(["view", "--print", "--map"], context);
        expect([mixed.exitCode, mixed.output]).toEqual([1, expect.stringContaining("Give print alone")]);
    });

    it("is empty, with nothing owed, for an adventure still to write", async () => {
        expect(await print()).toMatchObject({ title: "Il pozzo", chapters: [], secrets: [], used: [], credits: { brought: [], sourced: false } });
        expect((await print()).credits.system).toBeUndefined();
    });

    it("has only the chapters with something in them, each page's own data in words, its comments left out", async () => {
        await ok("write", "Valle", "--type", "place", "--set", "environment=[light: dim]", "--text", "Una valle.\n\n%% da rivedere %%");
        await ok("write", "Guado", "--type", "place", "--in", "Valle", "--text", "Un guado.");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--in", "Guado", "--text", "Una traghettatrice.");
        await ok("write", "Il conto", "--type", "quest", "--set", "status=planned", "--set", "giver=[[Bruna]]", "--set", "reward=una barca", "--text", "Pagare il conto.");
        const read = await print();
        expect(read.chapters.map((chapter) => chapter.id)).toEqual(["quests", "people", "places"]);
        expect(entry(read, "Valle")).toMatchObject({ text: "Una valle.", around: ["light: dim"] });
        expect(entry(read, "Valle")?.holds).toBeUndefined();
        expect(entry(read, "Guado")).toMatchObject({ within: "Valle", holds: ["[[Bruna]]"] });
        expect(entry(read, "Il conto")).toMatchObject({ giver: "[[Bruna]]", more: [{ name: "reward", value: "una barca" }] });
    });

    it("gives a place's map with what is hidden marked, and a players' sheet of it that gives nothing away", async () => {
        await ok("write", "Cantina", "--type", "place", "--text", cellar);
        const cantina = entry(await print(), "Cantina");
        expect(cantina?.map?.lines).toEqual(["##+##", "#..T#", "#.S.#", "#####"]);
        expect(cantina?.map?.legend.find((feature) => feature.symbol === "S")).toMatchObject({ kind: "trapdoor", hidden: true });
        expect(cantina?.playersMap?.lines).toEqual(["##+##", "#..T#", "#...#", "#####"]);
        expect(cantina?.playersMap?.legend.map((feature) => feature.name).join("")).toBe("");
        expect(JSON.stringify(cantina?.playersMap)).not.toMatch(/secret|hidden|table:/);

        const look = JSON.parse(await ok("view", "--look", "Cantina", "--json")) as { place: ShownPlace; };
        expect(look.place.map).toEqual(cantina?.map);
        expect((await runCommandLine(["view", "--look", "Nessuno"], context)).output).toContain("no place of this adventure with a map");
    });

    it("draws a secret door on the players' sheet as a wall, hidden or not, and leaves the way behind it out", async () => {
        const text = ["Una cella.", "", "```map", "#D##", "#..S", "####", "", "S passaggio: secret-door", "D porta murata: secret-door, hidden", "D2 → [[Cantina]]", "```"].join("\n");
        await ok("write", "Cantina", "--type", "place", "--text", cellar);
        await ok("write", "Cella", "--type", "place", "--text", text);
        const cella = entry(await print(), "Cella");
        expect(cella?.map?.lines).toEqual(["#D##", "#..S", "####"]);
        expect(cella?.map?.exits).toHaveLength(1);
        expect(cella?.playersMap).toMatchObject({ lines: ["####", "#..#", "####"], exits: [] });
        expect(cella?.playersMap?.legend.map((feature) => feature.kind)).not.toContain("secret-door");
    });

    it("gives a place who may come to blows there, held or named, with what the system keeps at hand in a fight and the page of all their numbers", async () => {
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--set", "creature=[[Bog Hound]]", "--text", "Una traghettatrice.");
        await ok("write", "Ugo", "--type", "character", "--set", "role=npc", "--set", "tags=[fights]", "--set", "creature=[[Bog Hound]]", "--text", "Un guardiano.");
        await ok("write", "Lupo", "--type", "creature", "--set", "grit=5/5", "--set", "stride=9 m", "--text", "Un lupo.");
        await ok("write", "Ombra", "--type", "creature", "--text", "Senza numeri.");
        await ok("write", "Guado", "--type", "place", "--set", "contains=[[Bruna]], [[Ugo]]", "--text", "Un guado.\n\n> [!secret] Chi c'è\n> Due [[Lupo|lupi]], un [[Bone Walker]] e un'[[Ombra]].");
        await ok("write", "Valle", "--type", "place", "--text", "Vuota.");
        const read = await print();
        expect(entry(read, "Guado")?.fighters?.map(({ name, values, sheet }) => [name, sheet, ...values.map((value) => `${value.field} ${value.text}`)])).toEqual([
            ["Ugo", "Bog Hound", "grit 9/9", "guard 7"],
            // Its speed as its sheet shows it beside the one worked out, which a creature has not.
            ["Lupo", "Lupo", "grit 5/5", "stride 9 m"],
            ["Bone Walker", "Bone Walker", "grit 13/13", "guard 7"],
        ]);
        expect(entry(read, "Valle")?.fighters).toBeUndefined();
    });

    it("gives only the page of their numbers where the system names none at hand", async () => {
        const systems = makeTempFolder();
        mkdirSync(join(systems, "bare"));
        writeFileSync(join(systems, "bare", "system.yaml"), "title: a bare system\nlanguage: en\nfields: {grit: counter}\nsheet: {Struggle: [grit]}\n");
        folder = makeTempFolder();
        context = { ...testContext(folder), systemFolders: [systems] };
        await ok("init", "--name", "Il guado", "--kind", "writing", "--system", "bare", "--language", "en");
        await ok("write", "Lupo", "--type", "creature", "--set", "grit=5/5", "--text", "Un lupo.");
        await ok("write", "Guado", "--type", "place", "--text", "Un guado.\n\n> [!secret] Chi\n> Un [[Lupo]].");
        expect(entry(await print(), "Guado")?.fighters).toEqual([{ name: "Lupo", values: [], sheet: "Lupo" }]);
    });

    it("gives a document's sheet without its secrets", async () => {
        await ok("write", "Lettera", "--type", "item", "--set", "document=letter", "--text", "Vieni al guado.\n\n> [!secret] Chi scrive\n> Bruna.");
        expect(entry(await print(), "Lettera")).toMatchObject({ kind: "letter", playersText: "Vieni al guado.", text: expect.stringContaining("Bruna.") as string });
    });

    it("lists the secrets it prints, each under the page that holds it, none that a comment hides", async () => {
        await ok("write", "Torre", "--type", "place", "--text", "Una torre.\n\n<!--\n> [!secret] Vecchio\n> No.\n-->\n\n> [!secret] Chi\n> Ugo.\n> [!secret] Dove\n> Nel pozzo.\n\n> [!secret]\n> Senza nome.");
        const read = await print();
        expect(entry(read, "Torre")?.text).not.toContain("Vecchio");
        expect(read.secrets).toEqual(["Chi", "Dove", "Secret 3"].map((name) => ({ page: "Torre", name })));
    });

    it("has each page of the game system it uses once, with who uses it, and sends someone without numbers of their own to it", async () => {
        await ok("write", "Cane", "--type", "character", "--set", "role=npc", "--set", "creature=[[Bog Hound]]", "--text", "Un cane, come un altro [[Bog Hound]].");
        await ok("write", "Lupo", "--type", "creature", "--set", "grit=5/5", "--text", "Un lupo.");
        await ok("write", "Oste", "--type", "character", "--set", "role=npc", "--set", "inventory=[[Lantern]]", "--text", "Teme il [[Bog Hound]].");
        const read = await print();
        expect(read.used.map(({ name, by }) => [name, by])).toEqual([["Bog Hound", ["Cane", "Oste"]], ["Lantern", ["Oste"]]]);
        expect([entry(read, "Cane")?.numbersOf, entry(read, "Cane")?.numbers]).toEqual(["Bog Hound", undefined]);
        expect(entry(read, "Lupo")?.numbers?.flatMap((group) => group.values.map((value) => value.field))).toContain("grit");
    });
});

describe("what the print owes to others", () => {
    it("credits the game system where a page or a number of it is printed, and only there", async () => {
        await ok("write", "Oste", "--type", "character", "--set", "role=npc", "--text", "Un oste.");
        expect((await print()).credits.system).toBeUndefined();
        await ok("write", "Lupo", "--type", "creature", "--set", "grit=5/5", "--text", "Un lupo.");
        expect((await print()).credits.system).toBe("The fake system of rpg-engine's tests, made for them; no game's text.");
    });

    it("says that parts come from the author's documents as the export does: a page's source, or a layer's", async () => {
        await ok("write", "Oste", "--type", "character", "--set", "role=npc", "--text", "Un oste.");
        expect((await print()).credits.sourced).toBe(false);
        await ok("write", "Oste", "--set", "source=Il manuale, p. 12");
        expect((await print()).credits.sourced).toBe(true);
    });

    /** An adventure of a pier brought in, with more lines of its adventure.yaml. */
    async function bringPier(manifest: string): Promise<void>
    {
        const brought = join(makeTempFolder(), "Il molo");
        const files = {
            "adventure.yaml": `title: Il molo\nabout: A pier.\nlanguage: en\nversion: 1.0.0\n${manifest}\nneeds: {system: fake}\ncontent: []\nstart: '[[Molo]]'\nopening: '[[Sul molo]]'\n`,
            "world/places/Molo.md": "---\n---\n\nA pier.\n",
            "world/topics/Sul molo.md": "---\ntags: [opening]\n---\n\nThe tide.\n",
        };

        for (const [path, text] of Object.entries(files)) {
            mkdirSync(dirname(join(brought, path)), { recursive: true });
            writeFileSync(join(brought, path), text);
        }

        await ok("package", "install", brought);
    }

    it("carries the credit of an adventure brought in while a page of it is there", async () => {
        await bringPier("attribution: The pier is Ada's, CC BY 4.0.");
        expect(existsSync(join(folder, "world", "places", "Il molo", "Molo.md"))).toBe(true);
        expect((await print()).credits.brought).toEqual(["The pier is Ada's, CC BY 4.0."]);
    });

    it("names an adventure brought in by its title, author and licence where its own credit does not name the author (T-628)", async () => {
        await bringPier("author: Ada Rossi\nlicense: CC BY 4.0");
        expect((await print()).credits.brought).toEqual(['"Il molo" by Ada Rossi, CC BY 4.0; used and adapted here.']);
    });

    it("carries it for its kinds of square alone, while a map draws one", async () => {
        await bringPier("attribution: The drawings are Ada's, CC BY 4.0.\nsquare-kinds: {crane: {like: statue}}");
        rmSync(join(folder, "world"), { recursive: true });
        expect((await print()).credits.brought).toEqual([]);
        await ok("write", "Corte", "--type", "place", "--text", "```map\nc.\n\nc crane: crane\n```");
        expect((await print()).credits.brought).toEqual(["The drawings are Ada's, CC BY 4.0."]);
    });

    it("says the game system's credit once, whatever the adventures brought in give of it", async () => {
        const system = "The fake system of rpg-engine's tests, made for them; no game's text.";
        await bringPier(`attribution: |-\n  ${system} Changes were made: the files under layers/ modify pages the game system adapted from that material.\n\n  The pier is Ada's, CC BY 4.0.`);
        expect((await print()).credits).toMatchObject({ brought: [expect.stringContaining(system) as string, "The pier is Ada's, CC BY 4.0."] });
        await ok("write", "Lupo", "--type", "creature", "--set", "grit=5/5", "--text", "Un lupo.");
        expect((await print()).credits).toMatchObject({ system, brought: ["The pier is Ada's, CC BY 4.0."] });
    });
});
