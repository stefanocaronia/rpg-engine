import { readFileSync } from "node:fs";
import { join } from "node:path";
import { isObject } from "../../core/objects.ts";
import { files } from "../../core/store.ts";
import { type HostFile, jsonObject, rpgServer, settingsText } from "./file.ts";

/**
 * OpenCode's settings for the campaign: the rpg server beside the player's own, in OpenCode's format, keeping what the player set on it, as its environment.
 * Its tools need no permission: OpenCode's agent allows every tool unless told otherwise. The agent's own writing and editing of files is denied, and its
 * shell asks, so that the master writes the campaign only through the rpg tools, as for Gemini CLI (D-362); a permission the player set stays theirs.
 */
export function openCodeConfigFile(root: string, platform: string): HostFile | undefined
{
    const path = join(root, "opencode.json");
    const text = files().fresh(path);
    const config = text === undefined ? {} : jsonObject(path, text, "OpenCode cannot be set up for the game in it");
    const mcp = isObject(config.mcp) ? config.mcp : {};
    const servers = isObject(mcp.servers) ? mcp.servers : {};
    const before = isObject(servers.rpg) ? servers.rpg : {};
    const { command, args } = rpgServer(platform);
    const rpg = { ...before, type: "local", command: [command, ...args] };
    // OpenCode's tools that write or edit a file, a patch too, all ask for edit; its shell writes files as well, and asks the player each time.
    const permission = config.permission === undefined ? openCodePermission : isObject(config.permission) ? { ...openCodePermission, ...config.permission } : config.permission;
    const wanted = { ...config, permission, mcp: { ...mcp, servers: { ...servers, rpg } } };
    return text !== undefined && JSON.stringify(wanted) === JSON.stringify(config) ? undefined : { path, text: settingsText(wanted) };
}

// What OpenCode's agent may do by itself in a campaign, where the player set nothing: no writing of files, and the shell only on the player's yes.
const openCodePermission = { edit: "deny", shell: "ask" };

/**
 * The engine's plugin for OpenCode, which runs no hooks of its own: on OpenCode's events it runs the doorbell after each turn, and sends its line to the
 * chat (D-578). Its source is in the package, under a name no host reads there; written again whenever it differs.
 */
export function openCodePluginFile(root: string): HostFile | undefined
{
    const path = join(root, ".opencode", "plugins", "rpg.js");
    openCodePlugin ??= readFileSync(new URL("../../../plugins/opencode.js", import.meta.url), "utf8");
    return files().fresh(path) === openCodePlugin ? undefined : { path, text: openCodePlugin };
}

let openCodePlugin: string | undefined;
