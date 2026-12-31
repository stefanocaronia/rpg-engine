import { z } from "zod";
import { readTextSetting, requireCampaign } from "../../campaign/index.ts";
import { cardMoves, deckKindIds, findDeckKind } from "../../cards/index.ts";
import type { Context } from "../../core/context.ts";
import { defineCommand } from "../../core/registry.ts";
import type { World } from "../../pages/index.ts";
import { deckFolders, deckPages } from "../shared/campaign/decks.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { countOf, objectsInText, textList } from "../shared/inputs.ts";
import { type DeckPlayed, openDeck, playDeck, playedText, readMoves } from "./play.ts";

const moveInput = z.strictObject({
    do: z.enum(cardMoves),
    cards: textList.optional(),
    count: countOf.optional(),
    from: textList.optional(),
    to: textList.optional(),
    slot: z.string().trim().min(1).optional(),
    up: z.boolean().optional(),
});

/** The decks and the kinds there are; or a deck after its moves, both as the master may know them. */
export type CardsResult =
    | { kind: "decks"; decks: string[]; kinds: string[]; }
    | { kind: "deck"; } & DeckPlayed;

export const cards = defineCommand({
    name: "cards",
    description: "Handle a deck of cards, for a game at an inn or a reading of tarots: it moves the cards and remembers where each is and who has seen it; the game's rules, its turns and who wins are yours. "
        + "A deck is an item with deck set to its kind; without a deck, cards lists the decks and the kinds there are. "
        + "The moves of a call are made in order, all or none: send together all that happens before the player's next choice. "
        + "A card whose coming out tells or decides something for the player's character, as one of a reading of their fate, is the player's to draw: ask with pick, all of them at once, never drawn here. "
        + "A card drawn or laid is face down unless up is true, but in the discards, face up unless up is false. "
        + "A pile of cards won is face down too, up left out; up true, there or at the bottom of the deck, lays a card across under the others for all to see: the trump, which comes out the last, or the one card that marks a sweep. The hand of the player's character is theirs to see: you are told how many cards, never which, until one is shown or named. "
        + "To give a card away for good, or sell it, write an item in its new owner with card set to its name and deck to a link to its deck: the card leaves the deck by itself, and is back once the item is inside the deck. "
        + 'Example: deck "Worn Deck", moves [{do: "shuffle", from: "all"}, {do: "deal", to: ["Kira", "Varro"], count: 3}, {do: "move", to: "bottom", up: true}].',
    group: "game",
    allOrNothing: true,
    playOnly: true,
    positionals: ["deck"],
    input: z.object({
        deck: z.string().optional().describe("the deck's page"),
        moves: z.preprocess(objectsInText, z.array(moveInput)).optional().describe(
            "in order, each {do, cards, count, from, to, slot, up}. Places: deck (its top), bottom (of the deck), table, discard, away (out of play: lost, burnt, up a sleeve), a character's name for their hand, or pile of Kira for the cards they won, kept by them. "
                + "do: shuffle the deck, with from what goes back into it first, all for everything but what is away; deal count cards to each in to; move from (deck if left out) to a place; "
                + "turn cards on the table, up true or false; look at cards where they lie, as whoever is in to, or you alone. "
                + "cards names them, or a slot of the table; count takes the first ones, of a slot too, from a hand at random; with neither, the top card of the deck, all of any other place. slot names a spot of the table that has a meaning, as past, a number each if left out",
        ),
        secret: z.boolean().optional().describe("true for what the player must not know happened, such as a card palmed by a cheat: the log keeps it hidden"),
    }),

    run(input, context): CardsResult
    {
        const root = requireCampaign(context.folder);

        if (input.deck === undefined) {
            const there = decksThere(root, campaignWorld(root, context), context);

            if (input.moves !== undefined) {
                throw new Error(`These moves name no deck: give deck, ${there.decks.length === 0 ? "once an item with deck set to its kind is written" : `one of ${there.decks.join(", ")}`}. Nothing changed.`);
            }

            return { kind: "decks", ...there };
        }

        const deck = openDeck(root, context, input.deck);
        return { kind: "deck", ...playDeck(root, context, deck, readMoves(root, deck, input.moves ?? []), input.secret) };
    },

    format(result)
    {
        if (result.kind === "decks") {
            const decks = result.decks.length === 0 ? "There is no deck of cards in the campaign." : `Decks: ${result.decks.join(", ")}.`;
            return result.kinds.length === 0
                ? `${decks} No kind of deck is installed.`
                : [`${decks} For a new one, write an item with deck set to one of these kinds:`, ...result.kinds.map((kind) => `- ${kind}`)].join("\n");
        }

        return playedText(result);
    },
});

function decksThere(root: string, world: World, context: Context): { decks: string[]; kinds: string[]; }
{
    const folders = deckFolders(root, context);
    const language = readTextSetting(root, "language") ?? "en";
    const kinds = deckKindIds(folders).flatMap((id) => {
        try {
            const kind = findDeckKind(folders, id, language);
            return kind === undefined ? [] : [`${id}: ${kind.title}${kind.about === undefined ? "" : `. ${kind.about}`}`];
        } catch (error) {
            return [`${id}, which cannot be used: ${error instanceof Error ? error.message : String(error)}`];
        }
    });
    return { decks: deckPages(world).map((page) => page.name), kinds };
}
