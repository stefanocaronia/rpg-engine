// The story told in a call (T-502, D-656): a fight's turn in the call that ends it, scene next's `told`, shown as the master's words of that turn under the
// line of whose turn it was, which the table writes itself (SCN-12); what leads to a question, ask's `told`, shown right before it (ASK-17). What the
// master also wrote of it in that turn shows once.
import { leastStoryWords, storyWords } from "../../../core/text.ts";
import type { TurnSight } from "../../dashboard/index.ts";
import { add, save, turnKey, turnsMark, withoutTurnsMarks } from "./record.ts";
import type { ChatState } from "./state.ts";
import { between } from "./turn.ts";
import type { Words } from "./types.ts";

/**
 * The turn that ends, `told`, as the master's words of it: the message the master writes in it closes first, without what told already holds; the turn's
 * line above it, as the campaign stands before the pass; the player's view now kept for the message of the next turn. Nothing without a turn of the
 * master's running, or in one the player never sees.
 */
export function turnTold(state: ChatState, told: string): void
{
    const from = Math.max(state.fightTurn.from ?? 0, state.turnFrom ?? 0);

    if (shownTold(state, told, from, true)) {
        Object.assign(state.fightTurn, { from: state.lastId, next: true, sight: sightNow(state), lined: undefined });
        state.options.changed();
    }
}

/**
 * What leads to a question, `told`, as the master's words before it: in a fight, in the turn that runs, with the view it began with, as any of its
 * messages. Nothing without a turn of the master's running, or in one the player never sees.
 */
export function askTold(state: ChatState, told: string): void
{
    if (shownTold(state, told, Math.max(state.fightTurn.from ?? 0, state.turnFrom ?? 0), false)) {
        state.options.changed();
    }
}

// The words told as a message of the master's after the one in course, which closes first without them; above a turn's, the line of whose turn it was,
// unless a message of that turn already opened with it, as the hand-back to the player before their character's action.
function shownTold(state: ChatState, told: string, from: number, turn: boolean): boolean
{
    const opened = state.chat;
    const words = withoutTurnsMarks(told);

    if (opened === undefined || opened.state !== "turn" || opened.renewing === true || words === "") {
        return false;
    }

    unsaid(state, from, words);
    between(state);
    // A turn told, or the first words of the turn that runs, as a question asked in it, open with the line of the turn (SCN-12).
    const opens = turn || state.fightTurn.next;
    const message = add(state, "master", opens ? `${turnsMark}\n\n${words}` : words, false);
    resolveMarks(state, message);
    lineOnce(state, message, words);
    save(state, message);
    return true;
}

/** The line of the turns once a turn: not again on a message of a turn another opened, as the hand-back to the player before their character's action. */
function lineOnce(state: ChatState, message: Words, words: string): void
{
    const turns = message.marks?.turns;

    if (turns === undefined) {
        return;
    }

    if (turnKey(turns) !== state.fightTurn.lined) {
        state.fightTurn.lined = turnKey(turns);
        return;
    }

    message.text = words;
    delete message.marks?.turns;

    if (Object.keys(message.marks ?? {}).length === 0) {
        delete message.marks;
    }
}

/** Takes out of the master's messages since `from` what `told` says again: a message told holds whole goes, one that holds told keeps the rest. */
function unsaid(state: ChatState, from: number, told: string): void
{
    const plain = normalized(told);
    const reply = state.chat?.reply;

    for (const message of state.messages.filter((one): one is Words => one.id > from && one.from === "master")) {
        const text = normalized(message.text);

        if (text === "") {
            continue;
        }

        // A line or two the turn holds by chance is not the turn: only a passage of story is the same words.
        if (text === plain || (plain.includes(text) && storyWords(message.text) >= leastStoryWords)) {
            drop(state, message, message === reply);
        } else if (text.includes(plain)) {
            message.text = withoutTold(message.text, told);

            if (message !== reply) {
                save(state, message);
            }
        }
    }
}

// A message that says nothing told does not: the page forgets it, and the campaign's file keeps it empty, which reads as nothing.
function drop(state: ChatState, message: Words, inCourse: boolean): void
{
    state.messages.splice(state.messages.indexOf(message), 1);

    // The first words of a turn the page holds go with it: the turn told begins it instead.
    if (message.fightTurn === true) {
        Object.assign(state.fightTurn, { next: true, sight: message.sight, lined: undefined });
    }

    if (inCourse && state.chat !== undefined) {
        Object.assign(state.chat, { reply: undefined, block: undefined });
    } else if (!inCourse) {
        save(state, { ...message, text: "" });
    }
}

// The text without the told passage: its words in any case, with any spaces between them; the line of the turns the table opened it with stays.
function withoutTold(text: string, told: string): string
{
    const words = normalized(told).split(" ").map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const rest = withoutTurnsMarks(text).replace(new RegExp(words.join("\\s+"), "i"), " ").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    return text.startsWith(turnsMark) ? `${turnsMark}\n\n${rest}` : rest;
}

/** A text as two of them are compared: the marks of the turns out, any case, the spaces between words one. */
function normalized(text: string): string
{
    return withoutTurnsMarks(text).replace(/\s+/g, " ").trim().toLowerCase();
}

// The marks of the words told, as the page draws them: a turn's line, whose turn it was from the campaign before the pass; the clocks as they stand.
function resolveMarks(state: ChatState, message: Words): void
{
    try {
        const marks = state.options.marks?.(message.text)?.marks;

        if (marks !== undefined && Object.keys(marks).length > 0) {
            message.marks = { ...message.marks, ...marks };
        }
    } catch (error) {
        state.options.log?.(`The table could not read the marks of a message told: ${error instanceof Error ? error.message : String(error)}`);
    }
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
