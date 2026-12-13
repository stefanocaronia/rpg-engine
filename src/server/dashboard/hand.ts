// A page's text and name as its author changes them by hand on the adventure's document (D-642): read, written over the version read, renamed. The co-author
// hears of each change at their next call, so that they read the page again before writing on it.
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { rename } from "../../commands/rename.ts";
import { handText, PageChanged, writeByHand, writingCampaign } from "../../commands/write/by-hand.ts";
import type { HandWritten } from "../../core/context.ts";
import { refusalBody, refusalWords } from "../../core/refusal.ts";
import { withFiles } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { readBody, sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";

// The largest text the page sends: far more than a page holds.
const largestText = 200_000;

/**
 * GET ?page=: the page's text to edit, with its version. POST { page, body, version }: its text written over that version, or 409 with the text as it is now;
 * POST { page, to }: its new name, every link following it.
 */
export async function handPage(request: IncomingMessage, response: ServerResponse, served: Served, url: URL): Promise<void>
{
    const context = { ...served.context, actor: "player" as const };

    if (request.method === "GET") {
        const page = url.searchParams.get("page") ?? "";
        await answer(response, served, () => handText(context, page), false);
        return;
    }

    const body = await readBody(request, largestText + 4_000);
    const parsed = z.union([
        z.object({ page: z.string().trim().min(1).max(200), body: z.string().max(largestText), version: z.string().min(1).max(64) }).strict(),
        z.object({ page: z.string().trim().min(1).max(200), to: z.string().trim().min(1).max(200) }).strict(),
    ]).safeParse(body);

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send { page, body, version } to write a page's text, or { page, to } to rename it." });
        return;
    }

    const change = parsed.data;
    await answer(response, served, async () => {
        if ("to" in change) {
            writingCampaign(context);
            const renamed = await rename.run(rename.input.parse({ page: change.page, to: change.to }), context);
            served.events.push(
                `The author, on the adventure's document, renamed ${renamed.from} to ${renamed.to}: every link follows it. Call it by its new name. `
                    + `Where a text says ${renamed.from} in words, not as a link, it stays: find it, and propose the change to the author.`,
            );

            if (served.handWritten.delete(comparableText(renamed.from))) {
                served.handWritten.add(comparableText(renamed.to));
            }

            return handText(context, renamed.to);
        }

        const written = await writeByHand.run(writeByHand.input.parse(change), context);

        if (written.changed) {
            served.events.push(`The author, on the adventure's document, wrote the text of ${written.name} by hand. Read it again with show before you write on it.`);
            served.handWritten.add(comparableText(written.name));
        }

        return { name: written.name, body: written.body, version: written.version };
    }, true);
}

/** The pages written by hand that the co-author has not read since, as the context gives them to write and show. */
export function handWrittenOf(served: Pick<Served, "handWritten">): HandWritten
{
    return {
        unread: (name) => served.handWritten.has(comparableText(name)),
        read: (name) => {
            served.handWritten.delete(comparableText(name));
        },
    };
}

/** The page's text as the work leaves it, with the pages told of the change; a refusal in the page's words, the text as it is now when it changed meanwhile. */
async function answer(response: ServerResponse, served: Served, work: () => unknown, changes: boolean): Promise<void>
{
    try {
        // The whole check: a watcher may not have told yet of what the co-author wrote from another process (macOS's comes late), and the version must be the disk's.
        await served.session.ready(true);
        const result = await withFiles(served.session, work);

        if (changes) {
            served.notify();
        }

        sendJson(response, 200, result);
    } catch (error) {
        if (error instanceof PageChanged) {
            sendJson(response, 409, { ...refusalWords(error.message, "page-changed", { page: error.now.name }), now: error.now });
            return;
        }

        sendJson(response, 400, refusalBody(error));
    }
}
