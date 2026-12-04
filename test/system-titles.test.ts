// A page of the game system found by its name in the campaign's language (SYS-13, D-610): by the commands that take a page and by the entries write adds to a list
// of things, after names and aliases, never by links, bases or formulas; find and validate. The fake system, translated into Italian here.
import { cpSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { campaignWorld } from "../src/commands/shared/campaign/world.ts";
import type { Context } from "../src/core/context.ts";
import { baseChain, entryPage, findPage, namedEntry, pageCalled, systemPageNamed } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, testContext, testSystemFolders } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    const systems = makeTempFolder();
    cpSync(join(testSystemFolders[1], "fake"), join(systems, "fake"), { recursive: true });
    // Another name players use, an alias the translation gives (T-395).
    translate(systems, "world/items/Rushlight.md", "Torcia di giunco", ["Lume di giunco"]);
    // Two pages of two types by one name, as Scudo the item and the spell in the 5e's Italian.
    translate(systems, "world/items/Buckler.md", "Scudo");
    translate(systems, "world/topics/Warden.md", "Scudo");
    // Two items by one name: no list can tell them apart.
    translate(systems, "world/items/Hardtack.md", "Galletta");
    translate(systems, "world/items/Ember Charm.md", "Galletta");
    // A name in the language that is another page's own name, as Lance in the 5e's French: the name wins.
    translate(systems, "world/items/Lantern.md", "Tallow");
    translate(systems, "world/items/Coil of Rope.md", "Rotolo di corda");
    translate(systems, "world/creatures/Bog Hound.md", "Segugio di palude");
    folder = makeTempFolder();
    context = { ...testContext(folder), systemFolders: [systems, ...testSystemFolders] };
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("write", "Lena", "--type", "character", "--set", "role=companion");
    // A page of the campaign with an alias that is a name in the language: the alias wins.
    await ok("write", "Fune di Lena", "--type", "item", "--set", "aliases=[Rotolo di corda]");
});

function translate(systems: string, path: string, name: string, aliases: string[] = []): void
{
    const file = join(systems, "fake", "translations", "it", path);
    mkdirSync(dirname(file), { recursive: true });
    const aliasLines = aliases.length === 0 ? "" : `aliases:\n${aliases.map((alias) => `  - ${alias}\n`).join("")}`;
    writeFileSync(file, `---\nname: ${name}\n${aliasLines}---\n\nTesto in italiano.\n`);
}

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

function inventory(name: string): string
{
    return readFileSync(join(folder, "world", "characters", `${name}.md`), "utf8");
}

describe("SYS-13: a page of the system by its name in the campaign's language", () => {
    it.each([
        ["the key", "Rushlight", "Rushlight (item of the system fake"],
        ["the name in the language, in any case", "torcia di GIUNCO", "Rushlight (item of the system fake"],
        ["an alias of the translation", "lume di giunco", "Rushlight (item of the system fake"],
        ["an alias before the name in the language", "Rotolo di corda", "Fune di Lena (item"],
        ["a key before the name in the language", "Tallow", "Tallow (item of the system fake"],
    ])("show finds a page by %s", async (_case, name, shown) => {
        expect(await ok("show", name)).toContain(shown);
    });

    it("names two pages that share a name in the language, without picking one, where the command does not know the type", async () => {
        const message = "Scudo is the name in the campaign's language of the item Buckler and the topic Warden: give the one meant by its own name, such as Buckler.";
        expect(await refused("show", "Scudo")).toBe(message);
        expect(await ok("view", "Scudo")).toBe(`Ettore does not know Scudo. ${message}`);
        expect(await ok("view", "Torcia di giunco")).toContain("Rushlight (item)");
    });

    it("brings a creature into a scene by its name in the language, copied by its own name", async () => {
        expect(await ok("scene", "open", "--title", "Il guado", "--type", "combat", "--creatures", "Segugio di palude=2")).toContain("Bog Hound 1");
        expect(readFileSync(join(folder, "state.yaml"), "utf8")).toContain('creature: "[[Bog Hound]]"');
    });

    it("finds the pages of the system in their names in the language, beside their own", async () => {
        expect(await ok("find", "torcia")).toContain("Rushlight «Torcia di giunco» (item, system fake)");
        expect(await ok("find", "lume")).toContain("Rushlight «Torcia di giunco» (item, system fake)");
        const none = await ok("find", "nientedituttoquesto");
        expect(none).toContain("find looks for the pages of the system fake in their names, in English and in Italian, and in their fields.");
    });
});

