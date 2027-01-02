// The chat's state as Claude Code's driver keeps it, beside what every driver keeps: the model asked and confirmed, the requests' ids, the turn.
import { randomUUID } from "node:crypto";
import type { Failure, ToolKind } from "../chat.ts";
import { contextFull, modelNotConfirmed, serverFailed } from "../failures.ts";
import { isObject, type Message } from "../lines.ts";
import { chatReady, type ChatState, modelChanged, refused, tell, type Turn as SharedTurn, write } from "../state.ts";
import { crowdedContext, modelWindow } from "./context.ts";
import { serverFile, serverName } from "./program.ts";
import { controlRequest, userMessage } from "./protocol.ts";

// How long the host may take to confirm the model.
const modelWait = 30_000;

// As the chat opens, how often the host is asked how the game's server stands while it is starting, how many times at most, and how long an answer may take.
const serverAsk = 500;
const serverAsks = 60;
const serverAnswerWait = 5_000;

export interface State extends ChatState<Turn>
{
    requests: number;
    /**
     * The model asked, the request that asked it, and the model the host confirmed; for another model asked in an open chat, the effort asked with it and
     * the request that sets it.
     */
    model: { asked: string; request: string; confirmed?: string; effort?: string; effortRequest?: string; before?: Running; };
    /** The effort the host runs, as the table set it: none, the host's own. */
    effort?: string;
    /** The game's server as the chat opens: the request that asks how it stands, how many times it was asked, and the command the host starts it with. */
    server?: { request: string; asks: number; command?: string; };
    /** A character's own chat, which has no server of the game's to wait for (D-681). */
    serverless?: true;
    /** The request that asks how full the context is before the first word, once the game's server is there. */
    room?: string;
    /** The tokens at which the table asked the host to sum up the chat, where it did. */
    compactAt?: number;
}

/** The model the host ran before another was asked in the open chat: as the table named it, as the host did, and its effort. */
interface Running
{
    asked: string;
    confirmed?: string;
    effort?: string;
}

/** A turn: the host's messages and tools in it. */
export interface Turn extends SharedTurn
{
    /** The id the player's words were written with: none in a turn the host began by itself. */
    words?: string;
    /** The id of the host's message being streamed, the ids of those whose text came in pieces, the whole texts told. */
    message?: string;
    streamed: Set<string>;
    told: Set<string>;
    /** The tools started, with why the table would not let the master use one, and those ended. */
    tools: Map<string, { name: string; kind: ToolKind; refused?: Failure; }>;
    ended: Set<string>;
}

export function newTurn(): Turn
{
    return { block: -1, filled: false, streamed: new Set(), told: new Set(), tools: new Map(), ended: new Set(), interrupted: false };
}

/** Asks the host for the model; the player's words wait for its answer. */
export function askModel(state: State): void
{
    state.model.request = nextRequest(state);
    write(state, controlRequest(state.model.request, { subtype: "set_model", model: state.model.asked }));
    state.cancelReadyWait = state.later(modelWait, () => modelRefused(state, modelNotConfirmed(state.model.asked, modelWait / 1000)));
}

/** The host took the model: the chat is ready, once it took the effort asked with it, if any. */
export function modelConfirmed(state: State, model: string): void
{
    state.model.confirmed = model;
    const effort = state.model.effort;

    if (effort === undefined) {
        modelReady(state);
        return;
    }

    state.model.effortRequest = nextRequest(state);
    write(state, controlRequest(state.model.effortRequest, { subtype: "apply_flag_settings", settings: { effortLevel: effort } }));
}

/** The host took the model, and the effort asked with it: the chat is ready, once the game's server started as it opens. */
export function modelReady(state: State): void
{
    const changed = state.model.before !== undefined;
    state.model.effortRequest = undefined;
    state.model.before = undefined;
    state.effort = state.model.effort ?? state.effort;

    if (changed || state.server !== undefined || state.serverless === true) {
        chatReady(state);
    } else {
        askServer(state);
    }

    modelChanged(state, state.model.confirmed ?? state.model.asked, undefined, changed ? state.model.asked : undefined);
}

/**
 * The host answered how the game's server stands: one that failed to start keeps the chat from opening, saying the command and why; one still starting is
 * asked again; connected, or anything else, as an answer of a host that does not know the question, and how full the context is is asked next.
 */
export function serverAnswered(state: State, response: Message): void
{
    const server = state.server;

    if (server === undefined || state.ready) {
        return;
    }

    const answer = isObject(response.response) && Array.isArray(response.response.mcpServers) ? response.response.mcpServers.filter(isObject) : [];
    const rpg = response.subtype === "success" ? answer.find((one) => one.name === serverName) : undefined;
    server.command ??= commandOf(rpg?.config);

    if (rpg?.status === "failed") {
        refused(state, serverFailed(serverFile, server.command, typeof rpg.error === "string" && rpg.error !== "" ? rpg.error : undefined));
    } else if (rpg?.status === "pending" && server.asks < serverAsks) {
        state.cancelReadyWait?.();
        state.cancelReadyWait = state.later(serverAsk, () => askServer(state));
    } else {
        askRoom(state);
    }
}

