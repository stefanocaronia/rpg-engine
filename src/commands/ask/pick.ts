import { z } from "zod";
import { believed, type Card, cardsToPick, fromOf, holderOf, isFromDeck, isHand, isPile, makeMoves, type MoveOrder, placeText } from "../../cards/index.ts";
import type { CardsAsked, Context } from "../../core/context.ts";
import { livingPlayers } from "../../pages/index.ts";
import { type DeckInPlay, openDeck, playDeck, playedText, readMoves, showPlace } from "../cards/play.ts";
import { isSaid, logAnswer, said } from "../shared/asking/buttons.ts";
import { playerCharacter } from "../shared/asking/characters.ts";
import type { AskResult } from "../shared/asking/types.ts";
import type { buttonWords } from "../shared/asking/words.ts";
import { deckBack, handsSeen, seenCard, shownDeckName } from "../shared/campaign/shown-cards.ts";
import { playerKnowledge } from "../shared/characters/knowledge.ts";
import { countOf, textList } from "../shared/inputs.ts";

/** A move of cards whose cards the player picks. */
export const pickInput = z.strictObject({
    deck: z.string(),
    do: z.enum(["move", "turn", "look"]).default("move"),
    from: z.string().optional(),
    among: textList.optional(),
    to: z.string().optional(),
    count: countOf.optional(),
    most: countOf.optional(),
    slot: z.string().trim().min(1).optional(),
    up: z.boolean().optional(),
});

type CardsPick = z.infer<typeof pickInput>;

// A card at a time, a long telling after each is what makes a game drag: the player waits for the next card, not for a page to read.
const pace = "In a game, cards go as fast as at a table: move what follows, then tell it in one short sentence, who played what and who takes it, with the points where the players count them. "
    + "A face, a word or the room comes in only where the game turns, a few times in a game, never after each card.";

/**
 * The cards of a deck the player picks for a move (ASK-19): only the page can show them; those touched move as cards moves them, and the master hears of them only
 * what they may see. Refused before the player is asked when the move cannot be made.
 */
