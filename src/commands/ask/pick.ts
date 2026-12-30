import { z } from "zod";
import { type Card, cardsToPick, fromOf, isDeck, isHand, makeMoves, type MoveOrder, placeText } from "../../cards/index.ts";
import type { CardsAsked, Context } from "../../core/context.ts";
import { livingPlayers } from "../../pages/index.ts";
import { type DeckInPlay, openDeck, playDeck, playedText, readMoves } from "../cards/play.ts";
import { isSaid, logAnswer, said } from "../shared/asking/buttons.ts";
import { playerCharacter } from "../shared/asking/characters.ts";
import type { AskResult } from "../shared/asking/types.ts";
import type { buttonWords } from "../shared/asking/words.ts";
import { cardNamed } from "../shared/campaign/decks.ts";
import { knowsPage, playerKnowledge } from "../shared/characters/knowledge.ts";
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

/**
 * The cards of a deck the player picks for a move (ASK-19): only the page can show them; those touched move as cards moves them, and the master hears of them only
 * what they may see. Refused before the player is asked when the move cannot be made.
 */
export async function cardsPicked(root: string, context: Context, question: string, pick: CardsPick, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
{
    const { deck, who, order, there, most } = shuffledOffer(root, context, pick, given);
    const from = fromOf(order);
    const shown: CardsAsked = { ...shownPlace(root, deck, from, who), least: pick.most === undefined ? most : 0, most, cards: there.map((card) => faceFor(card, deck)) };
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
    const picked = chosen.cards.map((at, index) => now.there[isDeck(from) ? index : at]);
    return { kind: "picked", text: `The player made their choice.\n${playedText(playDeck(root, { ...context, actor: "player" }, now.deck, [{ ...now.order, picked }]))}` };
}

/** What the player picks from: the deck, who picks, the move their cards will make, those cards, and how many at most. */
interface Offer
{
    deck: DeckInPlay;
    who: string;
    order: MoveOrder;
    there: Card[];
    most: number;
}

/** The offer of a deck, which a first use shuffles once the move is known to be one that can be made (CRD-4). */
function shuffledOffer(root: string, context: Context, pick: CardsPick, given: string | undefined): Offer
{
    const offer = offered(root, openDeck(root, context, pick.deck), pick, given);

    if (offer.deck.used) {
        return offer;
    }

    playDeck(root, context, offer.deck, []);
    return offered(root, openDeck(root, context, pick.deck), pick, given);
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

    const there = cardsToPick(deck.cards, order, deck.table);
    const least = pick.count ?? 1;

    if (there.length < least) {
        throw new Error(`The player would pick ${least} of ${there.length} cards from ${placeText(from)}. Nothing was asked.`);
    }

    makeMoves(deck.cards, [{ ...order, picked: [there[0]] }], deck.table);
    const most = Math.min(pick.most ?? least, there.length);
    return { deck, who, order, there: isDeck(from) ? there.slice(0, most) : there, most };
}

/** The living player's character whose hand the move names, when it names one alone. */
function handHolder({ world }: DeckInPlay, { from, to }: MoveOrder): string | undefined
{
    const holders = livingPlayers(world).filter((page) => [...from, ...to].includes(`[[${page.name}]]`));
    return holders.length === 1 ? holders[0].name : undefined;
}

/** The deck and the place as the player may know them: never the name of a deck or of someone the player has not learned (VIEW-4). */
function shownPlace(root: string, { world, page, kind }: DeckInPlay, from: string, who: string): Pick<CardsAsked, "deck" | "from">
{
    const knowledge = playerKnowledge(root, world, who);
    return {
        deck: knowledge !== undefined && knowsPage(knowledge, page) ? page.name : kind.title,
        from: !isHand(from) ? from : from === `[[${who}]]` ? "hand" : "other hand",
    };
}

/** A card as the player may know it: named only once they have seen it (CRD-5). */
function faceFor({ card, slot, up, reversed, seen }: Card, { kind }: DeckInPlay): CardsAsked["cards"][number]
{
    return {
        ...(seen?.includes("player") && { title: cardNamed(kind, card)?.title ?? card, ...(reversed && { reversed }) }),
        ...(slot !== undefined && { slot }),
        ...(up && { up }),
    };
}
