// A name as OpenStreetMap gives it, made safe to say (CIT-10, CIT-11): it reaches the master's outputs and the pages, so it is one short line of plain text,
// never a link nor an instruction set apart on lines of its own.

// The longest name kept, in characters.
const longestName = 100;

/** A name from OpenStreetMap on one line: control characters and line breaks as spaces, no square brackets, at most 100 characters; undefined when nothing is left. */
export function cleanName(value: unknown): string | undefined
{
    if (typeof value !== "string") {
        return undefined;
    }

    const clean = value.replace(/[\p{Cc}\p{Zl}\p{Zp}]/gu, " ").replace(/[[\]]/g, "").replace(/\s+/g, " ").trim();
    const kept = [...clean].slice(0, longestName).join("").trim();
    return kept === "" ? undefined : kept;
}
