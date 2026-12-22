// The engine a playtest tests (playtests/tested-engine.mjs): a copy of the checkout, named, built apart, that nothing written in the checkout changes; and
// what the master costs over the chats of a session (playtests/chat-cost.mjs), which the run's budget reads (T-566).
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { makeTempFolder } from "./support.ts";

interface Code
{
    commit: string;
    tree: string;
    uncommitted?: string[];
    diff?: string;
}

interface Playtests
{
    costMeter(): (results: { session_id: string; total_cost_usd: number; }[]) => number;
    testedCode(repo: string, options: { uncommitted: boolean | undefined; environment: NodeJS.ProcessEnv; }): Code;
    builtEngine(repo: string, code: Code, out: string, environment: NodeJS.ProcessEnv): { folder: string; cli: string; environment: NodeJS.ProcessEnv; };
}

const playtests = (name: string): Promise<Playtests> => import(pathToFileURL(join(import.meta.dirname, "..", "playtests", name)).href) as Promise<Playtests>;
const { costMeter } = await playtests("chat-cost.mjs");
const { builtEngine, testedCode } = await playtests("tested-engine.mjs");
const environment = { ...process.env };
let repo: string;
let out: string;

// A small engine: its build writes a cli that says what its source says.
const build = "node -e \"require('node:fs').mkdirSync('dist/cli',{recursive:true});require('node:fs').copyFileSync('src/cli.js','dist/cli/cli.js')\"";

beforeEach(() => {
    repo = makeTempFolder();
    out = makeTempFolder();
    write("package.json", JSON.stringify({ name: "engine", type: "commonjs", scripts: { build } }));
    write("tsconfig.json", "{}");
    write("src/cli.js", "console.log('first', ...process.argv.slice(2));\n");

    for (const folder of ["systems", "avatars", "instructions", "plugins"]) {
        write(`${folder}/one.txt`, folder);
    }

    write(".gitignore", "node_modules\n");
    mkdirSync(join(repo, "node_modules"));
    git("init", "--quiet");
    git("add", "--all");
    git("-c", "user.name=Test", "-c", "user.email=test@example.com", "commit", "--quiet", "--message", "First");
});

describe("the code a playtest tests", () => {
    it("is the commit where nothing is uncommitted; changes are refused, unless asked for: then each file is named, and the repo's index stays as it was", () => {
        const clean = testedCode(repo, { uncommitted: undefined, environment });
        expect(clean).toEqual({ commit: git("rev-parse", "HEAD"), tree: git("rev-parse", "HEAD^{tree}") });

        write("src/cli.js", "console.log('second');\n");
        write("src/another/session.js", "// half written\n");
        expect(() => testedCode(repo, { uncommitted: undefined, environment })).toThrow(/uncommitted changes[\s\S]*src\/another\/session\.js/);
        const before = git("status", "--porcelain");
        const dirty = testedCode(repo, { uncommitted: true, environment });
        expect(dirty.uncommitted).toEqual(["A\tsrc/another/session.js", "M\tsrc/cli.js"]);
        expect(dirty.diff).toContain("+console.log('second');");
        expect(dirty.tree).not.toBe(clean.tree);
        expect(git("status", "--porcelain")).toBe(before);
    });

    it("is built in a copy beside the results: the checkout gets no build, and what is written there later changes neither the copy nor its rpg command", () => {
        const code = testedCode(repo, { uncommitted: undefined, environment });
        const engine = builtEngine(repo, code, out, environment);
        expect(existsSync(join(repo, "dist"))).toBe(false);
        write("src/cli.js", "console.log('second');\n");
        expect(execFileSync("rpg", ["mcp"], { env: engine.environment, encoding: "utf8", shell: true }).trim()).toBe("first mcp");

        // The next session of the run, with the same code, takes the copy as it is; other code gets a copy of its own.
        const built = statSync(engine.cli).mtimeMs;
        expect(builtEngine(repo, code, out, environment).cli).toBe(engine.cli);
        expect(statSync(engine.cli).mtimeMs).toBe(built);
        const other = builtEngine(repo, testedCode(repo, { uncommitted: true, environment }), out, environment);
        expect(other.folder).not.toBe(engine.folder);
        expect(readFileSync(engine.cli, "utf8")).toContain("first");
        expect(readFileSync(other.cli, "utf8")).toContain("second");
    });

    it("says whose files may have broken a build that fails, and is built again the next time", () => {
        write("package.json", JSON.stringify({ scripts: { build: 'node -e "process.exit(3)"' } }));
        const code = testedCode(repo, { uncommitted: true, environment });
        expect(() => builtEngine(repo, code, out, environment)).toThrow(/failed in[\s\S]*another session's[\s\S]*M\tpackage\.json/);
        expect(() => builtEngine(repo, code, out, environment)).toThrow(/failed in/);
    });
});

describe("what the master costs in a session", () => {
    const result = (session: string, cost: number): { session_id: string; total_cost_usd: number; } => ({ session_id: session, total_cost_usd: cost });

    it("goes on over a new chat, as after a save loaded, also when both end in one turn or the new one costs more at once than the old", () => {
        const cost = costMeter();
        expect(cost([result("a", 1.5)])).toBe(1.5);
        expect(cost([result("a", 2), result("b", 0.5)])).toBe(2.5);
        expect(cost([result("b", 0.75)])).toBe(2.75);
        expect(cost([result("c", 4)])).toBe(6.75);
    });

    it("stays as it was in a turn with no result, and counts a chat started again from nothing", () => {
        const cost = costMeter();
        cost([result("a", 2)]);
        expect(cost([])).toBe(2);
        expect(cost([result("a", 0.25)])).toBe(2.25);
    });
});

function write(name: string, text: string): void
{
    const path = join(repo, name);
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
}

function git(...args: string[]): string
{
    return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
}
