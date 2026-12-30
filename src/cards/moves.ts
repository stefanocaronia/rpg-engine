// The moves of the cards of one deck (CRD-3–CRD-6), as plain functions: each takes the cards and gives them back moved. A card is in one place because it is one
// entry of one list, whose order is the order of the deck and of the discards, the top first.
import { comparableText } from "../core/text.ts";

/** Who may have seen a card: the master, or the player. */
export type Viewer = "master" | "player";

/** The places a card may be in besides a hand, which is the link to who holds it, and a pile, "pile of" that link, the cards someone won; away is lost, burnt or missing. */
export const places = ["deck", "table", "discard", "away"] as const;
const pileOf = "pile of ";

/** A card where it is: on the table in a named slot, face up or down, upside down or not, and who has seen its face since the last shuffle. */
export interface Card
{
    card: string;
    place: string;
    slot?: string;
    up?: true;
    reversed?: true;
    seen?: Viewer[];
}

/** A card that is an item of its own out of its deck, with the hands of who has it (CRD-6). */
export interface CardItem
{
    card: string;
    hands: string[];
}

/** What a move may do. */
export const cardMoves = ["shuffle", "deal", "move", "turn", "look"] as const;

/** A move as it is asked, its places already read. */
export interface MoveOrder
{
    do: (typeof cardMoves)[number];
    /** Cards by name, or slots of the table. */
    cards: string[];
    /** How many, the first ones: of a slot too. */
    count?: number;
    /** Where the cards come from; for shuffle, what goes back into the deck first, all for everything but what is away. */
    from: string[];
    /** Where they go; bottom, here and in from, is the bottom of the deck. */
    to: string[];
    slot?: string;
    /** Face up or down; left out, a card stays on the table as it lay, is face up in the discards, and turn shows it. */
    up?: boolean;
    /** The cards the player picked, of those cardsToPick gives (ASK-19): no one knows a card by it. */
    picked?: Card[];
}

/** A move as it was done, with its cards as it left them; chosen when a card was taken from the deck by its name, not drawn. */
export interface Moved
{
    do: MoveOrder["do"];
    cards: Card[];
    from?: string;
    to?: string;
    chosen?: true;
}

/** What the moves need to know of the game: its dice, whether cards may come upside down, who sees a hand, the deck's own name of a card, and whether the player sees the moves. */
export interface Table
{
    random(sides: number): number;
    reversible: boolean;
    viewerOf(hand: string): Viewer;
    nameOf(card: string): string;
    secret?: boolean;
}

/** Makes the moves in order, on a copy; the first that cannot be made throws, and none is. */
export function makeMoves(cards: Card[], orders: MoveOrder[], table: Table): { cards: Card[]; moved: Moved[]; steps: Step[]; }
{
    let now = cards;
    const steps = orders.map((order, index) => {
        try {
            checkOrder(order);
            const made = makers[order.do](now, order, table);
            now = made.cards;
            return made;
        } catch (error) {
            throw orders.length === 1 ? error : new Error(`Move ${index + 1}, ${order.do}: ${error instanceof Error ? error.message : String(error)}`);
        }
    });
    return { cards: now, moved: steps.flatMap((step) => step.moved), steps };
}

/**
 * The cards held to the names the deck has now (CRD-6): one too many leaves it, one it lacks comes in at the bottom. Of several copies the one that leaves is in
 * the hand of who has its item, else one the master has seen, else one of the deck: another's hand is the last to lose one.
 */
export function settled(cards: Card[], names: string[], items: CardItem[]): { cards: Card[]; gone: string[]; back: string[]; }
{
    const isItem = (card: Card): boolean => items.some((item) => item.card === card.card && item.hands.some((hand) => card.place === hand || card.place === pilePlace(hand)));
    const leaves = (card: Card): number => (isItem(card) ? 3 : card.seen?.includes("master") ? 2 : card.place === "deck" ? 1 : 0);
    const back = [...names];
    // The copies least likely to leave take their names first.
    const kept = cards.toSorted((one, other) => leaves(one) - leaves(other)).filter((card) => {
        const at = back.indexOf(card.card);
        return at !== -1 && back.splice(at, 1).length === 1;
    });
    const gone = without(cards, kept);
    return { cards: atBottom(without(cards, gone), back.map((card) => ({ card, place: "deck" }))), gone: gone.map((card) => card.card), back };
}

