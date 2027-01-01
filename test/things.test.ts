// Only things that exist in the lists of things (CON-13, D-611): write refuses text and links to no page in inventory, contains and equipped, naming the pages each
// may mean, never linking one by itself; a new thing is written in the hands of who holds it with in; validate tells the same entries. The fake system, in Italian here.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { type Page, strayThing, type World } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, testContext, testSystemFolders } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    const systems = makeTempFolder();
    cpSync(join(testSystemFolders[1], "fake"), join(systems, "fake"), { recursive: true });
    const titles: Record<string, string> = {
        "items/Rushlight.md": "Torcia",
        "items/Lantern.md": "Lanterna",
        "items/Coil of Rope.md": "Rotolo di corda",
        "items/Hollow Sack.md": "Sacco",
        "items/Hardtack.md": "Galletta",
        "items/Tallow.md": "Sego",
        "items/Ox Band.md": "Fascia",
        "items/Iron Ring.md": "Anello di ferro",
        // Two types by one name: an inventory holds only the item.
        "items/Buckler.md": "Scudo",
        "topics/Warden.md": "Scudo",
    };

    for (const [path, title] of Object.entries(titles)) {
        const file = join(systems, "fake", "translations", "it", "world", path);
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, `---\nname: ${title}\n---\n\nTesto in italiano.\n`);
    }

    // Two things that keep something of their own through their base (T-614): a counter without a maximum, and room for others.
    writeFileSync(join(systems, "fake", "world", "items", "Glowstone.md"), "---\nglow: 2\nheft: 1 kg\n---\n\nA stone that glows.\n");
    writeFileSync(join(systems, "fake", "world", "items", "Chip Case.md"), "---\noption-slots: 2\nheft: 1 kg\n---\n\nA case with two slots.\n");

    folder = makeTempFolder();
    context = { ...testContext(folder), systemFolders: [systems, ...testSystemFolders] };
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Lena", "--type", "character", "--set", "role=companion");
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("write", "Mulino", "--type", "place");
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

function file(path: string): string
{
    return readFileSync(join(folder, "world", path), "utf8");
}

