import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { requireCampaign } from "../../../campaign/index.ts";
import { config } from "../../../commands/config/config.ts";
import { libraryContents, libraryEntries, startLibraryReading, unquoted } from "../../../commands/shared/books/library.ts";
import { withFiles } from "../../../core/store.ts";
import { samePath } from "../../../library/index.ts";
import { readBody, sendJson } from "../../page/index.ts";
import type { Served } from "../index.ts";
import { packageWork } from "./work.ts";

/**
 * This computer's library as the page shows it (D-491 (13)): each entry with its books read, being read and skipped, and whether the campaign uses it; and the
 * work under way, if any.
 */
export async function libraryNow(response: ServerResponse, served: Served): Promise<void>
{
    try {
        await served.session.ready();
        const entries = withFiles(served.session, () => libraryEntries(requireCampaign(served.context.folder), served.context));
        // Books still to read, as after the computer started again, are read now: the page counts them as they come.
        startLibraryReading(served.context);
        sendJson(response, 200, { entries, ...(served.packageWork === undefined ? {} : { working: served.packageWork }) });
    } catch (error) {
        sendJson(response, 400, { error: error instanceof Error ? error.message : String(error) });
    }
}

/**
 * A folder or a book of the library the player turns on in the campaign on the page, off, or takes off this computer (D-491 (13)), as config does with the
 * player as who did it: one new to the computer with their yes in a window of their computer, never the page's click (D-477); the books are never touched.
 * One work at a time, as the packages'.
 */
export async function changeLibrary(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ action: z.enum(["add", "remove", "forget"]), path: z.string().trim().min(1).max(1000) }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send what to do with which folder: { action: add, remove or forget, path }." });
        return;
    }

    const { action } = parsed.data;
    const path = unquoted(parsed.data.path);
    await packageWork(response, served, path, "library", async (context) => {
        const root = requireCampaign(context.folder);
        const before = libraryEntries(root, context).find((entry) => entry.used && samePath(entry.path, path)) !== undefined;
        const input = action === "add" ? { add: [path] } : { remove: [path], ...(action === "forget" ? { computer: true } : {}) };
        await config.run(config.input.parse({ setting: "library", ...input }), context);
        const after = libraryEntries(root, context).find((entry) => entry.used && samePath(entry.path, path)) !== undefined;
        // The master hears only of a change to this campaign's library.
        const news = before === after
            ? ""
            : after
            ? `The player, on the dashboard, turned on ${path} in the campaign's library: ${libraryContents(context, path)}. Before you rule on what they cover, `
                + "search them with rules, even when you know the system's rule."
            : `The player, on the dashboard, turned off ${path} in the campaign's library.`;
        return { kind: "library", news };
    });
}
