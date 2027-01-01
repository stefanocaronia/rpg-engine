// What a container holds (LIM-3, D-661): the fake system's contains holds option-slots, each thing taking its slots, a stack once for each piece; write and move
// refuse what would go past it, saying how much is free and how much the thing takes, and validate flags one written by hand past it.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Fenmarch", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--text", "A shepherd.");

    for (const name of ["Chip A", "Chip B", "Chip C", "Chip D"]) {
        item(name, "slots: 1");
    }

    item("Big Chip", "slots: 2");
    item("Micro Chip", "slots: 1");
    item("Optic Mount", "option-slots: 3");
    item("Cart", "heft: 100 kg");
});

describe("LIM-3: write refuses what would go past what a container holds", () => {
    it("refuses a fourth slot in a mount of three, saying how much is free and how much the thing takes", async () => {
        holds("Optic Mount", ["[[Chip A]]", "[[Chip B]]", "[[Chip C]]"]);
        expect(await refused("write", "Optic Mount", "--add", "contains=[[Chip D]]")).toBe(
            "Optic Mount holds 3 slots, 0 free, and Chip D takes 1: move something out of it first, or put Chip D elsewhere. Nothing changed.",
        );
        expect(page("Optic Mount")).not.toContain("Chip D");
    });

    it("counts a stack once for each piece", async () => {
        holds("Optic Mount", ["[[Chip A]]"]);
        expect(await refused("write", "Optic Mount", "--add", "contains=[[Micro Chip]] 3")).toContain("Optic Mount holds 3 slots, 2 free, and Micro Chip takes 3:");
        await ok("write", "Optic Mount", "--add", "contains=[[Micro Chip]] 2");
    });

    it("names a thing that comes again, beside its first piece or on its stack", async () => {
        holds("Optic Mount", ["[[Micro Chip]]", "[[Chip A]]", "[[Chip B]]"]);
        expect(await refused("write", "Optic Mount", "--add", "contains=[[Micro Chip]]")).toContain("Optic Mount holds 3 slots, 0 free, and Micro Chip takes 1:");
        item("Ear Mount", 'option-slots: 3\ncontains: ["[[Micro Chip]] 2", "[[Chip A]]"]');
        expect(await refused("write", "Ear Mount", "--add", "contains=[[Micro Chip]] 1")).toContain("Ear Mount holds 3 slots, 0 free, and Micro Chip takes 1:");
    });

    it("always lets in a thing that takes nothing, and never limits a container without a most", async () => {
        holds("Optic Mount", ["[[Chip A]]", "[[Chip B]]", "[[Chip C]]"]);
        await ok("write", "Optic Mount", "--add", "contains=[[Tallow]] 5");
        await ok("write", "Cart", "--add", "contains=[[Big Chip]]", "--add", "contains=[[Chip D]]");
    });

    it("reads the most through what the container derives from", async () => {
        item("Mount Model", "option-slots: 1");
        item("Left Mount", 'item: "[[Mount Model]]"\ncontains: ["[[Chip A]]"]');
        expect(await refused("write", "Left Mount", "--add", "contains=[[Chip B]]")).toContain("Left Mount holds 1 slots, 0 free, and Chip B takes 1:");
    });

    it("refuses a new thing written into a full container with in, and writes nothing", async () => {
        holds("Optic Mount", ["[[Chip A]]", "[[Chip B]]", "[[Chip C]]"]);
        expect(await refused("write", "Chip E", "--type", "item", "--set", "slots=1", "--in", "Optic Mount")).toBe(
            "Optic Mount holds 3 slots, 0 free, and Chip E takes 1: move something out of it first, or put Chip E elsewhere. Nothing changed.",
        );
        expect(existsSync(join(folder, "world", "items", "Chip E.md"))).toBe(false);
    });
});

describe("LIM-3: move refuses the same", () => {
    it("refuses a thing of two slots with one free, and lets it into the cart", async () => {
        holds("Optic Mount", ["[[Chip A]]", "[[Chip B]]"]);
        expect(await refused("move", "Big Chip", "--to", "Optic Mount")).toBe(
            "Optic Mount holds 3 slots, 1 free, and Big Chip takes 2: move something out of it first, or put Big Chip elsewhere. Nothing moved.",
        );
        await ok("move", "Big Chip", "--to", "Cart");
        await ok("move", "Chip C", "--to", "Optic Mount");
    });

    it("counts the pieces of a stack that move", async () => {
        holds("Optic Mount", ["[[Chip A]]"]);
        holds("Ettore", ["[[Micro Chip]] 3"]);
        expect(await refused("move", "Micro Chip", "--from", "Ettore", "--count", "3", "--to", "Optic Mount")).toContain("Optic Mount holds 3 slots, 2 free, and Micro Chip takes 3:");
        await ok("move", "Micro Chip", "--from", "Ettore", "--count", "2", "--to", "Optic Mount");
    });
});

