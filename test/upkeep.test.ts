// What the party uses up (D-435, D-447; UPK-1–UPK-4), on the fake system: a day's hardtack outside a settlement under the rigor «rules», the days hungry and the
// resolve lost past them, a night's lodging in a settlement, what burns spent as it is lit, one night's sleep in 20 hours and the stamina dice of a breather.
// The 5e's exhaustion is in the 5e's repository.
import { chmodSync, linkSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { change } from "../src/commands/change/change.ts";
import type { Context } from "../src/core/context.ts";
import { filesIn } from "../src/core/files.ts";
import { inPlay, makeTempFolder, removeFolder, testContext, useSystem } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("config", "rigor", "rules");
    await ok("advance", "--to", "day 1, 18:00");
    await ok("write", "Guadoscuro", "--type", "place", "--set", "kind=village");
    await ok("write", "Locanda", "--type", "place");
    await ok("write", "Guadoscuro", "--add", "contains=[[Locanda]]");
    await ok("write", "Bosco", "--type", "place");
    // Might 5 gives +1: two days and one more hungry before resolve is lost.
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "might=5", "--add", "inventory=[[Hardtack]] 2", "--add", "inventory=[[Rushlight]] 3");
    await ok("write", "Bosco", "--add", "contains=[[Ettore]]");
});

afterEach(() => removeFolder(folder));

describe("the day's food", () => {
    it("spends a day's hardtack at each midnight outside a settlement, and says no water where the system names none (UPK-1)", async () => {
        const passed = await ok("advance", "--by", "1d");
        expect(passed).toContain("Ettore eats a day's food:");
        expect(passed).not.toContain("Water:");
        expect(page("characters/Ettore.md")).toContain('"[[Hardtack]] 1"');
    });

    it("says when the last of it is eaten, for the player to hear (UPK-2, playtest 05)", async () => {
        expect(await ok("advance", "--by", "1d")).not.toContain("That was the last");
        expect(await ok("advance", "--by", "1d")).toContain("That was the last Hardtack: tell the player before tomorrow.");
    });

    it("counts a kind of the campaign that derives from the system's, as Gallette from Hardtack, and Giunco as a Rushlight (UPK-1, UPK-3)", async () => {
        await ok("write", "Gallette", "--type", "item", "--set", "item=[[Hardtack]]");
        await ok("write", "Giunco", "--type", "item", "--set", "item=[[Rushlight]]");
        await ok("write", "Ettore", "--remove", "inventory=[[Hardtack]] 2", "--remove", "inventory=[[Rushlight]] 3", "--add", "inventory=[[Gallette]] 2", "--add", "inventory=[[Giunco]] 3");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore eats a day's food:");
        expect(page("characters/Ettore.md")).toContain('"[[Gallette]] 1"');
        expect(await ok("effect", "add", "Ettore", "Giunco")).toContain("until day 2, 20:00");
        expect(page("characters/Ettore.md")).toContain('"[[Giunco]] 2"');
    });

    it("spends nothing in a settlement, or in a place inside one (UPK-1)", async () => {
        await ok("move", "Ettore", "--to", "Locanda");
        const passed = await ok("advance", "--by", "2d");
        expect(passed).not.toContain("eats");
        expect(page("characters/Ettore.md")).toContain('"[[Hardtack]] 2"');
    });

    it("counts the days hungry, and past the grace raises what it worsens each midnight; eating sets them back (UPK-2)", async () => {
        await ok("advance", "--by", "2d");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore has no Hardtack: days-hungry 1, of 3 before resolve-loss. Read Hunger.");
        await ok("advance", "--by", "2d");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore has no Hardtack: days-hungry 4, past 3: resolve-loss 0 → 1. Read Hunger.");
        await ok("write", "Ettore", "--add", "inventory=[[Hardtack]] 1");
        expect(await ok("advance", "--by", "1d")).toContain("days-hungry back to 0.");
        expect(page("characters/Ettore.md")).not.toContain("days-hungry");
    });

    it("counts nothing under the rigor «smooth» (UPK-1)", async () => {
        await ok("config", "rigor", "smooth");
        expect(await ok("advance", "--by", "3d")).not.toContain("Hardtack");
        expect(page("characters/Ettore.md")).toContain('"[[Hardtack]] 2"');
    });
});

