// What the table is given for a character to speak for themselves (D-681): who they are and how they answer, what they know, when they were there, and how they
// call who speaks to them.
import type { Context, VoiceAsked } from "../../core/context.ts";
import { characterSessionInstructions } from "../../instructions/index.ts";
import { livingPlayers, type Page, pagesWithNameOrAlias, playerCharacters, type World } from "../../pages/index.ts";
import { knowledgeOf, knowsPage, textList } from "../shared/characters/knowledge.ts";
import { presenceOf } from "../shared/scene/presence.ts";
import { shownName } from "../view/page.ts";
import { view } from "../view/view.ts";

/** The moment of `page`, as the table takes it, but for what the master adds. */
export function askedOf(root: string, context: Context, world: World, page: Page): Omit<VoiceAsked, "told" | "moment" | "unheard">
{
    const own = knowledgeOf(root, world, page);
    const players = playerCharacters(world);
    const shown = players.map((player) => shownName(world, knowledgeOf(root, world, player), page.name)).find((name) => name !== undefined);

    const caller = (speaker?: string): string => {
        const player = speaker === undefined ? (players.length === 1 ? players[0] : undefined) : pagesWithNameOrAlias(world, speaker)[0];
        return player !== undefined && knowsPage(own, player) ? player.name : "One you do not know by name";
    };

    const knows = view.format(view.run(view.input.parse({ as: page.name }), context) as Parameters<typeof view.format>[0]);
    return {
        name: page.name,
        aliases: textList(page.fields.aliases),
        ...(shown === undefined ? {} : { shown }),
        role: [characterSessionInstructions(), youIs(world, page, caller), knows].filter((part) => part !== "").join("\n\n---\n\n"),
        knows,
        there: presenceOf(root, world, page),
        caller,
    };
}

/** Whom the story calls "you", where it is one alone: the player's character, as the one who reads the story knows them. */
function youIs(world: World, page: Page, caller: (speaker?: string) => string): string
{
    const living = livingPlayers(world).filter((player) => player !== page);
    return living.length === 1 ? `Your name is ${page.name}. In the story's words, "you" is ${caller() === living[0].name ? living[0].name : "the one before you, whose name you do not know"}; never you.` : `Your name is ${page.name}.`;
}
