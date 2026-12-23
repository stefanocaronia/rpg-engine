import { join } from "node:path";
import type { HostId } from "../../core/hosts.ts";
import { files } from "../../core/store.ts";
import { readTextSetting } from "../settings/index.ts";
import type { HostFile } from "./file.ts";

export function characterAgentPath(root: string, host: HostId): string
{
    return join(root, ...characterAgents[host].path);
}

/** The character agent in a host's format (D-490): the engine's, rewritten when it changed, and taken away when the player wants the master to voice every character. */
export function characterAgentFile(root: string, host: HostId, instructions: string): HostFile | undefined
{
    const path = characterAgentPath(root, host);

    if (readTextSetting(root, "voices") === "master") {
        return files().fresh(path) === undefined ? undefined : { path };
    }

    const text = characterAgents[host].text(instructions);
    return files().fresh(path)?.replace(/\r\n/g, "\n") === text ? undefined : { path, text };
}

/** Each host's file of the character agent: where it goes in a campaign, and its text with the agent's instructions. */
const characterAgents: Record<HostId, { path: string[]; text: (instructions: string) => string; }> = {
    // Claude Code's: it reads only its character's view, and not the campaign's CLAUDE.md, the master's instructions.
    claudeCode: {
        path: [".claude", "agents", "rpg-character.md"],
        text: (instructions) =>
            [
                "---",
                agentHeader,
                "name: rpg-character",
                `description: ${agentDescription}`,
                "tools: mcp__rpg__view",
                "model: inherit",
                "omitClaudeMd: true",
                "---",
                "",
                instructions,
                "",
            ].join("\n"),
    },
    // OpenCode's: every tool denied but execute and the rpg server's view, which OpenCode's subagents reach through execute.
    openCode: {
        path: [".opencode", "agents", "rpg-character.md"],
        text: (instructions) => {
            const rule = (action: string, effect: string): string[] => [`  - action: "${action}"`, '    resource: "*"', `    effect: ${effect}`];
            return [
                "---",
                agentHeader,
                `description: ${agentDescription}`,
                "mode: subagent",
                "permissions:",
                ...rule("*", "deny"),
                ...rule("execute", "allow"),
                ...rule("rpg_view", "allow"),
                "---",
                "",
                instructions,
                "",
                'Your tool: tools.rpg.view, called through execute, as await tools.rpg.view({ as: "your name" }).',
                "",
            ].join("\n");
        },
    },
    // Codex's role, without its shell, apps, plugins and skills; an unknown key drops the whole role, and the server lets it only look (D-580).
    codex: {
        path: [".codex", "agents", "rpg-character.toml"],
        text: (instructions) =>
            [
                agentHeader,
                'name = "rpg-character"',
                `description = "${agentDescription}"`,
                // A literal string, so that a backslash in the instructions stays as written.
                "developer_instructions = '''",
                instructions,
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
            ].join("\n"),
    },
    // Antigravity's subagent, which the player cannot pick as the main agent: of its own tools only the message to the master, so no file; MCP tools it keeps,
    // and the server lets it only look (D-580), while rpg --approve refuses it any other (T-256).
    antigravity: {
        path: [".agents", "agents", "rpg-character.md"],
        text: (instructions) =>
            [
                "---",
                agentHeader,
                "name: rpg-character",
                `description: ${agentDescription}`,
                "mainAgent: false",
                "subagent: true",
                "tools: [send_message]",
                "model: inherit",
                "---",
                "",
                instructions,
                "",
            ].join("\n"),
    },
};

// What every host's file of the character agent says of itself.
const agentHeader = "# Written by rpg, which writes it again as the game starts: a change made here does not last.";
const agentDescription = "Voices one character of the campaign at a key moment, knowing only what they know. Begin with their name, then the moment, as Voices says.";
