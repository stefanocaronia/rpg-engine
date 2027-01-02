// The character agent (D-490, D-580): the agent init gives Claude Code, OpenCode, Codex and Antigravity in a campaign, kept as the engine writes it, and the part of the instructions that tells
// the master when to call it, in play and only in the host whose agent the chat found.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { refreshHostFiles, refreshUserHostFiles } from "../src/campaign/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { hostInstructions } from "../src/instructions/index.ts";
import { createMcpServer } from "../src/server/mcp/server.ts";
import { inPlay, makeTempFolder, removeFolder, tableChat, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await runCommandLine(["init", "--name", "Prova", "--language", "it"], context);
});

afterEach(() => removeFolder(folder));

describe("the character agent (D-490)", () => {
    it("is an agent of Claude Code in the campaign, which reads only the view and not the master's instructions, and comes back as the engine writes it", () => {
        const path = join(folder, ".claude", "agents", "rpg-character.md");
        const agent = readFileSync(path, "utf8");
        expect(agent).toMatch(/^---\n# Written by rpg.+\nname: rpg-character\ndescription: .+\ntools: mcp__rpg__view\nmodel: inherit\nomitClaudeMd: true\n---\n\n/);
        expect(agent).toContain(hostInstructions().character);
        writeFileSync(path, "---\nname: rpg-character\n---\nAltro.\n");
        refreshHostFiles(folder, hostInstructions(), context.platform);
        expect(readFileSync(path, "utf8")).toBe(agent);
    });

    it("is known to the master's first call, which waits for the campaign read as the chat starts, however soon it comes (T-256)", async () => {
        inPlay(folder);
        const files = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...context, files, host: () => "claude-code" }, tableChat).connect(serverTransport);
        const host = new Client({ name: "claude-code", version: "1.0.0" });
        await host.connect(clientTransport);

        try {
            const result = await host.callTool({ name: "instructions", arguments: {} });
            expect((result.content as { text: string; }[])[0].text).toContain("## Voices");
        } finally {
            await host.close();
        }
    });

    it("lets a page be shown where another setting breaks campaign.yaml, from the command line, in a chat with the agent and at the table", async () => {
        await runCommandLine(["write", "Ada", "--type", "character"], context);
        writeFileSync(join(folder, "campaign.yaml"), "name: Prova\nlanguage: it\nsystem: free\nlines: [ragni\n");
        const voices = { ready: () => true, answer: () => Promise.reject(new Error("not asked")), writes: () => Promise.resolve(undefined) } as unknown as Context["voices"];

        for (const chat of [{}, { host: () => "claude-code", characterAgents: { claudeCode: true } }, { voices }]) {
            expect((await runCommandLine(["show", "Ada"], { ...context, ...chat } as Context)).output).toContain("Ada (character)");
        }
    });

    it("is called as Voices says, in play and in Claude Code only, when the chat found the agent", async () => {
        const voices = (host: string | undefined, claudeCode = true): Promise<string> => runCommandLine(["instructions"], { ...context, host: () => host, characterAgents: { claudeCode } }).then((result) => result.output);
        expect(await voices("claude-code")).not.toContain("## Voices");
        inPlay(folder);
        expect(await voices("claude-code")).toContain("## Voices");
        // Claude Code's own tool by its name: among the rpg tools alone, the master took it for one of theirs (T-518); never OpenCode's subagent tool.
        expect(await voices("claude-code")).toContain("start it with the Agent tool, Claude Code's own and none of the rpg tools, with subagent_type rpg-character");
        expect(await voices("claude-code")).not.toContain("the subagent tool");
        expect(await voices("codex-mcp-client")).not.toContain("## Voices");
        expect(await voices(undefined)).not.toContain("## Voices");
        // Claude Code's agent is not OpenCode's.
        expect(await voices("opencode")).not.toContain("## Voices");
        // An agent written as this chat's server started reaches only the next chat: until then the master voices everyone.
        expect(await voices("claude-code", false)).not.toContain("## Voices");
    });

    it("knows a secret of its own page only once revealed: show tells the master which it does not, where the agent voices the characters (T-584)", async () => {
        inPlay(folder);
        await runCommandLine(["write", "Vedova", "--type", "character", "--set", "role=npc", "--text", "Una capitana.\n\n> [!secret] Cosa vuole\n> La tessera.\n\n> [!secret] Se perde\n> Si arrende."], context);
        const shown = (claudeCode: boolean): Promise<string> => runCommandLine(["show", "Vedova"], { ...context, host: () => "claude-code", characterAgents: { claudeCode }, told: new Set() }).then((result) => result.output);
        const note = "Secrets of their own page that the agent voicing them does not know: Vedova";
        expect(await shown(true)).toContain(`${note} (Cosa vuole, Se perde). Before you call it, reveal to them those that they know of themselves.`);
        expect(await shown(false)).not.toContain(note);
        await runCommandLine(["reveal", "Vedova#Cosa vuole", "--to", "Vedova"], context);
        expect(await shown(true)).toContain(`${note} (Se perde).`);
        // Once in a chat: some are the master's, and stay unknown.
        const chat = { ...context, host: () => "claude-code", characterAgents: { claudeCode: true }, told: new Set<string>() };
        const entering = await runCommandLine(["scene", "open", "--title", "Il patto", "--type", "social", "--with", "Vedova"], chat);
        expect(entering.output).toContain(`${note} (Se perde).`);
        expect((await runCommandLine(["show", "Vedova"], chat)).output).not.toContain(note);
        await runCommandLine(["reveal", "Vedova#Se perde", "--to", "Vedova"], context);
        expect(await shown(true)).not.toContain(note);
    });

    it("is an OpenCode subagent too, with only the rpg server's view, written and taken away as Claude Code's", async () => {
        const path = join(folder, ".opencode", "agents", "rpg-character.md");
        const agent = readFileSync(path, "utf8");
        expect(agent).toBe([
            "---",
            "# Written by rpg, which writes it again as the game starts: a change made here does not last.",
            "description: Voices one character of the campaign at a key moment, knowing only what they know. Begin with their name, then the moment, as Voices says.",
            "mode: subagent",
            "permissions:",
            '  - action: "*"',
            '    resource: "*"',
            "    effect: deny",
            '  - action: "execute"',
            '    resource: "*"',
            "    effect: allow",
            '  - action: "rpg_view"',
            '    resource: "*"',
            "    effect: allow",
            "---",
            "",
            hostInstructions().character,
            "",
            'Your tool: tools.rpg.view, called through execute, as await tools.rpg.view({ as: "your name" }).',
            "",
        ].join("\n"));
        writeFileSync(path, "---\nmode: primary\n---\nAltro.\n");
        refreshHostFiles(folder, hostInstructions(), context.platform);
        expect(readFileSync(path, "utf8")).toBe(agent);
        await runCommandLine(["config", "voices", "master"], context);
        expect(existsSync(path)).toBe(false);
        await runCommandLine(["config", "voices", "auto"], context);
        expect(readFileSync(path, "utf8")).toBe(agent);
    });

    it("is called in OpenCode with its subagent tool, the turn ended until its lines come, when that chat found it", async () => {
        inPlay(folder);
        const voices = (host: string, characterAgents: Context["characterAgents"]): Promise<string> => runCommandLine(["instructions"], { ...context, host: () => host, characterAgents }).then((result) => result.output);
        const told = await voices("opencode", { openCode: true });
        expect(told).toContain("## Voices");
        expect(told).toContain("Here the agent is the subagent rpg-character, started with the subagent tool (agent rpg-character, prompt your words to them).");
        expect(told).toContain("end your turn with one short line of the story and nothing else");
        // Only OpenCode's file counts for OpenCode's chat, and never for another host's.
        expect(await voices("opencode", { claudeCode: true })).not.toContain("## Voices");
        expect(await voices("claude-code", { openCode: true })).not.toContain("## Voices");
        expect(await voices("codex-mcp-client", { claudeCode: true, openCode: true })).not.toContain("## Voices");
        expect(await voices("antigravity-client", { claudeCode: true, openCode: true })).not.toContain("## Voices");
    });

    it("is a Codex role and an Antigravity subagent too, exactly as each host reads it, written with voices unset or auto and taken away with master (D-580)", async () => {
        const header = "# Written by rpg, which writes it again as the game starts: a change made here does not last.";
        const description = "Voices one character of the campaign at a key moment, knowing only what they know. Begin with their name, then the moment, as Voices says.";
        const codexPath = join(folder, ".codex", "agents", "rpg-character.toml");
        const antigravityPath = join(folder, ".agents", "agents", "rpg-character.md");
        const codex = [
            header,
            'name = "rpg-character"',
            `description = "${description}"`,
            "developer_instructions = '''",
            hostInstructions().character,
            "'''",
            "",
            "[features]",
            "shell_tool = false",
            "apps = false",
            "plugins = false",
            "",
            "[skills]",
            "include_instructions = false",
            "",
            "[skills.bundled]",
            "enabled = false",
            "",
        ].join("\n");
        const antigravity = [
            "---",
            header,
            "name: rpg-character",
            `description: ${description}`,
            "mainAgent: false",
            "subagent: true",
            "tools: [send_message]",
            "model: inherit",
            "---",
            "",
            hostInstructions().character,
            "",
        ].join("\n");
        // Codex's role only once Codex trusts the campaign's fence, which init writes where Codex keeps its home (T-256).
        expect(existsSync(codexPath)).toBe(false);
        const userHome = makeTempFolder();
        const codexHome = join(userHome, ".codex");
        mkdirSync(codexHome);
        const places = { codexHome, home: join(userHome, "rpg") };
        const withCodex = { ...context, userHome, ...places };

        try {
            expect((await runCommandLine(["init"], withCodex)).exitCode).toBe(0);
            expect(readFileSync(codexPath, "utf8")).toBe(codex);
            expect(readFileSync(antigravityPath, "utf8")).toBe(antigravity);
            writeFileSync(codexPath, 'name = "altro"\n');
            writeFileSync(antigravityPath, "---\nname: altro\n---\n");
            refreshHostFiles(folder, hostInstructions(), context.platform, places);
            expect(readFileSync(codexPath, "utf8")).toBe(codex);
            expect(readFileSync(antigravityPath, "utf8")).toBe(antigravity);
            await runCommandLine(["config", "voices", "master"], withCodex);
            expect(existsSync(codexPath)).toBe(false);
            expect(existsSync(antigravityPath)).toBe(false);
            await runCommandLine(["config", "voices", "auto"], withCodex);
            expect(readFileSync(codexPath, "utf8")).toBe(codex);
            expect(readFileSync(antigravityPath, "utf8")).toBe(antigravity);
            // A campaign to play has the fence's trust from its table, never from Codex's settings, which rpg leaves empty (T-532): the role stays.
            writeFileSync(join(codexHome, "config.toml"), "");
            refreshHostFiles(folder, hostInstructions(), context.platform, places);
            expect(refreshUserHostFiles(userHome, context.platform, { root: folder, codex: places })).toBeUndefined();
            expect(readFileSync(join(codexHome, "config.toml"), "utf8")).toBe("");
            expect(readFileSync(codexPath, "utf8")).toBe(codex);
            // A fence gone takes the role with it, as a chat's server finds it: Codex reads the role at each start of it, and one gone does not start.
            writeFileSync(join(folder, ".codex", "hooks.json"), JSON.stringify({ hooks: {} }));
            refreshHostFiles(folder, hostInstructions(), context.platform, places);
            expect(existsSync(codexPath)).toBe(false);
            expect(readFileSync(antigravityPath, "utf8")).toBe(antigravity);
        } finally {
            removeFolder(userHome);
        }
    });

    it("has instructions that fit in Codex's TOML string as they are, with no triple quote and no backslash", () => {
        // Codex's role holds them in a multi-line basic string: """ would end it and a backslash would start an escape, and a broken file drops the whole role.
        expect(hostInstructions().character).not.toContain('"""');
        expect(hostInstructions().character).not.toContain("\\");
    });

    it("is called in Codex and in Antigravity with each host's own line, when that chat found it, and not where the master voices everyone (D-580)", async () => {
        inPlay(folder);
        const voices = (host: string, characterAgents: Context["characterAgents"]): Promise<string> => runCommandLine(["instructions"], { ...context, host: () => host, characterAgents }).then((result) => result.output);
        const codexLine = "start it with spawn_agent, with agent_type rpg-character, fork_turns none";
        const antigravityLine = "started with invoke_subagent (TypeName rpg-character, Role the character's name, Prompt your words to them)";
        const codex = await voices("codex-mcp-client", { codex: true });
        expect(codex).toContain("## Voices");
        expect(codex).toContain(codexLine);
        expect(codex).not.toContain(antigravityLine);
        const antigravity = await voices("antigravity-client", { antigravity: true });
        expect(antigravity).toContain("## Voices");
        expect(antigravity).toContain(antigravityLine);
        expect(antigravity).not.toContain(codexLine);
        expect(await voices("codex-mcp-client", { antigravity: true })).not.toContain("## Voices");
        await runCommandLine(["config", "voices", "master"], context);
        expect(await voices("codex-mcp-client", { codex: true })).not.toContain("## Voices");
        expect(await voices("antigravity-client", { antigravity: true })).not.toContain("## Voices");
    });

    it("comes with play's part when mode reaches play in a chat that has the agent, as one where session zero is played (playtest 01)", async () => {
        const chat = { ...context, host: () => "claude-code", characterAgents: { claudeCode: true } };
        const steps = [
            ["config", "system", "free"],
            ["config", "mentor", "off"],
            ["config", "premise", "fantasy"],
            ["config", "preparation", "on the fly"],
            ["config", "length", "open"],
            ["config", "difficulty", "normal"],
            ["config", "lethality", "dice"],
            ["config", "saves", "checkpoint"],
            ["config", "rigor", "rules"],
            ["config", "dice", "digital"],
            ["config", "master-rolls", "behind the screen"],
            ["config", "units", "metric"],
            ["config", "character", "made with the player"],
            ["config", "companions", "none"],
            ["config", "calendar-start", "day 1"],
            ["config", "pictures", "none"],
            ["config", "pictures-by", "chat"],
            ["config", "lines", "none"],
            ["config", "veils", "none"],
            ["config", "outcomes", "tossed"],
            ["mode", "session zero"],
        ];

        for (const step of steps) {
            await runCommandLine(step, chat);
        }

        await runCommandLine(["write", "Ada", "--type", "character", "--set", "role=pc", "--set", "concept=Una guaritrice", "--add", "abilities=Erbe"], chat);
        const play = await runCommandLine(["mode", "play"], chat);
        expect(play.output).toContain("## Play");
        expect(play.output).toContain("## Voices");
    });

    it("is gone when the player wants the master to voice every character, and comes back when they want it again", async () => {
        const path = join(folder, ".claude", "agents", "rpg-character.md");
        // At once, not when the server starts again.
        await runCommandLine(["config", "voices", "master"], context);
        expect(existsSync(path)).toBe(false);
        inPlay(folder);
        expect((await runCommandLine(["instructions"], { ...context, host: () => "claude-code", characterAgents: { claudeCode: true } })).output).not.toContain("## Voices");
        await runCommandLine(["config", "voices", "auto"], context);
        expect(existsSync(path)).toBe(true);
        const told = (): Promise<string> => runCommandLine(["instructions"], { ...context, host: () => "claude-code", characterAgents: { claudeCode: true } }).then((result) => result.output);
        expect(await told()).not.toMatch(/at every line they speak/);
        // Always for the main characters, or for everyone, as the player chose: on top of the key moments.
        await runCommandLine(["config", "voices", "important"], context);
        expect(await told()).toContain("those whose page has `kind: main`, answer through the agent at every line they speak");
        await runCommandLine(["config", "voices", "always"], context);
        expect(await told()).toContain("each one answers through the agent at every line they speak");
    });
});
