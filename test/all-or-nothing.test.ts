// The commands that write all or nothing (T-619, T-658): with any one of the files they write that cannot be written, every file stays as it was, and the refusal
// says what stopped it, what to do about it and that nothing changed; put right, the same command goes. On the fake system, by a call's store and a session's.
import { chmodSync, cpSync, mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { basename, join, relative } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { filesIn } from "../src/core/files.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { FileStore } from "../src/core/store.ts";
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

    /** A store whose disk refuses to change the file at `path`, new, written or removed, as one another program holds; `stuck` even to put another back. */
    class RefusingStore extends FileStore
    {
        private readonly path: string;
        private readonly stuck: string | undefined;
        private refused = false;

        constructor(path: string, stuck?: string)
        {
            super(testContext(folder).systemFolders);
            this.path = path;
            this.stuck = stuck;
        }

        override write(path: string, text: string): void
        {
            this.refuse(path);
            super.write(path, text);
        }

        override append(path: string, text: string): void
        {
            this.refuse(path);
            super.append(path, text);
        }

        override remove(path: string): void
        {
            this.refuse(path);
            super.remove(path);
        }

        private refuse(path: string): void
        {
            const name = relative(folder, path);

            if (this.held === undefined && (name === this.path || (this.refused && name === this.stuck))) {
                this.refused = true;
                throw new Error(`${name} is held`);
            }
        }
    }

    const fight = [
        ["scene", "open", "--title", "Imboscata", "--type", "combat", "--with", "Ettore", "--with", "Lena", "--creatures", "Bog Hound=1"],
        ["scene", "order", "--order", "Ettore", "--order", "Lena", "--order", "Bog Hound 1"],
    ];

    // Each with what comes before it, and the files it changes, new and removed ones with them.
    it.each<[string, string[][], string[], string[]]>([
        ["a new thing in the hands of who holds it", [], ["write", "Lanterna", "--type", "item", "--in", "Ettore"], ["Ettore.md", "Lanterna.md", "log.jsonl"]],
        ["a page of another type, its file elsewhere", [["write", "Corvo", "--type", "creature"]], ["write", "Corvo", "--type", "character"], ["Corvo.md", "Corvo.md", "log.jsonl"]],
        ["a layer taken off", [["write", "Bog Hound", "--layer", "--set", "grit=12/12"]], ["write", "Bog Hound", "--layer", "--reset"], ["Bog Hound.md", "log.jsonl"]],
        ["a move from one place to another", [], ["move", "Ettore", "Lena", "--to", "Fonte"], ["Bosco.md", "Fonte.md", "log.jsonl"]],
        ["a move of pieces", [], ["move", "Hardtack", "--from", "Ettore", "--to", "Lena", "--count", "2"], ["Ettore.md", "Lena.md", "log.jsonl"]],
        ["a trade", [["write", "Ettore", "--set", "money=3 shilling"]], ["trade", "Ettore", "--with", "Lena", "--gives", "1 shilling", "--gets", "Hardtack 3"], ["Ettore.md", "Lena.md", "log.jsonl"]],
        ["something two learn", [["write", "Coppa", "--type", "item"]], ["reveal", "Coppa", "--to", "Ettore", "--to", "Lena"], ["Ettore.md", "Lena.md", "log.jsonl"]],
        ["a rename, with its links", fight, ["rename", "Lena", "Neve"], ["Bosco.md", "Lena.md", "Neve.md", "log.jsonl", "state.yaml"]],
        ["a rename of a real city, with its streets", [["write", "Milano", "--type", "place"]], ["rename", "Milano", "Ferro"], ["Ferro.json", "Ferro.md", "Milano.json", "Milano.md", "log.jsonl"]],
        ["a scene opened elsewhere", [], [...fight[0], "--place", "Fonte"], ["Bosco.md", "Fonte.md", "log.jsonl", "state.yaml"]],
        ["who enters a scene", [fight[0]], ["scene", "add", "--creatures", "Bog Hound=1"], ["log.jsonl", "state.yaml"]],
        ["the order of the turns", [fight[0]], fight[1], ["log.jsonl", "state.yaml"]],
        ["what one uses of a turn", fight, ["scene", "use", "--who", "Ettore", "--uses", "deed"], ["log.jsonl", "state.yaml"]],
        ["a turn passed, with an effect it ends", [...fight, ["effect", "add", "Ettore", "Scudo", "--for", "1 round"], ["scene", "next"], ["scene", "next"]], ["scene", "next"], ["Ettore.md", "log.jsonl", "state.yaml"]],
        ["who leaves a scene", fight, ["scene", "leave", "--who", "Bog Hound 1"], ["log.jsonl", "state.yaml"]],
        ["a scene closed, with an effect it ends", [...fight, ["effect", "add", "Ettore", "Scudo", "--for", "3 rounds"]], ["scene", "close", "--summary", "Fuggono."], ["Ettore.md", "log.jsonl", "state.yaml"]],
    ])("%s", async (_what, first, args, files) => {
        mkdirSync(join(folder, "osm"));
        writeFileSync(join(folder, "osm", "Milano.json"), "{}\n");
        // The first scene is behind, and its save: a save is made once the files are written, and one that fails stops nothing.
        await ok("scene", "open", "--title", "Prima", "--type", "social");
        await ok("scene", "close", "--summary", "Fine.");

        for (const each of first) {
            await ok(...each);
        }

        const before = everyFile(folder);
        const done = makeTempFolder();
        cpSync(folder, done, { recursive: true });
        const { exitCode, output } = await runCommandLine(args, testContext(done));
        expect(exitCode, output).toBe(0);
        const after = everyFile(done);
        const changed = [...new Set([...Object.keys(before), ...Object.keys(after)])].filter((path) => after[path] !== before[path] && !path.startsWith(".saves"));
        expect(changed.map((path) => basename(path)).sort()).toEqual(files);

        for (const path of changed) {
            const refused = await runCommandLine(args, { ...testContext(folder), files: new RefusingStore(path) });
            expect(refused.exitCode, `${path}: ${refused.output}`).toBe(1);
            expect(refused.output).toBe(`${path} is held. Nothing changed.`);
            expect(everyFile(folder), path).toEqual(before);
        }

        await ok(...args);
        const now = everyFile(folder);
        expect(Object.fromEntries(changed.map((path) => [path, now[path]]))).toEqual(Object.fromEntries(changed.map((path) => [path, after[path]])));
    });

    it("gives back a page whose name changes only its case, the same file on Windows and macOS", async () => {
        const before = everyFile(folder);
        const { output } = await runCommandLine(["rename", "Lena", "LENA"], { ...testContext(folder), files: new RefusingStore("log.jsonl") });
        expect(output).toBe("log.jsonl is held. Nothing changed.");
        expect(everyFile(folder)).toEqual(before);
        await ok("rename", "Lena", "LENA");
        expect(readdirSync(join(folder, "world", "characters")).sort()).toEqual(["Ettore.md", "LENA.md"]);
    });

    it("names what it could not put back, instead of saying that nothing changed", async () => {
        const bosco = join("world", "places", "Bosco.md");
        const { output } = await runCommandLine(["move", "Ettore", "--to", "Fonte"], { ...testContext(folder), files: new RefusingStore("log.jsonl", bosco) });
        expect(output).toBe(`log.jsonl is held. These could not be put back as they were, and hold what the command wrote: ${join(folder, bosco)}. Look at them with show and validate, and mend them by hand.`);
        expect(everyFile(folder)[join("world", "places", "Fonte.md")]).not.toContain("Ettore");
    });

    it("closes a scene whose save cannot be written, and says so", async () => {
        await ok(...fight[0]);
        rmSync(join(folder, ".saves"), { recursive: true, force: true });
        writeFileSync(join(folder, ".saves"), "");
        expect(await ok("scene", "close", "--summary", "Fuggono.")).toContain("No save: it could not be written");
        expect(readFileSync(join(folder, "state.yaml"), "utf8")).not.toContain("scene:");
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
