// The chats of every campaign the launcher lists, copied into each as it starts (T-482): a campaign left closed for weeks keeps the chats its AI apps would
// purge meanwhile. One campaign at a time, apart from the launcher's start and its pages.
import type { ChatFolders } from "../../core/context.ts";
import { FileStore, withFiles } from "../../core/store.ts";
import { type CampaignsWhere, listCampaigns } from "./campaigns.ts";

/** Copies the chats of each campaign of the list that reads, games and adventures being written alike, from the hosts' `folders`; how many it wrote. */
export async function copyListedChats(where: CampaignsWhere, folders: ChatFolders, platform: string): Promise<number>
{
    // The commands, loaded only now: the launcher starts without them.
    const { copyChatsFrom } = await import("../../commands/shared/campaign/chats.ts");
    const campaigns = (await listCampaigns(where)).filter((campaign) => !campaign.missing && campaign.problem === undefined);
    let written = 0;

    for (const campaign of campaigns) {
        // The launcher answers its pages between one campaign and the next.
        await new Promise((done) => setImmediate(done));

        try {
            written += withFiles(new FileStore(), () => copyChatsFrom(campaign.root, folders, platform));
        } catch {
            // The next start, or the campaign's own table, copies them.
        }
    }

    return written;
}
