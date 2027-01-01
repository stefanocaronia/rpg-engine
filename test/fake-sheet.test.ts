// The character sheet on the fake system (DAT-2, DAT-8, D-206, D-207, D-280, D-445, SYS-8): its groups in show, how each value is made, what is written on
// it, the names a list takes, the rolls that read it, and better and worse that cancel out. The same on the 5e is in the 5e's repository, on Ironsworn in Ironsworn's.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { write } from "../src/commands/write/write.ts";
import type { Context } from "../src/core/context.ts";
import { findSystem } from "../src/systems/index.ts";
import { inPlay, madeSystem, makeTempFolder, readLogFile, removeFolder, testContext, useSystem } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("config", "harshness", "gentle");
    const fields = ["role=pc", "calling=ferryman", "vocations=[[Warden]] 3", "might=5", "grace=3", "wit=4", "skilled=[wit]", "grit=14/16", "stride=8 m", "umore=sereno", "tongues=[Lowland]"];
    await ok("write", "Ettore", "--type", "character", ...fields.flatMap((field) => ["--set", field]));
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

function pageText(name: string): string
{
    return readFileSync(join(folder, "world", "characters", `${name}.md`), "utf8");
}

describe("the free roll of the sheet (D-280)", () => {
    it("gives each number the system rolls its dice and the number, or the number beside it, for the dashboard; none to the others", async () => {
        const page = JSON.parse(await ok("view", "Ettore", "--json")) as { sheet: { values: { field: string; roll?: unknown; }[]; }[]; };
        const rollOf = (field: string): unknown => page.sheet.flatMap((group) => group.values).find((value) => value.field === field)?.roll;
        // A trait rolls the bonus beside it; a bonus of 0 adds nothing; a Warden's notice has no edge.
        expect(rollOf("might")).toEqual({ notation: "2d6+1", dice: [6, 6], modifier: 1 });
        expect(rollOf("wit")).toEqual({ notation: "2d6", dice: [6, 6], modifier: 0 });
        expect(rollOf("notice")).toEqual({ notation: "2d6+5", dice: [6, 6], modifier: 5 });
        expect(rollOf("guard")).toBeUndefined();
        expect(rollOf("grit")).toBeUndefined();
    });
});

describe("the sheet in show (DAT-2, D-207)", () => {
    it("gives a player character's sheet in the system's groups, a bonus beside its trait, and the fields as written without what the sheet shows", async () => {
        const shown = await ok("show", "Ettore");
        expect(shown).toContain([
            "Person: calling ferryman · vocations Warden 3 · level 3",
            "Traits: might 5 (+1) · grace 3 (+0) · wit 4 (+0) · skilled wit",
            // A number the character is skilled in has a mark (D-217).
            "Struggle: grit 14/16 · stamina-d6 3/3 · guard 8 · notice 5 ● · speed 8 m (8 m)",
            // The vocation's table gives its knacks and its other columns (D-219).
            "Knacks: knacks Steady Hand, Iron Lung · knack-count 2 · tongues Lowland · rallies 2/2 · lore bridges",
            "show Ettore#Steady Hand gives the text of a feature.",
            "",
            "---\nrole: pc\numore: sereno\n---",
        ].join("\n"));
        expect(shown).not.toContain("Worked out by the system");
        // The result keeps every field as written and every value with what it came from, for whoever reads it as data.
        const data = JSON.parse(await ok("show", "Ettore", "--json")) as { fields: Record<string, unknown>; worked: { field: string; line: string; repeats: boolean; }[]; onSheet: string[]; };
        expect(data.fields).toMatchObject({ might: 5, grit: "14/16", umore: "sereno" });
        expect(data.worked).toContainEqual({ field: "notice", line: "notice 5: wit 4, level 3, wit in skilled", repeats: false });
        expect(data.onSheet).toContain("might-bonus");
    });

    it("reads the sheet with its effects, and says what they cover", async () => {
        await ok("effect", "add", "Ettore", "Forza del bue", "--set", "might=7");
        const shown = await ok("show", "Ettore");
        expect(shown).toContain("While they last: might 7 (5 without)");
        expect(shown).toContain("Traits: might 7 (+2) · grace 3 (+0)");
        expect(shown).toContain("guard 9");
    });

    it("gives a group with how each value is made, by its name in any case; a section of that name comes first", async () => {
        // A group is its values: no place, links or inherited text.
        expect(await ok("show", "Ettore#struggle")).toBe([
            "Ettore#Struggle (character) · world/characters/Ettore.md",
            "",
            "grit 14/16: the maximum from level 3, might-bonus +1\nstamina-d6 3/3: the maximum from 3 in vocations, stamina-die d6\nguard 8: grace-bonus +0, vocation-guard 2\nnotice 5: wit 4, level 3, wit in skilled\nspeed 8 m: stride 8",
        ].join("\n"));
        await ok("write", "Ettore#Struggle", "--text", "Rema contro corrente.");
        expect(await ok("show", "Ettore#Struggle")).toContain("Rema contro corrente.");
    });

    it("says what a group lacks, and names the groups when there is no section or group by that name", async () => {
        await ok("write", "Mira", "--type", "character", "--set", "role=companion");
        expect(await ok("show", "Mira#Knacks")).toContain("Mira has nothing in Knacks yet.");
        expect(await refused("show", "Ettore#Incantesimi")).toBe(
            'Ettore has no section or secret "Incantesimi". It has no sections or secrets. The groups of its sheet are: Person, Traits, Struggle, Knacks, Gear, Blows.',
        );
    });

    it("leaves the other characters as they are written, with where each value comes from", async () => {
        await ok("write", "Gaspare", "--type", "character", "--set", "role=npc", "--set", "creature=[[Reed Cutter]]", "--set", "grit=3/7");
        const shown = await ok("show", "Gaspare");
        expect(shown).toContain('---\nrole: npc\ncreature: "[[Reed Cutter]]"\ngrit: 3/7\n---');
        expect(shown).toContain("Fields inherited from Reed Cutter (fake):");
        expect(shown).not.toContain("Traits:");
        expect(await refused("show", "Gaspare#Knacks")).toBe('Gaspare has no section or secret "Knacks". It has no sections or secrets.');
    });
});

