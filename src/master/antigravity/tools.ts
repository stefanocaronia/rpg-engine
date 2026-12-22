// Antigravity's tools as the table reads them: a tool by its own name where the table knows it, else by the protocol's kind; a command of rpg by its name.
// The table's reading of a call and the hook's refusal before one runs (hook.ts) read them here alike.
import { kindOfCall } from "../acp/index.ts";
import { commandAction, type ToolKind } from "../chat.ts";

/** The subagents the master may start: a character played apart, and the painter of the pictures, Antigravity's way to make one. */
export const allowedAgents = ["rpg-character", "image-generator"];

/**
 * Antigravity's tools that read the web, as the master is told where the table refuses another: a search alone, as `agy acp` gives the master no tool that
 * opens a page (agy 1.5.27, T-580).
 */
export const webTools = "search_web, which tells what a search finds about a page and never opens it";

// A tool of the rpg server, by the names a host gives one: mcp__rpg__status, rpg.status, rpg_status, rpg/status, or the title "rpg: status"; and as agy
// 1.5.17 names one with many sessions in a process, mcp_rpg_status, with a suffix of eight hex digits or none (Chesspal, 2026-11-26; not seen here yet).
const rpgTool = /^(?:mcp__?)?rpg(?:__|[._/]|:\s*)([a-z][\w-]*?)(?:_[0-9a-f]{8})?$/i;

// The protocol's kinds that change something on the computer: what such a call is named or titled never makes it a command of rpg.
const actingKinds = ["execute", "edit", "delete", "move"];

// Antigravity's own tools, by the names the table and its hook saw it give; write_to_file and the other writers are from its other modes, and of a kind
// never allowed; the readers beside read_file are held to the folders as it is. ask_question asks the player in Antigravity's own way, and update_steps
// keeps a plan of the turn (agy 1.5.18, Chesspal): the table shows neither. Any other is read by the protocol's kind. An MCP tool, a reading and the
// subagents are read from their input, by the name Antigravity gives, never by a title. read_url_content, a page of the web read, is a tool of its other
// modes: known here, so that a master given it one day may use it. search_web comes of the protocol's kind search, held to the folder as a read, and the painter's
// generate_image, asked in the master's session, of kind other (agy 1.5.27, T-243): by their names, a search of the web and a picture.
const builtInKinds: Record<string, ToolKind> = {
    run_command: "shell",
    write_file: "write",
    write_to_file: "write",
    replace_file_content: "write",
    multi_replace_file_content: "write",
    edit_file: "write",
    view_file: "read",
    view_file_outline: "read",
    list_dir: "read",
    list_directory: "read",
    find_by_name: "read",
    grep_search: "read",
    read_url_content: "fetch",
    search_web: "web",
    generate_image: "image",
    ask_question: "other",
    update_steps: "other",
};
const inputTools = ["call_mcp_tool", "invoke_subagent", "manage_subagents", "manage_task", "schedule", "read_file", "send_message"];

// What the master may do with its subagents.
const agentActions = ["list", "kill"];
// How the master waits for a subagent it started, as agy 1.5.17 was seen to: a timer that wakes it once, its fields those alone (one that repeats would
// spend the player's quota by itself), with what wakes it, as agy 1.5.24 adds (TimerCondition "any", the timer or the subagent's end); a look at a
// subagent's task, which changes nothing; and the end of a task of its own chat, as of its timer once the subagent answered (agy, 2026-11-28).
const timerFields = ["DurationSeconds", "Prompt", "TimerCondition"];
const taskActions = ["status"];
const ownTaskActions = ["kill"];

// The description of an rpg tool, which Antigravity keeps in its own folder and reads before it calls one: as its hook reads it (src/server/approver.ts).
const rpgDescription = /[\\/]antigravity-cli[\\/]mcp[\\/]rpg[\\/][\w-]+\.(?:json|md)$/i;
// The files of a tool's answer Antigravity keeps: its text, and the pictures it gave.
const answerFile = /^(?:output\.txt|media_\d+\.(?:png|jpe?g|gif|webp))$/;

/**
 * A call's name for the table and its kind: a tool of Antigravity's read from its input, by the name it gives; else a call that changes something by
 * the protocol's kind, whatever its name or title; then a tool of Antigravity's own by its name; then a command of the rpg server by its own name,
 * whether the host names it or titles it so.
 */