/**
 * The host answered how full the context is before the first word: so full that summarizing the chat would never make room, and the chat cannot play,
 * naming the servers that fill it; else, or as the answer of a host that does not know the question, the chat is ready.
 */
export function roomAnswered(state: State, response: Message): void
{
    if (state.ready) {
        return;
    }

    const crowded = response.subtype === "success" ? crowdedContext(response.response) : undefined;
    const window = response.subtype === "success" ? modelWindow(response.response, state.compactAt) : undefined;

    if (window !== undefined) {
        tell(state, { type: "window", tokens: window });
    }

    if (crowded === undefined) {
        chatReady(state);
    } else {
        refused(state, contextFull(serverFile, crowded.fixed, crowded.compactAt, crowded.servers));
    }
}

/** Another model asked in an open chat, and the effort where given: the player's next words wait until the host confirms them. */
export function changeModel(state: State, model: string, effort: string | undefined): void
{
    state.ready = false;
    const before = { asked: state.model.asked, ...(state.model.confirmed === undefined ? {} : { confirmed: state.model.confirmed }), ...(state.effort === undefined ? {} : { effort: state.effort }) };
    state.model = { asked: model, request: "", ...(effort === undefined ? {} : { effort }), before };
    askModel(state);
}

/**
 * The host answered another model asked in the open chat with an error: the chat goes on with the model it ran before, and the table is told. Asked at the
 * opening, or once the host ran a model of its own, the chat cannot play.
 */
export function changeRefused(state: State, failure: Failure): void
{
    const before = state.model.before;

    if (before === undefined || state.ready) {
        modelRefused(state, failure);
        return;
    }

    const asked = state.model.asked;
    state.model = { asked: before.asked, request: "", ...(before.confirmed === undefined ? {} : { confirmed: before.confirmed }) };
    tell(state, { type: "changeRefused", asked, model: before.asked, ...(before.effort === undefined ? {} : { effort: before.effort }), why: failure.why });
    chatReady(state);
}

/** The host took another model asked in the open chat, not the effort asked with it: the chat goes on with that model and the effort it ran before. */
export function effortRefused(state: State, failure: Failure): void
{
    if (state.model.before === undefined) {
        modelRefused(state, failure);
        return;
    }

    const asked = state.model.asked;
    state.model.effort = undefined;
    tell(state, { type: "changeRefused", asked, model: asked, ...(state.effort === undefined ? {} : { effort: state.effort }), why: failure.why });
    modelReady(state);
}

/** The chat cannot play, unless it is ready already: the turn held ends failed, and the chat ends with its process. */
export function modelRefused(state: State, failure: Failure): void
{
    if (!state.ready) {
        refused(state, failure);
    }
}

/** Writes the player's words. */
export function writeWords(state: State, turn: Turn, text: string): void
{
    turn.words = randomUUID();
    write(state, userMessage(text, turn.words));
    turn.held = undefined;
}

/** Asks the host to stop the turn in course, and to drop the player's words that wait behind a turn of its own. */
export function writeStop(state: State): void
{
    write(state, controlRequest(nextRequest(state), { subtype: "interrupt", cancel_queued: true }));
}

/** Asks the host how the game's server stands; a host that does not answer is waited for a while, then the chat is ready. */
function askServer(state: State): void
{
    const asks = (state.server?.asks ?? 0) + 1;
    state.server = { request: nextRequest(state), asks, ...(state.server?.command === undefined ? {} : { command: state.server.command }) };
    write(state, controlRequest(state.server.request, { subtype: "mcp_status" }));
    state.cancelReadyWait?.();
    state.cancelReadyWait = state.later(serverAnswerWait, () => chatReady(state));
}

/** Asks the host how full the context is before the first word, from what it knows, with no request to the model; one that does not answer is waited for a while. */
function askRoom(state: State): void
{
    state.room = nextRequest(state);
    write(state, controlRequest(state.room, { subtype: "get_context_usage", detail: "summary" }));
    state.cancelReadyWait?.();
    state.cancelReadyWait = state.later(serverAnswerWait, () => chatReady(state));
}

/** The command a server's settings start it with, in one line; none where they name none. */
function commandOf(config: unknown): string | undefined
{
    if (!isObject(config) || typeof config.command !== "string") {
        return undefined;
    }

    const args = Array.isArray(config.args) ? config.args.filter((arg) => typeof arg === "string") : [];
    return [config.command, ...args].join(" ");
}

/** Request ids unique in the chat. */
function nextRequest(state: State): string
{
    state.requests += 1;
    return `table-${String(state.requests)}`;
}