describe("what is written on the sheet (DAT-2, D-206, SYS-8)", () => {
    it("refuses a map where the system wants a list, as an MCP client may send vocations, and says how to write it (D-246)", async () => {
        await ok("write", "Mira", "--type", "character", "--set", "role=pc");
        const input = write.input.parse({ page: "Mira", set: { vocations: { "[[Warden]]": 1 } } });
        expect(() => write.run(input, context)).toThrow("vocations is a list in the system fake: give it as one, such as vocations=[[[Warden]] 1]. Nothing changed.");
    });

    it("says once, when a character joins the party, what the sheet lacks and the system's notes", async () => {
        const joined = await ok("write", "Mira", "--type", "character", "--set", "role=pc", "--set", "vocations=[[Scout]] 1");
        expect(joined).toContain("Mira's sheet of the system fake still lacks, by these names: renown, might, grace, wit, skilled, grit, resolve, stride.");
        expect(joined).toContain("Knacks: knacks are the person's few tricks: their vocations give some by rank, and the story may give one more, written by hand;");
        expect(await ok("write", "Mira", "--set", "might=3")).not.toContain("Knacks: knacks are");
        expect(await ok("status")).toContain("Mira's sheet still lacks, by these names: renown, grace, wit, skilled, resolve, stride.");
        expect(await ok("write", "Rosa", "--type", "character", "--set", "role=npc")).toBe("Created Rosa (character, world/characters/Rosa.md): set role.");
    });

    it("lacks no counter that can only be 0, as the resolve of who has none to keep", async () => {
        await ok("config", "counters", 'resolve: {max: "0 * might"}');
        const joined = await ok("write", "Mira", "--type", "character", "--set", "role=companion", "--set", "might=3", "--set", "vocations=[[Scout]] 1");
        expect(joined).toContain("still lacks, by these names: renown, grace, wit, skilled, stride.");
    });

    it("takes in a list only the names the system gives, in any case and never as links, and refuses the others with those names, changing nothing", async () => {
        expect(await refused("write", "Ettore", "--add", "skilled=[[Might]]")).toBe("skilled takes the system's names, not links: Might. Nothing changed.");
        await ok("write", "Ettore", "--add", "skilled=MIGHT");
        const before = pageText("Ettore");
        expect(await refused("write", "Ettore", "--set", "skilled=[wit, forza]", "--set", "umore=teso")).toBe('"forza" is not one of the names skilled takes in the system fake: might, grace, wit. Nothing changed.');
        expect(await refused("write", "Ettore", "--add", "skilled=gracee", "--add", "skilled=witt")).toBe('"gracee", "witt" are not names skilled takes in the system fake: might, grace, wit. Nothing changed.');
        expect(await refused("write", "Ettore", "--set", "skilled=might, wit")).toContain("A list is written [a, b]. Nothing changed.");
        expect(pageText("Ettore")).toBe(before);
    });

    it("takes on a sheet only the system's tongues, and those the campaign adds", async () => {
        expect(await refused("write", "Ettore", "--add", "tongues=Elfico")).toBe(
            '"Elfico" is not one of the names tongues takes in the system fake: Lowland, Marsh Cant. A name of the campaign\'s own world joins them with config values "tongues: [Elfico]". Nothing changed.',
        );
        await ok("config", "values", "tongues: [Lingua dei Guadi]");
        await ok("write", "Ettore", "--add", "tongues=Lingua dei Guadi");
        expect(pageText("Ettore")).toContain("- Lingua dei Guadi\n");
    });

    it("reports in validate a name written by hand that the system does not take, and text with commas for a list", async () => {
        writeFileSync(join(folder, "world", "characters", "Nero.md"), "---\nrole: npc\nskilled: [forza, wit]\ntongues: Lowland, Marsh Cant\n---\n");
        const problems = await ok("validate");
        expect(problems).toContain('- world/characters/Nero.md: On Nero: "forza" is not one of the names skilled takes in the system fake: might, grace, wit. Fix: write Nero, remove skilled=forza, then add the right name.');
        expect(problems).toContain("- world/characters/Nero.md: tongues on Nero is text with commas, read as one name: a list is written [a, b]. Fix: write Nero, set tongues=[Lowland, Marsh Cant].");
        await ok("write", "Nero", "--remove", "skilled=forza", "--set", "tongues=[Lowland, Marsh Cant]");
        expect(await ok("validate")).not.toContain("Nero");
    });
});

