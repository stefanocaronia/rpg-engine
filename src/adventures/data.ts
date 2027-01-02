// What a campaign for writing keeps for who will run its adventure (D-627): entries of the manifest the author gives, checked by the manifest's own rules.
import type { z } from "zod";
import { type AdventureManifest, levelRange, manifestSchema } from "./manifest.ts";

/** What who will run the adventure needs to know, as the campaign keeps it for its export. */
export type AdventureData = Partial<Pick<AdventureManifest, "levels" | "party" | "length" | "content" | "setup" | "suggests" | "author" | "license" | "version">>;

const dataSchema = manifestSchema.pick({ levels: true, party: true, length: true, content: true, setup: true, suggests: true, author: true, license: true, version: true }).partial().strict();

/** The names of the data's entries, in the manifest's order. */
export const adventureDataNames = Object.keys(dataSchema.shape);

// How each entry is written, for a message that says what went wrong.
const entryShapes =
    "levels (1-3, or 5), party, length, content (a list of strong themes), setup (the settings you answer for whoever plays it, by name), suggests (the extensions it is better with, by name, each with version, why, note and settings), author, license, version (1.0.0)";

/** Checks entries of the data as config gives them; it throws what is wrong, with the entries it takes. */
export function checkAdventureData(entries: Record<string, unknown>): void
{
    const checked = dataSchema.safeParse(entries);

    if (checked.success) {
        return;
    }

    const issue = checked.error.issues[0];
    const wrong = issue.code === "unrecognized_keys" ? `adventure has no entry ${issue.keys.join(", ")}` : `adventure ${issue.path.join(".")}: ${issue.message}`;
    throw new Error(`${wrong}. It takes ${entryShapes}, such as value 'levels: 1-3, content: [body horror, a child in danger]'. Nothing changed.`);
}

/** What is wrong in the data as campaign.yaml writes it, a sentence for each entry readAdventureData leaves out; none while it is unset. */
export function adventureDataProblems(value: unknown): string[]
{
    if (value === undefined || value === null) {
        return [];
    }

    if (typeof value !== "object" || Array.isArray(value)) {
        return [`adventure holds entries by name, and it is written as ${JSON.stringify(value)}.`];
    }

    const shape: Record<string, z.ZodType> = dataSchema.shape;
    return Object.entries(value).flatMap(([name, entry]) => {
        if (!Object.hasOwn(shape, name)) {
            return [`adventure has no entry ${name}.`];
        }

        const parsed = shape[name].safeParse(entry);
        return parsed.success ? [] : [`adventure ${name}: ${parsed.error.issues[0].message}.`];
    });
}

/** How an entry of the data is written, for the fix of a problem in it. */
export const adventureDataFix = `set it again with config, setting adventure: it takes ${entryShapes}, such as value 'levels: 1-3'`;

/** The data as campaign.yaml writes it: an entry written wrongly by hand is left out, so that it never hides the others. */
export function readAdventureData(value: unknown): AdventureData
{
    if (value === null || typeof value !== "object" || Array.isArray(value)) {
        return {};
    }

    const shape: Record<string, z.ZodType> = dataSchema.shape;
    const read = Object.entries(value).flatMap(([name, entry]) => {
        const parsed = Object.hasOwn(shape, name) ? shape[name].safeParse(entry) : undefined;
        return parsed?.success === true && parsed.data !== undefined ? [[name, parsed.data] as const] : [];
    });
    const { levels, ...rest } = Object.fromEntries(read) as Omit<AdventureData, "levels"> & { levels?: string; };
    return { ...rest, ...(levels === undefined ? {} : { levels: levelRange(levels) }) };
}
