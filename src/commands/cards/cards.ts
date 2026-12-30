import { z } from "zod";
import { readTextSetting, requireCampaign } from "../../campaign/index.ts";
import { type Card, cardMoves, deckKindIds, findDeckKind, isHand, makeMoves, type Moved, type MoveOrder, places, readDecks, settled, type Table, writeDecks } from "../../cards/index.ts";
import type { Context } from "../../core/context.ts";
import { defineCommand } from "../../core/registry.ts";
import { sameName } from "../../core/text.ts";
import { type Page, pageNamed, parsePageReference, type World } from "../../pages/index.ts";
import { cardNamed, cardsHeld, cardTable, deckFolders, deckKindOf, deckPages, logMoves } from "../shared/campaign/decks.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { objectsInText, textList, textsOf, wholeNumber } from "../shared/inputs.ts";
import { copyName, readOpenScene } from "../shared/scene/scene.ts";
import { moveText, settledText, stateLines } from "./text.ts";

const moveInput = z.strictObject({
    do: z.enum(cardMoves),
    cards: textList.optional(),
    count: wholeNumber.pipe(z.number().min(1)).optional(),
    from: textList.optional(),
    to: textList.optional(),
    slot: z.string().trim().min(1).optional(),
    up: z.boolean().optional(),
});

/** The decks and the kinds there are; or a deck after its moves, both as the master may know them. */
export type CardsResult =
    | { kind: "decks"; decks: string[]; kinds: string[]; }
    | { kind: "deck"; deck: string; moves: string[]; now: string[]; };

