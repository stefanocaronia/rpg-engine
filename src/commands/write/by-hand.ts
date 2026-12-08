// A page's whole text as its author writes it by hand on the adventure's document (D-642): read with the version it has, written back only over that
// version, so that what the co-author wrote meanwhile is never lost. Only while an adventure is written; the page's, never the master's.
import { createHash } from "node:crypto";
import { join } from "node:path";
import { z } from "zod";
import { campaignKind, requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { defineCommand } from "../../core/registry.ts";
import { files } from "../../core/store.ts";
import { type Page, pageNamed, splitPageFile, writePage } from "../../pages/index.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";

/** A page's own text as its author edits it: its name, its text without its fields, and the version it was read at. */
export interface HandText
{
    name: string;
    body: string;
    version: string;
}

/** A page written over a version it no longer has: its text as it is now, to show the author. */
export class PageChanged extends Error
{
    readonly now: HandText;

    constructor(now: HandText)
    {
        super(`${now.name} changed after you opened it, as the co-author wrote on it: here is its text now. Copy what you wrote, then write it again over this.`);
        this.now = now;
    }
}

/** The text of a page of the campaign by hand, as its author reads it to edit; refused in a game. */
export function handText(context: Context, name: string): HandText
{
    const root = writingCampaign(context);
    return textOf(root, ownPage(root, context, name));
}

/** Writes a page's whole text by hand: only over the version given; the page as it is after. */
export const writeByHand = defineCommand({
    name: "write-by-hand",
    description: "Write a page's whole text as its author does on the adventure's document, over the version they read.",
    group: "game",
    writingOnly: true,
    input: z.object({
        page: z.string().trim().min(1).max(200),
        body: z.string().max(200_000),
        version: z.string().min(1).max(64),
    }),

    run(input, context): HandText & { changed: boolean; }
    {
        const root = writingCampaign(context);
        const page = ownPage(root, context, input.page);
        const before = textOf(root, page);

        if (before.version !== input.version) {
            throw new PageChanged(before);
        }

        const written = writePage(campaignWorld(root, context), page.name, undefined, { body: input.body });

        if (written.changed) {
            appendLogEntry(root, newDatedLogEntry(root, context, "page-updated", "hidden", { page: page.name, text: "whole", why: "written by hand by the author" }));
        }

        return { ...textOf(root, written.page), changed: written.changed };
    },

    format(result)
    {
        return result.changed ? `Wrote the text of ${result.name}.` : `${result.name} already had this text: nothing changed.`;
    },
});

/** The campaign of the context, which must be one for writing. */
/** The campaign's folder, refused unless an adventure is written there. */
export function writingCampaign(context: Context): string
{
    const root = requireCampaign(context.folder);

    if (campaignKind(root) !== "writing") {
        throw new Error("Pages are written and renamed by hand only while an adventure is written: in a game the master writes them.");
    }

    return root;
}

/** The campaign's own page by its name, never one of the game system, which the campaign only reads. */
function ownPage(root: string, context: Context, name: string): Page
{
    const page = pageNamed(campaignWorld(root, context), name);

    if (page === undefined) {
        throw new Error(`There is no page ${name}: it may have been renamed or removed. Reload the page.`);
    }

    if (page.system !== undefined) {
        throw new Error(`${page.name} is a page of the game system, which the adventure only reads: ask the co-author to change it for the adventure.`);
    }

    return page;
}

/** The page's text without its fields, and its version: a short hash of the file as it is on disk. */
function textOf(root: string, page: Page): HandText
{
    const file = files().fresh(join(root, page.path)) ?? "";
    return { name: page.name, body: splitPageFile(file).body, version: createHash("sha256").update(file).digest("hex").slice(0, 16) };
}
