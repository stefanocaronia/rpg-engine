// OpenCode's tools as the table reads them. Its agent calls the rpg server's commands inside `execute`, a tool that runs code over the MCP servers'
// tools and, since 2.7.0, starts subagents and opens pages there too; it names what it ran only at the end, in the update's metadata.
import { hosts } from "../../core/hosts.ts";
import { type AcpHost, pathsOfCall, patternOutside } from "../acp/index.ts";
import { commandAction, type Failure, type ToolKind } from "../chat.ts";
import { freeLimit } from "../failures.ts";
import { isObject, wordsOf } from "../lines.ts";
import { staysInside } from "../paths.ts";

// OpenCode's own tools, by kind, by their names old and new (bash and shell, apply_patch and patch); any other is of kind other.
const builtInKinds: Record<string, ToolKind> = {
    read: "read",
    glob: "read",
    grep: "read",
    list: "read",
    websearch: "web",
    webfetch: "fetch",
    bash: "shell",
    shell: "shell",
    edit: "write",
    write: "write",
    patch: "write",
    apply_patch: "write",
    multiedit: "write",
};

/** OpenCode's tools that read the web, as the master is told where the table refuses another. */
export const webTools = "websearch, and for a page webfetch, or fetch within execute where you have no webfetch";

// The providers whose models cost the player nothing apart, in the order their models are kept and proposed before any other's: OpenCode's own, free
// on the network, then the programs that run a model on this computer. OpenCode says nothing of cost, so a paid model of its own (opencode/…) is not marked.
const unmetered = ["opencode", "ollama", "lmstudio", "llama.cpp"];

// The tools that read the folder they run in where their input names no path.
const folderTools = ["glob", "grep", "list"];

// The rpg server's commands as OpenCode names them, the tool that runs code over the servers' tools, and the one subagent the master may start, by the
// subagent tool's names old and new: task with subagent_type, subagent with agent.
const rpgPrefix = "rpg.";
const codeTool = "execute";
// What opens a page within execute, and the address with which it reaches OpenCode's own sessions in place of the web.
const codeFetch = "fetch";
const ownAddress = /^\s*opencode:/i;
const characterAgent = "rpg-character";
const agentTools: Record<string, string> = { task: "subagent_type", subagent: "agent" };
// How OpenCode marks the update of a subagent's session; the search `execute` gives its code over the servers' tools, which reads only what they are.
const childMark = "opencode/child-session";
// OpenCode's name for the error of its free models used up, which it gives with the protocol's internal error.
const freeLimitError = "provider.free-limit";
const toolLoaders = ["search"];

/** OpenCode as the protocol's client reads it. */
export const openCodeAcp: AcpHost = {
    name: hosts.openCode.name,
    args: ["acp"],
    toolOf: (call) => toolOf(nameOf(call), isObject(call.rawInput) ? call.rawInput : {}, ranTools(call)),
    pathsOf: (call) => {
        const input = isObject(call.rawInput) ? call.rawInput : {};
        const name = nameOf(call);
        // A pattern of files is held to the folder it is read from; one that leaves it is refused as a path outside.
        const patterns = [name === "glob" ? input.pattern : undefined, name === "grep" ? input.include : undefined].filter((pattern) => pattern !== undefined);
        const fromFolder = folderTools.includes(name) ? ["."] : [];
        return [...fromFolder, ...pathsOfCall(call), ...patterns.map((pattern) => (staysInside(pattern) ? "." : patternOutside(pattern)))];
    },
    login: "sign in from OpenCode itself, then try again",
    quotaOf: freeLimitOf,
    modelMarks: (id) => {
        const provider = providerOf(id);
        return provider === undefined ? {} : { group: provider, ...(unmetered.includes(provider.toLowerCase()) ? {} : { metered: true as const }) };
    },
    // Those of the providers not paid apart by their order, then any other not paid apart, then those paid apart.
    modelRank: (id) => {
        const provider = providerOf(id)?.toLowerCase();
        const free = provider === undefined ? -1 : unmetered.indexOf(provider);
        return free >= 0 ? free : unmetered.length + (provider === undefined ? 0 : 1);
    },
    innerTools: (call) => (ranTools(call) ?? []).filter((one) => !toolLoaders.includes(one.tool)).map((one) => ({ ...innerTool(one), failed: one.failed })),
    // A subagent's work comes among the chat's updates, marked with its session; a mark with no id is a subagent all the same, never the master.
    childOf: (update) => {
        const child = isObject(update._meta) ? update._meta[childMark] : undefined;
        return child === undefined ? undefined : isObject(child) && typeof child.id === "string" ? child.id : "";
    },
    childrenStarted: (call) => {
        const within = (ranTools(call) ?? []).filter((one) => innerTool(one).kind === "agent").map((one) => one.metadata);
        return [metadataOf(call), ...within].map((metadata) => metadata.sessionID).filter((session) => typeof session === "string");
    },
};

/** A tool a call of `execute` ran: its name, whether it failed, its input and its own metadata. */
interface RanTool
{
    tool: string;
    failed: boolean;
    input: Record<string, unknown>;
    metadata: Record<string, unknown>;
}

/**
 * A tool's name and kind: a command of the rpg server by its own name; `execute` is the rpg server's when it ran, besides the search of the tools, that
 * server's tools alone, and until it ends when its code reaches that server's tools alone; else it is of the kind of what it ran beside them.
 */
