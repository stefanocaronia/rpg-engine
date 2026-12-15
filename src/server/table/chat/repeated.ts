// What the master says twice in a turn of the player's: a passage of story told in a call, or written, then written again word for word, shows once.
// Apart from told.ts and turn.ts, which both use it, so that neither imports the other for it.
import { leastStoryWords, storyWords } from "../../../core/text.ts";
import { turnsMark, withoutTurnsMarks } from "./record.ts";
import type { ChatState } from "./state.ts";
import type { Words } from "./types.ts";

/**
 * Takes out of `reply`, the master's message that closes, what a message of theirs before it in the player's turn already says, as a turn told in a call
 * and written again in the message after it: only a passage of story in the same words. A reply that holds nothing else is left with no text.
 */
export function saidBefore(state: ChatState, reply: Words): void
{
    if (reply.work === true) {
        return;
    }

    const before = state.messages.filter((one): one is Words => one.from === "master" && one.work !== true && one.id > (state.turnFrom ?? 0) && one.id < reply.id);

    // Whole first, then each paragraph: a master that writes a turn again changes a word here and there, and the paragraphs left as they were go (T-518).
    for (const passage of before.flatMap((message) => [message.text, ...paragraphs(message.text)])) {
        const said = normalized(passage);
        const text = normalized(reply.text);

        // A line or two said again by chance is not the same story.
        if (text === "" || storyWords(passage) < leastStoryWords) {
            continue;
        }

        if (text === said || (said.includes(text) && storyWords(reply.text) >= leastStoryWords)) {
            reply.text = "";
        } else if (text.includes(said)) {
            reply.text = withoutTold(reply.text, passage);
        }
    }
}

// The paragraphs of a text of more than one.
function paragraphs(text: string): string[]
{
    const parts = withoutTurnsMarks(text).split(/\n\s*\n/).filter((part) => part.trim() !== "");
    return parts.length > 1 ? parts : [];
}

/** The first words of a fight's turn that go: the place of the turn's first message goes to the master's next words, with the view kept for it. */
export function firstGoesOn(state: ChatState, message: Words): void
{
    if (message.fightTurn === true) {
        Object.assign(state.fightTurn, { next: true, sight: message.sight, lined: undefined });
    }
}

/** The text without the told passage: its words in any case, with any spaces between them; the line of the turns the table opened it with stays. */
export function withoutTold(text: string, told: string): string
{
    const words = normalized(told).split(" ").map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));
    const rest = withoutTurnsMarks(text).replace(new RegExp(words.join("\\s+"), "i"), " ").replace(/[ \t]{2,}/g, " ").replace(/\n{3,}/g, "\n\n").trim();
    return text.startsWith(turnsMark) ? `${turnsMark}\n\n${rest}` : rest;
}

/** A text as two of them are compared: the marks of the turns out, any case, the spaces between words one. */
export function normalized(text: string): string
{
    return withoutTurnsMarks(text).replace(/\s+/g, " ").trim().toLowerCase();
}
