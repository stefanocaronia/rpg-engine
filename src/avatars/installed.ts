// The avatars installed on this computer for every campaign, as packages of data alone, each in a folder of its own named by its id, read and checked; a
// linked one read from its author's folder; and the engine's own, the robot, read by the same code.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { isNameId, nameId } from "../core/packages/id.ts";
import { linkedFolder } from "../core/packages/linked.ts";
import { files } from "../core/store.ts";
import { type Avatar, readAvatar } from "./avatar.ts";

/** The folder of the engine's own avatar, the robot, in the package from src/avatars/ and dist/avatars/ alike: two levels up. */
export const robotFolder = fileURLToPath(new URL("../../avatars/robot/", import.meta.url));

/** The id of the engine's own avatar, which no installed avatar may take. */
export const robotId = "robot";

/**
 * An avatar installed on this computer: its id, which names its folder among the installed ones, `entry`; the folder its files are read from, the author's
 * when it is linked; the avatar when it passes its checks, else what to fix, each a line.
 */
export interface InstalledAvatar
{
    id: string;
    entry: string;
    folder: string;
    linked?: true;
    avatar?: Avatar;
    problems: string[];
}

/** The avatars in this folder, by their id; one refused is listed with its problems, for the player to see why it is not offered. */
export function installedAvatars(folder: string): InstalledAvatar[]
{
    return files().entries(folder)
        .filter((entry) => entry.isFolder && isNameId(entry.name))
        .map((entry) => entry.name)
        .sort()
        .flatMap((id) => installedAvatar(folder, id) ?? []);
}

/** The avatar of this id among those installed in this folder, its link followed; undefined when there is none. */
export function installedAvatar(folder: string, id: string): InstalledAvatar | undefined
{
    const entry = join(folder, id);

    if (!isNameId(id) || id === robotId || files().modified(entry) === undefined) {
        return undefined;
    }

    const linked = linkedFolder(entry);

    if (linked === undefined) {
        return { id, entry, folder: entry, ...readAvatar(entry) };
    }

    if (files().modified(linked) === undefined) {
        const gone = `the folder it is linked to, ${linked}, is gone: link it again with package install <its folder> --link, or take it away with package uninstall avatar:${id}`;
        return { id, entry, folder: linked, linked: true, problems: [gone] };
    }

    return { id, entry, folder: linked, linked: true, ...readAvatar(linked) };
}

/** The engine's own avatar, the robot, as the same code reads a package's. */
export function robotAvatar(): InstalledAvatar
{
    return { id: robotId, entry: robotFolder, folder: robotFolder, ...readAvatar(robotFolder) };
}

/** Whether a text is an avatar's id: lowercase letters and digits, joined by hyphens. */
export function isAvatarId(text: string): boolean
{
    return isNameId(text);
}

/** The id of an avatar by its name, lowercase letters, digits and hyphens: Old Wizard is old-wizard; a name without such letters, by a print of it. */
export function avatarId(name: string): string
{
    return nameId(name, "avatar");
}