describe("rolls from the sheet (DAT-8)", () => {
    it("takes a field's value from the sheet of who rolls, as it reads with effects and formulas, and says it in the output and the log", async () => {
        expect(await ok("roll", "2d6+notice", "--who", "Ettore", "--why", "scorgere", "--check", "Notare")).toMatch(/^\S+ Ettore, Notare, scorgere: 2d6\+notice = 13 \[4, 4\] \+ 5 \(notice 5\)$/);
        expect(readLogFile(folder).at(-1)?.data).toMatchObject({ notation: "2d6+notice", total: 13, sheet: { notice: 5 }, why: "scorgere", who: "Ettore" });
        await ok("effect", "add", "Ettore", "Forza del bue", "--set", "might=7");
        expect(await ok("roll", "2d6+might-bonus", "--who", "ettore", "--check", "Forza")).toContain("2d6+might-bonus = 10 [4, 4] + 2 (might-bonus +2)");
        expect(await ok("roll", "2d6 + might-bonus - wit-bonus", "--who", "Ettore", "--check", "Forza")).toContain("2d6 + might-bonus - wit-bonus = 10 [4, 4] + 2 - 0 (might-bonus +2, wit-bonus +0)");
    });

    it("keeps the values in a hidden roll's proof, and takes them from a copy in the open scene", async () => {
        const hidden = await ok("roll", "2d6+notice", "--who", "Ettore", "--hidden");
        const id = /^Hidden roll (\S+), only for the master: 2d6\+notice = 13 \[4, 4\] \+ 5 \(notice 5\)$/m.exec(hidden)?.[1];
        expect(id).toBeDefined();
        expect(await ok("roll", "--reveal", id ?? "")).toContain(`Hidden roll ${id} revealed: 2d6+notice = 13 [4, 4] + 5 (notice 5).`);
        await ok("scene", "open", "--title", "Imboscata", "--type", "combat", "--creatures", "Fen Witch=1");
        expect(await ok("roll", "2d6+guard", "--who", "Fen Witch 1")).toContain("only for the master: 2d6+guard = 15 [4, 4] + 7 (guard 7)");
    });

    it("takes a number glued to a field's name as what it subtracts, where the sheet has the field and none of the whole name (T-624)", async () => {
        expect(await ok("roll", "2d6+notice-1", "--who", "Ettore")).toContain("2d6+notice-1 = 12 [4, 4] + 5 - 1 (notice 5)");
        expect(await ok("roll", "2d6-notice-1", "--who", "Ettore")).toContain("= 2 [4, 4] - 5 - 1 (notice 5)");
        expect(await ok("roll", "2d6+might-bonus-7+guard", "--who", "Ettore")).toMatch(/= 10 \[4, 4\] \+ 1 - 7 \+ 8 \(might-bonus \+?1, guard 8\)/);
        // A field whose own name ends with a number stays itself.
        await ok("write", "Ettore", "--set", "notice-1=9");
        expect(await ok("roll", "2d6+notice-1", "--who", "Ettore")).toContain("= 17 [4, 4] + 9 (notice-1 9)");
    });

    it("rolls the modifier where the score the sheet shows it beside is named, as might 5 (+1), and says which it took (T-604)", async () => {
        expect(await ok("roll", "2d6+might", "--who", "Ettore")).toContain("= 9 [4, 4] + 1 (might-bonus +1)");
        expect(await ok("roll", "2d6+might-2", "--who", "Ettore")).toContain("= 7 [4, 4] + 1 - 2 (might-bonus +1)");
        // A target still reads the score itself, as a roll under it (ASK-16).
        expect(await ok("roll", "2d6", "--who", "Ettore", "--check", "Forza", "--target", "<= might")).toContain("target <= might (5)");
    });

    it("refuses a name without who, with who that is no character, or a field the sheet does not hold as a whole number, logging nothing", async () => {
        const logged = readLogFile(folder).length;
        // The examples with the system's own dice and the master's own field, never a d20 (D-514).
        expect(await refused("roll", "2d6+notice")).toBe('"notice" is no die: to take it from a sheet, give who rolls, such as who Bruna; or give the number, such as 2d6+2.');
        expect(await refused("roll", "2d6+notice", "--who", "Bruno")).toBe(
            "There is no page named Bruno, nor a copy of that name in the open scene, to take notice from: give who as the name of a character, or the number in the notation.",
        );
        const subtraction = await refused("roll", "2d6+notices-1", "--who", "Ettore");
        expect(subtraction).toMatch(/^Ettore has no notices-1\. Its numbers: might-bonus \+1, grace-bonus \+0, wit-bonus \+0, level 3, guard 8, notice 5/);
        expect(subtraction).toContain("Give one of them, or the number, such as 2d6+2. To subtract, put spaces around the minus, such as 2d6+notices - 1.");
        expect(await refused("roll")).toContain("Give the dice to roll, for example 2d6+2;");
        expect(await refused("roll", "2d6+umore", "--who", "Ettore")).toBe('umore on Ettore is "sereno", not a whole number: give the number in the notation.');
        expect(readLogFile(folder)).toHaveLength(logged);
    });

    it("reminds the effects on who rolls that are not in their numbers, the conditions, and the fields of their line not at zero", async () => {
        await ok("advance", "--to", "day 1, 18:00");
        expect(await ok("roll", "2d6", "--who", "Ettore", "--check", "Forza")).not.toContain("complete it");
        await ok("effect", "add", "Ettore", "Benedizione", "--for", "1m");
        await ok("effect", "add", "Ettore", "Dazed", "--for", "1h");
        await ok("write", "Ettore", "--set", "ward=2");
        await ok("write", "Ettore", "--set", "fading=1");
        // ward shields grit: a pool, which changes no roll by being there (DAT-8).
        expect(await ok("roll", "2d6", "--who", "Ettore", "--check", "Forza")).toContain("\nEttore has Benedizione, Dazed, fading 1: if they change this roll, complete it:");
        expect(await ok("roll", "2d6-fading", "--who", "Ettore", "--check", "Forza")).toContain("\nEttore has Benedizione, Dazed: if they change this roll");
    });

    it("says no field of the line that is a pool with a maximum, nor one the roll read, by name or through a formula (DAT-8)", async () => {
        const yaml = [
            "title: a test system of the line a roll reads",
            "language: en",
            "fields: {hp: counter, armor: counter, weary: counter, wound-penalty: modifier, dex: number, aim: number}",
            "computed: {aim: dex + wound-penalty}",
            "counters: {hp: {max: 10}, armor: {max: 4}}",
            "status-line: [hp, armor?, weary?, wound-penalty?]",
            "",
        ].join("\n");
        context = { ...context, systemFolders: [madeSystem("linea", { "system.yaml": yaml })] };
        useSystem(folder, "linea");
        await ok("write", "Kira", "--type", "character", "--set", "role=pc", "--set", "hp=10/10", "--set", "armor=3/4", "--set", "weary=1", "--set", "wound-penalty=-2", "--set", "dex=3");
        expect(await ok("roll", "2d6", "--who", "Kira", "--check", "Mira")).toContain("\nKira has weary 1, wound-penalty -2: if they change this roll");
        expect(await ok("roll", "2d6+aim", "--who", "Kira", "--check", "Mira")).toContain("\nKira has weary 1: if they change this roll");
        expect(await ok("roll", "2d6+wound-penalty", "--who", "Kira", "--check", "Mira")).toContain("\nKira has weary 1: if they change this roll");
        await ok("change", "Kira", "weary", "--to", "0");
        expect(await ok("roll", "2d6+aim", "--who", "Kira", "--check", "Mira")).not.toContain("if they change this roll");
    });
});

