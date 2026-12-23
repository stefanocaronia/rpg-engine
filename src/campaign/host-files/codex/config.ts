import { join } from "node:path";
import { files } from "../../../core/store.ts";
import { brokenServer, type HostFile, rpgServer } from "../file.ts";

/**
 * Codex's settings for the campaign, read when the player trusts the folder: the rpg server, its tools approved and its calls waiting for the player's click
 * as long as the server does (D-412), with Codex's own home, where its queue takes the player's sentences (D-495), its memories and the master's reasoning
 * off; a table already written is the player's, and stays, a model_reasoning_effort too: the master's effort is chosen in the table's chat (D-647).
 */
export function codexConfigFile(root: string, platform: string): HostFile | undefined
{
    const path = join(root, ".codex", "config.toml");
    const before = files().fresh(path) ?? "";
    // The master's reasoning stays out of the player's sight (T-176); a value of the player's own stays.
    const hidden = /^\s*"?hide_agent_reasoning"?\s*=/m.test(before) ? before : withTopKey(before, "hide_agent_reasoning", "true");
    const passed = withServerEnvironment(withServerCommand(hidden, root, platform));
    const server = rpgServer(platform);
    const tables: [string, string][] = [
        [
            "mcp_servers.rpg",
            `command = ${JSON.stringify(server.command)}\nargs = [${server.args.map((arg) => JSON.stringify(arg)).join(", ")}]\ntool_timeout_sec = 1800\ndefault_tools_approval_mode = "approve"\nenv_vars = [${
                serverEnvironment.map((name) => JSON.stringify(name)).join(", ")
            }]`,
        ],
        ["memories", "generate_memories = false\nuse_memories = false"],
    ];
    // A table's header with a comment after it is that table all the same.
    const missing = tables.filter(([name]) => !passed.split(/\r?\n/).some((line) => line.replace(/#.*$/, "").trim() === `[${name}]`));
    const parts = [passed.trimEnd(), ...missing.map(([name, body]) => `[${name}]\n${body}`)].filter((part) => part !== "");
    return missing.length === 0 && passed === before ? undefined : { path, text: `${parts.join("\n\n")}\n` };
}

// The variables Codex passes to the rpg server: its home, the table's mark of its own chat, and what reaching the network needs.
const serverEnvironment = ["CODEX_HOME", "RPG_TABLE_MASTER", "SSH_AUTH_SOCK", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy"];

/**
 * The rpg server's table with the engine's command and arguments in place of those that cannot start it (D-596), each on a line of its own; as it is when
 * they start it, or are written over several lines.
 */
function withServerCommand(text: string, root: string, platform: string): string
{
    const lines = text.split("\n");
    const start = lines.findIndex((line) => line.replace(/#.*$/, "").trim() === "[mcp_servers.rpg]");
    const next = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line));
    const end = next === -1 ? lines.length : next;
    const keyAt = (key: string): number => lines.findIndex((line, index) => start !== -1 && index > start && index < end && new RegExp(`^\\s*${key}\\s*=`).test(line));
    const commandAt = keyAt("command");
    const argsAt = keyAt("args");
    const strings = (at: number): string[] => (at === -1 ? [] : [...lines[at]!.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((match) => (match[1] === undefined ? match[2] ?? "" : JSON.parse(`"${match[1]}"`) as string)));
    const oneLine = (at: number): boolean => at === -1 || /^\s*args\s*=\s*\[.*\]\s*(#.*)?\r?$/.test(lines[at]!);

    if (commandAt === -1 || !oneLine(argsAt) || !brokenServer(root, { command: strings(commandAt)[0], args: strings(argsAt) })) {
        return text;
    }

    const server = rpgServer(platform);
    const ending = lines[commandAt]!.endsWith("\r") ? "\r" : "";
    const written = [`command = ${JSON.stringify(server.command)}${ending}`, `args = [${server.args.map((arg) => JSON.stringify(arg)).join(", ")}]${ending}`];
    return lines.flatMap((line, index) => (index === commandAt ? written : index === argsAt ? [] : [line])).join("\n");
}

/**
 * The rpg server's table of a campaign written before some of these variables, with those it lacks added to its env_vars, the player's own kept: without
 * RPG_TABLE_MASTER the chat's server never sits at the table. As it is when the table is missing or lacks nothing.
 */
function withServerEnvironment(text: string): string
{
    const lines = text.split("\n");
    const start = lines.findIndex((line) => line.replace(/#.*$/, "").trim() === "[mcp_servers.rpg]");

    if (start === -1) {
        return text;
    }

    const next = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line));
    const end = next === -1 ? lines.length : next;
    const at = lines.findIndex((line, index) => index > start && index < end && /^\s*env_vars\s*=\s*\[.*\]\s*(#.*)?\r?$/.test(line));
    const given = at === -1 ? [] : [...lines[at]!.matchAll(/"([^"]*)"|'([^']*)'/g)].map((match) => match[1] ?? match[2] ?? "");
    const lacking = serverEnvironment.filter((name) => !given.includes(name));

    if (lacking.length === 0 || (at === -1 && lines.slice(start + 1, end).some((line) => /^\s*env_vars\s*=/.test(line)))) {
        return text;
    }

    const line = `env_vars = [${[...given, ...lacking].map((name) => JSON.stringify(name)).join(", ")}]${at !== -1 && lines[at]!.endsWith("\r") ? "\r" : ""}`;

    if (at !== -1) {
        return [...lines.slice(0, at), line, ...lines.slice(at + 1)].join("\n");
    }

    // After the table's last key, before the blank lines that part it from the next.
    let last = end - 1;

    while (last > start && lines[last]!.trim() === "") {
        last--;
    }

    return [...lines.slice(0, last + 1), line, ...lines.slice(last + 1)].join("\n");
}

/**
 * A TOML text with a key of its top set to a value written as TOML, before the first table, in place of the one there, quoted or not; without a value, the key taken away.
 * As it is when nothing changes.
 */
function withTopKey(text: string, key: string, value: string | undefined): string
{
    const plain = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    const lines = plain.split("\n");
    // A table's header, its keys bare or quoted as [profiles."deep think"], not a line of an array that begins with a bracket.
    const firstTable = lines.findIndex((line) => /^\s*\[\[?\s*(?:[\w-]+|"[^"]*"|'[^']*')(?:\s*\.\s*(?:[\w-]+|"[^"]*"|'[^']*'))*\s*\]\]?\s*(#.*)?$/.test(line));
    const keyLine = new RegExp(`^\\s*"?${key}"?\\s*=`);
    const top = (firstTable === -1 ? lines : lines.slice(0, firstTable)).filter((line) => !keyLine.test(line));
    const rest = firstTable === -1 ? [] : lines.slice(firstTable);
    const head = [...(value === undefined ? [] : [`${key} = ${value}`]), ...top].join("\n").trimEnd();
    const joined = [head, rest.join("\n")].filter((part) => part.trim() !== "").join("\n\n");
    return joined.trimEnd() === plain.trimEnd() ? text : joined;
}
