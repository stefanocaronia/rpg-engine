// What keeps the master honest in a turn: a roll of the player's told in the story, some story before a question, a fight's turn told before it passes.
import type { TurnSight } from "../../dashboard/index.ts";
import type { ChatState } from "./state.ts";
import { between } from "./turn.ts";
import type { ChatMessage } from "./types.ts";

// How many times the same roll, or a fight's turn, is given as untold before the call goes through: a master that cannot tell it is not refused for ever.
const mostUntold = 3;
// How many words of story a message holds at least, beside its brackets, for the mark in it to tell a roll.
const leastStory = 6;

/** The first roll of the player's in the turn that runs that the master's words do not tell yet, as `TableChat.untold` says. */
export function untold(state: ChatState): { id: string; check?: string; } | undefined
{
    const roll = state.chat?.state === "turn" && state.turnFrom !== undefined ? untoldRoll(state.messages, state.turnFrom, state.owedRolls) : undefined;

    if (roll === undefined) {
        return undefined;
    }

    // Given that many times already: the master cannot write the mark, so the question goes through and the roll keeps only its own line.
    const times = (state.untoldTimes.get(roll.id) ?? 0) + 1;
    state.untoldTimes.set(roll.id, times);

    if (times > mostUntold) {
        state.owedRolls.delete(roll.id);
        return undefined;
    }

    return roll;
}

/** Whether the turn that runs is one the player never sees, as the master's last before a new chat. */
export function unseen(state: ChatState): boolean
{
    return state.chat?.renewing === true;
}

/** Whether the master's words since the player's last tell some story: false while they tell none, a few times at most. */
export function storyTold(state: ChatState): boolean
{
    const from = state.turnFrom;

    if (state.chat?.state !== "turn" || from === undefined) {
        return true;
    }

    const told = state.messages.filter((message) => message.id > from && message.from === "master").map((message) => message.text).join("\n");

    if (storyWords(told) < leastStory && state.unstoried < mostUntold) {
        state.unstoried += 1;
        return false;
    }

    return true;
}

/** A command handed the master the mark of the player's roll `id`: from then on the roll is the master's to tell in this turn. */
export function owed(state: ChatState, id: string): void
{
    state.owedRolls.add(id);
}

/** Whether the master's words tell the fight's turn that runs, as `TableChat.fightTurnTold` says; on true, what they write next begins the next turn. */
export function fightTurnTold(state: ChatState, players: boolean): boolean
{
    const fightTurn = state.fightTurn;
    // The player's character's turn is told by what came of it, after their words.
    const from = players && fightTurn.from !== undefined && state.turnFrom !== undefined ? Math.max(fightTurn.from, state.turnFrom) : fightTurn.from;

    if (state.chat?.state !== "turn" || from === undefined) {
        return true;
    }

    const told = state.messages.filter((message) => message.id > from && message.from === "master").map((message) => message.text).join("\n");

    if (storyWords(told) < leastStory && fightTurn.untold < mostUntold) {
        fightTurn.untold += 1;
        return false;
    }

    // The turn told closes the master's message: what they write next is the next turn's, with the player's view read before it passes.
    between(state);
    Object.assign(fightTurn, { from: state.lastId, untold: 0, next: true, sight: sightNow(state) });
    state.options.changed();
    return true;
}

// The player's view now; what cannot be read is logged, and the turn passes all the same.
function sightNow(state: ChatState): TurnSight | undefined
{
    try {
        return state.options.sight?.();
    } catch (error) {
        state.options.log?.(`The table could not read the player's view as a turn of the fight passed: ${error instanceof Error ? error.message : String(error)}`);
        return undefined;
    }
}

/**
 * The first roll of the player's after the message `from`, among those whose mark a command handed the master, that no words of the master's after `from`
 * hold, the message being written included: a roll's id is new, so no mark of it comes before it.
 */
function untoldRoll(messages: ChatMessage[], from: number, owed: Set<string>): { id: string; check?: string; } | undefined
{
    const turn = messages.filter((message) => message.id > from);
    const told = turn.filter((message) => message.from === "master").map((message) => message.text);
    // The mark whatever its case and spaces, a colon after roll, or a backslash before each bracket, as \[roll id\]; and never alone: a mark with no
    // words of story around it, in the same message, tells the player nothing.
    const mark = (id: string): RegExp => new RegExp(`\\\\?\\[\\s*roll(?:\\s*:\\s*|\\s+)${id.replace(/[^\w-]/g, "")}\\s*\\\\?\\]`, "i");
    const marked = (id: string): boolean => told.some((text) => mark(id).test(text) && storyWords(text) >= leastStory);
    const roll = turn.find((message) => message.from === "roll" && message.roll.by === "player" && owed.has(message.roll.id) && !marked(message.roll.id));
    return roll?.from === "roll" ? { id: roll.roll.id, ...(roll.roll.check === undefined ? {} : { check: roll.roll.check }) } : undefined;
}

/** The words of a text that are story: those with a letter, outside any pair of square brackets. */
function storyWords(text: string): number
{
    return text.replace(/\\?\[[^[\]\n]*\\?\]/g, " ").split(/\s+/).filter((word) => /\p{L}/u.test(word)).length;
}
