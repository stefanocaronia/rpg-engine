// What the player characters know and lived of a place, for the dashboard's page of it (VIEW-14, T-505): its parts, its quests, the scenes there and whom they
// met there; never who is there now.
import { isPartyMember, locate, type Page } from "../../../pages/index.ts";
import { knowsPage, textList } from "../../shared/characters/knowledge.ts";
import { shownName } from "../page.ts";
import { earliest, firstKnown, type KnownPart, knownParts, type KnownQuest, type KnownScene, type Learned, type Lived, type LoggedScene, questsNaming, scenesWith } from "./lived.ts";

/** What the player characters know of a place, besides its text (VIEW-14). */
export interface PlaceKnown
{
    /** Since when they know it: the first line that gave it them, the first scene there, or the first public move of one of them there; the earliest. */
    since?: Learned;
    /** The introduction, then the sections and the secrets they discovered, in the text's order; when, where a line says it. */
    parts: KnownPart[];
    /** The quests they know whose text as they know it names it, or that have it as their place. */
    quests: KnownQuest[];
    /** The scenes a player character was in, held there or in a place inside it, the oldest first. */
    scenes: PlaceScene[];
    /** Whom they know by name, out of the party, that a player character was with in those scenes: each with the number of the last, the latest first; never from the open scene. */
    met: { name: string; scene: number; }[];
}

/** A scene held in a place: `inside`, the place within it where it was held, as the player characters know it; left out when it is the place itself, or one they do not know. */
export type PlaceScene = KnownScene & { inside?: string; };

/** What the player characters know of a place (VIEW-14); undefined for any other page. */
export function placeKnown(lived: Lived, page: Page): PlaceKnown | undefined
{
    if (page.type !== "place") {
        return undefined;
    }

    const within = (place: Page | undefined): boolean => place !== undefined && (place === page || locate(lived.world, place).chain.includes(page));
    const scenes = lived.scenes.filter((scene) => within(scene.place) && scene.members.some((member) => lived.players.has(member)));

    // The first time the track has one of them there.
    const player = (name: string): boolean => {
        const one = lived.pageOf(name);
        return one !== undefined && lived.players.has(one);
    };

    const arrived = lived.log.findIndex((entry) => entry.type === "moved" && entry.visibility === "public" && within(lived.pageOf(entry.data.to)) && textList(entry.data.pages).some(player));
    const since = earliest(lived, [firstKnown(lived, page), scenes[0]?.index, arrived]);
    return {
        ...(since === undefined ? {} : { since }),
        parts: knownParts(lived, page),
        quests: questsNaming(lived, page).map(({ gave: _, ...quest }) => quest),
        scenes: scenes.map((scene) => {
            const inside = scene.place === page ? undefined : shownName(lived.world, lived.knowledge, scene.place?.name);
            return { ...scene.shown, ...(inside === undefined ? {} : { inside }) };
        }),
        met: metIn(lived, scenes.filter((scene) => scene.end !== undefined)),
    };
}

/** Whom the player characters know, out of the party, and were with in these scenes by the rule of a person's scenes (VIEW-14): the last of them for each, the latest first. */
function metIn(lived: Lived, scenes: LoggedScene[]): PlaceKnown["met"]
{
    const people = [...new Set(scenes.flatMap((scene) => scene.members))].filter((member) => !isPartyMember(member) && knowsPage(lived.knowledge, member));
    return people.flatMap((person) => {
        const last = scenesWith(lived, person).map((one) => one.scene).filter((scene) => scenes.includes(scene)).at(-1);
        return last === undefined ? [] : [{ name: person.name, scene: last.shown.number }];
    }).sort((one, other) => other.scene - one.scene || one.name.localeCompare(other.name));
}
