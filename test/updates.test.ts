// The version of each AI host's program, the newest its maker publishes, and its update at the player's click (T-663): the way it was installed read from
// where its file is; the update run on fake programs, done only once they say a newer version; one at a time; never beside a chat; nothing said offline.
import { spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { AppProgram } from "../src/core/context.ts";
import type { HostId } from "../src/core/hosts.ts";
import { accessKeeper, computerHelpers } from "../src/helpers/index.ts";
import { lastSaid, updateWay } from "../src/helpers/updates.ts";
import { type LastChat, writeLastChat } from "../src/server/table/index.ts";
import { hostPlayedIn } from "../src/server/table/last-chat.ts";
import { writePlace } from "../src/server/table/place.ts";
import { drivenHelpers } from "./fake-helpers.ts";
import { makeTempFolder } from "./support.ts";

afterEach(() => vi.unstubAllGlobals());

/** A file in a folder, with the folders above it. */
function put(file: string, text = ""): string
{
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
    return file;
}

/** The registry and Antigravity's site as a test has them answer: each address asked is kept, and `versions` holds its answer. */
function publishing(answers: Record<string, unknown>): string[]
{
    const asked: string[] = [];
    vi.stubGlobal("fetch", (address: string) => {
        asked.push(address);
        const body = answers[address];
        return body === undefined ? Promise.reject(new TypeError("fetch failed")) : Promise.resolve(new Response(JSON.stringify(body)));
    });
    return asked;
}

/** A program made of a script, where a maker's installer would put it: it says the version its file holds, and `upgrade` runs `updates`. */
function fakeProgram(folder: string, version: string, updates: string): { program: AppProgram; file: string; }
{
    const file = put(join(folder, ".opencode", "bin", "version.txt"), version);
    const script = put(
        join(folder, ".opencode", "bin", "opencode.cjs"),
        `const { appendFileSync, readFileSync, rmSync, writeFileSync } = require("node:fs"); const file = ${JSON.stringify(file)};
if (process.argv[2] === "--version") { console.log("opencode v" + readFileSync(file, "utf8")); } else if (process.argv[2] === "upgrade") { ${updates} } else { process.exit(9); }`,
    );
    return { program: { command: process.execPath, args: [script] }, file };
}

const openCodeLatest = "https://registry.npmjs.org/@opencode/cli/latest";

describe("how a program is updated, from where its file is", () => {
    const folder = "/home/ada/.local/share/rpg-engine/tools";
    const way = (host: HostId, file: string, packageName?: string): ReturnType<typeof updateWay> => updateWay(host, { command: file, args: [] }, { packageName, folder, environment: { CLAUDE_CONFIG_DIR: "/none" } });

    it("by its own command where its maker's installer put it", () => {
        expect(way("claudeCode", "C:\\Users\\Ada\\.local\\bin\\claude.exe", "@anthropic-ai/claude-code")).toEqual({ by: "engine" });
        expect(way("claudeCode", "/home/ada/.local/share/claude/versions/2.1.358", "@anthropic-ai/claude-code")).toEqual({ by: "engine" });
        expect(way("codex", "/home/ada/.codex/packages/standalone/releases/0.180.0/bin/codex", "@openai/codex")).toEqual({ by: "engine" });
        expect(way("openCode", "/home/ada/.opencode/bin/opencode", "@opencode/cli")).toEqual({ by: "engine" });
        expect(way("antigravity", "C:\\Users\\Ada\\AppData\\Local\\agy\\bin\\agy.exe")).toEqual({ by: "engine" });
        expect(way("antigravity", "/home/ada/.local/bin/agy")).toEqual({ by: "engine" });
    });

    it("by its desktop app, or by hand with the command of the manager that put it there; with no command where that is not known", () => {
        expect(way("claudeCode", "C:\\Users\\Ada\\AppData\\Roaming\\Claude\\claude-code\\2.1.358\\30b9\\claude.exe", "@anthropic-ai/claude-code")).toEqual({ by: "app" });
        expect(way("openCode", "C:\\Users\\Ada\\AppData\\Local\\Programs\\ai.opencode.desktop\\resources\\opencode-cli.exe", "@opencode/cli")).toEqual({ by: "app" });
        expect(way("claudeCode", "/opt/homebrew/Caskroom/claude-code/2.1.352/claude", "@anthropic-ai/claude-code")).toEqual({ by: "hand", command: "brew upgrade claude-code", stable: true });
        expect(way("claudeCode", "/opt/homebrew/Caskroom/claude-code@latest/2.1.358/claude", "@anthropic-ai/claude-code")).toEqual({ by: "hand", command: "brew upgrade claude-code@latest" });
        expect(way("claudeCode", "C:\\Users\\Ada\\AppData\\Local\\Microsoft\\WinGet\\Packages\\Anthropic.ClaudeCode_Microsoft.Winget.Source_8wekyb3d8bbwe\\claude.exe")).toEqual({
            by: "hand",
            command: "winget upgrade Anthropic.ClaudeCode",
        });
        expect(way("codex", "/home/ada/.local/share/pnpm/global/5/node_modules/@openai/codex/bin/codex.js", "@openai/codex")).toEqual({ by: "hand", command: "pnpm add -g @openai/codex@latest" });
        expect(way("codex", "/home/ada/.bun/install/global/node_modules/@openai/codex/bin/codex.js", "@openai/codex")).toEqual({ by: "hand", command: "bun add -g @openai/codex@latest" });
        expect(way("claudeCode", "/usr/bin/claude", "@anthropic-ai/claude-code")).toEqual({ by: "hand" });
    });

    it("by npm in the folder npm put it in, the engine's own or the global one; by hand where the player may not write it", () => {
        const tools = makeTempFolder();
        const own = put(join(tools, "node_modules", "@openai", "codex", "bin", "codex.js"));
        const npm = (file: string): ReturnType<typeof updateWay> => updateWay("codex", { command: process.execPath, args: [file] }, { packageName: "@openai/codex", folder: tools, environment: {} });
        expect(npm(own)).toMatchObject({ by: "engine", npm: { globally: false } });

        const prefix = makeTempFolder();
        const modules = process.platform === "win32" ? join(prefix, "node_modules") : join(prefix, "lib", "node_modules");
        const found = npm(put(join(modules, "@openai", "codex", "bin", "codex.js")));
        expect(found).toMatchObject({ by: "engine", npm: { globally: true } });
        expect(found.npm?.folder.toLowerCase().endsWith(prefix.replaceAll("\\", "/").toLowerCase().split("/").at(-1) ?? "?")).toBe(true);
        expect(npm(join(prefix, "gone", "lib", "node_modules", "@openai", "codex", "bin", "codex.js"))).toEqual({ by: "hand", command: "npm install -g @openai/codex@latest" });
    });
});

describe("the version of a program, and its update", () => {
    it("says the newer one there is, asked once and with the package's name alone; nothing newer, and no error, offline or up to date", async () => {
        const { program, file } = fakeProgram(makeTempFolder(), "2.3.0", "");
        const asked = publishing({ [openCodeLatest]: { version: "2.7.0" } });
        const helpers = computerHelpers(makeTempFolder());
        expect(await helpers.appVersion?.("openCode", program)).toEqual({ version: "2.3.0", newer: "2.7.0", by: "engine" });
        writeFileSync(file, "2.7.0");
        expect(await helpers.appVersion?.("openCode", program)).toEqual({ version: "2.7.0" });
        expect(asked).toEqual([openCodeLatest]);

        writeFileSync(file, "2.3.0");
        publishing({});
        expect(await computerHelpers(makeTempFolder()).appVersion?.("openCode", program)).toEqual({ version: "2.3.0" });
        expect(await helpers.appVersion?.("openCode", { command: join(makeTempFolder(), "gone"), args: [] })).toBeUndefined();
    });

    it("asks Antigravity's newest of its own site, and Claude Code's of the channel the player follows", async () => {
        const settings = makeTempFolder();
        put(join(settings, "settings.json"), JSON.stringify({ autoUpdatesChannel: "stable" }));
        const site = "https://antigravity.google/api/releases.json";
        const stable = "https://registry.npmjs.org/@anthropic-ai/claude-code/stable";
        const asked = publishing({ [site]: { latest: { cli: { version: "1.6.7" } } }, [stable]: { version: "2.1.352" } });
        const helpers = computerHelpers(makeTempFolder(), { CLAUDE_CONFIG_DIR: settings });
        const script = (place: string, version: string): AppProgram => ({ command: process.execPath, args: [put(join(makeTempFolder(), ...place.split("/")), `console.log(${JSON.stringify(version)})`)] });
        expect(await helpers.appVersion?.("antigravity", script("agy/bin/agy.cjs", "1.6.4"))).toEqual({ version: "1.6.4", newer: "1.6.7", by: "engine" });
        // Newer than the stable one already: never moved back.
        expect(await helpers.appVersion?.("claudeCode", script(".local/bin/claude.cjs", "2.1.358 (Claude Code)"))).toEqual({ version: "2.1.358" });
        expect(asked).toEqual([site, stable]);
    });

    it("updates where the program is, and is done only once it says a newer version: else why, with its code and values", async () => {
        const run = async (updates: string): Promise<unknown> => computerHelpers(makeTempFolder()).updateApp?.("openCode", fakeProgram(makeTempFolder(), "2.3.0", updates).program);
        expect(await run(`writeFileSync(file, "2.7.0")`)).toBeUndefined();
        // Its own word is not enough: the file is still the old one's.
        expect(await run(`console.log("Upgrade complete")`)).toEqual({ why: "the update ended, and OpenCode is still at version 2.3.0", code: "update-unchanged", values: { host: "OpenCode", version: "2.3.0" } });
        expect(await run(`console.error("\\u001b[31mno space left on device\\u001b[39m\\n"); process.exit(1)`)).toEqual({ why: "it said: no space left on device", code: "update-said", values: { why: "no space left on device" } });
        expect(await run(`console.error("EBUSY: resource busy or locked"); process.exit(1)`)).toMatchObject({ code: "update-in-use", values: { host: "OpenCode" } });
        expect(await run("process.exit(1)")).toMatchObject({ code: "update-stopped", values: { host: "OpenCode" } });
    });

    it("runs one at a time in this process, held on the computer for its host as long as it runs, and never beside another window's", async () => {
        const folder = makeTempFolder();
        const helpers = computerHelpers(folder);
        const log = put(join(makeTempFolder(), "log.txt"));
        const slow = `appendFileSync(${JSON.stringify(log)}, "start "); setTimeout(() => { appendFileSync(${JSON.stringify(log)}, "end "); writeFileSync(file, "2.7.0"); }, 150)`;
        const both = [helpers.updateApp?.("openCode", fakeProgram(makeTempFolder(), "2.3.0", slow).program), helpers.updateApp?.("codex", fakeProgram(makeTempFolder(), "2.3.0", slow).program)];
        expect(helpers.updatingApp?.("openCode")).toBe(true);
        expect(helpers.updatingApp?.("claudeCode")).toBe(false);
        // Codex updates itself with another word, which this program does not know: it stops, after the first ended.
        expect(await Promise.all(both)).toEqual([undefined, expect.objectContaining({ code: "update-stopped" })]);
        expect(readFileSync(log, "utf8")).toBe("start end ");
        expect(helpers.updatingApp?.("openCode")).toBe(false);

        // The marks of another live process, as the launcher's.
        put(join(folder, "marks", "install"), String(process.ppid));
        expect(await helpers.updateApp?.("openCode", fakeProgram(makeTempFolder(), "2.3.0", slow).program)).toMatchObject({ code: "elsewhere" });
        put(join(folder, "marks", "update-openCode"), String(process.ppid));
        expect(helpers.updatingApp?.("openCode")).toBe(true);
    });

    it("goes on to its end where the engine closes half way, its marks with it: a program is never left half replaced (T-667)", async () => {
        const folder = makeTempFolder();
        // The program takes itself away, and comes back new a second later, as an update puts its files in place.
        const { program, file } = fakeProgram(makeTempFolder(), "2.3.0", `rmSync(file); setTimeout(() => writeFileSync(file, "2.7.0"), 1000)`);
        const engine = `const { computerHelpers } = await import(${JSON.stringify(new URL("../src/helpers/index.ts", import.meta.url).href)});
            const { existsSync } = await import("node:fs");
            void computerHelpers(${JSON.stringify(folder)}).updateApp("openCode", ${JSON.stringify(program)});
            setInterval(() => existsSync(${JSON.stringify(file)}) || process.exit(0), 20);`;
        const child = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", engine], { stdio: "ignore" });
        await new Promise((done) => child.on("exit", done));
        const helpers = computerHelpers(folder);
        expect(existsSync(file)).toBe(false);
        expect(helpers.updatingApp?.("openCode")).toBe(true);
        await vi.waitFor(() => expect(helpers.updatingApp?.("openCode")).toBe(false), { timeout: 15_000, interval: 50 });
        expect(readFileSync(file, "utf8")).toBe("2.7.0");
        // Whoever started it is gone: how it ended is told all the same.
        expect(helpers.updateFailed?.("openCode")).toBeUndefined();
    });

    it("names the app another window is at work on, and what it does to it, to whoever asks for a different one meanwhile (T-692)", async () => {
        const folder = makeTempFolder();
        const { program, file } = fakeProgram(makeTempFolder(), "2.3.0", `rmSync(file); setTimeout(() => writeFileSync(file, "2.7.0"), 1000)`);
        const engine = `const { computerHelpers } = await import(${JSON.stringify(new URL("../src/helpers/index.ts", import.meta.url).href)});
            await computerHelpers(${JSON.stringify(folder)}).updateApp("openCode", ${JSON.stringify(program)});`;
        const child = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", engine], { stdio: "ignore" });
        const gone = new Promise((done) => child.on("exit", done));
        await vi.waitFor(() => expect(existsSync(file)).toBe(false), { timeout: 15_000, interval: 20 });
        const helpers = computerHelpers(folder);
        const elsewhere = { why: "OpenCode is being updated in another window of RPG Engine: wait for it to end there, then try again", code: "elsewhere", values: { host: "OpenCode", work: "update" } };
        expect(helpers.workingOnApps?.()).toBe(true);
        expect(await helpers.tryInstall?.("codex")).toEqual(elsewhere);
        expect(await helpers.updateApp?.("claudeCode", program)).toEqual(elsewhere);
        await gone;
        expect(helpers.workingOnApps?.()).toBe(false);
    });

    it("tells every window how the last one ended: done, why it failed, or stopped where it said nothing (T-685)", async () => {
        const folder = makeTempFolder();
        const [here, there] = [computerHelpers(folder), computerHelpers(folder)];
        const run = async (updates: string): Promise<unknown> => here.updateApp?.("openCode", fakeProgram(makeTempFolder(), "2.3.0", updates).program);
        await run(`console.error("no space left on device"); process.exit(1)`);
        expect(there.updateFailed?.("openCode")).toEqual({ why: "it said: no space left on device", code: "update-said", values: { why: "no space left on device" } });
        // The next has nothing of the one before, from its start.
        const next = run(`setTimeout(() => writeFileSync(file, "2.7.0"), 150)`);
        expect(there.updatingApp?.("openCode")).toBe(true);
        expect(there.updateFailed?.("openCode")).toMatchObject({ code: "update-stopped", values: { host: "OpenCode" } });
        await next;
        expect(there.updateFailed?.("openCode")).toBeUndefined();
    });

    it("quotes the last words of a program, without a terminal's colors and movements nor npm's pointer to its log", () => {
        expect(lastSaid("\u001b[999D\u001b[J\u001b[31mo\u001b[39m  Upgrading\r\n\u001b[?25h|\n—\n")).toBe("Upgrading");
        expect(lastSaid("npm error code EACCES\nnpm error A complete log of this run can be found in: C:\\logs\n")).toBe("npm error code EACCES");
        expect(lastSaid("\n—\n")).toBeUndefined();
    });
});

describe("what the page knows of a host's version", () => {
    const wait = (): Promise<void> => new Promise((done) => setTimeout(done, 0));

    /** A keeper over driven programs whose file the test writes, the hosts whose chat is open here, and the campaign where one is open elsewhere. */
    function keeping(): { helpers: ReturnType<typeof drivenHelpers>; keeper: ReturnType<typeof accessKeeper>; file: string; open: Set<HostId>; there: { folder?: string; }; clock: { now: number; }; told: string[]; }
    {
        const helpers = drivenHelpers({ claude: "ready", codex: "ready" }, true);
        const file = put(join(makeTempFolder(), "claude"), "old");
        const open = new Set<HostId>();
        const there: { folder?: string; } = {};
        const clock = { now: 0 };
        const told: string[] = [];
        const keeper = accessKeeper({
            helpers,
            changed: () => told.push("changed"),
            accountChanged: (host) => told.push(host),
            busy: (host) => open.has(host),
            program: (host) => (host === "claudeCode" ? { command: file, args: [] } : undefined),
            playedIn: () => there.folder,
            now: () => clock.now,
        });
        return { helpers, keeper, file, open, there, clock, told };
    }

    const asked = (helpers: ReturnType<typeof drivenHelpers>): number => helpers.asked.filter((one) => one === "version claudeCode").length;

    it("reads it in the background, again only once the program is another file or an hour passed, beside its open chat too", async () => {
        const { helpers, keeper, file, open, clock } = keeping();
        helpers.versions.claudeCode = { version: "2.1.332", newer: "2.1.358", by: "engine" };
        open.add("claudeCode");
        expect(keeper.access("claudeCode")).not.toHaveProperty("version");
        await wait();
        expect(keeper.access("claudeCode")).toMatchObject({ version: "2.1.332", newer: "2.1.358", update: { by: "engine" } });
        clock.now = 60_000;
        keeper.access("claudeCode");
        await wait();
        expect(asked(helpers)).toBe(1);

        // Updated outside the page.
        writeFileSync(file, "the new program");
        helpers.versions.claudeCode = { version: "2.1.358" };
        clock.now = 70_000;
        keeper.access("claudeCode");
        await wait();
        expect(asked(helpers)).toBe(2);
        expect(keeper.access("claudeCode")).toMatchObject({ version: "2.1.358" });
        expect(keeper.access("claudeCode")).not.toHaveProperty("newer");
        clock.now += 60 * 60_000;
        keeper.access("claudeCode");
        await wait();
        expect(asked(helpers)).toBe(3);
        expect(helpers.asked.filter((one) => one.startsWith("update"))).toEqual([]);
    });

    it("updates at a click, once however often it is asked, then has the models and the version asked again; a failure says why until it is tried again", async () => {
        const { helpers, keeper, told } = keeping();
        helpers.versions.claudeCode = { version: "2.1.332", newer: "2.1.358", by: "engine" };
        keeper.access("claudeCode");
        await wait();
        expect(keeper.tryUpdate("claudeCode")).toBeUndefined();
        expect(keeper.tryUpdate("claudeCode")).toBeUndefined();
        expect(helpers.asked.filter((one) => one === "update claudeCode")).toHaveLength(1);
        expect(keeper.known("claudeCode")).toMatchObject({ updating: true, version: "2.1.332" });
        // Its program is not started meanwhile.
        expect(keeper.updating("claudeCode")).toMatchObject({ code: "app-updating", values: { host: "Claude Code" } });
        expect(keeper.trySignIn("claudeCode")).toMatchObject({ code: "app-updating" });
        expect(keeper.tryInstall("claudeCode")).toMatchObject({ code: "app-updating" });

        helpers.endUpdate("claudeCode", { why: "it said: no space", code: "update-said", values: { why: "no space" } });
        await wait();
        expect(keeper.known("claudeCode")).toMatchObject({ updateWhy: "it said: no space", updateCode: "update-said", updateValues: { why: "no space" }, newer: "2.1.358" });
        expect(told).not.toContain("claudeCode");

        keeper.tryUpdate("claudeCode");
        expect(keeper.known("claudeCode")).not.toHaveProperty("updateWhy");
        helpers.versions.claudeCode = { version: "2.1.358" };
        helpers.endUpdate("claudeCode", undefined);
        await wait();
        expect(told.slice(-2)).toEqual(["claudeCode", "changed"]);
        keeper.access("claudeCode");
        await wait();
        expect(keeper.known("claudeCode")).toMatchObject({ version: "2.1.358" });
        expect(keeper.known("claudeCode")).not.toHaveProperty("updating");
        expect(keeper.updating("claudeCode")).toBeUndefined();
    });

    it("shows an update another window has under way, opened half way or open all along, starts no second one, and tells how it ended (T-685)", async () => {
        const { helpers, keeper, told } = keeping();
        helpers.updatedElsewhere.add("claudeCode");
        // Opened half way: its first look says it, and asks the program nothing.
        expect(keeper.access("claudeCode")).toMatchObject({ updating: true });
        expect(keeper.tryUpdate("claudeCode")).toBeUndefined();
        await wait();
        expect(helpers.asked.filter((one) => one !== "look codex")).toEqual([]);

        // It fails: why is said, and stays once the version is known.
        const failed = { why: "it said: no space", code: "update-said" as const, values: { why: "no space" } };
        helpers.failedElsewhere.claudeCode = failed;
        helpers.versions.claudeCode = { version: "2.1.332", newer: "2.1.358", by: "engine" };
        helpers.updatedElsewhere.clear();
        told.length = 0;
        keeper.followWork();
        // Its models, not asked meanwhile, are asked now.
        expect(told).toEqual(["claudeCode", "changed"]);
        expect(keeper.access("claudeCode")).not.toHaveProperty("updating");
        await wait();
        expect(keeper.known("claudeCode")).toMatchObject({ version: "2.1.332", newer: "2.1.358", updateWhy: failed.why, updateCode: failed.code, updateValues: failed.values });

        // Tried again there, while this page is open and reads nothing: it is told as it starts and as it ends, once each.
        told.length = 0;
        helpers.updatedElsewhere.add("claudeCode");
        keeper.followWork();
        keeper.followWork();
        expect(told).toEqual(["changed"]);
        expect(keeper.known("claudeCode")).toMatchObject({ updating: true });
        expect(keeper.known("claudeCode")).not.toHaveProperty("updateWhy");
        delete helpers.failedElsewhere.claudeCode;
        helpers.versions.claudeCode = { version: "2.1.358" };
        helpers.updatedElsewhere.clear();
        keeper.followWork();
        keeper.followWork();
        expect(told).toEqual(["changed", "claudeCode", "changed"]);
        keeper.access("claudeCode");
        await wait();
        expect(keeper.known("claudeCode")).toMatchObject({ version: "2.1.358" });
        expect(keeper.known("claudeCode")).not.toHaveProperty("updating");
        expect(keeper.known("claudeCode")).not.toHaveProperty("updateWhy");

        // One of its own is never taken for another's.
        helpers.versions.claudeCode = { version: "2.1.358", newer: "2.1.401", by: "engine" };
        const own = keeping();
        own.helpers.versions.claudeCode = helpers.versions.claudeCode;
        own.keeper.access("claudeCode");
        await wait();
        own.keeper.tryUpdate("claudeCode");
        own.keeper.followWork();
        expect(own.keeper.known("claudeCode")).toMatchObject({ updating: true });
    });

    it("says that another app's work keeps it waiting only as long as that goes on, an update as an installation (T-692)", async () => {
        const { helpers, keeper, told } = keeping();
        helpers.versions.claudeCode = { version: "2.1.332", newer: "2.1.358", by: "engine" };
        keeper.access("claudeCode");
        await wait();
        const elsewhere = { why: "Codex is being updated elsewhere", code: "elsewhere" as const, values: { host: "Codex", work: "update" } };
        helpers.workElsewhere.now = true;
        keeper.tryUpdate("claudeCode");
        helpers.endUpdate("claudeCode", elsewhere);
        keeper.tryInstall("openCode");
        helpers.endInstall("opencode", elsewhere);
        await wait();
        keeper.followWork();
        expect(keeper.known("claudeCode")).toMatchObject({ updateCode: "elsewhere", updateValues: elsewhere.values });
        expect(keeper.known("openCode")).toMatchObject({ installCode: "elsewhere", installValues: elsewhere.values });

        told.length = 0;
        helpers.workElsewhere.now = false;
        keeper.followWork();
        keeper.followWork();
        expect(keeper.known("claudeCode")).not.toHaveProperty("updateCode");
        expect(keeper.known("openCode")).not.toHaveProperty("installCode");
        expect(told).toEqual(["changed", "changed"]);
    });

    it("never updates beside an open chat of that host, here or in another campaign, nor during its sign-in, nor what the engine does not update", async () => {
        const { helpers, keeper, open, there } = keeping();
        expect(keeper.tryUpdate("claudeCode")).toMatchObject({ code: "update-none", values: { host: "Claude Code" } });
        helpers.versions.claudeCode = { version: "2.1.332", newer: "2.1.358", by: "engine" };
        keeper.access("claudeCode");
        await wait();
        open.add("claudeCode");
        expect(keeper.tryUpdate("claudeCode")).toMatchObject({ code: "update-chat-open", values: { host: "Claude Code" } });
        open.clear();
        there.folder = "/campaigns/barrow";
        expect(keeper.tryUpdate("claudeCode")).toMatchObject({ code: "update-chat-elsewhere", values: { host: "Claude Code", folder: "/campaigns/barrow" } });
        delete there.folder;
        keeper.trySignIn("claudeCode");
        expect(keeper.tryUpdate("claudeCode")).toMatchObject({ code: "update-signing-in", values: { host: "Claude Code" } });
        expect(helpers.asked).not.toContain("update claudeCode");

        const byHand = keeping();
        byHand.helpers.versions.claudeCode = { version: "2.1.332", newer: "2.1.358", by: "hand", command: "brew upgrade claude-code" };
        byHand.keeper.access("claudeCode");
        await wait();
        expect(byHand.keeper.known("claudeCode")).toMatchObject({ update: { by: "hand", command: "brew upgrade claude-code" } });
        expect(byHand.keeper.tryUpdate("claudeCode")).toMatchObject({ code: "update-none" });
        // Another window of the engine updates it: no program of it starts here.
        byHand.helpers.updatedElsewhere.add("claudeCode");
        expect(byHand.keeper.updating("claudeCode")).toMatchObject({ code: "app-updating" });
    });

    it("knows a campaign with the host's chat open by its table: one that is on, whose last chat the player did not close", () => {
        const home = makeTempFolder();
        const root = makeTempFolder();
        const last: LastChat = { root, host: "codex", model: "gpt-5.5" };
        const place = { root, pid: process.pid, version: "0.60.0", socket: "socket", token: "0".repeat(32), url: "http://127.0.0.1:4747/" };
        writePlace(home, place);
        writeLastChat(home, root, last);
        expect(hostPlayedIn(home, "codex")).toBe(root);
        expect(hostPlayedIn(home, "claudeCode")).toBeUndefined();
        expect(hostPlayedIn(home, "codex", root)).toBeUndefined();
        writeLastChat(home, root, { ...last, closed: true });
        expect(hostPlayedIn(home, "codex")).toBeUndefined();
        writeLastChat(home, root, last);
        writePlace(home, { ...place, pid: 2 ** 30 });
        expect(hostPlayedIn(home, "codex")).toBeUndefined();
    });
});
