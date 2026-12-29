// Reading Claude Code's lines: one function per type of message; a line not understood changes nothing.
import type { Failure, ToolKind } from "../chat.ts";
import { effortNotTaken, hostSaid, modelFailed, modelNotTaken, modelOther, modelStayed, modelSwitched, notSignedIn, ranWithoutAsking, readOutside, serverFailed, toolNotAllowed } from "../failures.ts";
import { isObject, type Message } from "../lines.ts";
import { askToStop, endTurn, nextBlock, playing, refused, tell, write } from "../state.ts";
import { webLine } from "../web.ts";
import { pathOutside } from "./paths.ts";
import { serverFile, serverName } from "./program.ts";
import { controlAnswer, controlError, toolLoaders, toolOf, webTools } from "./protocol.ts";
import { changeRefused, effortRefused, modelConfirmed, modelReady, modelRefused, newTurn, roomAnswered, serverAnswered, type State, type Turn, writeStop } from "./state.ts";

// How Claude Code marks the message of its own it answers a turn with, instead of the model's, where the player is not signed in.
const authenticationFailed = "authentication_failed";

/** One line of the host, an object: one function per type of message. */
export function readMessage(state: State, message: Message): void
{
    switch (message.type) {
        case "control_request":
            return readControlRequest(state, message);
        case "control_response":
            return readControlResponse(state, message);
        case "system":
            return readSystem(state, message);
        case "stream_event":
            return readStreamEvent(state, message);
        case "assistant":
            return readAssistant(state, message);
        case "user":
            return readToolResults(state, message);
        case "result":
            return readResult(state, message);
        default:
            return undefined;
    }
}

/** The host asks: a tool's permission is answered by its kind, and for a tool that reads by the paths it asks; anything else is refused, so that the host never waits. */
function readControlRequest(state: State, message: Message): void
{
    const id = message.request_id;
    const request = isObject(message.request) ? message.request : {};

    // A request with no id can get no answer.
    if (typeof id !== "string") {
        return;
    }

    if (request.subtype !== "can_use_tool" || typeof request.tool_name !== "string") {
        write(state, controlError(id, `The table does not handle ${String(request.subtype)}.`));
        return;
    }

    const tool = toolOf(request.tool_name, request.input);
    const kindAllowed = state.allowed.includes(tool.kind);
    const outside = kindAllowed && tool.kind === "read" ? pathOutside(request.tool_name, request.input, state.folder) : undefined;
    const allowed = kindAllowed && outside === undefined;
    const refused = outside === undefined
        ? `The table does not let this chat use ${request.tool_name}: it works with the rpg commands.${webLine(webTools, state.allowed)}`
        : `The table lets this chat read only the campaign's folder: ${request.tool_name} asked for ${outside}.${webLine(webTools, state.allowed)}`;
    const answer = allowed ? { behavior: "allow", updatedInput: request.input } : { behavior: "deny", message: refused };
    write(state, controlAnswer(id, answer));
    tell(state, { type: "permission", name: tool.name, kind: tool.kind, allowed });
}

/** The host answers the table: only the model's, the effort's, the game server's and the context's answers matter; the interrupt's is told by the turn's result. */
function readControlResponse(state: State, message: Message): void
{
    const response = isObject(message.response) ? message.response : {};

    if (state.server !== undefined && response.request_id === state.server.request) {
        serverAnswered(state, response);
        return;
    }

    if (state.room !== undefined && response.request_id === state.room) {
        roomAnswered(state, response);
        return;
    }

    if (state.model.effortRequest !== undefined && response.request_id === state.model.effortRequest) {
        if (response.subtype === "success") {
            modelReady(state);
        } else {
            effortRefused(state, effortNotTaken(String(state.model.effort), typeof response.error === "string" ? response.error : undefined));
        }

        return;
    }

    if (response.request_id !== state.model.request || state.model.confirmed !== undefined) {
        return;
    }

    const asked = state.model.asked;
    const answered = isObject(response.response) ? response.response.model : undefined;
    const before = state.model.before?.confirmed;

    if (response.subtype !== "success") {
        changeRefused(state, modelNotTaken(asked, typeof response.error === "string" ? response.error : undefined));
    } else if (typeof answered === "string" && (answered === asked || answered.includes(asked))) {
        modelConfirmed(state, answered);
    } else if (typeof answered === "string" && answered === before) {
        // The host stayed on the model it ran: the change was not taken, and the chat goes on with it.
        changeRefused(state, modelStayed(asked, answered));
    } else {
        modelRefused(state, modelOther(asked, answered));
    }
}

/**
 * A turn's start names the game's server, the session and the model: a server that failed to start, as one that went after the chat opened, ends the chat,
 * the turn stopped; another model than the one confirmed stops the turn.
 */
