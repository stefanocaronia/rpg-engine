// The campaign's layers over the pages of its game system (MECCANICHE, SYS-11; D-564), on the fake system: a table of cases through the commands.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readAdventureZip } from "../src/adventures/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { makeSave } from "../src/commands/shared/campaign/saves.ts";
import type { Context } from "../src/core/context.ts";
import { layeredPage, type Page, systemOriginal } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, readLogFile, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;
const houndLayer = "layers/fake/world/creatures/Bog Hound.md";
const houndSystem = join(import.meta.dirname, "systems", "fake", "world", "creatures", "Bog Hound.md");

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
    inPlay(folder);
    await ok("config", "harshness", "gentle");
    await ok("write", "Zanna", "--type", "character", "--set", "role=npc", "--set", "creature=[[Bog Hound]]");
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

function layerText(path = houndLayer): string | undefined
{
    return existsSync(join(folder, path)) ? readFileSync(join(folder, path), "utf8") : undefined;
}

function handWrite(path: string, text: string): void
{
    mkdirSync(dirname(join(folder, path)), { recursive: true });
    writeFileSync(join(folder, path), text);
}

describe("SYS-11: write with layer changes a page of the system for the whole campaign", () => {
    it("writes only the field that changes, and what derives from the page reads it; the system's file never changes", async () => {
        const system = readFileSync(houndSystem, "utf8");
        const output = await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12", "--set", "guard=7", "--why", "every hound of these fens is bigger");
        expect(output).toContain(`Updated Bog Hound (creature, ${houndLayer}): set grit; guard again as the system's.`);
        expect(output).toContain("Changed with it, since they read grit from Bog Hound: Zanna.");
        expect(output).toContain(`Bog Hound stays a creature of the system fake, with the campaign's layer ${houndLayer} over it: show Bog Hound says what it changes.`);
        expect(layerText()).toBe("---\ngrit: 12/12\n---\n");
        expect(readFileSync(houndSystem, "utf8")).toBe(system);
        expect(await ok("show", "Zanna")).toContain("grit: 12/12");
        expect(await ok("show", "Bog Hound")).toContain(
            `Bog Hound (creature of the system fake, read-only)\nThe campaign changes it with its layer ${houndLayer}: grit. write Bog Hound with layer and unset, or with empty text, gives back the system's; with reset, all of it.`,
        );
        // The master's work on the world: one hidden line.
        const line = readLogFile(folder).at(-1);
        expect(line).toMatchObject({ type: "page-updated", visibility: "hidden", data: { page: "Bog Hound", layer: houndLayer, why: "every hound of these fens is bigger" } });
    });

    it("gives back the system's value with unset, and removes the layer left empty", async () => {
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12");
        const output = await ok("write", "Bog Hound", "--layer", "--unset", "grit");
        expect(output).toContain("removed grit");
        expect(output).toContain("The campaign's layer over Bog Hound is empty now, and its file is gone: Bog Hound reads as the system fake writes it again.");
        expect(layerText()).toBeUndefined();
        expect(await ok("show", "Zanna")).toContain("grit: 9/9");
        expect(await ok("show", "Bog Hound")).not.toContain("The campaign changes it");
        // The same value as the system's is no layer at all; a field the layer does not hold has nothing to give back.
        expect(await ok("write", "Bog Hound", "--layer", "--set", "grit=9/9")).toBe("Nothing changed on Bog Hound: it already reads like that.");
        expect(layerText()).toBeUndefined();
        expect(await refused("write", "Bog Hound", "--layer", "--unset", "guard")).toBe(
            "The campaign's layer over Bog Hound holds no guard to remove: it is the system's own, which a layer cannot remove; set another value instead. Nothing changed.",
        );
    });

    it("replaces a section by its name, adds one the page lacks, and takes the layer's own away with empty text", async () => {
        await ok("write", "Bog Hound#Bite", "--layer", "--text", "Three dice, at who stands beside it.");
        await ok("write", "Bog Hound#Howl", "--layer", "--text", "Every hound within a mile answers.");
        const shown = await ok("show", "Bog Hound");
        expect(shown).toContain("## Bite\n\nThree dice, at who stands beside it.");
        expect(shown).not.toContain("Two dice and three");
        expect(shown).toContain("## Howl\n\nEvery hound within a mile answers.");
        expect(shown).toContain("the sections Bite, Howl");
        // A page that derives from it shows the campaign's text.
        expect(await ok("show", "Zanna#Bite")).toContain("Three dice, at who stands beside it.");
        await ok("write", "Bog Hound#Bite", "--layer", "--text", "");
        expect(await ok("show", "Bog Hound")).toContain("## Bite\n\nTwo dice and three, at who stands beside it.");
        expect(await refused("write", "Bog Hound#Bite", "--layer", "--text", "")).toBe(
            `The campaign's layer over Bog Hound has no "Bite" of its own to remove: the system's text cannot be removed, only written over with another. Nothing changed.`,
        );
        await ok("write", "Bog Hound#Howl", "--layer", "--text", "");
        expect(layerText()).toBeUndefined();
    });

    it("writes the introduction, appended to the one the page shows, and leaves it out again when it is the system's", async () => {
        await ok("write", "Bog Hound", "--layer", "--append", "--text", "In these fens they hunt alone.");
        expect(layerText()).toBe("A long dog of the fens, grey as the reeds, that hunts in pairs.\n\nIn these fens they hunt alone.\n");
        expect(await ok("show", "Bog Hound")).toContain("the introduction");
        await ok("write", "Bog Hound", "--layer", "--text", "A long dog of the fens, grey as the reeds, that hunts in pairs.");
        expect(layerText()).toBeUndefined();
    });

    it("refuses without layer, naming this way, and refuses change, effect and move on the page as before", async () => {
        expect(await refused("write", "Bog Hound", "--set", "grit=12/12")).toContain('To change Bog Hound itself for the whole campaign, write it with layer: write "Bog Hound", layer, set grit=12/12. Nothing changed.');
        expect(await refused("change", "Bog Hound", "grit", "--by=-1")).toContain("read-only");
        expect(await refused("effect", "add", "Bog Hound", "Furia")).toContain("of the system fake");
        // Play spends nothing on the system's page: a use or an effect never goes in a layer.
        expect(await refused("change", "Herb Pouch", "uses", "--by=-1")).not.toContain("layer");
        expect(await refused("effect", "add", "Herb Pouch", "Bagnato")).not.toContain("layer");
        expect(layerText()).toBeUndefined();
    });

    it("refuses a layer on a page of the campaign, on a copy, with a type, and on fields a layer never changes", async () => {
        expect(await refused("write", "Zanna", "--layer", "--set", "grit=3/3")).toBe(
            "Zanna is a page of the campaign: write it without layer, which is only for a page of the game system, to change it for the whole campaign. Nothing changed.",
        );
        expect(await refused("write", "Bog Hound", "--layer", "--type", "character")).toBe(
            "A layer changes neither the type nor the name of Bog Hound, creature of the system fake: leave type out. Nothing changed.",
        );
        expect(await refused("write", "Bog Hound", "--layer", "--set", "tags=[fens]")).toBe(
            "tags cannot go in the campaign's layer over Bog Hound: tags is a field no page inherits (INH-8), and Bog Hound is a creature of the system fake, which is nowhere and derives only from the system. Nothing changed.",
        );
        expect(await refused("write", "Bog Hound", "--layer", "--set", "name=Cane")).toContain("a layer changes neither the name nor the type of Bog Hound");
        // A kind counted in stacks never gets uses (STK-1); an item that has them already may change them.
        expect(await refused("write", "Hardtack", "--layer", "--set", "uses=3/3")).toContain("uses of its own would make Hardtack, a kind counted in stacks, no kind");
        await ok("write", "Herb Pouch", "--layer", "--set", "uses=8/8");
        expect(await refused("write", "Nessuno", "--layer", "--set", "grit=1/1")).toContain("There is no page named Nessuno");
        expect(layerText()).toBeUndefined();
    });

    it("INH-10: refuses while copies of the page are in the open scene", async () => {
        await ok("scene", "open", "--title", "Bosco", "--type", "combat", "--creatures", "Bog Hound=2");
        expect(await refused("write", "Bog Hound", "--layer", "--set", "grit=12/12")).toBe(
            "Bog Hound has copies in the open scene, which read from it what they do not change: Bog Hound 1 (grit 9/9), Bog Hound 2 (grit 9/9). Change a copy; to change Bog Hound for all, close the scene first. Nothing changed.",
        );
        expect(await refused("write", "Bog Hound 1", "--layer", "--set", "grit=12/12")).toContain("is a copy in the open scene");
    });

    it("a kind stays a kind, counted in stacks, with a layer that changes its heft", async () => {
        await ok("write", "Hardtack", "--layer", "--set", "heft=0.4 kg");
        // A slash in a field the system declares text counts nothing (SYS-8).
        await ok("write", "Hardtack", "--layer", "--set", "lore=2/4");
        await ok("write", "Dispensa", "--type", "place", "--add", "contains=[[Hardtack]] 3");
        expect(await ok("show", "Dispensa")).toContain("[[Hardtack]] 3");
        expect(await ok("validate")).toBe("No problems.");
    });
});