describe("the counters of a thing carried (D-431, T-519)", () => {
    it("gives the page each counter of a thing's own page with its most, through what it derives from, and none to a stack or a thing without one", async () => {
        await ok("write", "Borsa di Marta", "--type", "item", "--set", "item=[[Herb Pouch]]");
        await ok("write", "Lanterna", "--type", "item", "--set", "heft=1 kg");
        await ok("write", "Ettore", "--add", "inventory=[[Borsa di Marta]]", "--add", "inventory=[[Lanterna]]", "--add", "inventory=[[Hardtack]] 2");
        type Row = { item: string; counters?: { field: string; text: string; counter?: unknown; }[]; };
        const rows = async (): Promise<Row[]> => (JSON.parse(await ok("view", "Ettore", "--json")) as { sheet: { items?: Row[]; }[]; }).sheet.flatMap((group) => group.items ?? []);
        // Its uses come from the system's pouch, which it derives from.
        expect((await rows()).find((row) => row.item === "Borsa di Marta")?.counters).toEqual([{ field: "uses", kind: "counter", text: "5/5", counter: { value: 5, max: 5 }, marks: 0 }]);
        // Spent on the thing's own page, the row reads it again.
        await ok("change", "Borsa di Marta", "uses", "--by=-2");
        expect((await rows()).find((row) => row.item === "Borsa di Marta")?.counters?.[0]).toMatchObject({ text: "3/5", counter: { value: 3, max: 5 } });
        expect((await rows()).find((row) => row.item === "Lanterna")).not.toHaveProperty("counters");
        expect((await rows()).find((row) => row.item.includes("Hardtack"))).not.toHaveProperty("counters");
    });
});