describe("LIM-3: trade and change refuse the same (T-622)", () => {
    it("refuses a trade that would fill it past the most, and lets in as much as goes out", async () => {
        holds("Optic Mount", ["[[Chip A]]", "[[Chip B]]"]);
        holds("Ettore", ["[[Micro Chip]] 3", "[[Big Chip]]"]);
        const mount = page("Optic Mount");
        expect(await refused("trade", "Ettore", "--with", "Optic Mount", "--gives", "Micro Chip 2")).toBe(
            "Optic Mount holds 3 slots, 1 free, and Micro Chip takes 2: move something out of it first, or put Micro Chip elsewhere. Nothing changed.",
        );
        expect(await refused("trade", "Ettore", "--with", "Optic Mount", "--gives", "Big Chip")).toContain("Optic Mount holds 3 slots, 1 free, and Big Chip takes 2:");
        expect(page("Optic Mount")).toBe(mount);
        await ok("trade", "Ettore", "--with", "Optic Mount", "--gives", "Big Chip", "--gets", "Chip A");
        expect(page("Optic Mount")).not.toContain("Chip A");
    });

    it("refuses pieces added to a stack inside past the most, given by the container or by who carries it, and never a stack that goes down", async () => {
        holds("Optic Mount", ["[[Micro Chip]] 2"]);
        await ok("write", "Ettore", "--add", "inventory=[[Optic Mount]]");
        expect(await refused("change", "Optic Mount", "Micro Chip", "--by=2")).toContain("Optic Mount holds 3 slots, 1 free, and Micro Chip takes 2:");
        expect(await refused("change", "Ettore", "Micro Chip", "--to", "4")).toContain("Optic Mount holds 3 slots, 1 free, and Micro Chip takes 2:");
        await ok("change", "Ettore", "Micro Chip", "--by=1");
        // Past it by hand, it may still go down.
        writeFileSync(join(folder, "world", "items", "Optic Mount.md"), page("Optic Mount").replace("[[Micro Chip]] 3", "[[Micro Chip]] 6"));
        await ok("change", "Ettore", "Micro Chip", "--spend", "1");
        expect(page("Optic Mount")).toContain("[[Micro Chip]] 5");
    });
});

describe("LIM-3: validate", () => {
    it("flags a container written by hand past what it holds", async () => {
        holds("Optic Mount", ["[[Chip A]]", "[[Chip B]]", "[[Chip C]]", "[[Chip D]]"]);
        expect((await runCommandLine(["validate"], context)).output).toContain("Optic Mount holds 4 slots in contains, more than 3, the most.");
    });
});

describe("LIM-4: what a character has equipped holds its hands", () => {
    beforeEach(async () => {
        item("Big Sword", "grip: 2");
        item("Buckler", "grip: 1");
        item("Dagger", "grip: 1");
        item("Coat", "cover: 2");
        await ok("write", "Ettore", "--add", "inventory=[[Big Sword]], [[Buckler]], [[Dagger]], [[Coat]]");
    });

    it("refuses a thing past two hands, naming what holds them, and never counts what takes none", async () => {
        await ok("write", "Ettore", "--add", "equipped=[[Big Sword]], [[Coat]]");
        expect(await refused("write", "Ettore", "--add", "equipped=[[Buckler]]")).toBe(
            "Ettore has 2 grip for equipped, 0 free (Big Sword 2), and Buckler takes 1: take something out of equipped first. Nothing changed.",
        );
        await ok("write", "Ettore", "--set", "equipped=[[Buckler]], [[Dagger]], [[Coat]]");
    });

    it("lets one written by hand past two hands write anything else, and validate flags it", async () => {
        const path = join(folder, "world", "characters", "Ettore.md");
        writeFileSync(path, readFileSync(path, "utf8").replace(/^---\n/, `---\nequipped: ["[[Big Sword]]", "[[Buckler]]"]\n`));
        await ok("write", "Ettore", "--set", "might=5");
        expect((await runCommandLine(["validate"], context)).output).toContain("Ettore holds 3 grip in equipped, more than 2, the most.");
        expect(await refused("write", "Ettore", "--add", "equipped=[[Dagger]]")).toContain("0 free (Big Sword 2, Buckler 1)");
        await ok("write", "Ettore", "--remove", "equipped=[[Buckler]]");
    });
});

function item(name: string, frontmatter: string): void
{
    const items = join(folder, "world", "items");
    mkdirSync(items, { recursive: true });
    writeFileSync(join(items, `${name}.md`), `---\n${frontmatter}\n---\n\n${name}.\n`);
}

/** Writes by hand what a page holds, in the field its type holds in. */
function holds(name: string, entries: string[]): void
{
    const path = join(folder, "world", name === "Ettore" ? "characters" : "items", `${name}.md`);
    const field = name === "Ettore" ? "inventory" : "contains";
    writeFileSync(path, readFileSync(path, "utf8").replace(/^---\n/, `---\n${field}: ${JSON.stringify(entries)}\n`));
}

function page(name: string): string
{
    return readFileSync(join(folder, "world", "items", `${name}.md`), "utf8");
}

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
    return result.output.trim();
}
