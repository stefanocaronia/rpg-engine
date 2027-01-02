// The master in Antigravity: its program started with no terminal as `agy acp`, spoken to by the Agent Client Protocol, in the campaign's folder. The rpg
// server comes from the campaign's .agents/mcp_config.json or the player's own, which rpg init both write: the table passes none of its own.
import { join } from "node:path";
import { hosts } from "../../core/hosts.ts";
import { type AcpHost, acpModels, openAcp, pathsOfCall } from "../acp/index.ts";
import type { Failure, MasterChat, MasterDriver, MasterOptions } from "../chat.ts";
import { fileOnPath, type FoundProgram, lackingServerFile } from "../program.ts";
import { writeRoleFile } from "../role.ts";
import { withLimits } from "./hook.ts";
import { toolOf, webTools } from "./tools.ts";

export { refusalBefore, type TableLimits, tableLimits } from "./hook.ts";

// What belongs to another chat or shell, never to the master's: the engine's own variables, which the table sets again, and the folders of a shell.
const dropped = /^(RPG_.*|PWD|OLDPWD|INIT_CWD)$/i;

// How agy begins the answer of a call its hook refused (agy 1.5.17, 2026-11-25).
const hookRefusal = "tool call denied by pre-tool hook";

/** Antigravity as the protocol's client reads it: a tool by its own name where the table knows it, else by the protocol's kind; a command of rpg by its name. */
const antigravityAcp: AcpHost = {
    name: hosts.antigravity.name,
    args: ["acp"],
    toolOf: (call, session) => toolOf(call, session),
    pathsOf: pathsOfCall,
    // Its hook, which the table's limits hold, said no: the model heard why, and the turn goes on.
    refusedBefore: (call) => typeof call.rawOutput === "string" && call.rawOutput.startsWith(hookRefusal),
    innerTools: () => [],
    login: "open Antigravity on this computer and sign in there, then try again",
    // Its own error for a player not signed in was never seen: words that say so are taken as it until it is.
    signInWords: /authenticat/i,
};

/** Antigravity as the table drives it, its hook told the table's limits: the model a new chat proposes is the first Antigravity lists. */
export const antigravity: MasterDriver = {
    open: openAntigravity,
    missing: (folder) => lacking(folder)?.why,
    lacking,
    program: antigravityProgram,
    environment: (environment) => Object.fromEntries(Object.entries(environment).filter(([name]) => !dropped.test(name))),
    models: (options) => acpModels(options, antigravityAcp),
    model: "",
    efforts: [],
    effortsOnceChosen: true,
    web: webTools,
};

/** Opens the master's chat in the campaign's folder; or a character's own (D-681), which has no tool: the hook that says so is written in its folder, as the campaign's is in the campaign. */
function openAntigravity(options: MasterOptions): MasterChat
{
    if (options.role === undefined) {
        return openAcp({ ...options, environment: withLimits(options) }, antigravityAcp);
    }

    writeRoleFile(options.folder, join(".agents", "hooks.json"), JSON.stringify({ rpg: { PreToolUse: [{ matcher: ".*", hooks: [{ type: "command", command: "rpg --approve", timeout: 10 }] }] } }));
    return openAcp({ ...options, environment: withLimits({ ...options, allowed: [], readable: [] }) }, antigravityAcp);
}

/** What a campaign lacks for Antigravity: the file that names the game's server. */
function lacking(folder: string): Failure | undefined
{
    return lackingServerFile(folder, ".agents/mcp_config.json", hosts.antigravity.name);
}

/** Antigravity's own program, never a shim that needs a shell: the first found in a folder of the PATH, then where its installer puts it in the player's home. */
function antigravityProgram(environment: NodeJS.ProcessEnv, platform: string, home: string): FoundProgram | undefined
{
    const installed = platform === "win32" ? join(home, "AppData", "Local", "agy", "bin") : join(home, ".local", "bin");
    const found = fileOnPath(platform === "win32" ? "agy.exe" : "agy", environment, platform, [installed]);
    return found === undefined ? undefined : { command: found, args: [] };
}