describe("the columns of an item's own page beside what it gives (PRO-5, T-346)", () => {
    const yaml = [
        "title: a test system of the columns of the items",
        "language: en",
        "fields: {dex: number, attack: number, damage: text, magazine: counter, rate: number, weapons: list}",
        "sheet:",
        "  Stats: [dex]",
        "  Attacks: [attack, damage]",
        "item-formulas:",
        "  weapons: [attack, damage]",
        "item-columns:",
        "  weapons: [magazine, rate]",
        "page-lists:",
        "  weapons: item",
        "",
    ].join("\n");

    it("shows a counter and a field of each item's page in its row, in show, in its group and to the page, an item without them an empty cell", async () => {
        context = { ...context, systemFolders: [madeSystem("colonne", { "system.yaml": yaml })] };
        useSystem(folder, "colonne");
        await ok("write", "Pistol", "--type", "item", "--set", "attack=dex + 2", "--set", "damage=2d6", "--set", "magazine=8/12", "--set", "rate=2");
        await ok("write", "Knife", "--type", "item", "--set", "attack=dex", "--set", "damage=1d4");
        await ok("write", "Kira", "--type", "character", "--set", "role=pc", "--set", "dex=3", "--set", "weapons=[[Pistol]], [[Knife]]");
        expect(await ok("show", "Kira")).toContain("Attacks: Pistol 5, 2d6, 8/12, 2 · Knife 3, 1d4");
        expect(await ok("show", "Kira#Attacks")).toContain("Pistol: attack 5: dex 3; damage 2d6; magazine 8/12; rate 2\nKnife: attack 3: dex 3; damage 1d4");
        const sheet = (JSON.parse(await ok("view", "Kira", "--json")) as { sheet: { name: string; items?: { item: string; values: { field: string; text: string; counter?: unknown; }[]; }[]; }[]; }).sheet;
        const attacks = sheet.find((group) => group.name === "Attacks")?.items ?? [];
        expect(attacks.map((item) => [item.item, item.values.map((value) => value.field)])).toEqual([["Pistol", ["attack", "damage", "magazine", "rate"]], ["Knife", ["attack", "damage"]]]);
        expect(attacks[0].values[2]).toMatchObject({ field: "magazine", text: "8/12", counter: { value: 8, max: 12 } });
        // A system that draws no counter with a figure gives the cell as before.
        expect(attacks[0].values[2]).not.toHaveProperty("figure");
        // Spent on the item's page, the row reads it again.
        await ok("change", "Pistol", "magazine", "--by=-1");
        expect(await ok("show", "Kira")).toContain("Attacks: Pistol 5, 2d6, 7/12, 2");
    });

    it("refuses columns of a list no item-formulas give, and a field the system does not declare", () => {
        const read = (columns: string): string => {
            try {
                findSystem([madeSystem("colonne", { "system.yaml": yaml.replace("  weapons: [magazine, rate]", columns) })], "colonne");
                return "";
            } catch (error) {
                return error instanceof Error ? error.message : String(error);
            }
        };

        expect(read("  gear: [magazine]")).toContain("is not valid: item-columns: gear is no list of item-formulas; give the columns of a list whose items the sheet shows one by one.");
        expect(read("  weapons: [ammo]")).toContain("is not valid: item-columns: ammo is not declared in fields.");
        expect(read("  weapons: [magazine, rate]")).toBe("");
    });

    // The same system, its magazine drawn by a figure of its own page code.
    const drawn = `${yaml}figures:\n  rounds: {width: 120, height: 24}\ncounters:\n  magazine: {figure: rounds}\n`;

    it("gives the page a counter its system draws with a figure: the figure's name, the counter and the item's fields, its text as before (counters' figure)", async () => {
        context = { ...context, systemFolders: [madeSystem("colonne", { "system.yaml": drawn.replace("rate: number,", "rate: number, burst: number, ammo: text,") })] };
        useSystem(folder, "colonne");
        await ok("write", "Pistol", "--type", "item", "--set", "attack=dex + 2", "--set", "damage=2d6", "--set", "magazine=7/25", "--set", "rate=2", "--set", "burst=10", "--set", "ammo=armor-piercing");
        await ok("write", "Kira", "--type", "character", "--set", "role=pc", "--set", "dex=3", "--set", "weapons=[[Pistol]]");
        const sheet = (JSON.parse(await ok("view", "Kira", "--json")) as { sheet: { name: string; items?: { item: string; values: Record<string, unknown>[]; }[]; }[]; }).sheet;
        const [magazine, rate] = sheet.find((group) => group.name === "Attacks")?.items?.[0].values.slice(2) ?? [];
        expect(magazine).toMatchObject({ field: "magazine", text: "7/25", counter: { value: 7, max: 25 } });
        expect(magazine.figure).toEqual({
            name: "rounds",
            data: { field: "magazine", text: "7/25", value: 7, max: 25, fields: expect.objectContaining({ magazine: "7/25", rate: 2, burst: 10, ammo: "armor-piercing" }) },
        });
        // A column the system draws with no figure stays text.
        expect(rate).toMatchObject({ field: "rate", text: "2" });
        expect(rate).not.toHaveProperty("figure");
        // In the chat the row says the same.
        expect(await ok("show", "Kira")).toContain("Attacks: Pistol 5, 2d6, 7/25, 2");
    });

    it("refuses a counter's figure the system does not declare, one on a counter in no column, and one on a field that is no counter", () => {
        const read = (yamlText: string): string => {
            try {
                findSystem([madeSystem("colonne", { "system.yaml": yamlText })], "colonne");
                return "";
            } catch (error) {
                return error instanceof Error ? error.message : String(error);
            }
        };

        expect(read(drawn)).toBe("");
        expect(read(drawn.replace("magazine: {figure: rounds}", "magazine: {figure: shells}"))).toContain(
            "is not valid: counters.magazine.figure: shells is not one of its figures (it declares rounds): declare it in figures, with its width and height, or name one there.",
        );
        expect(read(drawn.replace("rounds: {width: 120, height: 24}", "other: {width: 120, height: 24}"))).toContain("counters.magazine.figure: rounds is not one of its figures (it declares other)");
        expect(read(drawn.replace("  weapons: [magazine, rate]", "  weapons: [rate]"))).toContain(
            "is not valid: counters.magazine.figure: magazine is in no list of item-columns, the one place a figure draws a counter: give it a column there, or leave figure out.",
        );
        expect(read(drawn.replace("magazine: counter", "magazine: number"))).toContain("is not valid: counters.magazine.figure: magazine is not declared as a counter in fields.");
    });
});

