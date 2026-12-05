// The master's questions to the player: one waits at a time in the chat, until it is answered or left.
import type { ChatQuestion } from "../../dashboard/index.ts";
import { keep, mostText, save } from "./record.ts";
import { type ChatState, shownTurn } from "./state.ts";
import { between } from "./turn.ts";
import type { AskedMessage } from "./types.ts";

/** A question of the master's waits on the page: the chat keeps it after what the master wrote so far; `answer` settles it with the player's own words. */
export function askBegins(state: ChatState, question: ChatQuestion, answer?: (words: string) => void): void
{
    if (!shownTurn(state)) {
        return;
    }

    // One question at a time: one left waiting ended with no answer.
    if (state.waiting !== undefined) {
        state.waiting.message.state = "left";
        save(state, state.waiting.message);
    }

    between(state);
    const message = keep<AskedMessage>(state, { id: ++state.lastId, from: "asked", ...askedText(question), options: [...question.options], state: "waiting" });
    state.waiting = { id: question.id, message, ...(answer === undefined ? {} : { answer }) };
    state.options.changed();
}

/** The question `id` ended: answered, with the answer in words, or left without one. */
export function askEnds(state: ChatState, id: string, answer?: string): void
{
    const waiting = state.waiting;

    if (waiting?.id !== id) {
        return;
    }

    Object.assign(waiting.message, answer === undefined ? { state: "left" } : { state: "answered", answer: answer.slice(0, mostText) });
    save(state, waiting.message);
    state.waiting = undefined;
    state.options.changed();
}

// A question's text and title as the chat keeps them, each cut as any text of it.
function askedText(question: ChatQuestion): { text: string; title?: string; }
{
    return { text: question.text.slice(0, mostText), ...(question.title === undefined ? {} : { title: question.title.slice(0, mostText) }) };
}
