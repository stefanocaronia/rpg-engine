// The master's turns when the table drives Codex (--master-host codex): the lines of the table's trace, Codex's app-server protocol, written again in
// Claude Code's stream shape, so that count-playtest.mjs reads them as it reads Claude Code's. A subagent's thread is given to the Agent call that started it.
/**
 * What reads the trace turn by turn: given the trace's entries since the last turn, `{ dir, line, t }` as the table writes them, it gives the turn's events
 * in Claude Code's shape, Codex's name and version, and what broke the master's isolation, if anything: another MCP server than rpg, rpg never ready, or
 * another model than `model`.
 */
export function codexReader(model)
{
    // The master's thread and model, from the table's opening of it; the requests the table wrote, by id; each subagent's thread, its Agent call and role.
    const state = { thread: undefined, model: undefined, agent: undefined, asked: new Map(), children: new Map(), servers: new Set(), rpgReady: false, lastText: new Map() };
    return (entries) => turnOf(entries, state, model);
}

function turnOf(entries, state, model)
{
    const turn = { events: [], uses: new Map(), started: undefined, ended: [], usage: undefined, otherTools: [] };

    for (const entry of entries) {
        const message = parseJson(entry.line);

        if (message === undefined) {
            continue;
        }

        if (entry.dir === "in") {
            if (typeof message.method === "string" && message.id !== undefined) {
                state.asked.set(message.id, { method: message.method, params: isObject(message.params) ? message.params : {} });
            }

            if (message.method === "turn/start") {
                turn.started ??= Date.parse(entry.t);
            }

            continue;
        }

        if (entry.dir !== "out") {
            continue;
        }

        if (message.method === undefined && message.id !== undefined) {
            readAnswer(message, entry, state, turn);
        } else if (isObject(message.params)) {
            readNotification(message.method, message.params, entry, state, turn);
        }
    }

    return turnResult(state, turn, model);
}

/** The answer to a request of the table's: Codex's version, the master's thread and model, a subagent's role, a turn begun. */
function readAnswer(message, entry, state, turn)
{
    const request = state.asked.get(message.id);
    state.asked.delete(message.id);
    const result = isObject(message.result) ? message.result : {};

    if (request === undefined) {
        return;
    }

    if (request.method === "initialize" && typeof result.userAgent === "string") {
        state.agent = `Codex ${/\/(\d+\.\d+\.\d+\S*)/.exec(result.userAgent)?.[1] ?? result.userAgent}`;
    } else if ((request.method === "thread/start" || request.method === "thread/resume") && isObject(result.thread)) {
        state.thread = result.thread.id;
        state.model = result.model;
    } else if (request.method === "thread/read" && isObject(result.thread)) {
        const use = state.children.get(request.params.threadId);

        if (use !== undefined && typeof result.thread.agentRole === "string") {
            use.input.subagent_type = result.thread.agentRole;
        }
    } else if (request.method === "turn/start" && message.error !== undefined) {
        turn.ended.push({ status: "failed", why: String(message.error.message ?? JSON.stringify(message.error)), t: Date.parse(entry.t) });
    }
}

function readNotification(method, params, entry, state, turn)
{
    const own = params.threadId === state.thread;

    if (method === "mcpServer/startupStatus/updated" && typeof params.name === "string") {
        state.servers.add(params.name);
        state.rpgReady ||= params.name === "rpg" && params.status === "ready";
    } else if (method === "thread/tokenUsage/updated" && own && isObject(params.tokenUsage)) {
        turn.usage = params.tokenUsage;
    } else if (method === "turn/completed" && own && isObject(params.turn)) {
        const why = isObject(params.turn.error) ? String(params.turn.error.message ?? JSON.stringify(params.turn.error)) : undefined;
        turn.ended.push({ status: params.turn.status, why, t: Date.parse(entry.t) });
    } else if ((method === "item/started" || method === "item/completed") && isObject(params.item)) {
        readItem(params.item, method === "item/completed", own ? undefined : parentOf(state, params.threadId), state, turn);
    }
}

/** A subagent's thread is its Agent call's; one never started in this run, by its thread. */
function parentOf(state, thread)
{
    return state.children.get(thread)?.id ?? `thread:${thread}`;
}

/**
 * An item of a thread: the master's prose as text, its notes between tools (commentary) as thinking, the player never reading them; a tool as its use when it
 * starts and its result when it ends; a subagent as Agent, its answer the last text of its thread; a summary of the thread as Claude Code's compaction.
 */
function readItem(item, completed, parent, state, turn)
{
    if (item.type === "agentMessage") {
        if (completed && typeof item.text === "string" && item.text !== "") {
            const block = item.phase === "commentary" ? { type: "thinking", thinking: item.text } : { type: "text", text: item.text };
            turn.events.push(assistant(item.id, [block], parent));

            if (parent !== undefined && block.type === "text") {
                state.lastText.set(parent, item.text);
            }
        }

        return;
    }

    if (item.type === "contextCompaction") {
        if (completed) {
            turn.events.push({ type: "system", subtype: "compact_boundary", ...(parent === undefined ? {} : { parent_tool_use_id: parent }) });
        }

        return;
    }

    if (item.type === "subAgentActivity") {
        readSubagent(item, parent, state, turn);
        return;
    }

    const call = callOf(item);

    if (call === undefined) {
        return;
    }

    if (!turn.uses.has(item.id)) {
        const use = { type: "tool_use", id: item.id, name: call.name, input: call.input };
        turn.uses.set(item.id, use);
        turn.events.push(assistant(item.id, [use], parent));

        if (call.server !== undefined && call.server !== "rpg") {
            turn.otherTools.push(call.name);
        }
    }

    if (completed) {
        turn.events.push(toolResult(item.id, call.content, call.failed, parent));
    }
}

