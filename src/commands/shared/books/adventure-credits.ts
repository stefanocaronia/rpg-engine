// What an adventure owes to others, by one rule for its export and its print: the pages that come from its author's documents, the numbers of its game system
// that its pages hold, and the credits of the adventures brought into it.
import { comparableText } from "../../../core/text.ts";
import { type Page, systemOriginal } from "../../../pages/index.ts";
import type { InstalledAdventure } from "./adventures.ts";

/**
 * Whether what these fields belong to comes from the author's own documents, as `source` says: a page of the campaign by its own; a layer over a page of the
 * game system by its own or that page's, `under` it.
 */
export function isSourced(fields: Record<string, unknown>, under?: Page): boolean
{
    return fields.source !== undefined || (under !== undefined && systemOriginal(under).fields.source !== undefined);
}

/** Whether a page's fields hold a number of the game system: one of those it declares, with a digit in it. */
export function holdsSystemNumbers(fields: Record<string, unknown>, declared: Record<string, unknown>): boolean
{
    const names = new Set(Object.keys(declared).map(comparableText));
    return Object.entries(fields).some(([key, value]) => names.has(comparableText(key)) && /\d/.test(String(value)));
}

/** What a text says of the game system's material once layers over its pages go with it, after the system's credit. */
export const changesMade = "Changes were made: the files under layers/ modify pages the game system adapted from that material.";

/** The credits the adventures brought in ask for, of those with something there still: a file, a layer or a kind of square (ADV-7), by `paths` and `kinds`. */
export function broughtCredits(brought: InstalledAdventure[], paths: ReadonlySet<string>, kinds: ReadonlySet<string>): string[]
{
    const isThere = ({ files, layers, kinds: drawings }: InstalledAdventure): boolean => [...files, ...Object.keys(layers)].some((path) => paths.has(path)) || Object.keys(drawings).some((kind) => kinds.has(kind));
    return brought.filter(isThere).flatMap((one) => (one.attribution === undefined ? [] : [one.attribution]));
}

/** The paragraphs of some credits, each once: an adventure exported from the same game system already gives that system's credit in its own. */
export function creditsOnce(credits: string[]): string[]
{
    const paragraphs = [...new Set(credits.flatMap((credit) => credit.split(/\n\s*\n/)).map((paragraph) => paragraph.trim()))];
    return paragraphs.filter((one) => one !== "" && !paragraphs.some((other) => other !== one && other.includes(one)));
}
