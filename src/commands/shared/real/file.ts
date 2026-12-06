// The files of a campaign's real regions (CIT-10): one for each, in osm/, apart from the pages, by the name of the page's file. Only what OpenStreetMap gave:
// never an invented way. One that does not read is as none, and the next download writes it anew.
import { basename, join } from "node:path";
import { osmFolderName } from "../../../campaign/index.ts";
import { files } from "../../../core/store.ts";
import { comparableText } from "../../../core/text.ts";
import { readRealFile, type RealFile, realFileText } from "../../../map/index.ts";
import type { Page } from "../../../pages/index.ts";

/** The path of a region's file. */
export function realFilePath(root: string, page: Page): string
{
    return join(root, osmFolderName, `${basename(page.path, ".md")}.json`);
}

/** Moves a region's file with its page, renamed from one path of the campaign to another; nothing when the page has none, or the name of its file stays. */
export function moveRegionFile(root: string, from: string, to: string): void
{
    const old = join(root, osmFolderName, `${basename(from, ".md")}.json`);
    const now = join(root, osmFolderName, `${basename(to, ".md")}.json`);

    if (old !== now && files().exists(old) && !files().exists(now)) {
        files().move(old, now);
    }
}

/** A region's file as it reads; undefined when there is none, or it does not read. */
export function readRegionFile(root: string, page: Page): RealFile | undefined
{
    try {
        return files().read(realFilePath(root, page), "real", readRealFile);
    } catch {
        // A file broken by hand is as none: the next download of the region writes it anew.
        return undefined;
    }
}

/** Writes a region's file. */
export function writeRegionFile(root: string, page: Page, file: RealFile): void
{
    files().write(realFilePath(root, page), realFileText(file));
}

/** The `real` of a region, the place it is in the world, in plain text; undefined without one. */
export function realOf(page: Page): string | undefined
{
    const real = page.fields.real;
    return typeof real === "string" && real.trim() !== "" ? real.trim() : undefined;
}

/** What the geocoder answered for a text, saved in a city's file; undefined when it was never asked. */
export function savedSearch(file: RealFile | undefined, text: string): RealFile["searches"][string] | undefined
{
    const key = comparableText(text);
    return file === undefined || !Object.hasOwn(file.searches, key) ? undefined : file.searches[key];
}
