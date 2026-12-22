// RPG Engine's icon on the desktop and in the system's menu: it opens the launcher as `rpg open` does, with no console, on Windows, macOS and Linux. The
// command line puts it there the first time it runs in a terminal of a machine.
import { existsSync, lstatSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { hostname } from "node:os";
import { basename, isAbsolute, join } from "node:path";
import { fileURLToPath } from "node:url";
import { userDataFolder } from "../../core/context.ts";
import { readDataFile, writeDataFile } from "../../core/data-file.ts";
import { lastingEngineArguments } from "../../core/engine-script.ts";
import { linuxIcons } from "./linux.ts";
import { macIcons } from "./macos.ts";
import { shortcutCommand, windowsAppId, windowsIcons } from "./windows.ts";

/** What the icon starts: Node with the arguments of `rpg open`, in a folder. */
export interface IconCommand
{
    readonly node: string;
    readonly args: readonly string[];
    readonly folder: string;
    /** The PATH it runs with on macOS and Linux: the one of the terminal that made it, which finds the hosts' programs where the desktop's own does not. */
    readonly path: string;
}

/** The folders the icon goes in: the desktop and the system's menu of applications; the tests give their own. */
export interface IconPlaces
{
    readonly desktop: string;
    readonly menu: string;
    /** On Windows, the folder searched for the engine's shortcuts pinned to the taskbar, made again with the others: none when places are given without it. */
    readonly pinned?: string;
}

/**
 * Puts RPG Engine's icon on the desktop and in the menu, the system's own folders unless `places` gives others, with the picture at `image`, the package's
 * own unless given: the files made. It throws when the system refuses, with what went wrong.
 */
export function makeIcons(platform: string, command: IconCommand, places?: IconPlaces, image = iconImage(imageKind(platform))): Promise<string[]>
{
    if (platform === "win32") {
        return windowsIcons(command, image, places);
    }

    if (platform === "darwin") {
        return Promise.resolve(macIcons(command, image, places));
    }

    return Promise.resolve(linuxIcons(command, image, places));
}

/**
 * The icon's picture kept in the engine's data folder, copied there from the package when missing or another: a path that stays when the package moves, as
 * with an update, a link to a copy that goes or a Node manager, where the package's own would leave the icon blank. The package's own where it cannot be kept.
 */
export function keptIconImage(home: string, platform: string): string
{
    const kind = imageKind(platform);
    const source = iconImage(kind);
    const kept = join(home, `icon.${kind}`);

    try {
        const picture = readFileSync(source);

        if (!existsSync(kept) || !readFileSync(kept).equals(picture)) {
            mkdirSync(home, { recursive: true });
            writeFileSync(kept, picture);
        }

        return kept;
    } catch {
        return source;
    }
}

/** How the taskbar knows RPG Engine's windows on Windows: its id, the command that opens the engine again as its icon does, and its picture. */
export interface WindowsIdentity
{
    readonly id: string;
    readonly relaunch: string;
    readonly icon: string;
}

/** The identity of the engine's windows on Windows, which a window pinned to the taskbar keeps: the `rpg` running now, as its icon opens it. */
export function windowsIdentity(systemRoot: string, command = iconCommand(""), home = userDataFolder()): WindowsIdentity
{
    const runs = shortcutCommand(command, systemRoot);
    // The picture the icon keeps in the data folder, where it was made; never written from here.
    const kept = join(home, "icon.ico");
    return { id: windowsAppId, relaunch: `"${runs.target}" ${runs.arguments}`, icon: existsSync(kept) ? kept : iconImage("ico") };
}

/** What the icon starts: the `rpg` running now, the same Node and script, as `rpg open`, in `folder`, the player's home, with this process's PATH. */
export function iconCommand(folder: string, path = process.env.PATH ?? ""): IconCommand
{
    return { node: process.execPath, args: lastingEngineArguments("open"), folder, path };
}

/**
 * Whether the icon was settled on this machine already: made, or tried, or, before, refused; once a machine, since the data folder may be on several. An icon
 * the player took away stays settled, and never comes back by itself.
 */
export function iconSettled(home: string, machine = hostname()): boolean
{
    return iconNotes(home).asked.includes(machine);
}

/** Notes the icon settled on this machine, whether or not it was made. */
export function noteIconSettled(home: string, machine = hostname()): void
{
    const notes = iconNotes(home);

    if (!notes.asked.includes(machine)) {
        writeIconNotes(home, { ...notes, asked: [...notes.asked, machine] });
    }
}

/** Notes the icon made on this machine, its command, files and picture, which settles it there. */
export function noteIconMade(home: string, command: IconCommand, files: readonly string[], machine = hostname(), image?: string): void
{
    const notes = iconNotes(home);
    const asked = notes.asked.includes(machine) ? notes.asked : [...notes.asked, machine];
    const made = { command: commandLine(command), files: [...files], ...(image === undefined ? {} : { image }) };
    writeIconNotes(home, { asked, made: { ...notes.made, [machine]: made } });
}

/** Takes RPG Engine's icon off the desktop and the menu of this machine, the files noted when it was made: those it removed. */
export function removeIcons(home: string, machine = hostname()): string[]
{
    const notes = iconNotes(home);
    // Only RPG Engine's own files, by their names, and links too, whose target the player may have thrown away already.
    const removed = (notes.made[machine]?.files ?? []).filter((file) => iconNames.includes(basename(file)) && lstatSync(file, { throwIfNoEntry: false }) !== undefined);

    // On macOS the icon is an application, a folder.
    for (const file of removed) {
        rmSync(file, { recursive: true, force: true });
    }

    writeIconNotes(home, { ...notes, made: Object.fromEntries(Object.entries(notes.made).filter(([name]) => name !== machine)) });
    return removed;
}

/**
 * Whether the icon made on this machine is still there and runs a Node or script that is gone, taken away by a Node manager or an update, or runs `command`
 * itself with a picture that is gone or was never kept in the data folder: then `command` makes it again. One whose Node and script are another copy's, still
 * there, stays as it is, so that copy is never taken over; one the player removed stays removed.
 */
export function iconToRemake(home: string, command: IconCommand, machine = hostname(), exists: (path: string) => boolean = existsSync): boolean
{
    const made = iconNotes(home).made[machine];

    if (made === undefined || !made.files.some(exists)) {
        return false;
    }

    const same = JSON.stringify(made.command) === JSON.stringify(commandLine(command));
    const gone = !made.command.filter((part) => isAbsolute(part)).every(exists);
    return same ? made.image === undefined || !exists(made.image) : gone;
}

/** What icon.json keeps: the machines where the icon is settled, by their name, under the key they had when they were asked, and the icon made on each. */
interface IconNotes
{
    readonly asked: readonly string[];
    readonly made: Readonly<Record<string, { readonly command: readonly string[]; readonly files: readonly string[]; readonly image?: string; }>>;
}

// The names of the files an icon is made of, on Windows, macOS and Linux: removing touches no other, whatever the notes say.
const iconNames = ["RPG Engine.lnk", "RPG Engine.app", "rpg-engine.desktop"];

/** The icon's image, beside the page's files: src/dashboard/assets and dist/dashboard/assets alike. */
function iconImage(kind: "ico" | "png" | "icns"): string
{
    return fileURLToPath(new URL(`../../dashboard/assets/icon.${kind}`, import.meta.url));
}

function imageKind(platform: string): "ico" | "png" | "icns"
{
    return platform === "win32" ? "ico" : platform === "darwin" ? "icns" : "png";
}

function commandLine(command: IconCommand): string[]
{
    return [command.node, ...command.args];
}

function notesFile(home: string): string
{
    return join(home, "icon.json");
}

function writeIconNotes(home: string, notes: IconNotes): void
{
    writeDataFile(notesFile(home), notes);
}

// The notes kept; none when the file is missing or cannot be read, which only settles the icon again.
function iconNotes(home: string): IconNotes
{
    const texts = (value: unknown): string[] => (Array.isArray(value) ? value.filter((text): text is string => typeof text === "string") : []);
    const read = readDataFile(notesFile(home));
    const notes = typeof read === "object" && read !== null ? read as { asked?: unknown; made?: unknown; } : {};
    const made = typeof notes.made === "object" && notes.made !== null ? notes.made as Record<string, { command?: unknown; files?: unknown; image?: unknown; } | null> : {};
    const icon = (read: { command?: unknown; files?: unknown; image?: unknown; } | null) => ({
        command: texts(read?.command),
        files: texts(read?.files),
        ...(typeof read?.image === "string" ? { image: read.image } : {}),
    });
    return { asked: texts(notes.asked), made: Object.fromEntries(Object.entries(made).map(([machine, read]) => [machine, icon(read)])) };
}
