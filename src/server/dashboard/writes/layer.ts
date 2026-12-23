import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { requireCampaign } from "../../../campaign/index.ts";
import { campaignWorld } from "../../../commands/shared/campaign/world.ts";
import { gated } from "../../../commands/shared/packages/stops.ts";
import { readOpenScene } from "../../../commands/shared/scene/scene.ts";
import { listedLayer } from "../../../commands/view/layers.ts";
import { write } from "../../../commands/write/write.ts";
import { Refusal, refusalBody } from "../../../core/refusal.ts";
import { withFiles } from "../../../core/store.ts";
import { readBody, sendJson } from "../../page/index.ts";
import { mostSaid } from "../files.ts";
import type { Served } from "../index.ts";

/**
 * A layer of the campaign the player takes off a page of the game system on the page (SYS-11), as write does with layer and reset, with the player as who did it;
 * the master hears of it at their next call. Off any page the view lists, one the player may not read too (D-565); any other name gets one answer. Every
 * page waits while a scene is open, whoever is in it: what derives from the page would change in the middle of it, and a refusal for its copies alone would
 * tell what the scene holds (D-254).
 */
export async function takeLayerOff(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ page: z.string().trim().min(1).max(mostSaid) }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send the page of the game system whose change to take off: { page }." });
        return;
    }

    try {
        await served.session.ready();
        const done = await withFiles(served.session, async () => {
            const root = requireCampaign(served.context.folder);
            const world = campaignWorld(root, served.context);
            const page = listedLayer(world, parsed.data.page);

            if (page === undefined) {
                throw new Refusal(`The campaign changes no page of the game system named ${parsed.data.page}: reload the page.`, "no-layer", { page: parsed.data.page });
            }

            const open = readOpenScene(root);

            // A scene that does not read counts as open.
            if (open.scene !== undefined || open.problem !== undefined) {
                throw new Refusal(`A scene is being played: take the campaign's change off ${page.name} once it is over.`, "scene-open", { page: page.name });
            }

            return await gated(write).run(write.input.parse({ page: page.name, layer: true, reset: true }), { ...served.context, actor: "player" });
        });
        const followers = done.followers.length === 0 ? "" : ` What reads from it changed with it: ${done.followers.join(", ")}.`;
        served.events.push(`The player, on the dashboard, took the campaign's change off ${done.page}: it reads as the system writes it again.${followers}`);
        sendJson(response, 202, {});
    } catch (error) {
        sendJson(response, error instanceof Refusal && error.code === "scene-open" ? 409 : 400, refusalBody(error));
    }
}
