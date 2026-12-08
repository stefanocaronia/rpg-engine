// A picture the AI sees beside a command's answer, as inbox gives the player's files and show a page's picture: as the AI apps take one, a drawing as its code.
import { extname } from "node:path";
import type { CommandPicture } from "../../../core/registry.ts";
import { files } from "../../../core/store.ts";
import { imageOfBytes } from "../../../images/index.ts";

/** A picture to see, with its format and size; a drawing's SVG code; or one too big to show, as a size. */
export type SeenPicture =
    | { seen: "picture"; format: string; size: number; picture: CommandPicture; }
    | { seen: "drawing"; code: string; }
    | { seen: "big"; size: number; drawing?: true; };

/** The largest picture the AI is shown, as the AI apps take one: about 5 MB once encoded for them. */
export const largestShown = 3.5 * 1024 * 1024;

/** The longest drawing the AI is given as code, as image takes the SVG it draws itself. */
export const longestDrawing = 100 * 1024;

// The media types of the pictures the AI sees, by the format the engine finds in their bytes.
const pictureTypes: Record<string, string> = { png: "image/png", jpg: "image/jpeg", webp: "image/webp" };

/** The picture of a file for the AI to see, by its path, name and size; a problem in words where its bytes are no picture the engine reads. */
export function seenPicture(path: string, name: string, size: number): SeenPicture | { problem: string; }
{
    if (size > largestShown) {
        return { seen: "big", size, ...(extname(path).toLowerCase() === ".svg" ? { drawing: true as const } : {}) };
    }

    const bytes = files().bytes(path) ?? new Uint8Array();
    const read = imageOfBytes(bytes, name);

    if ("problem" in read) {
        return { problem: read.problem };
    }

    if (read.extension === "svg") {
        return bytes.length > longestDrawing ? { seen: "big", size, drawing: true } : { seen: "drawing", code: new TextDecoder().decode(bytes) };
    }

    return { seen: "picture", format: read.extension.toUpperCase().replace("JPG", "JPEG"), size, picture: { data: bytes, type: pictureTypes[read.extension] ?? "image/png" } };
}
