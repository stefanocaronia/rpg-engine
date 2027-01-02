// The table's own chat with the master: opened from the page in the host the player chose, its messages kept for the page in this process's memory and in
// the campaign, its last choice in the player's data folder, so that the next chat takes it up, by itself as the next table's first page comes.
import { askBegins, askEnds } from "./ask.ts";
import { wentBack } from "./back.ts";
import { owed, storyTold, unseen, untold } from "./checks.ts";
import { changeModel } from "./model.ts";
import { closeChat, hostWish, openChat, takeUpLast } from "./open.ts";
import { awaitsPictures, picturesChanged } from "./pictures.ts";
import { renew } from "./renew.ts";
import { shown } from "./shown.ts";
import { chatState, isOpen } from "./state.ts";
import { askTold, turnTold } from "./told.ts";
import { rolled, say, stop } from "./turn.ts";
import type { TableChat, TableChatOptions } from "./types.ts";
import { characterVoices } from "./voices/index.ts";

export type { ChatChoice, ChatMessage, ChatShown, TableChat, TableChatOptions } from "./types.ts";

/** The table's chat with the master, for the campaign at `options.root`. */
export function tableChat(options: TableChatOptions): TableChat
{
    const state = chatState(options);
    return {
        shown: () => shown(state),
        open: (choice) => openChat(state, choice),
        hostWish: (wish) => hostWish(state, wish),
        followWork: () => state.access?.followWork(),
        changeModel: (model, effort) => changeModel(state, model, effort),
        renew: () => renew(state),
        say: (text, shownText, files, quiet, note, speaker) => say(state, text, shownText, files, quiet, note, speaker),
        stop: () => stop(state),
        awaitsPictures: () => awaitsPictures(state),
        campaignChanged: () => picturesChanged(state),
        close: () => closeChat(state, true),
        release: () => closeChat(state, false),
        listened: () => takeUpLast(state),
        active: () => isOpen(state),
        inTurn: () => state.chat?.state === "turn",
        writing: () => state.voices.writing > 0,
        owns: (environment) => state.chat !== undefined && state.chat.state !== "ended" && environment.RPG_TABLE_MASTER === state.chat.token,
        gave: (environment) => environment.RPG_TABLE_MASTER !== undefined && state.tokens.has(environment.RPG_TABLE_MASTER),
        askBegins: (question, answer) => askBegins(state, question, answer),
        askEnds: (id, answer) => askEnds(state, id, answer),
        rolled: (text, roll) => rolled(state, text, roll),
        untold: (told) => untold(state, told),
        unseen: () => unseen(state),
        storyTold: (told) => storyTold(state, told),
        owed: (id) => owed(state, id),
        turnTold: (told) => turnTold(state, told),
        askTold: (told) => askTold(state, told),
        wentBack: (save) => wentBack(state, save),
        goesOnSince: () => (state.chat?.goesOn === true ? state.chat.since : undefined),
        voices: characterVoices(state),
    };
}
