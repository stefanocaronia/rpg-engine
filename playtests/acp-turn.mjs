// The master's turns when the table speaks to its host by the Agent Client Protocol (--master-host antigravity): the lines of the table's trace, written
// again in Claude Code's stream shape, so that count-playtest.mjs reads them as it reads Claude Code's. The table's own reading of a call, toolOf of the
// build's src/master/antigravity/tools.ts, names each tool, so that the counts and the table agree.
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

/**
 * What reads the trace turn by turn: given the trace's entries since the last turn, `{ dir, line, t }` as the table writes them, it gives the turn's events
 * in Claude Code's shape, the host's name and version, and what broke the master's isolation, if anything: a tool of an MCP server other than rpg.
 */
export function acpReader(toolOf)
{
    // The master's session, from the first words the table wrote to it; the host, from its answer to initialize; the tokens in the context, as last said.
    const state = { session: undefined, agent: undefined, prompts: new Map(), used: undefined };
    return (entries) => turnOf(entries, state, toolOf);
}

function turnOf(entries, state, toolOf)
{
    const items = [];
    const calls = new Map();
    let text;
    let answer;

    for (const entry of entries) {
        const message = parseJson(entry.line);

        if (message === undefined) {
            continue;
        }

        if (entry.dir === "in") {
            if (message.method === "session/prompt") {
                // The chat may give way to a new one, as after a save loaded: the master is then in its session.
                state.session = message.params?.sessionId;
                state.prompts.set(message.id, Date.parse(entry.t));
                text = undefined;
            }

            continue;
        }

        if (entry.dir !== "out") {
            continue;
        }

        if (message.method === undefined && isObject(message.result?.agentInfo)) {
            state.agent = [message.result.agentInfo.name, message.result.agentInfo.version].filter(Boolean).join(" ");
        }

        if (message.method === undefined && state.prompts.has(message.id)) {
            answer = { ...message, duration: Date.parse(entry.t) - state.prompts.get(message.id) };
            state.prompts.delete(message.id);
            continue;
        }

        const update = message.method === "session/update" && isObject(message.params?.update) ? message.params.update : undefined;

        if (update === undefined) {
            continue;
        }

        const sessionId = message.params.sessionId;
        // A subagent's session, as the character's or the painter's: its words and calls are never the master's.
        const parent = state.session !== undefined && sessionId !== undefined && sessionId !== state.session ? `session:${sessionId}` : undefined;

        if (update.sessionUpdate === "agent_message_chunk" && update.content?.type === "text" && typeof update.content.text === "string") {
            const id = update.messageId ?? "";

            if (text === undefined || text.id !== id || text.parent !== parent || items.at(-1) !== text) {
                text = { kind: "text", id, parent, text: "" };
                items.push(text);
            }

            text.text += update.content.text;
        } else if ((update.sessionUpdate === "tool_call" || update.sessionUpdate === "tool_call_update") && typeof update.toolCallId === "string") {
            const known = calls.get(update.toolCallId);
            const said = Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined && value !== null));
            const merged = { ...known?.call, ...said, ...(isObject(known?.call.rawInput) && isObject(said.rawInput) ? { rawInput: { ...known.call.rawInput, ...said.rawInput } } : {}) };

            if (known === undefined) {
                const item = { kind: "call", parent, call: merged };
                calls.set(update.toolCallId, item);
                items.push(item);
            } else {
                known.call = merged;
            }
        } else if (update.sessionUpdate === "usage_update" && parent === undefined && typeof update.used === "number" && update.used > 0) {
            state.used = update.used;
        }
    }

    giveToSubagents(items, state.session);
    const events = items.flatMap((item) => (item.kind === "text" ? [assistant(item.id, [{ type: "text", text: item.text }], item.parent)] : callEvents(item, state, toolOf)));
    const last = events.findLast((event) => event.type === "assistant" && event.parent_tool_use_id === undefined);

    if (last !== undefined && state.used !== undefined) {
        last.message.usage = { input_tokens: state.used };
    }

    const otherServers = [...calls.values()].map((item) => item.call.rawInput).filter((input) => isObject(input) && typeof input.ServerName === "string" && input.ServerName !== "rpg")
        .map((input) => `${input.ServerName}.${input.ToolName}`);
    const error = answer === undefined ? "no answer to the player's words in the table's trace" : answer.error !== undefined ? String(answer.error.message ?? JSON.stringify(answer.error)) : "";
    const stopReason = answer?.result?.stopReason;
    const result = {
        type: "result",
        subtype: stopReason ?? "error",
        is_error: error !== "",
        result: error || stopReason,
        num_turns: calls.size,
        duration_ms: answer?.duration ?? 0,
        total_cost_usd: 0,
        usage: answer?.result?.usage ?? {},
    };
    return { events: [...events, result], agent: state.agent, isolation: otherServers.length > 0 ? `tools of other servers: ${otherServers.join(", ")}` : "", error };
}

