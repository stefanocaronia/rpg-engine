// The turns of the others in a fight that the master tells in one answer, shown one at a time (T-402). A turn starts at a message the table marks
// `fightTurn` and runs to the one before the next mark. From the first turn the page has not let through, that message and all after it are held, until
// the turn before has stood in sight long enough to read, the player presses Next, or at once, as the player chose. What the chat held as the page first
// read it is all shown: only what comes live is held.
import type { ChatMessage } from "../data.ts";

/** How the chat shows the turns of the others: all at once, one after the other at a pace to read them, or one at each Next of the player's. */
export type FightTurnsPace = "all" | "paced" | "button";

/** The messages the chat shows, and those it holds from the first turn not let through: none when `through`, the last turn's first message let through, is the latest. */
export function heldTurns(messages: ChatMessage[], through: number): { shown: ChatMessage[]; held: ChatMessage[]; }
{
    const start = messages.findIndex((message) => message.fightTurn === true && message.id > through);
    return start < 0 ? { shown: messages, held: [] } : { shown: messages.slice(0, start), held: messages.slice(start) };
}

/**
 * Up to which turn the chat lets its messages through: all of them as the page first reads the chat (`through` undefined), or reads it anew once its
 * numbers started again, as with a table started anew; else `through` as it stands.
 */
export function letThrough(messages: ChatMessage[], through: number | undefined): number
{
    const last = lastId(messages);
    return through === undefined || last < through ? last : through;
}

/** The next turn let through: up to the first message held, or as it stands when none is. */
export function nextTurn(messages: ChatMessage[], through: number): number
{
    return heldTurns(messages, through).held[0]?.id ?? through;
}

/** Every turn let through, all the chat has now: one that comes after is held again. */
export function allTurns(messages: ChatMessage[]): number
{
    return lastId(messages);
}

/**
 * The turn in sight, the last the chat shows: from its first message, or from the master's first words after the player's, to the end of what is shown;
 * none while the player's own words are the last.
 */
export function turnInSight(shown: ChatMessage[]): ChatMessage[]
{
    const start = shown.findLastIndex((message) => message.fightTurn === true || message.from === "player");
    return shown.slice(start < 0 ? 0 : shown[start]?.from === "player" ? start + 1 : start);
}

/** How long a turn takes to read, by its words, in milliseconds: at least a moment to take it in, at most a few seconds, never a wait. */
export function readingTime(turn: ChatMessage[]): number
{
    const words = turn.reduce((count, message) => count + (message.text.match(/\S+/g)?.length ?? 0), 0);
    return Math.min(mostReading, Math.max(leastReading, words * perWord));
}

/**
 * In how many milliseconds the next turn held comes into sight at its pace, 0 when now: once the turn in sight, there since `since`, has stood its
 * reading time. None while nothing is held.
 */
export function pacedWait(messages: ChatMessage[], through: number, since: number, now: number): number | undefined
{
    const { shown, held } = heldTurns(messages, through);
    return held.length === 0 ? undefined : Math.max(0, since + readingTime(turnInSight(shown)) - now);
}

/** Whether the master's question that waits is among the messages held: the page asks it only once its turn shows, as a reaction in another's turn. */
export function asksHeld(held: ChatMessage[]): boolean
{
    return held.some((message) => message.from === "asked" && message.state === "waiting");
}

// A turn's reading: a moment per word, about 330 words a minute, as the eye runs through a story it follows; never under two seconds and a half, nor over six.
const perWord = 180;
const leastReading = 2500;
const mostReading = 6000;

function lastId(messages: ChatMessage[]): number
{
    return messages.at(-1)?.id ?? 0;
}
