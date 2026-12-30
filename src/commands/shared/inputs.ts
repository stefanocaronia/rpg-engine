// The shapes of input several commands take, as a command line and an MCP client send them.
import { z } from "zod";
import { isObject } from "../../core/objects.ts";
import { linkListItems } from "../../pages/index.ts";

/** A list, or one text, as an MCP client may send it; a whole list in one text, as "[Ettore, Lena]", is read as the list. */
export const textList = z.union([z.string().transform((text) => listInText(text) ?? text), z.array(z.string())]);

/** A whole number, as text from a command line or as a number through MCP. */
export const wholeNumber = z.preprocess(numberInText, z.number().int());

/** A whole number of things, 1 or more. */
export const countOf = z.preprocess(numberInText, z.number().int().min(1));

/**
 * Fields and their values, as field=value strings from a command line or as an object through MCP; one field=value, an object sent as JSON text, or
 * field=value lines in one text are read too.
 */
export const fieldValues = z.union([z.array(z.string()), z.record(z.string(), z.unknown()), z.string().transform((text) => objectInText(text) ?? assignmentLines(text))]);

/** The texts of a textList: one text as a list of one, blank ones left out. */
export function textsOf(value: string | string[] | undefined): string[]
{
    return (value === undefined ? [] : typeof value === "string" ? [value] : value).filter((text) => text.trim() !== "");
}

function numberInText(value: unknown): unknown
{
    return typeof value === "string" && /^[+-]?\d+$/.test(value.trim()) ? Number(value) : value;
}

/** An object or a list of them sent as JSON text, alone or as a list of one, as an MCP client or a command line sends it; anything else is left to the input's own check. */
export function objectsInText(value: unknown): unknown
{
    const text = typeof value === "string" ? value : Array.isArray(value) && value.length === 1 && typeof value[0] === "string" ? value[0] : undefined;

    if (text === undefined) {
        return value;
    }

    try {
        return JSON.parse(text) as unknown;
    } catch {
        return value;
    }
}

/** The entries of a list written in one text, as JSON, as [Ettore, [[Lena]]] or as links between commas; undefined for any other text, a lone link included. */
function listInText(text: string): string[] | undefined
{
    return jsonTexts(text) ?? bracketEntries(text) ?? linkListItems(text);
}

/** The texts of a JSON list, none for an empty one; undefined for any other text. */
function jsonTexts(text: string): string[] | undefined
{
    try {
        return z.array(z.string()).safeParse(JSON.parse(text)).data;
    } catch {
        return undefined;
    }
}

/** The entries between one pair of brackets, parted at the commas outside links and quotes; undefined where other brackets say it is no list, as [Attack] or [Flee]. */
function bracketEntries(text: string): string[] | undefined
{
    const inside = /^\[(.+)\]$/s.exec(text.trim())?.[1];

    if (inside === undefined || /[[\]]/.test(inside.replace(/\[\[[^[\]]*\]\]/g, ""))) {
        return undefined;
    }

    const entries = [...inside.matchAll(/(?:\[\[.*?\]\]|"[^"]*"|[^,])+/gs)].map(([entry]) => entry.trim().replace(/^"(.*)"$/s, "$1").trim());
    return entries.filter((entry) => entry !== "");
}

/**
 * A text of several lines, each field=value, as one per field: an MCP client sent them so, and the first field took the others as its value (T-565). A
 * value of several lines, any of which is no field=value, stays one.
 */
function assignmentLines(text: string): string[]
{
    const lines = text.split(/\r?\n/).filter((line) => line.trim() !== "");
    return lines.length > 1 && lines.every((line) => /^\s*[\p{L}\p{N}_-]+\s*=\s*\S/u.test(line)) ? lines.map((line) => line.trim()) : [text];
}

/** The object an MCP client sent as JSON text, such as {"bonus-ac": 5}; undefined when the text is not one. */
function objectInText(text: string): Record<string, unknown> | undefined
{
    if (!text.trim().startsWith("{")) {
        return undefined;
    }

    try {
        const value: unknown = JSON.parse(text);
        return isObject(value) ? value : undefined;
    } catch {
        return undefined;
    }
}
