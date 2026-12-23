import { linkTargetName } from "../text.ts";

/** A table read by value: by number, the highest row not above the key; by name, the row with that name (FOR-2). */
export interface Table
{
    rows: [string, number][];
}

/** A table from its rows as system.yaml writes them, `{1: 2, 5: 3}` or `{troublesome: 12}`. */
export function tableOf(rows: Record<string, number>): Table
{
    return { rows: Object.entries(rows) };
}

/** A field's value read as a number (FOR-2): a number, a counter's current value, text such as +2, or a measure such as 25 ft. Undefined for anything else. */
export function numberOf(value: unknown): number | undefined
{
    if (typeof value === "number") {
        return Number.isFinite(value) ? value : undefined;
    }

    if (typeof value !== "string") {
        return undefined;
    }

    // A unit is a short word, as ft, m, km or lb: "3 bludgeoning" is no measure. A note in brackets may follow a unit, as 40 ft (hover).
    const match = /^\s*([+-]?\d+(?:\.\d+)?)\s*(?:\/\s*\d+\s*|\p{L}{1,3}\.?\s*(?:\([^()]*\)\s*)?)?$/u.exec(value);
    return match === null ? undefined : Number(match[1]);
}

/** A factor as an effect gives it (FOR-5): 2, 0.5, 1/2 or ½; undefined for anything else. */
export function factorOf(value: unknown): number | undefined
{
    const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
    const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(text);
    const signs: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

    if (fraction !== null) {
        return Number(fraction[2]) === 0 ? undefined : Number(fraction[1]) / Number(fraction[2]);
    }

    return signs[text] ?? (/^\d+(\.\d+)?$/.test(text) ? Number(text) : undefined);
}

/** The names of the items of a list field, as has, count and item read them (FOR-2): a link as the page or the section it names, without the number after a name. */
export function listItemNames(value: unknown): string[]
{
    return listItems(value).map((item) => item.name);
}

/**
 * The items of a list field, each with its name and the number after it, if any, such as Fighter and 3 for [[Fighter]] 3 (FOR-2). A link reads as the page
 * it names, or as its section, as a feature [[Cleric#Channel Divinity]] does. A value in parentheses after the name is not part of it, and gives the number it
 * begins with when no number follows the name: Channel Divinity (2/rest) is Channel Divinity with 2, Bardic Inspiration (d8) has none (D-220). A single value
 * is a list of one.
 */
export function listItems(value: unknown): { name: string; number?: number; }[]
{
    const values = value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];
    return values.map((item) => {
        const text = String(item).trim();
        const match = itemPattern.exec(text);
        const valued = match === null ? valuePattern.exec(text) : null;
        const written = (match !== null ? match[1] : valued !== null ? valued[1] : text).trim();
        const link = linkPattern.exec(written);
        const name = link === null ? written : (link[2] ?? linkTargetName(link[1])).trim();
        const inside = valued === null ? null : /^\s*([+-]?\d+)/.exec(valued[2]);
        return { name, number: match !== null ? Number(match[2]) : inside === null ? undefined : Number(inside[1]) };
    });
}

// "[[Cleric]] 3", "Perception +3": a name in a list, and the number after it.
const itemPattern = /^(.*?)\s+([+-]?\d+)$/;
// "Channel Divinity (2/rest)": a name and a value in parentheses after it.
const valuePattern = /^(.*?\S)\s*\(([^()]*)\)$/;
// [[Page]], [[Page#Section]], [[Page|label]].
const linkPattern = /^\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|[^\]]*)?\]\]$/;
