// The avatars of the game master the dashboard serves (D-662): what the page may show, as data, never markup, and the pictures of an avatar's folder, each
// only a file its avatar.yaml or its drawing names, from its folder, served so that it runs nothing.
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname } from "node:path";
import { type Avatar, avatarFilesServed, drawingSent, type InstalledAvatar, installedAvatar, isAvatarId, robotAvatar, robotId } from "../../avatars/index.ts";
import { findCampaign } from "../../campaign/index.ts";
import { systemDefaultAvatar } from "../../commands/shared/campaign/avatar.ts";
import { campaignSystem } from "../../commands/shared/campaign/world.ts";
import { avatarsFolder, avatarsHere } from "../../commands/shared/packages/unpacked.ts";
import { campaignPrint } from "../../core/files.ts";
import { packageFile } from "../../core/packages/file.ts";
import { folderPrint } from "../../core/packages/linked.ts";
import { pathInAddress } from "../../core/paths.ts";
import { files, withFiles } from "../../core/store.ts";
import { decoded, type LoadingAvatar, picturePolicy, send, sendJson, sendTagged } from "../page/index.ts";
import type { Served } from "./index.ts";
import { sharedPrefs } from "./prefs.ts";

/** Where the page finds the pictures of the avatars, by their id: avatars/<id>/<file>, a linked one's id with a print of its files, avatars/<id>.<print>/<file>. */
export const avatarsAddress = "/avatars";

const pictureTypes: Record<string, string> = { ".png": "image/png", ".jpg": "image/jpeg", ".jpeg": "image/jpeg", ".webp": "image/webp", ".svg": "image/svg+xml" };

/**
 * What /api/avatar answers (D-662): the campaign, its system and the avatar that system names when it is installed, and every avatar the page may show, the
 * robot first, each with what the page draws: a living one's tree and CSS, a pictures one's addresses.
 */
export async function avatarNow(response: ServerResponse, served: Served): Promise<void>
{
    const root = findCampaign(served.context.folder);
    await served.session.ready();
    const shown = withFiles(served.session, () => {
        const system = root === undefined ? undefined : campaignSystem(root, served.context);
        const chosen = root === undefined ? undefined : systemDefaultAvatar(root, served.context);
        const avatars = [robotAvatar(), ...avatarsHere(served.context)].flatMap((one) => shownAvatar(one) ?? []);
        return {
            ...(root === undefined ? {} : { campaign: campaignPrint(root) }),
            ...(system === undefined ? {} : { system: system.name }),
            ...(chosen === undefined ? {} : { default: chosen.id }),
            avatars,
        };
    });
    sendJson(response, 200, shown);
}

/**
 * A picture of an avatar at avatars/<id>[.<print>]/<file>: only one its avatar.yaml names or its drawing shows, of its folder by its real path, and only
 * while it passes its checks. It runs nothing, whoever made it, even an SVG opened by itself.
 */
export async function sendAvatarFile(path: string, request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const [named = "", ...rest] = path.split("/");
    const id = named.split(".")[0];
    const name = decoded(rest.join("/"))?.replaceAll("\\", "/");
    await served.session.ready();
    const bytes = name === undefined ? undefined : withFiles(served.session, () => {
        const found = avatarOf(served, id);
        const avatar = found?.avatar;

        if (found === undefined || avatar === undefined || !avatarFilesServed(avatar).includes(name)) {
            return undefined;
        }

        const file = packageFile(found.folder, name);
        return file === undefined ? undefined : files().bytes(file);
    });
    const type = name === undefined ? undefined : pictureTypes[extname(name).toLowerCase()];

    if (bytes === undefined || type === undefined) {
        send(response, 404, "text/plain; charset=utf-8", `Nothing at ${avatarsAddress}/${path}.`);
        return;
    }

    sendTagged(request, response, bytes, { "Content-Type": type, "Content-Security-Policy": picturePolicy });
}

/**
 * What the loading screen shows of the campaign's avatar, as the page will show it (D-662): the one the player keeps for the campaign on this computer, while it
 * passes its checks, else the system's default where it is installed; undefined for the robot, the loading screen's own.
 */
export async function loadingAvatar(served: Served): Promise<LoadingAvatar | undefined>
{
    const root = findCampaign(served.context.folder);

    if (root === undefined) {
        return undefined;
    }

    await served.session.ready();
    return withFiles(served.session, () => {
        const kept = sharedPrefs(served).prefs[`rpg-engine.campaign-avatar.${campaignPrint(root)}`];
        const picked = kept?.startsWith("avatar:") === true ? avatarOf(served, kept.slice("avatar:".length)) : undefined;
        const chosen = kept === robotId ? undefined : picked?.avatar !== undefined ? picked : systemDefaultAvatar(root, served.context);
        const shown = chosen === undefined ? undefined : shownAvatar(chosen) as { moods?: Record<string, string>; } | undefined;
        return chosen === undefined || shown === undefined ? undefined : shown.moods?.neutral === undefined ? "die" : { picture: shown.moods.neutral };
    });
}

/** The avatar of this id, the robot's or one installed; undefined when there is none. */
function avatarOf(served: Served, id: string): InstalledAvatar | undefined
{
    if (id === robotId) {
        return robotAvatar();
    }

    const folder = avatarsFolder(served.context);
    return folder === undefined || !isAvatarId(id) ? undefined : installedAvatar(folder, id);
}

/** An avatar as the page shows it, its files at its own address; undefined while it fails a check, as the page never offers it. */
function shownAvatar(found: InstalledAvatar): object | undefined
{
    const avatar = found.avatar;

    if (avatar === undefined) {
        return undefined;
    }

    // A linked avatar's address changes with its files, so that the page takes a picture its author changed, not the one it holds.
    const address = found.linked === true ? `${avatarsAddress}/${found.id}.${folderPrint([found.folder])}` : `${avatarsAddress}/${found.id}`;
    const at = (file: string): string => `${address}/${pathInAddress(file)}`;
    return {
        id: found.id,
        name: avatar.name,
        ...(avatar.version === undefined ? {} : { version: avatar.version }),
        ...(avatar.description === undefined ? {} : { description: avatar.description }),
        ...drawn(avatar, at),
    };
}

/** What the page draws of an avatar, by its form, each file at the address `at` gives it. */
function drawn(avatar: Avatar, at: (file: string) => string): object
{
    if (avatar.form === "drawing") {
        const small = avatar.small === undefined ? undefined : "picture" in avatar.small ? { picture: at(avatar.small.picture) } : drawingSent(avatar.small, at);
        return { form: "drawing", drawing: drawingSent(avatar.drawing, at), ...(small === undefined ? {} : { small }) };
    }

    const moods = Object.fromEntries(Object.entries(avatar.moods).map(([mood, file]) => [mood, at(file)]));
    return {
        form: "pictures",
        moods,
        ...(avatar.small === undefined ? {} : { small: at(avatar.small) }),
        ...(avatar.asleep === undefined ? {} : { asleep: at(avatar.asleep) }),
    };
}
