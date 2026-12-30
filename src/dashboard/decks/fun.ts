// The deck out of play (D-670 (2)): the player shuffles it and draws cards for fun, on the page alone; the deck of the game never moves, nor does the master hear.
import type { SeenCard, ShownDeck } from "../data.ts";

/** The deck as the player has it for fun: the cards left, the top first, and those drawn, in their order. */
export interface Fun
{
    left: SeenCard[];
    drawn: SeenCard[];
}

/** Whether a deck is out of play, all its cards in it: the player may have fun with it, unless its cards are a secret. */
export function canPlayAlone(deck: ShownDeck): boolean
{
    return deck.faces !== undefined && deck.table.length + deck.hands.length + deck.piles.length + deck.discard.length + deck.across.length === 0;
}

/** All the cards of a deck, shuffled, some upside down where they come so; `random` gives a number from 0 up to 1. */
export function shuffled({ faces = [], reversible }: ShownDeck, random: () => number): Fun
{
    const cards = faces.flatMap(({ count, ...face }) => Array.from({ length: count }, (): SeenCard => ({ ...face, ...(reversible === true && random() < 0.5 ? { reversed: true } : {}) })));

    for (let last = cards.length - 1; last > 0; last--) {
        const other = Math.floor(random() * (last + 1));
        [cards[last], cards[other]] = [cards[other], cards[last]];
    }

    return { left: cards, drawn: [] };
}

/** The top card drawn; the same with none left. */
export function drawn({ left, drawn: out }: Fun): Fun
{
    return left.length === 0 ? { left, drawn: out } : { left: left.slice(1), drawn: [...out, left[0]] };
}

/** The deck as its table shows it with the cards drawn for fun. */
export function withFun(deck: ShownDeck, fun: Fun): ShownDeck
{
    return { ...deck, count: fun.left.length, looked: [], table: fun.drawn.map((card, index) => ({ slot: String(index + 1), cards: [{ ...card, up: true }] })) };
}
