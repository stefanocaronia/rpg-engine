// What the table reads of a picture asked from the page (T-328): the one a page shows now, and why its making failed, as the image command logs it; and the
// pictures the master set, as it logs them too (T-243).
import { campaignKind } from "../../campaign/index.ts";
import { shownImage } from "../../commands/shared/campaign/images.ts";
import { campaignWorld } from "../../commands/shared/campaign/world.ts";
import { knowsPage, playerKnowledge } from "../../commands/shared/characters/knowledge.ts";
import { seenAs } from "../../commands/view/known/index.ts";
import type { Context } from "../../core/context.ts";
import { readLog } from "../../core/log.ts";
import { findPage, isPartyMember } from "../../pages/index.ts";

/** The picture the page `name` shows now, as its file and when it changed; none without one, or without such a page. */
export function pagePicture(root: string, context: Context, name: string): string | undefined
{
    const world = campaignWorld(root, context);
    const page = findPage(world, name);
    const image = page === undefined ? undefined : shownImage(root, context, world, page);
    return image === undefined ? undefined : `${image.file}?v=${image.version}`;
}

/**
 * The page `name` as the player sees it, as the dashboard shows it: by its name and type where they know it, the author all; by what they saw, with its
 * stranger's id, where they know it by sight alone (VIEW-15); none where they do not see it, or without such a page.
 */
export function pictureSeen(root: string, context: Context, name: string): { name: string; type: string; seen?: string; } | undefined
{
    const world = campaignWorld(root, context);
    const page = findPage(world, name);

    if (page === undefined) {
        return undefined;
    }

    const type = page.type ?? "page";

    if (campaignKind(root) === "writing" || isPartyMember(page)) {
        return { name: page.name, type };
    }

    const knowledge = playerKnowledge(root, world);

    if (knowledge === undefined) {
        return undefined;
    }

    if (knowsPage(knowledge, page)) {
        return { name: page.name, type };
    }

    const seen = seenAs(root, context, world, knowledge, page);
    return seen === undefined ? undefined : { name: seen.words, type, seen: seen.id };
}

/** Why the making of the picture of `name` failed since `since`, in milliseconds, by the log's last image-refused entry for it; none where none is. */
export function pictureRefusal(root: string, name: string, since: number): string | undefined
{
    const refused = readLog(root).findLast((entry) => entry.type === "image-refused" && entry.data.page === name && Date.parse(entry.at) >= since);
    return typeof refused?.data.why === "string" ? refused.data.why : undefined;
}

/** The pages whose picture the master set since `since`, in milliseconds, each with when, by the log's image-set entries: never those the player gave. */
export function picturesSet(root: string, since: number): { page: string; at: number; }[]
{
    return readLog(root).flatMap((entry) => {
        const at = Date.parse(entry.at);
        return entry.type === "image-set" && entry.by === "master" && typeof entry.data.page === "string" && at >= since ? [{ page: entry.data.page, at }] : [];
    });
}
