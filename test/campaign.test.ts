import { chmodSync, existsSync, linkSync, mkdirSync, readdirSync, readFileSync, realpathSync, rmdirSync, rmSync, symlinkSync, unlinkSync, utimesSync, writeFileSync } from "node:fs";
import { basename, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { holdUnfenced, unfencedChatOpen } from "../src/campaign/codex.ts";
import { codexChatFenced, codexChatStarts, codexFenceTrust, codexHookHash, hasCharacterAgent, hostFileChanges, refreshHostFiles, refreshUserHostFiles } from "../src/campaign/host-files/index.ts";
import { chosenMemory, releaseUnfenced } from "../src/campaign/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { shownPlayerSettings } from "../src/commands/config/dashboard.ts";
import type { Context } from "../src/core/context.ts";
import { hostInstructions, startInstructions } from "../src/instructions/index.ts";
import { makeTempFolder, readLogFile, removeFolder, testContext } from "./support.ts";

// The variables Codex passes to the rpg server, as its settings list them.
const codexServerEnvironment = '"CODEX_HOME", "RPG_TABLE_MASTER", "SSH_AUTH_SOCK", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy"';

// The settings the setup asks of a new campaign without a written world, after the system and the language (MOD-3), and the call that moves on (MOD-7).
const asked =
    "mentor (ask how well the player knows the game: never played, tutorial; a little, hints; well, off), premise (the genre, the tone, a few elements of the world and what the player enjoys most in a game, such as fights, mysteries, talk or exploring, in the player's words), preparation (on the fly: the world made just before it is needed; all at the start), length (how long it plays: one evening; a few sessions; open, one adventure after another), "
    + "difficulty (how hard the world plays: story, easy, normal, hard, brutal), lethality (what a fall means: narrative, the character never dies; epic, only when it matters; dice, the dice decide), saves (when the game may go back: permadeath, never but to the start; checkpoint, to the last end of a scene once the player character dies; free, to any save), rigor (how closely travel, fatigue, food and the like follow the rules: smooth, glossed over; rules, as written; simulation, beyond them), dice (who rolls the player character's dice: digital, rpg; physical, the player, who tells you the values), "
    + "master-rolls (your rolls for foes and NPCs: behind the screen, in view; suggest behind the screen), units (metric, imperial), "
    + "character (made with the player; made by the master, from a few words; the player's own, one they bring), companions (none, made with the player, made by the master, met in play), calendar-start (when the story starts: day 1 to count only the days, or a day of the world, such as 14 April 1491), "
    + "pictures (of places, quests and those met: none; on request; new elements, one for each), pictures-by (who makes them: chat, your app by its own means; codex; antigravity; elevenlabs; other, a tool the player names, written by its name; suggest chat), "
    + 'lines ("none" is an answer), veils ("none" is an answer)';
// The same, as config's results give them: the settings with a meaning in status by their values alone (T-168).
const askedBrief =
    "mentor (ask how well the player knows the game: never played, tutorial; a little, hints; well, off), premise (the genre, the tone, a few elements of the world and what the player enjoys most in a game, such as fights, mysteries, talk or exploring, in the player's words), preparation (on the fly, all at the start), length (one evening, a few sessions, open), "
    + "difficulty (story, easy, normal, hard, brutal), lethality (narrative, epic, dice), saves (permadeath, checkpoint, free), rigor (smooth, rules, simulation), dice (digital, physical), "
    + "master-rolls (your rolls for foes and NPCs: behind the screen, in view; suggest behind the screen), units (metric, imperial), "
    + "character (made with the player, made by the master, the player's own), companions (none, made with the player, made by the master, met in play), calendar-start (when the story starts: day 1 to count only the days, or a day of the world, such as 14 April 1491), "
    + "pictures (of places, quests and those met: none; on request; new elements, one for each), pictures-by (who makes them: chat, your app by its own means; codex; antigravity; elevenlabs; other, a tool the player names, written by its name; suggest chat), "
    + 'lines ("none" is an answer), veils ("none" is an answer)';
const onward = 'set each with config. When none is left and the player confirms: mode, to "session zero".';
// Played in its page's chat, opened from the launcher, never in a chat opened by hand (D-658).
const playLine = "To play, run rpg open, or click RPG Engine's icon: in its window choose Add an existing campaign… and this campaign's folder, then press Open the chat.";

/** A link to a folder: a junction on Windows, which needs no rights. */
function link(target: string, path: string): void
{
    symlinkSync(target, path, "junction");
}

/** Takes a link away, never what it leads to. */
function unlink(path: string): void
{
    try {
        unlinkSync(path);
    } catch {
        rmdirSync(path);
    }
}

/** What config shows of the settings, before what the campaign still needs. */
function shown(output: string): string
{
    return output.split("\n\n")[0];
}

// The marks around the start lines in a campaign's AGENTS.md.
const startMark = "<!-- rpg: rpg keeps the lines up to the end mark up to date; the player's own instructions go after it. -->";
const endMark = "<!-- rpg: end -->";
// What CLAUDE.md ends with: what Claude Code keeps of the chat as it summarizes it (D-618).
const compactBlock = `${startMark}\n## Compact Instructions\n\n${hostInstructions().compact.trim()}\n${endMark}\n`;

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
});

afterEach(() => removeFolder(folder));

// The doorbell init writes for Claude Code (D-495).
const bell = { type: "command", command: "rpg --listen", asyncRewake: true, timeout: 86_400 };
// The hook that gives the master the last scenes back after Claude Code summarizes the chat (D-618 (4)).
const scenes = { matcher: "compact", hooks: [{ type: "command", command: "rpg --scenes", timeout: 30 }] };
// Antigravity's hooks under the engine's key: the tools approved, and the doorbell (D-578).
const antigravityHooks = {
    PreToolUse: [{ matcher: ".*", hooks: [{ type: "command", command: "rpg --approve", timeout: 10 }] }],
    Stop: [{ type: "command", command: "rpg --listen antigravity", timeout: 86_400 }],
};

// Codex's hook that fences the character agent, before every tool that is not the rpg server's (T-256); on Windows through cmd, as PowerShell may refuse rpg's script.
function codexFence(platform: string): { matcher: string; hooks: { type: string; command: string; timeout: number; }[]; }
{
    return {
        matcher: "^(?:[^m]|m[^c]|mc[^p]|mcp[^_]|mcp_[^_]|mcp__[^r]|mcp__r[^p]|mcp__rp[^g]|mcp__rpg[^_]|mcp__rpg_[^_]|.{0,9}$)",
        hooks: [{ type: "command", command: platform === "win32" ? "cmd /c rpg --approve codex" : "rpg --approve codex", timeout: 60 }],
    };
}

// OpenCode's plugin as the package ships it.
const openCodePlugin = readFileSync(new URL("../plugins/opencode.js", import.meta.url), "utf8");

