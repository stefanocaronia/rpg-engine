// The system's lists of pages (SYS-14, D-614): page-lists gives each list its type of pages, or section; write links what names one and refuses the rest, validate and
// the check of an adventure tell the same; a system whose formulas open an undeclared list as pages does not load. The fake system, in Italian here.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { strayThingsOf } from "../src/commands/shared/books/adventures.ts";
import { campaignSystem, campaignWorld } from "../src/commands/shared/campaign/world.ts";
import { sheetData } from "../src/commands/shared/sheet/shown/index.ts";
import type { Context } from "../src/core/context.ts";
import { listItems } from "../src/core/formula/index.ts";
import type { Page } from "../src/pages/index.ts";
import { installedSystems } from "../src/systems/index.ts";
import { inPlay, makeTempFolder, testContext, testSystemFolders } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    const systems = makeTempFolder();
    cpSync(join(testSystemFolders[1], "fake"), join(systems, "fake"), { recursive: true });
    // The knacks as sections of the vocations' pages, for these tests alone.
    const yaml = join(systems, "fake", "system.yaml");
    writeFileSync(yaml, readFileSync(yaml, "utf8").replace("  bound: item\n", "  bound: item\n  knacks: section\n"));
    // The translation orders its sections otherwise, as the Italian fighting styles: the system's words say which is which.
    const words = join(systems, "fake", "words", "it.yaml");
    writeFileSync(words, readFileSync(words, "utf8").replace("words:\n", "words:\n  Steady Hand: Mano ferma\n  Iron Lung: Polmone di ferro\n"));
    const translations: Record<string, string> = {
        "topics/Warden.md": "---\nname: Guardiano\n---\n\nIl Guardiano.\n\n## Polmone di ferro\n\nSenz'aria.\n\n## Mano ferma\n\nUn colpo.\n",
        "topics/Scout.md": "---\nname: Esploratore\n---\n\nL'Esploratore.\n",
    };

    for (const [path, text] of Object.entries(translations)) {
        const file = join(systems, "fake", "translations", "it", "world", path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, text);
    }

    folder = makeTempFolder();
    context = { ...testContext(folder), systemFolders: [systems, ...testSystemFolders] };
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--text", "Un pastore.\n\n## Occhio lesto\n\nVede lontano.");
});

async function rpg(...args: string[]): Promise<{ exitCode: number; output: string; }>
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

function ettore(): string
{
    return readFileSync(join(folder, "world", "characters", "Ettore.md"), "utf8");
}

describe("SYS-14: write takes only pages of the list's type", () => {
    it("links a page by its name in the campaign's language, the level after it, and one by its own name", async () => {
        expect(await ok("write", "Ettore", "--add", "vocations=Guardiano 2")).toContain("Guardiano 2 is Warden: written as [[Warden|Guardiano]] 2.");
        await ok("write", "Ettore", "--add", "vocations=Scout 1");
        expect(ettore()).toContain('vocations:\n  - "[[Warden|Guardiano]] 2"\n  - "[[Scout]] 1"');
    });

    it("refuses a page of another type and a link to no page, naming those meant, and writes nothing", async () => {
        const before = ettore();
        const charm = await refused("write", "Ettore", "--add", "vocations=[[Iron Ring]] 1");
        expect(charm).toContain('"[[Iron Ring]] 1" is no topic page: vocations lists only topic pages that exist, of the campaign or of the system.');
        expect(charm).toContain("Nothing changed.");
        expect(await refused("write", "Ettore", "--add", "vocations=[[Guardian]] 1")).toContain("may be, by a word alike: Warden «Guardiano» (topic); none is sure");
        expect(await refused("write", "Ettore", "--add", "bound=[[Warden]]")).toContain("bound takes items, and Warden is topic");
        expect(ettore()).toBe(before);
    });

    it("takes the campaign's page of that name first, and a new one gets its page first", async () => {
        expect(await refused("write", "Ettore", "--add", "vocations=Pastore 1")).toContain('A new one gets its page first: write "<name>", type topic');
        await ok("write", "Guardiano", "--type", "topic", "--set", "category=vocation");
        await ok("write", "Ettore", "--add", "vocations=Guardiano 1");
        expect(ettore()).toContain('vocations:\n  - "[[Guardiano]] 1"');
    });
});

