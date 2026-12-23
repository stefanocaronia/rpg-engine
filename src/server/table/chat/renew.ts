// A new chat at the player's word: the master's last turn writes into the campaign what is open, then the chat closes and a new one opens.
import { campaignKind } from "../../../campaign/index.ts";
import type { CampaignKind } from "../../../core/campaign-kinds.ts";
import { hosts } from "../../../core/hosts.ts";
import { type RefusalBody, refusalWords } from "../../../core/refusal.ts";
import type { MasterEvent } from "../../../master/index.ts";
import { closeChat, openChat, remember } from "./open.ts";
import { tableLine } from "./record.ts";
import { type ChatState, noChat } from "./state.ts";
import type { OpenChat } from "./types.ts";

// What the table writes to the master in the last turn of a chat the player renews, by what the campaign is for (D-627).
const closingLines: Record<CampaignKind, string> = {
    game: "The player started a new chat; this turn is not shown to anyone. Do not address the player or ask anything. With the rpg tools, write into the "
        + "campaign what is open and not yet written: the scene in progress, the question or choice open to the player word for word, promises and threats pending, the voices "
        + "of the NPCs present. Then end the turn without a reply.",
    writing: "The author started a new chat; this turn is not shown to anyone. Do not address the author or ask anything. With the rpg tools, write into the adventure "
        + "every choice the author made that is not yet in its pages, and nothing they have not chosen. Then end the turn without a reply.",
};
const renewWhileAnswering = refusalWords("The master is answering: start a new chat once they have finished.", "renew-while-answering");

/**
 * A new chat at the player's word, between two turns: the master writes into the campaign what is open in a turn the page never shows, then the chat
 * closes and a new one opens; at once where the host does not take that turn.
 */
export function renew(state: ChatState): RefusalBody | undefined
{
    const current = state.chat;

    if (current === undefined || current.state === "ended") {
        return noChat;
    }

    if (current.state === "turn") {
        return renewWhileAnswering;
    }

    Object.assign(current, { state: "turn", renewing: true, reply: undefined, block: undefined, spoke: undefined, refused: undefined, nudged: undefined });

    if (!current.master.send(closingLines[campaignKind(state.options.root)])) {
        renewed(state, current, undefined);
        return undefined;
    }

    state.options.changed();
    return undefined;
}

/**
 * The last turn of a chat the player renews ended: the chat closes, and a new one opens in the same host, model and effort, a change asked and not
 * taken yet included. Stopped by the player, nothing is renewed: the chat stays open, between two turns.
 */
export function renewed(state: ChatState, opened: OpenChat, end: Extract<MasterEvent, { type: "turnEnd"; }> | undefined): void
{
    const options = state.options;
    const line = opened.renewLine;
    delete opened.renewing;
    delete opened.renewLine;

    if (end?.reason === "interrupted") {
        if (line !== undefined) {
            tableLine(state, line);
        }

        Object.assign(opened, { state: "idle", tool: undefined, toolKind: undefined, toolAction: undefined, spoke: undefined, refused: undefined, nudged: undefined });
        options.changed();
        options.idle();
        return;
    }

    if (end?.reason === "failed") {
        options.log?.(`The master's last turn before a new chat failed in ${hosts[opened.host].name}: ${end.why ?? "the host did not say why."}`);
    }

    reopen(state, opened);
}

/**
 * The chat `opened` closes and a new one opens in the same host, model and effort, a change asked and not taken yet included; where it cannot, the old one is
 * never taken up again and the page reads why. `back`, the save the game went back to, which the new chat begins from (T-512).
 */
export function reopen(state: ChatState, opened: OpenChat, back?: string): void
{
    const options = state.options;
    const wanted = opened.pending ?? opened;
    const choice = { host: opened.host, model: wanted.model, ...(wanted.effort === undefined ? {} : { effort: wanted.effort }), fresh: true };

    // One whose host ended has nothing left to close.
    if (opened.state !== "ended") {
        closeChat(state, false);
    }

    const refused = openChat(state, choice, back, opened);

    // The old chat is never taken up again, as one the player closed, and the page reads why no new one opened.
    if (refused !== undefined) {
        options.log?.(`The table could not open the new chat: ${refused.error}`);
        remember(state, { closed: true });
        tableLine(state, { text: refused.error, mark: { ...(refused.code === undefined ? {} : { code: refused.code }), ...(refused.values === undefined ? {} : { values: refused.values }) } });
    }

    options.changed();
    options.idle();
}
