// The game master's avatar as a package of its own (D-662): unpacked for every campaign on this computer, or linked for its author, checked as it is read,
// listed and taken away by its name or its id; a new one made from the robot. Data alone, so no player's yes.
import { basename, join } from "node:path";
import { parse } from "yaml";
import { manifestFileName } from "../../adventures/index.ts";
import { avatarFileName, avatarFilesNamed, avatarFilesServed, type AvatarForm, avatarId, avatarTemplate, type InstalledAvatar, readAvatar, robotId } from "../../avatars/index.ts";
import { topFile } from "../../core/archive.ts";
import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { linkFileName } from "../../core/packages/linked.ts";
import { Refusal } from "../../core/refusal.ts";
import { files } from "../../core/store.ts";
import { getVersion } from "../../core/version.ts";
import { packageOrigin } from "../../packages/index.ts";
import { avatarsFolder, avatarsHere, keptFiles, placeTrial, unpackedSource, writeTrial } from "../shared/packages/unpacked.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import type { DataPackage } from "./data.ts";
import type { ListedAvatar, PackageResult } from "./result.ts";

// A licence at an avatar's top, beside the files its avatar.yaml names.
const licence = /^(licen[cs]e|copying)(\.(md|txt))?$/i;

/**
 * Installs an avatar for every campaign on this computer, in the folder of its id, taking the place of one with the same; refused whole when it fails a
 * check. It keeps its avatar.yaml, the files that names, the pictures its drawing shows and a licence at its top: nothing else a repository holds.
 */
export function avatarInstalled(root: string, context: Context, data: DataPackage): PackageResult
{
    const folder = installedAvatarsFolder(context);
    const text = (bytes: Uint8Array | undefined): string | undefined => (bytes === undefined ? undefined : new TextDecoder().decode(bytes));
    const read = (name: string): string | undefined => text(data.entries.find(([parts]) => parts.join("/") === name)?.[1]);
    const named = new Set(avatarFilesNamed(text(topFile(data.entries, avatarFileName)?.[1]) ?? "", read));
    const keep = (parts: string[]): boolean => isAvatarYaml(parts) || named.has(parts.join("/")) || (parts.length === 1 && licence.test(parts[0]));
    const kept = keptFiles(data.label, data.entries, keep, "avatar-refused", "an avatar").map(([parts, bytes]): [string[], Uint8Array] => [isAvatarYaml(parts) ? [avatarFileName] : parts, bytes]);
    // Checked where it is written, in a folder of its own that no list reads, then put where its id puts it.
    const trial = writeTrial(folder, context, kept, data.source);

    try {
        const reading = readAvatar(trial);

        if (reading.avatar === undefined) {
            const why = reading.problems.map((problem) => problem.replaceAll(trial, data.label)).join("; ");
            throw new Refusal(`${data.label} is no avatar the dashboard can use: ${why}. Nothing changed.`, "avatar-refused", { name: data.label, why });
        }

        const avatar = reading.avatar;
        const id = ownId(avatar.name);
        const before = avatarsHere(context).find((one) => one.id === id);
        placeTrial(trial, join(folder, id), context);
        appendLogEntry(root, newDatedLogEntry(root, context, "package-installed", "public", { package: id, version: avatar.version ?? "", verified: false, kind: "avatar" }));
        return {
            kind: "avatar-installed",
            avatar: { id, name: avatar.name, ...(avatar.version === undefined ? {} : { version: avatar.version }) },
            ...(before === undefined ? {} : { replaced: { name: before.avatar?.name ?? before.id, ...(before.avatar?.version === undefined ? {} : { version: before.avatar.version }) } }),
        };
    } finally {
        files().removeFolder(trial);
    }
}

/**
 * Links an avatar's folder of this computer for its author, for every campaign, in place of an installed avatar of the same id: its folder among the
 * installed ones holds only the path of the author's, which is read where it is, never copied. One that fails its checks is linked too, for its author to
 * see why.
 */
export function avatarLinked(root: string | undefined, context: Context, folder: string): PackageResult
{
    const avatars = installedAvatarsFolder(context);
    const reading = readAvatar(folder);
    const name = reading.avatar?.name ?? looseName(folder) ?? basename(folder);
    const id = ownId(name);
    const before = avatarsHere(context).find((one) => one.id === id);
    const trial = writeTrial(avatars, context, [[[linkFileName], new TextEncoder().encode(`${folder}\n`)]], folder);

    try {
        placeTrial(trial, join(avatars, id), context);
    } finally {
        files().removeFolder(trial);
    }

    if (root !== undefined) {
        appendLogEntry(root, newDatedLogEntry(root, context, "package-installed", "public", { package: id, version: reading.avatar?.version ?? "", verified: false, kind: "avatar" }));
    }

    return {
        kind: "avatar-installed",
        avatar: { id, name, ...(reading.avatar?.version === undefined ? {} : { version: reading.avatar.version }) },
        linked: folder,
        ...(reading.problems.length === 0 ? {} : { problems: reading.problems }),
        ...(before === undefined ? {} : { replaced: { name: before.avatar?.name ?? before.id, ...(before.avatar?.version === undefined ? {} : { version: before.avatar.version }) } }),
    };
}

