// The chat's state as Codex's driver keeps it, beside what every driver keeps: the requests written, the thread, the subagents asked about, the turn.
import type { Requests } from "../lines.ts";
import type { ChatState, Turn as SharedTurn } from "../state.ts";
import type { CodexTool } from "./tools.ts";

export interface State extends ChatState<Turn>
{
    /** The requests written that wait for their answer. */
    requests: Requests;
    /** The thread taken up, and the thread Codex opened. */
    resumed?: string;
    thread?: string;
    /** The MCP servers of the player's own configuration, which the thread opens turned off: every one but rpg. */
    others: string[];
    /** The model and effort asked, and the model Codex confirmed; for another asked in the open chat, those Codex ran before, until its settings confirm it. */
    model: { asked: string; effort?: string; confirmed?: string; before?: { asked: string; effort?: string; confirmed?: string; }; };
    /** The tokens of context at which Codex summarizes the thread by itself, where the table gives them. */
    compactAt?: number;
    /** A character's own chat: who it is, in place of Codex's own instructions (D-681). */
    role?: string;
    /** The subagents' threads whose role the chat asked Codex, and those Codex could not read yet: asked again at their next line. */
    agents: Set<string>;
    unread: Set<string>;
}

/** A turn: Codex's id of it, once it says it; the message being told, and whether a tool came since its last text; the tools Codex told. */
export interface Turn extends SharedTurn
{
    id?: string;
    /** Whether Codex said the turn started: before, it refuses to stop it. */
    started: boolean;
    message?: string;
    toolSince: boolean;
    /** The messages whose text was told, the tools started, those ended, and those the table allowed when Codex asked. */
    told: Set<string>;
    tools: Map<string, CodexTool>;
    ended: Set<string>;
    approved: Set<string>;
    /** The messages Codex marks as its commentary, the notes of its work between tools, which the player never reads. */
    notes: Set<string>;
    /** Whether Codex was told to stop the turn. */
    interruptSent: boolean;
}

export function newTurn(): Turn
{
    return {
        block: -1,
        filled: false,
        started: false,
        toolSince: false,
        told: new Set(),
        tools: new Map(),
        ended: new Set(),
        approved: new Set(),
        notes: new Set(),
        interrupted: false,
        interruptSent: false,
    };
}

/** Tells Codex to stop a turn asked to stop, once it said the turn started: a stop sent before is refused, and the turn runs on. */
export function sendInterrupt(state: State, turn: Turn): void
{
    if (turn.interrupted && !turn.interruptSent && turn.id !== undefined && turn.started) {
        turn.interruptSent = true;
        state.requests.ask("turn/interrupt", { threadId: state.thread, turnId: turn.id }, () => undefined);
    }
}
