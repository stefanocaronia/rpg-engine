// A deck of the campaign in play, for the commands that move its cards: read from its page and cards.yaml, its moves made, written and logged, and told to the
// master (CRD-3–CRD-7).
import { type Card, type Deck, type DeckKind, holderOf, type Moved, type MoveOrder, pilePlace, places, placeShown, playMoves, readDecks, settled, type Table, writeDecks } from "../../cards/index.ts";
import type { Context } from "../../core/context.ts";
import { sameName } from "../../core/text.ts";
import { type Page, pageNamed, parsePageReference, type World } from "../../pages/index.ts";
import { cardNamed, cardsHeld, cardTable, deckKindOf, logMoves } from "../shared/campaign/decks.ts";
import { deckPictureNote } from "../shared/campaign/images.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { textsOf } from "../shared/inputs.ts";
import { copyName, readOpenScene } from "../shared/scene/scene.ts";
import { moveText, settledText, stateLines } from "./text.ts";

/** A move as a call gives it: its places by name, a list or one text. */
export interface GivenMove
{
    do: MoveOrder["do"];
    cards?: string | string[] | undefined;
    count?: number | undefined;
    from?: string | string[] | undefined;
    to?: string | string[] | undefined;
    slot?: string | undefined;
    up?: boolean | undefined;
}

/** A deck as it stands, its cards held to those it has now, and what its moves need. */
export interface DeckInPlay
{
    page: Page;
    kind: DeckKind;
    world: World;
    /** None before it is first used, when it is shuffled (CRD-4). */
    used: boolean;
    cards: Card[];
    /** Where the player believes them, once something was done to the deck in secret (CRD-8). */
    told?: Card[];
    /** What its last moves laid on the table and took from it again (CRD-11). */
    passed?: Card[][];
    /** The names of the cards that left it as items, and of those that came back (CRD-6). */
    gone: string[];
    back: string[];
    table: Table;
}

/** What the moves of a deck did and how it stands, as the master may know them. */
export interface DeckPlayed
{
    deck: string;
    moves: string[];
    now: string[];
    /** Whether cards lie on the table, in a hand or in the discards. */
    isOut: boolean;
    /** A word on the picture of their back, as the deck is first used. */
    picture?: string | undefined;
}

/** Reads a deck by the name of its page; it throws when it is no deck of the campaign. */
export function openDeck(root: string, context: Context, name: string): DeckInPlay
{
    const world = campaignWorld(root, context);
    return deckInPlay(root, context, world, deckPage(world, name));
}

/** Reads a deck of the campaign by its page. */
export function deckInPlay(root: string, context: Context, world: World, page: Page): DeckInPlay
{
    const kind = deckKindOf(root, context, world, page);
    const { names, items } = cardsHeld(world, page, kind);
    const kept = readDecks(root)[linkOf(page)];
    // Cards all of another kind are those of a deck that is no more, whose page changed kind or was written again: this one was never used.
    const used = kept?.cards.some((card) => names.includes(card.card)) === true;
    const table = cardTable(world, context, kind.reversible, (card) => cardNamed(kind, card)?.name ?? card);
    const told = used && kept.told !== undefined ? { told: settled(kept.told, names, items).cards } : {};
    const passed = used && kept.passed !== undefined ? { passed: kept.passed.map((cards) => settled(cards, names, items).cards) } : {};
    return { page, kind, world, used, table, ...settled(used ? kept.cards : [], names, items), ...told, ...passed };
}

/** Makes the moves of a deck, all or none, then writes and logs them, in `secret` kept from the player; the first time, it is shuffled before them. */
export function playDeck(root: string, context: Context, deck: DeckInPlay, orders: MoveOrder[], secret?: boolean): DeckPlayed
{
    const { page, kind, used, gone, back, table } = deck;
    const first = playMoves(deck, !used && orders[0]?.do !== "shuffle" ? [{ do: "shuffle", cards: [], from: [], to: [] }] : [], table, secret);
    const asked = made(first.deck, orders, table, secret);
    const moved = [...first.moved, ...asked.moved];

    if (moved.length + gone.length + back.length > 0) {
        writeDecks(root, { ...readDecks(root), [linkOf(page)]: asked.deck });
    }

    if (moved.length > 0) {
        logMoves(root, context, page.name, moved, secret);
    }

    const settling = used ? [...settledText("Out of the deck", gone, kind), ...settledText("Back at the bottom of the deck", back, kind)] : [];
    const isOut = asked.deck.cards.some((card) => card.place !== "deck" && card.place !== "away");
    return { deck: `${page.name} (${kind.title})`, moves: [...settling, ...moved.map((move) => moveText(move, kind))], now: stateLines(asked.deck.cards, kind), isOut, ...(used ? {} : { picture: deckPictureNote(root, page) }) };
}