function readSystem(state: State, message: Message): void
{
    const turn = state.turn;

    if (message.subtype !== "init" || turn === undefined || turn.held !== undefined || turn.failure !== undefined) {
        return;
    }

    const servers = Array.isArray(message.mcp_servers) ? message.mcp_servers.filter(isObject) : [];

    if (servers.some((server) => server.name === serverName && server.status === "failed")) {
        writeStop(state);
        refused(state, serverFailed(serverFile, state.server?.command, undefined));
        return;
    }

    const model = message.model;
    const session = message.session_id;

    // The same model may be named with a suffix here and without it in the answer, as for a longer context: one name within the other is the same model.
    if (typeof model !== "string" || model === "" || state.model.confirmed === undefined || !(model.includes(state.model.confirmed) || state.model.confirmed.includes(model))) {
        turn.failure = modelSwitched(String(model), String(state.model.confirmed));
        askToStop(state, turn);
        return;
    }

    if (typeof session === "string" && (state.told?.session !== session || state.told.model !== model)) {
        state.told = { session, model };
        tell(state, { type: "session", session, model });
    }
}

/** The master's prose in pieces: a new block of text, then its deltas. A message begun while no turn runs opens a turn of the host's own. */
function readStreamEvent(state: State, message: Message): void
{
    const event = isObject(message.event) ? message.event : undefined;

    if (state.turn === undefined && state.ready && event?.type === "message_start" && !ofSubagent(message)) {
        // As Claude Code goes on by itself to tell a background task's end, or where a hook of the player's wakes it.
        state.turn = newTurn();
        tell(state, { type: "turnStart", by: "host" });
    }

    const turn = masterTurn(state, message);

    if (turn === undefined || event === undefined) {
        return;
    }

    if (event.type === "message_start" && isObject(event.message) && typeof event.message.id === "string") {
        turn.message = event.message.id;
    } else if (event.type === "content_block_start" && isObject(event.content_block) && event.content_block.type === "text") {
        nextBlock(turn);
    } else if (event.type === "content_block_delta" && isObject(event.delta) && event.delta.type === "text_delta" && typeof event.delta.text === "string" && event.delta.text !== "") {
        const id = typeof message.api_message_id === "string" ? message.api_message_id : turn.message;

        if (id !== undefined) {
            turn.streamed.add(id);
        }

        if (turn.block < 0) {
            nextBlock(turn);
        }

        turn.filled = true;
        tell(state, { type: "text", block: turn.block, text: event.delta.text });
    }
}

/**
 * A whole message of the master: its tools start; its text is told only when none of it came in pieces, its narration always, as the master's work.
 * A thinking block that is no narration is the master's own, never told. A message the host writes itself as the player is
 * not signed in is never the master's words: the chat ends, saying so.
 */
function readAssistant(state: State, message: Message): void
{
    const turn = masterTurn(state, message);
    const body = isObject(message.message) ? message.message : undefined;

    if (turn !== undefined && message.error === authenticationFailed) {
        refused(state, notSignedIn(state.name));
        return;
    }

    if (body !== undefined && !ofSubagent(message)) {
        tellContext(state, body.usage);
    }

    if (turn === undefined || body === undefined || !Array.isArray(body.content)) {
        return;
    }

    // An error of the API the host words itself, as a limit of use reached: the turn fails with its words, once, and they are never the master's.
    if (message.is_api_error_message === true) {
        const said = body.content.filter(isObject).flatMap((block) => (block.type === "text" && typeof block.text === "string" ? [block.text] : [])).join(" ").trim();
        turn.failure ??= said === "" ? modelFailed(String(message.error)) : hostSaid(said);
        return;
    }

    const id = typeof body.id === "string" ? body.id : undefined;
    const narrated = Array.isArray(message.narration_block_indexes) ? message.narration_block_indexes : [];

    for (const [index, block] of body.content.entries()) {
        if (!isObject(block)) {
            continue;
        }

        if (block.type === "thinking" && typeof block.thinking === "string" && narrated.includes(index)) {
            // What the master writes between calls, which the API hands over summed up in a line, a thinking block Claude Code marks, never in pieces: their
            // work (T-511). The exact words reach the player only in a call's `told`, or after the last call.
            tellWholeText(state, turn, undefined, block.thinking.trim(), true);
        } else if (block.type === "tool_use" && typeof block.id === "string" && typeof block.name === "string" && !turn.tools.has(block.id)) {
            const tool = toolOf(block.name, block.input);
            const refused = refusal(state, block.name, tool.kind, block.input);
            turn.tools.set(block.id, refused === undefined ? tool : { ...tool, refused });
            tell(state, { type: "tool", id: block.id, name: tool.name, kind: tool.kind, ...(tool.action === undefined ? {} : { action: tool.action }), state: "started" });
        } else if (block.type === "text" && typeof block.text === "string") {
            tellWholeText(state, turn, id, block.text);
        }
    }
}

