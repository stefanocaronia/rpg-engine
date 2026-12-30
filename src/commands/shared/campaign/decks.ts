// The decks of cards of a campaign as its pages hold them (CRD-1, CRD-2, CRD-6): the items that are a deck, their kind, the cards that are items of their own, and
// the log of their moves.
import { readTextSetting } from "../../../campaign/index.ts";
import {
    believed,
    type CardFace,
    type CardItem,
    type DeckKind,
    deckKindIds,
    deckKindProblems,
    findDeckKind,
    holderOf,
    isPile,
    type Moved,
    pilePlace,
    placeShown,
    playMoves,
    readDecks,
    type Table,
    type Viewer,
    writeDecks,
} from "../../../cards/index.ts";
import { type Context, engineFolder } from "../../../core/context.ts";
import { appendLogEntry } from "../../../core/log.ts";
import type { Problem } from "../../../core/problem.ts";
import { comparableText } from "../../../core/text.ts";
import { inheritedFields, isPlayerCharacter, locate, type Page, pageNamed, parsePageReference, type World } from "../../../pages/index.ts";
import { systemContentFolders } from "../../../systems/index.ts";
import { campaignExtensions } from "../packages/extensions.ts";
import { copyName, readOpenScene } from "../scene/scene.ts";
import { newDatedLogEntry } from "../time/time.ts";
import { campaignSystem } from "./world.ts";

/** The folders whose decks folder may hold a kind of deck, the nearest first: the campaign's, its extensions', its game system's, the engine's. */
export function deckFolders(root: string, context: Context): string[]
{
    const system = campaignSystem(root, context);
    return [root, ...campaignExtensions(root, context).extensions.map((extension) => extension.folder), ...(system === undefined ? [] : systemContentFolders(system).toReversed()), engineFolder];
}

/** The items of the campaign that are a deck. */
export function deckPages(world: World): Page[]
{
    return world.pages.filter((page) => isDeck(world, page));
}

/** The kind of a deck's page, in the campaign's language; it throws when the page is no deck or its kind is not there or does not read. */
export function deckKindOf(root: string, context: Context, world: World, page: Page): DeckKind
{
    if (page.system !== undefined && page.fields.deck !== undefined) {
        throw new Error(`${page.name} is a page of the game system, the same for every deck of its kind: write the campaign's own, an item with a name of its own, such as whose it is, and item set to [[${page.name}]], and use that.`);
    }

    if (!isDeck(world, page)) {
        throw new Error(`${page.name} is not a deck of cards of the campaign: an item is one with deck set to a kind of deck, which cards alone lists.`);
    }

    const id = String(inheritedFields(world, page).deck);
    const folders = deckFolders(root, context);
    const kind = findDeckKind(folders, id, readTextSetting(root, "language") ?? "en");

    if (kind === undefined) {
        throw new Error(`${page.name} is a deck of the kind ${id}, which is in no decks folder: set its deck to ${deckKindIds(folders).join(", ") || "one put in the campaign's decks folder"}.`);
    }

    return kind;
}

/** A card of a deck by its name, as the deck writes it or in the campaign's language. */
export function cardNamed(kind: DeckKind, name: string): CardFace | undefined
{
    const wanted = comparableText(name.trim());
    return kind.cards.find((card) => comparableText(card.name) === wanted || comparableText(card.title) === wanted);
}

/** The names of the cards a deck holds, a name for each copy, and those of its kind that are items of their own out of it, with whose hands they are in (CRD-6). */
export function cardsHeld(world: World, page: Page, kind: DeckKind): { names: string[]; items: CardItem[]; }
{
    const names = kind.cards.flatMap((card) => Array.from({ length: card.count }, () => card.name));
    const items = cardPages(world).filter((item) => deckOfCard(world, item) === page).flatMap((item) => {
        const { chain } = locate(world, item);
        return chain.includes(page) ? [] : [{ item, hands: chain.map((holder) => `[[${holder.name}]]`) }];
    });

    return {
        items: items.map(({ item, hands }) => {
            const card = String(inheritedFields(world, item).card);
            const known = cardNamed(kind, card);
            const at = known === undefined ? -1 : names.indexOf(known.name);

            if (known === undefined || at === -1) {
                throw new Error(`${item.name} is the card ${card} of ${page.name}, which has ${known === undefined ? "none by that name" : "no copy left"}: fix the card field of its item.`);
            }

            names.splice(at, 1);
            return { card: known.name, hands };
        }),
        names,
    };
}

/** What the moves of a deck's cards need to know of the game, its cards named as `nameOf` does. */
export function cardTable(world: World, context: Context, reversible: boolean, nameOf: (name: string) => string): Table
{
    return { random: (sides) => context.random(sides), reversible, viewerOf: (hand) => viewerOf(world, hand), nameOf };
}

/** Logs the moves of a deck's cards (CRD-7): in a public line what the player saw of them, or, for a cheat's, in a hidden one what the master did. */
export function logMoves(root: string, context: Context, deck: string, moved: Moved[], secret = false): void
{
    const [visibility, viewer] = secret ? ["hidden", "master"] as const : ["public", "player"] as const;
    appendLogEntry(root, newDatedLogEntry(root, context, "cards-moved", visibility, { deck, moves: moved.map((move) => loggedMove(move, viewer)) }));
}