describe("better and worse together (D-445)", () => {
    it("cancel out, in any system that declares them", async () => {
        const systems = join(folder, "..", `${folder.split(/[\\/]/).at(-1)}-systems`);
        mkdirSync(join(systems, "prova"), { recursive: true });
        writeFileSync(
            join(systems, "prova", "system.yaml"),
            [
                "title: a test system",
                "language: en",
                "fields: {mira: modifier}",
                "sheet:",
                "  Prove: [mira]",
                "sheet-dice: {1d20: [mira]}",
                "sheet-odds:",
                "  better: 2d20kh1",
                "  worse: 2d20kl1",
                "  when:",
                '    - {fields: [mira], better: "has(effects, Aiuto)", worse: "has(effects, Ostacolo)"}',
                "",
            ].join("\n"),
        );

        try {
            context = { ...context, systemFolders: [systems] };
            useSystem(folder, "prova");
            await ok("write", "Ettore", "--set", "mira=2");

            const roll = async (): Promise<string | undefined> => {
                const sheet = JSON.parse(await ok("view", "Ettore", "--json")).sheet as { values: { field: string; roll?: { notation: string; }; }[]; }[];
                return sheet.flatMap((group) => group.values).find((value) => value.field === "mira")?.roll?.notation;
            };

            expect(await roll()).toBe("1d20+2");
            await ok("effect", "add", "Ettore", "Aiuto");
            expect(await roll()).toBe("2d20kh1+2");
            await ok("effect", "add", "Ettore", "Ostacolo");
            expect(await roll()).toBe("1d20+2");
            await ok("effect", "end", "Ettore", "Aiuto");
            expect(await roll()).toBe("2d20kl1+2");
        } finally {
            // The test system goes even when the test fails.
            removeFolder(systems);
        }
    });

    it("keep what the dice do past rolling, as exploding and imploding once, and give it to the page in words", async () => {
        const systems = join(folder, "..", `${folder.split(/[\\/]/).at(-1)}-systems`);
        mkdirSync(join(systems, "prova"), { recursive: true });
        writeFileSync(
            join(systems, "prova", "system.yaml"),
            [
                "title: a test system",
                "language: en",
                "fields: {mira: modifier}",
                "sheet:",
                "  Prove: [mira]",
                "sheet-dice: {1d10!oio: [mira]}",
                "sheet-odds:",
                "  better: 2d10!oiokh1",
                "  worse: 2d10!oiokl1",
                "  when:",
                '    - {fields: [mira], better: "has(effects, Aiuto)"}',
                "",
            ].join("\n"),
        );

        try {
            context = { ...context, systemFolders: [systems] };
            useSystem(folder, "prova");
            await ok("write", "Ettore", "--set", "mira=-3");

            const roll = async (): Promise<unknown> => {
                const sheet = JSON.parse(await ok("view", "Ettore", "--json")).sheet as { values: { field: string; roll?: unknown; }[]; }[];
                return sheet.flatMap((group) => group.values).find((value) => value.field === "mira")?.roll;
            };

            const once = { explode: { condition: { operator: "=", value: 10 }, compound: true, once: true }, implodeOnce: { operator: "=", value: 1 } };

            expect(await roll()).toEqual({ notation: "1d10!oio-3", dice: [10], modifier: -3, words: [{ dice: "1d10", ...once }, { add: "−3" }] });
            expect(JSON.parse(await ok("view", "Ettore", "--json")).sheet[0].values[0].roll.words[0].implodeOnce).toEqual({ operator: "=", value: 1 });
            await ok("effect", "add", "Ettore", "Aiuto");
            expect(await roll()).toEqual({
                notation: "2d10!oiokh1-3",
                dice: [10, 10],
                modifier: -3,
                words: [{ dice: "2d10", ...once, keep: { which: "highest", count: 1 } }, { add: "−3" }],
            });
        } finally {
            removeFolder(systems);
        }
    });
});

