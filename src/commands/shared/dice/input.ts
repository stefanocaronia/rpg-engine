import { z } from "zod";

// Faces arrive as "14,7" or "14 7" from a shell (PowerShell turns 14,7 into "14 7"), or as an array.
export const faceValues = z.preprocess(
    (value) => (typeof value === "string" ? value.split(/[\s,;]+/).filter(Boolean).map(Number) : value),
    z.array(z.number()),
);

/** Whether a text was given, not blank. */
export function nonBlank(text: string | undefined): boolean
{
    return text !== undefined && text.trim() !== "";
}
