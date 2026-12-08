// The default theme of the dashboard the campaign's game system names (D-639): a theme's repository, found among those installed on this computer by where it
// came from; the page's own look, Lantern, where it is not installed.
import type { Context } from "../../../core/context.ts";
import type { InstalledTheme } from "../../../themes/index.ts";
import { isSameSource, themesHere, unpackedSource } from "../packages/unpacked.ts";
import { campaignSystem } from "./world.ts";

/** The installed theme the campaign's game system names as its default, when it passes its checks; undefined when it names none or it is not here. */
export function systemDefaultTheme(root: string, context: Context): InstalledTheme | undefined
{
    const link = campaignSystem(root, context)?.theme;
    return link === undefined ? undefined : themesHere(context).find((one) => one.theme !== undefined && isSameSource(unpackedSource(one.entry), link));
}