export const cards = defineCommand({
    name: "cards",
    description: "Handle a deck of cards, for a game at an inn or a reading of tarots: it moves the cards and remembers where each is and who has seen it; the game's rules, its turns and who wins are yours. "
        + "A deck is an item with deck set to its kind; without a deck, cards lists the decks and the kinds there are. "
        + "The moves of a call are made in order, all or none: send together all that happens before the player's next choice. "
        + "A card drawn or laid is face down unless up is true. The hand of the player's character is theirs to see: you are told how many cards, never which, until one is shown or named. "
        + "To give a card away for good, or sell it, write an item in its new owner with card set to its name and deck to a link to its deck: the card leaves the deck by itself, and is back once the item is inside the deck. "
        + 'Example: deck "Worn Deck", moves [{do: "shuffle", from: "all"}, {do: "deal", to: ["Kira", "Varro"], count: 3}, {do: "move", to: "table", slot: "trump", up: true}].',
    group: "game",
    playOnly: true,
    positionals: ["deck"],
    input: z.object({
        deck: z.string().optional().describe("the deck's page"),
        moves: z.preprocess(objectsInText, z.array(moveInput)).optional().describe(
            "in order, each {do, cards, count, from, to, slot, up}. Places: deck (its top), bottom (of the deck), table, discard, away (out of play: lost, burnt, up a sleeve), or a character's name for their hand. "
                + "do: shuffle the deck, with from what goes back into it first, all for everything but what is away; deal count cards to each in to; move from (deck if left out) to a place; "
                + "turn cards on the table, up true or false; look at cards where they lie, as whoever is in to, or you alone. "
                + "cards names them, or a slot of the table; else count takes the first ones, from a hand at random; with neither, the top card of the deck, all of any other place. slot names a spot of the table, a number each if left out",
        ),
        secret: z.boolean().optional().describe("true for what the player must not know happened, such as a card palmed by a cheat: the log keeps it hidden"),
    }),

    run(input, context): CardsResult
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);

        if (input.deck === undefined) {
            const there = decksThere(root, world, context);

            if (input.moves !== undefined) {
                throw new Error(`These moves name no deck: give deck, ${there.decks.length === 0 ? "once an item with deck set to its kind is written" : `one of ${there.decks.join(", ")}`}. Nothing changed.`);
            }

            return { kind: "decks", ...there };
        }

        const page = deckPage(world, input.deck);
        const kind = deckKindOf(root, context, world, page);
        const decks = readDecks(root);
        const link = `[[${page.name}]]`;
        const { names, items } = cardsHeld(world, page, kind);
        // Cards all of another kind are those of a deck that is no more, whose page changed kind or was written again: this one was never used.
        const used = decks[link]?.some((card) => names.includes(card.card)) ? decks[link] : undefined;
        const { cards: before, gone, back } = settled(used ?? [], names, items);
        const placeOf = placeReader(root, world, before.map((card) => card.place));
        const orders = (input.moves ?? []).map((move) => orderOf(move, placeOf));
        // A deck never used is shuffled the first time (CRD-4).
        const table = cardTable(world, context, kind.reversible, (name) => cardNamed(kind, name)?.name ?? name);
        const first = makeMoves(before, used === undefined && orders[0]?.do !== "shuffle" ? [{ do: "shuffle", cards: [], from: [], to: [] }] : [], table);
        const asked = made(first.cards, orders, table);
        const [after, moved] = [asked.cards, [...first.moved, ...asked.moved]];

        if (moved.length + gone.length + back.length > 0) {
            writeDecks(root, { ...decks, [link]: after });
        }

        if (moved.length > 0) {
            logMoves(root, context, page.name, moved, input.secret);
        }

        const settling = used === undefined ? [] : [...settledText("Out of the deck", gone, kind), ...settledText("Back at the bottom of the deck", back, kind)];
        return { kind: "deck", deck: `${page.name} (${kind.title})`, moves: [...settling, ...moved.map((move) => moveText(move, kind))], now: stateLines(after, kind) };
    },

    format(result)
    {
        if (result.kind === "decks") {
            const decks = result.decks.length === 0 ? "There is no deck of cards in the campaign." : `Decks: ${result.decks.join(", ")}.`;
            return result.kinds.length === 0
                ? `${decks} No kind of deck is installed.`
                : [`${decks} For a new one, write an item with deck set to one of these kinds:`, ...result.kinds.map((kind) => `- ${kind}`)].join("\n");
        }

        return [...result.moves, ...(result.moves.length === 0 ? [] : [""]), `${result.deck} now:`, ...result.now.map((line) => `- ${line}`)].join("\n");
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

function deckPage(world: World, name: string): Page
{
    const page = pageNamed(world, parsePageReference(name).name);

    if (page === undefined) {
        throw new Error(`There is no page ${name}: cards alone lists the decks there are. Nothing changed.`);
    }

    return page;
}

/** Makes the moves, or says which cannot be made and that none was. */
function made(before: Card[], orders: MoveOrder[], table: Table): { cards: Card[]; moved: Moved[]; }
{
    try {
        return makeMoves(before, orders, table);
    } catch (error) {
        throw new Error(`${error instanceof Error ? error.message : String(error)} Nothing changed: no move of this call was made.`);
    }
}

function orderOf(move: z.infer<typeof moveInput>, placeOf: (name: string, side: "from" | "to") => string): MoveOrder
{
    return {
        do: move.do,
        cards: textsOf(move.cards).map((name) => name.trim()),
        from: textsOf(move.from).map((name) => placeOf(name, "from")),
        to: textsOf(move.to).map((name) => placeOf(name, "to")),
        ...(move.up === undefined ? {} : { up: move.up }),
        ...(move.count === undefined ? {} : { count: move.count }),
        ...(move.slot === undefined ? {} : { slot: move.slot }),
    };
}

/**
 * Reads a place as a move names it: one of the fixed ones, or the hand of a character or of a copy in the open scene, as the link to it; cards are taken from any
 * hand that `held` them, of someone gone from the campaign too.
 */
function placeReader(root: string, world: World, held: string[]): (name: string, side: "from" | "to") => string
{
    const { scene } = readOpenScene(root);

    return (given, side) => {
        const name = parsePageReference(given).name;
        const fixed = given.includes("[[") ? undefined : sameName([...places, "bottom", "all"], name);

        if (fixed !== undefined) {
            return fixed;
        }

        const gone = side === "from" ? sameName(held.filter(isHand).map((hand) => parsePageReference(hand).name), name) : undefined;
        const holder = copyName(world, scene, name) ?? characterNamed(world, name)?.name ?? gone;

        if (holder === undefined) {
            throw new Error(`${name} is no place for a card: give ${places.join(", ")}, bottom, or the name of a character or of a copy in the open scene for their hand. Nothing changed.`);
        }

        return `[[${holder}]]`;
    };
}

function characterNamed(world: World, name: string): Page | undefined
{
    const page = pageNamed(world, name);
    return page?.type === "character" ? page : undefined;
}