describe("SYS-13: write links a thing given by its name", () => {
    it.each([
        ["the name in the language", "Torcia di giunco", "[[Rushlight|Torcia di giunco]]", "Torcia di giunco is Rushlight: written as [[Rushlight|Torcia di giunco]]."],
        ["the key", "Rushlight", "[[Rushlight]]", '"Rushlight" written as a link, [[Rushlight]].'],
        ["an alias", "Rotolo di corda", "[[Fune di Lena|Rotolo di corda]]", "Rotolo di corda is Fune di Lena: written as [[Fune di Lena|Rotolo di corda]]."],
        ["a count of a kind", "Torcia di giunco 3", "[[Rushlight|Torcia di giunco]] 3", "Torcia di giunco 3 is Rushlight: written as [[Rushlight|Torcia di giunco]] 3."],
        ["an alias of the translation, counted", "Lume di giunco 2", "[[Rushlight|Lume di giunco]] 2", "Lume di giunco 2 is Rushlight: written as [[Rushlight|Lume di giunco]] 2."],
        ["a name two types share, of the one type an inventory holds", "Scudo", "[[Buckler|Scudo]]", "Scudo is Buckler: written as [[Buckler|Scudo]]."],
    ])("writes %s as a link to the page's name", async (_case, given, written, note) => {
        expect(await ok("write", "Lena", "--add", `inventory=${given}`)).toContain(note);
        expect(inventory("Lena")).toContain(`"${written}"`);
    });

    it("leaves a link as written, and refuses text that names nothing or a name two items share, which it names and never picks (CON-13)", async () => {
        await ok("write", "Lena", "--add", "inventory=[[Rushlight|torce]] 2");
        expect(inventory("Lena")).toContain('"[[Rushlight|torce]] 2"');
        expect(await refused("write", "Lena", "--add", "inventory=pietra lucente")).toContain('"pietra lucente" is no page: inventory lists only pages that exist');
        expect(await refused("write", "Lena", "--add", "inventory=Galletta")).toContain(
            '"Galletta" may be Hardtack «Galletta» (item), Ember Charm «Galletta» (item). Give the one meant as a link with how many, such as inventory="[[Hardtack|Galletta]] <how many>"',
        );
        expect(inventory("Lena")).not.toContain("pietra");
        expect(inventory("Lena")).not.toContain("Galletta");
    });

    it("removes a thing by the words it was given, linked or written as text before", async () => {
        await ok("write", "Lena", "--add", "inventory=Torcia di giunco 3");
        await ok("write", "Lena", "--remove", "inventory=Torcia di giunco 3");
        expect(inventory("Lena")).not.toContain("Rushlight");
        writeFileSync(join(folder, "world", "characters", "Lena.md"), "---\nrole: companion\ninventory:\n  - Torcia di giunco\n---\n");
        await ok("write", "Lena", "--remove", "inventory=Torcia di giunco");
        expect(inventory("Lena")).not.toContain("Torcia");
    });

    it("keeps the checks that follow the link: a second stack of a kind is refused", async () => {
        await ok("write", "Lena", "--add", "inventory=[[Rushlight]] 2");
        expect(await refused("write", "Lena", "--add", "inventory=Torcia di giunco 1")).toContain("Lena has 2 Rushlight already");
    });
});

