// The commands that write all or nothing (T-619): with any one of the files they write that cannot be written, every file stays as it was, and the refusal
// says what stopped it, what to do about it and that nothing changed; put right, the same command goes. On the fake system, by a call's store and a session's.
import { chmodSync, cpSync, readFileSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { filesIn } from "../src/core/files.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { inPlay, makeTempFolder, testContext } from "./support.ts";

let folder: string;

beforeEach(async () => {
    folder = makeTempFolder();
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("config", "rigor", "rules");
    await ok("config", "fields", "presages: rolls");
    await ok("advance", "--to", "day 1, 18:00");
    await ok("write", "Bosco", "--type", "place");
    await ok("write", "Fonte", "--type", "place");
    await ok("write", "Via", "--type", "place", "--set", "kind=lane", "--set", "stops=[[Bosco]], 9 km, [[Fonte]]");
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--set", "might=5", "--set", "vocations=[[Warden]] 1", "--set", "grit=3/10", "--add", "inventory=[[Hardtack]] 5");
    await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "grit=2/7", "--add", "inventory=[[Hardtack]] 5");
    await ok("write", "Bosco", "--add", "contains=[[Ettore]]", "--add", "contains=[[Lena]]");
    await ok("effect", "add", "Ettore", "Torpore", "--for", "1h");
});

async function ok(...args: string[]): Promise<string>
{
    const { exitCode, output } = await runCommandLine(args, testContext(folder));
    expect(exitCode, output).toBe(0);
    return output;
}

const everyFile = (root: string): Record<string, string> => Object.fromEntries(filesIn(root, () => true).map((path) => [relative(root, path), readFileSync(path, "utf8")]));

describe("a command that a file stops changes nothing", () => {
    // Each with the least of files it must write, so that a case that writes less is seen.
    it.each<[string, number, string[]]>([
        ["a counter", 2, ["change", "Ettore", "grit", "--by=-1"]],
        ["a counter by dice", 2, ["change", "Ettore", "grit", "--by=-1d2", "--check", "il lupo"]],
        ["a stack spent", 2, ["change", "Ettore", "Hardtack", "--spend", "1"]],
        ["a rest", 3, ["change", "--recipe", "night's sleep"]],
        ["the dice of a rest", 2, ["change", "Ettore", "stamina-d6", "--spend", "1", "--recipe", "breather"]],
        ["a day passed, with its food and an effect that ends", 4, ["advance", "--by", "1d"]],
        ["a journey", 4, ["travel", "Fonte"]],
        ["an effect added", 2, ["effect", "add", "Lena", "Aiuto", "--set", "might=7"]],
        ["an effect ended", 2, ["effect", "end", "Ettore", "Torpore"]],
        ["a mood", 2, ["mood", "Lena", "worried"]],
        ["a roll kept", 2, ["roll", "2d6", "--who", "Ettore", "--check", "presagio", "--keep", "presages"]],
    ])("%s", async (_what, least, args) => {
        // The dice of a breather are the Warden's: written as the system works them out.
        await ok("write", "Ettore", "--set", "stamina-d6=1/1");
        const before = everyFile(folder);
        const done = makeTempFolder();
        cpSync(folder, done, { recursive: true });
        expect((await runCommandLine(args, testContext(done))).exitCode).toBe(0);
        const after = everyFile(done);
        const written = Object.keys(after).filter((path) => after[path] !== before[path]);
        expect(written.length).toBeGreaterThanOrEqual(least);

        for (const session of [false, true]) {
            const context = testContext(folder);
            context.files = session ? new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) }) : undefined;

            // The session's store takes back what it wrote by the same code: one file is enough for it.
            for (const path of session ? ["log.jsonl"] : written) {
                chmodSync(join(folder, path), 0o444);
                const { exitCode, output } = await runCommandLine(args, context).finally(() => chmodSync(join(folder, path), 0o644));
                expect(exitCode, `${path}: ${output}`).toBe(1);
                expect(output).toMatch(/ is read-only, or another program has it open: let it be written, or close that program, then try again \((EPERM|EACCES)\)\. Nothing changed\.$/);
                expect(output).toContain(path);
                expect(everyFile(folder), path).toEqual(before);
            }
        }

        await ok(...args);
    });

    it("says so of time that two pages by one name stop at dawn, and passes it once the name is put right as the refusal says", async () => {
        await ok("write", "Satchel", "--type", "item", "--in", "Ettore");
        writeFileSync(join(folder, "world", "Satchel.md"), "Un'altra.\n");
        const before = everyFile(folder);
        const { exitCode, output } = await runCommandLine(["advance", "--by", "12h"], testContext(folder));
        expect(exitCode).toBe(1);
        expect(output).toMatch(/^Two pages have the same name: .+ Nothing changed\.$/);
        expect(everyFile(folder)).toEqual(before);
        const [, path = "", name = ""] = /rename "([^"]+)" "([^"]+)"/.exec(output) ?? [];
        await ok("rename", path, name);
        expect(await ok("advance", "--by", "12h")).toContain("day 1, 18:00 → day 2, 06:00");
    });
});