describe("SYS-11: write with layer and reset takes the whole layer off", () => {
    it("removes the file with every field and text it changed, and what derives from the page reads the system's again", async () => {
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12", "--set", "guard=9", "--text", "In these fens they hunt alone.");
        await ok("write", "Bog Hound#Bite", "--layer", "--text", "Three dice, at who stands beside it.");
        await ok("write", "Bog Hound#Howl", "--layer", "--text", "Every hound within a mile answers.");
        const output = await ok("write", "Bog Hound", "--layer", "--reset", "--why", "the player wants the book's hound");
        expect(output).toContain(`Updated Bog Hound (creature, ${houndLayer}): grit again as the system's; guard again as the system's.`);
        expect(output).toContain("Changed with it, since they read grit, guard, #Bite, #Howl, the introduction from Bog Hound: Zanna.");
        expect(output).toContain("The campaign's layer over Bog Hound is taken off, and its file is gone: Bog Hound reads as the system fake writes it again.");
        expect(layerText()).toBeUndefined();
        const shown = await ok("show", "Bog Hound");
        expect(shown).not.toContain("The campaign changes it");
        expect(shown).toContain("A long dog of the fens, grey as the reeds, that hunts in pairs.");
        expect(shown).toContain("## Bite\n\nTwo dice and three, at who stands beside it.");
        expect(shown).not.toContain("Howl");
        expect(await ok("show", "Zanna")).toContain("grit: 9/9");
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "page-updated", visibility: "hidden", data: { page: "Bog Hound", layer: houndLayer, reset: true, why: "the player wants the book's hound" } });
        expect(await ok("validate")).toBe("No problems.");
    });

    it("INH-11: a counter of the party that changes with it has its public line", async () => {
        await ok("write", "Lupa", "--type", "character", "--set", "role=companion", "--set", "creature=[[Bog Hound]]");
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12");
        await ok("write", "Bog Hound", "--layer", "--reset");
        const lines = readLogFile(folder).slice(-2);
        expect(lines[0]).toMatchObject({ type: "page-updated", visibility: "hidden", data: { page: "Bog Hound", reset: true } });
        expect(lines[1]).toMatchObject({ type: "counter-changed", visibility: "public", data: { page: "Lupa", field: "grit", before: "12/12", after: "9/9" } });
    });

    it("refuses without layer, with anything to write, on a page without a layer, of the campaign, and on a copy; nothing changes", async () => {
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12");
        expect(await refused("write", "Bog Hound", "--reset")).toBe(
            "reset goes with layer: it takes the campaign's whole layer off a page of the game system, which reads as the system writes it again. Nothing changed.",
        );
        expect(await refused("write", "Bog Hound", "--layer", "--reset", "--set", "guard=9", "--unset", "grit")).toBe(
            "reset takes the campaign's whole layer off Bog Hound, and nothing else: leave out set, unset. To give back one field or one section, leave reset out: unset for a field, empty text for a section. Nothing changed.",
        );
        expect(await refused("write", "Bog Hound#Bite", "--layer", "--reset")).toContain("leave out section.");
        expect(await refused("write", "Bog Hound", "--layer", "--reset", "--text", "")).toContain("leave out text.");
        expect(await refused("write", "Bog Hound", "--layer", "--reset", "--type", "creature")).toContain("leave out type.");
        expect(layerText()).toBe("---\ngrit: 12/12\n---\n");
        expect(await refused("write", "Fen Witch", "--layer", "--reset")).toBe("The campaign has no layer over Fen Witch to take off: it already reads as the system fake writes it. Nothing changed.");
        expect(await refused("write", "Zanna", "--layer", "--reset")).toContain("Zanna is a page of the campaign");
        expect(await refused("write", "Nessuno", "--layer", "--reset")).toContain("There is no page named Nessuno");
        await ok("scene", "open", "--title", "Bosco", "--type", "combat", "--creatures", "Fen Witch=1");
        expect(await refused("write", "Fen Witch 1", "--layer", "--reset")).toContain("is a copy in the open scene");
    });

    it("INH-10: refuses while copies in the open scene read the fields it gives, never for its text alone", async () => {
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12");
        await ok("write", "Fen Witch", "--layer", "--text", "She trades in names, and in these fens in years.");
        await ok("scene", "open", "--title", "Bosco", "--type", "combat", "--creatures", "Bog Hound=1", "--creatures", "Fen Witch=1");
        expect(await refused("write", "Bog Hound", "--layer", "--reset")).toBe(
            "Bog Hound has copies in the open scene, which read from it what they do not change: Bog Hound 1 (grit 12/12). Change a copy; to change Bog Hound for all, close the scene first. Nothing changed.",
        );
        expect(layerText()).toBe("---\ngrit: 12/12\n---\n");
        await ok("write", "Fen Witch", "--layer", "--reset");
        expect(layerText("layers/fake/world/creatures/Fen Witch.md")).toBeUndefined();
    });

    it("takes off a layer written by hand that does not read, which the page shows no mark of", async () => {
        handWrite(houndLayer, "---\ngrit: [1\n---\n");
        expect(await ok("show", "Bog Hound")).not.toContain("The campaign changes it");
        expect(await ok("write", "Bog Hound", "--layer", "--reset")).toContain("The campaign's layer over Bog Hound is taken off");
        expect(layerText()).toBeUndefined();
        expect(await ok("validate")).toBe("No problems.");
    });
});

