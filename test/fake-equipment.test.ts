// What a character holds ready (CON-12, PRO-5), on the fake system: a buckler in equipped gives its parry to the guard, only what one carries is equipped,
// and what moves away is taken off. The same with the 5e's armor and weapons is in the 5e's repository.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, madeSystem, makeTempFolder, removeFolder, testContext, useSystem } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Gara", "--type", "character", ...["role=pc", "vocations=[[Warden]] 1", "might=3", "grace=5"].flatMap((field) => ["--set", field]));
    await ok("write", "Scudo", "--type", "item", "--set", "item=[[Buckler]]");
    await ok("write", "Lanterna", "--type", "item", "--set", "item=[[Lantern]]");
    await ok("move", "Scudo", "--to", "Gara");
    await ok("move", "Lanterna", "--to", "Gara");
});

afterEach(() => removeFolder(folder));

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

describe("what an item held gives (PRO-5)", () => {
    it("works out the formula of an equipped item's page on who holds it, and takes it away when it is no longer held", async () => {
        // 6, grace +1, the Warden's 1 + might bonus 0.
        expect(await ok("show", "Gara")).toContain("guard 8");
        await ok("write", "Gara", "--add", "equipped=[[Scudo]]");
        expect(await ok("show", "Gara")).toContain("guard 10");
        expect(await ok("show", "Gara#Struggle")).toContain("guard 10: grace-bonus +1, vocation-guard 1, parry 2");
        await ok("write", "Gara", "--remove", "equipped=[[Scudo]]");
        expect(await ok("show", "Gara")).toContain("guard 8");
    });

    it("gives each row its own odds, the item read first and who holds it after (DAT-15): the maul unwieldy, the dagger not", async () => {
        await ok("write", "Mazza", "--type", "item", "--set", "blow=might-bonus + 1", "--set", "unwieldy=1");
        await ok("write", "Pugnale", "--type", "item", "--set", "blow=grace-bonus");
        await ok("move", "Mazza", "--to", "Gara");
        await ok("move", "Pugnale", "--to", "Gara");
        await ok("write", "Gara", "--set", "equipped=[[Mazza]], [[Pugnale]]");
        expect(await blows()).toEqual({ Mazza: { dice: "3d6kl2", odds: { better: [], worse: ["Unwieldy"] } }, Pugnale: { dice: "2d6" } });
        // Who holds them is unwieldy too: the dagger, which writes nothing, takes it; a maul that writes 0 does not.
        await ok("write", "Gara", "--set", "unwieldy=1");
        await ok("write", "Mazza", "--set", "unwieldy=0");
        expect(await blows()).toEqual({ Mazza: { dice: "2d6" }, Pugnale: { dice: "3d6kl2", odds: { better: [], worse: ["Unwieldy"] } } });
        expect(await ok("validate")).toBe("No problems.");
    });

    it("reads a standard list the item does not write as empty, never as a name no one has: a buckler with no boss on it", async () => {
        await ok("write", "Scudo", "--set", "parry=1 + grace-bonus + has(contains, Borchia)");
        await ok("write", "Gara", "--add", "equipped=[[Scudo]]");
        expect(await ok("show", "Gara")).toContain("guard 10");
        expect(await ok("validate")).toBe("No problems.");
    });
});