/** The cards of a place a move may take, for the player to pick from (ASK-19): those of the slots it names, or all, the first of the deck first; to turn, those it would. */
export function cardsToPick(cards: Card[], order: MoveOrder, table: Table): Card[]
{
    checkOrder(order);
    const there = cardsOffered(cards, fromOf(order), order, table);
    return order.do === "turn" ? there.filter((card) => (card.up === true) === (order.up === false)) : there;
}

/** Where an order takes its cards: turn from the table, the others from the deck, if it does not say. */
export function fromOf(order: MoveOrder): string
{
    return onePlace(order.from, "from", order.do === "turn" ? "table" : "deck");
}

/** Whether a place is someone's hand. */
export function isHand(place: string): boolean
{
    return place.startsWith("[[") && place.endsWith("]]");
}

/** Whether a place is the pile of the cards someone won. */
export function isPile(place: string): boolean
{
    return place.startsWith(pileOf) && isHand(place.slice(pileOf.length));
}

/** The place of someone's pile, by the link to them. */
export function pilePlace(hand: string): string
{
    return `${pileOf}${hand}`;
}

/** Who has a hand or a pile, by name; undefined for a place of no one. */
export function holderOf(place: string): string | undefined
{
    const hand = isPile(place) ? place.slice(pileOf.length) : place;
    return isHand(hand) ? hand.slice(2, -2) : undefined;
}

/** Whether a card may be in a place: one of the fixed ones, a hand or a pile. */
export function isPlace(place: string): boolean
{
    return holderOf(place) !== undefined || (places as readonly string[]).includes(place);
}

/** A place in a message: the deck, the table, the discards, or whose hand or pile. */
export function placeText(place: string): string
{
    const holder = holderOf(place);
    return holder !== undefined ? `${holder}'s ${isPile(place) ? "pile" : "hand"}` : place === "discard" ? "the discards" : place === "away" ? "the cards put away" : place === "bottom" ? "the bottom of the deck" : `the ${place}`;
}

/** A move made: the cards after it, and what it did to each card it took. */
export interface Step
{
    cards: Card[];
    moved: Moved[];
    changes: { before: Card; after: Card; }[];
    /** For a shuffle, whether it gathers the cards of a place. */
    gathers?(place: string): boolean;
    /** The hand one left out of the player's sight, whose cards they no longer know. */
    forgotten?: string;
}

/** What a move takes: the places in from and in to, with what to do for another, and which of the other fields. */
interface Takes
{
    from: (place: string) => boolean;
    to: (place: string) => boolean;
    places: string;
    fields: (keyof typeof instead)[];
}

// What to do instead, where a move does not take a field.
const instead = {
    cards: "take a card by its name with move",
    count: "it takes all there are",
    slot: "it names where on the table move lays its cards; the slot to take them from goes in cards, or in among for the player to pick",
    up: "show a card with turn, or lay it face up with move",
};

const isTaken = (place: string): boolean => isPlace(place) || place === "bottom";
const isShown = (place: string): boolean => place === "table" || place === "discard";
// Where a card laid face up lies across, under the others: the trump at the bottom of the deck, which comes out the last, a sweep in the pile of who made it.
const isAcross = (place: string): boolean => place === "bottom" || isPile(place);
const never = (): boolean => false;

const takes: Record<MoveOrder["do"], Takes> = {
    shuffle: { from: (place) => isPlace(place) || place === "all", to: never, places: "what goes back into the deck first is in from", fields: [] },
    deal: { from: (place) => place === "deck", to: isHand, places: "it gives cards from the top of the deck to hands alone; the rest is for move", fields: ["count"] },
    move: { from: isTaken, to: isTaken, places: "to take all the cards of a place, name it and leave out cards and count", fields: ["cards", "count", "slot", "up"] },
    turn: { from: isShown, to: never, places: "it works on the table and the discards; to show a card of a hand, move it to the table with up true", fields: ["cards", "count", "up"] },
    look: { from: isTaken, to: isHand, places: "from is where the cards are, to is whoever looks at them", fields: ["cards", "count"] },
};

