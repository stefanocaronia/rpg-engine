// The cards of a deck as the player may see them (CRD-5, CRD-8), for their page: the deck's name and its own mark, its back, and each card by its face only once
// they have seen it.
import { createHash } from "node:crypto";
import { join } from "node:path";
import { type Card, type CardFace, type DeckKind, findDeckKind, isHand } from "../../../cards/index.ts";
import type { Context, SeenCard } from "../../../core/context.ts";
import { files } from "../../../core/store.ts";
import { hiddenImageName } from "../../../images/index.ts";
import type { Page, World } from "../../../pages/index.ts";
import { type Knowledge, knowsPage } from "../characters/knowledge.ts";
import { cardNamed, deckFolders } from "./decks.ts";
import { imageFile, ownImage, shownImage } from "./images.ts";

/** A deck by a mark of its own, which tells nothing of its page, and by its name, or its kind's while the player's character does not know it. */
export function shownDeckName(knowledge: Knowledge | undefined, page: Page, kind: DeckKind): { id: string; name: string; known: boolean; }
{
    const known = knowledge !== undefined && knowsPage(knowledge, page);
    return { id: createHash("sha256").update(page.name).digest("hex").slice(0, 12), name: known ? page.name : kind.title, known };
}

/** A card as the player may see it: its face once they have seen it, else its back alone. */
export function seenCard({ card, slot, up, reversed, seen }: Card, kind: DeckKind): SeenCard
{
    const face = cardNamed(kind, card);
    const isSeen = seen?.includes("player") === true;
    return {
        ...(isSeen && { ...(face === undefined ? { title: card } : seenFace(face, kind)), ...(reversed && { reversed }) }),
        ...(slot !== undefined && { slot }),
        ...(up && { up }),
    };
}

/** The hands that hold cards, for a player who believes the cards there: in the order their page has them, the same whatever card moves. */
export function handsSeen(cards: Card[]): string[]
{
    return [...new Set(cards.map((card) => card.place).filter(isHand))].sort();
}

/** What is on the face of a card. */
export function seenFace({ title, value, image }: CardFace, kind: DeckKind): Pick<SeenCard, "title" | "value" | "picture">
{
    return { title, ...(value !== undefined && { value }), ...(image !== undefined && { picture: kindPicture(kind, image) }) };
}

/** The back of a deck's cards, as an address among the pictures: the picture of its page, which is its back, else its kind's; none where neither has one. */
export function deckBack(root: string, context: Context, world: World, knowledge: Knowledge | undefined, page: Page, kind: DeckKind): string | undefined
{
    const isKnown = knowledge !== undefined && knowsPage(knowledge, page);
    const own = isKnown ? shownImage(root, context, world, page, (base) => knowsPage(knowledge, base)) : hiddenBack(root, context, page);
    return own === undefined ? (kind.back === undefined ? undefined : kindPicture(kind, kind.back)) : `${encodeURIComponent(own.file)}?v=${own.version}`;
}

/** The picture of a deck's page the player does not know, by a name of its bytes, as the file's own is the page's (D-420). */
function hiddenBack(root: string, context: Context, page: Page): { file: string; version: number; } | undefined
{
    const path = imageFile(root, context, ownImage(page));
    const file = path === undefined ? undefined : hiddenImageName(path);
    return path === undefined || file === undefined ? undefined : { file, version: Math.trunc(files().modified(path) ?? 0) };
}

/** The file of a picture of a kind of deck, by the kind and the picture its address names: only one its deck.yaml links. */
export function deckPictureFile(root: string, context: Context, id: string, picture: string): string | undefined
{
    const kind = findDeckKind(deckFolders(root, context), id, "en");
    return kind !== undefined && [kind.back, ...kind.cards.map((card) => card.image)].includes(picture) ? join(kind.folder, picture) : undefined;
}

function kindPicture(kind: DeckKind, picture: string): string
{
    return `deck/${kind.id}/${encodeURIComponent(picture)}?v=${Math.trunc(files().modified(join(kind.folder, picture)) ?? 0)}`;
}
