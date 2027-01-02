// OpenCode on this computer, as the table starts it: its own program, and the environment it runs in.
import { join } from "node:path";
import { playerServersOff } from "../../core/opencode.ts";
import type { ToolKind } from "../chat.ts";
import { fileOnPath, type FoundProgram, npmProgram } from "../program.ts";
import { writeRoleFile } from "../role.ts";

// The npm package of OpenCode's program, and the name its bin gives the program.
const npmPackage = "@opencode/cli";
const binName = "opencode";

// What would make OpenCode take another chat's place or configuration: the variables of an OpenCode chat the table may run in, and the folders of a shell.
const dropped = /^(OPENCODE_(SESSION_ID|CLIENT|CONFIG_CONTENT|DISABLE_PROJECT_CONFIG|SERVER_PASSWORD)|PWD|OLDPWD|INIT_CWD)$/i;

/**
 * OpenCode's own program, never a shim that needs a shell: the first found in a folder of the PATH, then in the folder its installer uses in the player's
 * home, then as npm installed its package beside a folder of the PATH.
 */
export function openCodeProgram(environment: NodeJS.ProcessEnv, platform: string, home: string): FoundProgram | undefined
{
    const found = fileOnPath(platform === "win32" ? "opencode.exe" : "opencode", environment, platform, [join(home, ".opencode", "bin")]);
    return found === undefined ? npmProgram(npmPackage, binName, environment, platform) : { command: found, args: [] };
}

/**
 * The environment of OpenCode started by the table: the table's own, which is the player's, without what belongs to another chat or shell, and without
 * Claude Code's own instructions of the player's, which OpenCode would read where it has none of its own.
 */
export function openCodeEnvironment(environment: NodeJS.ProcessEnv): NodeJS.ProcessEnv
{
    return { ...Object.fromEntries(Object.entries(environment).filter(([name]) => !dropped.test(name))), OPENCODE_DISABLE_CLAUDE_CODE: "1" };
}

/**
 * The environment of the master's OpenCode at the table in `folder`: every tool denied before it runs but those of the kinds allowed, one a later version
 * brings too, and any folder outside the campaign; every MCP server but the game's off. Given for this process alone beside the campaign's opencode.json,
 * so that a chat opened by hand keeps the player's.
 */
export function masterEnvironment(environment: NodeJS.ProcessEnv, allowed: ToolKind[], folder: string): NodeJS.ProcessEnv
{
    const permissions = [{ action: "*", resource: "*", effect: "deny" }, ...allowed.flatMap((kind) => toolsOfKind[kind] ?? []).map((tool) => ({ resource: "*", ...tool, effect: "allow" }))];
    // For every agent, and again for the one that plays, OpenCode's own: an agent's rules come after everyone's, and the last that matches decides.
    const settings = { permissions, default_agent: playingAgent, agents: { [playingAgent]: { disabled: false, permissions } }, ...playerServersOff(folder, environment) };
    return { ...environment, OPENCODE_CONFIG_CONTENT: JSON.stringify(settings) };
}

/**
 * The environment of a character's own OpenCode in `folder` (D-681): every tool denied and every MCP server off, the game's too; and who the character is in
 * place of OpenCode's own instructions, in the folder's opencode.json, as an environment has no room for it. No title is asked of the model for it.
 */
export function roleEnvironment(environment: NodeJS.ProcessEnv, folder: string, role: string): NodeJS.ProcessEnv
{
    writeRoleFile(folder, "opencode.json", JSON.stringify({ agents: { [playingAgent]: { system: role } } }));
    const permissions = [{ action: "*", resource: "*", effect: "deny" }];
    const settings = { permissions, default_agent: playingAgent, agents: { [playingAgent]: { disabled: false, permissions }, title: { disabled: true } }, ...playerServersOff(folder, environment, []) };
    return { ...environment, OPENCODE_CONFIG_CONTENT: JSON.stringify(settings) };
}

/** The environment of OpenCode asked only for its models in `folder`: the player's MCP servers off there too, as each session starts them. */
export function listingEnvironment(environment: NodeJS.ProcessEnv, folder: string): NodeJS.ProcessEnv
{
    const off = playerServersOff(folder, environment);
    return off.mcp === undefined ? environment : { ...environment, OPENCODE_CONFIG_CONTENT: JSON.stringify(off) };
}

// OpenCode's agent of every chat where the player chose none of their own.
const playingAgent = "build";

// What OpenCode asks permission for, by the kinds the table knows: the rpg server's commands, run within execute, the character's agent alone, the web.
const toolsOfKind: Partial<Record<ToolKind, { action: string; resource?: string; }[]>> = {
    rpg: [{ action: "execute" }, { action: "rpg_*" }],
    agent: [{ action: "subagent", resource: "rpg-character" }],
    web: [{ action: "websearch" }],
    fetch: [{ action: "webfetch" }],
    read: [{ action: "read" }, { action: "glob" }, { action: "grep" }, { action: "list" }],
    shell: [{ action: "shell" }],
    write: [{ action: "edit" }],
};

/** The environment of OpenCode in a folder: it takes the folder it works in from PWD, not from where its process starts. */
export function inFolder(environment: NodeJS.ProcessEnv, folder: string): NodeJS.ProcessEnv
{
    return { ...Object.fromEntries(Object.entries(environment).filter(([name]) => name.toUpperCase() !== "PWD")), PWD: folder };
}
