// What the player characters know and lived of a page of the World section, besides its text, and whom they know only by sight (VIEW-14, VIEW-15): the dashboard's
// alone, never the chat's.
import type { Context } from "../../../core/context.ts";
import type { Page, World } from "../../../pages/index.ts";
import type { Knowledge } from "../../shared/characters/knowledge.ts";
import { livedLog } from "./lived.ts";
import { type PersonKnown, personKnown } from "./person.ts";
import { type PlaceKnown, placeKnown } from "./place.ts";
import { shownStrangers, type Stranger, strangersOf } from "./strangers.ts";
import { type ThingKnown, thingKnown } from "./thing.ts";

export type { KnownDeath, KnownPart, KnownQuest, KnownScene, Learned } from "./lived.ts";
export type { PersonKnown, PersonScene } from "./person.ts";
export type { PlaceKnown, PlaceScene } from "./place.ts";
export type { Stranger } from "./strangers.ts";
export type { ThingKnown } from "./thing.ts";

/** What the player characters know of a page besides its text (VIEW-14): of a person, a place or a thing; nothing for any other page. */
export function pageKnown(root: string, context: Context, world: World, knowledge: Knowledge, page: Page): { person?: PersonKnown; place?: PlaceKnown; thing?: ThingKnown; }
{
    if (!["character", "creature", "place", "item"].includes(page.type ?? "")) {
        return {};
    }

    const lived = livedLog(root, context, world, knowledge);
    const person = personKnown(lived, page);
    const place = placeKnown(lived, page);
    const thing = thingKnown(lived, page);
    return { ...(person === undefined ? {} : { person }), ...(place === undefined ? {} : { place }), ...(thing === undefined ? {} : { thing }) };
}

/** What the player characters saw of a page they know only by sight (VIEW-15), as its stranger's id and words, the first seen; none where they know it or never saw it. */
export function seenAs(root: string, context: Context, world: World, knowledge: Knowledge, page: Page): { id: string; words: string; } | undefined
{
    const stranger = strangersOf(livedLog(root, context, world, knowledge)).find((one) => one.page.path === page.path && one.left.length > 0);
    return stranger === undefined ? undefined : { id: stranger.id, words: stranger.words };
}

/** Whom the player characters know only by sight (VIEW-15). */
export function strangersKnown(root: string, context: Context, world: World, knowledge: Knowledge): Stranger[]
{
    return shownStrangers(livedLog(root, context, world, knowledge));
}