const makers: Record<MoveOrder["do"], (cards: Card[], order: MoveOrder, table: Table) => Step> = { shuffle, deal, move, turn, look };

/** Refuses what a move would pass over: a master who names a slot in the wrong field would see the whole table turned. */
function checkOrder(order: MoveOrder): void
{
    const { fields, places: hint, ...sides } = takes[order.do];

    for (const side of ["from", "to"] as const) {
        const wrong = order[side].find((place) => !sides[side](place));

        if (wrong !== undefined) {
            throw new Error(`${order.do} takes no ${holderOf(wrong) === undefined ? wrong : placeText(wrong)} in ${side}: ${hint}.`);
        }
    }

    const given = { cards: order.cards.length > 0, count: order.count !== undefined, slot: order.slot !== undefined, up: order.up === true };
    const extra = (["cards", "count", "slot", "up"] as const).find((field) => given[field] && !fields.includes(field));

    if (extra !== undefined) {
        throw new Error(`${order.do} takes no ${extra}: ${instead[extra]}.`);
    }

    if (given.slot && !order.to.includes("table")) {
        throw new Error(`Only a move to the table takes slot: ${instead.slot}.`);
    }
}

function shuffle(cards: Card[], order: MoveOrder, table: Table): Step
{
    const all = order.from.includes("all");
    const gathers = (place: string): boolean => place === "deck" || order.from.includes(place) || (all && place !== "away");
    const gathered = cards.filter((card) => gathers(card.place));
    const deck = inRandomOrder(gathered, table).map(({ card }): Card => ({ card, place: "deck", ...(table.reversible && table.random(2) === 1 ? { reversed: true } : {}) }));
    return { cards: [...deck, ...without(cards, gathered)], moved: [{ do: "shuffle", cards: deck }], changes: [], gathers };
}

/** One card at a time to each, from the top, as a hand deals them. */
function deal(cards: Card[], order: MoveOrder, table: Table): Step
{
    if (order.to.length === 0) {
        throw new Error("deal gives cards from the top of the deck: name in to who gets them.");
    }

    const turns = Array.from({ length: order.count ?? 1 }, () => order.to).flat();
    const drawn = firstOf(cardsIn(cards, "deck"), "deck", turns.length);
    const dealt = drawn.map((card, index) => laid(card, turns[index], order, table));
    const moved = [...new Set(order.to)].map((to): Moved => ({ do: "deal", from: "deck", to, cards: cardsIn(dealt, to) }));
    return { cards: [...without(cards, drawn), ...dealt], moved, changes: drawn.map((before, index) => ({ before, after: dealt[index] })) };
}

function move(cards: Card[], order: MoveOrder, table: Table): Step
{
    const from = fromOf(order);
    const to = onePlace(order.to, "to");
    const taken = chosenCards(cards, from, order, table);
    const left = without(cards, taken);
    const next = nextSlot(left);
    const laidDown = taken.map((card, index) => laid(card, to, { ...order, slot: order.slot ?? String(next + index) }, table));
    const lost = lostSight(from, taken, to, order, table);
    const put = laidDown.map((card, index) => (lost !== undefined && !witnesses(taken[index], to, order, table).includes(lost) ? unseenBy(card, lost) : card));
    const rest = left.map((card) => (lost !== undefined && card.place === from ? unseenBy(card, lost) : card));
    // On top of the deck and of the discards; after the others in a hand and on the table.
    const after = to === "deck" || to === "discard" ? [...put, ...rest] : to === "bottom" && order.up !== true ? atBottom(rest, put) : [...rest, ...put];
    return {
        cards: after,
        moved: [{ do: "move", from, to, cards: put, ...(isFromDeck(from) && order.cards.length > 0 ? { chosen: true } : {}) }],
        changes: taken.map((before, index) => ({ before, after: put[index] })),
        ...(lost === "player" && { forgotten: from }),
    };
}

