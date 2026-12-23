// The themes installed on this computer for every campaign, as packages of data alone: each in a folder of its own named by its id, read and checked; a
// linked one read from its author's folder.
import { isNameId, nameId } from "../core/packages/id.ts";
import { installedIds, installedPlace } from "../core/packages/linked.ts";
import { readTheme } from "./theme.ts";
import type { Theme } from "./types.ts";

/**
 * A theme installed on this computer: its id, which names its folder among the installed ones, `entry`, and its address; the folder its files are read from,
 * the author's when it is linked; the theme when it passes its checks, else what to fix, each a line; and what keeps a variant of its colours from being offered.
 */
export interface InstalledTheme
{
    id: string;
    entry: string;
    folder: string;
    linked?: true;
    theme?: Theme;
    problems: string[];
    variantProblems: string[];
}

/** The themes in this folder, by their id; one refused is listed with its problems, for the player to see why it is not offered. */
export function installedThemes(folder: string): InstalledTheme[]
{
    return installedIds(folder).flatMap((id) => installedTheme(folder, id) ?? []);
}

/** The theme of this id among those installed in this folder, its link followed; undefined when there is none. */
export function installedTheme(folder: string, id: string): InstalledTheme | undefined
{
    const found = installedPlace(folder, id, "theme");
    return found === undefined ? undefined : { ...found.place, ...(found.gone === undefined ? readTheme(found.place.folder) : { problems: [found.gone], variantProblems: [] }) };
}

/** Whether a text is a theme's id: lowercase letters and digits, joined by hyphens. */
export function isThemeId(text: string): boolean
{
    return isNameId(text);
}

/** The id of a theme by its name, lowercase letters, digits and hyphens: Old Parchment is old-parchment; a name without such letters, by a print of it. */
export function themeId(name: string): string
{
    return nameId(name, "theme");
}