describe("what a night's sleep takes away (D-449)", () => {
    it("lowers resolve lost by one, never below 0, and nothing after a day hungry; at 0 grit it gives nothing at all", async () => {
        await ok("write", "Ettore", "--set", "vocations=[[Warden]] 1", "--set", "grit=9/9");
        await ok("write", "Ettore", "--set", "resolve-loss=2/5");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toContain("Ettore: resolve-loss 2/5 → 1/5.\nFor the rest");
        // A day later, so that only the hunger bars it.
        await ok("advance", "--by", "24h");
        await ok("write", "Ettore", "--set", "days-hungry=2");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).not.toContain("resolve-loss 1/5 → 0/5");
        await ok("write", "Ettore", "--unset", "days-hungry");
        await ok("change", "Ettore", "grit", "--to", "0");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toContain("At 0 grit when it began, Ettore gains nothing from it.");
    });
});

describe("the lodging in a settlement (D-449, UPK-4)", () => {
    it("pays a night of the lodging chosen at each midnight there, says what to do without one or without money, and pays nothing outside", async () => {
        await ok("move", "Ettore", "--to", "Locanda");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore has no lodging to pay a day in a settlement: ask the player, then set lodging=Inn, one of Hayloft, Inn, Manor;");
        await ok("write", "Ettore", "--set", "lodging=Inn", "--set", "money=3 shilling");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore pays an Inn day: money 3 shilling → 1 shilling.");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore cannot pay an Inn day, 2 shilling, with money 1 shilling: a poorer lifestyle, work or a debt, as you judge. Read Lodging.");
        await ok("write", "Ettore", "--set", "lodging=Hayloft");
        expect(await ok("advance", "--by", "1d")).not.toContain("Ettore pays");
        await ok("write", "Ettore", "--set", "lodging=Manor");
        await ok("move", "Ettore", "--to", "Bosco");
        expect(await ok("advance", "--by", "1d")).not.toContain("Ettore pays");
        expect(page("characters/Ettore.md")).toContain("money: 1 shilling");
    });

    it("says each line once however many midnights pass, and lets the master charge a lodging of the campaign's (UPK-4)", async () => {
        await ok("move", "Ettore", "--to", "Locanda");
        const passed = await ok("advance", "--by", "3d");
        expect(passed.split("Ettore has no lodging").length).toBe(2);
        await ok("config", "values", "lodging: [Stalla]");
        await ok("write", "Ettore", "--set", "lodging=Stalla");
        expect(await ok("advance", "--by", "1d")).toContain(
            "Ettore's lodging Stalla has no price here: charge the day with change Ettore money, or set one of Hayloft, Inn, Manor. Read Lodging.",
        );
    });
});

describe("what comes back at dawn (D-571, RST-2)", () => {
    it("names, at the dawn an advance goes through, what the whole party carries below its maximum and who would gain from a night's sleep not had in its time, and gives nothing", async () => {
        await ok("write", "Ettore", "--set", "grit=3/9");
        await ok("write", "Lanterna cieca", "--type", "item", "--set", "charges=2/5");
        // A companion in another place is still the party's at dawn.
        await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "grit=6/6", "--add", "inventory=[[Lanterna cieca]]");
        await ok("write", "Locanda", "--add", "contains=[[Lena]]");
        expect(await ok("advance", "--to", "day 2, 05:00")).not.toContain("Dawn");
        const dawn = await ok("advance", "--to", "day 2, 07:00");
        expect(dawn).toContain(
            "Dawn came at day 2, 05:30. Below their maximum, what the party carries: Lanterna cieca charges 2/5 (Lena); what comes back at dawn, its text says: give it with change.",
        );
        // Lena, at her maximum, would gain nothing.
        expect(dawn).toContain("No night's sleep in the last 20h: Ettore (none yet). If they slept, give it with change and the recipe night's sleep.");
        expect(page("items/Lanterna cieca.md")).toContain("charges: 2/5");
        await ok("change", "Ettore", "--recipe", "night's sleep");
        await ok("change", "Ettore", "grit", "--to", "4");
        // The next dawn, 22 hours later, is past the 20 hours: the sleep had at day 2, 07:00 is named.
        expect(await ok("advance", "--to", "day 3, 06:00")).toContain("Ettore (last at day 2, 07:00)");
    });

    it("says nothing at a dawn with all at their maximum", async () => {
        await ok("write", "Ettore", "--set", "grit=9/9");
        expect(await ok("advance", "--to", "day 2, 08:00")).not.toContain("Dawn");
    });
});