/** The results of the master's tools: done, or failed. One that ran, which the table does not let the master use, stops the turn, which fails saying so. */
function readToolResults(state: State, message: Message): void
{
    const turn = masterTurn(state, message);
    const content = isObject(message.message) ? message.message.content : undefined;

    if (turn === undefined || !Array.isArray(content)) {
        return;
    }

    for (const block of content.filter(isObject)) {
        const id = block.tool_use_id;

        const tool = typeof id === "string" ? turn.tools.get(id) : undefined;

        if (block.type === "tool_result" && typeof id === "string" && tool !== undefined && !turn.ended.has(id)) {
            turn.ended.add(id);
            tell(state, { type: "tool", id, name: tool.name, kind: tool.kind, state: block.is_error === true ? "failed" : "done" });

            if (block.is_error !== true && tool.refused !== undefined && turn.failure === undefined) {
                turn.failure = ranWithoutAsking(tool.refused);
                askToStop(state, turn);
            }
        }
    }
}

/** Why the table does not let the master use a tool: its kind, or a path it reads outside the campaign's folder; undefined where it may, or the tool only loads others. */
function refusal(state: State, name: string, kind: ToolKind, input: unknown): Failure | undefined
{
    if (toolLoaders.includes(name)) {
        return undefined;
    }

    if (!state.allowed.includes(kind)) {
        return toolNotAllowed(name);
    }

    const outside = kind === "read" ? pathOutside(name, input, state.folder) : undefined;
    return outside === undefined ? undefined : readOutside(name, outside);
}

/**
 * The turn's end: done, interrupted when the table asked it, else failed with the host's words. The end of a turn of the host's own, begun as the player's
 * words were written, leaves theirs open, whose answer comes next; unless it was asked to stop, which dropped the words too.
 */
function readResult(state: State, message: Message): void
{
    const turn = state.turn;

    if (turn === undefined || turn.held !== undefined) {
        return;
    }

    if (!endsTurn(message, turn) && !turn.interrupted) {
        turn.failure = undefined;
        return;
    }

    if (turn.failure !== undefined) {
        endTurn(state, "failed", turn.failure);
    } else if (turn.interrupted) {
        endTurn(state, "interrupted");
    } else if (message.subtype === "success" && message.is_error !== true) {
        endTurn(state, "done");
    } else {
        endTurn(state, "failed", hostSaid(typeof message.result === "string" && message.result.trim() !== "" ? message.result : String(message.subtype)));
    }
}

/**
 * Whether a result ends the turn, by what the host says it answers: the ids of the player's words, or, where it names none, as an older Claude Code, what
 * began it, which is named only where it was not the player's words. A turn of the host's own ends with any.
 */
function endsTurn(result: Message, turn: Turn): boolean
{
    if (turn.words === undefined) {
        return true;
    }

    const answered = Array.isArray(result.user_message_uuids) ? result.user_message_uuids : [result.user_message_uuid].filter((id) => id !== undefined);
    const origin = isObject(result.origin) ? result.origin.kind : undefined;
    return answered.length > 0 ? answered.includes(turn.words) : origin === undefined || origin === "human";
}

/** The tokens of the master's context as a message of theirs leaves it: what it read anew, what it wrote to the cache and what it read from there; none of a subagent's. */
function tellContext(state: State, usage: unknown): void
{
    if (!isObject(usage)) {
        return;
    }

    const used = ["input_tokens", "cache_creation_input_tokens", "cache_read_input_tokens"].map((key) => usage[key]).reduce<number>((sum, value) => sum + (typeof value === "number" ? value : 0), 0);

    // A message the host writes itself, as an error of the API, used none.
    if (used > 0) {
        tell(state, { type: "context", used });
    }
}

function tellWholeText(state: State, turn: Turn, id: string | undefined, text: string, work = false): void
{
    const key = `${id ?? ""}\n${text}`;

    if (text === "" || (id !== undefined && turn.streamed.has(id)) || turn.told.has(key)) {
        return;
    }

    turn.told.add(key);
    nextBlock(turn);
    turn.filled = true;
    tell(state, { type: "text", block: turn.block, text, ...(work ? { work: true as const } : {}) });
}

/** The turn a message of the master belongs to: none between turns, for a turn failing, or for a subagent's message. */
function masterTurn(state: State, message: Message): Turn | undefined
{
    return ofSubagent(message) ? undefined : playing(state);
}

function ofSubagent(message: Message): boolean
{
    return message.parent_tool_use_id !== undefined && message.parent_tool_use_id !== null;
}