describe("CON-13: write refuses what names no page", () => {
    it.each([
        ["text", "characters/Lena.md", "Lena", "inventory", "una pietra lucente"],
        ["text with a number", "characters/Lena.md", "Lena", "inventory", "pietre lucenti 3"],
        ["a link to no page in an inventory", "characters/Lena.md", "Lena", "inventory", "[[Pietra lucente]]"],
        ["a link to no page in a place", "places/Mulino.md", "Mulino", "contains", "[[Bruna]]"],
        ["a link to no page in equipped", "characters/Lena.md", "Lena", "equipped", "[[Pugnale]]"],
        ["text in equipped", "characters/Lena.md", "Lena", "equipped", "un pugnale"],
    ])("refuses %s, and writes nothing", async (_case, path, holder, field, entry) => {
        const before = file(path);
        expect(await refused("write", holder, "--add", `${field}=${entry}`)).toContain(`"${entry}" is no page: ${field} lists only pages that exist, of the campaign or of the system.`);
        expect(file(path)).toBe(before);
    });

    it("names the pages an entry may mean, with the two ways out said once, and links none by itself", async () => {
        expect(await refused("write", "Lena", "--add", "inventory=una lanterna")).toBe(
            '"una lanterna" is no page: inventory lists only pages that exist, of the campaign or of the system. "una lanterna" may be Lantern «Lanterna» (item). '
                + 'Give the one meant as a link with how many, such as inventory="[[Lantern|Lanterna]] <how many>"; if it is a new thing, '
                + "write its page with who holds it: "
                + 'write "<name>", type item, in Lena. Nothing changed.',
        );
        // With no page to propose, only the new thing, and find.
        expect(await refused("write", "Lena", "--add", "inventory=un sasso liscio")).toBe(
            '"un sasso liscio" is no page: inventory lists only pages that exist, of the campaign or of the system. If it is a new thing, write its page with who holds it: '
                + 'write "<name>", type item, in Lena; if it has a page by another name, find shows it. Nothing changed.',
        );
        // Two at once: each with its pages, the ways once.
        const two = await refused("write", "Lena", "--add", "inventory=una lanterna", "--add", "inventory=due torce");
        expect(two).toContain('"una lanterna" and "due torce" are no pages');
        expect(two).toContain('"due torce" may be, by a word alike: Rushlight «Torcia» (item); none is sure');
        expect(two.match(/if it is a new thing/g)).toHaveLength(1);
        // A place may hold more than items.
        expect(await refused("write", "Mulino", "--add", "contains=[[Bruna]]")).toContain('write "<name>", type item (or character, place), in Mulino');
        // The link given with the words as label is taken.
        await ok("write", "Lena", "--add", "inventory=[[Lantern|una lanterna]]");
        expect(file("characters/Lena.md")).toContain('"[[Lantern|una lanterna]]"');
    });

    it.each([
        ["one by its whole name, as a word", "una lanterna", ["Lantern"]],
        ["the longest name first", "un rotolo di corda e una lanterna", ["Coil of Rope", "Lantern"]],
        ["of two types by one name, the one the list holds", "uno scudo", ["Buckler"]],
        ["one whose name is a word but for its ending, the plural", "due torce", ["Rushlight"]],
        ["none for a name that only begins with a word", "un anello d'oro", []],
        ["those alike only without a name inside", "una lanterna e due torce", ["Lantern"]],
        ["none for a word that only begins alike far less", "un sacchetto", []],
        ["none for a name inside a word", "una galletteria", []],
        ["none", "un sasso liscio", []],
        // Sego, the shortest, left out; between two names as long, the shorter key first.
        ["at most five", "lanterna, sacco, galletta, sego, fascia e anello di ferro", ["Iron Ring", "Lantern", "Hardtack", "Ox Band", "Hollow Sack"]],
    ])("finds as candidates %s", async (_case, entry, names) => {
        const output = await refused("write", "Lena", "--add", `inventory=${entry}`);
        const meant = /may be(?:, by a word alike:)? (.*?)(?:\. Give|; none is sure)/.exec(output)?.[1] ?? "";
        expect(meant === "" ? [] : meant.split("), ").map((one) => one.replace(/ «.*$| \(.*$/, "")), output).toEqual(names);
    });

    it("finds a name as a run of characters in a script without spaces, and as a whole word in one with them", () => {
        const page = (name: string, title: string): Page => ({ name, title, type: "item", path: `world/items/${name}.md`, fields: {}, body: "", system: "fake" });
        const world: World = { root: "", pages: [], problems: [], system: { name: "fake", title: "fake", language: "en", fields: {}, pages: [page("Chain Mail", "鎖帷子"), page("Bow", "Arco")] } };
        const named = (words: string): string[] => strayThing(world, { name: "Lena", type: "character" }, "inventory", words)?.candidates.map((one) => one.name) ?? [];
        expect(named("古い鎖帷子")).toEqual(["Chain Mail"]);
        expect(named("un arco corto")).toEqual(["Bow"]);
        expect(named("un arcobaleno")).toEqual([]);
    });
});

describe("CON-13: after the game of T-392", () => {
    it("gives no entry ready for the pages a word only looks like, in write and in validate", async () => {
        const refusal = await refused("write", "Lena", "--add", "inventory=torce 2");
        expect(refusal).toContain('"torce 2" may be, by a word alike: Rushlight «Torcia» (item); none is sure: give the one meant as [[<name>|<your words>]] 2, or find "torce".');
        expect(refusal).not.toContain("such as inventory=");
        writeFileSync(join(folder, "world", "characters", "Lena.md"), "---\nrole: companion\ninventory: ['due torce']\n---\n");
        const problems = await ok("validate");
        expect(problems).toContain('It may be, by a word alike: Rushlight «Torcia» (item); none is sure: give the one meant as [[<name>|<your words>]], or find "due torce". Fix: write Lena');
        expect(problems).not.toContain("[[Rushlight|");
    });

    it("gives goods by the page's own words and how many, never the words of the entry, whose number in words counts nothing (STK-3)", async () => {
        const refusal = await refused("write", "Lena", "--add", "inventory=la lanterna di bordo");
        expect(refusal).toContain('Give the one meant as a link with how many, such as inventory="[[Lantern|Lanterna]] <how many>"');
        expect(refusal).not.toContain("|la lanterna di bordo]]");
    });

    it("says that a page is named without brackets, where a command takes one", async () => {
        await ok("write", "Pugnale runico", "--type", "item", "--in", "Lena");
        expect(await refused("move", "[Pugnale runico]", "--to", "Ettore")).toBe("There is no page named [Pugnale runico]. A page is given by its name, without brackets: Pugnale runico. Nothing moved.");
        expect(await refused("show", "[Pugnale runico]")).toContain("A page is given by its name, without brackets: Pugnale runico.");
        expect(await refused("write", "[Pugnale runico]", "--set", "weight=1")).toContain("A page is given by its name, without brackets: Pugnale runico.");
        expect(await refused("move", "Pugnale nero", "--to", "Ettore")).not.toContain("brackets");
    });
});

describe("CON-13: a new thing written in the hands of who holds it, with in", () => {
    it("writes an item and puts it in a character's inventory, and a character in a place, in one call", async () => {
        expect(await ok("write", "Pugnale del nonno", "--type", "item", "--in", "Lena")).toContain("Pugnale del nonno is in Lena.");
        expect(file("characters/Lena.md")).toContain('"[[Pugnale del nonno]]"');
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--in", "[[Mulino]]");
        expect(file("places/Mulino.md")).toContain('"[[Bruna]]"');
        // Written again where it is: nothing to move.
        await ok("write", "Pugnale del nonno", "--set", "weight=1", "--in", "Lena");
        expect(file("characters/Lena.md").match(/Pugnale del nonno/g)).toHaveLength(1);
        // A thing of its own is one: no count is asked for it, as for goods.
        const refusal = await refused("write", "Ettore", "--add", "inventory=il pugnale del nonno");
        expect(refusal).toContain('such as inventory="[[Pugnale del nonno|il pugnale del nonno]]"; if it is a new thing');
    });

    it("refuses before writing anything a page that exists elsewhere, with the call to move, and a holder that is not there or cannot hold it", async () => {
        await ok("write", "Pugnale del nonno", "--type", "item", "--in", "Lena");
        expect(await refused("write", "Pugnale del nonno", "--set", "weight=1", "--in", "Ettore")).toBe(
            'Pugnale del nonno exists and is in Lena: in is for a new page. To put it in Ettore, move, page "Pugnale del nonno", to Ettore. Nothing changed.',
        );
        expect(file("items/Pugnale del nonno.md")).not.toContain("weight");
        expect(await refused("write", "Cantina", "--type", "place", "--in", "Lena")).toBe("Lena is a character: a place goes only into a place. Nothing changed.");
        expect(await refused("write", "Cantina", "--type", "place", "--in", "Nessuno")).toContain("There is no page named Nessuno to hold Cantina");
        expect(await refused("write", "Carro", "--type", "item", "--add", "contains=[[Lena]]", "--in", "Lena")).toContain("a thing is never inside itself");
        expect(existsSync(join(folder, "world", "places", "Cantina.md"))).toBe(false);
        expect(existsSync(join(folder, "world", "items", "Carro.md"))).toBe(false);
    });
});

describe("CON-13: after the game of Elena, 3 December (T-394)", () => {
    it("notes an item born with only a base of the system and nothing of its own, with the system's page to list instead; followed, validate is clean", async () => {
        const note = "Lume has nothing of its own beyond Lantern, an item of the system fake: a thing with no story of its own is listed as the system's page with your words as its label, such as ";
        const born = await ok("write", "Lume", "--type", "item", "--set", "item=[[Lantern]]", "--in", "Lena");
        expect(born).toContain(`${note}write Lena, remove inventory="[[Lume]]", add inventory="[[Lantern|Lume]]"; a page of its own is for a thing with a story, which its text tells.`);
        await ok("write", "Lena", "--remove", "inventory=[[Lume]]", "--add", "inventory=[[Lantern|Lume]]");
        expect(await ok("validate")).toBe("No problems.");
        // A note, never a refusal; with no holder, where it is held.
        expect(await ok("write", "Lucerna", "--type", "item", "--set", "item=[[Lantern]]")).toContain('such as inventory="[[Lantern|Lucerna]]" where it is held;');
        // A text, a field of its own, or a base of the campaign: a thing with a story, said nothing.
        expect(await ok("write", "Lanterna del faro", "--type", "item", "--set", "item=[[Lantern]]", "--text", "Ha guidato le barche per trent'anni.")).not.toContain("nothing of its own");
        expect(await ok("write", "Lanterna cieca", "--type", "item", "--set", "item=[[Lantern]]", "--set", "weight=2")).not.toContain("nothing of its own");
        expect(await ok("write", "Lucernina", "--type", "item", "--set", "item=[[Lucerna]]")).not.toContain("nothing of its own");
    });

    it.each([
        ["uses with a maximum", "Herb Pouch"],
        ["a counter without a maximum", "Glowstone"],
        ["room for other things", "Chip Case"],
        ["what it holds weighing nothing", "Hollow Sack"],
        ["an empty list of what it holds, with no measure", "Cart"],
    ])("says nothing of a thing whose base gives it %s (T-614)", async (_case, base) => {
        const born = await ok("write", "Il suo", "--type", "item", "--set", `item=[[${base}]]`, "--in", "Lena");
        expect(born).not.toContain("No page for");
        expect(born).not.toContain("nothing of its own");
    });

    it("refuses a link to an alias in every list of things, as validate tells it, with the link to the page's name and the alias as its label (LNK-4)", async () => {
        await ok("write", "Spada corta di Aldo", "--type", "item", "--set", "aliases=[Spadino]", "--text", "La spada di Aldo.");
        await ok("write", "Bertoldo", "--type", "character", "--set", "role=npc", "--set", "aliases=[Berto]");
        const lena = file("characters/Lena.md");
        expect(await refused("write", "Lena", "--add", "inventory=[[Spadino]]")).toContain('may be Spada corta di Aldo (item). Give the one meant as a link with your words as its label, such as inventory="[[Spada corta di Aldo|Spadino]]"');
        expect(await refused("write", "Lena", "--add", "equipped=[[Spadino]]")).toContain('such as equipped="[[Spada corta di Aldo|Spadino]]"');
        expect(await refused("write", "Mulino", "--add", "contains=[[Berto]]")).toContain('such as contains="[[Bertoldo|Berto]]"');
        expect(file("characters/Lena.md")).toBe(lena);
        // The same entry by hand: validate tells it once, and its remedy is one write takes.
        writeFileSync(join(folder, "world", "characters", "Lena.md"), "---\nrole: companion\ninventory: ['[[Spadino]]']\n---\n");
        const problems = await ok("validate");
        expect(problems).toContain('Lena lists "[[Spadino]]" in inventory, which is no page: inventory lists only pages that exist. It may be Spada corta di Aldo (item).');
        expect(problems).toContain('such as write Lena, remove inventory="[[Spadino]]", add inventory="[[Spada corta di Aldo|Spadino]]"');
        expect(problems).toMatch(/^1 problem:/);
        await ok("write", "Lena", "--remove", "inventory=[[Spadino]]", "--add", "inventory=[[Spada corta di Aldo|Spadino]]");
        expect(await ok("validate")).toBe("No problems.");
    });

    it("gives what a character has equipped as a link alone, never goods with how many (STK-1)", async () => {
        expect(await refused("write", "Lena", "--add", "equipped=una lanterna")).toContain('such as equipped="[[Lantern|una lanterna]]"');
    });

    it("fixes a kind listed twice and a kind of the campaign without its count in two calls write takes, keeping the master's word (STK-10, STK-13)", async () => {
        await ok("write", "Pane", "--type", "item");
        await ok("write", "Mulino", "--add", "contains=[[Pane]] 3");
        writeFileSync(join(folder, "world", "characters", "Lena.md"), "---\nrole: companion\ninventory: ['[[Rushlight|Torcia]]', '[[Rushlight]] 2']\n---\n");
        writeFileSync(join(folder, "world", "characters", "Ettore.md"), "---\nrole: pc\ninventory: ['[[Pane]]']\n---\n");
        const problems = await ok("validate");
        expect(problems).toContain('Fix: write Lena, remove inventory=[[Rushlight]], which takes every entry of it, then write Lena, add inventory="[[Rushlight|Torcia]] 3".');
        expect(problems).toContain('Fix: if Pane is a kind, write Ettore, remove inventory=[[Pane]], then write Ettore, add inventory="[[Pane]] 1"; if it is one thing');
        await ok("write", "Lena", "--remove", "inventory=[[Rushlight]]");
        await ok("write", "Lena", "--add", "inventory=[[Rushlight|Torcia]] 3");
        await ok("write", "Ettore", "--remove", "inventory=[[Pane]]");
        await ok("write", "Ettore", "--add", "inventory=[[Pane]] 1");
        expect(await ok("validate")).toBe("No problems.");
    });
});

describe("CON-13: validate", () => {
    it("tells text and links to no page in the lists of things, with the pages each may mean, once each", async () => {
        writeFileSync(join(folder, "world", "characters", "Lena.md"), "---\nrole: companion\ninventory: ['una lanterna', '[[Pietra]]']\nequipped: ['[[Pietra]]']\n---\n");
        writeFileSync(join(folder, "world", "places", "Mulino.md"), "---\ncontains: ['[[Bruna]]']\n---\n");
        const problems = await ok("validate");
        expect(problems).toContain(
            'Lena lists "una lanterna" in inventory, which is no page: inventory lists only pages that exist. It may be Lantern «Lanterna» (item). Fix: give the one meant as a link with '
                + 'how many, such as write Lena, remove inventory="una lanterna", add inventory="[[Lantern|Lanterna]] <how many>"; '
                + 'for a new thing, write Lena, remove inventory="una lanterna", then write "<name>", type item, in Lena.',
        );
        expect(problems).toContain('Lena lists "[[Pietra]]" in equipped, which is no page');
        expect(problems).toContain('Mulino lists "[[Bruna]]" in contains, which is no page');
        expect(problems).not.toContain("links to [[Pietra]], which does not exist");
    });
});