/** The cards that copies gone out of the scene held or won lie face down in the discards (CRD-3), as no one has them any more; what the master hears of it. */
export function discardHands(root: string, context: Context, world: World, copies: string[]): string[]
{
    const hands = copies.flatMap((copy) => [`[[${copy}]]`, pilePlace(`[[${copy}]]`)]);
    const decks = decksInPlay(root);
    const left = Object.entries(decks).filter(([, deck]) => [...deck.cards, ...believed(deck)].some((card) => hands.includes(card.place))).map(([link, held]) => {
        // As they go, the player sees what they truly held (CRD-8).
        const shown = hands.reduce(placeShown, held);
        const holding = hands.filter((hand) => shown.cards.some((card) => card.place === hand));
        return { link, holding, ...playMoves(shown, holding.map((hand) => ({ do: "move", cards: [], from: [hand], to: ["discard"], up: false })), cardTable(world, context, false, (name) => name)) };
    });

    if (left.length > 0) {
        writeDecks(root, { ...decks, ...Object.fromEntries(left.map(({ link, deck }) => [link, deck])) });
    }

    return left.filter(({ holding }) => holding.length > 0).map(({ link, holding, moved }) => {
        const deck = parsePageReference(link).name;
        logMoves(root, context, deck, moved);
        return `The cards of ${deck} that ${[...new Set(holding.map(holderOf))].join(", ")} held are in its discards.`;
    });
}

/** The decks and cards that do not read: the campaign's own kinds, a deck whose kind is not there, a card without its deck or that its deck lacks, cards.yaml, a hand of no one. */
export function deckProblems(root: string, world: World, context: Context): Problem[]
{
    const kinds = deckKindProblems(root).map((message) => ({ message }));
    const decks = deckPages(world).flatMap((page) => problemsOf(() => cardsHeld(world, page, deckKindOf(root, context, world, page)), page.path));
    const loose = cardPages(world).filter((item) => deckOfCard(world, item) === undefined).map((item) => ({
        path: item.path,
        message: `${item.name} is a card of no deck of the campaign, so no deck is without it: set its deck to the link to its deck's page.`,
    }));
    return [...kinds, ...decks, ...loose, ...problemsOf(() => readDecks(root)), ...handsOfNoOne(root, world)];
}

/** A move as the log keeps it, with the names of the cards the reader of that line has seen alone (CRD-7). */
function loggedMove({ cards, ...move }: Moved, viewer: Viewer): Record<string, unknown>
{
    const seen = cards.filter((card) => card.seen?.includes(viewer)).map(({ card, slot, up, reversed }) => ({ card, ...(slot && { slot }), ...(up && { up }), ...(reversed && { reversed }) }));
    return { ...move, count: cards.length, ...(seen.length > 0 && { cards: seen }) };
}

function handsOfNoOne(root: string, world: World): Problem[]
{
    const { scene } = readOpenScene(root);
    return Object.entries(decksInPlay(root)).flatMap(([link, deck]) => {
        const held = [...new Set([...deck.cards, ...believed(deck)].map((card) => card.place))].flatMap((place) => {
            const name = holderOf(place);
            return name === undefined ? [] : [{ name, from: isPile(place) ? `pile of ${name}` : name }];
        });
        return held.filter(({ name }) => copyName(world, scene, name) === undefined && pageNamed(world, name) === undefined).map(({ name, from }) => ({
            path: "cards.yaml",
            message: `${name} ${from === name ? "holds" : "won"} cards of ${parsePageReference(link).name} and is no longer in the campaign.`,
            fix: `move them with cards, from ${from} to discard`,
        }));
    });
}

/** The decks in play, none when cards.yaml does not read: validate says so, and a scene closes all the same. */
function decksInPlay(root: string): ReturnType<typeof readDecks>
{
    try {
        return readDecks(root);
    } catch {
        return {};
    }
}

function viewerOf(world: World, hand: string): Viewer
{
    const holder = pageNamed(world, parsePageReference(hand).name);
    return holder !== undefined && isPlayerCharacter(holder) ? "player" : "master";
}

/** Whether a page is a deck of cards of the campaign, not one of its cards. */
export function isDeck(world: World, page: Page): boolean
{
    if (page.system !== undefined || page.type !== "item") {
        return false;
    }

    const { deck, card } = inheritedFields(world, page);
    return deck !== undefined && card === undefined;
}

/** The items that are a card of a deck. */
function cardPages(world: World): Page[]
{
    return world.pages.filter((page) => page.system === undefined && page.type === "item" && inheritedFields(world, page).card !== undefined);
}

/** The deck a card that is an item belongs to; undefined when its deck field links none. */
function deckOfCard(world: World, item: Page): Page | undefined
{
    const deck = pageNamed(world, parsePageReference(String(inheritedFields(world, item).deck)).name);
    return deck !== undefined && isDeck(world, deck) ? deck : undefined;
}

function problemsOf(read: () => unknown, path?: string): Problem[]
{
    try {
        read();
        return [];
    } catch (error) {
        return [{ ...(path === undefined ? {} : { path }), message: error instanceof Error ? error.message : String(error) }];
    }
}
