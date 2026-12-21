// What a character carries weighs (D-432; LOAD-1–LOAD-3), on the fake system: the sheet sums it against the limit, status says when it goes over it under the
// rigor «rules», and write asks a weight for an item that has none. The 5e's sizes and its pound are in the 5e's repository.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { campaignWorld } from "../src/commands/shared/campaign/world.ts";
import type { Context } from "../src/core/context.ts";
import { entriesWeight, poundsInKilograms } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Locanda", "--type", "place");
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "might=5", "--set", "money=50 shilling, 10 penny");
    await ok("write", "Locanda", "--add", "contains=[[Ettore]]");
    await ok("write", "Lanterna di Ettore", "--type", "item", "--set", "item=[[Lantern]]");
    await ok("write", "Sacca di Ettore", "--type", "item", "--set", "heft=0,5 kg", "--add", "contains=[[Rushlight]] 3", "--add", "contains=[[Hardtack]] 2");
    await ok("write", "Lettera", "--type", "item");

    // Only pages that exist: no text (CON-13).
    for (const entry of ["[[Lanterna di Ettore]]", "[[Sacca di Ettore]]", "[[Tallow]] 4", "[[Lettera]]"]) {
        await ok("write", "Ettore", "--add", `inventory=${entry}`);
    }
});

afterEach(() => removeFolder(folder));

describe("the load a character carries", () => {
    it("sums items with their bases, what they hold, stacks and coins, against the system's limit (LOAD-1, LOAD-2)", async () => {
        // The lantern 1, the bag 0,5 with the decimal comma of its language, three rushlights 0.3, two hardtack 1, four tallow 2, sixty coins 0.5; the letter weighs nothing. Might 5: 35.
        expect(await ok("show", "Ettore")).toContain("load 5.3 / 35 kg");
    });

    it("says under the rigor «rules» or «simulation» that a character carries more than the limit, and only then (LOAD-3)", async () => {
        await ok("write", "Ettore", "--set", "might=1");
        await ok("change", "Ettore", "Tallow", "--by", "20");
        expect(await ok("status")).not.toContain("over the limit");
        await ok("config", "rigor", "simulation");
        expect(await ok("status")).toContain("load 15.3 / 15 kg, over the limit");
        await ok("config", "rigor", "rules");
        expect(await ok("status")).toContain("load 15.3 / 15 kg, over the limit");
        await ok("write", "Ettore", "--set", "might=5");
        expect(await ok("status")).not.toContain("over the limit");
    });

    it("weighs the entries of a list as the load does, for what a container holds by weight (LIM-3)", async () => {
        const world = campaignWorld(folder, context);
        const rule = { field: "heft", coins: 120, weightless: "hollow", bundle: "sheaf" };
        // The lantern 1, the bag 0,5 with its three rushlights 0.3 and two hardtack 1, four tallow 2; the letter nothing.
        expect(entriesWeight(world, rule, ["[[Lanterna di Ettore]]", "[[Sacca di Ettore]]", "[[Tallow]] 4", "[[Lettera]]"])).toBeCloseTo(4.8);
        expect(entriesWeight(world, rule, ["[[Tallow]] 4", "plain words"])).toBeCloseTo(2);
    });

    it("weighs a container whose weightless field is true without what it holds (LOAD-1)", async () => {
        await ok("write", "Sacco di Ettore", "--type", "item", "--set", "item=[[Hollow Sack]]", "--add", "contains=[[Tallow]] 10");
        await ok("write", "Ettore", "--add", "inventory=[[Sacco di Ettore]]");
        await ok("move", "Lanterna di Ettore", "--to", "Sacco di Ettore");
        // The lantern moved into the sack: 5.3 - 1 for it, + 1 for the sack, and nothing for the ten tallow.
        expect(await ok("show", "Ettore")).toContain("load 5.3 / 35 kg");
    });

    it("weighs a kind sold by the bundle by the field the system declares for it, never by a field of that name the system does not (LOAD-1, D-514)", async () => {
        // Twenty reed darts, two sheaves of 1 kg: 5.3 + 2.
        await ok("write", "Ettore", "--add", "inventory=[[Reed Darts]] 20");
        expect(await ok("show", "Ettore")).toContain("load 7.3 / 35 kg");
        // A kind of the campaign with bundle written, which the fake system does not declare: five pegs of 1 kg weigh 5.
        await ok("write", "Pioli", "--type", "item", "--set", "heft=1 kg", "--set", "bundle=5");
        await ok("write", "Ettore", "--add", "inventory=[[Pioli]] 5");
        expect(await ok("show", "Ettore")).toContain("load 12.3 / 35 kg");
    });

    it("counts a name of a kind sold by the bundle in pieces, by the field the system declares (STK-10, D-514)", async () => {
        const refused = await runCommandLine(["write", "Ettore", "--add", "inventory=[[Reed Darts (10)]] 2"], context);
        expect(refused.output).toBe(
            'There is no page named Reed Darts (10), but it is a name of Reed Darts, counted in pieces, 10 for each bought: write Ettore, add inventory="[[Reed Darts]] 20". Nothing changed.',
        );
    });

    it("names every entry that counts nothing in one refusal, so that the master fixes them at once (STK-10)", async () => {
        const refused = await runCommandLine(["write", "Ettore", "--add", "inventory=[[Reed Darts (10)]] 2, [[Fen Lantern Oil]] 3"], context);
        expect(refused.output).toMatch(/^There is no page named Reed Darts \(10\), but it is a name of Reed Darts, .* No page for Fen Lantern Oil\. .* Nothing changed\.$/);
        expect(refused.output.match(/Nothing changed/g)).toHaveLength(1);
    });

    it("asks a weight for an item written without one, its own or its base's", async () => {
        expect(await ok("write", "Sacco di farina", "--type", "item")).toContain('Sacco di farina has no heft, so it adds nothing to a load: if it weighs, estimate it from things like it, such as set heft="2 kg".');
        expect(await ok("write", "Lanterna di Bruna", "--type", "item", "--set", "item=[[Lantern]]")).not.toContain("has no heft");
        expect(await ok("write", "Pietra", "--type", "item", "--set", "heft=3 kg")).not.toContain("has no heft");
    });

    it("tells a weight written in pounds in kilograms at the system's pound, its note kept; any other text as written (LOAD-2)", () => {
        const told = ["6 lb", "1/4 lb", "1½ lb", "5 lb (full)", "1,000 lb.", "2 pounds"].map((weight) => poundsInKilograms(weight, 0.5));
        expect(told).toEqual(["3 kg", "0.125 kg", "0.75 kg", "2.5 kg (full)", "500 kg", "1 kg"]);
        expect(["×2", "3 kg", "heavy", "lb", ""].map((weight) => poundsInKilograms(weight, 0.5))).toEqual(["×2", "3 kg", "heavy", "lb", ""]);
        expect(poundsInKilograms("1 lb", 0.4536)).toBe("0.454 kg");
    });
});

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}
