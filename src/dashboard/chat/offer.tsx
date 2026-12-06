// What the open chat offers the player in place of writing (D-582): to begin a new story, a reminder of one the master remembers and the page cannot show,
// to pick up one cut as the game was closed. A click sends the master a sentence out of the game (plain to the co-author), in the page's language, which the
// chat never shows: the player clicked, they wrote nothing.
// To take up and to pick up are a quiet word of the table's at the end of the messages, or alone where there are none; to begin is an invitation in the
// middle of the empty chat, with the gold button of what the player does next.
import { writing } from "../kind.ts";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";
import { type ChatOffer, speaker } from "./chat.ts";

/** What an offer says, its button's words, and the sentence the click sends. */
function offerWords(offer: ChatOffer): { says: string; button: string; sends: string; }
{
    // While an adventure is written nothing is in the game, so nothing is out of it: the sentences go as the author's plain words.
    if (writing()) {
        return offer === "begin"
            ? { says: t("The co-author is ready."), button: t("Begin"), sends: t("Let's begin") }
            : offer === "take-up"
            ? { says: t("The adventure goes on from where you left it."), button: t("Remind me where we were"), sends: t("Let's take the work up again: tell me in a few lines where we were") }
            : {
                says: t("The session was closed before the co-author finished answering."),
                button: t("Pick up from here"),
                sends: t("The session was closed halfway: pick up from where we were, and ask me again any question you had left open"),
            };
    }

    if (offer === "begin") {
        return { says: t("The master is ready."), button: t("Begin"), sends: t("[OOC: let's begin]") };
    }

    return offer === "take-up"
        ? {
            says: t("The story goes on from where you left it."),
            button: t("Remind me where we were"),
            sends: t("[OOC: let's take the game up again: tell me in a few lines where we were]"),
        }
        : {
            says: t("The game was closed before the master finished answering."),
            button: t("Pick up from here"),
            sends: t("[OOC: the game was closed halfway: pick up from where we were, and ask me again any question you had left open]"),
        };
}

/**
 * An offer, drawn: `busy` while something is on its way, its button there and taking no click; `alone` with no message over it, where it is no item of
 * their list.
 */
export function ChatOffering({ offer, busy, alone = false, onSend }: { offer: ChatOffer; busy: boolean; alone?: boolean; onSend(words: string): void; })
{
    const words = offerWords(offer);
    const button = (
        <button type="button" class={offer === "begin" ? "button gold" : "button"} aria-disabled={busy} onClick={() => !busy && onSend(words.sends)}>
            {words.button}
        </button>
    );

    if (offer === "begin") {
        return (
            <div class="chat-begin">
                <p>{words.says}</p>
                {button}
            </div>
        );
    }

    const Frame = alone ? "div" : "li";
    return (
        <Frame class={alone ? "chat-message from-table offering alone" : "chat-message from-table offering"}>
            <span class="visually-hidden">{speaker("table")}</span>
            <Icon name="info" />
            <div class="chat-offering">
                <p>{words.says}</p>
                {button}
            </div>
        </Frame>
    );
}
