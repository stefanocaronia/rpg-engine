// What the player characters know and lived of a thing, for the dashboard's page of it (VIEW-14, T-505): its parts, its quests, who of the party holds it and its
// public moves; never where it is when out of the party, but what those moves said.
import { objectOf } from "../../../core/objects.ts";
import { isCountedItem, isPartyMember, locate, type Page } from "../../../pages/index.ts";
import { shownName } from "../page.ts";
import { earliest, firstKnown, type KnownPart, knownParts, type KnownQuest, type Learned, type Lived, questsNaming } from "./lived.ts";

/** What the player characters know of a thing, besides its text (VIEW-14). */
export interface ThingKnown
{
    /** Since when they know it: the first line that gave it them, or its first public move; the earliest. */
    since?: Learned;
    /** The introduction, then the sections and the secrets they discovered, in the text's order; when, where a line says it. */
    parts: KnownPart[];
    /** The quests they know whose text as they know it names it. */
    quests: KnownQuest[];
    /** Who of the party holds it now, and since the last public move that brought it into the party from out of it. */
    held?: { by: string; since?: Learned; };
    /** Its public moves, the oldest first: from where and to where, as they know the places, left out when they do not; none for a kind of stack, which is nowhere (STK-3). */
    moves: { date?: string; from?: string; to?: string; }[];
}

/** What the player characters know of a thing (VIEW-14); undefined for any other page. */
export function thingKnown(lived: Lived, page: Page): ThingKnown | undefined
{
    if (page.type !== "item") {
        return undefined;
    }

    const kind = isCountedItem(lived.world, page);
    const named = (name: unknown): string | undefined => shownName(lived.world, lived.knowledge, name);
    // Its public moves, with where each took it from, by the name its line keeps it under.
    const moves = kind ? [] : lived.log.flatMap((entry, index) => {
        const from = entry.type === "moved" && entry.visibility === "public" ? Object.entries(objectOf(entry.data.from)).find(([name]) => lived.pageOf(name) === page) : undefined;
        return from === undefined ? [] : [{ index, date: entry.date, from: from[1], to: entry.data.to }];
    });
    const holder = kind ? undefined : locate(lived.world, page).chain.find(isPartyMember);

    // Of the party: a member, or what one of them holds now.
    const inParty = (name: unknown): boolean => {
        const one = lived.pageOf(name);
        return one !== undefined && (isPartyMember(one) || locate(lived.world, one).chain.some(isPartyMember));
    };

    const brought = holder === undefined ? undefined : moves.findLast((move) => inParty(move.to) && !inParty(move.from));
    const broughtAt = brought === undefined ? undefined : lived.learnedAt(brought.index);
    const since = earliest(lived, [firstKnown(lived, page), moves[0]?.index]);
    return {
        ...(since === undefined ? {} : { since }),
        parts: knownParts(lived, page),
        quests: questsNaming(lived, page).map(({ gave: _, ...quest }) => quest),
        ...(holder === undefined ? {} : { held: { by: holder.name, ...(broughtAt === undefined ? {} : { since: broughtAt }) } }),
        moves: moves.map((move) => {
            const [from, to] = [named(move.from), named(move.to)];
            return { ...(move.date === undefined ? {} : { date: move.date }), ...(from === undefined ? {} : { from }), ...(to === undefined ? {} : { to }) };
        }),
    };
}
