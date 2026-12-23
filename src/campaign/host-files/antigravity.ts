import { existsSync, statSync } from "node:fs";
import { join } from "node:path";
import { isObject } from "../../core/objects.ts";
import { files } from "../../core/store.ts";
import { type HostFile, jsonObject, rpgServer, serverFile, settingsText } from "./file.ts";

/** Antigravity's servers for the campaign, in the format of .mcp.json, as Claude Code's. */
export function antigravityServerFile(root: string, platform: string): HostFile | undefined
{
    return serverFile(join(root, ".agents", "mcp_config.json"), root, platform, "Antigravity cannot be set up for the game in it");
}

/**
 * Antigravity's hooks for the campaign, under the key rpg, which is the engine's and is written again whenever it differs: before each tool, rpg --approve
 * lets the rpg server's tools run without asking, as Claude Code's and Codex's settings do (D-412), and asks for every other; at the end of each turn, the
 * doorbell (D-578). The player's own hooks stay beside them.
 */
export function antigravityHooksFile(root: string): HostFile | undefined
{
    const path = join(root, ".agents", "hooks.json");
    const text = files().fresh(path);
    const hooks = text === undefined ? {} : jsonObject(path, text, "Antigravity cannot be set up for the game in it");
    const rpg = { PreToolUse: [{ matcher: ".*", hooks: [approveHook] }], Stop: [antigravityBellHook] };
    return JSON.stringify(hooks.rpg) === JSON.stringify(rpg) ? undefined : { path, text: settingsText({ ...hooks, rpg }) };
}

// Antigravity's hook that approves the rpg server's tools: it answers in about a second, as the hooks of a chat must.
const approveHook = { type: "command", command: "rpg --approve", timeout: 10 };

// Antigravity's Stop hook for the doorbell: it holds the turn's end until the player acts on the dashboard, writes in the chat or stops it; a day at most.
const antigravityBellHook = { type: "command", command: "rpg --listen antigravity", timeout: 86_400 };

/** Whether Antigravity is installed for the player: its app's folder or its command line's in the home, or its program. */
export function antigravityInstalled(userHome: string, platform: string): boolean
{
    const program = platform === "win32" ? join(userHome, "AppData", "Local", "agy", "bin", "agy.exe") : join(userHome, ".local", "bin", "agy");
    return [join(userHome, ".gemini", "antigravity"), join(userHome, ".gemini", "antigravity-cli"), program].some((path) => existsSync(path));
}

/**
 * Antigravity's own servers, which its app starts for every folder: the rpg server beside the player's, keeping what they set on it, as disabled tools or its
 * environment; outside a campaign it routes each conversation to the campaign it plays (D-578). An empty file holds no servers.
 */
export function antigravityAppFile(userHome: string, platform: string): HostFile | undefined
{
    const path = join(userHome, ".gemini", "config", "mcp_config.json");

    if (existsSync(path) && !statSync(path).isFile()) {
        throw new Error(`${path} is a folder, not Antigravity's settings, so its app cannot be set up for the game: take it away, then run rpg init in the campaign again.`);
    }

    const text = files().fresh(path);
    const config = text === undefined || text.trim() === "" ? {} : jsonObject(path, text, "Antigravity's app cannot be set up for the game", "run rpg init in the campaign again");
    const servers = isObject(config.mcpServers) ? config.mcpServers : {};
    const before = isObject(servers.rpg) ? servers.rpg : {};
    const wanted = settingsText({ ...config, mcpServers: { ...servers, rpg: { ...before, ...rpgServer(platform) } } });
    return text === wanted ? undefined : { path, text: wanted };
}