export function toolOf(call: Record<string, unknown>, session: string | undefined): { name: string; kind: ToolKind; action?: string; }
{
    const first = [call.name, call.title].find((one) => typeof one === "string") ?? "";
    const fromInput = typeof call.name === "string" && inputTools.includes(call.name);

    if (!fromInput && typeof call.kind === "string" && actingKinds.includes(call.kind)) {
        return { name: first, kind: kindOfCall(call) };
    }

    return namedTool(call, session) ?? { name: first, kind: kindOfCall(call) };
}

/**
 * A call's name and kind by its names and input alone, as Antigravity's hook hears it, with no kind of the protocol: undefined for a tool the table
 * knows only by that kind.
 */
export function namedTool(call: Record<string, unknown>, session: string | undefined): { name: string; kind: ToolKind; action?: string; } | undefined
{
    const names = [call.name, call.title].filter((one) => typeof one === "string") as string[];

    if (typeof call.name === "string" && inputTools.includes(call.name)) {
        return toolOfInput(call.name, call, session);
    }

    const own = names.find((name) => Object.hasOwn(builtInKinds, name));

    if (own !== undefined) {
        return { name: own, kind: builtInKinds[own] };
    }

    for (const name of names) {
        const command = rpgTool.exec(name.trim())?.[1];

        if (command !== undefined) {
            return { name: command, kind: "rpg" };
        }
    }

    return undefined;
}

/**
 * A call of Antigravity's own read from its input, by the fields agy 1.5.17 gives: a tool of the rpg server is rpg's, any other server's of kind other;
 * reading a tool's description, or what a tool of this chat answered, which Antigravity keeps in its own folder, is rpg's; the subagents the table
 * allows, listing or stopping them, a timer that wakes the master once, a look at a subagent's task, the end of a task of its own chat and a subagent's
 * answer sent to the chat, are the agent's.
 * Where its input names them otherwise, the call is of kind other, never allowed.
 */
function toolOfInput(name: string, call: Record<string, unknown>, session: string | undefined): { name: string; kind: ToolKind; action?: string; }
{
    const input = typeof call.rawInput === "object" && call.rawInput !== null ? call.rawInput as Record<string, unknown> : {};

    if (name === "call_mcp_tool") {
        const action = commandAction(input.Arguments);
        return input.ServerName === "rpg" ? { name: typeof input.ToolName === "string" ? input.ToolName : name, kind: "rpg", ...(action === undefined ? {} : { action }) } : { name, kind: "other" };
    }

    if (name === "read_file") {
        const own = typeof input.Path === "string" && (rpgDescription.test(input.Path) || isAnswerOf(input.Path, session));
        return { name, kind: own ? "rpg" : "read" };
    }

    if (name === "invoke_subagent") {
        return { name, kind: typeof input.TypeName === "string" && allowedAgents.includes(input.TypeName) ? "agent" : "other" };
    }

    // How a subagent answers the master, as agy 1.5.27 asks for it in the master's session: to the chat's session alone (T-243).
    if (name === "send_message") {
        return { name, kind: session !== undefined && input.Recipient === session ? "agent" : "other" };
    }

    if (name === "schedule") {
        const once = Object.keys(input).every((field) => timerFields.includes(field)) && typeof input.DurationSeconds === "number" && typeof input.Prompt === "string"
            && (input.TimerCondition === undefined || typeof input.TimerCondition === "string");
        return { name, kind: once ? "agent" : "other" };
    }

    if (name === "manage_task") {
        const own = session !== undefined && typeof input.TaskId === "string" && input.TaskId.startsWith(`${session}/`);
        const actions = own ? [...taskActions, ...ownTaskActions] : taskActions;
        return { name, kind: typeof input.Action === "string" && actions.includes(input.Action) ? "agent" : "other" };
    }

    return { name, kind: typeof input.Action === "string" && agentActions.includes(input.Action) ? "agent" : "other" };
}

/**
 * Whether a path is where Antigravity keeps what a tool of the chat's session answered: .gemini/antigravity-cli/brain/<session>/.system_generated/steps/<n>/
 * output.txt, or media_<k>.<ext>, a picture of the answer, as one the inbox gave, which it reads again (agy, 2026-12-06).
 */
function isAnswerOf(path: string, session: string | undefined): boolean
{
    const parts = path.split(/[\\/]/);
    const at = parts.length - 8;
    const expected = [".gemini", "antigravity-cli", "brain", session, ".system_generated", "steps"];
    return session !== undefined && at >= 0 && expected.every((part, index) => parts[at + index] === part) && /^\d+$/.test(parts[at + 6]) && answerFile.test(parts[at + 7]);
}
