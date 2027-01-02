// The game gone back to a save (D-361, T-512): the chat that lived what is gone never goes on. The table opens a new one by itself, without the last turn a
// renewed chat has, which would write back into the campaign what the load undid, confirms it, and the master begins it from the save.
import { tableLine } from "./record.ts";
import { reopen } from "./renew.ts";
import type { ChatState } from "./state.ts";
import { say } from "./turn.ts";
import type { Line, OpenChat } from "./types.ts";
import { closeVoices } from "./voices/chats.ts";

// The table's line at the head of the new chat, and the first turn it sends the master there, which the page never shows.
const backLine = (save: string): Line => ({ text: `The game went back to save ${save}: the story goes on from there in a new chat.`, mark: { code: "went-back", values: { save } } });
const backWords = (save: string): string =>
    `The game went back to save ${save}, and this chat began after it: the player wrote nothing, the table opened it. What happened after that save is gone `
    + "from the game. Go on with the story from there, as status gives it: tell nothing of what came after, and do not call save new chat.";

/**
 * The game went back to `save`, by the master's call or the player's on the page: the chat gives way to a new one as its turn ends, at once between two
 * turns. True where the table sees to it, the next chat it opens included; false where a chat opened by hand plays the campaign.
 */
export function wentBack(state: ChatState, save: string): boolean
{
    if (state.options.elsewhere()) {
        return false;
    }

    const current = state.chat;
    // What the characters lived after the save is gone: who is speaking stops, and each begins again from the campaign.
    closeVoices(state);

    // No chat: the next the table opens begins from the save, as the campaign's mark says; so does the one a renewed chat opens.
    if (current === undefined || current.state === "ended") {
        return true;
    }

    if (current.state === "turn") {
        current.back = save;
    } else {
        reopen(state, current, save);
    }

    return true;
}

/** The turn of a chat ended in which the game went back, or after it went back elsewhere: the save, for the chat to give way; none where it did not. */
export function backAtEnd(state: ChatState, opened: OpenChat): string | undefined
{
    const back = opened.back ?? goneBack(state);
    delete opened.back;
    return back;
}

/** The save the campaign went back to, until a chat begun after it is confirmed; none where the table is not told. */
export function goneBack(state: ChatState): string | undefined
{
    try {
        return state.options.wentBackTo?.();
    } catch (error) {
        // A mark that cannot be read leaves the chat as it is: the server's own refusal says what to do.
        state.options.log?.(`The table could not read whether the game went back: ${error instanceof Error ? error.message : String(error)}`);
        return undefined;
    }
}

/** A new chat opened after the game went back: confirmed as begun after it, then its first turn, the table's own, tells the master where the game is. */
export function beginAfterBack(state: ChatState, save: string): void
{
    try {
        state.options.newChatBegun?.();
    } catch (error) {
        // The server then refuses the master's calls, saying what to do: the chat begins all the same.
        state.options.log?.(`The table could not confirm the new chat after going back: ${error instanceof Error ? error.message : String(error)}`);
    }

    tableLine(state, backLine(save));
    say(state, backWords(save), undefined, undefined, true);
}
