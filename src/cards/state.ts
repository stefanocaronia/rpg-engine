// Where the cards of a campaign's decks are, in cards.yaml: for each deck, by the link to its page, its cards in order (CRD-3).
import { join } from "node:path";
import { stringify } from "yaml";
import { z } from "zod";
import { files } from "../core/store.ts";
import { readYamlValues } from "../core/yaml-file.ts";
import { type Card, isPlace, places } from "./moves.ts";

/** The file of the campaign that holds where every card is. */
export const cardsFileName = "cards.yaml";

const decksSchema: z.ZodType<Record<string, Card[]>> = z.record(
    z.string(),
    z.array(z.strictObject({
        card: z.string(),
        place: z.string().refine(isPlace, `is none of ${places.join(", ")}, nor a link to who holds the card`),
        slot: z.string().optional(),
        up: z.literal(true).optional(),
        reversed: z.literal(true).optional(),
        seen: z.array(z.enum(["master", "player"])).optional(),
    })),
);

/** The decks in play, by the link to their page; none before the first is used. It throws when the file does not read. */
export function readDecks(root: string): Record<string, Card[]>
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
export function writeDecks(root: string, decks: Record<string, Card[]>): void
{
    files().write(join(root, cardsFileName), stringify(decks, { lineWidth: 0 }));
}
