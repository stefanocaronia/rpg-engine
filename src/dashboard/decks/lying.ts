// The cards of a deck as they lie on its page's table (D-670): each in its zone, those the master asks for with their place in the question, whose cards win over
// the deck's own reading, so that what is asked can always be answered.
import type { CardsAsked, SeenCard, ShownDeck } from "../data.ts";

/** A card on the table of the page: where it is, and its place among those there; open, its face shows; touch, its place in what the master asks. */
export interface Lying
{
    zone: "table" | "hand" | "other" | "discard" | "fan";
    /** The slot of the table, or the place of the hand among the hands. */
    group: string;
    card: SeenCard;
    open: boolean;
    touch?: number;
    /** In a slot of the player's own, as the tricks they won. */
    mine?: true;
}

/** What the master asks, as the table draws it: the cards of a place, or the deck itself, whose cards the player only counts. */
export type DeckAsked = "fan" | "pile" | undefined;

// The slot of the cards the player looked at in the deck, which no slot of the master's is named.
export const lookedGroup = "\0looked";

/** How a question asks for cards of the deck: from a fan of its backs, or from the pile where the player holds cards already. */
export function deckAsked(deck: ShownDeck, asked: CardsAsked | undefined): DeckAsked
{
    if (asked === undefined || (asked.from !== "deck" && asked.from !== "bottom")) {
        return undefined;
    }

    return deck.hands.some((hand) => hand.own === true) ? "pile" : "fan";
}

/** The cards on the table of a deck's page, `fan` backs of the deck spread when the master asks for some of them. */
export function lyingCards(deck: ShownDeck, asked: CardsAsked | undefined, fan: number): Lying[]
{
    const table = tableOf(deck, asked).flatMap(({ slot, own, cards }) => cards.map(({ card, touch }): Lying => ({ zone: "table", group: slot, card, open: card.up === true, ...touching(touch), ...(own && { mine: true as const }) })));
    const looked = deck.looked.map((card): Lying => ({ zone: "table", group: lookedGroup, card, open: true }));
    const hands = deck.hands.flatMap((hand, at) => {
        const isAsked = asked?.hand === at;
        return (isAsked ? asked.cards : hand.cards).map((card, index): Lying => ({
            zone: hand.own === true ? "hand" : "other",
            group: String(at),
            card,
            open: hand.own === true && card.title !== undefined,
            ...touching(isAsked ? index : undefined),
        }));
    });
    const discard = deck.discard.map((card): Lying => ({ zone: "discard", group: "", card, open: card.up === true }));
    const spread = deckAsked(deck, asked) === "fan" ? Array.from({ length: Math.min(fan, Math.max(deck.count, asked?.most ?? 0)) }, (_, index): Lying => ({ zone: "fan", group: "", card: {}, open: false, touch: index })) : [];
    return [...table, ...looked, ...hands, ...asksTop(discard, asked), ...spread];
}

/** The places in the question of the cards touched: of the deck the player only says how many. */
export function placesPicked(asked: CardsAsked, touched: number[]): number[]
{
    return asked.from === "deck" || asked.from === "bottom" ? touched.map((_, index) => index) : touched;
}

/** The deck a question names, for the page to answer it when its reading does not have it yet. */
export function deckOfQuestion(asked: CardsAsked): ShownDeck
{
    const isHand = asked.hand !== undefined;
    return {
        id: asked.id,
        name: asked.deck,
        ...(asked.back === undefined ? {} : { back: asked.back }),
        count: isHand || asked.from === "table" ? 0 : asked.cards.length,
        looked: [],
        table: [],
        hands: Array.from({ length: isHand ? (asked.hand ?? 0) + 1 : 0 }, () => ({ who: "", ...(asked.from === "hand" ? { own: true as const } : {}), cards: [] })),
        discard: [],
    };
}

/** The slots of the table with their cards, each asked one with its place in the question. */
function tableOf(deck: ShownDeck, asked: CardsAsked | undefined): { slot: string; own?: true; cards: { card: SeenCard; touch?: number; }[]; }[]
{
    const slots = deck.table.map(({ cards, ...slot }): ReturnType<typeof tableOf>[number] => ({ ...slot, cards: cards.map((card) => ({ card })) }));

    if (asked?.from !== "table") {
        return slots;
    }

    asked.cards.forEach(({ at = 0, ...card }, touch) => {
        const slot = slots.find((one) => one.slot === (card.slot ?? ""));

        if (slot === undefined) {
            slots.push({ slot: card.slot ?? "", cards: [{ card, touch }] });
        } else {
            slot.cards[Math.min(at, slot.cards.length)] = { card, touch };
        }
    });
    return slots;
}

/** The discards as the table shows them: the top alone, or all where the master asks for some. */
function asksTop(discard: Lying[], asked: CardsAsked | undefined): Lying[]
{
    if (asked?.from !== "discard") {
        return discard.slice(0, 1);
    }

    return asked.cards.map((card, touch) => ({ zone: "table", group: "discard", card, open: card.up === true, touch }));
}

function touching(touch: number | undefined): { touch?: number; }
{
    return touch === undefined ? {} : { touch };
}