describe("a list whose entries the system works out (PRO-8)", () => {
    it("shows each entry with its number, the value its formula gives and its free roll, and says what each comes from", async () => {
        const systems = join(folder, "..", `${folder.split(/[\\/]/).at(-1)}-systems`);
        mkdirSync(join(systems, "prova"), { recursive: true });
        writeFileSync(
            join(systems, "prova", "system.yaml"),
            [
                "title: a test system",
                "language: en",
                "fields: {mente: number, lingue: list}",
                "sheet:",
                "  Prove: [mente, lingue]",
                "sheet-dice: {1d10!oio: [lingue]}",
                "entry-formulas: {lingue: mente + lingue}",
                "",
            ].join("\n"),
        );

        try {
            context = { ...context, systemFolders: [systems] };
            useSystem(folder, "prova");
            await ok("write", "Ettore", "--set", "mente=5", "--set", 'lingue=[Gergo 2, "[[Latino]] 4", Muto]');
            const sheet = JSON.parse(await ok("view", "Ettore", "--json")).sheet as { values: { field: string; text: string; entries?: unknown; }[]; }[];
            const lingue = sheet.flatMap((group) => group.values).find((value) => value.field === "lingue");
            const roll = (modifier: number) => ({ notation: `1d10!oio+${modifier}`, dice: [10], modifier, words: [expect.objectContaining({ dice: "1d10" }), { add: `+${modifier}` }] });
            expect(lingue?.text).toBe("Gergo 2 (7), Latino 4 (9), Muto");
            expect(lingue?.entries).toEqual([{ item: "Gergo", number: 2, value: 7, text: "7", from: ["mente 5", "Gergo 2 in lingue"], roll: roll(7) }, {
                item: "Latino",
                number: 4,
                value: 9,
                text: "9",
                from: ["mente 5", "Latino 4 in lingue"],
                roll: roll(9),
            }]);
            expect(await ok("show", "Ettore#Prove")).toContain("lingue Gergo 7: mente 5, Gergo 2 in lingue\nlingue Latino 9: mente 5, Latino 4 in lingue");
            // A list of one, written as its entry alone.
            writeFileSync(join(folder, "world", "characters", "Ettore.md"), readFileSync(join(folder, "world", "characters", "Ettore.md"), "utf8").replace(/lingue:[^\n]*(\n\s+- [^\n]*)*/, "lingue: Gergo 2"));
            const alone = (JSON.parse(await ok("view", "Ettore", "--json")).sheet as { values: { field: string; text: string; }[]; }[]).flatMap((group) => group.values).find((value) => value.field === "lingue");
            expect(alone?.text).toBe("Gergo 2 (7)");
        } finally {
            removeFolder(systems);
        }
    });
});

