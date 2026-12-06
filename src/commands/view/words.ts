// The game system's words the dashboard writes in the campaign's language (D-403, D-542)
import type { Context } from "../../core/context.ts";
import type { World } from "../../pages/index.ts";
import type { SystemWords } from "../../systems/index.ts";
import { campaignSystem, systemWordsOf } from "../shared/campaign/world.ts";

/** The game system's words in the campaign's language, with its pages' titles, for the dashboard (D-403); none when it has neither. */
export function shownWords(root: string, context: Context, world: World, language: string | undefined): SystemWords | undefined
{
    const system = campaignSystem(root, context);
    const words = system === undefined || language === undefined ? undefined : systemWordsOf(root, system, language, context);
    return withPageTitles(words, world);
}

/**
 * The system's words for the page, with the names its translation gives its pages, as Palla di fuoco for Fireball, where its words do not name them (D-542):
 * those translated on this computer too, where the system has no words in the language (D-539).
 */
function withPageTitles(words: SystemWords | undefined, world: World): SystemWords | undefined
{
    const titles = Object.fromEntries((world.system?.pages ?? []).flatMap((page) => (page.title === undefined ? [] : [[page.name, page.title]])));
    return Object.keys(titles).length === 0 ? words : { groups: {}, fields: {}, ...words, words: { ...titles, ...words?.words } };
}
