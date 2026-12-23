// What the player characters know and lived of someone outside them, for the dashboard's page of that person (VIEW-14, T-505): never where they are now, a field
// of their page, nor what the master writes of them unrevealed.
import { objectOf } from "../../../core/objects.ts";
import { hidesSections, isPartyMember, isPlayerCharacter, locate, type Page } from "../../../pages/index.ts";
import { knowsPage } from "../../shared/characters/knowledge.ts";
import { deathIn, earliest, firstKnown, type KnownDeath, type KnownPart, knownParts, type KnownQuest, type KnownScene, type Learned, type Lived, questsNaming, scenesWith, writtenSet } from "./lived.ts";
import { strangersOf } from "./strangers.ts";

/** What the player characters know of someone outside them, besides the page's text (VIEW-14): only what the log, the book and the pages hold. */
export interface PersonKnown
{
    /** Since when they know them: the first line that gave them the page, the first scene together, or for a companion joining; the earliest. */
    since?: Learned;
    /** A companion: since when they are of the party. */
    joined?: Learned;
    /** Their death: lived in a scene with a player character, or learned later (REV-2). */
    death?: KnownDeath;
    /** The introduction, without a name, then each section and secret they read, in the page's order, each with when they learned it. */
    parts: KnownPart[];
    /** The quests they know that this one gave, or whose text as they know it names them: open first. */
    quests: (KnownQuest & { gave: boolean; })[];
    /** The scenes a player character was in with them, the oldest first: the first is where they met, the last the last time. */
    scenes: PersonScene[];
    /** What the party holds that a public move took from them, with the date of the last such move. */
    fromThem: { name: string; date?: string; }[];
    /** The opaque names of the strangers they were before a scene gave them their name (VIEW-15), for the notes written then. */
    strangers?: string[];
}

/** A scene a player character was in with someone: in one they were only seen in (D-416), the words the player had for them then. */
export type PersonScene = KnownScene & { seenAs?: string; };

/** What the player characters know of a person (VIEW-14): a character not one of them, or a creature that keeps its sections (VIEW-3); undefined for any other page. */
export function personKnown(lived: Lived, page: Page): PersonKnown | undefined
{
    if (!((page.type === "character" && !isPlayerCharacter(page)) || hidesSections(lived.world, page))) {
        return undefined;
    }

    const scenes = scenesWith(lived, page);
    const joinedAt = page.fields.role === "companion" && isPartyMember(page) ? lived.log.findLastIndex((entry) => writtenSet(lived, entry, page, "role") === "companion") : -1;
    const joined = joinedAt < 0 ? undefined : lived.learnedAt(joinedAt);
    // A companion is known at the latest since joining.
    const since = earliest(lived, [firstKnown(lived, page), scenes[0]?.scene.index, joinedAt]);
    const death = deathIn(lived, page, scenes.map((one) => one.scene));
    const strangers = strangersOf(lived).filter((stranger) => stranger.page === page && stranger.named).map((stranger) => stranger.id);
    return {
        ...(since === undefined ? {} : { since }),
        ...(joined === undefined ? {} : { joined }),
        ...(death === undefined ? {} : { death }),
        parts: knownParts(lived, page),
        quests: questsNaming(lived, page),
        scenes: scenes.map((one) => ({ ...one.scene.shown, ...(one.seenAs === undefined ? {} : { seenAs: one.seenAs }) })),
        fromThem: takenFrom(lived, page),
        ...(strangers.length === 0 ? {} : { strangers }),
    };
}

/** What the party holds now that a public move took from the person, each with the date of the last such move, by name. */
function takenFrom(lived: Lived, page: Page): PersonKnown["fromThem"]
{
    const taken = new Map<Page, string | undefined>();

    for (const entry of lived.log) {
        const from = entry.type === "moved" && entry.visibility === "public" ? objectOf(entry.data.from) : {};

        for (const [name, holder] of Object.entries(from)) {
            const thing = lived.pageOf(name);

            if (thing !== undefined && thing !== page && lived.pageOf(holder) === page) {
                taken.set(thing, entry.date);
            }
        }
    }

    return [...taken].filter(([thing]) => knowsPage(lived.knowledge, thing) && locate(lived.world, thing).chain.some(isPartyMember))
        .map(([thing, date]) => ({ name: thing.name, ...(date === undefined ? {} : { date }) }))
        .sort((one, other) => one.name.localeCompare(other.name));
}
