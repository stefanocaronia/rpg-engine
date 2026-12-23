import { readFileSync } from "node:fs";
import { join } from "node:path";
import { optional } from "./colours.ts";
import { fileProblem, written } from "./files.ts";
import { type ThemeData, themeModes } from "./schema.ts";
import type { ThemePreview } from "./types.ts";

/** A theme's preview with each mode's file made into something else, as the address the dashboard serves it at. */
export function previewMapped(preview: ThemePreview, change: (file: string) => string): ThemePreview
{
    return { ...optional("light", preview.light === undefined ? undefined : change(preview.light)), ...optional("dark", preview.dark === undefined ? undefined : change(preview.dark)) };
}

/** A theme's preview by mode, as written from its folder: a single file is the picture of both. */
export function previewOf(given: string | { light?: string | undefined; dark?: string | undefined; } | undefined): ThemePreview | undefined
{
    if (given === undefined) {
        return undefined;
    }

    return previewMapped(typeof given === "string" ? { light: given, dark: given } : { ...optional("light", given.light), ...optional("dark", given.dark) }, written);
}

/** What keeps the pictures of the page dressed by the theme from being shown. */
export function previewProblems(folder: string, given: ThemeData["preview"], preview: ThemePreview | undefined): string[]
{
    // One picture for both modes is checked once, under its own key.
    const previewKeys: [string, string | undefined][] = typeof given === "string" ? [["preview", preview?.light]] : themeModes.map((mode) => [`preview.${mode}`, preview?.[mode]]);

    return previewKeys.flatMap(([key, picture]) => {
        const wrong = picture === undefined ? undefined : fileProblem(folder, picture, previewFiles) ?? pictureKindProblem(folder, picture);
        return wrong === undefined ? [] : [`${key}: ${wrong}; give a picture of the dashboard in this theme, PNG, JPEG or WebP, up to 1 MB, 1280×800 best, or take it away`];
    });
}

/** Whether bytes are a picture a theme's preview may be, by their start: a PNG, a JPEG or a WebP. */
export function isPreviewPicture(bytes: Uint8Array): boolean
{
    const starts = (...expected: number[]): boolean => expected.every((byte, index) => bytes[index] === byte);
    const ascii = (from: number, text: string): boolean => new TextDecoder().decode(bytes.subarray(from, from + text.length)) === text;
    return starts(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a) || starts(0xff, 0xd8, 0xff) || (ascii(0, "RIFF") && ascii(8, "WEBP"));
}

/** What keeps a file from being the picture its name says, by its first bytes; undefined when it is one. */
function pictureKindProblem(folder: string, name: string): string | undefined
{
    return isPreviewPicture(readFileSync(join(folder, name)).subarray(0, 12)) ? undefined : `"${name}" is no PNG, JPEG or WebP picture, whatever its name says`;
}

// What a theme's preview may be: a picture a browser shows in an <img>, never an SVG.
const previewFiles = [".png", ".webp", ".jpg", ".jpeg"];