/**
 * The calls agy 1.5.27 asks for in the master's session on behalf of a subagent, their ids prefixed with the subagent's session (T-243): each subagent's
 * are given to the first subagent started before them and not yet given one, as Claude Code gives a subagent's calls to its Agent call; its send_message
 * to the master is its answer.
 */
function giveToSubagents(items, session)
{
    const started = [];
    const owners = new Map();

    for (const item of items) {
        if (item.kind !== "call" || item.parent !== undefined) {
            continue;
        }

        const child = /^(.+):call_/.exec(item.call.toolCallId)?.[1];

        if (child === undefined) {
            if (item.call.name === "invoke_subagent") {
                started.push(item);
            }

            continue;
        }

        if (!owners.has(child)) {
            owners.set(child, started.shift()?.call.toolCallId ?? `session:${child}`);
        }

        item.parent = owners.get(child);
        item.answer = item.call.name === "send_message" && isObject(item.call.rawInput) && item.call.rawInput.Recipient === session;
    }
}

/** A call as Claude Code streams it: its use, then its result; a call with no end in the trace ends as an error saying so; a subagent's answer as its text. */
function callEvents(item, state, toolOf)
{
    const call = item.call;
    const id = call.toolCallId;

    if (item.answer === true) {
        return [assistant(id, [{ type: "text", text: String(call.rawInput.Message ?? "") }], item.parent)];
    }

    const { name, input } = claudeName(call, toolOf(call, state.session));
    const ended = call.status === "completed" || call.status === "failed";
    const content = ended ? outputOf(call) : "(the call has no end in the table's trace)";
    return [
        assistant(id, [{ type: "tool_use", id, name, input }], item.parent),
        { type: "user", ...(item.parent === undefined ? {} : { parent_tool_use_id: item.parent }), message: { content: [{ type: "tool_result", tool_use_id: id, content: [{ type: "text", text: content }], is_error: call.status !== "completed" }] } },
    ];
}

/**
 * A call's name and input as the counts read them: a tool of a server as mcp__<server>__<tool> with its arguments; a command of rpg the table knows by
 * another name, by its name; the character agent as Claude Code's Agent; any other by the host's own name, with its input.
 */
function claudeName(call, tool)
{
    const input = isObject(call.rawInput) ? call.rawInput : {};

    if (call.name === "call_mcp_tool") {
        return { name: `mcp__${String(input.ServerName)}__${String(input.ToolName)}`, input: isObject(input.Arguments) ? input.Arguments : {} };
    }

    if (tool.kind === "rpg" && call.name !== "read_file") {
        return { name: `mcp__rpg__${tool.name}`, input };
    }

    if (call.name === "invoke_subagent" && input.TypeName === "rpg-character") {
        return { name: "Agent", input: { subagent_type: "rpg-character", ...input } };
    }

    return { name: String(call.name ?? call.title ?? "unknown"), input };
}

/** What a call gave: its text, or the file a long answer was kept in, read where it still is. */
function outputOf(call)
{
    const parts = (Array.isArray(call.content) ? call.content : []).map((part) => part?.content).filter(isObject);
    const texts = parts.filter((part) => part.type === "text").map((part) => part.text);
    const link = parts.find((part) => part.type === "resource_link" && typeof part.uri === "string")?.uri;
    const kept = link === undefined ? undefined : keptOutput(link);

    if (kept !== undefined) {
        return kept;
    }

    return texts.join("\n") || (typeof call.rawOutput === "string" ? call.rawOutput : call.rawOutput === undefined ? "" : JSON.stringify(call.rawOutput));
}

function keptOutput(uri)
{
    try {
        const path = fileURLToPath(uri);
        return existsSync(path) ? readFileSync(path, "utf8") : undefined;
    } catch {
        return undefined;
    }
}

function assistant(id, content, parent)
{
    return { type: "assistant", ...(parent === undefined ? {} : { parent_tool_use_id: parent }), message: { id, content } };
}

function isObject(value)
{
    return typeof value === "object" && value !== null && !Array.isArray(value);
}

function parseJson(text)
{
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}
