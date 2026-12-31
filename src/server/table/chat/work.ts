// The master's work between calls (T-511): what they write in a turn with a call after it is no story, as a note while the tools work or the narration
// Claude Code hands over before a tool; the page says the master is at work, their words closed under it (T-618). Story still: the words after the last
// call, what a call tells in its `told`, words that tell a roll, and words out of the game, which speak to the player.
import { textSize } from "../../../core/text.ts";

// A roll's mark as the master writes it, whatever its case and spaces, a backslash before each bracket too; and the mark of words out of the game.
const rollMark = /\\?\[\s*roll(?:\s*:\s*|\s+)[\w-]+\s*\\?\]/i;
const offGame = /\[\s*OOC\s*:/i;
// The words a note of work has at most, but for a few: 264 of the 271 of December's playtests. A second or so of writing.
const mostWorkWords = 25;

/**
 * Whether words the master wrote before a call are their work: not where they tell a roll or speak out of the game, nor, in an adventure being written, where
 * they are the proposals an `ask` offers next.
 */
export function isWork(words: string, tool: string | undefined, writing: () => boolean): boolean
{
    if (words.trim() === "" || rollMark.test(words) || offGame.test(words)) {
        return false;
    }

    return tool !== "ask" || !writing();
}

/** Whether words the master is writing, with no call after them yet, may still turn out to be their work: few, and with nothing that makes them story. */
export function mayBeWork(words: string): boolean
{
    return isWork(words, undefined, () => false) && textSize(words) <= mostWorkWords;
}