describe("what a character has equipped (CON-12)", () => {
    it("is only what it carries: write says what it no longer carries, a kind too, and moving an item away takes it off", async () => {
        // A kind is equipped while a stack of it is carried (STK-11).
        expect(await ok("write", "Gara", "--add", "equipped=[[Buckler]]")).toContain("Gara has Buckler in equipped, but carries none: a character wears or wields only what it holds.");
        await ok("write", "Gara", "--remove", "equipped=[[Buckler]]");
        await ok("write", "Gara", "--add", "equipped=[[Scudo]]", "--add", "equipped=[[Lanterna]]");
        expect(await ok("write", "Gara", "--remove", "inventory=[[Lanterna]]")).toContain(
            "Gara has Lanterna in equipped, but does not carry it: a character wears or wields only what it holds. Fix: move Lanterna, to Gara; or write Gara, remove equipped=[[Lanterna]].",
        );
        await ok("write", "Gara", "--remove", "equipped=[[Lanterna]]");
        await ok("write", "Sentiero", "--type", "place");
        expect(await ok("move", "Scudo", "--to", "Sentiero")).toContain("Gara has Scudo equipped no more.");
        expect(readFileSync(join(folder, "world", "characters", "Gara.md"), "utf8")).not.toContain("equipped");
        expect(await ok("validate")).toBe("No problems.");
    });

    it("loses what was inside a container that goes elsewhere, and nothing when nothing moves", async () => {
        await ok("write", "Sacca", "--type", "item", "--set", "heft=0.5 kg");
        await ok("move", "Sacca", "--to", "Gara");
        await ok("move", "Scudo", "--to", "Sacca");
        await ok("write", "Gara", "--set", "equipped=[[Scudo]]");
        expect(await ok("show", "Gara")).toContain("guard 10");
        // Moved where it already is, the buckler stays equipped.
        expect(await ok("move", "Scudo", "--to", "Sacca")).toBe("Nothing changed: Scudo is already in Sacca.");
        await ok("write", "Bosco", "--type", "place");
        expect(await ok("move", "Sacca", "--to", "Bosco")).toBe("Moved Sacca: now in Bosco.\nGara has Scudo equipped no more.");
        expect(await ok("show", "Gara")).toContain("guard 8");
    });

    it("says what is taken back and gives nothing until equipped, and only that", async () => {
        await ok("write", "Gara", "--add", "equipped=[[Scudo]]");
        await ok("write", "Sentiero", "--type", "place");
        await ok("move", "Scudo", "--to", "Sentiero");
        expect(await ok("move", "Scudo", "--to", "Gara")).toContain(
            "Gara carries Scudo, not in Gara's equipped: until then the sheet has nothing of what it gives. Worn or in hand, write Gara, add equipped=[[Scudo]].",
        );
        await ok("write", "Gara", "--add", "equipped=[[Scudo]]");
        expect(await ok("show", "Gara")).toContain("guard 10");
        // A lantern gives the sheet nothing, and who keeps no sheet has nothing to equip for.
        await ok("move", "Lanterna", "--to", "Sentiero");
        expect(await ok("move", "Lanterna", "--to", "Gara")).not.toContain("equipped");
        await ok("write", "Bertoldo", "--type", "character");
        expect(await ok("move", "Scudo", "--to", "Bertoldo")).not.toContain("not in Bertoldo's equipped");
    });

    it("says it of a kind that comes as a stack too, moved or traded, once and not for more of it (STK-11)", async () => {
        const note = "Gara carries Buckler, not in Gara's equipped";
        await ok("write", "Bottega", "--type", "place", "--set", "contains=[[Buckler]] 5, [[Lantern]] 2");
        expect(await ok("move", "Buckler", "--from", "Bottega", "--to", "Gara", "--count", "1")).toContain(note);
        expect(await ok("move", "Buckler", "--from", "Bottega", "--to", "Gara", "--count", "1")).not.toContain(note);
        expect(await ok("trade", "Gara", "--with", "Bottega", "--gives", "Buckler 2")).not.toContain(note);
        const traded = await ok("trade", "Gara", "--with", "Bottega", "--gets", "Buckler 1", "--gets", "Lantern 1");
        expect(traded).toContain(note);
        expect(traded).not.toContain("carries Lantern");
    });

    it("keeps what goes with whoever moves, the passengers' on a barge too, but not an item moved away from them", async () => {
        await ok("write", "Gara", "--add", "equipped=[[Scudo]]", "--add", "equipped=[[Lanterna]]");
        await ok("write", "Molo", "--type", "place");
        await ok("write", "Isola", "--type", "place");
        expect(await ok("move", "Gara", "--to", "Molo")).not.toContain("equipped no more");
        expect(await ok("show", "Gara")).toContain("guard 10");
        await ok("write", "Chiatta", "--type", "item", "--set", "item=[[Barge]]");
        await ok("move", "Gara", "--to", "Chiatta");
        expect(await ok("move", "Chiatta", "--to", "Isola")).not.toContain("equipped no more");
        expect(await ok("show", "Gara")).toContain("equipped Scudo, Lanterna");
        expect(await ok("move", "Lanterna", "--to", "Isola")).toContain("Gara has Lanterna equipped no more.");
    });
});

