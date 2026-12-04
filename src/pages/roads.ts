// Roads (D-256, ROA-1): places with stops, the places they join in order, and the lengths between them.
import { lengthHelp, readLength } from "../core/length.ts";
import { comparableText } from "../core/text.ts";
import { links } from "./markdown.ts";

/**
 * A road's stops, by the names their links give, and the length in metres of each stretch between two of them (ROA-1); undefined where it is left out, which
 * is the distance between the two stops' positions (CIT-4).
 */
export interface Stops
{
    stops: string[];
    lengths: (number | undefined)[];
}

/** How a road's stops are written, for messages. */
export const stopsHelp = "its stops in order, with the length of each stretch between them, such as [[Guadoscuro]], 8 km, [[Bivio]], 4 km, [[Rocca]]";

/**
 * A road's stops and the lengths between them (ROA-1), or why the field cannot be read: a link first and last, at least two, a length or none between two of
 * them, never the same twice in a row. A length left out is read as undefined (CIT-4).
 */
export function readStops(value: unknown): Stops | { problem: string; }
{
    if (!Array.isArray(value) || value.length === 0) {
        return { problem: `must be a list of ${stopsHelp}.` };
    }

    const stops: string[] = [];
    const lengths: (number | undefined)[] = [];
    let length: number | undefined;

    for (const [index, item] of value.entries()) {
        const text = typeof item === "string" ? item.trim() : String(item);

        // [[Rocca]] written without quotes is, in YAML, a list inside a list.
        if (Array.isArray(item)) {
            return { problem: `has a link written without quotes, which YAML reads as a list: write each stop in quotes, such as "[[Rocca]]".` };
        }

        const link = /^\[\[[^\]]+\]\]$/.test(text) ? links(text) : [];

        if (link.length === 1) {
            if (stops.length > 0) {
                lengths.push(length);
            }

            stops.push(link[0].page);
            length = undefined;
            continue;
        }

        // After a stop, a length; after a length, only a stop.
        const afterStop = index > 0 && length === undefined;
        length = afterStop ? readLength(text) : undefined;

        if (length === undefined) {
            const why = afterStop ? `where the length of a stretch goes: write ${lengthHelp}` : `where a stop goes: give ${stopsHelp}`;
            return { problem: `has ${JSON.stringify(item)} ${why}.` };
        }
    }

    if (length !== undefined || stops.length < 2) {
        return { problem: `must start and end with a stop and have at least two: give ${stopsHelp}.` };
    }

    const repeated = stops.findIndex((stop, index) => index > 0 && comparableText(stop) === comparableText(stops[index - 1]));
    return repeated === -1 ? { stops, lengths } : { problem: `has ${stops[repeated]} twice in a row: a stretch joins two different stops.` };
}