describe("one night's sleep in 20 hours (D-449, RST-1)", () => {
    it("gives nothing from a second one called within 20 hours of the last that gave something, its hours advanced first, and says from when (D-500)", async () => {
        await ok("write", "Ettore", "--set", "grit=3/12");
        await ok("advance", "--by", "7h");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toContain("grit 3/12 → 12/12");
        await ok("change", "Ettore", "grit", "--to", "4");
        await ok("advance", "--by", "7h");
        const again = await ok("change", "Ettore", "--recipe", "night's sleep");
        expect(again).toContain("Ettore had a night's sleep at day 2, 01:00, and gains nothing from another before day 2, 21:00: one in 20h.");
        expect(again).not.toContain("grit 4/12 →");
        // 19 hours after the last are too few; 20 are enough.
        await ok("advance", "--to", "day 2, 20:00");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).not.toContain("grit 4/12 →");
        await ok("advance", "--to", "day 2, 21:00");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toContain("grit 4/12 → 12/12");
    });
});

describe("what a rest brings back on the items carried (DAT-4)", () => {
    beforeEach(async () => {
        await ok("write", "Bark", "--type", "item", "--set", "bark-body=7/7", "--set", "bark-head=7/7", "--set", "mends=1");
        await ok("write", "Ettore's Bark", "--type", "item", "--set", "item=[[Bark]]", "--set", "bark-body=4/7");
        await ok("write", "Board", "--type", "item", "--set", "bark-body=2/5");
        await ok("write", "Satchel", "--type", "item", "--add", "contains=[[Ettore's Bark]]");
        await ok("write", "Ettore", "--set", "grit=3/12", "--add", "inventory=[[Satchel]]", "--add", "inventory=[[Board]]");
    });

    const rest = (): Promise<string> => ok("change", "Ettore", "--recipe", "night's sleep");

    it("gives each what its own page says, inside another too, and leaves to the master only what no recipe brings back", async () => {
        await ok("advance", "--by", "7h");
        const rested = await rest();
        expect(rested).toContain("Ettore: grit 3/12 → 12/12; Ettore's Bark bark-body 4/7 → 5/7.");
        // The board says no amount: its text does, and the master gives it.
        expect(rested).toContain("Ettore carries Board bark-body 2/5: its page says what comes back and when; give it with change.");
        expect(page("items/Ettore's Bark.md")).toContain("bark-body: 5/7");
        expect(page("items/Bark.md")).toContain("bark-body: 7/7");
        expect(page("items/Board.md")).toContain("bark-body: 2/5");
        const written = readFileSync(join(folder, "log.jsonl"), "utf8").split("\n").filter((line) => line.includes("bark-body") && line.includes("counter-changed"));
        expect(written).toHaveLength(1);
        expect(written[0]).toContain('"before":"4/7","after":"5/7"');
    });

    it("says of whom rests, and of what they carry, whose base two pages share by name, that it brought back nothing they read from it, with the way out (T-620)", async () => {
        writeFileSync(join(folder, "world", "Bark.md"), "Un'altra corteccia.\n");
        await ok("advance", "--by", "7h");
        const rested = await rest();
        expect(rested).toContain("Ettore: grit 3/12 → 12/12.");
        expect(rested).toContain("Ettore's Bark reads nothing from its base, so this brought back nothing its base says. Two pages have the same name: ");
        const fix = /such as (rename "[^"]+" "a new name")/.exec(rested)?.[1] ?? "";
        expect(rested).toContain("Then give with change what is missing.");
        // The remedy as it is printed: the one renamed is the other, and the next night gives what the page says.
        const [, path] = /rename "([^"]+)"/.exec(fix) ?? [];
        await ok("rename", path, "Corteccia vecchia");
        await ok("advance", "--by", "20h");
        const next = await rest();
        expect(next).not.toContain("reads nothing from its base");
        expect(next).toContain("Ettore's Bark bark-body 4/7 → 5/7");
        // Whom a rest gives nothing is told nothing of it.
        writeFileSync(join(folder, "world", "Bark.md"), "Un'altra corteccia.\n");
        expect(await rest()).not.toContain("reads nothing from its base");
    });

    it("gives nothing from a rest that gives its wearer nothing, and as many as the rests passed at once, never past the most (RST-1)", async () => {
        await ok("advance", "--by", "7h");
        await rest();
        expect(await rest()).not.toContain("Ettore's Bark");
        expect(page("items/Ettore's Bark.md")).toContain("bark-body: 5/7");
        await ok("advance", "--by", "5d");
        const long = await rest();
        expect(long).toContain("Ettore's Bark bark-body 5/7 → 7/7");
        // Back at its base's value, the page reads it from there again (INH-9).
        expect(page("items/Ettore's Bark.md")).not.toContain("bark-body");
    });

    it("leaves the choice to the player when fewer come back than are spent, in two places", async () => {
        await ok("change", "Ettore's Bark", "bark-head", "--to", "6");
        await ok("advance", "--by", "7h");
        const rested = await rest();
        expect(rested).toContain("Ask the player: on Ettore's Bark, which bark come back, up to 1 of bark-body 4/7, bark-head 6/7");
        expect(rested).not.toContain("→ 5/7");
    });

    it("is said at dawn as a rest not had, never as something to give by hand (RST-2)", async () => {
        await ok("change", "Ettore", "grit", "--to", "12");
        const dawn = await ok("advance", "--to", "day 2, 06:00");
        expect(dawn).toContain("what the party carries: Board bark-body 2/5 (Ettore)");
        expect(dawn).not.toContain("Ettore's Bark");
        expect(dawn).toContain("No night's sleep in the last 20h: Ettore (none yet).");
    });

    it("is still said at dawn when only a recipe the dawn does not name brings it back (RST-2)", async () => {
        await ok("write", "Glow Lamp", "--type", "item", "--set", "glow=1/5");
        await ok("write", "Ettore", "--add", "inventory=[[Glow Lamp]]");
        expect(await ok("advance", "--to", "day 2, 06:00")).toContain("Glow Lamp glow 1/5 (Ettore)");
        expect(await ok("change", "Ettore", "--recipe", "dousing")).toContain("Glow Lamp glow 1/5 → 3/5");
    });

    it("comes back once to a thing both carried and worn, and to one two of the party hold, or that reads it from the other's", async () => {
        await ok("write", "Old Bark", "--type", "item", "--set", "bark-body=3/7", "--set", "mends=1");
        await ok("write", "Copy", "--type", "item", "--set", "item=[[Old Bark]]");
        await ok("write", "Ettore", "--add", "inventory=[[Old Bark]]", "--add", "equipped=[[Old Bark]]");
        await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "grit=5/9", "--add", "inventory=[[Copy]]");
        await ok("move", "Lena", "--to", "Bosco");
        await ok("move", "Ettore", "--to", "Bosco");
        // In both their hands, as only a file written by hand can say.
        const lena = join(folder, "world", "characters", "Lena.md");
        writeFileSync(lena, readFileSync(lena, "utf8").replace('"[[Copy]]"', '"[[Copy]]"\n  - "[[Old Bark]]"'));
        expect(readFileSync(lena, "utf8")).toContain("[[Old Bark]]");
        await ok("advance", "--by", "7h");
        const rested = await ok("change", "--recipe", "night's sleep");
        expect(rested).toContain("Lena: grit 5/9 → 9/9");
        expect(rested.split("Old Bark bark-body 3/7 → 4/7")).toHaveLength(2);
        expect(rested).not.toMatch(/bark-body (\S+) → \1/);
        expect(rested).not.toContain("→ 5/7 (");
        expect(await ok("show", "Copy")).toContain("bark-body: 4/7");
        expect(page("items/Old Bark.md")).toContain("bark-body: 4/7");
    });
});