describe("rpg init", () => {
    it("refuses an empty name, with how to give one, and writes nothing", async () => {
        for (const name of ["", "   "]) {
            const ran = await runCommandLine(["init", "--name", name], context);
            expect(ran.exitCode).toBe(1);
            expect(ran.output).toContain("give the campaign a name, or leave name out for the folder's");
        }

        expect(existsSync(join(folder, "campaign.yaml"))).toBe(false);
    });

    // Windows has no mode to take away; there a folder such as System Volume Information is one.
    it.skipIf(process.platform === "win32")("creates a campaign beside a folder that cannot be read, which it passes over", async () => {
        const locked = join(folder, "chiusa");
        mkdirSync(locked);
        chmodSync(locked, 0o000);

        try {
            expect((await runCommandLine(["init", "--name", "Guadoscuro"], context)).exitCode).toBe(0);
        } finally {
            chmodSync(locked, 0o755);
        }
    });

    it("creates the files and folders of a campaign", async () => {
        const result = await runCommandLine(["init", "--name", "La nebbia di Guadoscuro", "--master"], context);
        expect(result.exitCode).toBe(0);
        expect(result.output).toContain(`Created the campaign "La nebbia di Guadoscuro" in ${folder}.`);
        expect(result.output).toContain(`Still to agree with the player: system (installed: free, fake), language (a code, such as it), ${asked}; ${onward}`);
        // A new campaign starts in setup (MOD-1).
        expect(readFileSync(join(folder, "state.yaml"), "utf8")).toContain("\nmode: setup\n");

        const typeFolders = ["characters", "places", "factions", "quests", "items", "events", "topics", "creatures"].map((type) => `world/${type}`);

        for (const path of ["campaign.yaml", "state.yaml", "log.jsonl", "sessions", "inbox", ...typeFolders]) {
            expect(existsSync(join(folder, path)), path).toBe(true);
        }

        expect(readLogFile(folder)).toEqual([{ id: "id1", at: "2026-10-02T10:00:00.000Z", type: "campaign-created", by: "master", visibility: "public", data: { name: "La nebbia di Guadoscuro" } }]);
    });

    it("names the campaign after its folder and takes the settings it is given", async () => {
        const result = await runCommandLine(["init", "guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice", "--master"], context);
        // What the system adds to the setup is asked after (DAT-10).
        expect(result.output).toContain('veils ("none" is an answer), ruleset (first or second), harshness (gentle or bitter); set each with config.');
        expect(readFileSync(join(folder, "guadoscuro", "campaign.yaml"), "utf8")).toContain("name: guadoscuro\nlanguage: it\nsystem: fake\ndifficulty: normal\nlethality: dice\n");
    });

    it("tells the player how to start playing, and only a master who made it what is still missing (T-185)", async () => {
        const player = makeTempFolder();
        expect((await runCommandLine(["init", "--language", "it"], testContext(player))).output).toBe(`Created the campaign "${basename(player)}" in ${player}.
${playLine}`);
        removeFolder(player);
        const result = await runCommandLine(["init", "--language", "it", "--master"], context);
        expect(result.output).toBe(
            `Created the campaign "${basename(folder)}" in ${folder}.\n${playLine}\n\nFor the master: Still to agree with the player: system (installed: free, fake), ${asked}; ${onward}`,
        );
    });

    it("refuses a campaign inside another one or around another one", async () => {
        mkdirSync(join(folder, "campagne", "vecchia"), { recursive: true });
        writeFileSync(join(folder, "campagne", "vecchia", "campaign.yaml"), "name: Vecchia\n");
        expect((await runCommandLine(["init", "campagne"], context)).output).toContain(`holds the campaign in ${join(folder, "campagne", "vecchia")}`);

        await runCommandLine(["init", "nuova"], context);
        expect((await runCommandLine(["init", "nuova/world/inner"], context)).output).toContain("a campaign cannot hold another one");
    });

    it("given the folder of a campaign, only brings its hosts' files up to date, and keeps its settings (D-578)", async () => {
        const root = join(folder, "nuova");
        await runCommandLine(["init", "nuova", "--language", "it"], context);
        rmSync(join(root, "AGENTS.md"));
        rmSync(join(root, ".opencode"), { recursive: true });
        writeFileSync(join(root, ".mcp.json"), JSON.stringify({ mcpServers: { altro: { command: "altro" } } }));
        const settings = readFileSync(join(root, "campaign.yaml"), "utf8");

        const again = await runCommandLine(["init", "nuova", "--language", "en"], context);
        expect(again).toEqual({ output: `${root} is already a campaign: its files for Claude Code, Codex, Antigravity and OpenCode are up to date.`, exitCode: 0 });
        expect(readFileSync(join(root, "AGENTS.md"), "utf8")).toContain(hostInstructions().start);
        expect(existsSync(join(root, ".opencode", "plugins", "rpg.js"))).toBe(true);
        expect(JSON.parse(readFileSync(join(root, ".mcp.json"), "utf8"))).toEqual({ mcpServers: { altro: { command: "altro" }, rpg: { command: "rpg", args: ["mcp"] } } });
        expect(readFileSync(join(root, "campaign.yaml"), "utf8")).toBe(settings);
    });

    it("refuses to write the hosts' files through a link, and looks only where it writes in their folders (c3.mjs)", async () => {
        const root = join(folder, "linked");
        await runCommandLine(["init", "linked"], context);
        const elsewhere = makeTempFolder();

        try {
            // The character agent's folders too (D-580).
            for (const name of [".opencode", ".agents", join(".codex", "agents"), join(".agents", "agents")]) {
                expect((await runCommandLine(["init", "linked"], context)).exitCode).toBe(0);
                // Codex's role folder is there only once Codex trusts the campaign's fence (T-256).
                rmSync(join(root, name), { recursive: true, force: true });
                link(elsewhere, join(root, name));
                const again = await runCommandLine(["init", "linked"], context);
                expect(again.exitCode).toBe(1);
                expect(again.output).toContain(`${join(root, name)} is a link to somewhere else, and what the engine writes there would leave the campaign`);
                refreshHostFiles(root, hostInstructions(), "linux");
                expect(readdirSync(elsewhere)).toEqual([]);
                unlink(join(root, name));
            }

            // A link of the player's own deeper in a host's folder, as shared skills, is theirs: the campaign plays on.
            await runCommandLine(["init", "linked"], context);
            mkdirSync(join(root, ".agents", "skills"));
            link(elsewhere, join(root, ".agents", "skills", "mine"));
            expect((await runCommandLine(["status"], testContext(root))).exitCode).toBe(0);
            expect((await runCommandLine(["init", "linked"], context)).exitCode).toBe(0);
            unlink(join(root, ".agents", "skills", "mine"));
        } finally {
            removeFolder(elsewhere);
        }
    });

    it("says how to fix a .mcp.json that holds no servers, in a campaign that exists (c1.mjs)", async () => {
        const root = join(folder, "rotta");
        await runCommandLine(["init", "rotta"], context);

        for (const text of ["null", "[]", '{ "mcpServers": 3 }', "{ rotto"]) {
            writeFileSync(join(root, ".mcp.json"), text);
            const again = await runCommandLine(["init", "rotta"], context);
            expect(again.exitCode).toBe(1);
            expect(again.output).toContain(`${join(root, ".mcp.json")} is not`);
            expect(again.output).toContain("Fix it or remove it by hand, then run rpg init in this folder again.");
        }
    });
    it("adds the rpg server to Antigravity's own servers in the player's home, when Antigravity is installed, beside the player's (D-578)", async () => {
        const home = makeTempFolder();
        const servers = join(home, ".gemini", "config", "mcp_config.json");

        try {
            // Not installed: nothing written.
            await runCommandLine(["init", "senza"], { ...context, userHome: home });
            expect(existsSync(servers)).toBe(false);

            // Installed, with an empty file: the rpg server alone, never with a backslash.
            mkdirSync(join(home, ".gemini", "antigravity-cli"), { recursive: true });
            mkdirSync(join(home, ".gemini", "config"), { recursive: true });
            writeFileSync(servers, "");
            await runCommandLine(["init", "con"], { ...context, userHome: home, platform: "win32" });
            expect(readFileSync(servers, "utf8")).toBe(`${JSON.stringify({ mcpServers: { rpg: { command: "cmd", args: ["/c", "rpg", "mcp"] } } }, null, 2)}\n`);
            expect(readFileSync(servers, "utf8")).not.toContain("\\");

            // The player's servers, and what they set on rpg, stay (c1.mjs).
            writeFileSync(servers, JSON.stringify({ theme: "dark", mcpServers: { altro: { command: "altro" }, rpg: { command: "vecchio", env: { A: "1" }, disabled: true, disabledTools: ["roll"] } } }));
            expect(refreshUserHostFiles(home, "linux")).toBeUndefined();
            expect(JSON.parse(readFileSync(servers, "utf8"))).toEqual({
                theme: "dark",
                mcpServers: { altro: { command: "altro" }, rpg: { command: "rpg", env: { A: "1" }, disabled: true, disabledTools: ["roll"], args: ["mcp"] } },
            });

            // A file that cannot be read, or a folder in its place, stays as it is, and init says so, the campaign's own files written all the same.
            for (const [broken, said] of [["{ rotto", "is not valid JSON"], ["[]", "is not valid JSON"]]) {
                writeFileSync(servers, broken);
                const again = await runCommandLine(["init", "con"], { ...context, userHome: home });
                expect(again.exitCode).toBe(0);
                expect(again.output).toBe(
                    `${
                        join(folder, "con")
                    } is already a campaign: its files for Claude Code, Codex, Antigravity and OpenCode in this folder are up to date.\n${servers} ${said}, so Antigravity's app cannot be set up for the game. Fix it or remove it by hand, then run rpg init in the campaign again.`,
                );
                expect(readFileSync(servers, "utf8")).toBe(broken);
            }

            rmSync(servers);
            mkdirSync(servers);
            expect(refreshUserHostFiles(home, "linux")).toBe(`${servers} is a folder, not Antigravity's settings, so its app cannot be set up for the game: take it away, then run rpg init in the campaign again.`);
            rmSync(servers, { recursive: true });

            // The app alone, without the command line, is Antigravity installed.
            rmSync(join(home, ".gemini", "antigravity-cli"), { recursive: true });
            mkdirSync(join(home, ".gemini", "antigravity"));
            expect(refreshUserHostFiles(home, "linux")).toBeUndefined();
            expect(JSON.parse(readFileSync(servers, "utf8"))).toEqual({ mcpServers: { rpg: { command: "rpg", args: ["mcp"] } } });
        } finally {
            removeFolder(home);
        }
    });

    it("writes the .mcp.json through which an AI host finds the tools, in the form each system needs", async () => {
        await runCommandLine(["init", "linux"], context);
        expect(JSON.parse(readFileSync(join(folder, "linux", ".mcp.json"), "utf8"))).toEqual({ mcpServers: { rpg: { command: "rpg", args: ["mcp"] } } });

        await runCommandLine(["init", "windows"], { ...testContext(folder), platform: "win32" });
        expect(JSON.parse(readFileSync(join(folder, "windows", ".mcp.json"), "utf8"))).toEqual({ mcpServers: { rpg: { command: "cmd", args: ["/c", "rpg", "mcp"] } } });
    });

    it("keeps the other servers of an existing .mcp.json, and refuses a broken one before creating anything", async () => {
        mkdirSync(join(folder, "con-altri"));
        writeFileSync(join(folder, "con-altri", ".mcp.json"), JSON.stringify({ mcpServers: { altro: { command: "altro" } } }));
        await runCommandLine(["init", "con-altri"], context);
        expect(JSON.parse(readFileSync(join(folder, "con-altri", ".mcp.json"), "utf8")).mcpServers).toEqual({ altro: { command: "altro" }, rpg: { command: "rpg", args: ["mcp"] } });

        mkdirSync(join(folder, "rotto"));
        writeFileSync(join(folder, "rotto", ".mcp.json"), "{ non è json");
        expect((await runCommandLine(["init", "rotto"], context)).output).toContain(".mcp.json is not valid JSON");
        expect(existsSync(join(folder, "rotto", "campaign.yaml"))).toBe(false);
    });

    it("writes the files that send an AI host to the start lines and the rpg server, with the hosts' memories off (D-97, D-242, D-362, D-412)", async () => {
        await runCommandLine(["init", "nuova"], context);
        expect(readFileSync(join(folder, "nuova", "AGENTS.md"), "utf8")).toBe(`${startMark}\n${startInstructions()}\n${endMark}\n`);
        expect(readFileSync(join(folder, "nuova", "CLAUDE.md"), "utf8")).toBe(`@AGENTS.md\n\n${compactBlock}`);
        // Claude Code: no auto memory, and the rpg server approved with its tools allowed, so the first chat asks nothing of them.
        expect(JSON.parse(readFileSync(join(folder, "nuova", ".claude", "settings.json"), "utf8"))).toEqual({
            autoMemoryEnabled: false,
            enabledMcpjsonServers: ["rpg"],
            permissions: { allow: ["mcp__rpg"] },
            // The character agent answers within the master's turn (D-490).
            env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" },
            // The doorbell of the player's sentences on the dashboard (D-495), and the last scenes after a summary (D-618 (4)).
            hooks: { Stop: [{ hooks: [bell] }], SessionStart: [scenes] },
        });
        // Codex: the rpg server, waiting for the player's click, its memories off and the master's reasoning hidden; nothing for Gemini CLI, no longer set up (D-493).
        const rpg = context.platform === "win32" ? { command: "cmd", args: ["/c", "rpg", "mcp"] } : { command: "rpg", args: ["mcp"] };
        expect(readFileSync(join(folder, "nuova", ".codex", "config.toml"), "utf8")).toBe(
            `hide_agent_reasoning = true\n\n[mcp_servers.rpg]\ncommand = "${rpg.command}"\nargs = [${
                rpg.args.map((arg) => `"${arg}"`).join(", ")
            }]\ntool_timeout_sec = 1800\ndefault_tools_approval_mode = "approve"\nenv_vars = ["CODEX_HOME", "RPG_TABLE_MASTER", "SSH_AUTH_SOCK", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy"]\n\n[memories]\ngenerate_memories = false\nuse_memories = false\n`,
        );
        expect(JSON.parse(readFileSync(join(folder, "nuova", ".codex", "hooks.json"), "utf8"))).toEqual({ hooks: { PreToolUse: [codexFence(context.platform)] } });
        expect(existsSync(join(folder, "nuova", ".gemini"))).toBe(false);
        // Antigravity: the rpg server, the hook that lets its tools run without asking, and the doorbell.
        expect(JSON.parse(readFileSync(join(folder, "nuova", ".agents", "mcp_config.json"), "utf8"))).toEqual({ mcpServers: { rpg } });
        expect(JSON.parse(readFileSync(join(folder, "nuova", ".agents", "hooks.json"), "utf8"))).toEqual({ rpg: antigravityHooks });
        // OpenCode: the rpg server in its format, and the plugin that runs the doorbell (D-578).
        // OpenCode's agent writes and edits no file by itself: the master writes the campaign through the rpg tools (D-362).
        expect(JSON.parse(readFileSync(join(folder, "nuova", "opencode.json"), "utf8"))).toEqual({ permission: { edit: "deny", shell: "ask" }, mcp: { servers: { rpg: { type: "local", command: [rpg.command, ...rpg.args] } } } });
        expect(readFileSync(join(folder, "nuova", ".opencode", "plugins", "rpg.js"), "utf8")).toBe(openCodePlugin);
    });

    it("fences Codex's character agent with a hook beside the player's own, which Codex's settings trust where Codex keeps its home, for an adventure being written (T-256)", async () => {
        const home = makeTempFolder();
        const codexHome = join(home, ".codex");
        const config = join(codexHome, "config.toml");
        // The folder as it is on disk, which has one form to trust: a temporary folder is reached through a link on macOS, and by a short name on Windows.
        const onDisk = realpathSync.native(folder);
        const root = join(onDisk, "codex");
        const hooksPath = join(root, ".codex", "hooks.json");
        const header = `[hooks.state.'${hooksPath}:pre_tool_use:1:0']`;
        const trusted = `trusted_hash = "${codexHookHash(codexFence(context.platform))}"`;
        const init = (): Promise<{ output: string; exitCode: number; }> => runCommandLine(["init", "codex", "--kind", "writing"], { ...context, folder: onDisk, userHome: home, codexHome, home: join(home, "rpg") });

        try {
            // Without Codex's home, nothing is written there, and Codex's character agent does not count: it would have every tool of the chat.
            await init();
            expect(existsSync(codexHome)).toBe(false);
            const agents = (): Record<string, boolean> => hasCharacterAgent(root, context.platform, codexHome);
            expect(agents()).toMatchObject({ claudeCode: true, codex: false });

            // The player's hook stays first, the engine's goes after it, and Codex's settings trust it under the key Codex gives it.
            const own = { matcher: "Bash", hooks: [{ type: "command", command: "mio" }] };
            writeFileSync(hooksPath, JSON.stringify({ hooks: { PreToolUse: [own], Stop: [] } }));
            mkdirSync(codexHome);
            writeFileSync(config, 'model = "gpt-5"\n');
            // As the first chat after an update finds it: the fence not yet in its place, nor trusted.
            expect(agents().codex).toBe(false);
            expect((await init()).exitCode).toBe(0);
            expect(JSON.parse(readFileSync(hooksPath, "utf8"))).toEqual({ hooks: { PreToolUse: [own, codexFence(context.platform)], Stop: [] } });
            expect(readFileSync(config, "utf8")).toBe(`model = "gpt-5"\n\n${header}\n${trusted}\n`);
            expect(agents().codex).toBe(true);
            // Nor with a fence of another engine, whose hash Codex's settings do not hold, nor without the agent's role.
            writeFileSync(hooksPath, JSON.stringify({ hooks: { PreToolUse: [own, { ...codexFence(context.platform), matcher: ".*" }] } }));
            expect(agents().codex).toBe(false);
            await init();
            rmSync(join(root, ".codex", "agents", "rpg-character.toml"));
            expect(agents().codex).toBe(false);
            await init();
            expect(agents().codex).toBe(true);

            // A trust of an older hook is replaced in its place, and nothing changes once it is right.
            writeFileSync(config, `model = "gpt-5"\n\n${header}\ntrusted_hash = "sha256:old"\n\n[altro]\nx = 1\n`);
            await init();
            expect(readFileSync(config, "utf8")).toBe(`model = "gpt-5"\n\n${header}\n${trusted}\n\n[altro]\nx = 1\n`);
            await init();
            expect(readFileSync(config, "utf8")).toBe(`model = "gpt-5"\n\n${header}\n${trusted}\n\n[altro]\nx = 1\n`);

            // Hooks' state held another way stays as it is, which a second table would break, and init says what to do.
            writeFileSync(config, "[hooks]\nstate = {}\n");
            expect((await init()).output).toContain(`${config} holds the state of Codex's hooks in a form rpg does not change, so the game's hook in Codex is not trusted: trust it in Codex's /hooks screen.`);
            expect(readFileSync(config, "utf8")).toBe("[hooks]\nstate = {}\n");

            // A quoted key of the hash is replaced, never doubled; a multi-line string in the table is refused, as it may hide a header.
            writeFileSync(config, `${header}\n'trusted_hash' = "sha256:old"\n`);
            await init();
            expect(readFileSync(config, "utf8")).toBe(`${header}\n${trusted}\n`);
            const multiLine = `${header}\nnote = """\n[not a table]\n"""\ntrusted_hash = "sha256:old"\n`;
            writeFileSync(config, multiLine);
            expect((await init()).output).toContain("in a form rpg does not change");
            expect(readFileSync(config, "utf8")).toBe(multiLine);

            // A state of another table, and a header in a comment, are no state of the hooks.
            writeFileSync(config, `[tui]\nstate = "x"\n# ${header}\n`);
            await init();
            expect(readFileSync(config, "utf8")).toBe(`[tui]\nstate = "x"\n# ${header}\n\n${header}\n${trusted}\n`);

            // A link, as of the player's dotfiles, stays as it is, and init says what to do.
            const target = join(home, "dotfiles.toml");
            writeFileSync(target, "");
            rmSync(config);
            // A hard link, which Windows makes without rights, as a link to a file does not.
            linkSync(target, config);
            expect((await init()).output).toContain(`${config} is a link to a file somewhere else, which rpg does not write, so the game's hook in Codex is not trusted: trust it in Codex's /hooks screen.`);
            expect(readFileSync(target, "utf8")).toBe("");
        } finally {
            removeFolder(home);
        }
    });

    it("trusts Codex's fence under the folder as it was found and as it is on disk, when it is reached through a link (T-256)", async () => {
        const home = makeTempFolder();
        const codexHome = join(home, ".codex");
        const link = join(home, "link");
        mkdirSync(codexHome);
        // A junction on Windows, which asks for no rights; a link to the folder elsewhere.
        symlinkSync(folder, link, "junction");

        try {
            await runCommandLine(["init", "forme", "--kind", "writing"], { ...context, folder: link, userHome: home, codexHome, home: join(home, "rpg") });
            const text = readFileSync(join(codexHome, "config.toml"), "utf8");
            const key = (form: string): string => `[hooks.state.'${join(form, "forme", ".codex", "hooks.json")}:pre_tool_use:0:0']`;
            expect(text).toContain(key(link));
            expect(text).toContain(key(realpathSync.native(folder)));
            expect(hasCharacterAgent(join(link, "forme"), context.platform, codexHome).codex).toBe(true);
        } finally {
            removeFolder(home);
        }
    });

    it.runIf(process.platform === "win32")("trusts Codex's fence under the folder's every form Codex keys it by, its drive's letter in either case (T-256)", async () => {
        const home = makeTempFolder();
        const codexHome = join(home, ".codex");
        const config = join(codexHome, "config.toml");
        const root = join(folder, "forme");
        mkdirSync(codexHome);
        const windows = { ...context, platform: "win32", userHome: home, codexHome, home: join(home, "rpg") };

        try {
            await runCommandLine(["init", "forme", "--kind", "writing"], windows);
            const text = readFileSync(config, "utf8");
            const key = (form: string): string => `[hooks.state.'${join(form, ".codex", "hooks.json")}:pre_tool_use:0:0']`;
            const upper = root[0].toUpperCase() + root.slice(1);
            const lower = root[0].toLowerCase() + root.slice(1);
            expect(text).toContain(key(upper));
            expect(text).toContain(key(lower));
            expect(hasCharacterAgent(root, "win32", codexHome).codex).toBe(true);
            // A form no longer trusted, as after the player took it away in Codex, leaves the agent out until rpg trusts it again.
            writeFileSync(config, text.replace(key(lower), "[altro]"));
            expect(hasCharacterAgent(root, "win32", codexHome).codex).toBe(false);
        } finally {
            removeFolder(home);
        }
    });

    it("writes nothing in Codex's settings for a campaign to play, whose table trusts the fence for its own Codex, which keeps the character agent (T-532)", async () => {
        const home = makeTempFolder();
        const codexHome = join(home, ".codex");
        const config = join(codexHome, "config.toml");
        const root = join(folder, "partita");
        const role = join(root, ".codex", "agents", "rpg-character.toml");
        const codex = { codexHome, home: join(home, "rpg") };
        mkdirSync(codexHome);
        // An older engine's trust stays as the player has it: rpg never cleans their file.
        const older = `model = "gpt-5"\n\n[hooks.state.'${join(root, ".codex", "hooks.json")}:pre_tool_use:0:0']\ntrusted_hash = "sha256:old"\n`;
        writeFileSync(config, older);

        try {
            await runCommandLine(["init", "partita"], { ...context, userHome: home, ...codex });
            expect(readFileSync(config, "utf8")).toBe(older);
            expect(existsSync(join(codex.home, "codex", "trusted.json"))).toBe(false);
            expect(existsSync(role)).toBe(true);
            expect(hasCharacterAgent(root, context.platform, codexHome).codex).toBe(true);
            expect(refreshUserHostFiles(home, context.platform, { root, codex, character: "character" })).toBeUndefined();
            expect(readFileSync(config, "utf8")).toBe(older);

            // The table's chat had the trust from its start, under the folder in any form and in one inside it: the role stays, nothing is written.
            expect(codexChatStarts(root, context.platform, codex, "codex")).toBe(true);
            expect(codexChatFenced(root, context.platform, codex, root, 0)).toBe(true);
            expect(codexChatFenced(root, context.platform, codex, join(root, "world"), 0)).toBe(true);
            expect(existsSync(role)).toBe(true);
            expect(readFileSync(config, "utf8")).toBe(older);
            expect(codexFenceTrust(root, context.platform)).toMatchObject({ [`${join(root, ".codex", "hooks.json")}:pre_tool_use:0:0`]: codexHookHash(codexFence(context.platform)) });

            // A fence of another engine is no fence the table trusts: the agent does not count, and a chat of Codex starts without it.
            writeFileSync(join(root, ".codex", "hooks.json"), JSON.stringify({ hooks: { PreToolUse: [{ ...codexFence(context.platform), matcher: ".*" }] } }));
            expect(hasCharacterAgent(root, context.platform, codexHome).codex).toBe(false);
            expect(codexChatStarts(root, context.platform, codex, "codex")).toBe(false);
            releaseUnfenced(codex.home, root);
            expect(readFileSync(config, "utf8")).toBe(older);
        } finally {
            removeFolder(home);
        }
    });

    it("looks at Codex's fence under the folder a chat of Codex was given, and takes the role away where Codex skips it there (T-256)", async () => {
        const home = makeTempFolder();
        const codexHome = join(home, ".codex");
        const root = join(folder, "Maiuscole");
        const role = join(root, ".codex", "agents", "rpg-character.toml");
        const codex = { codexHome, home: join(home, "rpg") };

        const later = async (): Promise<number> => {
            await new Promise((resolve) => setTimeout(resolve, 5));
            return Date.now();
        };

        mkdirSync(codexHome);
        await runCommandLine(["init", "Maiuscole", "--kind", "writing"], { ...context, userHome: home, ...codex });

        try {
            expect(existsSync(role)).toBe(true);
            // The folder as found is trusted, and so is a folder inside it, written the same way, by a chat born after the trust.
            const born = await later();
            expect(codexChatFenced(root, context.platform, codex, root, born)).toBe(true);
            expect(codexChatFenced(root, context.platform, codex, join(root, "world"), born)).toBe(true);
            expect(existsSync(role)).toBe(true);
            // A chat born before rpg trusted the fence, as the first after an update, started without it.
            expect(codexChatFenced(root, context.platform, codex, root, born - 60_000)).toBe(false);
            expect(existsSync(role)).toBe(false);
            // Its process keeps the role away while it lives, whatever refreshes the campaign's files; once it ends, the role comes back.
            refreshHostFiles(root, hostInstructions(), context.platform, codex);
            expect(existsSync(role)).toBe(false);
            rmSync(join(codex.home, "codex", "unfenced"), { recursive: true, force: true });
            refreshHostFiles(root, hostInstructions(), context.platform, codex);
            expect(existsSync(role)).toBe(true);

            // Written with other capitals, as a player may type it, where they matter for Codex alone: the role goes for this chat, the trust comes for the
            // next, never for this one, which Codex started without it.
            if (process.platform !== "linux") {
                const other = root.replace("Maiuscole", "MAIUSCOLE");
                const first = await later();
                expect(codexChatFenced(root, context.platform, codex, other, first)).toBe(false);
                expect(existsSync(role)).toBe(false);
                expect(readFileSync(join(codexHome, "config.toml"), "utf8")).toContain(`[hooks.state.'${join(other, ".codex", "hooks.json")}:pre_tool_use:0:0']`);
                expect(codexChatFenced(root, context.platform, codex, other, first)).toBe(false);
                expect(codexChatFenced(root, context.platform, codex, other, await later())).toBe(true);
                rmSync(join(codex.home, "codex", "unfenced"), { recursive: true, force: true });
            }

            // The campaign reached through a junction is the campaign: its trust is looked at under that form, which the chat after finds trusted.
            if (process.platform === "win32") {
                const junction = join(home, "giunzione");
                symlinkSync(root, junction, "junction");
                expect(codexChatFenced(root, context.platform, codex, junction, await later())).toBe(false);
                expect(readFileSync(join(codexHome, "config.toml"), "utf8")).toContain(`[hooks.state.'${join(junction, ".codex", "hooks.json")}:pre_tool_use:0:0']`);
                expect(codexChatFenced(root, context.platform, codex, join(junction, "world"), await later())).toBe(true);
                releaseUnfenced(codex.home, root);
            }

            // A chat in a folder that is the campaign's by no form rpg can tell has a trust rpg does not know: the role goes while it lives.
            refreshHostFiles(root, hostInstructions(), context.platform, codex);
            expect(existsSync(role)).toBe(true);
            expect(codexChatFenced(root, context.platform, codex, home, await later())).toBe(false);
            expect(existsSync(role)).toBe(false);
            // Once its chat leaves, as at a table that goes on, the role comes back.
            releaseUnfenced(codex.home, root);
            refreshHostFiles(root, hostInstructions(), context.platform, codex);
            expect(existsSync(role)).toBe(true);
        } finally {
            removeFolder(home);
        }
    });

    it("counts a chat of Codex without the fence open while its process lives and renews its mark, never by a mark left long ago (T-256)", () => {
        const home = makeTempFolder();
        const root = join(folder, "segni");
        const role = join(root, ".codex", "agents", "rpg-character.toml");

        try {
            holdUnfenced(home, root, role);
            expect(unfencedChatOpen(home, root)).toBe(true);
            expect(unfencedChatOpen(home, join(folder, "altra"))).toBe(false);
            // A mark not renewed for long, as of a process Codex ended from outside whose number Windows gave another, counts no longer, and goes.
            const mark = join(home, "codex", "unfenced", readdirSync(join(home, "codex", "unfenced"))[0]);
            const old = new Date(Date.now() - 11 * 60 * 1000);
            utimesSync(mark, old, old);
            expect(unfencedChatOpen(home, root)).toBe(false);
            expect(existsSync(mark)).toBe(false);
        } finally {
            releaseUnfenced(home, root);
            removeFolder(home);
        }
    });

    it("renews the mark of a chat of Codex without the fence while its process lives, taking the role away again each time, until the chat leaves (T-256)", () => {
        const home = makeTempFolder();
        const root = join(folder, "rinnovo");
        const role = join(home, "rpg-character.toml");
        vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });

        try {
            holdUnfenced(home, root, role);
            const mark = join(home, "codex", "unfenced", readdirSync(join(home, "codex", "unfenced"))[0]);
            const old = new Date(Date.now() - 11 * 60 * 1000);
            utimesSync(mark, old, old);
            writeFileSync(role, "");
            vi.advanceTimersByTime(2 * 60 * 1000);
            expect(unfencedChatOpen(home, root)).toBe(true);
            expect(existsSync(role)).toBe(false);
            releaseUnfenced(home, root);
            writeFileSync(role, "");
            vi.advanceTimersByTime(4 * 60 * 1000);
            expect([existsSync(mark), existsSync(role)]).toEqual([false, true]);
        } finally {
            vi.useRealTimers();
            releaseUnfenced(home, root);
            removeFolder(home);
        }
    });

    it("never writes Codex's role through a .codex of the campaign that is a link to somewhere else (T-256)", async () => {
        const home = makeTempFolder();
        const codex = { codexHome: join(home, ".codex"), home: join(home, "rpg") };
        const root = join(folder, "collegata");
        const outside = join(home, "fuori");
        mkdirSync(codex.codexHome);
        await runCommandLine(["init", "collegata"], { ...context, userHome: home, ...codex });
        mkdirSync(outside);
        rmSync(join(root, ".codex"), { recursive: true, force: true });
        symlinkSync(outside, join(root, ".codex"), "junction");

        try {
            const problem = refreshUserHostFiles(home, context.platform, { root, codex, character: hostInstructions().character });
            expect(problem).toBeDefined();
            expect(existsSync(join(outside, "agents"))).toBe(false);
        } finally {
            unlinkSync(join(root, ".codex"));
            removeFolder(home);
        }
    });

    it("works out Codex's hash of a hook as Codex does, and lets the rpg server's tools pass the fence (T-256)", () => {
        // The hash Codex 0.172's hooks/list gave for this hook.
        const listed = { matcher: ".*", hooks: [{ type: "command", command: "node F:/sviluppo/runs/rpg-engine/2026-11-28/elena-t256/deny-hook.mjs", timeout: 10 }] };
        expect(codexHookHash(listed)).toBe("sha256:ad3dc2cd145b08b6917dc7cf4503559f2ff3472d7e8b85a6e66e0b0e98f01641");
        const fenced = new RegExp(codexFence("linux").matcher);

        for (const tool of ["exec", "apply_patch", "view_image", "read_mcp_resource", "mcp__node_repl__js", "mcp__rpgx__read", "mcp__rpg_x", "mcp", "m"]) {
            expect(fenced.test(tool), tool).toBe(true);
        }

        for (const tool of ["mcp__rpg__view", "mcp__rpg__write", "mcp__rpg__"]) {
            expect(fenced.test(tool), tool).toBe(false);
        }
    });

    it("keeps the player's own servers and hooks of Antigravity, and their rpg server, and writes the engine's hooks again (D-578)", async () => {
        mkdirSync(join(folder, "mia", ".agents"), { recursive: true });
        writeFileSync(join(folder, "mia", ".agents", "mcp_config.json"), '{ "mcpServers": { "mappe": { "command": "mappe" } } }');
        writeFileSync(join(folder, "mia", ".agents", "hooks.json"), '{ "rpg": { "Stop": [] }, "mio": { "PreToolUse": [] } }');
        await runCommandLine(["init", "mia"], context);
        const servers = JSON.parse(readFileSync(join(folder, "mia", ".agents", "mcp_config.json"), "utf8")).mcpServers;
        expect(Object.keys(servers)).toEqual(["mappe", "rpg"]);
        expect(JSON.parse(readFileSync(join(folder, "mia", ".agents", "hooks.json"), "utf8"))).toEqual({ rpg: antigravityHooks, mio: { PreToolUse: [] } });
    });

    it("adds to Codex's rpg server of a campaign made before the table the variables it lacks, keeping the player's own and the rest of the file", async () => {
        await runCommandLine(["init", "prima"], context);
        const root = join(folder, "prima");
        const config = join(root, ".codex", "config.toml");
        const table = codexServerEnvironment;
        const old = (envVars: string) => `hide_agent_reasoning = true\n\n[mcp_servers.rpg]\ncommand = "rpg"\nargs = ["mcp"]\n${envVars}\n\n[memories]\ngenerate_memories = false\nuse_memories = false\n\n[mio]\nchiave = 1\n`;

        writeFileSync(config, old('env_vars = ["CODEX_HOME", "MIA"]'));
        refreshHostFiles(root, hostInstructions(), "linux");
        expect(readFileSync(config, "utf8")).toBe(old(`env_vars = ["CODEX_HOME", "MIA", ${table.replace('"CODEX_HOME", ', "")}]`));

        // A table with no env_vars gets the whole list after its last key.
        writeFileSync(config, old("tool_timeout_sec = 1800"));
        refreshHostFiles(root, hostInstructions(), "linux");
        expect(readFileSync(config, "utf8")).toBe(old(`tool_timeout_sec = 1800\nenv_vars = [${table}]`));
        expect(hostFileChanges(root, hostInstructions(), "linux")).toEqual([]);

        // An env_vars written over several lines is the player's, and stays as it is.
        const several = old('env_vars = [\n  "CODEX_HOME",\n]');
        writeFileSync(config, several);
        refreshHostFiles(root, hostInstructions(), "linux");
        expect(readFileSync(config, "utf8")).toBe(several);
    });

    it("writes the rpg server again where it names a file that is gone, in .mcp.json, Antigravity's and Codex's, keeping one that starts (D-596)", async () => {
        await runCommandLine(["init", "spostata"], context);
        const root = join(folder, "spostata");
        const gone = join(folder, "sparita", "dist", "cli", "cli.js").replaceAll("\\", "/");
        const there = join(root, "campaign.yaml").replaceAll("\\", "/");
        const claude = join(root, ".mcp.json");
        const antigravity = join(root, ".agents", "mcp_config.json");
        const codex = join(root, ".codex", "config.toml");
        const servers = (rpg: object) => JSON.stringify({ mcpServers: { mappe: { command: "mappe" }, rpg } });
        const codexText = (command: string, args: string) =>
            `hide_agent_reasoning = true\n\n[mcp_servers.rpg]\ncommand = ${command}\nargs = ${args}\nenv_vars = [${codexServerEnvironment}]\n\n[memories]\ngenerate_memories = false\nuse_memories = false\n`;

        writeFileSync(claude, servers({ command: "node", args: [gone, "mcp"], env: { MIO: "1" } }));
        writeFileSync(antigravity, servers({ command: "node", args: [gone, "mcp"] }));
        writeFileSync(codex, codexText('"node"', `["${gone}", "mcp"]`));
        refreshHostFiles(root, hostInstructions(), "linux");
        expect(JSON.parse(readFileSync(claude, "utf8")).mcpServers).toEqual({ mappe: { command: "mappe" }, rpg: { command: "rpg", args: ["mcp"], env: { MIO: "1" } } });
        expect(JSON.parse(readFileSync(antigravity, "utf8")).mcpServers).toEqual({ mappe: { command: "mappe" }, rpg: { command: "rpg", args: ["mcp"] } });
        expect(readFileSync(codex, "utf8")).toBe(codexText('"rpg"', '["mcp"]'));

        // One that names files that are there is the player's, and stays: "/c" is cmd's switch, no path.
        writeFileSync(claude, servers({ command: "node", args: [there, "mcp"] }));
        writeFileSync(antigravity, servers({ command: "cmd", args: ["/c", "rpg", "mcp"] }));
        writeFileSync(codex, codexText('"node"', `["${there}", "mcp"]`));
        expect(hostFileChanges(root, hostInstructions(), "linux")).toEqual([]);
    });

    it("gives a campaign made before the doorbell of Antigravity and OpenCode as the MCP server starts, and keeps OpenCode's other settings (D-578)", async () => {
        await runCommandLine(["init", "vecchia"], context);
        const root = join(folder, "vecchia");
        const hooks = join(root, ".agents", "hooks.json");
        const plugin = join(root, ".opencode", "plugins", "rpg.js");
        writeFileSync(hooks, JSON.stringify({ rpg: { PreToolUse: antigravityHooks.PreToolUse }, mio: { Stop: [] } }));
        writeFileSync(plugin, "// an older plugin\n");
        const own = {
            model: "ollama/gpt-oss:20b",
            permission: { bash: "ask" },
            mcp: { servers: { mappe: { type: "local", command: ["mappe"] }, rpg: { command: ["old"], environment: { RPG_HOME: "D:/runs" }, enabled: false, timeout: 9000 } } },
        };
        writeFileSync(join(root, "opencode.json"), JSON.stringify(own));

        refreshHostFiles(root, hostInstructions(), "linux");
        expect(JSON.parse(readFileSync(hooks, "utf8"))).toEqual({ rpg: antigravityHooks, mio: { Stop: [] } });
        expect(readFileSync(plugin, "utf8")).toBe(openCodePlugin);
        expect(JSON.parse(readFileSync(join(root, "opencode.json"), "utf8"))).toEqual({
            model: "ollama/gpt-oss:20b",
            permission: { edit: "deny", shell: "ask", bash: "ask" },
            mcp: { servers: { mappe: own.mcp.servers.mappe, rpg: { type: "local", command: ["rpg", "mcp"], environment: { RPG_HOME: "D:/runs" }, enabled: false, timeout: 9000 } } },
        });

        // A permission the player set on editing, or on every tool at once, stays theirs.
        for (const permission of [{ edit: "allow" }, "ask"]) {
            writeFileSync(join(root, "opencode.json"), JSON.stringify({ permission }));
            refreshHostFiles(root, hostInstructions(), "linux");
            expect(JSON.parse(readFileSync(join(root, "opencode.json"), "utf8")).permission).toEqual(typeof permission === "string" ? permission : { shell: "ask", ...permission });
        }

        // Once up to date, nothing is written again.
        expect(hostFileChanges(root, hostInstructions(), "linux")).toEqual([]);
    });

    it("gives a CLAUDE.md with Windows line ends what Claude Code keeps of a summary in the same line ends, once (D-618)", async () => {
        await runCommandLine(["init", "finestre"], context);
        const root = join(folder, "finestre");
        const claude = join(root, "CLAUDE.md");
        writeFileSync(claude, "@AGENTS.md\r\nNiente spoiler.\r\n");
        refreshHostFiles(root, hostInstructions(), "linux");
        expect(readFileSync(claude, "utf8")).toBe(`@AGENTS.md\nNiente spoiler.\n\n${compactBlock}`.replace(/\n/g, "\r\n"));
        expect(hostFileChanges(root, hostInstructions(), "linux")).toEqual([]);
    });

    it("keeps what the player wrote in Codex's settings, and adds only what is missing (D-362)", async () => {
        mkdirSync(join(folder, "mia", ".codex"), { recursive: true });
        writeFileSync(join(folder, "mia", ".codex", "config.toml"), 'model = "gpt-5"\n\n[mcp_servers.rpg]\ncommand = "rpg-dev"\n');
        await runCommandLine(["init", "mia"], context);
        expect(readFileSync(join(folder, "mia", ".codex", "config.toml"), "utf8")).toBe(
            `hide_agent_reasoning = true\nmodel = "gpt-5"\n\n[mcp_servers.rpg]\ncommand = "rpg-dev"\nenv_vars = [${codexServerEnvironment}]\n\n[memories]\ngenerate_memories = false\nuse_memories = false\n`,
        );

        // Gemini CLI's settings of an older campaign stay as they are, broken ones too (D-493).
        mkdirSync(join(folder, "vecchia", ".gemini"), { recursive: true });
        writeFileSync(join(folder, "vecchia", ".gemini", "settings.json"), "{ non è json");
        await runCommandLine(["init", "vecchia"], context);
        expect(existsSync(join(folder, "vecchia", "campaign.yaml"))).toBe(true);
        expect(readFileSync(join(folder, "vecchia", ".gemini", "settings.json"), "utf8")).toBe("{ non è json");

        mkdirSync(join(folder, "scelta", ".codex"), { recursive: true });
        writeFileSync(join(folder, "scelta", ".codex", "config.toml"), "[memories]\nuse_memories = true\n");
        await runCommandLine(["init", "scelta"], context);
        expect(readFileSync(join(folder, "scelta", ".codex", "config.toml"), "utf8")).toMatch(/^hide_agent_reasoning = true\n\n\[memories\]\nuse_memories = true\n\n\[mcp_servers\.rpg\]\n/);

        // The player's own choice to see the master's reasoning stays (T-176).
        mkdirSync(join(folder, "vista", ".codex"), { recursive: true });
        writeFileSync(join(folder, "vista", ".codex", "config.toml"), "hide_agent_reasoning = false\n");
        await runCommandLine(["init", "vista"], context);
        expect(readFileSync(join(folder, "vista", ".codex", "config.toml"), "utf8")).toMatch(/^hide_agent_reasoning = false\n\n\[mcp_servers\.rpg\]/);
    });

    it("keeps what the folder had: its own AGENTS.md after the start lines, CLAUDE.md after the import, Claude Code's other settings and the player's choices", async () => {
        mkdirSync(join(folder, "mia", ".claude"), { recursive: true });
        writeFileSync(join(folder, "mia", "AGENTS.md"), "Parla come un bardo.\r\n");
        writeFileSync(join(folder, "mia", "CLAUDE.md"), "Niente spoiler.\n");
        writeFileSync(join(folder, "mia", ".claude", "settings.json"), '\uFEFF{ "model": "opus" }');
        await runCommandLine(["init", "mia"], context);
        expect(readFileSync(join(folder, "mia", "AGENTS.md"), "utf8")).toBe(`${startMark}\n${startInstructions()}\n${endMark}\n\nParla come un bardo.\n`.replace(/\n/g, "\r\n"));
        expect(readFileSync(join(folder, "mia", "CLAUDE.md"), "utf8")).toBe(`@AGENTS.md\nNiente spoiler.\n\n${compactBlock}`);
        expect(JSON.parse(readFileSync(join(folder, "mia", ".claude", "settings.json"), "utf8"))).toEqual({
            model: "opus",
            autoMemoryEnabled: false,
            enabledMcpjsonServers: ["rpg"],
            permissions: { allow: ["mcp__rpg"] },
            env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "1" },
            hooks: { Stop: [{ hooks: [bell] }], SessionStart: [scenes] },
        });

        // The player's choices stay; the doorbell and the scenes are put back beside their own hooks, once.
        mkdirSync(join(folder, "scelta", ".claude"), { recursive: true });
        const chosen = {
            autoMemoryEnabled: true,
            enabledMcpjsonServers: [],
            permissions: { allow: ["Read"], deny: ["Bash"] },
            env: { CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: "0" },
            hooks: { Stop: [{ hooks: [{ type: "command", command: "mine" }] }], SessionStart: [{ matcher: "startup", hooks: [{ type: "command", command: "saluta" }] }] },
        };
        writeFileSync(join(folder, "scelta", ".claude", "settings.json"), JSON.stringify(chosen));
        await runCommandLine(["init", "scelta"], context);
        expect(JSON.parse(readFileSync(join(folder, "scelta", ".claude", "settings.json"), "utf8"))).toEqual({
            ...chosen,
            hooks: { Stop: [...chosen.hooks.Stop, { hooks: [bell] }], SessionStart: [...chosen.hooks.SessionStart, scenes] },
        });
        await runCommandLine(["init", "scelta"], context);
        expect(JSON.parse(readFileSync(join(folder, "scelta", ".claude", "settings.json"), "utf8")).hooks.SessionStart).toEqual([...chosen.hooks.SessionStart, scenes]);
    });

    it("refuses a broken Claude Code settings file before creating anything", async () => {
        mkdirSync(join(folder, "rotto", ".claude"), { recursive: true });
        writeFileSync(join(folder, "rotto", ".claude", "settings.json"), "{ non è json");
        expect((await runCommandLine(["init", "rotto"], context)).output).toContain("settings.json is not valid JSON, so Claude Code cannot be set up for the game in it");
        expect(existsSync(join(folder, "rotto", "campaign.yaml"))).toBe(false);
        expect(existsSync(join(folder, "rotto", "AGENTS.md"))).toBe(false);
    });

    it("checks the settings before creating anything", async () => {
        const result = await runCommandLine(["init", "--language", "Italiano"], context);
        expect(result.exitCode).toBe(1);
        expect(result.output).toContain("use a language code");
        expect(existsSync(join(folder, "campaign.yaml"))).toBe(false);
    });
});