describe("SYS-11: the merge of a layer, with the system's translation (D-542)", () => {
    const page: Page = {
        name: "Bog Hound",
        type: "creature",
        path: "world/creatures/Bog Hound.md",
        fields: { Grit: "9/9", guard: 7 },
        body: "A long dog.\n\n## Bite\n\nTwo dice.",
        system: "fake",
        title: "Cane di palude",
        translated: "Un cane lungo.\n\n## Bite\n\nDue dadi.",
    };

    it.each([
        ["a field under the name the system gives it, the translation kept", { fields: { grit: "12/12" }, body: "" }, { Grit: "12/12", guard: 7 }, page.body, page.translated],
        ["a section the translation has, replaced in both", { fields: {}, body: "## Bite\n\nTre dadi." }, page.fields, "A long dog.\n\n## Bite\n\nTre dadi.", "Un cane lungo.\n\n## Bite\n\nTre dadi."],
        ["a section of the layer's own, added to both", { fields: {}, body: "## Howl\n\nUlula." }, page.fields, "A long dog.\n\n## Bite\n\nTwo dice.\n\n## Howl\n\nUlula.", "Un cane lungo.\n\n## Bite\n\nDue dadi.\n\n## Howl\n\nUlula."],
        [
            "a secret, added to both as a secret",
            { fields: {}, body: "> [!secret] Tana\n> Nel fango." },
            page.fields,
            "A long dog.\n\n## Bite\n\nTwo dice.\n\n> [!secret] Tana\n> Nel fango.",
            "Un cane lungo.\n\n## Bite\n\nDue dadi.\n\n> [!secret] Tana\n> Nel fango.",
        ],
        ["the introduction, in both", { fields: {}, body: "Un cane solo." }, page.fields, "Un cane solo.\n\n## Bite\n\nTwo dice.", "Un cane solo.\n\n## Bite\n\nDue dadi."],
        ["a field no layer changes, read from the system all the same", { fields: { tags: ["x"], name: "Cane" }, body: "" }, page.fields, page.body, page.translated],
        ["a heading with no text of its own, which takes nothing away", { fields: {}, body: "## Bite\n" }, page.fields, page.body, page.translated],
        ["a heading with no text and nothing under it, which is no section", { fields: {}, body: "## Howl\n" }, page.fields, page.body, page.translated],
        [
            "a section written under one the page has, added inside it a level below",
            { fields: {}, body: "# Bite\n\n## Lock\n\nIt holds." },
            page.fields,
            "A long dog.\n\n## Bite\n\nTwo dice.\n\n### Lock\n\nIt holds.",
            "Un cane lungo.\n\n## Bite\n\nDue dadi.\n\n### Lock\n\nIt holds.",
        ],
        [
            "a line after the system's text, which goes after the translation's",
            { fields: {}, body: "A long dog.\n\nNero.\n\n## Bite\n\nTwo dice.\n\nAvvelenato." },
            page.fields,
            "A long dog.\n\nNero.\n\n## Bite\n\nTwo dice.\n\nAvvelenato.",
            "Un cane lungo.\n\nNero.\n\n## Bite\n\nDue dadi.\n\nAvvelenato.",
        ],
        [
            "a line after the translation's text, which goes after the system's",
            { fields: {}, body: "Un cane lungo.\n\nNero.\n\n## Bite\n\nDue dadi.\n\nAvvelenato." },
            page.fields,
            "A long dog.\n\nNero.\n\n## Bite\n\nTwo dice.\n\nAvvelenato.",
            "Un cane lungo.\n\nNero.\n\n## Bite\n\nDue dadi.\n\nAvvelenato.",
        ],
    ])("%s", (_, layer, fields, body, translated) => {
        const merged = layeredPage(page, layer, "layers/fake/world/creatures/Bog Hound.md");
        expect(merged.fields).toEqual(fields);
        expect(merged.body).toBe(body);
        expect(merged.translated).toBe(translated);
        expect(merged).toMatchObject({ name: "Bog Hound", system: "fake", title: "Cane di palude" });
        expect(systemOriginal(merged)).toBe(page);
    });
});