function turn(cards: Card[], order: MoveOrder, table: Table): Step
{
    return changed(cards, order, table, ({ up: _, ...card }) => (order.up === false ? card : { ...seenBy(card, "master", "player"), up: true }));
}

function look(cards: Card[], order: MoveOrder, table: Table): Step
{
    const to = order.to.length === 0 ? undefined : onePlace(order.to, "to");
    const made = changed(cards, order, table, (card) => seenBy(card, to === undefined ? "master" : table.viewerOf(to)));
    return to === undefined ? made : { ...made, moved: made.moved.map((moved) => ({ ...moved, to })) };
}

/** The cards chosen, changed where they are. */
function changed(cards: Card[], order: MoveOrder, table: Table, change: (card: Card) => Card): Step
{
    const from = fromOf(order);
    const after = new Map(chosenCards(cards, from, order, table).map((card) => [card, change(card)]));
    return { cards: cards.map((card) => after.get(card) ?? card), moved: [{ do: order.do, from, cards: [...after.values()] }], changes: [...after].map(([before, now]) => ({ before, after: now })) };
}

/**
 * The cards an order takes from a place: those the player picked, those named, or the first of them where it counts; else as many as it counts, from a hand at
 * random; with none of these, the top of the deck or all there are.
 */
function chosenCards(cards: Card[], from: string, order: MoveOrder, table: Table): Card[]
{
    if (order.picked !== undefined) {
        return order.picked;
    }

    const there = cardsOffered(cards, from, order, table);

    if (order.cards.length > 0) {
        if (order.count !== undefined && order.count > there.length) {
            throw new Error(`count asks ${order.count} of the cards that cards names, which are ${there.length}.`);
        }

        return there.slice(0, order.count);
    }

    const count = order.count ?? (isFromDeck(from) ? 1 : Math.max(there.length, 1));
    return firstOf(isHand(from) ? inRandomOrder(there, table) : there, from, count);
}

/** The cards of a place an order may take: those it names, else all, from the bottom of the deck the last first. */
function cardsOffered(cards: Card[], from: string, order: MoveOrder, table: Table): Card[]
{
    const there = from === "bottom" ? cardsIn(cards, "deck").toReversed() : cardsIn(cards, from);
    return order.cards.length === 0 ? there : order.cards.reduce<Card[]>((taken, name) => [...taken, ...namedCards(without(there, taken), from, name, table)], []);
}

/**
 * The cards a name takes among those of a place: all those of a slot, or one by its name. Whoever names a card of a hand or of the deck knows it; one lying face
 * down that the master has not seen is not told by its name.
 */
function namedCards(there: Card[], from: string, name: string, table: Table): Card[]
{
    const inSlot = there.filter((card) => card.slot !== undefined && comparableText(card.slot) === comparableText(name));

    if (inSlot.length > 0) {
        return inSlot;
    }

    const card = there.find((one) => one.card === table.nameOf(name) && (isNamedUnseen(from) || one.seen?.includes("master")));

    if (card === undefined) {
        const other = from === "table" ? "name a face-down card by its slot" : "take the first ones with count";
        throw new Error(`There is no ${name} in ${placeText(from)}${isNamedUnseen(from) ? "" : ` that you have seen: ${other}`}.`);
    }

    return [card];
}

/** Whether a card is taken from a place by its name without having been seen there. */
function isNamedUnseen(from: string): boolean
{
    return isHand(from) || isFromDeck(from);
}

/** Whether a place is the deck, by its top or its bottom. */
export function isFromDeck(from: string): boolean
{
    return from === "deck" || from === "bottom";
}