describe("what came and waits to be equipped (CON-12)", () => {
    const waits = (names: string, lists = "equipped"): string => `Gara carries ${names}, not in Gara's ${lists}: until then the sheet has nothing of what `;
    const count = (output: string): number => output.split("Gara carries ").length - 1;

    beforeEach(async () => {
        await ok("write", "Anello", "--type", "item", "--set", "guard-bonus=1");
        await ok("write", "Sentiero", "--type", "place");
    });

    it("says it of what gives only a bonus, and only when the sheet would change: a band that raises might to 7 is no news to who has 9", async () => {
        expect(await ok("move", "Anello", "--to", "Gara")).toContain(waits("Anello", "equipped or grafts"));
        await ok("write", "Gara", "--add", "equipped=[[Anello]]");
        expect(await ok("show", "Gara")).toContain("guard 9");
        await ok("write", "Fascia", "--type", "item", "--set", "might=7");
        expect(await ok("move", "Fascia", "--to", "Gara")).toContain(waits("Fascia", "equipped or grafts"));
        await ok("move", "Fascia", "--to", "Sentiero");
        await ok("write", "Gara", "--set", "might=9");
        expect(await ok("move", "Fascia", "--to", "Gara")).not.toContain("Gara carries");
    });

    it("says it of what write adds to the inventory, once: not of what the call equips, of what changes nothing, or of what was there", async () => {
        expect(await ok("write", "Gara", "--add", "inventory=[[Anello]]")).toContain(waits("Anello", "equipped or grafts"));
        expect(await ok("write", "Gara", "--add", "inventory=[[Buckler]]", "--add", "inventory=[[Lantern]]")).toContain(waits("Buckler"));
        expect(count(await ok("write", "Gara", "--set", "inventory=[[Scudo]], [[Lanterna]], [[Anello]], [[Buckler]] 1, [[Lantern]] 1"))).toBe(0);
        expect(count(await ok("write", "Gara", "--set", "wit=5"))).toBe(0);
        // Taken off by choice is no arrival.
        await ok("write", "Gara", "--add", "equipped=[[Anello]]");
        expect(count(await ok("write", "Gara", "--remove", "equipped=[[Anello]]"))).toBe(0);
        await ok("write", "Mazza", "--type", "item", "--set", "blow=might-bonus + 1");
        expect(count(await ok("write", "Gara", "--add", "inventory=[[Mazza]]", "--add", "equipped=[[Mazza]]"))).toBe(0);
    });

    it("says it in one line for a new character with many things, and for one written in their hands", async () => {
        const names = ["Uno", "Due", "Tre", "Quattro", "Cinque", "Sei", "Sette", "Otto"];

        for (const name of names) {
            await ok("write", name, "--type", "item", "--set", "blow=grace-bonus");
        }

        const things = [...names, "Lantern"].map((name) => `[[${name}]]`).join(", ");
        const made = await ok("write", "Nora", "--type", "character", "--set", "role=pc", "--set", "grace=5", "--set", `inventory=${things}`, "--set", "equipped=[[Uno]]");
        expect(made).toContain("Nora carries Due, Tre, Quattro, Cinque, Sei, Sette, Otto, not in Nora's equipped: until then the sheet has nothing of what they give.");
        expect(made.split("not in Nora's equipped").length).toBe(2);
        expect(count(await ok("write", "Pugnale", "--type", "item", "--set", "blow=grace-bonus", "--in", "Gara"))).toBe(1);
        // One of the world keeps no sheet: a guard, a merchant.
        expect(await ok("write", "Bertoldo", "--type", "character", "--set", "role=npc", "--set", "grace=5", "--add", "inventory=[[Buckler]]")).not.toContain("not in Bertoldo's equipped");
    });

    it("says it of all that one of the master's carries as they join the party, once (T-621)", async () => {
        await ok("write", "Bertoldo", "--type", "character", "--set", "role=npc", "--set", "grace=5", "--set", "vocations=[[Warden]] 1", "--add", "inventory=[[Anello]]", "--add", "inventory=[[Buckler]]", "--add", "inventory=[[Tallow]] 2");
        const joined = await ok("write", "Bertoldo", "--set", "role=companion");
        expect(joined.split("Bertoldo carries").length).toBe(3);
        expect(joined).toContain("Bertoldo carries Anello, not in Bertoldo's equipped or grafts: ");
        expect(joined).toContain("Bertoldo carries Buckler, not in Bertoldo's equipped: ");
        expect(joined).not.toContain("Tallow,");
        expect(await ok("write", "Bertoldo", "--set", "grace=6")).not.toContain("Bertoldo carries");
    });

    it("says items and kinds that come in one move or trade in one line, and nothing of what stays in a pack", async () => {
        await ok("write", "Mazza", "--type", "item", "--set", "blow=might-bonus + 1");
        await ok("write", "Bottega", "--type", "place", "--set", "contains=[[Buckler]] 5, [[Mazza]], [[Lantern]] 2");
        const moved = await ok("move", "Mazza", "Buckler", "Lantern", "--from", "Bottega", "--to", "Gara");
        expect(moved).toContain(waits("Mazza, Buckler"));
        expect(count(moved)).toBe(1);
        expect(count(await ok("trade", "Gara", "--with", "Bottega", "--gives", "Mazza", "--gives", "Buckler 5"))).toBe(0);
        const traded = await ok("trade", "Gara", "--with", "Bottega", "--gets", "Buckler 1", "--gets", "Mazza");
        expect(traded).toContain(waits("Mazza, Buckler"));
        expect(count(traded)).toBe(1);
        // The item already in hand and a kind picked up beside it: the kind is still said.
        await ok("move", "Buckler", "--from", "Gara", "--to", "Sentiero");
        await ok("move", "Gara", "--to", "Sentiero");
        expect(await ok("move", "Mazza", "Buckler", "--from", "Sentiero", "--to", "Gara")).toContain(waits("Buckler"));
        await ok("write", "Sacca", "--type", "item");
        await ok("move", "Mazza", "--to", "Sacca");
        expect(count(await ok("move", "Sacca", "--to", "Gara"))).toBe(0);
        expect(await ok("move", "Mazza", "--to", "Gara")).toContain(waits("Mazza"));
    });

    it("names every list where a thing counts, the bonds' aside, a line for each group of lists, with calls that work as they are written", async () => {
        // A plate gives its toll and its bonus as a graft, its bonus alone in hand; a hook only its toll.
        await ok("write", "Piastra", "--type", "item", "--set", "guard-bonus=1", "--set", "toll=2");
        await ok("write", "Bottega", "--type", "place", "--set", "contains=[[Piastra]] 5, [[Buckler]] 3, [[Coil of Rope]] 2");
        const moved = await ok("move", "Piastra", "Buckler", "Coil of Rope", "--from", "Bottega", "--to", "Gara");
        expect(moved).toContain(
            "Gara carries Piastra, not in Gara's equipped or grafts: until then the sheet has nothing of what it gives. Put it where it goes: "
                + "worn or in hand, write Gara, add equipped=[[Piastra]]; or write Gara, remove inventory=[[Piastra]], add grafts=[[Piastra]] 5.",
        );
        expect(moved).toContain(waits("Buckler"));
        expect(moved).not.toContain("carries Coil of Rope");
        await ok("write", "Gara", "--remove", "inventory=[[Piastra]]", "--add", "grafts=[[Piastra]] 5");
        // The 8 of the fixture, and one for each of the five.
        expect(await ok("show", "Gara")).toContain("guard 13");
    });

    it("says it of what counts only in another list, and nothing of what is in one of them already, whatever its place", async () => {
        await ok("write", "Uncino", "--type", "item", "--set", "toll=2");
        const hook = "Gara carries Uncino, not in Gara's grafts: until then the sheet has nothing of what it gives. If that is its place, write Gara, remove inventory=[[Uncino]], add grafts=[[Uncino]].";
        expect(await ok("move", "Uncino", "--to", "Gara")).toContain(hook);
        await ok("write", "Gara", "--remove", "inventory=[[Uncino]]", "--add", "grafts=[[Uncino]]");
        expect(await ok("show", "Gara")).toContain("worst-toll 2");
        // A kind already fitted, which comes as a spare; and one that the same call fits.
        await ok("write", "Bottega", "--type", "place", "--set", "contains=[[Buckler]] 3");
        await ok("write", "Gara", "--add", "grafts=[[Buckler]]");
        expect(await ok("move", "Buckler", "--from", "Bottega", "--to", "Gara")).not.toContain("Gara carries");
        expect(await ok("write", "Gara", "--add", "inventory=[[Ox Band]]", "--add", "grafts=[[Ox Band]]")).not.toContain("Gara carries");
        // Of a bag, not what it holds: a deep list would read it, and it stays where it was put.
        await ok("write", "Sacca", "--type", "item");
        await ok("move", "Anello", "--to", "Sacca");
        expect(await ok("move", "Sacca", "--to", "Gara")).not.toContain("Gara carries");
    });

    it("does not take one more entry in a list for a change of the sheet: a formula that counts the grafts changes for any thing, a rope too", async () => {
        const systems = madeSystem("conta", {
            "system.yaml": [
                "title: a test system",
                "language: en",
                "fields: {grip: number, guard-bonus: bonus, grafts: list, sworn: list, gifts: list, oath: text, many: number}",
                "sheet: {Prove: [grip, many, guard-bonus, grafts?]}",
                'computed: {many: "grip + count(grafts) + count(equipped)"}',
                "bonus-lists: [grafts, sworn, gifts]",
                "page-lists: {grafts: item, sworn: item, gifts: topic}",
                "bonds: {sworn: {most: 2, needs: oath, rules: Oaths}}",
                "",
            ].join("\n"),
        });
        context = { ...context, systemFolders: [systems] };
        useSystem(folder, "conta");
        await ok("write", "Gara", "--set", "grip=1");
        await ok("write", "Corda", "--type", "item");
        expect(await ok("move", "Corda", "--to", "Gara")).not.toContain("Gara carries");
        // Neither a bond, which has its own note, nor a list of topics is a place for a ring.
        expect(await ok("move", "Anello", "--to", "Gara")).toContain("not in Gara's grafts: until then the sheet has nothing of what it gives. If that is its place, write Gara, add grafts=[[Anello]].");
    });

    it("says it while an adventure is written too, of its characters with a sheet", async () => {
        removeFolder(folder);
        folder = makeTempFolder();
        context = testContext(folder);
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        await ok("write", "Gara", "--type", "character", "--set", "role=pc", "--set", "grace=5");
        expect(await ok("write", "Gara", "--add", "inventory=[[Buckler]]")).toContain(waits("Buckler"));
    });

    it("says what would only worsen a roll, and leaves to the bond's own note what the call binds (BND-4)", async () => {
        const systems = madeSystem("prova", {
            "system.yaml": [
                "title: a test system",
                "language: en",
                "fields: {mira: modifier, guard: number, guard-bonus: bonus, noisy: number, attunement: text, attuned: list}",
                "sheet: {Prove: [mira, guard, attuned?]}",
                "sheet-dice: {1d20: [mira]}",
                'sheet-odds: {better: 2d20kh1, worse: 2d20kl1, when: [{fields: [mira], worse: "count(equipped, noisy = 1)"}]}',
                "bonus-lists: [attuned]",
                "page-lists: {attuned: item}",
                "bonds: {attuned: {most: 3, needs: attunement, while: equipped, rules: Attunement}}",
                "",
            ].join("\n"),
        });
        context = { ...context, systemFolders: [systems] };
        useSystem(folder, "prova");
        await ok("write", "Stivali", "--type", "item", "--set", "noisy=1");
        await ok("write", "Sigillo", "--type", "item", "--set", "guard-bonus=1", "--set", "attunement=true");
        expect(await ok("move", "Stivali", "--to", "Gara")).toContain(waits("Stivali"));
        // Not bound, the seal gives nothing even worn.
        expect(count(await ok("move", "Sigillo", "--to", "Gara"))).toBe(0);
        await ok("write", "Gara", "--remove", "inventory=[[Sigillo]]");
        const bound = await ok("write", "Gara", "--add", "inventory=[[Sigillo]]", "--add", "attuned=[[Sigillo]]");
        expect(bound).toContain("Its bonuses count while it is in equipped too: add equipped=[[Sigillo]] when worn or held.");
        expect(count(bound)).toBe(0);
        await ok("move", "Sigillo", "--to", "Sentiero");
        expect(await ok("move", "Sigillo", "--to", "Gara")).toContain(waits("Sigillo"));
    });
});

/** Gara's rows of blows as the dashboard reads them: the dice of each row's free roll, and why they are better or worse when they are. */
async function blows(): Promise<Record<string, { dice: string; odds?: unknown; }>>
{
    const groups = JSON.parse(await ok("view", "Gara", "--json")).sheet as { name: string; items?: { item: string; values: { field: string; roll?: { notation: string; odds?: unknown; }; }[]; }[]; }[];
    const rows = groups.find((group) => group.name === "Blows")?.items ?? [];
    return Object.fromEntries(rows.map((row) => {
        const roll = row.values.find((value) => value.field === "blow")?.roll;
        return [row.item, { dice: roll?.notation.replace(/[+-]\d+$/, "") ?? "", ...(roll?.odds === undefined ? {} : { odds: roll.odds }) }];
    }));
}