/** Makes a new avatar from the robot in an empty folder, a living drawing or a picture for each mood, and links it. */
export function avatarMade(root: string | undefined, context: Context, name: string, form: AvatarForm, target: string): PackageResult
{
    const id = ownId(name);

    if (avatarsHere(context).some((one) => one.id === id)) {
        throw new Refusal(
            `An avatar ${id} is installed on this computer already: give the new one another name, or take that one away first with package uninstall avatar:${id}. Nothing changed.`,
            "avatar-here",
            { name: id },
        );
    }

    for (const [path, text] of avatarTemplate(name, form, getVersion())) {
        files().write(join(target, ...path.split("/")), text);
    }

    const linked = avatarLinked(root, context, target);
    return linked.kind === "avatar-installed" ? { ...linked, made: form } : linked;
}

/** Takes an installed avatar off this computer: its folder among the installed ones, never the author's folder a linked one is read from. */
export function avatarUninstalled(root: string | undefined, context: Context, found: InstalledAvatar): PackageResult
{
    files().removeFolder(found.entry);

    if (root !== undefined) {
        appendLogEntry(root, newDatedLogEntry(root, context, "package-uninstalled", "public", { package: found.id, kind: "avatar" }));
    }

    return { kind: "uninstalled", name: found.avatar?.name ?? found.id, wasUsed: false, extension: false };
}

/** The avatars on this computer as list gives them: each with its id, its form, the folder a linked one is read from, and why one is not offered. */
export function avatarsListed(context: Context): ListedAvatar[]
{
    return avatarsHere(context).map((one) => ({
        id: one.id,
        name: one.avatar?.name ?? one.id,
        ...packageOrigin({ by: "data", source: one.linked === true ? one.folder : unpackedSource(one.entry) }),
        ...(one.avatar?.version === undefined ? {} : { version: one.avatar.version }),
        ...(one.avatar?.description === undefined ? {} : { description: one.avatar.description }),
        ...(one.avatar === undefined ? {} : { form: one.avatar.form }),
        ...(one.linked === true ? { linked: one.folder } : {}),
        ...(one.problems.length === 0 ? {} : { problems: one.problems }),
    }));
}

/** Whether a folder of this computer can be linked as an avatar: it has avatar.yaml at its top and is no adventure, which comes first. */
export function isAvatarFolder(folder: string): boolean
{
    return files().exists(join(folder, avatarFileName)) && !files().exists(join(folder, manifestFileName));
}

/** What install says of an avatar: copied, linked from its author's folder, or made from the robot and linked, with what keeps it from being offered. */
export function avatarInstalledText(result: Extract<PackageResult, { kind: "avatar-installed"; }>): string
{
    const { avatar, replaced, linked, problems } = result;
    const named = `${avatar.name}${avatar.version === undefined ? "" : ` ${avatar.version}`}`;
    const was = replaced === undefined ? "" : ` It takes the place of ${replaced.name}${replaced.version === undefined ? "" : ` ${replaced.version}`}.`;
    const refused = problems === undefined ? "" : ` It is not offered until it passes its checks: ${problems.join("; ")}.`;

    if (linked === undefined) {
        return `Installed the avatar ${named} for every campaign on this computer: the player chooses it in Settings.${was}`;
    }

    const said = result.made === undefined
        ? `Linked the avatar ${named}, read from ${linked}: it shows in the dashboard of any campaign on this computer, chosen in Settings, and the dashboard shows each change by itself.`
        : `Made the avatar ${named} in ${linked}, ${
            result.made === "drawing" ? "a living drawing, avatar.svg" : "a picture for each mood, in moods/"
        }, from the robot, and linked it: choose it in Settings, in the dashboard of any campaign on this computer. Draw over it there: the dashboard shows each change by itself.`;
    return `${said}${was}${refused}`;
}

/** The files of the folder an avatar's address serves, by their names: none for one that fails its checks. */
export function servedFiles(found: InstalledAvatar): string[]
{
    return found.avatar === undefined ? [] : avatarFilesServed(found.avatar);
}

/** The id of an avatar by its name, refused when it would take the engine's own robot's. */
function ownId(name: string): string
{
    const id = avatarId(name);

    if (id === robotId) {
        throw new Refusal(`${name} would take the id ${robotId}, the engine's own avatar's: give the avatar another name in its avatar.yaml. Nothing changed.`, "avatar-refused", {
            name,
            why: `${robotId} is the engine's own avatar`,
        });
    }

    return id;
}

/** The folder of the installed avatars, where the game's server or the command line keep them. */
function installedAvatarsFolder(context: Context): string
{
    const folder = avatarsFolder(context);

    if (folder === undefined) {
        throw new Error("Avatars are installed only by the game's server or the command line, which keep them for every campaign on this computer.");
    }

    return folder;
}

/** The name an avatar.yaml gives, read without any check, for an avatar linked while it fails one; undefined when it gives none. */
function looseName(folder: string): string | undefined
{
    try {
        const read = parse(files().text(join(folder, avatarFileName)) ?? "") as { name?: unknown; } | null;
        return typeof read?.name === "string" && read.name.trim() !== "" ? read.name.trim() : undefined;
    } catch {
        return undefined;
    }
}

/** Whether a path of a package is its avatar.yaml, at its top, in any case. */
function isAvatarYaml(parts: string[]): boolean
{
    return parts.length === 1 && parts[0].toLowerCase() === avatarFileName;
}
