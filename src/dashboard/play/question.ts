// The master's question that waits, and the one place the page answers it in (D-582): in the table's chat while it keeps it and is in sight; from another
// section, the chat in its tab, a notice leads there; on the page as ever with no such chat, and for the dice of a rest, a package's card, a square of the map and the cards of a deck.
import { type QuestionPlace, questionPlace, waitingQuestion } from "../chat/chat.ts";
import type { ChatAsking } from "../chat/question.tsx";
import type { MasterChat } from "../chat/sending.ts";
import type { Game } from "../game/game.ts";
import { inCard } from "../packages/card.ts";
import { type Requested, requestedOf } from "./requested.ts";

export interface Question
{
    /** It waits among the turns of a fight the chat holds back, as a reaction in another's turn: asked nowhere until its turn shows (T-402). */
    held: boolean;
    at: QuestionPlace;
    /** The player's own words are written in the chat's field, where it is in sight and takes them: never in two places. */
    wordsInChat: boolean;
    /** What the chat draws of it. */
    asking: ChatAsking | undefined;
    /** What a row of the sheet or the tray's dice answer: a package's question is answered from its card alone (D-507). */
    requested: Requested | undefined;
}

/** The question now, `chatAt` where the chat stands. */
export function questionNow({ shown, cast, live, answering, answerFrom, read }: Game, master: MasterChat, chatAt: "shown" | "tab" | "away"): Question
{
    const held = master.held?.asks === true;
    const waiting = held ? undefined : shown.asked ?? shown.pack?.asked;
    const inChat = master.shown !== undefined && waitingQuestion(master.shown.messages) !== undefined;
    const own = shown.pack !== undefined || shown.asked?.spend !== undefined || shown.asked?.square === true || shown.asked?.pick !== undefined || inCard(shown.asked);
    const at = questionPlace({ own, kept: inChat }, chatAt);
    return {
        held,
        at,
        wordsInChat: inChat && chatAt === "shown" && master.shown?.chat?.answers === true && waiting?.forced !== true,
        asking: live && waiting !== undefined && inChat
            ? { asked: waiting, here: at === "chat", who: cast.asker, answered: answering === waiting.id, words: waiting.forced !== true, onAnswered: () => void read() }
            : undefined,
        requested: live && !held ? requestedOf(answering === shown.asked?.id || inCard(shown.asked) ? undefined : shown.asked, (index) => void answerFrom(index)) : undefined,
    };
}