// The player's page draws this, not the story: a master who only tells that the cards are gathered up leaves them on the table.
const stays = "The player sees the cards lie there until you move them: when you tell of one taken, put back or gathered up, move it with cards first.";

/** What the moves did, then where every card is, as the master reads them. */
export function playedText({ deck, moves, now, isOut, picture }: DeckPlayed): string
{
    return [...moves, ...(moves.length === 0 ? [] : [""]), `${deck} now:`, ...now.map((line) => `- ${line}`), ...(isOut ? [stays] : []), ...(picture === undefined ? [] : [picture])].join("\n");
}

/** The moves as the engine makes them, their places read among the hands of the campaign and of the open scene. */
export function readMoves(root: string, deck: DeckInPlay, moves: GivenMove[]): MoveOrder[]
{
    const placeOf = placeReader(root, deck.world, deck.cards.map((card) => card.place));
    return moves.map((move) => orderOf(move, placeOf));
}

/** Shows the player a place of a deck as it truly is, as they pick a card from it: what was done there in secret comes to light. */
export function showPlace(root: string, deck: DeckInPlay, place: string): DeckInPlay
{
    if (deck.told === undefined) {
        return deck;
    }

    const { told: _told, ...rest } = deck;
    const shown = placeShown(deck, place);
    writeDecks(root, { ...readDecks(root), [linkOf(deck.page)]: shown });
    return { ...rest, ...shown };
}

function linkOf(page: Page): string
{
    return `[[${page.name}]]`;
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
function made(before: Deck, orders: MoveOrder[], table: Table, secret: boolean | undefined): { deck: Deck; moved: Moved[]; }
{
    try {
        return playMoves(before, orders, table, secret);
    } catch (error) {
        throw new Error(`${error instanceof Error ? error.message : String(error)} Nothing changed: no move of this call was made.`);
    }
}

function orderOf(move: GivenMove, placeOf: (name: string, side: "from" | "to") => string): MoveOrder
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
 * Reads a place as a move names it: one of the fixed ones, the hand of a character or of a copy in the open scene, as the link to it, or their pile, as "pile of
 * Kira"; cards are taken from any hand or pile that `held` them, of someone gone from the campaign too.
 */
function placeReader(root: string, world: World, held: string[]): (name: string, side: "from" | "to") => string
{
    const { scene } = readOpenScene(root);

    return (given, side) => {
        const [, piled] = /^\s*pile of\s+(.+)$/i.exec(given) ?? /^\s*(.+)['’]s pile\s*$/i.exec(given) ?? [];
        const name = parsePageReference(piled ?? given).name;
        const fixed = given.includes("[[") || piled !== undefined ? undefined : sameName([...places, "bottom", "all"], name);

        if (fixed !== undefined) {
            return fixed;
        }

        const gone = side === "from" ? sameName(held.flatMap((place) => holderOf(place) ?? []), name) : undefined;
        const holder = copyName(world, scene, name) ?? characterNamed(world, name)?.name ?? gone;

        if (holder === undefined) {
            throw new Error(
                `${name} is no place for a card: give ${places.join(", ")}, bottom, the name of a character or of a copy in the open scene for their hand, or pile of that name for the cards they won. Nothing changed.`,
            );
        }

        return piled === undefined ? `[[${holder}]]` : pilePlace(`[[${holder}]]`);
    };
}

function characterNamed(world: World, name: string): Page | undefined
{
    const page = pageNamed(world, name);
    return page?.type === "character" ? page : undefined;
}