describe("SYS-11: a layer's section by its title in either language", () => {
    // Traits and Actions by the system's words, the others by their place.
    const words = { Traits: "Tratti", Actions: "Azioni" };
    const stalker: Page = {
        name: "Reed Stalker",
        type: "creature",
        path: "world/creatures/Reed Stalker.md",
        fields: {},
        body: "A thin hunter.\n\n## Traits\n\n### Nimble Escape\n\nIt slips away.\n\n## Actions\n\n### Knife\n\nOne die.",
        system: "fake",
        translated: "Un cacciatore magro.\n\n## Tratti\n\n### Fuga agile\n\nSguscia via.\n\n## Azioni\n\n### Coltello\n\nUn dado.",
    };
    const merged = (body: string, page = stalker): Page => layeredPage(page, { fields: {}, body }, "layer", undefined, words);

    it.each([["Knife"], ["Coltello"]])("replaces a section named %s in both texts, each under its own title", (title) => {
        const page = merged(`## ${title}\n\nTre dadi.`);
        expect(page.body).toBe(stalker.body.replace("One die.", "Tre dadi."));
        expect(page.translated).toBe(stalker.translated?.replace("Un dado.", "Tre dadi."));
        expect(page.layer?.sections).toEqual(["Knife"]);
    });

    it.each([["Traits"], ["Tratti"]])("adds a section written under %s inside it in both texts", (title) => {
        const page = merged(`## ${title}\n\n### Branco\n\nCaccia in due.`);
        expect(page.body).toBe(stalker.body.replace("It slips away.", "It slips away.\n\n### Branco\n\nCaccia in due."));
        expect(page.translated).toBe(stalker.translated?.replace("Sguscia via.", "Sguscia via.\n\n### Branco\n\nCaccia in due."));
    });

    it("takes no section for another where the translation orders them otherwise: one it cannot tell takes the translation away, one a word names stays", () => {
        const page = { ...stalker, translated: "Un cacciatore magro.\n\n## Azioni\n\n### Coltello\n\nUn dado.\n\n## Tratti\n\n### Fuga agile\n\nSguscia via." };
        expect(merged("## Knife\n\nTre dadi.", page).translated).toBeUndefined();
        expect(merged("## Actions\n\nColpisce due volte.", page).translated).toContain("## Azioni\n\nColpisce due volte.\n\n### Coltello\n\nUn dado.");
    });

    it("is the same section for write, named in one language or in the other: a line after the player's text, the text given back, nothing twice", async () => {
        const systems = makeTempFolder();
        cpSync(join(import.meta.dirname, "systems", "fake"), join(systems, "fake"), { recursive: true });
        writeFileSync(join(systems, "fake", stalker.path), `${stalker.body}\n`);
        mkdirSync(join(systems, "fake", "translations", "it", "world", "creatures"), { recursive: true });
        writeFileSync(join(systems, "fake", "translations", "it", stalker.path), `---\nname: Cacciatore di canne\n---\n\n${stalker.translated}\n`);
        context = { ...context, systemFolders: [systems, ...context.systemFolders] };
        const layer = "layers/fake/world/creatures/Reed Stalker.md";
        await ok("write", "Cacciatore di canne#Coltello", "--layer", "--append", "--text", "È avvelenato.");
        expect(layerText(layer)).toBe("## Knife\n\nOne die.\n\nÈ avvelenato.\n");
        expect(await ok("show", "Reed Stalker")).toContain("### Coltello\n\nUn dado.\n\nÈ avvelenato.");
        await ok("write", "Reed Stalker#Knife", "--layer", "--append", "--text", "Brucia.");
        expect(await ok("show", "Reed Stalker")).toContain("### Coltello\n\nUn dado.\n\nÈ avvelenato.\n\nBrucia.");
        expect(await ok("show", "Reed Stalker#Coltello")).toContain("One die.\n\nÈ avvelenato.\n\nBrucia.");
        // The introduction too, the rest of the page still in the campaign's language.
        await ok("write", "Reed Stalker", "--layer", "--append", "--text", "Ha paura del fuoco.");
        expect(await ok("show", "Reed Stalker")).toContain("Un cacciatore magro.\n\nHa paura del fuoco.\n\n## Tratti\n\n### Fuga agile");
        await ok("write", "Reed Stalker", "--layer", "--text", "Un cacciatore magro.");
        await ok("write", "Reed Stalker#Coltello", "--layer", "--text", "Un dado.");
        expect(layerText(layer)).toBeUndefined();
        expect(await ok("validate")).toBe("No problems.");
    });
});