export async function cardsPicked(root: string, context: Context, question: string, pick: CardsPick, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
{
    const { who, order, there, most, picture, ...offer } = shuffledOffer(root, context, pick, given);
    const from = fromOf(order);
    // Who picks from a place looks at it: what was done there in secret comes to light, and the page draws what is asked.
    const deck = context.page?.chooseCards === undefined || isFromDeck(from) ? offer.deck : showPlace(root, offer.deck, from);
    const shown: CardsAsked = {
        ...shownPlace(root, context, deck, from, who),
        ...(order.to.includes("table") && { toTable: true as const }),
        least: pick.most === undefined ? most : 0,
        most,
        cards: there.map((card) => pickable(card, deck)),
    };
    const asked = `${question} (${shown.least < most ? "up to " : ""}${most} ${most === 1 ? "card" : "cards"} from ${placeText(from)}; then make the move with cards)`;
    const chosen = context.page?.chooseCards === undefined ? "absent" : await context.page.chooseCards(question, words.cards, words.change, who, shown, context.signal);

    // A call the user stopped logs nothing (ASK-9).
    if (chosen === "absent" || context.signal?.aborted === true) {
        return { kind: chosen === "absent" ? "absent" : "unanswered", asked };
    }

    if (isSaid(chosen)) {
        return said(root, context, question, [words.change], chosen);
    }

    if (chosen === undefined || chosen === 0) {
        logAnswer(root, context, question, [words.change], chosen === 0 ? words.change : undefined);
        return chosen === 0 ? { kind: "no cards" } : { kind: "unanswered", asked };
    }

    const now = sameOffer(root, context, pick, who, there);

    if (now === undefined) {
        throw new Error("The cards, or who has them, changed while the player chose: nothing moved. Ask again, and stop.");
    }

    // How many, never which: the answer is the master's to read.
    logAnswer(root, context, question, [words.change], `${words.cards}: ${chosen.cards.length}`);

    if (chosen.cards.length === 0) {
        return { kind: "picked", text: "The player took no card." };
    }

    // From the deck the player only says how many: its first cards come out.
    const picked = chosen.cards.map((at, index) => now.there[isFromDeck(from) ? index : at]);
    const played = playDeck(root, { ...context, actor: "player" }, now.deck, [{ ...now.order, picked }]);
    return { kind: "picked", text: ["The player made their choice.", playedText({ ...played, picture }), ...(isHand(from) ? [pace] : [])].join("\n") };
}

/** What the player picks from: the deck, who picks, the move their cards will make, those cards, and how many at most. */
interface Offer
{
    deck: DeckInPlay;
    who: string;
    order: MoveOrder;
    there: Card[];
    most: number;
    /** What the master hears of the deck's back, as the offer first uses it. */
    picture?: string | undefined;
}

/** The offer of a deck, which a first use shuffles once the move is known to be one that can be made (CRD-4). */
function shuffledOffer(root: string, context: Context, pick: CardsPick, given: string | undefined): Offer
{
    const offer = offered(root, openDeck(root, context, pick.deck), pick, given);

    if (offer.deck.used) {
        return offer;
    }

    const { picture } = playDeck(root, context, offer.deck, []);
    return { ...offered(root, openDeck(root, context, pick.deck), pick, given), picture };
}

/** The offer as it is now, when the cards the player picked from are still those: a place among others would be another card's. */
function sameOffer(root: string, context: Context, pick: CardsPick, who: string, there: Card[]): Offer | undefined
{
    try {
        const now = offered(root, openDeck(root, context, pick.deck), pick, who);
        return JSON.stringify(now.there) === JSON.stringify(there) ? now : undefined;
    } catch {
        return undefined;
    }
}

/** Reads what the player picks from, trying the move on the first card, so that one refused asks nothing. */
function offered(root: string, deck: DeckInPlay, pick: CardsPick, given: string | undefined): Offer
{
    if (pick.count !== undefined && pick.most !== undefined) {
        throw new Error("Give count or most, not both: count is how many cards the player picks, most lets them pick fewer, none too.");
    }

    const [read] = readMoves(root, deck, [{ do: pick.do, cards: pick.among, from: pick.from, to: pick.to, slot: pick.slot, up: pick.up }]);
    const who = playerCharacter(deck.world, given ?? handHolder(deck, read));
    // Whoever picks a card to look at sees it.
    const order = read.do === "look" && read.to.length === 0 ? { ...read, to: [`[[${who}]]`] } : read;
    const from = fromOf(order);

    // A card named elsewhere, as in the player's hand, would be one the master knows.
    if (order.cards.length > 0 && from !== "table") {
        throw new Error(`among names slots of the table, not cards of ${placeText(from)}: leave it out, and the player picks among all there are.`);
    }

    if (from === "away") {
        throw new Error("The cards put away are out of play, none for the player to pick: move one back with cards first.");
    }

    const there = cardsToPick(deck.cards, order, deck.table);
    const least = pick.count ?? 1;

    if (there.length < least) {
        throw new Error(`The player would pick ${least} of ${there.length} cards from ${placeText(from)}. Nothing was asked.`);
    }

    makeMoves(deck.cards, [{ ...order, picked: [there[0]] }], deck.table);
    const most = Math.min(pick.most ?? least, there.length);
    return { deck, who, order, there: isFromDeck(from) ? there.slice(0, most) : there, most };
}

/** The living player's character whose hand or pile the move names, when it names one alone. */
function handHolder({ world }: DeckInPlay, { from, to }: MoveOrder): string | undefined
{
    const holders = livingPlayers(world).filter((page) => [...from, ...to].some((place) => holderOf(place) === page.name));
    return holders.length === 1 ? holders[0].name : undefined;
}

/** The deck and the place as the player may know them: never the name of a deck or of someone the player has not learned (VIEW-4). */
function shownPlace(root: string, context: Context, deck: DeckInPlay, from: string, who: string): Pick<CardsAsked, "id" | "deck" | "back" | "from" | "hand">
{
    const { world, page, kind } = deck;
    const knowledge = playerKnowledge(root, world, who);
    const { id, name } = shownDeckName(knowledge, page, kind);
    const back = deckBack(root, context, knowledge, page, kind);
    const shown = { id, deck: name, ...(back !== undefined && { back }) };
    return isHand(from) ? { ...shown, from: from === `[[${who}]]` ? "hand" : "other hand", hand: handsSeen(believed(deck)).indexOf(from) } : { ...shown, from: isPile(from) ? "pile" : from };
}

/** A card the player may pick, on the table with its place among those of its slot, where they touch it. */
function pickable(card: Card, { cards, kind }: DeckInPlay): CardsAsked["cards"][number]
{
    const at = card.place === "table" ? cards.filter((other) => other.place === "table" && other.slot === card.slot).indexOf(card) : -1;
    return { ...seenCard(card, kind), ...(at !== -1 && { at }) };
}
