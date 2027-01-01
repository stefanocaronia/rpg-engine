// Where the cards of a campaign's decks are, in cards.yaml: for each deck, by the link to its page, its cards in order (CRD-3), and, after a move made in
// secret, those the player believes (CRD-8), and what passed over the table in the last moves (CRD-11).
import { join } from "node:path";
import { stringify } from "yaml";
import { z } from "zod";
import { files } from "../core/store.ts";
import { readYamlValues } from "../core/yaml-file.ts";
import { type Card, isPlace, places } from "./moves.ts";
import type { Deck } from "./told.ts";

/** The file of the campaign that holds where every card is. */
export const cardsFileName = "cards.yaml";

const cardsSchema: z.ZodType<Card[]> = z.array(z.strictObject({
    card: z.string(),
    place: z.string().refine(isPlace, `is none of ${places.join(", ")}, nor a link to who holds the card, nor pile of that link`),
    slot: z.string().optional(),
    up: z.literal(true).optional(),
    reversed: z.literal(true).optional(),
    seen: z.array(z.enum(["master", "player"])).optional(),
}));

// A deck is the list of its cards alone while nothing was done to it in secret and nothing passed over the table.
const deckSchema: z.ZodType<Deck> = z.preprocess((deck) => (Array.isArray(deck) ? { cards: deck } : deck), z.strictObject({ cards: cardsSchema, told: cardsSchema.optional(), passed: z.array(cardsSchema).optional() }));
const decksSchema = z.record(z.string(), deckSchema);

/** The decks in play, by the link to their page; none before the first is used. It throws when the file does not read. */
export function readDecks(root: string): Record<string, Deck>
{
    const path = join(root, cardsFileName);
    const parsed = decksSchema.safeParse(files().exists(path) ? readYamlValues(path, "the decks by the link to their page, each with its cards") : {});

    if (!parsed.success) {
        const [issue] = parsed.error.issues;
        throw new Error(`${cardsFileName} cannot be read: ${issue.path.join(".")}: ${issue.message}. Fix it by hand, or load a save.`);
    }

    return parsed.data;
}

/** Writes the decks in play. */
export function writeDecks(root: string, decks: Record<string, Deck>): void
{
    const written = Object.fromEntries(Object.entries(decks).map(([link, { cards, told, passed }]) => [link, told === undefined && passed === undefined ? cards : { cards, ...(told && { told }), ...(passed && { passed }) }]));
    files().write(join(root, cardsFileName), stringify(written, { lineWidth: 0, aliasDuplicateObjects: false }));
}