describe("a threshold a formula gives (DAT-3)", () => {
    it("names the rule when a counter goes past, reaches or leaves the value its formula works out on the page, and says nothing where it has none", async () => {
        const systems = join(folder, "..", `${folder.split(/[\\/]/).at(-1)}-systems`);
        mkdirSync(join(systems, "prova"), { recursive: true });
        writeFileSync(
            join(systems, "prova", "system.yaml"),
            [
                "title: a test system",
                "language: en",
                "fields: {vigore: counter, tempra: number, vigore-max: number, ferito: number}",
                "computed:",
                "  vigore-max: 10 + tempra",
                "  ferito: ceil(vigore-max / 2)",
                "counters:",
                "  vigore: {max: vigore-max}",
                "thresholds:",
                "  vigore ferito: Ferito",
                "  vigore 0: Caduto",
                "",
            ].join("\n"),
        );

        try {
            context = { ...context, systemFolders: [systems] };
            useSystem(folder, "prova");
            await ok("write", "Ettore", "--set", "tempra=4", "--set", "vigore=14/14");
            expect(await ok("change", "Ettore", "vigore", "--by=-8")).toContain('vigore went past 7 (ferito), from 14 to 6: read rules "Ferito".');
            expect(await ok("change", "Ettore", "vigore", "--to", "7")).toContain('vigore is at 7 (ferito): read rules "Ferito".');
            expect(await ok("change", "Ettore", "vigore", "--to", "10")).toContain('vigore is no longer at 7 (ferito): read rules "Ferito".');
            // A formula with no value on the page, as without tempra, sets off nothing; the written value still does.
            await ok("write", "Ettore", "--unset", "tempra");
            await ok("change", "Ettore", "vigore", "--to", "9/14");
            const output = await ok("change", "Ettore", "vigore", "--to", "0");
            expect(output).not.toContain("Ferito");
            expect(output).toContain('vigore is at 0: read rules "Caduto".');
        } finally {
            removeFolder(systems);
        }
    });
});
