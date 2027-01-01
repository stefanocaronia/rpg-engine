// Reading the agent's lines: answers to the table's requests, the agent's own requests, and the session's updates; a line not understood changes nothing.
import type { Failure, ToolKind } from "../chat.ts";
import { agentUnasked, modelSwitched, ranWithoutAsking, readOutside, toolNotAllowed } from "../failures.ts";
import { error, isObject, type Message, result } from "../lines.ts";
import { inside, readsOnly } from "../paths.ts";
import { askToStop, nextBlock, playing, tell, write } from "../state.ts";
import { heardHost } from "./host-turn.ts";
import { pathWords } from "./host.ts";
import { configOption } from "./protocol.ts";
import { askModelAgain } from "./setup.ts";
import type { State, Turn } from "./state.ts";

/** One line of the agent, an object: an answer, a request of the agent's, or an update of the session. */
export function readMessage(state: State, message: Message): void
{
    const hasId = typeof message.id === "number" || typeof message.id === "string";

    if (typeof message.method !== "string") {
        state.requests.answer(message);
    } else if (hasId) {
        readRequest(state, message);
    } else if (message.method === "session/update" && isObject(message.params)) {
        readUpdate(state, message.params);
    }
}

/**
 * The agent asks: a tool's permission is answered by its kind, and for a tool that reads by the paths it asks, always for this once; anything else is
 * refused, so that it never waits. Once the turn is asked to stop, every permission is cancelled, as the protocol wants.
 */
function readRequest(state: State, message: Message): void
{
    const params = isObject(message.params) ? message.params : {};

    if (message.method !== "session/request_permission" || !isObject(params.toolCall)) {
        write(state, error(message.id, -32601, `The table does not handle ${String(message.method)}.`));
        return;
    }

    const turn = state.turn;
    const call = remember(turn, params.toolCall);
    const tool = state.host.toolOf(call, state.session);
    const allowed = turn?.interrupted !== true && mayRun(state, tool, call) === undefined;
    const options = Array.isArray(params.options) ? params.options.filter(isObject) : [];
    // Never an option that lasts beyond this call: with no option for this once, the answer is cancelled.
    const chosen = turn?.interrupted === true ? undefined : options.find((option) => option.kind === (allowed ? "allow_once" : "reject_once"));
    const outcome = chosen === undefined ? { outcome: "cancelled" } : { outcome: "selected", optionId: chosen.optionId };
    write(state, result(message.id, { outcome }));

    if (!allowed && turn !== undefined) {
        turn.refused = true;
    }

    if (allowed && chosen !== undefined && typeof call.toolCallId === "string") {
        turn?.approved.add(call.toolCallId);
    }

    tell(state, { type: "permission", name: tool.name, kind: tool.kind, allowed: allowed && chosen !== undefined });
}

/** Why the table does not let the master use a tool: its kind, or a path it reads outside the campaign's folder; undefined where it may. */
function mayRun(state: State, tool: { name: string; kind: ToolKind; }, call: Message): Failure | undefined
{
    if (!state.allowed.includes(tool.kind)) {
        const read = tool.kind === "read" ? state.host.pathsOf(call).find((path) => typeof path === "string") : undefined;
        return tool.kind === "read" && readsOnlyReadable(state, call) ? undefined : toolNotAllowed(tool.name, read === undefined ? undefined : pathWords(read));
    }

    if (tool.kind !== "read") {
        return undefined;
    }

    const paths = state.host.pathsOf(call);

    // A call that names no path is refused as one outside, since nothing says what it reads.
    if (paths.length === 0) {
        return readOutside(tool.name, undefined);
    }

    const outside = paths.find((path) => typeof path !== "string" || !inside(path, state.folder));
    return outside === undefined ? undefined : readOutside(tool.name, pathWords(outside));
}

/** Whether a read names only files of the folders the table lets the host's own reading read, as the inbox: there a PDF comes with its pictures, which inbox gives as text alone. */
function readsOnlyReadable(state: State, call: Message): boolean
{
    return readsOnly(state.host.pathsOf(call), state.folder, state.readable);
}

function readUpdate(state: State, params: Message): void
{
    const update = isObject(params.update) ? params.update : {};

    if (params.sessionId !== undefined && params.sessionId !== state.session) {
        return;
    }

    const child = state.host.childOf?.(update);
    heardHost(state, update, child);

    if (child !== undefined) {
        return readChild(state, child, update);
    }

    switch (update.sessionUpdate) {
        case "agent_message_chunk":
            return readText(state, update);
        case "tool_call":
        case "tool_call_update":
            return readToolCall(state, update);
        case "config_option_update":
            return readConfig(state, update);
        case "usage_update":
            return readUsage(state, update);
        default:
            return undefined;
    }
}

/** The tokens in the session's context, as OpenCode says them at a turn's end and Antigravity after each request. */
function readUsage(state: State, update: Message): void
{
    if (typeof update.used === "number" && update.used > 0) {
        tell(state, { type: "context", used: update.used });
    }
}

/** A piece of the master's prose: a new block for a new message of the agent, or after a tool. */
function readText(state: State, update: Message): void
{
    const turn = playing(state);
    const content = isObject(update.content) ? update.content : {};

    if (turn === undefined || content.type !== "text" || typeof content.text !== "string" || content.text === "") {
        return;
    }

    const message = typeof update.messageId === "string" ? update.messageId : undefined;

    if (turn.block < 0 || turn.toolSince || (message !== undefined && message !== turn.message)) {
        nextBlock(turn);
    }

    turn.message = message ?? turn.message;
    turn.toolSince = false;
    turn.filled = true;
    tell(state, { type: "text", block: turn.block, text: content.text });
}

