import { readdirSync, realpathSync, statSync } from "node:fs";
import { extname, isAbsolute, join, relative, sep } from "node:path";

/** The real path of a file of a theme's folder, only when it is one and inside it, links resolved: what the dashboard serves. */
export function themeFile(folder: string, name: string): string | undefined
{
    try {
        const inside = realpathSync(folder);
        const path = realpathSync(join(folder, name));
        const way = relative(inside, path);
        return way === "" || way.startsWith("..") || isAbsolute(way) || !statSync(path).isFile() || !writtenAsIs(folder, name) ? undefined : path;
    } catch {
        return undefined;
    }
}

/** A name as written from a theme's folder, with forward slashes and no ./ before it. */
export function written(name: string): string
{
    return name.replaceAll("\\", "/").replace(/^(\.\/)+/, "");
}

/** What is wrong with a file a theme names, if anything: outside its folder, an address of the web, of another kind, missing, or too heavy. */
export function fileProblem(folder: string, name: string, kinds: readonly string[]): string | undefined
{
    if (/^[a-z][a-z\d+.-]*:/i.test(name) || name.startsWith("//")) {
        return `"${name}" must be a file of the theme's folder, such as images/ground.svg; a theme never reaches the web`;
    }

    if (isAbsolute(name) || name.split(/[\\/]/).includes("..")) {
        return `"${name}" must be a file of the theme's folder, written from it, such as images/ground.svg`;
    }

    if (!kinds.includes(extname(name).toLowerCase())) {
        return `"${name}" must be a file ${kinds.join(", ")}`;
    }

    const path = themeFile(folder, name);

    if (path === undefined) {
        return `"${name}" is not in the theme's folder ${folder}${similar(folder, name)}`;
    }

    const size = statSync(path).size;
    return size > mostBytes ? `"${name}" weighs ${Math.round(size / 1000)} KB; a theme's file weighs at most ${mostBytes / 1000} KB` : undefined;
}

/** The files of the same folder, to say which one was meant. */
function similar(folder: string, name: string): string
{
    const place = join(folder, name.split(/[\\/]/).slice(0, -1).join(sep));

    try {
        const there = readdirSync(place);
        return there.length === 0 ? "" : `; there are ${there.sort().slice(0, 6).join(", ")}`;
    } catch {
        return "";
    }
}

/** Whether each part of a file's name is written as the disk has it, capitals too: Windows finds Images/Corner.SVG, Linux does not. */
function writtenAsIs(folder: string, name: string): boolean
{
    let at = folder;

    for (const part of name.split(/[\\/]/).filter((one) => one !== "" && one !== ".")) {
        if (!readdirSync(at).includes(part)) {
            return false;
        }

        at = join(at, part);
    }

    return true;
}

export const fontFiles = [".woff2", ".woff", ".ttf", ".otf"];

export const pictureFiles = [".svg", ".png", ".webp", ".jpg", ".jpeg"];

export const licenseFiles = [".txt", ".md"];

// What a theme's file may weigh at most: a face, a picture.
const mostBytes = 1_000_000;