function toolOf(name: string, input: Record<string, unknown>, ran: RanTool[] | undefined): { name: string; kind: ToolKind; action?: string; }
{
    if (name.startsWith(rpgPrefix)) {
        const action = commandAction(input);
        return { ...commandOf(name), ...(action === undefined ? {} : { action }) };
    }

    if (name === codeTool && ran !== undefined) {
        // An address that did not open did nothing, as one of OpenCode's own, denied before.
        const did = ran.filter((one) => !toolLoaders.includes(one.tool) && !(one.failed && one.tool === codeFetch));
        return { name, kind: kindOfAll(did.map((one) => innerTool(one).kind)) };
    }

    if (name === codeTool) {
        const kinds = kindsOfCode(input.code);
        return { name, kind: kinds.length === 0 ? "other" : kindOfAll(kinds) };
    }

    const agentKey = Object.hasOwn(agentTools, name) ? agentTools[name] : undefined;

    if (agentKey !== undefined) {
        return { name, kind: input[agentKey] === characterAgent ? "agent" : "other" };
    }

    return { name, kind: builtInKinds[name] ?? "other" };
}

/** A tool `execute` ran: a command of the rpg server, a subagent, or a page opened; any other, one that reads files too, is of kind other. */
function innerTool(ran: RanTool): { name: string; kind: ToolKind; }
{
    if (ran.tool === codeFetch) {
        return { name: ran.tool, kind: typeof ran.input.url === "string" && !ownAddress.test(ran.input.url) ? "fetch" : "other" };
    }

    return Object.hasOwn(agentTools, ran.tool) ? toolOf(ran.tool, ran.input, undefined) : commandOf(ran.tool);
}

/** The kind of a call of `execute` that did things of these kinds: the rpg server's where all are, else the one the table looks at most closely. */
function kindOfAll(kinds: ToolKind[]): ToolKind
{
    return (["other", "agent", "fetch"] as const).find((kind) => kinds.includes(kind)) ?? "rpg";
}

/** A tool as OpenCode names a command it ran: `rpg.status` is the command status of the rpg server. */
function commandOf(tool: string): { name: string; kind: ToolKind; }
{
    return tool.startsWith(rpgPrefix) && tool.length > rpgPrefix.length ? { name: tool.slice(rpgPrefix.length), kind: "rpg" } : { name: tool, kind: "other" };
}

/** The kinds of what a piece of code would do, by the servers, the subagents and the pages it names; none where it is no code, or names none. */
function kindsOfCode(code: unknown): ToolKind[]
{
    if (typeof code !== "string") {
        return [];
    }

    const reached = serversOf(code);
    const agents = reached.filter((server) => Object.hasOwn(agentTools, server)).length;
    // Each subagent the code starts is to name the character's agent: one named any other way may be another.
    const characters = [...code.matchAll(/\b(?:agent|subagent_type)["'`]?\s*:\s*["'`]rpg-character["'`]/g)].length;
    const opens = /\bfetch\s*\(/.test(code) ? [/\bopencode:/i.test(code) ? "other" as const : "fetch" as const] : [];
    return [...reached.map((server): ToolKind => (server === "rpg" ? "rpg" : Object.hasOwn(agentTools, server) && characters >= agents ? "agent" : "other")), ...opens];
}

/** What a piece of code reaches of `tools`, as `tools.rpg` or `tools["rpg"]`: an MCP server, or a tool of OpenCode's own. */
function serversOf(code: string): string[]
{
    // `tools` reached any other way, as through another name, is a server not known: never the rpg server's alone.
    return [...code.matchAll(/\btools\b\s*(?:\.\s*([A-Za-z_$][\w$]*)|\[\s*["'`]([^"'`]*)["'`]\s*\])?/g)].map(([, dotted, quoted]) => dotted ?? quoted ?? "");
}

/** The tools a call of `execute` ran, as its end names them; undefined until it says. */
function ranTools(call: Record<string, unknown>): RanTool[] | undefined
{
    const { toolCalls } = metadataOf(call);
    const ran = Array.isArray(toolCalls) ? toolCalls.filter(isObject) : undefined;
    return ran?.map((one) => ({
        tool: typeof one.tool === "string" ? one.tool : "",
        failed: one.status !== "completed",
        input: isObject(one.input) ? one.input : {},
        metadata: isObject(one.metadata) ? one.metadata : {},
    }));
}

/** What a call's end says of itself beside its answer. */
function metadataOf(call: Record<string, unknown>): Record<string, unknown>
{
    return isObject(call.rawOutput) && isObject(call.rawOutput.metadata) ? call.rawOutput.metadata : {};
}

/**
 * The failure of a turn refused as OpenCode's free models are used up for now, by the name OpenCode gives the error, with when they come back where it
 * says in how long; undefined for any other error.
 */
function freeLimitOf(error: unknown, now: number): Failure | undefined
{
    const data = isObject(error) && isObject(error.data) ? error.data : {};

    if (data.errorName !== freeLimitError) {
        return undefined;
    }

    const wait = data.retryAfterMs;
    const until = typeof wait === "number" && Number.isFinite(wait) && wait > 0 ? new Date(now + wait).toISOString() : undefined;
    return freeLimit(until, wordsOf(error) ?? "free usage limit reached");
}

/** A model's provider, as OpenCode names it before the first slash; undefined for a model named without one. */
function providerOf(id: string): string | undefined
{
    return id.includes("/") ? id.slice(0, id.indexOf("/")) : undefined;
}

/** A call's tool name: OpenCode's own field, else the title it gives. */
function nameOf(call: Record<string, unknown>): string
{
    return typeof call.name === "string" ? call.name : typeof call.title === "string" ? call.title : "";
}
