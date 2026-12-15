// Every roll of the master's the player sees is named for their page by check, as the page never shows why and who alone leaves a bare number: given, or
// worked out by the engine where it can, as a field of the sheet, a system's card or a table's heading; the oracle and coins name themselves; a hidden roll, or
// the player's own physical dice, need none.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, readLogFile, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "grit=20/20");
});

afterEach(() => removeFolder(folder));

const rolls = () => readLogFile(folder).filter((entry) => entry.type === "roll");
const shownRolls = async () => (JSON.parse(await ok("view", "--json")) as { rolls: { check?: string; who?: string; }[]; }).rolls;
const rollRefused = "A roll the player sees needs check, what it is in the player's words beside the result: their page never shows why, and who alone leaves them a bare number. Nothing rolled.";

describe("a shown roll of the master's", () => {
    it("is refused without check, who or not, and rolls with it", async () => {
        expect(await refused("roll", "1d12+3", "--why", "ascia dell'orco")).toBe(rollRefused);
        expect(await refused("roll", "1d20", "--why", "death save", "--who", "Ettore")).toBe(rollRefused);
        expect(await refused("roll", "1d20", "--why", "death save", "--who", "Ettore", "--check", " ")).toBe(rollRefused);
        expect(rolls()).toEqual([]);
        await ok("roll", "1d12+3", "--why", "ascia dell'orco", "--check", "Ascia dell'orco");
        await ok("roll", "1d20", "--why", "death save", "--who", "Ettore", "--check", "Tiro contro la morte");
        expect((await shownRolls()).map((roll) => [roll.who, roll.check])).toEqual([[undefined, "Ascia dell'orco"], ["Ettore", "Tiro contro la morte"]]);
    });

    it("is named by the engine where it can, never refused: by the first field of the sheet it reads, in the player's words; by the title of the card a system's code asks it in; a table by its heading", async () => {
        await ok("config", "master-rolls", "in view");
        await ok("write", "Ettore", "--set", "wit=4");
        tableOfColli();
        expect(await refused("roll", "1d20+3", "--who", "Ettore", "--why", "spingere il carro")).toBe(rollRefused);
        expect(await refused("roll", "2d6", "--who", "Ettore", "--why", "si rialza")).toBe(rollRefused);
        await ok("roll", "2d6+grit", "--who", "Ettore", "--why", "il salto");
        await ok("roll", "2d6+grit+wit-bonus", "--who", "Ettore", "--why", "il ponte che regge");
        await ok("roll", "2d6+wit-bonus", "--who", "Ettore", "--why", "un rumore");
        await ok("change", "Ettore", "grit", "--to=0");
        await ok("roll", "2d6", "--who", "Ettore", "--why", "si rialza");
        await ok("roll", "--table", "Colli#Incontri", "--why", "a night on the hills", "--who", "Ettore");
        expect(rolls().map((entry) => entry.data.check)).toEqual(["Tempra", "Tempra", "wit-bonus", "Riscossa", "Incontri"]);
        // The master's own line stays as they gave it.
        expect(await ok("roll", "2d6+wit-bonus", "--who", "Ettore", "--why", "la porta")).toMatch(/^\S+ Ettore, la porta: 2d6\+wit-bonus = /);
    });

    it("needs none for the oracle or coins, nor when hidden or for the player's physical dice", async () => {
        await ok("config", "master-rolls", "in view");
        tableOfColli();
        await ok("roll", "--table", "Colli#Incontri", "--why", "a night on the hills", "--check", "Incontri");
        await ok("roll", "--oracle", "likely", "--why", "is the ferryman awake?");
        await ok("roll", "--toss", "1", "--why", "heads or tails?");
        await ok("roll", "--oracle", "likely", "--why", "is the ferryman a spy?", "--hidden");
        await ok("roll", "1d20+5", "--values", "14");
        await ok("roll", "1d20", "--why", "the ferryman lies", "--hidden");
        expect(rolls().map((entry) => entry.visibility)).toEqual(["public", "public", "public", "hidden", "public", "hidden"]);
    });
});

describe("the dice of change the player sees", () => {
    it("are refused without check, nothing changed, and carry it to the page with it", async () => {
        await ok("config", "master-rolls", "in view");
        expect(await refused("change", "Ettore", "grit", "--by=-(1d12+3)", "--why", "ascia dell'orco")).toBe(
            "Dice the player sees in by need check: who deals them and with what, in the player's words beside the result, as their page never shows why. Nothing changed.",
        );
        expect(rolls()).toEqual([]);
        expect(readLogFile(folder).some((entry) => entry.type === "counter-changed")).toBe(false);
        await ok("change", "Ettore", "grit", "--by=-(1d12+3)", "--why", "ascia dell'orco", "--check", "Ascia dell'orco");
        expect(await shownRolls()).toEqual([expect.objectContaining({ check: "Ascia dell'orco" })]);
    });

    it("need nothing behind the screen", async () => {
        expect(await ok("change", "Ettore", "grit", "--by=-(1d12+3)")).toMatch(/^Hidden roll /);
    });
});

function tableOfColli(): void
{
    mkdirSync(join(folder, "world", "places"), { recursive: true });
    writeFileSync(join(folder, "world", "places", "Colli.md"), "## Incontri\n\n| d4 | Incontro |\n|---|---|\n| 1–2 | Lupi |\n| 3–4 | Pastori |\n");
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
    expect(result.exitCode).not.toBe(0);
    return result.output;
}