describe("SYS-11: a layer over a translated page never gives a text to another section, nor a secret to the player (T-645)", () => {
    const file = "layers/fake/world/creatures/Reed Stalker.md";
    const own = "A thin hunter.\n\n## Traits\n\n### Nimble Escape\n\nIt slips away.\n\n## Actions\n\n### Knife\n\nOne die.\n\n## Legendary Actions\n\n### Knife (legendary)\n\nTwo dice.";
    const translated = "Un cacciatore magro.\n\n## Tratti\n\n### Fuga agile\n\nSguscia via.\n\n## Azioni\n\n### Coltello\n\nUn dado.\n\n## Azioni leggendarie\n\n### Coltello\n\nDue dadi.";

    beforeEach(() => {
        const systems = makeTempFolder();
        cpSync(join(import.meta.dirname, "systems", "fake"), join(systems, "fake"), { recursive: true });
        writeFileSync(join(systems, "fake", "world", "creatures", "Reed Stalker.md"), `${own}\n`);
        mkdirSync(join(systems, "fake", "translations", "it", "world", "creatures"), { recursive: true });
        writeFileSync(join(systems, "fake", "translations", "it", "world", "creatures", "Reed Stalker.md"), `---\nname: Cacciatore di canne\n---\n\n${translated}\n`);
        context = { ...context, systemFolders: [systems] };
    });

    it("of two sections with one translated title, the first alone is known by it: a line for the second never lands on the first", async () => {
        await ok("write", "Reed Stalker#Knife (legendary)", "--layer", "--append", "--text", "Brucia.");
        expect(await ok("show", "Reed Stalker")).toContain("### Knife\n\nOne die.\n\n## Legendary Actions\n\n### Knife (legendary)\n\nTwo dice.\n\nBrucia.");
        await ok("write", "Reed Stalker", "--layer", "--reset");
        await ok("write", "Reed Stalker#Coltello", "--layer", "--append", "--text", "Punge.");
        expect(await ok("show", "Reed Stalker")).toContain("### Coltello\n\nUn dado.\n\nPunge.\n\n## Azioni leggendarie\n\n### Coltello\n\nDue dadi.");
    });

    it.each([["Knife"], ["Coltello"]])("a secret called %s, as a section of the page, is refused, and one written by hand stays a secret beside it", async (title) => {
        expect(await refused("write", `Reed Stalker#${title}`, "--layer", "--secret", "--text", "Teme il sale.")).toBe(
            '"Knife" is a section of Reed Stalker, not a secret: write it without secret, or give the secret another name. Nothing changed.',
        );
        expect(layerText(file)).toBeUndefined();
        handWrite(file, `> [!secret] ${title}\n> Teme il sale.\n`);
        const shown = await ok("show", "Reed Stalker");
        expect(shown).toContain("### Coltello\n\nUn dado.");
        expect(shown).toContain(`> [!secret] ${title}\n> Teme il sale.`);
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "creature=[[Reed Stalker]]");
        expect(await ok("view", "Ettore")).not.toContain("Teme il sale");
        expect(await ok("view", "Reed Stalker")).not.toContain("Teme il sale");
    });

    it("a layer that writes one section by both its titles, as an old one may, keeps the two texts", async () => {
        handWrite(file, "## Knife\n\nTre dadi.\n\n## Coltello\n\nQuattro dadi.\n");
        await ok("write", "Reed Stalker#Knife", "--layer", "--append", "--text", "Brucia.");
        await ok("write", "Reed Stalker#Coltello", "--layer", "--append", "--text", "Punge.");
        expect(layerText(file)).toBe("## Knife\n\nTre dadi.\n\nBrucia.\n\n## Coltello\n\nQuattro dadi.\n\nPunge.\n");
    });

    it("validate names a section a layer writes by both its titles, with the way to leave one, and no secret called as one (T-660)", async () => {
        handWrite(file, "## Knife\n\nTre dadi.\n\n## Coltello\n\nQuattro dadi.\n\n## Traits\n\n### Pack\n\nIn due.\n");
        expect(await ok("show", "Reed Stalker")).toContain("### Coltello\n\nQuattro dadi.");
        const problem = 'The layer over Reed Stalker writes one section twice, by its two titles, "Knife" and "Coltello": the player reads only the text under "Coltello".';
        const said = await runCommandLine(["validate"], context);
        expect(said.output).toContain(`${file}: ${problem}`);
        expect(said.output).toContain('write "Reed Stalker#Knife", layer, with an empty text');
        await ok("write", "Reed Stalker#Knife", "--layer", "--text", "");
        expect(layerText(file)).toBe("## Coltello\n\nQuattro dadi.\n\n## Traits\n\n### Pack\n\nIn due.\n");
        expect((await runCommandLine(["validate"], context)).output).toBe("No problems.");
        handWrite(file, "## Knife\n\nTre dadi.\n\n> [!secret] Coltello\n> Teme il sale.\n");
        expect((await runCommandLine(["validate"], context)).output).toBe("No problems.");
    });

    it("a text that goes on from the translation's is kept from the system's own, so that it holds in any language", async () => {
        await ok("write", "Reed Stalker#Fuga agile", "--layer", "--text", "Sguscia via.\n\nSempre.");
        expect(layerText(file)).toBe("## Nimble Escape\n\nIt slips away.\n\nSempre.\n");
        expect(await ok("show", "Reed Stalker")).toContain("### Fuga agile\n\nSguscia via.\n\nSempre.");
        await ok("config", "language", "en");
        expect(await ok("show", "Reed Stalker")).toContain("### Nimble Escape\n\nIt slips away.\n\nSempre.");
    });

    it("a row added under a table stays in it, in both texts", () => {
        const page: Page = { name: "Rope", type: "item", path: "world/items/Rope.md", fields: {}, body: "| m | kg |\n|---|---|\n| 10 | 2 |", system: "fake", translated: "| metri | chili |\n|---|---|\n| 10 | 2 |" };
        const merged = layeredPage(page, { fields: {}, body: `${page.body}\n| 20 | 4 |` }, "layer");
        expect([merged.body, merged.translated]).toEqual([`${page.body}\n| 20 | 4 |`, `${page.translated ?? ""}\n| 20 | 4 |`]);
    });
});

