// A theme of the dashboard (D-527, D-528): a folder of data, theme.yaml with its fonts, pictures and icons, read and checked as the engine reads its game
// system. It gives values alone, colours, corners, fonts and the hooks the page documents; the page's own rules read them, so no part is the theme's to redraw.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { parse } from "yaml";
import { nameId } from "../core/packages/id.ts";
import { inkProblems, modeColours, optional } from "./colours.ts";
import { iconsOf, oneColourProblems } from "./drawings.ts";
import { fileProblem, fontFiles, licenseFiles, pictureFiles, written } from "./files.ts";
import { type Hooks, hooksOf, legibilityProblems, paperProblems } from "./legibility.ts";
import type { MapColours } from "./maps.ts";
import { previewOf, previewProblems } from "./preview.ts";
import { issueText, type ModeColours, type ThemeData, type ThemeModeName, themeModes, themeSchema } from "./schema.ts";
import { styleProblems } from "./style.ts";
import type { ModePictures, Theme, ThemeMode, ThemeVariant } from "./types.ts";

/** The name of a theme's file in its folder. */
export const themeFileName = "theme.yaml";

/**
 * A theme as read: the theme when it passes every check, else none and what to fix, each a line; and, of a theme that passes, what keeps a variant of its
 * colours from being offered, each a line that names it.
 */
export interface ThemeReading
{
    theme?: Theme;
    problems: string[];
    variantProblems: string[];
}

/** Reads and checks the theme in this folder: its keys, its files, both modes, the contrast of the colours the page pairs. */
export function readTheme(folder: string): ThemeReading
{
    const path = join(folder, themeFileName);

    if (!existsSync(path)) {
        return { problems: [`there is no ${themeFileName} in ${folder}`], variantProblems: [] };
    }

    let data: unknown;

    try {
        data = parse(readFileSync(path, "utf8"));
    } catch (error) {
        return { problems: [`${themeFileName} is not valid YAML: ${error instanceof Error ? error.message.split("\n")[0] : String(error)}`], variantProblems: [] };
    }

    const parsed = themeSchema.safeParse(data ?? {});

    if (!parsed.success) {
        return { problems: parsed.error.issues.map(issueText), variantProblems: [] };
    }

    const problems: string[] = [];
    const given = parsed.data;

    const file = (place: string, name: string, kinds: readonly string[]): string => {
        const problem = fileProblem(folder, name, kinds);

        if (problem !== undefined) {
            problems.push(`${place}: ${problem}`);
        }

        return written(name);
    };

    const fonts = (given.fonts ?? []).map((font, index) => {
        file(`fonts.${index}.file`, font.file, fontFiles);
        file(`fonts.${index}.license`, font.license, licenseFiles);
        return { family: font.family, file: written(font.file), weight: String(font.weight ?? 400) };
    });

    const family = (key: "text-font" | "title-font" | "story-font"): string | undefined => {
        const name = given[key];

        if (name !== undefined && !fonts.some((font) => font.family === name)) {
            problems.push(`${key}: "${name}" is none of the theme's fonts; add it to fonts with its file and license, or name one of ${fonts.map((font) => `"${font.family}"`).join(", ") || "none yet"}`);
        }

        return name;
    };

    const icons = iconsOf(folder, given.icons ?? {}, problems);
    const ornament = given.cards?.ornament === undefined ? undefined : file("cards.ornament", given.cards.ornament, [".svg"]);
    const cardTexture = given.cards?.texture === undefined ? undefined : { picture: file("cards.texture.picture", given.cards.texture.picture, [".svg"]), fit: given.cards.texture.fit ?? "tile" };

    if (cardTexture !== undefined && fileProblem(folder, cardTexture.picture, [".svg"]) === undefined) {
        problems.push(...oneColourProblems(readFileSync(join(folder, cardTexture.picture), "utf8")).map((problem) => `cards.texture.picture: ${cardTexture.picture} ${problem}`));
    }

    const style = given.style === undefined ? undefined : file("style", given.style, [".css"]);

    if (style !== undefined && fileProblem(folder, style, [".css"]) === undefined) {
        problems.push(...styleProblems(folder, style));
    }

    const preview = previewOf(given.preview);
    problems.push(...previewProblems(folder, given.preview, preview));
    const hooks: Hooks = { tabs: given.tabs?.shape ?? "underline", grain: cardTexture !== undefined, frame: (given.portraits?.frame ?? "none") !== "none", action: false, dice: false };
    const modes = {} as Record<ThemeModeName, ThemeMode>;
    // Each mode's pictures, which its variants keep as they are.
    const pictures = {} as Record<ThemeModeName, ModePictures>;

    for (const mode of themeModes) {
        const asked = given[mode];
        pictures[mode] = {
            ...(asked["page-texture"] === undefined ? {} : { pageTexture: { picture: file(`${mode}.page-texture.picture`, asked["page-texture"].picture, pictureFiles), fit: asked["page-texture"].fit ?? "tile" } }),
            ...(asked["bar-texture"] === undefined ? {} : { barTexture: { picture: file(`${mode}.bar-texture.picture`, asked["bar-texture"].picture, pictureFiles), fit: asked["bar-texture"].fit ?? "tile" } }),
            ...(asked["head-picture"] === undefined ? {} : { headPicture: { picture: file(`${mode}.head-picture.picture`, asked["head-picture"].picture, pictureFiles), fit: asked["head-picture"].fit ?? "cover" } }),
        };
        modes[mode] = { ...modeColours(asked), ...pictures[mode] };
        problems.push(...inkProblems(mode, asked, pictures[mode]));
        problems.push(...legibilityProblems(mode, modes[mode], hooksOf(hooks, asked)));
    }

    problems.push(...paperProblems(given.papers ?? {}));

    const { variants, variantProblems } = variantsOf(given, pictures, hooks, problems);
    const theme: Theme = {
        name: given.name,
        ...optional("version", given.version),
        folder,
        fonts,
        ...optional("textFont", family("text-font")),
        ...optional("titleFont", family("title-font")),
        ...optional("storyFont", family("story-font")),
        ...optional("storySize", given["story-size"]),
        numberFont: given["number-font"] ?? "text",
        ...optional("corners", given.corners),
        ...optional("titleCase", given.titles?.case),
        ...optional("titleSpacing", given.titles?.spacing),
        ...optional("innerLine", given.cards?.["inner-line"]),
        ...optional("ornament", ornament),
        ...optional("cardCorner", given.cards?.corner),
        ...optional("cardTexture", cardTexture),
        ...optional("buttonShape", given.buttons?.shape),
        ...optional("tabShape", given.tabs?.shape),
        ...optional("barShape", given.bars?.shape),
        ...optional("pipShape", given.pips?.shape),
        ...optional("shadows", given.shadows),
        papers: given.papers ?? {},
        ...optional("portraitShape", given.portraits?.shape),
        ...optional("portraitFrame", given.portraits?.frame),
        ...optional("style", style),
        ...optional("preview", preview),
        icons,
        modes,
        variants,
    };
    return problems.length === 0 ? { theme, problems, variantProblems } : { problems, variantProblems: [] };
}

