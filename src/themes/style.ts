import { readFileSync } from "node:fs";
import { join, posix } from "node:path";
import { parse } from "yaml";
import { fileProblem, pictureFiles, written } from "./files.ts";
import { themeModes } from "./schema.ts";

/**
 * The files a theme.yaml names, with forward slashes, as written from its folder: its fonts and their licences, its ornament, icons, textures and pictures,
 * its style sheet and the pictures that names, read by `read`. None when it does not read: its checks say why.
 */
export function themeFilesNamed(text: string, read: (name: string) => string | undefined = () => undefined): string[]
{
    let data: unknown;

    try {
        data = parse(text);
    } catch {
        return [];
    }

    const given = (typeof data === "object" && data !== null ? data : {}) as Record<string, unknown>;
    const field = (value: unknown, key: string): unknown => (typeof value === "object" && value !== null ? (value as Record<string, unknown>)[key] : undefined);
    const fonts = Array.isArray(given.fonts) ? given.fonts.flatMap((font: unknown) => [field(font, "file"), field(font, "license")]) : [];
    const icons = typeof given.icons === "object" && given.icons !== null ? Object.values(given.icons) : [];
    const textures = ["light", "dark"].flatMap((mode) => ["page-texture", "bar-texture", "head-picture"].map((texture) => field(field(given[mode], texture), "picture")));
    const previews = typeof given.preview === "object" && given.preview !== null ? themeModes.map((mode) => field(given.preview, mode)) : [given.preview];
    const named = [...fonts, ...icons, ...textures, field(given.cards, "ornament"), field(field(given.cards, "texture"), "picture"), given.style, ...previews];
    const files = named.filter((one): one is string => typeof one === "string").map(written);
    const style = typeof given.style === "string" ? written(given.style) : undefined;
    const sheet = style === undefined ? undefined : read(style);
    return sheet === undefined || style === undefined ? files : [...files, ...styleUrls(sheet).filter(namesFile).map((url) => fromStyle(style, url))];
}

/**
 * What a theme's own style sheet must not do: import another sheet, or name in url() what is not a picture of its folder. A help to its author, not a wall:
 * the page's content security policy keeps the sheet from reaching the web.
 */
export function styleProblems(folder: string, style: string): string[]
{
    const css = withoutComments(readFileSync(join(folder, style), "utf8"));
    const imports = /@import\b/i.test(css) ? [`style: ${style} must not @import: write its rules in it, and name its pictures with url()`] : [];
    const urls = styleUrls(css).flatMap((url) => {
        const problem = urlProblem(folder, style, url);
        return problem === undefined ? [] : [`style: url(${url}) in ${style}: ${problem}`];
    });
    return [...imports, ...urls];
}

/** The addresses a style sheet's url() give, as written, without their quotes. */
function styleUrls(css: string): string[]
{
    return [...withoutComments(css).matchAll(/url\(\s*(?:"([^"]*)"|'([^']*)'|([^)\s]*))\s*\)/gi)].map((match) => (match[1] ?? match[2] ?? match[3]).trim());
}

/** Whether a style sheet's url() names a file from the sheet: not an element of the page (#glow), an address with a scheme, nor one from the page's root. */
function namesFile(url: string): boolean
{
    return !url.startsWith("#") && !url.startsWith("/") && !/^[a-z][a-z\d+.-]*:/i.test(url);
}

/** An address of a theme's style sheet as a file of its folder: relative to the sheet, decoded as the browser does, its ./ and ../ resolved; one that climbs out keeps its .. */
function fromStyle(style: string, url: string): string
{
    const path = url.split(/[?#]/)[0];
    let name = path;

    try {
        name = decodeURIComponent(path);
    } catch {
        // No valid escape: the browser asks for it as written, and the check says it is missing.
    }

    return posix.normalize(posix.join(posix.dirname(style), name));
}

function withoutComments(css: string): string
{
    return css.replace(/\/\*[\s\S]*?\*\//g, "");
}

/** What is wrong with a url() of a theme's style sheet, if anything: an element of the page, as url(#glow), is fine; a file is a picture of its folder. */
function urlProblem(folder: string, style: string, url: string): string | undefined
{
    const instead = "put the picture in the theme's folder and name it from the sheet, such as images/ruled.svg";

    if (url.startsWith("#")) {
        return undefined;
    }

    if (/^data:/i.test(url)) {
        return `the page blocks a data: address; ${instead}`;
    }

    if (/^[a-z][a-z\d+.-]*:/i.test(url) || url.startsWith("//")) {
        return `a theme never reaches the web, and the page blocks it; ${instead}`;
    }

    if (url.startsWith("/")) {
        return "an address from / is the page's, not the theme's folder; write it from the sheet, such as images/ruled.svg";
    }

    const problem = fileProblem(folder, fromStyle(style, url), pictureFiles);
    return problem === undefined ? undefined : `${problem}; its url() name pictures of the theme's folder, written from the sheet`;
}