describe("SYS-13: links, bases and formulas read only keys", () => {
    it("reaches no page from a link or a base by the name in the language, and says so", async () => {
        const note = await ok("write", "Cane", "--type", "creature", "--set", "creature=[[Segugio di palude]]");
        expect(note).toContain("[[Segugio di palude]] leads to no page: Segugio di palude is the name in the campaign's language of the creature Bog Hound");
        const world = campaignWorld(folder, context);
        const cane = findPage(world, "Cane");
        expect(cane === undefined ? [] : baseChain(world, cane).map((page) => page.name)).toEqual([]);
        // The lookups links, bases and formulas use.
        expect(findPage(world, "Torcia di giunco")).toBeUndefined();
        expect(systemPageNamed(world, "Torcia di giunco")).toBeUndefined();
        expect(entryPage(world, "Torcia di giunco")).toBeUndefined();
        expect(pageCalled(world, "Torcia di giunco")?.name).toBe("Rushlight");
        expect(namedEntry(world, "character", "[[Torcia di giunco]]")).toBeUndefined();
    });
});

describe("CON-13, SYS-13: a new page never takes the name in the language of a page of the system of its type", () => {
    const message = "Torcia di giunco is the name in Italian of Rushlight (system fake): it has its page already. "
        + "To show it by that name, list it as [[Rushlight|Torcia di giunco]].";

    it.each([
        ["alone", "Torcia di giunco", []],
        ["with the system's page as its base", "Torcia di giunco", ["--set", "item=[[Rushlight]]"]],
        ["in the hands of who holds it", "Torcia di giunco", ["--in", "Lena"]],
        ["in another case", "torcia di GIUNCO", []],
    ])("refuses it %s, and writes nothing", async (_case, name, more) => {
        expect(await refused("write", name, "--type", "item", ...more)).toBe(`${message.replace("Torcia di giunco is", `${name} is`).replace("|Torcia di giunco]]", `|${name}]]`)} Nothing written.`);
        expect(existsSync(join(folder, "world", "items", `${name}.md`))).toBe(false);
        expect(inventory("Lena")).not.toContain("Torcia");
    });

    it("takes it for a page of another type, a name of its own, and the key refused as before (SYS-4)", async () => {
        await ok("write", "Segugio di palude", "--type", "topic");
        await ok("write", "Torcia di giunco di Lena", "--type", "item", "--set", "item=[[Rushlight]]", "--in", "Lena");
        expect(await refused("write", "Rushlight", "--type", "item")).toContain("Rushlight is an item of the system fake: a page of the campaign with that name would hide it.");
    });

    it("tells validate of one written by hand, with the remedy", async () => {
        writeFileSync(join(folder, "world", "characters", "Lena.md"), '---\nrole: companion\ninventory: ["[[Torcia di giunco]]"]\n---\n');
        mkdirSync(join(folder, "world", "items"), { recursive: true });
        writeFileSync(join(folder, "world", "items", "Torcia di giunco.md"), "---\ntype: item\n---\n");
        expect(await ok("validate")).toContain(
            `${message} Fix: if it has no story of its own, write Lena, remove inventory="[[Torcia di giunco]]", add inventory="[[Rushlight|Torcia di giunco]]", then delete its file; `
                + 'otherwise rename "Torcia di giunco", to "<name> of <whose>".',
        );
    });
});

describe("SYS-13: validate", () => {
    it("tells an entry of text that names a page with its link, and one that names none as a thing with no page", async () => {
        writeFileSync(join(folder, "world", "characters", "Lena.md"), "---\nrole: companion\ninventory:\n  - Torcia di giunco 2\n  - pietra lucente\n  - Galletta\n---\n");
        const problems = await ok("validate");
        expect(problems).toContain(
            'Lena lists "Torcia di giunco 2" in inventory as text, but it is Rushlight: a thing is listed as a link to its page. '
                + 'Fix: write Lena, remove inventory="Torcia di giunco 2", add inventory="[[Rushlight|Torcia di giunco]] 2".',
        );
        expect(problems).toContain(
            'Lena lists "pietra lucente" in inventory, which is no page: inventory lists only pages that exist. Fix: write Lena, remove inventory="pietra lucente", then write "<name>", type item, in Lena.',
        );
        expect(problems).toContain('Lena lists "Galletta" in inventory, which is no page: inventory lists only pages that exist. It may be Hardtack «Galletta» (item), Ember Charm «Galletta» (item).');
    });
});
