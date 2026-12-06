// The campaign's inbox (D-589 (2), (4)): where the player's own files come in, attached in the chat of the page or put there by hand. The engine lists them,
// gives them to the master to see or read, keeps what the page sends, and takes them away: only files really in it, never a link to elsewhere.
import { createHash } from "node:crypto";
import { basename, extname, isAbsolute, join, relative } from "node:path";
import { inboxFolderName } from "../../../campaign/index.ts";
import { filesIn, realPath } from "../../../core/files.ts";
import { files, isInside } from "../../../core/store.ts";
import { documentKinds } from "../../../documents/index.ts";

/** A file of the inbox: its name as the master gives it, from the campaign's folder, such as inbox/map.png; its path; what it is; how many bytes it has. */
export interface InboxFile
{
    name: string;
    path: string;
    kind: InboxKind;
    size: number;
}

/** What a file of the inbox is to the engine, by its extension: a picture to see, a document to read, or something it does neither with. */
export type InboxKind = "picture" | "document" | "other";

/** The pictures the inbox takes and shows, by their extension, as image keeps them. */
export const pictureKinds = [".png", ".jpg", ".jpeg", ".webp", ".svg"];

/** The largest file the page sends to the inbox: a whole book in a PDF, far less than the memory holds. */
export const largestAttached = 100 * 1024 * 1024;

/** The kinds of file the page sends to the inbox, by their extension: pictures and the documents the engine reads. */
export const attachedKinds = [...pictureKinds, ...documentKinds];

/** What a file is, by its extension. */
export function inboxKind(name: string): InboxKind
{
    const kind = extname(name).toLowerCase();
    return pictureKinds.includes(kind) ? "picture" : documentKinds.includes(kind) ? "document" : "other";
}

/** The files in the campaign's inbox and in the folders inside it, in order; never a link, a hidden file, or what the system leaves in a folder. */
export function inboxFiles(root: string): InboxFile[]
{
    const folder = join(root, inboxFolderName);
    return filesIn(folder, isShown).filter((path) => !isLinked(path)).map((path) => fileOf(root, path));
}

/**
 * A file of the inbox by the name the master gives it: inbox/map.png, map.png, or its full path; refused, saying how to find the right one, when it is no
 * file really in the inbox, as a link to elsewhere or a path out of it.
 */
export function inboxFile(root: string, name: string): InboxFile
{
    const given = name.trim().replaceAll("\\", "/");
    const inbox = join(root, inboxFolderName);
    const path = isAbsolute(given) ? given : join(inbox, given.replace(new RegExp(`^(?:\\./)?${inboxFolderName}/`, "i"), ""));
    const inside = isInside(realPath(inbox), realPath(path)) && isInside(inbox, path);

    if (!inside || !isShown(basename(path)) || files().size(path) === undefined || isLinked(path)) {
        const listed = inboxFiles(root).map((file) => file.name);
        const there = listed.length === 0 ? "The inbox is empty." : `In it: ${listed.slice(0, shownFiles).join(", ")}${listed.length > shownFiles ? `, and ${listed.length - shownFiles} more` : ""}.`;
        throw new Error(`There is no file ${name.trim()} in the campaign's inbox. ${there} Nothing changed.`);
    }

    return fileOf(root, path);
}

/** The files of a folder of the inbox, by the name the master gives it, as inbox/notes or notes; none where there is no such folder, or one out of it. */
export function inboxFolderFiles(root: string, name: string): InboxFile[]
{
    const within = name.trim().replaceAll("\\", "/").replace(new RegExp(`^(?:\\./)?${inboxFolderName}/`, "i"), "").replace(/\/+$/, "");
    const prefix = `${inboxFolderName}/${within}/`.toLowerCase();
    return within === "" || within.split("/").includes("..") ? [] : inboxFiles(root).filter((file) => file.name.toLowerCase().startsWith(prefix));
}