describe("SYS-11: a layer's section with sections under it", () => {
    const stalkerLayer = "layers/fake/world/creatures/Reed Stalker.md";
    const traits = "## Traits\n\n### Nimble Escape\n\nIt slips away after it strikes.";
    const actions = "## Actions\n\nIt strikes once.\n\n### Knife\n\nOne die and two.";

    // The fake system with a creature whose sections hold others, as a game's creatures do.
    beforeEach(() => {
        const systems = makeTempFolder();
        cpSync(join(import.meta.dirname, "systems", "fake"), join(systems, "fake"), { recursive: true });
        writeFileSync(join(systems, "fake", "world", "creatures", "Reed Stalker.md"), `---\ngrit: 5/5\n---\n\nA thin hunter of the reeds.\n\n${traits}\n\n${actions}\n`);
        context = { ...context, systemFolders: [systems, ...context.systemFolders] };
    });

    it("adds a section written under one the page has inside that one, where the system's sections stay, and names it alone", async () => {
        expect(await ok("write", "Reed Stalker#Traits", "--layer", "--text", "### Pack\n\nIt fights better beside another.")).toContain('wrote "Traits"');
        expect(layerText(stalkerLayer)).toBe("## Traits\n\n### Pack\n\nIt fights better beside another.\n");
        const shown = await ok("show", "Reed Stalker");
        expect(shown).toContain(`${traits}\n\n### Pack\n\nIt fights better beside another.\n\n${actions}`);
        expect(shown).toContain(`with its layer ${stalkerLayer}: the section Pack. write`);
        // Written again it would be there twice; the heading it lies under has no text of its own to give back.
        expect(await refused("write", "Reed Stalker#Traits", "--layer", "--text", "### Pack\n\nIt fights better beside two.")).toBe(
            `The campaign's layer over Reed Stalker would hold "Pack" twice, and each section is written once: to change it, write Reed Stalker#Pack with layer; for a new one, pick another name. Nothing changed.`,
        );
        expect(await refused("write", "Reed Stalker#Traits", "--layer", "--text", "")).toBe(
            `The campaign's layer over Reed Stalker has no "Traits" of its own to remove: what the layer writes under it, Pack, goes by its own name. Nothing changed.`,
        );
        await ok("write", "Reed Stalker#Pack", "--layer", "--text", "It fights better beside two.");
        expect(await ok("show", "Reed Stalker#Pack")).toContain("It fights better beside two.");
        // Emptied, it leaves no heading behind: the layer is gone, and the page says no change.
        expect(await ok("write", "Reed Stalker#Pack", "--layer", "--text", "")).toContain("The campaign's layer over Reed Stalker is empty now, and its file is gone");
        expect(layerText(stalkerLayer)).toBeUndefined();
        expect(await ok("show", "Reed Stalker")).not.toContain("The campaign changes it");
    });

    it("keeps of a section written back whole only what differs from the system's, each section by its name", async () => {
        await ok("write", "Reed Stalker#Traits", "--layer", "--text", "### Nimble Escape\n\nIt slips away after it strikes.\n\n### Pack\n\nIt fights better beside another.");
        expect(layerText(stalkerLayer)).toBe("## Traits\n\n### Pack\n\nIt fights better beside another.\n");
        await ok("write", "Reed Stalker#Actions", "--layer", "--text", "It strikes twice.\n\n### Knife\n\nTwo dice.\n\n### Claw\n\nOne die.");
        const shown = await ok("show", "Reed Stalker");
        expect(shown).toContain("## Actions\n\nIt strikes twice.\n\n### Knife\n\nTwo dice.\n\n### Claw\n\nOne die.");
        expect(shown).toContain("the sections Pack, Actions, Knife, Claw");
        expect(shown).not.toContain("One die and two.");
        // Its own text given back, what the layer writes under it stays.
        expect(await ok("write", "Reed Stalker#Actions", "--layer", "--text", "")).toContain('removed "Actions"');
        expect(await ok("show", "Reed Stalker")).toContain("## Actions\n\nIt strikes once.\n\n### Knife\n\nTwo dice.\n\n### Claw\n\nOne die.");
        expect(await ok("validate")).toBe("No problems.");
    });

    it("adds a section the page lacks with the sections written under it, and takes it away with the last of them", async () => {
        await ok("write", "Reed Stalker#Lair", "--layer", "--text", "### Traps\n\nPits under the reeds.");
        const shown = await ok("show", "Reed Stalker");
        expect(shown).toContain(`${actions}\n\n## Lair\n\n### Traps\n\nPits under the reeds.`);
        expect(shown).toContain("the section Traps. write");
        await ok("write", "Reed Stalker#Traps", "--layer", "--text", "");
        expect(layerText(stalkerLayer)).toBeUndefined();
    });

    it("reads a heading written by hand with no text as no change: the system's text under that name stays", async () => {
        handWrite(stalkerLayer, "## Actions\n\n## Traits\n");
        const shown = await ok("show", "Reed Stalker");
        expect(shown).toContain(`${traits}\n\n${actions}`);
        expect(shown).toContain(`with its layer ${stalkerLayer}: nothing yet. write`);
    });
});

