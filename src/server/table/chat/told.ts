// The story told in a call (T-502, D-656): a fight's turn in the call that ends it, scene next's `told`, shown as the master's words of that turn under the
// line of whose turn it was, which the table writes itself (SCN-12); what leads to a question, ask's `told`, shown right before it (ASK-17). What the
// master also wrote of it in that turn shows once.
import { leastStoryWords, storyWords } from "../../../core/text.ts";
import type { TurnSight } from "../../dashboard/index.ts";
import { add, save, turnKey, turnsMark, withoutTurnsMarks } from "./record.ts";
import { firstGoesOn, normalized, withoutTold } from "./repeated.ts";
import type { ChatState } from "./state.ts";
import { between } from "./turn.ts";
import type { Words } from "./types.ts";

/**
 * The turn that ends, `told`, as the master's words of it: the message the master writes in it closes first, without what told already holds; the turn's
 * line above it, as the campaign stands before the pass; the player's view now kept for the message of the next turn. Nothing without a turn of the
 * master's running, or in one the player never sees. What the campaign says is read at the call; the words show when what it returns is called, once the
 * turn has passed: a pass that could not be written shows nothing, and the next one tells it once (T-658).
 */
export function turnTold(state: ChatState, told: string): () => void
{
    if (!mayShow(state, told)) {
        return () => undefined;
    }

    const marks = marksOf(state, told);
    const sight = sightNow(state);

    return () => {
        if (shownTold(state, told, Math.max(state.fightTurn.from ?? 0, state.turnFrom ?? 0), marks)) {
            Object.assign(state.fightTurn, { from: state.lastId, next: true, sight, lined: undefined });
            state.options.changed();
        }
    };
}

/**
 * What leads to a question, `told`, as the master's words before it: in a fight, in the turn that runs, with the view it began with, as any of its
 * messages. Nothing without a turn of the master's running, or in one the player never sees.
 */
export function askTold(state: ChatState, told: string): void
{
    if (shownTold(state, told, Math.max(state.fightTurn.from ?? 0, state.turnFrom ?? 0), marksOf(state, told))) {
        state.options.changed();
    }
}

// The words told as a message of the master's after the one in course, which closes first without them; in a fight, above the first words of each turn,
// the line of whose turn it was: a turn told, or a question's told before it, as a foe's attack the player dodges before the turn ends (T-499).
function shownTold(state: ChatState, told: string, from: number, marks: Words["marks"]): boolean
{
    if (!mayShow(state, told)) {
        return false;
    }

    const words = withoutVoices(state, from, withoutTurnsMarks(told));

    // All a character said in a chat of their own, which the page shows already (D-681): the turn is told.
    if (words === "") {
        between(state);
        return true;
    }

    unsaid(state, from, words);
    save(state, beginMessage(state, words, marks));
    return true;
}

/** A message of the story apart from the master's in course, which closes first: in a fight, the first words of a turn under the line of whose turn it is. */
export function beginMessage(state: ChatState, words: string, marks = marksOf(state, words)): Words
{
    between(state);
    const message = add(state, "master", lined(words), false);

    if (marks !== undefined && Object.keys(marks).length > 0) {
        message.marks = { ...message.marks, ...marks };
    }

    lineOnce(state, message, words);
    return message;
}

/** What is told without the passages characters wrote themselves since `from` (D-681): those are on the page already, in their place. */
function withoutVoices(state: ChatState, from: number, told: string): string
{
    const voiced = state.messages.filter((one): one is Words => one.id > from && one.from === "master" && one.voice !== undefined);
    const passages = voiced.flatMap((message) => [message.text, ...message.text.split(/\n\s*\n/)]).filter((part) => storyWords(part) >= leastStoryWords);
    return passages.reduce((rest, passage) => withoutTold(rest, passage), told).trim();
}

/** Whether words told show: some there are, in a turn of the master's that the player sees. */
function mayShow(state: ChatState, told: string): boolean
{
    return state.chat?.state === "turn" && state.chat.renewing !== true && withoutTurnsMarks(told) !== "";
}

/** Each opens with the line of the turn (SCN-12), which lineOnce takes off where no turns run or a message of that turn already had it. */
function lined(words: string): string
{
    return `${turnsMark}\n\n${words}`;
}

/**
 * The line of the turns once a turn: not again on a message of a turn another opened, as the hand-back to the player before their character's action; none
 * where no turns run.
 */
function lineOnce(state: ChatState, message: Words, words: string): void
{
    const turns = message.marks?.turns;

    if (turns !== undefined && turnKey(turns) !== state.fightTurn.lined) {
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

    for (const message of state.messages.filter((one): one is Words => one.id > from && one.from === "master" && one.voice === undefined)) {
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
    firstGoesOn(state, message);

    if (inCourse && state.chat !== undefined) {
        Object.assign(state.chat, { reply: undefined, block: undefined });
    } else if (!inCourse) {
        save(state, { ...message, text: "" });
    }
}

// The marks of the words told, as the page draws them: a turn's line, whose turn it was from the campaign before the pass; the clocks as they stand.
function marksOf(state: ChatState, told: string): Words["marks"]
{
    try {
        return state.options.marks?.(lined(withoutTurnsMarks(told)))?.marks;
    } catch (error) {
        state.options.log?.(`The table could not read the marks of a message told: ${error instanceof Error ? error.message : String(error)}`);
        return undefined;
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
