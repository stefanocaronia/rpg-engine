import { campaignKind, findCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { FileStore, withFiles } from "../../core/store.ts";

/** What a chat opened by hand in a campaign to play hears, as its start and at every call: the game is played only in the chat of the campaign's page (D-658). */
export const handChatStop = "This campaign is played only in the chat of its own page, never in a chat opened by hand in an AI app: nothing is played here. "
    + "Tell the player so in a line or two, in their language, and how to play: run rpg open in a terminal, or click RPG Engine's icon; in its window open this "
    + "campaign, or choose Add an existing campaign… and its folder if it is not listed; then press Open the chat. Call no other tool, and stop.";

/** Whether the server's folder holds a campaign to play, read from the disk: not where there is none yet, where it is for writing, or where it does not read. */
export function playsHere(context: Context): boolean
{
    try {
        return withFiles(new FileStore(context.systemFolders), () => {
            const root = findCampaign(context.folder);
            return root !== undefined && campaignKind(root) === "game";
        });
    } catch {
        return false;
    }
}
