// The table's limits before a tool runs (T-306): Antigravity runs some of its own tools without asking, which the table can only answer by stopping the
// turn. Its hook, rpg --approve, refuses them before they run, with what to use instead, so that the turn goes on; it reads the table's limits from the
// environment the table starts agy with, which agy gives its hooks.
import { pathsOfCall } from "../acp/index.ts";
import type { MasterOptions, ToolKind } from "../chat.ts";
import { inside, readsOnly } from "../paths.ts";
import { webLine } from "../web.ts";
import { allowedAgents, namedTool, webTools } from "./tools.ts";

/** The table's limits on the master, as its hook reads them: the campaign's folder, the kinds of tools allowed, the folders its own reading may read. */
export interface TableLimits
{
    folder: string;
    allowed: ToolKind[];
    readable: string[];
}

// The variable that holds the limits, in the environment of the master's agy alone: never in a chat the player opens.
const limitsVariable = "RPG_TABLE_LIMITS";

/** The environment of the master's agy, with the table's limits beside it for its hook. */
export function withLimits(options: MasterOptions): NodeJS.ProcessEnv
{
    const limits: TableLimits = { folder: options.folder, allowed: options.allowed, readable: options.readable ?? [] };
    return { ...options.environment, [limitsVariable]: JSON.stringify(limits) };
}

/** The table's limits in a hook's environment; undefined outside the table, as in the player's own Antigravity, or where they do not read. */
export function tableLimits(environment: NodeJS.ProcessEnv): TableLimits | undefined
{
    try {
        const limits = JSON.parse(environment[limitsVariable] ?? "") as Partial<TableLimits>;
        const strings = (value: unknown): value is string[] => Array.isArray(value) && value.every((one) => typeof one === "string");
        return typeof limits.folder === "string" && strings(limits.allowed) && strings(limits.readable) ? limits as TableLimits : undefined;
    } catch {
        return undefined;
    }
}

/**
 * Why the table refuses the master's call before it runs, with what to use instead, by the tool's name and input as the hook hears them, and the chat's
 * session; undefined where the table lets it run, or knows the tool only by the protocol's kind, which the hook does not hear: the table answers it then.
 */
export function refusalBefore(name: string, args: Record<string, unknown>, session: string | undefined, limits: TableLimits): string | undefined
{
    const call = { name, rawInput: args };
    const tool = namedTool(call, session);

    if (tool === undefined) {
        return undefined;
    }

    if (tool.kind === "read") {
        return readRefusal(pathsOfCall(call), limits);
    }

    if (limits.allowed.includes(tool.kind)) {
        return undefined;
    }

    const reason = reasons[name] ?? (tool.kind === "write" ? writing : `The table does not let this chat use ${name}: go on with the rpg tools.`);
    return towardTheWeb.includes(name) ? `${reason}${webLine(webTools, limits.allowed)}` : reason;
}

// What the master hears for a tool the table refuses, by its name: what it may use instead.
const reasons: Record<string, string> = {
    run_command: "No commands at this table: what the game needs is an rpg tool (call_mcp_tool, ServerName rpg), each described in antigravity-cli/mcp/rpg/<tool>.json of your own data. Go on with those.",
    ask_question: "Ask the player with the rpg tool ask, whose buttons are for a roll or a choice of theirs, or in your answer, ending your turn there.",
    manage_task: "Here manage_task may only look at a task, with Action status, or end one of this chat's own: leave the others as they are and go on.",
    schedule: "Here a timer may only wake you once: schedule with DurationSeconds and Prompt, and TimerCondition at most. Go on without another.",
    invoke_subagent: `Here you may start only the subagents ${allowedAgents.join(" and ")}: go on without another.`,
    manage_subagents: "Here manage_subagents may only list your subagents or kill one, with Action list or kill.",
    call_mcp_tool: "Only the rpg server's tools are for this game: go on without the other servers.",
    send_message: "Here a subagent's answer comes to you by itself, and you send it nothing: for another answer, start a new one with invoke_subagent.",
};
// The tools the master may have meant to read something with: their refusals say the web stays open, as a read's does.
const towardTheWeb = ["run_command", "invoke_subagent", "call_mcp_tool"];
const writing = "No file is written by hand here: the campaign changes only through the rpg tools, as write. Go on with those.";

// A read the table lets the master make, or why not: the campaign's folder where reading is allowed, else only the folders its own reading may read.
function readRefusal(paths: unknown[], limits: TableLimits): string | undefined
{
    const allowed = limits.allowed.includes("read")
        ? paths.length > 0 && paths.every((path) => typeof path === "string" && inside(path, limits.folder))
        : readsOnly(paths, limits.folder, limits.readable);
    const path = paths.find((one) => typeof one === "string");
    return allowed
        ? undefined
        : `${path ?? "That"} is not for this chat to read: read the campaign with the rpg tools, as view and find, and the player's files with inbox; to give a picture to a page, pass its file to image, which reads it. Go on with those.${
            webLine(webTools, limits.allowed)
        }`;
}