describe("a rest that something stops gives nothing to anyone (DAT-4)", () => {
    beforeEach(async () => {
        await ok("write", "Bark", "--type", "item", "--set", "bark-body=7/7", "--set", "mends=1");
        await ok("write", "Ettore's Bark", "--type", "item", "--set", "item=[[Bark]]", "--set", "bark-body=4/7");
        await ok("write", "Lena's Bark", "--type", "item", "--set", "item=[[Bark]]", "--set", "bark-body=4/7");
        await ok("write", "Satchel", "--type", "item", "--add", "contains=[[Ettore's Bark]]");
        await ok("write", "Ettore", "--set", "grit=3/12", "--add", "inventory=[[Satchel]]");
        await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "grit=5/9", "--add", "inventory=[[Lena's Bark]]");
        await ok("move", "Lena", "--to", "Bosco");
        await ok("effect", "add", "Ettore", "Drained", "--for", "night's sleep");
        await ok("advance", "--by", "7h");
    });

    const file = (path: string): string => join(folder, "world", path);
    const everyFile = (): Record<string, string> => Object.fromEntries(filesIn(folder, () => true).map((path) => [path, readFileSync(path, "utf8")]));

    it.each<[string, () => void, string]>([
        ["two pages with the name of a thing carried", () => writeFileSync(file("Satchel.md"), "x\n"), "Two pages have the same name: world/Satchel.md and world/items/Satchel.md."],
        ["two with the name of a thing inside another", () => writeFileSync(file("Ettore's Bark.md"), "x\n"), "Two pages have the same name: world/Ettore's Bark.md"],
        ["two with the name of a thing the second of the party carries", () => writeFileSync(file("Lena's Bark.md"), "x\n"), "Two pages have the same name: world/Lena's Bark.md"],
        ["a page that is a link to a file elsewhere", () => linkSync(file("items/Lena's Bark.md"), join(folder, "elsewhere.txt")), "is a link to a file somewhere else"],
        ["a page that cannot be written", () => chmodSync(file("items/Lena's Bark.md"), 0o444), "Lena's Bark.md"],
        ["a log that cannot be written", () => chmodSync(join(folder, "log.jsonl"), 0o444), "log.jsonl"],
    ])("stopped by %s", async (_what, breakIt, why) => {
        breakIt();
        const before = everyFile();
        const { exitCode, output } = await runCommandLine(["change", "--recipe", "night's sleep"], context);
        [file("items/Lena's Bark.md"), join(folder, "log.jsonl")].forEach((path) => chmodSync(path, 0o644));
        expect(exitCode, output).toBe(1);
        expect(output).toContain(why);
        expect(output).toMatch(/\. Nothing changed\.$/);
        expect(everyFile()).toEqual(before);
    });

    it("is given whole once the name is put right as the refusal says", async () => {
        writeFileSync(file("Lena's Bark.md"), "x\n");
        const refused = (await runCommandLine(["change", "--recipe", "night's sleep"], context)).output;
        const [, path, name] = /rename "([^"]+)" "([^"]+)"/.exec(refused) ?? [];
        await ok("rename", path, name);
        const rested = await ok("change", "--recipe", "night's sleep");
        expect(rested).toContain("Ettore: Drained ended; grit 3/12 → 12/12; Ettore's Bark bark-body 4/7 → 5/7.");
        expect(rested).toContain("Lena: grit 5/9 → 9/9");
    });

    it("nor does time pass through a dawn that cannot say what the party carries (RST-2)", async () => {
        writeFileSync(file("Ettore's Bark.md"), "x\n");
        const before = everyFile();
        expect((await runCommandLine(["advance", "--by", "1d"], context)).output).toContain("Two pages have the same name");
        expect(everyFile()).toEqual(before);
    });
});