/**
 * Keeps a file the page sent in the inbox, under its own name made safe for any computer, in the folders its name gives, as a folder attached whole does
 * (Gemma/maps/ground.jpg), each made safe too: where a file of that name is there with other bytes, under the name with a number; where one is there with
 * the same bytes, as the same file sent again, that one. Its name from the campaign's folder.
 */
export function keepInInbox(root: string, wanted: string, bytes: Uint8Array): string
{
    // A part that climbs, or stays where it is, is no folder: left out, so that nothing leaves the inbox.
    const parts = wanted.replaceAll("\\", "/").split("/").filter((part) => !["", ".", ".."].includes(part.trim()));
    const inbox = join(root, inboxFolderName, ...parts.slice(0, -1).map((part) => safeName(part)));
    const name = safeName(parts.at(-1) ?? wanted);
    const extension = extname(name);
    const stem = name.slice(0, name.length - extension.length);
    const print = fingerprint(bytes);

    for (let count = 1;; count++) {
        const path = join(inbox, count === 1 ? name : `${stem} ${count}${extension}`);

        if (files().modified(path) === undefined) {
            files().writeBytes(path, bytes);
            return fileOf(root, path).name;
        }

        // A folder of that name, a link, or a file with other bytes: the next number. Only a file as long is read.
        if (files().size(path) === bytes.length && !isLinked(path) && fingerprint(files().bytes(path) ?? new Uint8Array()) === print) {
            return fileOf(root, path).name;
        }
    }
}

/** The inbox's files named in a line, the first few and how many more, for the master. */
export function inboxNames(found: InboxFile[]): string
{
    const names = found.slice(0, shownFiles).map((file) => file.name);
    return found.length > shownFiles ? `${names.join(", ")} and ${found.length - shownFiles} more` : names.join(", ");
}

/** The inbox in a line for status, where it holds something; undefined where it is empty. */
export function inboxLine(root: string): string | undefined
{
    const found = inboxFiles(root);
    return found.length === 0 ? undefined : `In the inbox, the player's files to look at with inbox: ${inboxNames(found)}.`;
}

/** A size as people read it: bytes, KB or MB. */
export function sizeText(size: number): string
{
    return size < 1024 ? `${size} bytes` : size < 1024 * 1024 ? `${Math.round(size / 1024)} KB` : `${(size / 1024 / 1024).toFixed(1)} MB`;
}

// How many of the inbox's files a line names.
const shownFiles = 8;

// The longest name a file keeps, extension included.
const longestName = 100;

function fileOf(root: string, path: string): InboxFile
{
    return { name: relative(root, path).replaceAll("\\", "/"), path, kind: inboxKind(path), size: files().size(path) ?? 0 };
}

/** A file the player means: none hidden, as .DS_Store, nor what Windows leaves in a folder. */
function isShown(name: string): boolean
{
    return !name.startsWith(".") && !["desktop.ini", "thumbs.db"].includes(name.toLowerCase());
}

/** Whether a path is a link, symbolic or a junction, or a file with another name elsewhere: the engine reads none of them in the inbox. */
function isLinked(path: string): boolean
{
    return files().isLink(path);
}

/** A file's name as any computer takes it: no folder, no character a system refuses, not too long, its extension kept. */
function safeName(wanted: string): string
{
    const plain = basename(wanted.replaceAll("\\", "/")).replace(/[\u0000-\u001f<>:"/\\|?*]/g, " ").replace(/\s+/g, " ").trim().replace(/^[.\s]+|[.\s]+$/g, "");
    const extension = extname(plain).toLowerCase();
    const stem = plain.slice(0, plain.length - extension.length).slice(0, longestName - extension.length).trim();
    // Names Windows keeps for its devices, as con or nul, whatever their extension.
    const reserved = /^(?:con|prn|aux|nul|com\d|lpt\d)$/i.test(stem);
    return `${stem === "" || reserved ? `file${stem === "" ? "" : ` ${stem}`}` : stem}${extension}`;
}

function fingerprint(bytes: Uint8Array): string
{
    return createHash("sha256").update(bytes).digest("hex");
}
