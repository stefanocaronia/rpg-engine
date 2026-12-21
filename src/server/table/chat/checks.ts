// What keeps the master honest in a turn: a roll of the player's told in the story, some story before a question.
import { leastStoryWords, storyWords } from "../../../core/text.ts";
import type { ChatState } from "./state.ts";
import type { ChatMessage } from "./types.ts";

// How many times the same roll is given as untold before the call goes through: a master that cannot tell it is not refused for ever.
const mostUntold = 3;

/** The first roll of the player's in the turn that runs that the master's words, and `told` about to be shown, do not tell yet, as `TableChat.untold` says. */
export function untold(state: ChatState, told = ""): { id: string; check?: string; } | undefined
{
    const roll = state.chat?.state === "turn" && state.turnFrom !== undefined ? untoldRoll(state.messages, state.turnFrom, state.owedRolls, told) : undefined;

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

/**
 * Whether the master's words since the player's last, their work aside (T-511), and `told` about to be shown, tell some story: false while they tell none, a
 * few times at most.
 */
export function storyTold(state: ChatState, coming = ""): boolean
{
    const from = state.turnFrom;

    if (state.chat?.state !== "turn" || from === undefined) {
        return true;
    }

    const said = state.messages.filter((message) => message.id > from && message.from === "master" && message.work !== true).map((message) => message.text);
    const told = [...said, coming].join("\n");

    if (storyWords(told) < leastStoryWords && state.unstoried < mostUntold) {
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

/**
 * The first roll of the player's after the message `from`, among those whose mark a command handed the master, that no words of the master's after `from`
 * hold, the message being written and the story `coming` included: a roll's id is new, so no mark of it comes before it.
 */
function untoldRoll(messages: ChatMessage[], from: number, owed: Set<string>, coming: string): { id: string; check?: string; } | undefined
{
    const turn = messages.filter((message) => message.id > from);
    const told = [...turn.filter((message) => message.from === "master").map((message) => message.text), coming];
    // The mark whatever its case and spaces, a colon after roll, or a backslash before each bracket, as \[roll id\]; and never alone: a mark with no
    // words of story around it, in the same message, tells the player nothing.
    const mark = (id: string): RegExp => new RegExp(`\\\\?\\[\\s*roll(?:\\s*:\\s*|\\s+)${id.replace(/[^\w-]/g, "")}\\s*\\\\?\\]`, "i");
    const marked = (id: string): boolean => told.some((text) => mark(id).test(text) && storyWords(text) >= leastStoryWords);
    const roll = turn.find((message) => message.from === "roll" && message.roll.by === "player" && owed.has(message.roll.id) && !marked(message.roll.id));
    return roll?.from === "roll" ? { id: roll.roll.id, ...(roll.roll.check === undefined ? {} : { check: roll.roll.check }) } : undefined;
}
