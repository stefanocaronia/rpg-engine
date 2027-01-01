// What the player believes of a deck (CRD-8): the cards as they last saw them go, kept beside the true ones from the first move made in secret until the two look
// alike again. A secret move never touches it, so nothing the player sees can tell of one.
import { type Card, isFromDeck, makeMoves, type Moved, type MoveOrder, type Step, type Table } from "./moves.ts";

// How many of them are kept, the last ones: a hand that others play to its end before the player.
const mostPassed = 4;

/** A deck in play: where its cards are, and, while something done in secret makes the two differ, where the player believes they are. */
export interface Deck
{
    cards: Card[];
    told?: Card[];
    /** What the last moves made before the player laid on the table and took from it again, as they saw it meanwhile (CRD-11): a trick, once it is whole. */
    passed?: Card[][];
}

/** The cards where the player believes they are. */
export function believed({ cards, told }: Deck): Card[]
{
    return told ?? cards;
}

/** Makes the moves of a deck, all or none, kept from the player when `secret`. */
export function playMoves(deck: Deck, orders: MoveOrder[], table: Table, secret = false): { deck: Deck; moved: Moved[]; }
{
    const { cards, moved, steps } = makeMoves(deck.cards, orders, { ...table, secret });

    // What was done in secret leaves what the player sees as it is, what passed before them too.
    if (secret) {
        return { deck: { ...together(cards, believed(deck)), ...(deck.passed !== undefined && { passed: deck.passed }) }, moved };
    }

    const { told } = deck;
    const seen = steps.reduce<Card[][]>((states, step) => [...states, told === undefined ? step.cards : afterStep(states.at(-1) ?? told, step)], [believed(deck)]);
    const passed = passedOf(seen);
    return { deck: { ...together(cards, told === undefined ? undefined : seen.at(-1)), ...(passed.length > 0 && { passed }) }, moved };
}

/** Of the states the moves of a call go through, those with a card shown on the table since the call began, or since the last of them, that the next move takes away. */
function passedOf(states: Card[][]): Card[][]
{
    const passed: Card[][] = [];
    let before = states[0];

    for (const [index, state] of states.entries()) {
        const next = states.at(index + 1);

        if (next !== undefined && namesLeft(namesLeft(shownOnTable(state), shownOnTable(before)), next.filter((card) => card.place === "table")).length > 0) {
            passed.push(state);
            before = next;
        }
    }

    return passed.slice(-mostPassed);
}

function shownOnTable(cards: Card[]): Card[]
{
    return cards.filter((card) => card.place === "table" && card.up === true);
}

/** The deck once the player looks well at a place, as they pick a card from it: the cards there are those they see, whatever was done in secret. */
export function placeShown({ cards, told }: Deck, place: string): Deck
{
    if (told === undefined) {
        return { cards };
    }

    const there = cards.filter((card) => card.place === place);
    const elsewhere = told.filter((card) => card.place !== place);
    // Those they believed there and are not: each takes the place of one that is there and they believed elsewhere, or goes where it truly is.
    const ghosts = namesLeft(told.filter((card) => card.place === place), there);

    for (const { card } of namesLeft(there, told.filter((one) => one.place === place))) {
        const at = placeOf(elsewhere, card);
        const ghost = ghosts.shift();
        elsewhere.splice(at, 1, ...(ghost === undefined ? [] : [back(elsewhere[at], ghost.card)]));
    }

    const missing = ghosts.map(({ card }) => back(cards.find((one) => one.card === card && one.place !== place) ?? { card, place: "deck" }, card));
    return together(cards, [...elsewhere, ...missing, ...there]);
}

/** A deck with what the player believes, only where they would see a difference. */
function together(cards: Card[], told: Card[] | undefined): Deck
{
    return told === undefined || looksOf(told) === looksOf(cards) ? { cards } : { cards, told };
}

/** What the player can tell of the cards: of those in the deck how many and the ones they know, of the others how each lies. */
function looksOf(cards: Card[]): string
{
    const looks = cards.filter((card) => card.place !== "away").map(({ place, slot, up, reversed, ...card }) => ({ place, slot, up, face: isKnown(card) ? [card.card, reversed] : undefined }));
    const deck = looks.filter((card) => card.place === "deck");
    return JSON.stringify([deck.length, deck.filter((card) => card.face !== undefined), looks.filter((card) => card.place !== "deck")]);
}

/** What the player believes after a move made before them. */
function afterStep(told: Card[], { changes, gathers, forgotten }: Step): Card[]
{
    if (gathers !== undefined) {
        return [...told.filter((card) => gathers(card.place)).map(({ card }): Card => ({ card, place: "deck" })), ...told.filter((card) => !gathers(card.place))];
    }

    const now = changes.reduce(afterChange, told);
    return forgotten === undefined ? now : now.map((card) => (card.place === forgotten ? back(card, card.card) : card));
}

/**
 * What the player believes once a card goes, turns or is looked at before them: the one they believed there, or a back of that place, as backs are alike, is the
 * card they see now; and the back it was for them until then is another's.
 */
function afterChange(told: Card[], { before, after }: Step["changes"][number]): Card[]
{
    const isSameSpot = before.place === after.place && before.slot === after.slot;

    // The master alone looked: nothing for the player to see.
    if (isSameSpot && before.up === after.up && isKnown(before) === isKnown(after)) {
        return told;
    }

    const isThere = (card: Card): boolean => card.place === before.place && card.slot === before.slot;
    const found = [(card: Card) => isThere(card) && card.card === after.card && card.up === before.up, (card: Card) => isThere(card) && !isKnown(card), isThere].map((isIt) => told.findIndex(isIt)).find((at) => at !== -1);
    const at = found ?? placeOf(told, after.card);
    // A back that moves is, for them, one of those they believed there.
    const lying = isKnown(after) ? after : { ...after, card: told[at].card };
    const was = placeOf(told, lying.card);
    const now = told.map((card, index) => (index === was && told[at].card !== lying.card ? back(card, told[at].card) : card));

    if (isSameSpot) {
        return now.with(at, lying);
    }

    const rest = now.toSpliced(at, 1);
    // On top of the deck, unless it lies across under it.
    return (isFromDeck(after.place) && !after.up) || after.place === "discard" ? [lying, ...rest] : [...rest, lying];
}

/** Where a card is among those the player believes, one they have not seen first. */
function placeOf(told: Card[], name: string): number
{
    const unseen = told.findIndex((card) => card.card === name && !isKnown(card));
    return unseen === -1 ? told.findIndex((card) => card.card === name) : unseen;
}

/** A card where another lies, its back alone. */
function back({ place, slot }: Card, card: string): Card
{
    return { card, place, ...(slot !== undefined && { slot }) };
}

function isKnown({ seen }: Pick<Card, "seen">): boolean
{
    return seen?.includes("player") === true;
}

/** The cards of a list whose names another list has not, copy by copy. */
function namesLeft(cards: Card[], others: Card[]): Card[]
{
    const names = others.map((card) => card.card);
    return cards.filter(({ card }) => {
        const at = names.indexOf(card);
        return at === -1 || names.splice(at, 1).length === 0;
    });
}