/** Each variant is the theme with its colours over each mode's, checked as the modes are: one that does not read is left out, and said. A fault of the file goes to `problems`. */
function variantsOf(given: ThemeData, pictures: Record<ThemeModeName, ModePictures>, hooks: Hooks, problems: string[]): { variants: ThemeVariant[]; variantProblems: string[]; }
{
    const variants: ThemeVariant[] = [];
    const variantProblems: string[] = [];

    for (const [index, variant] of (given.variants ?? []).entries()) {
        const id = nameId(variant.name, "variant");
        const same = (given.variants ?? []).find((other) => nameId(other.name, "variant") === id);

        if (same !== variant) {
            problems.push(`variants: "${variant.name}" reads as the same name as "${same?.name ?? ""}"; give each variant a name of its own`);
            continue;
        }

        const own = {} as Record<ThemeModeName, ThemeMode>;
        const unread: string[] = [];

        // The maps' colours a variant gives go over the mode's, one by one; where the mode gives none, the variant's must hold the paper and the ink.
        const mapless = themeModes.find((mode) => variant[mode]?.maps !== undefined && given[mode].maps === undefined && (variant[mode]?.maps?.paper === undefined || variant[mode]?.maps?.ink === undefined));

        if (mapless !== undefined) {
            problems.push(`variants.${index}.${mapless}.maps: give paper and ink, which everything else on a map is made of: ${mapless} gives its maps none to change`);
            continue;
        }

        problems.push(...themeModes.flatMap((mode) => inkProblems(`variants.${index}.${mode}`, variant[mode] ?? {}, pictures[mode])));

        for (const mode of themeModes) {
            const maps = given[mode].maps === undefined && variant[mode]?.maps === undefined ? undefined : { ...given[mode].maps, ...variant[mode]?.maps } as MapColours;
            const asked: ModeColours = { ...given[mode], ...variant[mode], maps };
            own[mode] = { ...modeColours(asked), ...pictures[mode] };
            unread.push(...legibilityProblems(mode, own[mode], hooksOf(hooks, asked)));
        }

        if (unread.length === 0) {
            variants.push({ id, name: variant.name, modes: own });
        } else {
            variantProblems.push(...unread.map((problem) => `variants.${variant.name}: ${problem}`));
        }
    }

    return { variants, variantProblems };
}
