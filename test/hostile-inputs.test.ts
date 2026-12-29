// Inputs an AI may give that the commands' own tests do not (D-537): a field named as an object's own property, dice out of their bounds in brackets, two
// names where one goes. Each is a field like any other, or a refusal that says what to give.
import { chmodSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { move } from "../src/commands/move/move.ts";
import { write } from "../src/commands/write/write.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, readLogFile, testContext } from "./support.ts";

let context: Context;

const rpg = async (...args: string[]): Promise<{ output: string; exitCode: number; }> => await runCommandLine(args, context);

beforeEach(async () => {
    const folder = makeTempFolder();
    context = testContext(folder);
    await rpg("init", "--name", "Guadoscuro", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await rpg("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "grit=10/10", "--set", "vocations=[[Scout]] 2");
});

describe("inputs the commands must not trip on", () => {
    it("writes a list field named constructor as any other", async () => {
        const result = await write.run(write.input.parse({ page: "Ettore", add: { constructor: "x" } }), context);
        expect(write.format(result)).toContain("Updated Ettore");
    });

    it("reads field=value lines in one text as one field each, and keeps a value of several lines whole (T-565)", async () => {
        const result = await write.run(write.input.parse({ page: "Gaspare", type: "character", set: "role=npc\nstatus=alive", text: "A fisherman." }), context);
        expect(write.format(result)).toContain("Created Gaspare");
        expect(readFileSync(join(context.folder, "world", "characters", "Gaspare.md"), "utf8")).toContain("role: npc\nstatus: alive\n");
        expect(write.input.parse({ page: "Gaspare", set: "role=npc\r\n\r\nstatus=alive" }).set).toEqual(["role=npc", "status=alive"]);
        expect(write.input.parse({ page: "Gaspare", set: "motto=Row hard\nand pray" }).set).toEqual(["motto=Row hard\nand pray"]);
    });

    it("reads a whole list sent as one text, as its own refusals write it", async () => {
        const pages = (page: unknown): unknown => move.input.parse({ page, to: "Molo" }).page;
        expect(pages("[Ettore, Lena]")).toEqual(["Ettore", "Lena"]);
        expect(pages('["Ettore", "Rossi, the elder"]')).toEqual(["Ettore", "Rossi, the elder"]);
        expect(pages("[[[Ettore]], [[Lena|the smith]]]")).toEqual(["[[Ettore]]", "[[Lena|the smith]]"]);
        expect(pages("[[Ettore]], [[Lena]]")).toEqual(["[[Ettore]]", "[[Lena]]"]);
        // JSON with its own quotes and letters by number, and an empty list.
        expect(pages(JSON.stringify(['Lena "la Rossa, detta"', "Ettore"]))).toEqual(['Lena "la Rossa, detta"', "Ettore"]);
        expect(pages('["Nicol\\u00f2"]')).toEqual(["Nicolò"]);
        expect(pages("[]")).toEqual([]);
        // Words in brackets are no list.
        expect(pages("[Attacca] oppure [Fuggi, se serve]")).toBe("[Attacca] oppure [Fuggi, se serve]");
        // One name stays one, a link too.
        expect(pages("[[Ettore]]")).toBe("[[Ettore]]");
        expect(pages("Ettore, Lena")).toBe("Ettore, Lena");
        await rpg("write", "Lena", "--type", "character");
        await rpg("write", "Molo", "--type", "place");
        const moved = await move.run(move.input.parse({ page: "[Ettore, Lena]", to: "Molo" }), context);
        expect(move.format(moved)).toContain("Ettore, Lena");
    });

    it("says what is wrong with dice out of their bounds in brackets, not to put the brackets there", async () => {
        const changed = await rpg("change", "Ettore", "grit", "--by=-(1d1-5)");
        expect(changed.exitCode).toBe(1);
        expect(changed.output).toContain("does not read as a roll: ");
        expect(changed.output).not.toContain("put the whole roll in brackets");
    });

    it("marks a turn's use for one at a time", async () => {
        await rpg("write", "Vespa", "--type", "character", "--set", "role=companion");
        await rpg("scene", "open", "--title", "Cripta", "--type", "combat", "--with", "Ettore", "--with", "Vespa");
        await rpg("scene", "order", "--order", "Ettore", "--order", "Vespa");
        const used = await rpg("scene", "use", "--who", "Ettore", "--who", "Vespa", "--uses", "attack");
        expect(used.exitCode).toBe(1);
        expect(used.output).toContain("One at a time: give who as one name, then use again for Vespa.");
    });
});

describe("a reveal that stops half way", () => {
    it("logs what those before learned, and says what to fix, so that the diary knows who learned it", async () => {
        const folder = context.folder;
        await rpg("write", "Bruna", "--type", "character", "--set", "role=companion");
        await rpg("write", "Coppa", "--type", "item");
        await rpg("write", "Coppa#Veleno", "--secret", "--text", "The wine is poisoned.");
        const bruna = join(folder, "world", "characters", "Bruna.md");
        chmodSync(bruna, 0o444);

        try {
            const revealed = await rpg("reveal", "Coppa#Veleno", "--to", "Ettore", "--to", "Bruna");
            expect(revealed.exitCode).toBe(1);
            expect(revealed.output).toContain("Bruna's page could not be written");
            expect(revealed.output).toContain("Ettore learned it, and the log says so. Fix the file, then reveal it again for Bruna.");
            expect(readLogFile(folder).filter((entry) => entry.type === "learned").map((entry) => entry.data.page)).toEqual(["Ettore"]);
        } finally {
            chmodSync(bruna, 0o666);
        }
    });
});