/** A subagent the master starts, as Claude Code's Agent call, its role once the table asked it; its end, the call's result with its last words. */
function readSubagent(item, parent, state, turn)
{
    const thread = item.agentThreadId;

    if (item.kind === "started" && !turn.uses.has(item.id)) {
        const use = { type: "tool_use", id: item.id, name: "Agent", input: { description: String(item.agentPath ?? ""), ...(item.model ? { model: item.model } : {}) } };
        turn.uses.set(item.id, use);
        state.children.set(thread, use);
        turn.events.push(assistant(item.id, [use], parent));
    } else if (item.kind === "completed" && !turn.uses.has(item.id)) {
        // The end of the subagent's run, under an id of its own: the result of the call that started it.
        turn.uses.set(item.id, true);
        const call = state.children.get(thread);
        const id = call?.id ?? `thread:${thread}`;
        turn.events.push(toolResult(id, [{ type: "text", text: state.lastText.get(id) ?? "" }], false, parent));
    }
}

/** An item that is a tool: its name as the counts read it, its input, and once it ended, what it gave and whether it failed; undefined for any other. */
function callOf(item)
{
    const ended = item.status === undefined || item.status === "completed";

    switch (item.type) {
        case "mcpToolCall":
            return {
                name: `mcp__${String(item.server)}__${String(item.tool)}`,
                server: item.server,
                input: isObject(item.arguments) ? item.arguments : {},
                content: Array.isArray(item.result?.content) ? item.result.content : [{ type: "text", text: String(item.error?.message ?? "") }],
                failed: !ended || item.result?.isError === true || present(item.error),
            };
        case "commandExecution":
            return { name: "Bash", input: { command: item.command }, content: [{ type: "text", text: String(item.aggregatedOutput ?? "") }], failed: !ended || (present(item.exitCode) && item.exitCode !== 0) };
        case "collabAgentToolCall":
            return { name: String(item.tool ?? "collabAgentToolCall"), input: { receiverThreadIds: item.receiverThreadIds ?? [], ...(item.prompt ? { prompt: item.prompt } : {}) }, content: [{ type: "text", text: JSON.stringify(item.agentsStates ?? {}) }], failed: !ended };
        case "fileChange":
        case "webSearch":
        case "imageView":
        case "imageGeneration":

        case "dynamicToolCall": {
            const { id, type, status, result, ...input } = item;
            return { name: type, input, content: [{ type: "text", text: typeof result === "string" ? result.slice(0, 2000) : JSON.stringify(result ?? status ?? "") }], failed: type === "imageGeneration" ? present(item.failure) : !ended };
        }

        default:
            return undefined;
    }
}

/** The turn as the run reads it: its events with Claude Code's result at the end, Codex's name, what broke the isolation and what went wrong. */
function turnResult(state, turn, model)
{
    const last = turn.ended.at(-1);
    const masterUses = turn.events.filter((event) => event.type === "assistant" && event.parent_tool_use_id === undefined && event.message.content[0]?.type === "tool_use");
    const lastMessage = turn.events.findLast((event) => event.type === "assistant" && event.parent_tool_use_id === undefined);
    const used = isObject(turn.usage?.last) ? turn.usage.last : undefined;

    // The context as the master's last request read it, on its last message, as Claude Code gives it.
    if (lastMessage !== undefined && used !== undefined) {
        const cached = used.cachedInputTokens ?? 0;
        lastMessage.message.usage = { input_tokens: (used.inputTokens ?? 0) - cached, cache_read_input_tokens: cached, output_tokens: used.outputTokens ?? 0 };
    }

    const error = last === undefined
        ? "no end of the master's turn in the table's trace"
        : last.status === "completed"
        ? ""
        : last.status === "interrupted"
        ? "the master's turn was interrupted"
        : last.why ?? `the master's turn ended ${String(last.status)}`;
    const result = {
        type: "result",
        subtype: last?.status ?? "error",
        is_error: error !== "",
        result: error || last?.status,
        num_turns: masterUses.length,
        duration_ms: last === undefined || turn.started === undefined ? 0 : last.t - turn.started,
        total_cost_usd: 0,
        usage: isObject(turn.usage?.total) ? turn.usage.total : {},
    };
    return { events: [...turn.events, result], agent: state.agent, isolation: isolationOf(state, turn, model), error };
}

/** What breaks the master's isolation: another MCP server than rpg, started or called; rpg never ready; another model than the one asked. */
function isolationOf(state, turn, model)
{
    const others = [...state.servers].filter((name) => name !== "rpg");
    const problems = [
        ...(others.length > 0 ? [`MCP servers: ${others.join(", ")}`] : []),
        ...(turn.otherTools.length > 0 ? [`tools of other servers: ${turn.otherTools.join(", ")}`] : []),
        ...(state.rpgReady ? [] : ["the rpg server never ready"]),
        ...(model !== undefined && state.model !== undefined && state.model !== model ? [`model ${state.model}`] : []),
        ...(state.thread === undefined ? ["no thread of the master in the table's trace"] : []),
    ];
    return problems.join("; ");
}

function assistant(id, content, parent)
{
    return { type: "assistant", ...(parent === undefined ? {} : { parent_tool_use_id: parent }), message: { id, content } };
}

function toolResult(id, content, failed, parent)
{
    return { type: "user", ...(parent === undefined ? {} : { parent_tool_use_id: parent }), message: { content: [{ type: "tool_result", tool_use_id: id, content, is_error: failed }] } };
}

function present(value)
{
    return value !== undefined && value !== null;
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