describe("SYS-11: the merged page is the system's wherever a rule reads it", () => {
    it("a vocation with a layer on one section keeps its table, and gives the campaign's text of that knack", async () => {
        await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "vocations=[[Scout]] 2");
        await ok("write", "Scout#Keen Eye", "--layer", "--text", "Notice with an edge, and in the dark too.");
        const shown = await ok("show", "Lena");
        expect(shown).toContain("knacks Keen Eye, Quiet Step");
        expect(shown).toContain("lore tracks");
        expect(await ok("show", "Lena#Keen Eye")).toContain("Notice with an edge, and in the dark too.");
    });

    it("a page the system puts in every sheet works out its formula as the layer writes it (DAT-13)", async () => {
        // The fake system with Bare Hands in every sheet's equipped too, whose parry the guard adds up (PRO-5).
        const systems = makeTempFolder();
        cpSync(join(import.meta.dirname, "systems", "fake"), join(systems, "fake"), { recursive: true });
        const yaml = join(systems, "fake", "system.yaml");
        writeFileSync(yaml, readFileSync(yaml, "utf8").replace("  kit: [Bare Hands]\n", "  kit: [Bare Hands]\n  equipped: [Bare Hands]\n"));
        context = { ...context, systemFolders: [systems, ...context.systemFolders] };
        await ok("write", "Gara", "--type", "character", ...["role=pc", "vocations=[[Warden]] 1", "might=3", "grace=5"].flatMap((field) => ["--set", field]));
        expect(await ok("show", "Gara")).toContain("guard 8");
        await ok("write", "Bare Hands", "--layer", "--set", "parry=1 + grace-bonus");
        expect(await ok("show", "Gara")).toContain("guard 10");
        await ok("write", "Bare Hands", "--layer", "--unset", "parry");
        expect(await ok("show", "Gara")).toContain("guard 8");
    });
});

