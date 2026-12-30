import { zipSync } from "fflate";
import { relative, sep } from "node:path";
import { refuseTwice } from "../core/archive-paths.ts";
import { packageEntries, type PackageEntry, topFile, unzipFiles } from "../core/archive.ts";
import { filesIn } from "../core/files.ts";
import { Refusal } from "../core/refusal.ts";
import { files } from "../core/store.ts";
import { comparableText } from "../core/text.ts";
import { type AdventureManifest, manifestFileName, readManifest, writeManifest } from "./manifest.ts";

/** The folders an adventure has, as a campaign has them (D-372): its pages, pictures, rules and kinds of deck (CRD-1). */
export const adventureFolders = ["world", "images", "rules", "decks"] as const;

// The folder of its layers over the pages of the game system it needs, as a campaign has it (ADV-8).
const layersFolder = "layers";

/** An adventure as a package gives it (ADV-1): its manifest, its files by their path, its layers, and what was left out at its top. */
export interface AdventureFiles
{
    manifest: AdventureManifest;
    /** By their path in the package, with forward slashes, such as world/places/Pozzo.md. */
    files: Record<string, Uint8Array>;
    /** Its layers over the pages of the game system it needs (ADV-8), by their path under layers/<system>/, the page's own in the system, such as world/creatures/Goblin.md. */
    layers: Record<string, Uint8Array>;
    /** The files and folders at its top that are no part of it, such as a README. */
    ignored: string[];
}

/** The most an adventure may unpack to, as a package's .tgz (D-452). */
export const largestAdventure = 512 * 1024 * 1024;

// What each folder may hold: pages and rules are markdown, pictures as the engine shows them.
const markdown = { files: /\.md$/i, says: "markdown files" };
const allowed: Record<(typeof adventureFolders)[number], { files: RegExp; says: string; }> = {
    world: markdown,
    images: { files: /\.(png|jpg|webp|svg)$/i, says: "pictures in .png, .jpg, .webp or .svg" },
    rules: markdown,
    decks: { files: /\.(yaml|png|jpg|webp|svg)$/i, says: ".yaml files and pictures in .png, .jpg, .webp or .svg" },
};
// The time every file of an exported zip carries, so that the same adventure gives the same bytes.
const fixedTime = new Date(1980, 0, 1);

/** Whether a folder of this computer is an adventure: it has a manifest. */
export function isAdventureFolder(folder: string): boolean
{
    return files().exists(`${folder}${sep}${manifestFileName}`);
}

/** The adventure a .zip holds (ADV-1), at its top or inside one folder there, as GitHub zips a repository; it throws, saying why, when it is refused. */
export function readAdventureZip(bytes: Uint8Array, label: string): AdventureFiles
{
    return adventureOf(label, unzipFiles(bytes, label, largestAdventure, "an adventure"));
}

/** The adventure a folder of this computer holds (ADV-1); it throws, saying why, when it is refused. */
export function readAdventureFolder(folder: string): AdventureFiles
{
    const found = filesIn(folder, () => true).map((path): [string, Uint8Array] => [relative(folder, path).split(sep).join("/"), files().bytes(path) ?? new Uint8Array()]);
    return adventureOf(folder, found);
}

/** The .zip of an adventure, its manifest first and its files in order of path: the same adventure gives the same bytes (ADV-7). */
export function packAdventure(manifest: AdventureManifest, held: Record<string, Uint8Array>): Uint8Array
{
    const ordered: Record<string, Uint8Array> = { [manifestFileName]: new TextEncoder().encode(writeManifest(manifest)) };

    for (const path of Object.keys(held).sort()) {
        ordered[path] = held[path];
    }

    return zipSync(ordered, { level: 6, mtime: fixedTime });
}

/** The adventure from a package's files whose paths are checked, its manifest at their top (ADV-1); it throws, saying why, when it is refused. */
export function readAdventureEntries(label: string, inner: PackageEntry[]): AdventureFiles
{
    const manifest = topFile(inner, manifestFileName);

    if (manifest === undefined) {
        throw new Refusal(
            `${label} has no ${manifestFileName} at its top: it is not an adventure. A document or a folder of notes is imported by the master, who writes its pages. Nothing changed.`,
            "not-adventure",
            { name: label },
        );
    }

    const read = readManifest(new TextDecoder().decode(manifest[1]), `${label}, ${manifestFileName}`);
    const held: Record<string, Uint8Array> = {};
    const layers: Record<string, Uint8Array> = {};
    const layerPaths: string[] = [];
    const ignored = new Set<string>();

    for (const [parts, data] of inner) {
        const path = parts.join("/");
        const folder = adventureFolders.find((one) => one === parts[0].toLowerCase());

        if (parts.length === 1 && parts[0].toLowerCase() === manifestFileName) {
            continue;
        }

        if (parts.length > 1 && parts[0].toLowerCase() === layersFolder) {
            const under = layerPath(label, parts, read.needs.system);
            layers[under] = data;
            // Kept one by one: the system's folder written in two cases gives the same layer twice.
            layerPaths.push(`${layersFolder}/${read.needs.system ?? ""}/${under}`);
            continue;
        }

        if (folder === undefined || parts.length === 1) {
            // What a repository has beside an adventure, its readme and licence, goes unsaid.
            if (!/^(readme|licen[cs]e|copying|changelog)(\..*)?$/i.test(parts[0])) {
                ignored.add(parts[0]);
            }

            continue;
        }

        if (!allowed[folder].files.test(path)) {
            throw new Refusal(
                `${label} holds ${path}, and ${folder}/ holds only ${allowed[folder].says}: it is refused whole. `
                    + "Take it out, or convert it, and give it again.",
                "adventure-file",
                { name: label, file: path },
            );
        }

        held[[folder, ...parts.slice(1)].join("/")] = data;
    }

    refuseTwice(label, Object.keys(held));
    refuseTwice(label, layerPaths);
    return { manifest: read, files: held, layers, ignored: [...ignored].sort() };
}

/** The adventure from a package's files: its paths checked, the one folder at its top that holds it all taken away, and what it may hold kept. */
function adventureOf(label: string, entries: [string, Uint8Array][]): AdventureFiles
{
    return readAdventureEntries(label, packageEntries(label, entries, "the adventure", [manifestFileName]));
}

/**
 * Where a file under layers/ lies over the pages of the game system (ADV-8): only in layers/<the system the adventure needs>/world/, in markdown. Another folder
 * there, a file of another kind, or layers in an adventure that needs no system refuse it whole.
 */
function layerPath(label: string, parts: string[], system: string | undefined): string
{
    const path = parts.join("/");

    if (system === undefined) {
        throw new Refusal(
            `${label} holds ${path}, a layer over a page of a game system, and its ${manifestFileName} names none: write there the system its layers are for, as needs: {system: its name}, `
                + `or take ${layersFolder}/ out, and give it again. It is refused whole.`,
            "adventure-file",
            { name: label, file: path },
        );
    }

    if (comparableText(parts[1]) !== comparableText(system) || parts.length < 4 || parts[2].toLowerCase() !== "world" || !/\.md$/i.test(path)) {
        throw new Refusal(
            `${label} holds ${path}, and ${layersFolder}/ holds only ${system}/world/ with markdown files, its layers over the pages of the game system it needs: it is refused whole. `
                + "Take it out, or move it there, and give it again.",
            "adventure-file",
            { name: label, file: path },
        );
    }

    return ["world", ...parts.slice(3)].join("/");
}
