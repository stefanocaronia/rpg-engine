// The decks of cards as the player sees them (VIEW-16), for the dashboard: those their character knows or that were played with before them, each with its table,
// the hands, the discards and its back; every card where the player believes it is (CRD-8).
import { believed, type Card } from "../../cards/index.ts";
import type { SeenCard } from "../../core/context.ts";
import { type LogEntry, readLog } from "../../core/log.ts";
import { comparableText } from "../../core/text.ts";
import { isPlayerCharacter, type Page, pageNamed, pagesWithNameOrAlias, parsePageReference, playerCharacters, type World } from "../../pages/index.ts";
import { deckInPlay } from "../cards/play.ts";
import { deckPages } from "../shared/campaign/decks.ts";
import { deckBack, handsSeen, seenCard, seenFace, shownDeckName } from "../shared/campaign/shown-cards.ts";
import { knowsPage } from "../shared/characters/knowledge.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { knownCopy, knownInScene, shownTurn } from "./place/names.ts";
import type { PlaceSight } from "./place/shown.ts";

/** A deck as the player sees it. */
export interface ShownDeck
{
    /** Its mark, by which a question names it (ASK-19). */
    id: string;
    name: string;
    /** Its page, when the character knows it: whose picture is the back. */
    page?: string;
    /** The address of its back among the pictures. */
    back?: string;
    /** How many cards it holds, and those of them the player has seen where they lie, from the top. */
    count: number;
    looked: SeenCard[];
    /** The slots of the table; own where their name is of a player's character, as the tricks of Kira. */
    table: { slot: string; own?: true; cards: SeenCard[]; }[];
    hands: ShownHand[];
    /** The discards, the top first. */
    discard: SeenCard[];
    /** Its cards, for the player to have fun with them out of play, unless they are a secret; and whether they come upside down. */
    faces?: (Pick<SeenCard, "title" | "value" | "picture"> & { count: number; })[];
    reversible?: true;
}

/** The cards someone holds; own for a player's character; a stranger by what is seen of them. */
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
    const { kind } = deck;
    const cards = believed(deck);
    const there = (place: string): Card[] => cards.filter((card) => card.place === place);
    const shown = (some: Card[]): SeenCard[] => some.map((card) => seenCard(card, kind));
    const table = there("table");
    const back = deckBack(root, context, world, knowledge, page, kind);
    const { id, name, known } = shownDeckName(knowledge, page, kind);
    return {
        id,
        name,
        ...(known && { page: page.name }),
        ...(back !== undefined && { back }),
        count: there("deck").length,
        looked: shown(there("deck").filter((card) => card.seen?.includes("player"))),
        table: [...new Set(table.map((card) => card.slot ?? ""))].map((slot) => ({ slot, ...(isOfPlayer(world, slot) && { own: true as const }), cards: shown(table.filter((card) => (card.slot ?? "") === slot)) })),
        hands: handsSeen(cards).map((hand) => ({ ...holder(sight, hand), cards: shown(there(hand)) })),
        discard: shown(there("discard")),
        ...(!kind.sealed && { faces: kind.cards.map((face) => ({ ...seenFace(face, kind), count: face.count })) }),
        ...(kind.reversible && { reversible: true as const }),
    };
}

/** Whether a slot's name holds that of a player's character, whole or a word of it. */
function isOfPlayer(world: World, slot: string): boolean
{
    const words = comparableText(slot).split(/[^\p{L}\p{N}]+/u);
    return playerCharacters(world).some((page) => comparableText(page.name).split(/[^\p{L}\p{N}]+/u).some((word) => word.length > 2 && words.includes(word)));
}

/** Who holds a hand, as the player knows them: by name, or by what is seen of them. */
function holder(sight: PlaceSight, hand: string): Omit<ShownHand, "cards">
{
    const { name } = parsePageReference(hand);
    const page = pageNamed(sight.world, name);

    if (page !== undefined && isPlayerCharacter(page)) {
        return { who: page.name, own: true };
    }

    const scene = readOpenScene(sight.root).scene ?? { with: [], copies: {} };
    const known = knownInScene(sight, scene, name) !== undefined || knownCopy(sight, scene, name) !== undefined;
    return { who: shownTurn(sight, scene, name), ...(!known && { stranger: true as const }) };
}

/** A deck in a line, for the chat. */
export function deckText({ name, count, table, hands, discard }: ShownDeck): string
{
    const named = (cards: SeenCard[]): string => cards.map((card) => (card.title === undefined ? "a card face down" : `${card.title}${card.reversed ? " (reversed)" : ""}`)).join(", ");
    const parts = [
        `${count} in the deck`,
        ...table.map(({ slot, cards }) => `${slot === "" ? "table" : slot}: ${named(cards)}`),
        ...hands.map((hand) => `${hand.who} holds ${hand.own ? named(hand.cards) : hand.cards.length}`),
        ...(discard.length === 0 ? [] : [`${discard.length} discarded`]),
    ];
    return `${name}: ${parts.join("; ")}`;
}