describe("several rests passed in one advance (RST-1)", () => {
    beforeEach(async () => {
        await ok("config", "rigor", "smooth");
        // Warden 4 regains two stamina dice a night.
        await ok("write", "Ettore", "--set", "vocations=[[Warden]] 4", "--set", "grit=5/21", "--set", "stamina-d6=0/4", "--set", "resolve-loss=4/5");
    });

    it("counts one for each whole 20 hours of the advance, in one line for each field, and says how many and over which stretch", async () => {
        await ok("advance", "--by", "2d");
        const rested = await ok("change", "Ettore", "--recipe", "night's sleep");
        expect(rested).toContain("stamina-d6 0/4 → 4/4");
        expect(rested).toContain("resolve-loss 4/5 → 2/5");
        expect(rested).toContain("Counted 2 times for Ettore, one in 20h of the last advance (day 1, 18:00 → day 3, 18:00): if they rested fewer, take back with change what is too much.");
        expect(rested).not.toContain("The game date did not move");
        // The hours counted are spent: another at once gives nothing.
        await ok("change", "Ettore", "stamina-d6", "--to", "0");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toContain("gains nothing from another before day 4, 14:00");
    });

    it("counts one for an advance shorter than two of them, and for hours advanced before something else passed", async () => {
        await ok("advance", "--by", "1d 12h");
        const rested = await ok("change", "Ettore", "--recipe", "night's sleep");
        expect(rested).toContain("stamina-d6 0/4 → 2/4");
        expect(rested).not.toContain("Counted");
        await ok("advance", "--by", "3d");
        await ok("advance", "--by", "7h");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toContain("resolve-loss 3/5 → 2/5");
    });

    it("leaves to the player all that comes back of several kinds of dice, the rests together (DAT-4)", async () => {
        await ok("write", "Ettore", "--set", "vocations=[[Warden]] 4, [[Scout]] 4", "--set", "stamina-d4=0/4");
        await ok("advance", "--by", "20h");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toContain("up to 4 of stamina-d6 0/4, stamina-d4 0/4");
        await ok("advance", "--by", "1d 16h");
        await ok("change", "Ettore", "stamina-d6", "--to", "1");
        expect(await ok("change", "Ettore", "--recipe", "night's sleep")).toMatch(/stamina-d6 1\/4 → 4\/4; stamina-d4 0\/4 → 4\/4/);
    });

    it("gives nothing, however long, to who is at 0 of what it needs", async () => {
        await ok("change", "Ettore", "grit", "--to", "0");
        await ok("advance", "--by", "5d");
        const rested = await ok("change", "Ettore", "--recipe", "night's sleep");
        expect(rested).toContain("At 0 grit when it began, Ettore gains nothing from it.");
        expect(rested).not.toContain("Counted");
    });
});

