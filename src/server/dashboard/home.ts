// The way back from a campaign's page that lost its table: the launcher's link where it answers, and the campaign's folder, by which the launcher opens it
// again. The page never starts the launcher: RPG Engine's icon does (T-488).
import type { ServerResponse } from "node:http";
import { findCampaign } from "../../campaign/index.ts";
import { withFiles } from "../../core/store.ts";
import { sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";

/** The launcher's link where it answers, at a table alone, and the campaign's folder; null where the page serves none. */
export async function homeNow(response: ServerResponse, served: Served): Promise<void>
{
    const root = withFiles(served.session, () => findCampaign(served.context.folder)) ?? null;
    const there = await served.launcher?.find();
    sendJson(response, 200, there === undefined ? { root } : { url: there.url, root });
}
