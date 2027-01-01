// The cards of a deck as they lie on its page's table (D-670): each in its zone, those the master asks for with their place in the question, whose cards win over
// the deck's own reading, so that what is asked can always be answered.
import type { CardsAsked, SeenCard, ShownDeck } from "../data.ts";

/** A card on the table of the page: where it is, and its place among those there; open, its face shows; touch, its place in what the master asks. */
export interface Lying
{
    zone: "table" | "hand" | "other" | "discard" | "fan" | "pile" | "across";
    /** The slot of the table, the place of the hand among the hands or of the pile among the piles; what a card lies across under, "deck" or its pile. */
    group: string;
    card: SeenCard;
    open: boolean;
    touch?: number;
    /** In a pile of the player's own. */
    mine?: true;
}

/** What the master asks, as the table draws it: the cards of a place, or the deck itself, whose cards the player only counts. */
export type DeckAsked = "fan" | "pile" | undefined;

// The slot of the cards the player looked at in the deck, which no slot of the master's is named.
export const lookedGroup = "\0looked";
// That of the cards asked out of the discards or a pile.
const askedGroup = "\0asked";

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
    const table = tableOf(deck, asked).flatMap(({ slot, cards }) => cards.map(({ card, touch }): Lying => ({ zone: "table", group: slot, card, open: card.up === true, ...touching(touch) })));
    const looked = deck.looked.map((card): Lying => ({ zone: "table", group: lookedGroup, card, open: true }));
    const hands = deck.hands.flatMap((hand, at) => {
        const isAsked = asked?.hand === at;
        const held = (isAsked ? asked.cards : hand.cards).map((card, index): Lying => ({
            zone: hand.own === true ? "hand" : "other",
            group: String(at),
            card,
            open: hand.own === true && card.title !== undefined,
            ...touching(isAsked ? index : undefined),
        }));
        // The player holds theirs in the deck's order, suit by suit, as anyone does at a table.
        return hand.own === true ? held.toSorted((one, other) => orderOf(deck, one.card) - orderOf(deck, other.card)) : held;
    });
    const trumps = deck.across.map((card): Lying => ({ zone: "across", group: "deck", card, open: true }));
    const piles = deck.piles.flatMap(({ own, cards }, at) =>
        cards.toSorted((one, other) => Number(other.up === true) - Number(one.up === true)).map((card): Lying => ({
            zone: card.up === true ? "across" : "pile",
            group: String(at),
            card,
            open: card.up === true,
            ...(own && { mine: true as const }),
        }))
    );
    const discard = deck.discard.slice(0, 1).map((card): Lying => ({ zone: "discard", group: "", card, open: card.up === true }));
    const spread = deckAsked(deck, asked) === "fan" ? Array.from({ length: Math.min(fan, Math.max(deck.count, asked?.most ?? 0)) }, (_, index): Lying => ({ zone: "fan", group: "", card: {}, open: false, touch: index })) : [];
    return [...trumps, ...piles, ...table, ...looked, ...hands, ...discard, ...gathered(asked), ...spread];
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
        count: asked.from === "deck" || asked.from === "bottom" ? asked.cards.length : 0,
        looked: [],
        across: [],
        table: [],
        hands: Array.from({ length: isHand ? (asked.hand ?? 0) + 1 : 0 }, () => ({ who: "", ...(asked.from === "hand" ? { own: true as const } : {}), cards: [] })),
        piles: [],
        discard: [],
    };
}

/** The decks as they were for a moment between two readings, one after another, where cards came to the table and went at once (CRD-11): none already shown. */
export function passing(before: ShownDeck[], now: ShownDeck[]): ShownDeck[][]
{
    return now.flatMap((deck, at) => {
        const last = before.find((one) => one.id === deck.id);
        const isSeen = last === undefined || JSON.stringify(last.passed) === JSON.stringify(deck.passed);
        return isSeen ? [] : (deck.passed ?? []).map((lying) => now.with(at, { ...deck, ...lying }));
    });
}

/** The slots of the table with their cards, each asked one with its place in the question. */
function tableOf(deck: ShownDeck, asked: CardsAsked | undefined): { slot: string; cards: { card: SeenCard; touch?: number; }[]; }[]
{
    const slots = deck.table.map(({ slot, cards }): ReturnType<typeof tableOf>[number] => ({ slot, cards: cards.map((card) => ({ card })) }));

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

/** The cards of the discards or of a pile the master asks for, laid out on the table to be picked from. */
function gathered(asked: CardsAsked | undefined): Lying[]
{
    return asked?.from !== "discard" && asked?.from !== "pile" ? [] : asked.cards.map((card, touch) => ({ zone: "table", group: askedGroup, card, open: card.title !== undefined, touch }));
}

/** A card's place among those of its deck; one the player knows nothing of after the others. */
function orderOf(deck: ShownDeck, card: SeenCard): number
{
    const at = card.title === undefined ? -1 : deck.faces?.findIndex((face) => face.title === card.title) ?? -1;
    return at === -1 ? Number.MAX_SAFE_INTEGER : at;
}

function touching(touch: number | undefined): { touch?: number; }
{
    return touch === undefined ? {} : { touch };
}