describe("stamina dice in a breather (D-449)", () => {
    beforeEach(async () => {
        // Warden 3: three stamina-d6, each with might +1; grit 6 + 9 + 1.
        await ok("write", "Ettore", "--set", "vocations=[[Warden]] 3", "--set", "grit=5/16");
    });

    it("spends them in one step: each die with the might bonus, the grit back, the dice taken; never more than one has", async () => {
        const spent = await ok("change", "Ettore", "stamina-d6", "--spend", "2", "--recipe", "breather");
        expect(spent).toMatch(/^Ettore spends 2 stamina-d6: 2d6\+2 = \[\d+, \d+\] \+ 2, \d+; grit 5\/16 → \d+\/16; stamina-d6 3\/3 → 1\/3\.$/);
        const refused = await runCommandLine(["change", "Ettore", "stamina-d6", "--spend", "2", "--recipe", "breather"], context);
        expect(refused.output).toBe("Ettore has 1 stamina-d6: spend a whole number of them, from 1 up to that. Nothing changed.");
        const night = await runCommandLine(["change", "Ettore", "stamina-d6", "--spend", "1", "--recipe", "night's sleep"], context);
        expect(night.output).toBe("night's sleep spends no dice, not stamina-d6. Nothing changed.");
    });

    it("says who chooses the dice the rest lets one spend: the player for the player character, with ask where its buttons are, the master for a companion (DAT-4, ASK-14)", async () => {
        await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "vocations=[[Scout]] 2", "--set", "grit=3/12");
        await ok("write", "Bosco", "--add", "contains=[[Lena]]");
        const rested = await ok("change", "--recipe", "breather");
        expect(rested).toContain('Ettore: nothing changed. Ask the player how many of stamina-d6 3/3 they spend, then change with spend and recipe "breather".');
        expect(rested).toContain('Lena: nothing changed. Choose whether Lena spends stamina-d4 2/2: change with spend and recipe "breather".');
        const page = { choose: async () => undefined, spendDice: async () => 0 as const };
        const asking = change.format(await change.run(change.input.parse({ recipe: "breather" }), { ...context, page }));
        expect(asking).toContain('The player spends stamina-d6 3/3 on the page, one die at a time: ask with recipe "breather", even when they already said how many.');
        // A form alone spends no dice: the player chooses them in words.
        const form = change.format(await change.run(change.input.parse({ recipe: "breather" }), { ...context, player: { choose: async () => undefined } }));
        expect(form).toContain("Ask the player how many of stamina-d6 3/3 they spend, then change with spend and recipe");
    });

    it("takes the faces of physical dice, one for each die, and logs the roll as physical (ASK-8, ASK-14)", async () => {
        await ok("config", "dice", "physical");
        expect(await ok("change", "--recipe", "breather")).toContain(
            'Ettore: nothing changed. Ask the player how many of stamina-d6 3/3 they spend and roll with their own dice, then change with spend and recipe "breather" and values, the faces they tell.',
        );
        expect(await ok("change", "Ettore", "stamina-d6", "--spend", "2", "--recipe", "breather", "--values", "6,1")).toBe(
            "Ettore spends 2 stamina-d6: 2d6+2 = [6, 1] + 2, 9; grit 5/16 → 14/16; stamina-d6 3/3 → 1/3.",
        );
        const logged = readFileSync(join(folder, "log.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line) as { type: string; data: { physical?: boolean; }; });
        expect(logged.filter((entry) => entry.type === "roll").at(-1)?.data.physical).toBe(true);
        const refused = await runCommandLine(["change", "Ettore", "stamina-d6", "--spend", "1", "--recipe", "breather", "--values", "6,1"], context);
        expect(refused.output).toBe("Give one face for each die spent: 1 stamina-d6, 2 faces. Nothing changed.");
        const alone = await runCommandLine(["change", "Ettore", "grit", "--by", "3", "--values", "3"], context);
        expect(alone.output).toContain("Give values with the dice of a recipe");
    });

    it("gives back on the effect that gives the grit, under which the page keeps its own (EFF-7)", async () => {
        await ok("effect", "add", "Ettore", "Forma di cinghiale", "--set", "grit=10");
        const spent = await ok("change", "Ettore", "stamina-d6", "--spend", "1", "--recipe", "breather");
        expect(spent).toMatch(/^Ettore spends 1 stamina-d6: 1d6\+1 = \[\d+\] \+ 1, \d+; grit 10\/16 → \d+\/16 in Forma di cinghiale; stamina-d6 3\/3 → 2\/3\.$/);
        const page = readFileSync(join(folder, "world", "characters", "Ettore.md"), "utf8");
        expect(page).toContain("grit: 5/16");
        expect(page).not.toMatch(/Forma di cinghiale[^\n]*grit=10\b/);
    });

    it("says the rules the grit touches, as change does, when it leaves 0 (DAT-3)", async () => {
        await ok("change", "Ettore", "grit", "--to", "0");
        const spent = await ok("change", "Ettore", "stamina-d6", "--spend", "1", "--recipe", "breather");
        expect(spent).toContain('\ngrit is no longer at 0: read rules "');
    });
});

describe("what burns", () => {
    it("spends a rushlight as it is lit, and ends it after two hours (UPK-3)", async () => {
        const lit = await ok("effect", "add", "Ettore", "Rushlight");
        expect(lit).toContain("until day 1, 20:00");
        expect(page("characters/Ettore.md")).toContain('"[[Rushlight]] 2"');
        expect(await ok("advance", "--by", "2h")).toContain("Ended:");
    });

    it("spends tallow for a lantern, and refuses what has nothing to light (UPK-3)", async () => {
        const none = await runCommandLine(["effect", "add", "Ettore", "Lantern"], context);
        expect(none.exitCode).toBe(1);
        expect(none.output).toBe("Ettore carries no Tallow, in what it holds, to light Lantern. If the story gives some, add it to what Ettore carries first. Nothing changed.");
        await ok("write", "Ettore", "--add", "inventory=[[Tallow]] 1");
        expect(await ok("effect", "add", "Ettore", "Lantern")).toContain("until day 1, 23:00");
        expect(page("characters/Ettore.md")).not.toContain("[[Tallow]]");
    });

    it("shows the party with an effect named as two pages are, which burns nothing", async () => {
        await ok("effect", "add", "Ettore", "Lume");
        writeFileSync(join(folder, "world", "Lanterna.md"), "---\naliases: [Lume]\n---\n");
        writeFileSync(join(folder, "world", "Fiaccola.md"), "---\naliases: [Lume]\n---\n");
        const party = JSON.parse(await ok("view", "--json")).party as { effects: { name: string; burns?: unknown; }[]; }[];
        expect(party[0].effects.find((effect) => effect.name === "Lume")).not.toHaveProperty("burns");
    });
});

function page(path: string): string
{
    return readFileSync(join(folder, "world", path), "utf8");
}

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

describe("many midnights at once (UPK-1)", () => {
    it("says each member's days alike once, the last of them, while every day is counted and logged", async () => {
        const days = 30;
        const own = makeTempFolder();
        const there = testContext(own);
        const run = async (...args: string[]): Promise<string> => (await runCommandLine(args, there)).output;
        await run("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        inPlay(own);
        await run("config", "rigor", "rules");
        await run("advance", "--to", "day 1, 18:00");
        await run("write", "Bosco", "--type", "place");

        for (const name of ["Ettore", "Lena", "Bruna"]) {
            await run("write", name, "--type", "character", "--set", name === "Ettore" ? "role=pc" : "role=companion", "--set", "might=5", "--add", "inventory=[[Hardtack]] 40");
            await run("write", "Bosco", "--add", `contains=[[${name}]]`);
        }

        const out = await run("advance", "--by", `${days}d`);
        const eats = out.split("\n").filter((line) => line.includes("eats a day's food"));
        expect(eats).toHaveLength(3);
        expect(eats[0]).toContain(`(${days} days alike; the last shown)`);
        expect(readFileSync(join(own, "world", "characters", "Ettore.md"), "utf8")).toContain(`[[Hardtack]] ${40 - days}`);
    }, 60_000);
});

describe("what is paid again and again (UPK-4)", () => {
    let systems: string;

    // A game without food, with a rent by the month and a board by the day; day 1 is 30 January: day 3 is 1 February, day 31 1 March, day 62 1 April.
    beforeEach(async () => {
        systems = join(folder, "..", `${basename(folder)}-systems`);
        mkdirSync(join(systems, "prova"), { recursive: true });
        writeFileSync(
            join(systems, "prova", "system.yaml"),
            [
                "title: a test system",
                "language: en",
                "coins: ed 1",
                "fields: {housing: text, lifestyle: text}",
                "expenses:",
                "  housing: {costs: {Container: 100 ed, Loft: 1000 ed}, every: month, rules: Housing}",
                "  lifestyle: {costs: {Kibble: 3 ed}}",
                "",
            ].join("\n"),
        );
        context = { ...context, systemFolders: [systems] };
        useSystem(folder, "prova");
        await ok("config", "calendar-start", "30 January");
    });

    afterEach(() => removeFolder(systems));

    it("pays each month at its first midnight, anywhere, what the field names then, and each day only in a settlement, in a game without food", async () => {
        await ok("write", "Ettore", "--set", "money=250 ed", "--set", "housing=Container", "--set", "lifestyle=Kibble");
        const first = await ok("advance", "--by", "1d");
        expect(first).not.toContain("pays");
        expect(first).not.toContain("food");
        // Changed in the middle of the month, it pays nothing and gives nothing back: the month after pays it.
        await ok("write", "Ettore", "--set", "housing=Loft");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore cannot pay the month of housing Loft, 1000 ed, with money 250 ed: nothing paid. Read Housing.");
        expect(page("characters/Ettore.md")).toContain("money: 250 ed");
        await ok("write", "Ettore", "--set", "housing=Container");
        const months = await ok("advance", "--by", "59d");
        expect(months).toContain("Ettore pays the month of housing Container: money 150 ed → 50 ed. (2 months alike; the last shown)");
        expect(page("characters/Ettore.md")).toContain("money: 50 ed");
        await ok("move", "Ettore", "--to", "Locanda");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore pays the day of lifestyle Kibble: money 50 ed → 47 ed.");
        await ok("write", "Ettore", "--unset", "housing");
        expect(await ok("advance", "--by", "30d")).toContain("Ettore has no housing: nothing paid for the month; set housing to one of Container, Loft when it has one. Read Housing.");
    });

    it("pays the month of a companion who spends that midnight away from who plays, never of one who left or died (T-613)", async () => {
        await ok("write", "Ettore", "--set", "money=250 ed", "--set", "housing=Container");

        for (const [name, role] of [["Lena", "role=companion"], ["Bruno", "role=npc"], ["Ada", "role=companion"]]) {
            await ok("write", name, "--type", "character", "--set", role, "--set", "money=250 ed", "--set", "housing=Container");
        }

        await ok("write", "Ada", "--set", "status=dead");
        await ok("write", "Locanda", "--add", "contains=[[Lena]]");
        const first = await ok("advance", "--by", "2d");
        expect(first).toContain("Ettore pays the month of housing Container: money 250 ed → 150 ed.");
        expect(first).toContain("Lena pays the month of housing Container: money 250 ed → 150 ed.");
        expect(first).not.toContain("Bruno");
        expect(first).not.toContain("Ada");
        expect(page("characters/Lena.md")).toContain("money: 150 ed");
    });

    it("pays nothing under the rigor «smooth», nor later what passed under it; under a custom one, by the food's level, as the lodging", async () => {
        await ok("write", "Ettore", "--set", "money=250 ed", "--set", "housing=Container", "--set", "lifestyle=Kibble");
        await ok("move", "Ettore", "--to", "Locanda");
        await ok("config", "rigor", "smooth");
        // The first of February passes, in a settlement: neither the month nor the days are charged.
        expect(await ok("advance", "--by", "3d")).not.toContain("pays");
        await ok("config", "rigor", "rules");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore pays the day of lifestyle Kibble: money 250 ed → 247 ed.");
        expect(page("characters/Ettore.md")).toContain("money: 247 ed");

        await ok("config", "rigor", "custom");
        await ok("config", "custom-rigor", "food: smooth, load: rules");
        expect(await ok("advance", "--by", "1d")).not.toContain("pays");
        await ok("config", "custom-rigor", "food: simulation, load: smooth");
        expect(await ok("advance", "--by", "1d")).toContain("Ettore pays the day of lifestyle Kibble: money 247 ed → 244 ed.");
    });

    it("tells the master, in the rigor's meaning, that advance pays them, so that they are charged once", async () => {
        const paid = "advance pays the expenses the sheet names as each falls due, any other yours to charge";
        expect(await ok("config", "rigor")).toContain(`charge with change what is used up; ${paid}; encumbrance`);
        await ok("config", "rigor", "smooth");
        expect(await ok("config", "rigor")).not.toContain("advance pays");
        await ok("config", "rigor", "custom");
        expect(await ok("config", "rigor")).not.toContain("advance pays");
        await ok("config", "custom-rigor", "food: rules");
        expect(await ok("config", "rigor")).toContain(`food and water as written: charge with change what is used up, warn before something runs out, and once it has, the rule applies, and ${paid}`);
    });
});
