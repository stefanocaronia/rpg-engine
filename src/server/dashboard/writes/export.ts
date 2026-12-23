import type { IncomingMessage, ServerResponse } from "node:http";
import { basename, join } from "node:path";
import { z } from "zod";
import { findCampaign } from "../../../campaign/index.ts";
import { packageCommand } from "../../../commands/package/package.ts";
import { exportsFolderName } from "../../../commands/shared/campaign/saves.ts";
import { refusalBody } from "../../../core/refusal.ts";
import { files, withFiles } from "../../../core/store.ts";
import { readBody, securityHeaders, send, sendJson } from "../../page/index.ts";
import type { Served } from "../index.ts";

/** The campaign exported as an adventure on the page (ADV-7), with the credits the player gives: the name of its file, which the page then downloads. */
export async function exportCampaign(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ author: z.string().trim().min(1).max(200).optional(), license: z.string().trim().min(1).max(200).optional() }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send the credits, if any: { author, license }." });
        return;
    }

    try {
        await served.session.ready();
        const result = await withFiles(served.session, () => packageCommand.run(packageCommand.input.parse({ action: "export", ...parsed.data }), { ...served.context, actor: "player" }));
        sendJson(response, 200, result.kind === "exported" ? { file: basename(result.file), pages: result.pages } : {});
    } catch (error) {
        sendJson(response, 400, refusalBody(error));
    }
}

/** A zip of the campaign's exports/ folder, for the browser to save: by its name alone, never a path. */
export function exportedFile(response: ServerResponse, served: Served, name: string): void
{
    const root = findCampaign(served.context.folder);
    const path = root === undefined || basename(name) !== name || !/\.adventure\.zip$/i.test(name) ? undefined : join(root, exportsFolderName, name);
    const bytes = path === undefined ? undefined : files().bytes(path);

    if (bytes === undefined) {
        send(response, 404, "text/plain; charset=utf-8", "There is no such export: export the campaign again.");
        return;
    }

    response.writeHead(200, {
        ...securityHeaders,
        "Content-Type": "application/zip",
        "Content-Disposition": `attachment; filename*=UTF-8''${encodeURIComponent(name)}`,
        "Cache-Control": "no-store",
    });
    response.end(bytes);
}