describe("SYS-11: validate, the rules' version, saves and exports", () => {
    it("reports a layer over no page and one that does not read, and the commands go on", async () => {
        handWrite("layers/fake/world/creatures/Nessuno.md", "---\ngrit: 1/1\n---\n");
        handWrite(houndLayer, "---\ngrit: [1\n---\n");
        handWrite("layers/fake/world/items/Hardtack.md", "---\nuses: 2/2\ntags: [cibo]\n---\n");
        const output = await ok("validate");
        expect(output).toContain(
            "layers/fake/world/creatures/Nessuno.md: This layer lies over no page of the system fake, which has no page at that path in the rules the campaign plays: it changes nothing. Fix: move it to the path of the page it is for",
        );
        expect(output).toContain("A layer in layers/fake: The frontmatter of world/creatures/Bog Hound.md is not valid YAML");
        expect(output).toContain("layers/fake/world/items/Hardtack.md: The layer over Hardtack writes uses, tags, which a layer cannot change");
        expect(await ok("show", "Zanna")).toContain("grit: 9/9");
        expect(await ok("show", "Hardtack")).toContain("It also writes uses, tags, which a layer cannot change: validate says why.");
    });

    it("VER-3: a layer follows the page's path in the version of the rules the campaign plays", async () => {
        await ok("write", "Rushlight", "--layer", "--set", "heft=0.2 kg");
        expect(layerText("layers/fake/world/items/Rushlight.md")).toBe("---\nheft: 0.2 kg\n---\n");
        await ok("config", "ruleset", "second");
        const shown = await ok("show", "Rushlight");
        expect(shown).toContain("burns four hours under the second rules");
        expect(shown).toContain("heft: 0.2 kg");
    });

    it("a save holds the layers and a load brings them back", async () => {
        await ok("config", "saves", "free");
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12");
        makeSave(folder, context, undefined, "con lo strato");
        await ok("write", "Bog Hound", "--layer", "--unset", "grit");
        expect(layerText()).toBeUndefined();
        await ok("save", "load", "1");
        expect(layerText()).toBe("---\ngrit: 12/12\n---\n");
        expect(await ok("show", "Zanna")).toContain("grit: 12/12");
    });

    it("ADV-8: an adventure exported carries the layers as they are now, at the page's path, and says so", async () => {
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12");
        makeSave(folder, context, undefined, "session zero");
        await ok("write", "Bog Hound", "--layer", "--set", "grit=14/14");
        const output = await ok("package", "export");
        expect(output).toContain("1 pages, from the save 1 - save. It carries the campaign's layers over pages of the game system, as they are now: Bog Hound (creature).");
        const read = readAdventureZip(readFileSync(join(folder, "exports", "Guadoscuro.adventure.zip")), "Guadoscuro.adventure.zip");
        expect(new TextDecoder().decode(read.layers["world/creatures/Bog Hound.md"])).toBe("---\ngrit: 14/14\n---\n");
    });
});
