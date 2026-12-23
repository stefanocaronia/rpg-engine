import type { CardAsked } from "../../../core/context.ts";
import type { Asker } from "../packages/hooks.ts";

/** What a package's roll asked tells in its own words (D-505, D-507): the button that turns it down, and what the faces mean, logged in place of the total. */
export interface Told
{
    /** The roll's button in place of the core's words, with a note under it. */
    roll?: Button;
    /** The button that turns it down, renamed; false for none, when the roll is forced (D-507). */
    decline?: Button | false;
    /** The rule under the buttons, in a line. */
    rule?: string;
    /** The card of a widget the page asks it in (D-507). */
    card?: CardAsked;
    says?: (faces: number[]) => string;
    /** How each die turned out, by its face in order: kept in the roll's line only when there is one for each, good, bad or none. */
    tones?: (faces: number[]) => unknown[];
    /** The package whose game.ask asked it, for its rolled hook alone to know it. */
    asker?: Asker;
}

/** A button's name, and the note under it. */
export interface Button
{
    name: string;
    note?: string;
}

/** How the dice turned out, for the roll's line: one for each face, good, bad or none; nothing for any other list, which a package gave wrong. */
export function tonesOf(given: unknown[] | undefined, faces: number[]): { tones?: ("good" | "bad" | null)[]; }
{
    const known = (tone: unknown): boolean => tone === "good" || tone === "bad" || tone === undefined || tone === null;
    return given === undefined || !Array.isArray(given) || given.length !== faces.length || !given.every(known) || given.every((tone) => tone === undefined || tone === null)
        ? {}
        : { tones: given.map((tone) => (tone === "good" || tone === "bad" ? tone : null)) };
}
