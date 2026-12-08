// What the table reads of a picture asked from the page (T-328): the one a page shows now, and why its making failed, as the image command logs it.
import { shownImage } from "../../commands/shared/campaign/images.ts";
import { campaignWorld } from "../../commands/shared/campaign/world.ts";
import type { Context } from "../../core/context.ts";
import { readLog } from "../../core/log.ts";
import { findPage } from "../../pages/index.ts";

/** The picture the page `name` shows now, as its file and when it changed; none without one, or without such a page. */
export function pagePicture(root: string, context: Context, name: string): string | undefined
{
    const world = campaignWorld(root, context);
    const page = findPage(world, name);
    const image = page === undefined ? undefined : shownImage(root, context, world, page);
    return image === undefined ? undefined : `${image.file}?v=${image.version}`;
}

/** Why the making of the picture of `name` failed since `since`, in milliseconds, by the log's last image-refused entry for it; none where none is. */
export function pictureRefusal(root: string, name: string, since: number): string | undefined
{
    const refused = readLog(root).findLast((entry) => entry.type === "image-refused" && entry.data.page === name && Date.parse(entry.at) >= since);
    return typeof refused?.data.why === "string" ? refused.data.why : undefined;
}
