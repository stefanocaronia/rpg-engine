// A form (DIE-8): where the system declares forms, an effect that gives its down counter with a maximum holds its own maximum and the values the system works
// out while it lasts (FOR-6, FOR-7); at 0 change ends it and takes what went past from the page's own counter, whose down point follows (DIE-1).
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
});

afterEach(() => removeFolder(folder));

async function fake(): Promise<void>
{
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    // A Warden 1: grit 6 + 3 + might-bonus 1; notice (wit 4 + level 1) / 2, rounded down, worked out.
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "vocations=[[Warden]] 1", "--set", "wit=4", "--set", "grit=10/10");
}

describe("a form (DIE-8)", () => {
    it("gives its own maximum and a value the system works out, which hold while it lasts (DIE-8, FOR-6, FOR-7)", async () => {
        await fake();
        const before = await ok("show", "Ettore");
        expect(before).toContain("grit 10/10");
        expect(await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "grit=34/34", "--set", "notice=1")).toContain("grit 10/10 → 34/34");
        expect(await ok("show", "Ettore")).toContain("While they last: grit 34/34 (10/10 without), notice 1");
        expect(await ok("change", "Ettore", "grit", "--by=-10")).toBe("Ettore: grit 34/34 → 24/34: in Forma d'orso.");
        // Healing stops at the form's maximum, not the page's.
        expect(await ok("change", "Ettore", "grit", "--by=20")).toBe("Ettore: grit 24/34 → 34/34: in Forma d'orso; at max, 10 beyond.");
    });

    it("refuses a value the system works out to an effect that gives no form (FOR-7)", async () => {
        await fake();
        expect(await refused("effect", "add", "Ettore", "Benedizione", "--set", "notice=1")).toContain("notice on Ettore is worked out by the system fake");
    });

    it("ends at 0 and takes what went past from the page's own counter, as damage is (DIE-8)", async () => {
        await fake();
        await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "grit=34/34", "--set", "notice=1");
        const hit = await ok("change", "Ettore", "grit", "--by=-38", "--damage", "slashing");
        expect(hit).toContain("Ettore: grit 34/34 → 0/34: in Forma d'orso; at 0, 4 beyond.");
        expect(hit).toContain("Ettore: Forma d'orso ended at 0 grit; grit 0/34 → 10/10, notice 1 → 2.");
        expect(hit).toContain("Ettore: grit 10/10 → 6/10: 4 went past 0 in Forma d'orso.");
        expect(hit).not.toContain("may carry over");
        expect(hit).not.toContain("read rules");
        expect(await ok("show", "Ettore")).not.toContain("Forma d'orso");
    });

    it("ends at 0 with nothing past it, and brings the page down when what went past takes all it has (DIE-8, DIE-1)", async () => {
        await fake();
        await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "grit=5/5");
        expect(await ok("change", "Ettore", "grit", "--by=-5")).toContain("Ettore: Forma d'orso ended at 0 grit; grit 0/5 → 10/10.");
        await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "grit=5/5");
        const fell = await ok("change", "Ettore", "grit", "--by=-20");
        expect(fell).toContain("Ettore: grit 10/10 → 0/10: 15 went past 0 in Forma d'orso.");
        // The system's code reads the page's own counter at 0: the fake's down point.
        expect(fell).toContain("Ettore falls: one fading at the start of each of their turns");
    });

    it("leaves the line for the master where the system declares no forms (D-454)", async () => {
        await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "free", "--difficulty", "normal", "--lethality", "dice");
        inPlay(folder);
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "health=10/10");
        await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "health=5/5");
        const hit = await ok("change", "Ettore", "health", "--by=-8");
        expect(hit).toContain("3 went past 0 in Forma d'orso: when it ends so, what goes past may carry over to Ettore's own health, as its text says.");
        expect(await ok("show", "Ettore")).toContain("Forma d'orso");
    });
});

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