describe("rpg config", () => {
    beforeEach(async () => {
        await runCommandLine(["init", "--name", "Guadoscuro"], context);
    });

    it("shows the settings and what is still missing", async () => {
        const result = await runCommandLine(["config"], context);
        expect(result.output).toBe(
            "name: Guadoscuro\nlanguage: (missing)\nsystem: (missing; installed: free, fake)\nmentor: (missing)\npremise: (missing)\npreparation: (missing)\nlength: (missing)\n"
                + "prose: plain (as your instructions write)\nstory: situations (as your instructions write)\nauthor: (none)\nstyle: (none)\ndifficulty: (missing)\nlethality: (missing)\n"
                + "saves: (missing)\nrigor: (missing)\ndice: (missing)\nmaster-rolls: behind the screen (unset: roll hides your rolls for foes and NPCs)\nunits: (missing)\nvoices: auto (a character who matters speaks for themselves, when the player talks with them in earnest and at key moments)\ncharacter: (missing)\ncompanions: (missing)\ncalendar-start: (missing)\nbetween-sessions: stops (unset: no game time passes between sessions)\npictures: (missing)\npictures-by: (missing)\nmemory: normal (200K tokens: the player's to choose)\nlines: (missing)\nveils: (missing)\norders: (none)\ntable: (none)\nprecedents: (none)\nlearned: (none)\nlibrary: (none)\n"
                + "git: off (unset: the player's to choose where the campaign's folder is a git repository)\ngit-saves: out (unset)\ngit-sessions: out (unset)\n"
                + "street-maps: https://build-metadata.protomaps.dev/builds.json, https://data.source.coop/protomaps/openstreetmap/v4.pmtiles (unset)\nplace-server: https://nominatim.openstreetmap.org/search (unset: unless the project's site names another)\n"
                + `coins: (none: neither the campaign nor its game system gives coins)\n\nStill to agree with the player: system (installed: free, fake), language (a code, such as it), ${askedBrief}; ${onward}`,
        );
    });

    it("leaves the master's effort to the table's chat: an effort a campaign still holds is ignored, and what the hosts' files hold stays the player's (D-647)", async () => {
        mkdirSync(join(folder, ".codex"), { recursive: true });
        mkdirSync(join(folder, ".claude"), { recursive: true });
        writeFileSync(join(folder, "campaign.yaml"), "name: Guadoscuro\neffort: high\n");
        writeFileSync(join(folder, ".codex", "config.toml"), 'model_reasoning_effort = "high"\n\n[mcp_servers.rpg]\ncommand = "rpg"\n');
        writeFileSync(join(folder, ".claude", "settings.json"), JSON.stringify({ effortLevel: "high" }));
        expect((await runCommandLine(["config"], context)).output).not.toContain("effort");
        expect((await runCommandLine(["config", "effort", "low"], { ...context, terminal: true })).output).toContain('There is no setting "effort"');
        refreshHostFiles(folder, hostInstructions(), "linux");
        expect(readFileSync(join(folder, ".codex", "config.toml"), "utf8")).toMatch(/^hide_agent_reasoning = true\nmodel_reasoning_effort = "high"\n/);
        expect(JSON.parse(readFileSync(join(folder, ".claude", "settings.json"), "utf8")).effortLevel).toBe("high");
    });

    it("keeps the master's memory to the player, normal unset, with each size in tokens and what it costs on the dashboard (D-646)", async () => {
        expect((await runCommandLine(["config", "memory", "long"], context)).output).toBe("memory is the player's to choose, never yours: tell them they can set it on the dashboard's Settings. Nothing changed.");
        expect(chosenMemory(folder)).toBe(200_000);
        expect((await runCommandLine(["config", "memory", "long"], { ...context, actor: "player" })).output).toContain("memory: long");
        expect(chosenMemory(folder)).toBe(400_000);
        const memory = shownPlayerSettings(folder, context).find((setting) => setting.name === "memory");
        expect(memory?.value).toBe("long");
        expect(memory?.choices?.map((choice) => [choice.value, choice.tokens])).toEqual([["normal", 200_000], ["long", 400_000], ["very long", 1_000_000]]);
        expect(memory?.choices?.[1].means).toBe("400,000 tokens: the master remembers the recent story more faithfully, and each turn costs more of your plan");
        await expect(runCommandLine(["config", "memory", "huge"], { ...context, terminal: true })).resolves.toMatchObject({ output: expect.stringContaining("huge") as unknown });
        expect(chosenMemory(folder)).toBe(400_000);
    });

    it("changes a setting, keeps the rest of the file and logs the change", async () => {
        const result = await runCommandLine(["config", "language", "it"], context);
        expect(result.output).toBe(`language: it\n\nStill to agree with the player: system (installed: free, fake), ${askedBrief}; ${onward}`);
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toBe(`# Campaign settings: change them with the config command.\nname: Guadoscuro\nlanguage: it\n`);
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "config-changed", by: "master", visibility: "public", data: { setting: "language", value: "it" } });
    });

    it("adds to the lines and the veils one item at a time, and removes them", async () => {
        await runCommandLine(["config", "language", "it"], context);
        await runCommandLine(["config", "system", "fake"], context);
        await runCommandLine(["config", "difficulty", "normal"], context);
        await runCommandLine(["config", "lethality", "dice"], context);
        await runCommandLine(["config", "harshness", "gentle"], context);
        expect(shown((await runCommandLine(["config", "lines", "--add", "ragni", "--add", "corpi descritti nei dettagli"], context)).output)).toBe("lines: ragni; corpi descritti nei dettagli");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toContain("lines:\n  - ragni\n  - corpi descritti nei dettagli\n");
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "config-changed", data: { setting: "lines", add: ["ragni", "corpi descritti nei dettagli"] } });

        const logLines = readLogFile(folder).length;
        expect(shown((await runCommandLine(["config", "lines", "--add", "Ragni"], context)).output)).toBe("lines: ragni; corpi descritti nei dettagli");
        expect(readLogFile(folder)).toHaveLength(logLines);

        expect(shown((await runCommandLine(["config", "lines", "--remove", "ragni"], context)).output)).toBe("lines: corpi descritti nei dettagli");
        expect((await runCommandLine(["config", "lines", "--remove", "lupi"], context)).output).toBe(`"lines" does not hold "lupi", so nothing changed. It holds: corpi descritti nei dettagli.`);
        expect((await runCommandLine(["config", "lines", "--remove", "corpi descritti nei dettagli", "--remove", "lupi"], context)).output).toBe(
            `"lines" does not hold "lupi", so nothing changed. It holds: corpi descritti nei dettagli.`,
        );
        expect((await runCommandLine(["config", "lines", "lupi"], context)).output).toBe(`"lines" is a list: change it one item at a time with add and remove, or give the value none when the player wants none.`);
        expect((await runCommandLine(["config", "language", "--add", "it"], context)).output).toBe(`"language" holds one value: give the new value instead of add or remove.`);
        expect(shown((await runCommandLine(["config", "veils", "--add", "torture"], context)).output)).toBe("veils: torture");
        expect((await runCommandLine(["config", "veils", "--add", " "], context)).output).toBe("Give the text of each item to add or remove.");
    });

    it("keeps the comments of a hand-written list, and reads accents written either way", async () => {
        writeFileSync(join(folder, "campaign.yaml"), "name: Guadoscuro\nlanguage: it\nsystem: fake\ndifficulty: normal\nlethality: dice\nharshness: gentle\nlines:\n  - ragni # da sempre\n  - morte di città\n");
        expect(shown((await runCommandLine(["config", "lines", "--add", "Morte di città"], context)).output)).toBe("lines: ragni; morte di città");
        await runCommandLine(["config", "lines", "--add", "lupi"], context);
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toContain("  - ragni # da sempre\n");
        expect(shown((await runCommandLine(["config", "lines", "--remove", "morte di città"], context)).output)).toBe("lines: ragni; lupi");
    });

    it("reads an empty list written by hand, and refuses one that is not a list", async () => {
        writeFileSync(join(folder, "campaign.yaml"), "name: Guadoscuro\nlanguage: it\nsystem: fake\ndifficulty: normal\nlethality: dice\nharshness: gentle\nlines:\n");
        // Written empty, as Obsidian does, a list is not yet answered (D-107, MOD-3).
        expect(shown((await runCommandLine(["config", "lines"], context)).output)).toBe("lines: (missing)");
        expect(shown((await runCommandLine(["config", "lines", "--add", "ragni"], context)).output)).toBe("lines: ragni");

        writeFileSync(join(folder, "campaign.yaml"), "name: Guadoscuro\nlanguage: it\nsystem: fake\ndifficulty: normal\nlethality: dice\nveils: torture\n");
        expect((await runCommandLine(["config", "veils", "--add", "sangue"], context)).output).toBe(`"veils" in campaign.yaml is not a list of text; write it by hand as veils: [item, item].`);
    });

    it("takes difficulty and lethality among their values, and table as a list (D-141, D-142)", async () => {
        const refused = await runCommandLine(["config", "difficulty", "deadly"], context);
        expect(refused.exitCode).toBe(1);
        expect(refused.output).toContain('"deadly" is not a valid difficulty');
        const lethality = (await runCommandLine(["config", "lethality", "epic"], context)).output;
        expect(shown(lethality)).toBe("lethality: epic");
        expect(lethality).toContain(
            "difficulty (story, easy, normal, hard, brutal), saves (permadeath, checkpoint, free), rigor (smooth, rules, simulation)",
        );
        expect((await runCommandLine(["config", "table", "--add", "rolls shown as they fall"], context)).output).toContain("table: rolls shown as they fall");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toContain("table:\n  - rolls shown as they fall\n");
    });

    it("writes no line when a setting already has that value", async () => {
        await runCommandLine(["config", "language", "it"], context);
        await runCommandLine(["config", "language", "it"], context);
        expect(readLogFile(folder).map((entry) => entry.type)).toEqual(["campaign-created", "config-changed"]);
    });

    it("refuses unknown settings and invalid values", async () => {
        expect((await runCommandLine(["config", "colour", "red"], context)).output).toBe(
            `There is no setting "colour". The settings are: name, kind, language, system, mentor, premise, preparation, length, prose, story, author, style, difficulty, lethality, saves, rigor, custom-difficulty, custom-rigor, dice, master-rolls, units, voices, character, companions, calendar-start, between-sessions, pictures, pictures-by, memory, lines, veils, orders, table, precedents, learned, library, git, git-saves, git-sessions, street-maps, place-server, coins, calendar, fields, tables, computed, counters, recipes, status-line, travel, values, condition-icons, square-kinds, adventure, widgets.`,
        );
        expect((await runCommandLine(["config", "language", "Italiano"], context)).exitCode).toBe(1);
    });

    it("writes nothing when the settings would still not be valid", async () => {
        const handWritten = "name: Guadoscuro\nlanguage: Italiano\n";
        writeFileSync(join(folder, "campaign.yaml"), handWritten);
        const result = await runCommandLine(["config", "system", "fake"], context);
        expect(result.exitCode).toBe(1);
        expect(result.output).toContain("Fix it by hand (a list is written as [item, item]); a single value can also be set with the config command.");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toBe(handWritten);
        expect(readLogFile(folder).map((event) => event.type)).toEqual(["campaign-created"]);
        expect((await runCommandLine(["config", "language", "it"], context)).exitCode).toBe(0);
    });

    it("keeps the system once the campaign has a player character, back in setup too, and changes it freely before (SYS-9, D-519)", async () => {
        await runCommandLine(["config", "system", "fake"], context);
        expect((await runCommandLine(["config", "system", "free"], context)).exitCode).toBe(0);
        expect((await runCommandLine(["config", "system", "fake"], context)).exitCode).toBe(0);
        expect((await runCommandLine(["write", "Ettore", "--type", "character", "--set", "role=pc"], context)).exitCode).toBe(0);
        const refusal = "The system of Guadoscuro is fake, and the game has begun with Ettore: a campaign keeps its system. To play another, start a new campaign with init. Nothing changed.";

        for (const value of ["free", "none"]) {
            const refused = await runCommandLine(["config", "system", value], context);
            expect(refused.exitCode).toBe(1);
            expect(refused.output).toBe(refusal);
        }

        await runCommandLine(["mode", "setup"], context);
        expect((await runCommandLine(["config", "system", "free"], context)).output).toBe(refusal);
        // The same system, by any case, changes nothing and is no refusal.
        expect((await runCommandLine(["config", "system", "Fake"], context)).exitCode).toBe(0);
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toContain("system: fake\n");
    });

    it("says to fix by hand a campaign.yaml that holds no settings", async () => {
        writeFileSync(join(folder, "campaign.yaml"), "solo del testo\n");
        expect((await runCommandLine(["config"], context)).output).toBe(`campaign.yaml must hold settings, such as "name: ..."; fix it by hand.`);
    });
});

describe("finding the campaign", () => {
    it("works from any folder inside the campaign", async () => {
        await runCommandLine(["init"], context);
        const inner = testContext(join(folder, "world", "places"));
        expect((await runCommandLine(["roll", "1d6", "--check", "Furtività"], inner)).exitCode).toBe(0);
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "roll" });
    });

    it("refuses to work outside a campaign", async () => {
        const result = await runCommandLine(["roll", "1d6"], context);
        expect(result.exitCode).toBe(1);
        expect(result.output).toContain("Create one with the init command");
        expect(existsSync(join(folder, "log.jsonl"))).toBe(false);
    });
});