/** A tool call and its updates, merged: told started once it runs, then done or failed, with the tools it ran within itself before its own end. */
function readToolCall(state: State, update: Message): void
{
    const turn = playing(state);

    if (turn === undefined || typeof update.toolCallId !== "string" || turn.ended.has(update.toolCallId)) {
        return;
    }

    const id = update.toolCallId;
    const call = remember(turn, update);
    const status = call.status;

    if (status !== "in_progress" && status !== "completed" && status !== "failed") {
        return;
    }

    const tool = turn.started.get(id) ?? state.host.toolOf(call, state.session);

    if (!turn.started.has(id)) {
        turn.started.set(id, tool);
        turn.toolSince = true;
        tell(state, { type: "tool", id, name: tool.name, kind: tool.kind, ...(tool.action === undefined ? {} : { action: tool.action }), state: "started" });
    }

    if (status === "in_progress") {
        return;
    }

    turn.ended.add(id);
    const inners = state.host.innerTools(call);

    for (const [index, inner] of inners.entries()) {
        const innerId = `${id}/${String(index)}`;
        tell(state, { type: "tool", id: innerId, name: inner.name, kind: inner.kind, state: "started" });
        tell(state, { type: "tool", id: innerId, name: inner.name, kind: inner.kind, state: inner.failed ? "failed" : "done" });
    }

    tell(state, { type: "tool", id, name: tool.name, kind: tool.kind, state: status === "completed" ? "done" : "failed" });

    if (status === "completed") {
        ranUnasked(state, turn, id, call, inners);

        // By its end, as the code of a call may not say which subagent it starts.
        if (state.host.toolOf(call, state.session).kind === "agent" && state.allowed.includes("agent")) {
            state.host.childrenStarted?.(call).forEach((child) => state.children.add(child));
        }
    } else if (state.host.refusedBefore?.(call) === true) {
        // The turn goes on: the log says what the master tried, as the path it would have read, where the host said no before it ran.
        const path = state.host.pathsOf(call).find((one) => typeof one === "string");
        state.log(`${state.name} refused the master's ${tool.name} before it ran${path === undefined ? "" : `, on ${pathWords(path)}`}, as the table does.`);
    }
}

/**
 * An update of a subagent's session: its words are never the master's prose, nor its tools the master's; a tool it ran is held to the master's limits,
 * and a session that no subagent the table allows started, nor one starting, stops the turn.
 */
function readChild(state: State, child: string, update: Message): void
{
    const turn = playing(state);

    if (turn === undefined) {
        return;
    }

    const starting = [...turn.started].some(([id, tool]) => tool.kind === "agent" && !turn.ended.has(id));

    if (!state.children.has(child) && !(starting && state.allowed.includes("agent"))) {
        turn.failure = agentUnasked();
        askToStop(state, turn);
        return;
    }

    const id = update.toolCallId;

    if ((update.sessionUpdate !== "tool_call" && update.sessionUpdate !== "tool_call_update") || typeof id !== "string" || turn.ended.has(id)) {
        return;
    }

    const call = remember(turn, update);

    if (call.status === "completed") {
        turn.ended.add(id);
        ranUnasked(state, turn, id, call, state.host.innerTools(call));
    }
}

/** A call that ran, which the table does not let the master use and never allowed, or a tool it ran within itself that the table does not allow, stops the turn, which fails saying so. */
function ranUnasked(state: State, turn: Turn, id: string, call: Message, inners: { name: string; kind: ToolKind; failed: boolean; }[]): void
{
    const ranInner = inners.find((inner) => !inner.failed && !state.allowed.includes(inner.kind));
    const ran = (ranInner === undefined ? undefined : toolNotAllowed(ranInner.name)) ?? (turn.approved.has(id) ? undefined : mayRun(state, state.host.toolOf(call, state.session), call));

    if (ran !== undefined) {
        turn.failure = ranWithoutAsking(ran);
        askToStop(state, turn);
    }
}

/** The agent changed the session's options: another model than the one confirmed fails the turn in course, and is asked again before the next words. */
function readConfig(state: State, update: Message): void
{
    if (!Array.isArray(update.configOptions)) {
        return;
    }

    state.config = update.configOptions;
    const model = configOption(update.configOptions, "model", "model")?.currentValue;

    if (state.model.confirmed === undefined || model === undefined || model === state.model.confirmed) {
        return;
    }

    const turn = playing(state);

    if (turn !== undefined) {
        turn.failure = modelSwitched(String(model), state.model.confirmed);
        askToStop(state, turn);
    }

    askModelAgain(state);
}

/** What the agent said of a call so far, with what it says now: a field it leaves out keeps its value, and its input and places are only ever added to. */
function remember(turn: Turn | undefined, update: Message): Message
{
    const id = typeof update.toolCallId === "string" ? update.toolCallId : undefined;
    const known = id === undefined ? undefined : turn?.calls.get(id);
    const said = Object.fromEntries(Object.entries(update).filter(([, value]) => value !== undefined && value !== null));
    const merged: Message = { ...known, ...said };

    if (isObject(known?.rawInput) && isObject(said.rawInput)) {
        merged.rawInput = { ...known.rawInput, ...said.rawInput };
    }

    if (Array.isArray(known?.locations) && Array.isArray(said.locations)) {
        merged.locations = [...known.locations, ...said.locations];
    }

    if (id !== undefined) {
        turn?.calls.set(id, merged);
    }

    return merged;
}