describe("SYS-14: a list of sections", () => {
    it("links a section by its title, in the page's language or in the campaign's, and keeps a section of who holds it as written", async () => {
        expect(await ok("write", "Ettore", "--add", "knacks=Mano ferma")).toContain("[[Warden#Steady Hand|Mano ferma]]");
        await ok("write", "Ettore", "--add", "knacks=Occhio lesto");
        await ok("write", "Ettore", "--add", "knacks=[[Oath of the Gate#Gatekeeper]]");
        expect(ettore()).toContain('knacks:\n  - "[[Warden#Steady Hand|Mano ferma]]"\n  - Occhio lesto\n  - "[[Oath of the Gate#Gatekeeper]]"');
        expect(await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--add", "knacks=Iron Lung")).toContain("[[Warden#Iron Lung]]");
        // A formula reads the section's name, never the label (FOR-2).
        expect(listItems(["[[Warden#Steady Hand|Mano ferma]]"]).map((item) => item.name)).toEqual(["Steady Hand"]);
    });

    it("refuses a section that no page has, and a link to a section its page lacks", async () => {
        expect(await refused("write", "Ettore", "--add", "knacks=Volo")).toContain(
            '"Volo" is no section: knacks lists sections of pages, each as [[<page>#<section>]], or by its name one of Ettore\'s own.',
        );
        expect(await refused("write", "Ettore", "--add", "knacks=[[Scout#Steady Hand]]")).toContain("may be [[Warden#Steady Hand]].");
    });
});

describe("SYS-14: a section several pages have is that of the one the holder lists (D-616)", () => {
    beforeEach(async () => {
        // Mano ferma is a section of Warden, by its translation, and of a vocation of the campaign.
        await ok("write", "Pastore", "--type", "topic", "--set", "category=vocation", "--text", "Il Pastore.\n\n## Mano ferma\n\nUn sasso.");
    });

    it("picks the section of the page the holder lists in its other page lists, and says which list chose it", async () => {
        await ok("write", "Ettore", "--add", "vocations=[[Warden]] 1");
        expect(await ok("write", "Ettore", "--add", "knacks=Mano ferma")).toContain('"Mano ferma" is the section of Warden, which vocations lists: written as [[Warden#Steady Hand|Mano ferma]].');
        await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--add", "vocations=Pastore 1");
        expect(await ok("write", "Lena", "--add", "knacks=Mano ferma")).toContain("written as [[Pastore#Mano ferma]].");
        expect(ettore()).toContain('knacks:\n  - "[[Warden#Steady Hand|Mano ferma]]"');
    });

    it("reads the lists the same write gives, by their names in the campaign's language too", async () => {
        expect(await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--add", "vocations=Guardiano 1", "--add", "knacks=Mano ferma")).toContain(
            "[[Warden#Steady Hand|Mano ferma]]",
        );
    });

    it("refuses with the candidates when the holder lists none of those pages, or more than one", async () => {
        expect(await refused("write", "Ettore", "--add", "knacks=Mano ferma")).toContain('"Mano ferma" is a section of more than one page');
        await ok("write", "Ettore", "--add", "vocations=[[Warden]] 1", "--add", "vocations=[[Pastore]] 1");
        const both = await refused("write", "Ettore", "--add", "knacks=Mano ferma");
        expect(both).toContain('"Mano ferma" may be [[Warden#Steady Hand]], [[Pastore#Mano ferma]]');
        expect(both).toContain("Nothing changed.");
    });

    it("reads the lists as the write leaves them, unset and remove too", async () => {
        await ok("write", "Ettore", "--add", "vocations=[[Warden]] 1");
        expect(await refused("write", "Ettore", "--unset", "vocations", "--add", "knacks=Mano ferma")).toContain("is a section of more than one page");
        expect(await ok("write", "Ettore", "--remove", "vocations=[[Warden]] 1", "--add", "vocations=[[Pastore]] 1", "--add", "knacks=Mano ferma")).toContain(
            "written as [[Pastore#Mano ferma]].",
        );
    });

    it("reads the lists the holder inherits, and takes of a page and its base, both with the section, the page", async () => {
        await ok("write", "Guardia", "--type", "creature", "--add", "vocations=[[Warden]] 1");
        expect(await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--set", "creature=[[Guardia]]", "--add", "knacks=Mano ferma")).toContain(
            "[[Warden#Steady Hand|Mano ferma]]",
        );
        await ok("write", "Ferro", "--type", "item", "--text", "Un ferro.\n\n## Presa\n\nSalda.");
        await ok("write", "Ferro vecchio", "--type", "item", "--set", "item=[[Ferro]]", "--set", "binding=true", "--text", "Arrugginito.\n\n## Presa\n\nScivola.");
        await ok("write", "Ettore", "--add", "bound=[[Ferro vecchio]]");
        expect(await ok("write", "Ettore", "--add", "knacks=Presa")).toContain("written as [[Ferro vecchio#Presa]].");
    });

    it("has validate give the link of the holder's own, for an entry written by hand", async () => {
        await ok("write", "Ettore", "--add", "vocations=[[Warden]] 1");
        const path = join(folder, "world", "characters", "Ettore.md");
        writeFileSync(path, ettore().replace("---\n\nUn pastore", "knacks: [Mano ferma]\n---\n\nUn pastore"));
        expect((await rpg("validate")).output).toContain('add knacks="[[Warden#Steady Hand|Mano ferma]]"');
    });
});

describe("SYS-14: the dashboard leads each entry to its page or section", () => {
    it("gives the sheet's list the page or the section of each entry, and the section reads in the campaign's language", async () => {
        await ok("write", "Ettore", "--add", "vocations=Guardiano 2", "--add", "knacks=Mano ferma", "--add", "knacks=Occhio lesto");
        const world = campaignWorld(folder, context);
        const ettorePage = world.pages.find((page) => page.name === "Ettore");
        const values = sheetData(world, campaignSystem(folder, context), ettorePage as Page).flatMap((group) => group.values);
        expect(values.find((value) => value.field === "vocations")).toMatchObject({ items: ["Guardiano 2"], pages: ["Warden"] });
        // The knacks the vocation gives lead to its page, Mano ferma once as it is Steady Hand; one of Ettore's own to his.
        expect(values.find((value) => value.field === "knacks")).toMatchObject({
            items: ["Steady Hand", "Iron Lung", "Occhio lesto"],
            pages: ["Warden#Steady Hand", "Warden#Iron Lung", "Ettore#Occhio lesto"],
        });
        const view = await ok("view", "Warden#Steady Hand");
        expect(view).toContain("Mano ferma");
        expect(view).toContain("Un colpo.");
    });
});

describe("SYS-14: validate and the check of an adventure tell the same", () => {
    it("reports an entry written by hand that names no page of the type, with the one meant", async () => {
        await ok("write", "Ettore", "--add", "vocations=Guardiano 2");
        const path = join(folder, "world", "characters", "Ettore.md");
        writeFileSync(path, ettore().replace('"[[Warden|Guardiano]] 2"', "Guardiano 2").replace("---\n\nUn pastore", "knacks: [Volo]\n---\n\nUn pastore"));
        const output = (await rpg("validate")).output;
        expect(output).toContain(
            'Ettore lists "Guardiano 2" in vocations as text, but it is Warden: an entry is a link to its page. Fix: write Ettore, remove vocations="Guardiano 2", add vocations="[[Warden|Guardiano]] 2".',
        );
        expect(output).toContain('Ettore lists "Volo" in knacks, which is no section of a page or of Ettore: knacks lists only those that exist.');
    });

    it("names what an adventure's pages list that is no page", () => {
        const text = "---\ntype: character\nvocations: [Pastore 1]\nknacks: [Mano ferma]\n---\n\nBruna.\n";
        const strays = strayThingsOf(campaignWorld(folder, context), { "world/characters/Bruna.md": new TextEncoder().encode(text) });
        expect(strays).toEqual(['Bruna, vocations: "Pastore 1"', 'Bruna, knacks: "Mano ferma" (may be [[Warden#Steady Hand]])']);
    });
});

describe("SYS-14: a system declares the lists its formulas open as pages", () => {
    const base = "title: one of our own\nlanguage: en\nfields: { hp: counter, gifts: list, tags: list, note: text }\nvalues: { tags: [a, b] }\n";

    function load(yaml: string): () => unknown
    {
        const systems = makeTempFolder();
        mkdirSync(join(systems, "own"));
        writeFileSync(join(systems, "own", "system.yaml"), yaml);
        return () => installedSystems([systems]);
    }

    it("loads with the list declared, and refuses one opened and undeclared", () => {
        const heavy = 'computed: {heavy: {needs: hp, formula: "count(gifts, weight = 3)"}}\n';
        expect(load(`${base}page-lists: {gifts: item}\n${heavy}`)).not.toThrow();
        expect(load(`${base}${heavy}`)).toThrow("computed.heavy: gifts is read as pages; declare it in page-lists with the type of its pages, such as gifts: topic.");
        expect(load(`${base}bonus-lists: [gifts]\n`)).toThrow("bonus-lists: gifts is read as pages");
        // has and count without a condition read only the names.
        expect(load(`${base}computed: {many: {needs: hp, formula: "count(gifts) + has(gifts, Ring)"}}\n`)).not.toThrow();
    });

    it("refuses a type that does not exist, a list of things, a field that is no list and a list of words", () => {
        expect(load(`${base}page-lists: {gifts: trinket}\n`)).toThrow("page-lists.gifts: trinket is no type of page;");
        expect(load(`${base}page-lists: {inventory: item}\n`)).toThrow("page-lists.inventory: inventory is a list of things, which holds only pages already; leave it out.");
        expect(load(`${base}page-lists: {note: topic}\n`)).toThrow("page-lists.note: note is not declared as a list in fields; declare it so, or leave it out.");
        expect(load(`${base}page-lists: {tags: topic}\n`)).toThrow("page-lists.tags: tags has values, entry-formulas or marks");
    });
});
