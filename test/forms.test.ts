// A form (DIE-8): where the system declares forms, an effect that gives its down counter with a maximum holds its own maximum and the values the system works
// out while it lasts (FOR-6, FOR-7); at 0 change ends it and takes what went past from the page's own counter, whose down point follows (DIE-1).
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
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

    it("validate agrees that what a form gives counts, and still names such a value in an effect that is none (T-676)", async () => {
        await fake();
        await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "grit=34/34", "--set", "notice=1");
        const validate = async (): Promise<string> => (await runCommandLine(["validate"], context)).output;
        expect(await validate()).not.toContain("does not count");
        const file = join(folder, "world", "characters", "Ettore.md");
        writeFileSync(file, readFileSync(file, "utf8").replace("grit: 34/34, notice: 1", "notice: 1"));
        expect(await validate()).toContain("Forma d'orso on Ettore gives notice, which the system fake works out, so it does not count.");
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

describe("a form by its creature, where the system says what it takes (DIE-9, T-688)", () => {
    /** A campaign on the fake system whose forms take the counter, the guard, the scores and the heft of a creature, and its best tricks. */
    async function taking(): Promise<void>
    {
        const systems = makeTempFolder();
        cpSync(join(import.meta.dirname, "systems", "fake"), join(systems, "fake"), { recursive: true });
        const file = join(systems, "fake", "system.yaml");
        const text = readFileSync(file, "utf8")
            .replace("down: {at: grit 0, forms: carry}", "down: {at: grit 0, forms: {takes: [grit, guard, might, grace, calling], best: [tricks]}}")
            .replace("\ncomputed:\n", '\ncomputed:\n  climbing: ["item(tricks, Climbing) / has(tricks, Climbing)", "2 + grace"]\n  hiding: ["item(tricks, Hiding) / has(tricks, Hiding)", "2 + grace"]\n')
            .replace("\nfields:\n", "\nfields:\n  tricks: list\n");
        writeFileSync(file, text);
        context = { ...testContext(folder), systemFolders: [systems] };
        await fake();
        await ok("write", "Ettore", "--set", "might=5", "--set", "grace=4");
        await ok(
            "write",
            "Bear",
            "--type",
            "creature",
            "--set",
            "grit=14/20",
            "--set",
            "might=8",
            "--set",
            "grace=4",
            "--set",
            "wit=1",
            "--set",
            "calling=beast (of the fens)",
            "--set",
            "tricks=[Climbing 9, Hiding 3]",
            "--text",
            "It claws.",
        );
    }

    it("takes from its page what the system says, whole, keeps the rest, and of a list only what is better", async () => {
        await taking();
        const said = await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "creature=[[Bear]]");
        expect(said).toContain("grit 10/10 → 20/20");
        // Worked out on the bear, not written: 6, without the two of a vocation.
        expect(said).toContain("guard 8 → 6");
        expect(said).toContain("climbing 6 → 9");
        expect(said).not.toContain("hiding");
        expect(said).toContain("Its attacks and traits are on its page: show Bear.");
        expect(said).not.toContain("has no");
        // The same grace needs no value, its wit stays its own, and brackets the line cannot hold go.
        expect(readFileSync(join(folder, "world", "characters", "Ettore.md"), "utf8")).toContain("Forma d'orso (grit: 20/20, guard: 6, might: 8, calling: beast, tricks: [Climbing 9])");
        expect((await runCommandLine(["validate"], context)).output).not.toContain("does not count");
        expect(await ok("change", "Ettore", "grit", "--by=-22")).toContain("Forma d'orso");
        expect(await ok("show", "Ettore")).toContain("grit 8/10");
    });

    it("takes what is given beside it over the creature's, and says when a form before is still on", async () => {
        await taking();
        await ok("effect", "add", "Ettore", "Forma d'orso", "--set", "creature=[[Bear]]");
        const said = await ok("effect", "add", "Ettore", "Ombra", "--set", "creature=Bear", "--set", "grit=6/6", "--set", "wit=2");
        expect(said).toContain("grit 20/20 → 6/6");
        expect(said).toContain("wit 4 → 2");
        expect(said).toContain("Forma d'orso, the form before, is still on Ettore: end it if this one takes its place.");
        expect(said).not.toContain("goes over");
    });

    it("refuses what is no creature, or one with no counter to hold, and says of an effect called as a creature how to take its form", async () => {
        await taking();
        expect(await refused("effect", "add", "Ettore", "Forma", "--set", "creature=[[Ettore]]")).toContain("Ettore is no creature: give the one whose form it is");
        await ok("write", "Ghost", "--type", "creature", "--text", "Mist.");
        expect(await refused("effect", "add", "Ettore", "Forma", "--set", "creature=[[Ghost]]")).toContain("Ghost has no grit with its maximum to take");
        expect(await ok("effect", "add", "Ettore", "Bear")).toContain("Bear is a creature: if Ettore takes its form, add it again with set creature=[[Bear]], which gives its grit, guard and the rest; now Ettore keeps its own.");
        expect(await ok("effect", "add", "Ettore", "Nascosto")).not.toContain("creature");
    });

    it("says what the creature has not and the page has, which no effect takes away", async () => {
        await taking();
        await ok("write", "Ettore", "--set", "calling=ranger");
        await ok("write", "Toad", "--type", "creature", "--set", "grit=2/2", "--text", "It hops.");
        expect(await ok("effect", "add", "Ettore", "Rospo", "--set", "creature=[[Toad]]")).toContain("Toad has no might, grace, calling: Ettore's own still reads on the sheet, and holds in this form only if the rule says so.");
    });

    it("needs its counter among what it takes, and only fields the system declares", async () => {
        for (const [forms, problem] of [["{takes: [guard]}", "down.forms.takes: add grit, the counter a form holds"], ["{takes: [grit, claws]}", "down.forms: claws is not declared in fields"]]) {
            const systems = makeTempFolder();
            cpSync(join(import.meta.dirname, "systems", "fake"), join(systems, "fake"), { recursive: true });
            const file = join(systems, "fake", "system.yaml");
            writeFileSync(file, readFileSync(file, "utf8").replace("forms: carry}", `forms: ${forms}}`));
            const made = await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], { ...testContext(makeTempFolder()), systemFolders: [systems] });
            expect(made.output).toContain(problem);
        }
    });

    it("has no such form where the system does not say what it takes", async () => {
        await fake();
        await ok("write", "Bear", "--type", "creature", "--set", "grit=20/20");
        expect(await refused("effect", "add", "Ettore", "Forma", "--set", "creature=[[Bear]]")).toContain("not to creature");
        expect(await ok("effect", "add", "Ettore", "Bear")).not.toContain("is a creature");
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
