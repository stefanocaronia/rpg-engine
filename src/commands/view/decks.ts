// The decks of cards as the player sees them (VIEW-16), for the dashboard: those their character knows or that were played with before them, each with its table,
// the hands, the discards and its back; every card where the player believes it is (CRD-8).
import { believed, type Card, type DeckKind, holderOf, isPile } from "../../cards/index.ts";
import type { SeenCard } from "../../core/context.ts";
import { type LogEntry, readLog } from "../../core/log.ts";
import { isPlayerCharacter, type Page, pageNamed, pagesWithNameOrAlias } from "../../pages/index.ts";
import { deckInPlay } from "../cards/play.ts";
import { deckPages } from "../shared/campaign/decks.ts";
import { deckBack, handsSeen, seenCard, seenFace, shownDeckName } from "../shared/campaign/shown-cards.ts";
import { knowsPage } from "../shared/characters/knowledge.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { knownCopy, knownInScene, shownTurn } from "./place/names.ts";
import type { PlaceSight } from "./place/shown.ts";

/** A deck as the player sees it. */
export interface ShownDeck extends LyingCards
{
    /** Its mark, by which a question names it (ASK-19). */
    id: string;
    name: string;
    /** Its page, when the character knows it: whose picture is the back. */
    page?: string;
    /** The address of its back among the pictures. */
    back?: string;
    /** How its cards lay for a moment in the last moves, in order, where some came to the table and went at once, as a trick (CRD-11). */
    passed?: LyingCards[];
    /** Its cards, for the player to have fun with them out of play, unless they are a secret; and whether they come upside down. */
    faces?: (Pick<SeenCard, "title" | "value" | "picture"> & { count: number; })[];
    reversible?: true;
}

/** Where the cards of a deck lie. */
export interface LyingCards
{
    /** How many cards it holds, and those of them the player has seen where they lie, from the top. */
    count: number;
    looked: SeenCard[];
    /** Those of them that lie face up across under it, as a trump. */
    across: SeenCard[];
    table: { slot: string; cards: SeenCard[]; }[];
    hands: ShownHand[];
    /** The cards each one won, those face up across under the others. */
    piles: ShownHand[];
    /** The discards, the top first. */
    discard: SeenCard[];
}

/** The cards someone holds or won; own for a player's character; a stranger by what is seen of them. */
export interface ShownHand
{
    who: string;
    own?: true;
    stranger?: true;
    cards: SeenCard[];
}

/** The decks the player's page shows; one whose kind does not read is left out, as validate tells it. */
export function shownDecks(sight: PlaceSight): ShownDeck[]
{
    return seenDecks(sight, readLog(sight.root)).flatMap((page) => {
        try {
            return [shownDeck(sight, page)];
        } catch {
            return [];
        }
    });
}

/** The decks the character knows, and those whose cards moved before the player, whoever has them. */
export function seenDecks({ world, knowledge }: Pick<PlaceSight, "world" | "knowledge">, log: LogEntry[]): Page[]
{
    const decks = deckPages(world);

    if (decks.length === 0) {
        return [];
    }

    // The log keeps a renamed deck by its old name, among its aliases.
    const names = new Set(log.filter((entry) => entry.type === "cards-moved" && entry.visibility === "public").map((entry) => String(entry.data.deck)));
    const played = new Set([...names].flatMap((name) => pagesWithNameOrAlias(world, name)));
    return decks.filter((page) => knowsPage(knowledge, page) || played.has(page));
}

function shownDeck(sight: PlaceSight, page: Page): ShownDeck
{
    const { root, context, world, knowledge } = sight;
    const deck = deckInPlay(root, context, world, page);
    const { kind, passed } = deck;
    const back = deckBack(root, context, knowledge, page, kind);
    const { id, name, known } = shownDeckName(knowledge, page, kind);
    return {
        id,
        name,
        ...(known && { page: page.name }),
        ...(back !== undefined && { back }),
        ...lyingCards(sight, believed(deck), kind),
        ...(passed !== undefined && { passed: passed.map((cards) => lyingCards(sight, cards, kind)) }),
        ...(!kind.sealed && { faces: kind.cards.map((face) => ({ ...seenFace(face, kind), count: face.count })) }),
        ...(kind.reversible && { reversible: true as const }),
    };
}

function lyingCards(sight: PlaceSight, cards: Card[], kind: DeckKind): LyingCards
{
    const there = (place: string): Card[] => cards.filter((card) => card.place === place);
    const shown = (some: Card[]): SeenCard[] => some.map((card) => seenCard(card, kind));
    const table = there("table");
    return {
        count: there("deck").length,
        looked: shown(there("deck").filter((card) => !card.up && card.seen?.includes("player"))),
        across: shown(there("deck").filter((card) => card.up)),
        table: [...new Set(table.map((card) => card.slot ?? ""))].map((slot) => ({ slot, cards: shown(table.filter((card) => (card.slot ?? "") === slot)) })),
        hands: handsSeen(cards).map((hand) => ({ ...holder(sight, hand), cards: shown(there(hand)) })),
        piles: [...new Set(cards.map((card) => card.place).filter(isPile))].sort().map((pile) => ({ ...holder(sight, pile), cards: shown(there(pile)) })),
        discard: shown(there("discard")),
    };
}

/** Who has a hand or a pile, as the player knows them: by name, or by what is seen of them. */
function holder(sight: PlaceSight, place: string): Omit<ShownHand, "cards">
{
    const name = holderOf(place) ?? "";
    const page = pageNamed(sight.world, name);

    if (page !== undefined && isPlayerCharacter(page)) {
        return { who: page.name, own: true };
    }

    const scene = readOpenScene(sight.root).scene ?? { with: [], copies: {} };
    const known = knownInScene(sight, scene, name) !== undefined || knownCopy(sight, scene, name) !== undefined;
    return { who: shownTurn(sight, scene, name), ...(!known && { stranger: true as const }) };
}

/** A deck in a line, for the chat. */
export function deckText({ name, count, across, table, hands, piles, discard }: ShownDeck): string
{
    const named = (cards: SeenCard[]): string => cards.map((card) => (card.title === undefined ? "a card face down" : `${card.title}${card.reversed ? " (reversed)" : ""}`)).join(", ");
    const parts = [
        `${count} in the deck${across.length === 0 ? "" : `, across under it ${named(across)}`}`,
        ...table.map(({ slot, cards }) => `${slot === "" ? "table" : slot}: ${named(cards)}`),
        ...hands.map((hand) => `${hand.who} holds ${hand.own ? named(hand.cards) : hand.cards.length}`),
        ...piles.map((pile) => `${pile.who} won ${pile.cards.length}`),
        ...(discard.length === 0 ? [] : [`${discard.length} discarded`]),
    ];
    return `${name}: ${parts.join("; ")}`;
}
