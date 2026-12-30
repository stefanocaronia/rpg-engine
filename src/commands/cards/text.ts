// What the master is told of the cards: never one they have not seen (CRD-5).
import { type Card, type DeckKind, isHand, isPile, type Moved, placeText } from "../../cards/index.ts";
import { cardNamed } from "../shared/campaign/decks.ts";

/** A move as the master may know it. */
export function moveText(move: Moved, kind: DeckKind): string
{
    const what = cardsText(move.cards, kind);
    const from = move.from === undefined ? "" : placeText(move.from);
    const to = move.to === undefined ? "" : placeText(move.to);

    switch (move.do) {
        case "shuffle":
            return `Shuffled: ${countText(move.cards.length)} in the deck.`;
        case "deal":
            return `Dealt to ${to}: ${what}.`;
        case "move":
            return `From ${from} to ${to}: ${what}.${shownText(move.cards, kind)}`;
        case "turn":
            return `Turned on ${from}: ${what}.${shownText(move.cards, kind)}`;
        case "look":
            return `Seen${move.to === undefined ? "" : ` by ${move.to.slice(2, -2)}`} from ${from}: ${what}.`;
    }
}

/** What is seen on the cards that lie face up, and what they mean, where the deck says it. */
function shownText(shown: Card[], kind: DeckKind): string
{
    const texts = shown.filter((card) => card.up).flatMap((card) => {
        const face = cardNamed(kind, card.card);
        const meaning = card.reversed ? (face?.reversed ?? face?.meaning) : face?.meaning;
        const says = [face?.look, meaning === undefined ? undefined : `meaning ${meaning}`].filter((text) => text !== undefined);
        return says.length === 0 ? [] : [`${face?.title ?? card.card}: ${says.join("; ")}.`];
    });
    return texts.length === 0 ? "" : ` ${texts.join(" ")}`;
}

/** Where every card is now, a line a place. */
export function stateLines(all: Card[], kind: DeckKind): string[]
{
    const held = [...new Set(all.map((card) => card.place))];

    const line = (place: string): string[] => {
        const there = all.filter((card) => card.place === place);
        return there.length === 0 ? [] : [`${placeText(place)}: ${place === "deck" ? deckText(there, kind) : cardsText(there, kind)}`];
    };

    return ["deck", ...held.filter(isHand), ...held.filter(isPile), "table", "discard", "away"].flatMap(line);
}

/** The deck: how many cards, and those that lie face up across under it. */
function deckText(there: Card[], kind: DeckKind): string
{
    const across = there.filter((card) => card.up);
    return `${countText(there.length)}${across.length === 0 ? "" : `, with ${cardsText(across, kind)} across under it`}`;
}

/** Cards as the master may know them: by name those they have seen, the others counted, on the table each by its slot. */
function cardsText(shown: Card[], kind: DeckKind): string
{
    const slots = [...new Set(shown.map((card) => card.slot))];
    return slots.map((slot) => {
        const there = shown.filter((card) => card.slot === slot);
        const known = there.filter((card) => card.seen?.includes("master")).map((card) => cardText(card, kind));
        const unseen = there.length - known.length;
        return `${slot === undefined ? "" : `${slot}: `}${[...known, ...(unseen === 0 ? [] : [`${countText(unseen)} you have not seen`])].join(", ")}`;
    }).join("; ");
}

function cardText(card: Card, kind: DeckKind): string
{
    const marks = [...(card.reversed ? ["reversed"] : []), ...(card.place === "table" && !card.up ? ["face down"] : []), ...(card.up && isPile(card.place) ? ["face up, across"] : [])];
    return `${cardNamed(kind, card.card)?.title ?? card.card}${marks.length === 0 ? "" : ` (${marks.join(", ")})`}`;
}

function countText(count: number): string
{
    return `${count} ${count === 1 ? "card" : "cards"}`;
}

/** What happened to cards that changed deck as items of their own, by their titles; none without cards. */
export function settledText(label: string, names: string[], kind: DeckKind): string[]
{
    return names.length === 0 ? [] : [`${label}: ${names.map((name) => cardNamed(kind, name)?.title ?? name).join(", ")}.`];
}
