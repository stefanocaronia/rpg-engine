import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { isObject } from "../../core/objects.ts";
import { files } from "../../core/store.ts";

/** A file to write, with its new text; without one, a file that goes, as the character agent's when the master voices every character (D-490). */
export interface HostFile
{
    path: string;
    text?: string;
}

/** Writes a host file, or takes it away when it has no text. */
export function writeHostFile(file: HostFile): void
{
    if (file.text === undefined) {
        files().remove(file.path);
    } else {
        files().write(file.path, file.text);
    }
}

/** How a host starts the rpg server: on Windows through cmd. */
export function rpgServer(platform: string): { command: string; args: string[]; }
{
    return platform === "win32" ? { command: "cmd", args: ["/c", "rpg", "mcp"] } : { command: "rpg", args: ["mcp"] };
}

/**
 * A file of servers in the format of .mcp.json: the rpg server added when missing, and written again where it cannot start (D-596), keeping what else the
 * player set on it, as its environment; the player's own servers, and an rpg that starts, stay.
 */
export function serverFile(path: string, root: string, platform: string, cannot: string): HostFile | undefined
{
    const text = files().fresh(path);
    const config = text === undefined ? {} : jsonObject(path, text, cannot);
    const servers = isObject(config.mcpServers) ? config.mcpServers : {};

    if (servers.rpg !== undefined && !brokenServer(root, servers.rpg)) {
        return undefined;
    }

    const rpg = { ...(isObject(servers.rpg) ? servers.rpg : {}), ...rpgServer(platform) };
    return { path, text: settingsText({ ...config, mcpServers: { ...servers, rpg } }) };
}

/**
 * Whether a host's rpg server, as a file of the campaign gives it, cannot start: its command or an argument names by a path a file that is not there, as the
 * folder of an engine moved or removed (D-596). The engine's own, rpg by name, never does.
 */
export function brokenServer(root: string, server: unknown): boolean
{
    if (!isObject(server)) {
        return false;
    }

    const command = Array.isArray(server.command) ? server.command : [server.command];
    const args = Array.isArray(server.args) ? server.args : [];
    return [...command, ...args].some((value) => typeof value === "string" && missingPath(root, value));
}

/** A host's settings file read as a JSON object; refused, with how to fix it and what to do `then`, when it is not one. */
export function jsonObject(path: string, text: string, cannot: string, then = "try again"): Record<string, unknown>
{
    let settings: unknown;

    try {
        settings = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
        settings = undefined;
    }

    if (!isObject(settings)) {
        throw new Error(`${path} is not valid JSON, so ${cannot}. Fix it or remove it by hand, then ${then}.`);
    }

    return settings;
}

export function settingsText(settings: object): string
{
    return `${JSON.stringify(settings, null, 2)}\n`;
}

// Whether a command's word is a path to a file that is not there: a path has a separator past its first character, which "/c" or "rpg" has not.
function missingPath(root: string, value: string): boolean
{
    return /[\\/]/.test(value.slice(1)) && !existsSync(resolve(root, value));
}

// The marks around the start lines in AGENTS.md: rpg rewrites what lies between them, and the player's own text stays around them.
export const startMark = "<!-- rpg: rpg keeps the lines up to the end mark up to date; the player's own instructions go after it. -->";
export const endMark = "<!-- rpg: end -->";
export const markedBlock = /^<!-- rpg: (?!end)[^\n]*\n[\s\S]*?^<!-- rpg: end[^\n]*$/m;
