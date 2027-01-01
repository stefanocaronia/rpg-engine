// The maxima the system works out from what a character wears, at any depth (FOR-6, T-669), on the fake system with a nerve that each graft lowers by one: every
// way that changes what is inside a graft writes the character's page again, and says so.
import { cpSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, readLogFile, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    const systems = makeTempFolder();
    cpSync(join(import.meta.dirname, "systems", "fake"), join(systems, "fake"), { recursive: true });
    const file = join(systems, "fake", "system.yaml");
    const text = readFileSync(file, "utf8");
    expect(text).toContain("10 - count(scars)");
    writeFileSync(file, text.replace("10 - count(scars)", '"10 - count(grafts, toll = 1)"'));
    folder = makeTempFolder();
    context = { ...testContext(folder), systemFolders: [systems] };
    await ok("init", "--name", "Fenmarch", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Shed", "--type", "place");
    await ok("write", "Kira", "--type", "character", "--set", "role=pc", "--set", "might=5", "--set", "nerve=7/10");
    await ok("write", "Shed", "--add", "contains=[[Kira]]");
    await ok("write", "Mount", "--type", "item", "--set", "toll=1", "--set", "option-slots=9");
    await ok("write", "Kira", "--add", "grafts=[[Mount]]");
    await ok("write", "Chip", "--type", "item", "--set", "toll=1", "--in", "Shed");
    await ok("write", "Spare", "--type", "item", "--set", "toll=0", "--in", "Mount");
    await ok("write", "Bead", "--type", "item", "--set", "toll=1");
    await ok("write", "Shed", "--add", "contains=[[Bead]] 2");
    expect(nerve()).toBe("7/9");
});

const nerve = (name = "Kira"): string | undefined => /^nerve: (.*)$/m.exec(readFileSync(join(folder, "world", "characters", `${name}.md`), "utf8"))?.[1];

async function ok(...args: string[]): Promise<string>
{
    const { exitCode, output } = await runCommandLine(args, context);
    expect(exitCode, output).toBe(0);
    return output;
}

describe("FOR-6: a maximum follows what a character wears, however deep and by whatever way it changes (T-669)", () => {
    it.each<[string, string[][], string]>([
        ["move, a piece into one worn", [["move", "Chip", "--to", "Mount"]], "7/8"],
        ["move, a piece out of it again", [["move", "Chip", "--to", "Mount"], ["move", "Chip", "--to", "Shed"]], "7/9"],
        ["move, the one worn taken off with what it holds", [["move", "Chip", "--to", "Mount"], ["move", "Mount", "--to", "Shed"]], "7/10"],
        ["move, pieces of a stack", [["move", "Bead", "--from", "Shed", "--to", "Mount", "--count", "1"]], "7/8"],
        ["change, a stack inside it all spent", [["move", "Bead", "--from", "Shed", "--to", "Mount", "--count", "1"], ["change", "Mount", "Bead", "--spend", "1"]], "7/9"],
        ["trade, a piece that comes in", [["trade", "Mount", "--with", "Shed", "--gets", "Chip"]], "7/8"],
        ["write, a new piece with in", [["write", "Lens", "--type", "item", "--set", "toll=1", "--in", "Mount"]], "7/8"],
        ["write, what the piece inside gives", [["write", "Spare", "--set", "toll=1"]], "7/8"],
        ["write, what it holds taken out of its page", [["write", "Spare", "--set", "toll=1"], ["write", "Mount", "--remove", "contains=[[Spare]]"]], "7/9"],
        [
            "write, the base the piece inside derives from",
            [["write", "Model", "--type", "item", "--set", "toll=0"], ["write", "Copy", "--type", "item", "--set", "item=[[Model]]", "--in", "Mount"], ["write", "Model", "--set", "toll=1"]],
            "7/8",
        ],
    ])("%s", async (_what, steps, expected) => {
        let said = "";

        for (const step of steps) {
            said = await ok(...step);
        }

        expect(nerve()).toBe(expected);
        expect(said.match(/Kira: nerve .+ worked out by the system fake\./g)).toHaveLength(1);
        expect((await runCommandLine(["validate"], context)).output).not.toContain("nerve");
        const line = readLogFile(folder).filter((entry) => entry.data.why === "worked out by the game system").at(-1);
        expect(line).toMatchObject({ type: "page-updated", visibility: "hidden", data: { page: "Kira", set: { nerve: expected } } });
    });

    it("leaves a maximum wrong before, written by hand, for validate, and says nothing where none moves", async () => {
        await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "might=5", "--set", "nerve=5/10");
        const file = join(folder, "world", "characters", "Lena.md");
        writeFileSync(file, readFileSync(file, "utf8").replace("nerve: 5/10", "nerve: 5/6"));
        expect(await ok("move", "Chip", "--to", "Mount")).not.toContain("Lena");
        expect(nerve("Lena")).toBe("5/6");
        expect(await ok("write", "Chip", "--text", "A chip.")).not.toContain("nerve");
        expect(await ok("move", "Spare", "--to", "Shed")).not.toContain("nerve");
    });
});
