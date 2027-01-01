import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { requireCampaign, settingNames } from "../../../campaign/index.ts";
import { config } from "../../../commands/config/config.ts";
import { playerSettingNamed, playerSettings, setupSettingNamed } from "../../../commands/config/dashboard.ts";
import { campaignMode } from "../../../commands/shared/campaign/mode.ts";
import { campaignWorld } from "../../../commands/shared/campaign/world.ts";
import { refusalWords } from "../../../core/refusal.ts";
import { withFiles } from "../../../core/store.ts";
import { readBody, sendJson } from "../../page/index.ts";
import { mostSaid } from "../files.ts";
import type { Served } from "../index.ts";

/**
 * One of the player's settings changed on the page (D-341): a value, or an item added to or taken off a list, as config takes it, with the player as who
 * changed it; the master hears of it at the head of their next call. A setting of the master's is refused.
 */
export async function changeSetting(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const body = await readBody(request);
    const parsed = z.union([
        z.object({ setting: z.string(), value: z.string().trim().min(1).max(mostSaid) }).strict(),
        z.object({ setting: z.string(), add: z.string().trim().min(1).max(mostSaid) }).strict(),
        z.object({ setting: z.string(), remove: z.string().min(1).max(mostSaid) }).strict(),
    ]).safeParse(body);

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send a setting of the player's with its value, { setting, value }, or an item to add to a list or take off it, { setting, add } or { setting, remove }." });
        return;
    }

    try {
        await served.session.ready();
        const change = parsed.data;
        const refused = await withFiles(served.session, async () => {
            const root = requireCampaign(served.context.folder);
            // In the setup, how the character and the companions come, the preparation, the length and the name are the player's too (D-370).
            const setup = campaignMode(root, campaignWorld(root, served.context)) === "setup";

            // Where the page shows the extensions' widgets is the page's own: the master hears nothing of it (D-502).
            if (change.setting.trim() === "widgets" && !("add" in change)) {
                config.run(config.input.parse({ setting: "widgets", ...("value" in change ? { value: change.value } : { remove: [change.remove] }) }), { ...served.context, actor: "player" });
                return undefined;
            }

            const before = playerSettingNamed(root, served.context, change.setting) ?? (setup ? setupSettingNamed(root, change.setting) : undefined);

            if (before === undefined) {
                const setting = change.setting.trim();

                if ((settingNames as string[]).includes(setting)) {
                    return { status: 403, body: refusalWords(`${change.setting} is the master's to change, in the chat.`, "masters-setting", { setting }) };
                }

                const settings = playerSettings(root, served.context).map((one) => one.name).join(", ");
                return { status: 400, body: refusalWords(`There is no setting "${change.setting}": the player's are ${settings}.`, "no-setting", { setting, settings }) };
            }

            const input = "value" in change ? { value: change.value } : "add" in change ? { add: [change.add] } : { remove: [change.remove] };
            // An extension may take a moment to play by its setting, as one that asks the web (DAT-19).
            await config.run(config.input.parse({ setting: before.name, ...input }), { ...served.context, actor: "player" });

            if (!served.changed.has(before.name)) {
                served.changed.set(before.name, before);
            }

            return undefined;
        });

        if (refused === undefined) {
            sendJson(response, 202, {});
        } else {
            sendJson(response, refused.status, refused.body);
        }
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}
