import { readFileSync } from "node:fs";
import { join } from "node:path";
import { fileProblem } from "./files.ts";

/** The page's icons a theme may draw anew, by their names: the sections, the menu and the top's tools. */
export const themeIconNames = ["party", "scene", "combat", "journal", "world", "saves", "help", "settings", "about", "packages", "menu"] as const;

/** An ornament drawn in one colour, turned for a page that reads right to left: the theme gives one drawing for both modes and both directions. */
export function drawnOrnament(svg: string, ink: string, mirrored: boolean): string
{
    const coloured = svg.replaceAll("currentColor", ink);

    if (!mirrored) {
        return coloured;
    }

    const box = /viewBox="\s*(-?[\d.]+)[\s,]+(-?[\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)\s*"/.exec(coloured);
    const opened = /<svg[^>]*>/.exec(coloured);

    if (box === null || opened === null) {
        return coloured;
    }

    const across = 2 * Number(box[1]) + Number(box[3]);
    const start = opened.index + opened[0].length;
    const end = coloured.lastIndexOf("</svg>");
    return `${coloured.slice(0, start)}<g transform="translate(${across} 0) scale(-1 1)">${coloured.slice(start, end)}</g>${coloured.slice(end)}`;
}

/** The cards' texture drawn in one colour: what it draws in currentColor, and what it fills without saying how, in that colour. */
export function drawnTexture(svg: string, ink: string): string
{
    const coloured = svg.replaceAll("currentColor", ink);
    const opened = /<svg\b[^>]*>/.exec(coloured);
    return opened === null || /\sfill\s*=/.test(opened[0]) ? coloured : `${coloured.slice(0, opened.index + 4)} fill="${ink}"${coloured.slice(opened.index + 4)}`;
}

/** The lines of the icons the theme draws, by name; what keeps one from being drawn goes to `problems`. */
export function iconsOf(folder: string, drawings: Record<string, string>, problems: string[]): Record<string, string>
{
    const icons: Record<string, string> = {};

    for (const [name, drawing] of Object.entries(drawings)) {
        if (!(themeIconNames as readonly string[]).includes(name)) {
            problems.push(`icons.${name}: the page has no icon of that name; a theme draws ${themeIconNames.join(", ")}`);
            continue;
        }

        if (fileProblem(folder, drawing, [".svg"]) !== undefined) {
            problems.push(`icons.${name}: ${fileProblem(folder, drawing, [".svg"])}`);
            continue;
        }

        const svg = readFileSync(join(folder, drawing), "utf8");
        const lines = iconLines(svg);
        const others = otherElements(svg);

        if (lines === undefined) {
            problems.push(`icons.${name}: ${drawing} must draw with paths alone, each a d of letters and numbers on a grid of 24, as M4 12h16${others.length === 0 ? "" : `; it has ${others.map((element) => `<${element}>`).join(", ")}`}`);
        } else {
            icons[name] = lines;
        }
    }

    return icons;
}

/**
 * What keeps an SVG from being drawn in one colour, as the cards' texture is, so that the page knows the colour under every word: a paint other than
 * currentColor, or what brings colours of its own, a style, a picture, foreign content, a filter, an animation that changes them.
 */
export function oneColourProblems(svg: string): string[]
{
    const paints = [...svg.matchAll(/\b(fill|stroke|stop-color|flood-color|lighting-color|color)\s*(?:=\s*(["'])(.*?)\2|:\s*([^;"'}>]+))/gi)]
        .map((match) => (match[3] ?? match[4]).trim())
        .filter((paint) => !/^(currentcolor|none|inherit|transparent|url\(\s*['"]?#[^)]*\))$/i.test(paint));
    const elements = [...new Set([...svg.matchAll(/<(style|image|foreignObject|script|filter|set|animateColor|animate)\b/gi)].map((match) => match[1]))];
    return [
        ...(paints.length === 0 ? [] : [`must draw in currentColor alone, which the page paints in card-grain; it paints ${[...new Set(paints)].slice(0, 4).join(", ")}`]),
        ...(elements.length === 0 ? [] : [`must draw with shapes alone; it has ${elements.map((element) => `<${element}>`).join(", ")}`]),
    ];
}

/** The d of each path of an icon's SVG, joined, when it draws with paths alone on a grid of 24: no other element, a circle or a script either. */
function iconLines(svg: string): string | undefined
{
    if (otherElements(svg).length > 0) {
        return undefined;
    }

    const lines = [...svg.matchAll(/<path\b[^>]*\sd="([^"]*)"/g)].map((match) => match[1].trim());
    const valid = lines.length > 0 && lines.every((line) => /^[Mm][MmLlHhVvCcSsQqTtAaZz\d.,\s+-]*$/.test(line)) && lines.join(" ").length <= 2000;
    return valid ? lines.join(" ") : undefined;
}

/** The elements of an icon's SVG that are not its paths, the groups that hold them or its title. */
function otherElements(svg: string): string[]
{
    return [...new Set([...svg.matchAll(/<([a-zA-Z][\w:-]*)/g)].map((match) => match[1]).filter((element) => !["svg", "path", "g", "title"].includes(element)))];
}