/** A card put in a place, where it is seen by who sees it go there. */
function laid(card: Card, to: string, order: MoveOrder, table: Table): Card
{
    if (order.up === true && !isShown(to) && !isAcross(to)) {
        throw new Error(`A card lies face up on the table, in the discards, at the bottom of the deck or in a pile, not in ${placeText(to)}.`);
    }

    const { card: name, reversed, seen } = card;
    const sees = witnesses(card, to, order, table);
    const put: Card = {
        ...seenBy({ card: name, place: to === "bottom" ? "deck" : to, ...(reversed && { reversed }), ...(seen && { seen }) }, ...sees),
        ...(to === "table" && order.slot !== undefined && { slot: order.slot }),
        ...(staysUp(card, to, order) && { up: true as const }),
    };
    // Gone in secret, a card the player knew is one of the others where it lies now.
    return table.secret === true && !sees.includes("player") ? unseenBy(put, "player") : put;
}

/** The cards with some more at the bottom of the deck, over those that lie across under it, which come out the last. */
function atBottom(cards: Card[], more: Card[]): Card[]
{
    const across = cards.filter((card) => card.place === "deck" && card.up);
    return [...without(cards, across), ...more, ...across];
}

/** Whether a card lies face up where it goes, when the move does not say: on the table as it lay, in the discards always, elsewhere never. */
function staysUp(card: Card, to: string, order: MoveOrder): boolean
{
    return isShown(to) ? order.up ?? (to === "discard" || card.up === true) : isAcross(to) && order.up === true;
}

/** Who sees the face of a card as it goes to a place: both where it lies face up, whoever holds the hand it goes to, and the master who named it. */
function witnesses(card: Card, to: string, order: MoveOrder, table: Table): Viewer[]
{
    const isNamed = isNamedUnseen(card.place) && order.cards.some((name) => table.nameOf(name) === card.card);
    return [...(staysUp(card, to, order) ? ["master", "player"] as const : []), ...(isHand(to) ? [table.viewerOf(to)] : []), ...(isNamed ? ["master"] as const : [])];
}

/**
 * Who no longer knows the cards of a hand they had seen (CRD-5): when one leaves it out of their sight, it may be any of that hand for them, and to name it,
 * or what stayed, would tell which one left.
 */
function lostSight(from: string, taken: Card[], to: string, order: MoveOrder, table: Table): Viewer | undefined
{
    if (!isHand(from)) {
        return undefined;
    }

    const other: Viewer = table.viewerOf(from) === "master" ? "player" : "master";
    return taken.every((card) => witnesses(card, to, order, table).includes(other)) ? undefined : other;
}

function seenBy(card: Card, ...viewers: Viewer[]): Card
{
    const seen = [...new Set([...(card.seen ?? []), ...viewers])];
    return seen.length === 0 ? card : { ...card, seen };
}

function unseenBy({ seen, ...card }: Card, viewer: Viewer): Card
{
    const others = (seen ?? []).filter((one) => one !== viewer);
    return others.length === 0 ? card : { ...card, seen: others };
}

/** The first cards of those of a place, as many as asked; refused when there are fewer. */
function firstOf(there: Card[], from: string, count: number): Card[]
{
    if (there.length < count) {
        throw new Error(`${count} ${count === 1 ? "card is" : "cards are"} asked of ${placeText(from)}, which has ${there.length}.`);
    }

    return there.slice(0, count);
}

function cardsIn(cards: Card[], place: string): Card[]
{
    return cards.filter((card) => card.place === place);
}

function without(cards: Card[], taken: Card[]): Card[]
{
    return cards.filter((card) => !taken.includes(card));
}

/** The number after the highest that names a slot of the table. */
function nextSlot(cards: Card[]): number
{
    return 1 + Math.max(0, ...cards.map((card) => Number(card.slot)).filter(Number.isInteger));
}

function onePlace(given: string[], name: string, usual?: string): string
{
    const place = given[0] ?? usual;

    if (place === undefined || given.length > 1) {
        throw new Error(`This move takes one place in ${name}${given.length > 1 ? `, not ${given.length}` : ""}.`);
    }

    return place;
}

/** Cards in a random order, each order as likely as any other (Fisher–Yates). */
function inRandomOrder(cards: Card[], table: Table): Card[]
{
    const order = [...cards];

    for (let last = order.length - 1; last > 0; last -= 1) {
        const other = table.random(last + 1) - 1;
        [order[last], order[other]] = [order[other], order[last]];
    }

    return order;
}
