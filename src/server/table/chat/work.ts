// The master's work between calls (T-511): what they write in a turn with a call after it is no story, as a note while the tools work or the narration
// Claude Code hands over before a tool; the page draws it as the master at work. Story still: the words after the last call, what a call tells in its
// `told`, words that tell a roll, and words out of the game, which speak to the player.

// A roll's mark as the master writes it, whatever its case and spaces, a backslash before each bracket too; and the mark of words out of the game.
const rollMark = /\\?\[\s*roll(?:\s*:\s*|\s+)[\w-]+\s*\\?\]/i;
const offGame = /\[\s*OOC\s*:/i;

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
