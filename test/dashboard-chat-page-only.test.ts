// At the dashboard's chat nothing sends the player out of the page (D-658): a package's code to load again and an engine to update are fixed by the page's
// own controls; a chat opened by hand keeps the words for a terminal and a new chat.
import { appendFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { type PackageStop, stopsText } from "../src/commands/shared/packages/stops.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, removeFolder, testContext, testExtensionFolders, testSystemFolders } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    const made = await runCommandLine(["init", "--name", "Prova", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
    expect(made.exitCode, made.output).toBe(0);
    inPlay(folder);
    await runCommandLine(["write", "Tamsin", "--type", "character", "--set", "role=pc", "--set", "grit=10/20"], context);
});

afterEach(() => removeFolder(folder));

/** The same context as the chat at the table opens it, or as a chat opened by hand that sits there. */
function seated(atTable: boolean, more: Partial<Context> = {}): Context
{
    return { ...context, chat: { calls: 0, atTable }, ...more };
}

describe("what the master tells the player at the dashboard's chat (D-658)", () => {
    it("says the page opens the campaign again for a package's code changed on disk, where a chat opened by hand is told the terminal's way", async () => {
        let ended = 0;
        const stale = { systemCode: { fake: { ...context.systemCode?.fake, version: "0.9.0" } } as Context["systemCode"], codeOutdated: () => ended++ };
        const atTable = (await runCommandLine(["change", "Tamsin", "grit", "--by=-1"], seated(true, stale))).output;
        expect(atTable).toContain("its page then offers the player to open the campaign again, which loads it: tell them so in one line out of the game, naming no command");
        expect(atTable).not.toMatch(/rpg table|new chat|\/mcp/);
        expect(ended).toBeGreaterThan(0);

        expect((await runCommandLine(["change", "Tamsin", "grit", "--by=-1"], seated(false, stale))).output).toContain(
            "start it again (rpg table in the campaign's folder), then open a new chat",
        );
    });

    it("sends the player to the Packages page alone to update the engine, in status and in the refusal of every other command", async () => {
        const newer: PackageStop = { package: "@rpgengine/newer", kind: "extension", problem: "It is made for a newer RPG Engine.", remedy: "update-engine" };
        expect(stopsText([newer], true)).toContain("To fix: RPG Engine must be updated first: the player updates it on the Packages page, which then says how to play on with it.");
        expect(stopsText([newer], false)).toContain("on the Packages page, or as they installed it, then opens a new chat.");

        const packages = join(folder, "packages", "newer");
        mkdirSync(packages, { recursive: true });
        writeFileSync(join(packages, "package.json"), JSON.stringify({ name: "@rpgengine/newer", version: "1.0.0", "rpg-engine": { kind: "extension", api: 99 } }));
        writeFileSync(join(packages, "extension.yaml"), "title: newer\nabout: newer for the tests\nlanguage: en\n");
        appendFileSync(join(folder, "campaign.yaml"), 'extensions:\n  "@rpgengine/newer": 1.0.0\n');
        const folders = { extensionFolders: [join(folder, "packages"), ...testExtensionFolders] };
        const pageOnly = "the player updates it on the Packages page, which then says how to play on with it";

        for (const command of [["status"], ["roll", "1d6"]]) {
            const output = (await runCommandLine(command, seated(true, folders))).output;
            expect(output, command[0]).toContain(pageOnly);
            expect(output, command[0]).not.toMatch(/opens? a new chat/);
            expect((await runCommandLine(command, seated(false, folders))).output, command[0]).toContain("or as they installed it, then opens a new chat");
        }
    });

    it("says the same in status where the game system itself waits for a newer engine, naming no new chat even in what is wrong", async () => {
        const systems = join(folder, "systems");
        cpSync(join(testSystemFolders[1], "fake"), join(systems, "fake"), { recursive: true });
        const manifest = join(systems, "fake", "package.json");
        writeFileSync(manifest, readFileSync(manifest, "utf8").replace(/"api": \d+/, '"api": 99'));
        const output = (await runCommandLine(["status"], seated(true, { systemFolders: [systems], systemCode: {} }))).output;
        expect(output).toContain("the player updates it on the Packages page, which then says how to play on with it");
        expect(output).not.toMatch(/opens? a new chat/);
    });
});
