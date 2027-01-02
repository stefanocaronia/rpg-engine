// The chat's messages: kept for the page in this process's memory, and at the end of the chat's file in the campaign.
import type { MarkedTurns } from "../../dashboard/index.ts";
import { type turnEnded, writeFlow } from "../../flow/index.ts";
import type { ChatState } from "./state.ts";
import type { ChatMessage, Line, Words } from "./types.ts";

// The messages the page keeps, and how long one may grow.
export const mostMessages = 200;
export const mostText = 200_000;
// The mark of the turns, which the table writes above the first message of each turn of a fight (SCN-12); one the master writes draws nothing.
export const turnsMark = "[turns]";
const masterTurnsMark = /\\?\[\s*turns\s*:?\s*\\?\]/gi;
// How many messages at most keep the player's view as their turn passed: more turns than a round of a large fight tells in one answer.
const mostSights = 12;

/**
 * Lines at the end of the chat's file in the campaign, in one write; what cannot be written is logged, and the chat goes on. The player's view a turn
 * kept is not written: a chat read back shows all it holds, and holds nothing.
 */
export function write(state: ChatState, lines: ((ChatMessage | typeof turnEnded | { session: string; }) & { at?: string; })[]): void
{
    if (state.flow === undefined) {
        return;
    }

    try {
        writeFlow(state.options.root, state.flow, [...state.corrected, ...lines].map(withoutSight), state.now(), state.mend);
        state.mend = false;
        state.corrected = [];
    } catch (error) {
        state.options.log?.(`The table could not keep a message of its chat in the campaign: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** A message as it is now, at the end of the chat's file; `began`, in milliseconds, when its first words came, for one written once complete. */
export function save(state: ChatState, message: ChatMessage, began?: number): void
{
    write(state, [began === undefined ? message : { ...message, at: new Date(began).toISOString() }]);
}

/** A message for the page, and in the campaign unless it is not complete yet, as the master's words of a turn. */
export function keep<Kept extends ChatMessage>(state: ChatState, message: Kept, complete = true): Kept
{
    const fightTurn = state.fightTurn;

    // The master's work never opens a fight's turn (T-511).
    if (fightTurn.next && message.from !== "player" && message.from !== "table" && !("work" in message && message.work === true)) {
        message.fightTurn = true;

        if (fightTurn.sight !== undefined) {
            message.sight = fightTurn.sight;
            forgetOldSights(state);
        }

        Object.assign(fightTurn, { next: false, sight: undefined });
    }

    state.messages.push(message);
    state.messages.splice(0, Math.max(0, state.messages.length - mostMessages));

    if (complete) {
        save(state, message);
    }

    return message;
}

/** Words of the player's, the master's or the table's, kept as `keep` does; the player's with the character who speaks them, where one is named (T-273). */
export function add(state: ChatState, from: Words["from"], text: string, complete = true, files: string[] = [], speaker?: string): Words
{
    return keep(state, { id: ++state.lastId, from, text: text.slice(0, mostText), ...(files.length === 0 ? {} : { files: [...files] }), ...(speaker === undefined ? {} : { speaker }) }, complete);
}

/** A text without the marks of the turns the master wrote in it. */
export function withoutTurnsMarks(text: string): string
{
    return text.replace(masterTurnsMark, " ").replace(/[ \t]{2,}/g, " ").trim();
}

/** A turn of a fight as the line of the turns names it: who, in which round of which order. */
export function turnKey(turns: MarkedTurns): string
{
    return JSON.stringify([turns.order, turns.round, turns.turn]);
}

/** A line of the table, with its mark for a page that says it in its own language. */
export function tableLine(state: ChatState, line: Line): void
{
    keep(state, { id: ++state.lastId, from: "table", text: line.text.slice(0, mostText), ...line.mark });
}

// Only the latest turns keep the player's view, which the page reads at each reading of the chat: one turns held long ago no longer need.
function forgetOldSights(state: ChatState): void
{
    const kept = state.messages.filter((message) => message.sight !== undefined);

    for (const message of kept.slice(0, Math.max(0, kept.length - mostSights + 1))) {
        delete message.sight;
    }
}

/** A message as the chat's file keeps it, without the player's view its turn kept. */
function withoutSight<Line extends object>(line: Line): Line
{
    if (!("sight" in line)) {
        return line;
    }

    const kept: { sight?: unknown; } = { ...line };
    delete kept.sight;
    return kept as Line;
}
