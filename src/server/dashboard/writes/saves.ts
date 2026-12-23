import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { readSettings, requireCampaign } from "../../../campaign/index.ts";
import { playerSaveNews, save } from "../../../commands/save.ts";
import { playedOnly } from "../../../commands/shared/campaign/play-only.ts";
import { resetPoints } from "../../../commands/shared/campaign/saves.ts";
import { gated } from "../../../commands/shared/packages/stops.ts";
import { Refusal, refusalBody, refusalWords } from "../../../core/refusal.ts";
import { withFiles } from "../../../core/store.ts";
import { comparableText } from "../../../core/text.ts";
import { readBody, sendJson } from "../../page/index.ts";
import { mostSaid } from "../files.ts";
import type { Served } from "../index.ts";

/**
 * A save the player makes on the page, one they go back to, or the campaign started over from its first, as save does, with the player as who did it; the
 * mode of saves allows it or refuses it as in the chat, and starting over needs the campaign's name written. The master hears of it at their next call (D-359).
 */
export async function changeSaves(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.union([
        z.object({ action: z.literal("make"), label: z.string().trim().max(80).optional() }).strict(),
        z.object({ action: z.literal("load"), save: z.number().int().positive() }).strict(),
        z.object({ action: z.literal("reset"), campaign: z.string().trim().max(mostSaid), to: z.enum(resetPoints).optional() }).strict(),
        z.object({ action: z.literal("new chat") }).strict(),
    ]).safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, {
            error: "Send { action: make } with a label if you like, { action: load, save } with its number, or { action: reset, campaign } with the campaign's name, "
                + "to start it over, and to: start or session zero; or { action: new chat } once a new chat with the master is open after going back.",
        });
        return;
    }

    // Going back while the master waits for the player's answer would answer it in the game started over (D-361); while a call of theirs runs, it would write
    // in the game loaded.
    if ((parsed.data.action === "load" || parsed.data.action === "reset") && served.asked !== undefined) {
        sendJson(response, 409, refusalWords("The master is asking you something: answer it first, then go back.", "go-back-question"));
        return;
    }

    // While the table's master answers, as a new chat is refused then: the turn would go on in the game loaded, or its last turn write back what it undid.
    if ((parsed.data.action === "load" || parsed.data.action === "reset") && served.master?.inTurn?.() === true) {
        sendJson(response, 409, refusalWords("The master is answering: go back to a save once they have finished.", "go-back-answering"));
        return;
    }

    if ((parsed.data.action === "load" || parsed.data.action === "reset") && (served.context.chat?.calls ?? 0) > 0) {
        sendJson(response, 409, refusalWords("The master is working on the game now: go back once they have answered.", "go-back-working"));
        return;
    }

    try {
        await served.session.ready();
        const change = parsed.data;
        const news = await withFiles(served.session, async () => {
            const name = readSettings(requireCampaign(served.context.folder)).name;

            if (change.action === "reset" && comparableText(change.campaign) !== comparableText(name)) {
                throw new Refusal(`Write the campaign's name, ${name}, to start it over. Nothing changed.`, "start-over-name", { name });
            }

            const input = change.action === "make"
                ? { action: "make", ...(change.label === undefined || change.label === "" ? {} : { label: change.label }) }
                : change.action === "load"
                ? { action: "load", save: String(change.save) }
                : change.action === "new chat"
                ? { action: "new chat" }
                : { action: "reset", ...(change.to === undefined ? {} : { to: change.to }) };
            return playerSaveNews(await playedOnly(gated(save)).run(save.input.parse(input), { ...served.context, actor: "player" }));
        });
        served.events.push(news);
        sendJson(response, 202, {});
    } catch (error) {
        sendJson(response, 400, refusalBody(error));
    }
}
