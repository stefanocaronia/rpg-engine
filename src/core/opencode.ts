// The player's own MCP servers in OpenCode, which neither the master at the table nor a helper of the engine's uses (D-589 (3) and (6), D-645): OpenCode
// starts every server its settings name, the player's own and those of each folder above its own, and lists their tools to the model; the engine gives
// each again, turned off, for its process alone. The files are those OpenCode 2.3.0 was seen to read (T-279).
import { readFileSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";

/** The game's own server, the campaign's opencode.json's: the one the engine keeps. */
const gameServer = "rpg";

// A server as OpenCode's settings take one that never starts: in place of the player's, whatever its kind, as one of its own sources wins over the one before.
const serverOff = { type: "local", command: ["none"], disabled: true };

/**
 * OpenCode's settings that turn off every MCP server it would start in `folder` but those `kept`, the game's by default, as the master's; a helper keeps
 * none. Nothing where there is none to turn off.
 */
export function playerServersOff(folder: string, environment: NodeJS.ProcessEnv, kept: string[] = [gameServer]): { mcp?: { servers: Record<string, typeof serverOff>; }; }
{
    const names = [...new Set(settingsFiles(folder, environment).flatMap(serversOf))].filter((name) => !kept.includes(name));
    return names.length === 0 ? {} : { mcp: { servers: Object.fromEntries(names.map((name) => [name, serverOff])) } };
}

// OpenCode's settings files: the player's own, the one OPENCODE_CONFIG names, and those of the folder and of each folder above it, its own folder too.
function settingsFiles(folder: string, environment: NodeJS.ProcessEnv): string[]
{
    const home = environment.HOME ?? environment.USERPROFILE ?? homedir();
    const own = join(environment.XDG_CONFIG_HOME ?? join(home, ".config"), "opencode");
    const named = environment.OPENCODE_CONFIG === undefined ? [] : [environment.OPENCODE_CONFIG];
    return [...["config.json", "opencode.json", "opencode.jsonc"].map((name) => join(own, name)), ...named, ...ancestors(resolve(folder)).flatMap(folderFiles)];
}

function folderFiles(folder: string): string[]
{
    return ["opencode.json", "opencode.jsonc"].flatMap((name) => [join(folder, name), join(folder, ".opencode", name)]);
}

function ancestors(folder: string): string[]
{
    const above = dirname(folder);
    return above === folder ? [folder] : [folder, ...ancestors(above)];
}

// The names of the MCP servers a settings file gives, under mcp.servers and as OpenCode wrote them before, under mcp itself; none where it does not read.
function serversOf(path: string): string[]
{
    const settings = readSettings(path);
    const mcp = isObject(settings) && isObject(settings.mcp) ? settings.mcp : {};
    const servers = isObject(mcp.servers) ? Object.keys(mcp.servers) : [];
    const before = Object.entries(mcp).filter(([name, value]) => name !== "servers" && name !== "timeout" && isObject(value)).map(([name]) => name);
    return [...servers, ...before];
}

function readSettings(path: string): unknown
{
    try {
        return JSON.parse(withoutComments(readFileSync(path, "utf8")));
    } catch {
        return undefined;
    }
}

// JSON with comments, as OpenCode reads its files, made plain: its comments and the commas before a closing bracket taken out, never inside a string.
function withoutComments(text: string): string
{
    let plain = "";
    let index = 0;

    while (index < text.length) {
        const char = text[index];

        if (char === '"') {
            const end = stringEnd(text, index);
            plain += text.slice(index, end);
            index = end;
        } else if (text.startsWith("//", index)) {
            const end = text.indexOf("\n", index);
            index = end === -1 ? text.length : end;
        } else if (text.startsWith("/*", index)) {
            const end = text.indexOf("*/", index + 2);
            index = end === -1 ? text.length : end + 2;
        } else {
            const closes = char === "," && /^\s*[}\]]/.test(text.slice(index + 1));
            plain += closes ? "" : char;
            index += 1;
        }
    }

    return plain;
}

// Where the string that begins at `start` ends, past its closing quote.
function stringEnd(text: string, start: number): number
{
    let index = start + 1;

    while (index < text.length && text[index] !== '"') {
        index += text[index] === "\\" ? 2 : 1;
    }

    return index + 1;
}

function isObject(value: unknown): value is Record<string, unknown>
{
    return typeof value === "object" && value !== null && !Array.isArray(value);
}
