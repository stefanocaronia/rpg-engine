// Whom the player characters know only by sight (VIEW-15, T-505): someone seen in a scene with a player character by what was seen of them (D-416), for the
// scenes that do not count for their page; one for each page and words, under an opaque name that never comes from the page's.
import { comparableText } from "../../../core/text.ts";
import { isPartyMember, type Page } from "../../../pages/index.ts";
import { knowsPage } from "../../shared/characters/knowledge.ts";
import { strangerImage } from "../place/index.ts";
import { deathIn, type KnownDeath, type KnownScene, type Lived, type LoggedScene, scenesWith } from "./lived.ts";

/** Someone the player characters know only by what they saw of them (VIEW-15): all the page of a stranger shows. */
export interface Stranger
{
    /** Opaque and stable: from the first scene they were seen so in and their place among those seen in it, never from their name. */
    id: string;
    /** What was seen of them, as the master gave it. */
    words: string;
    /** The picture the rolls give them, under a name that does not tell whose it is (D-420). */
    picture?: { file: string; version: number; };
    /** The scenes they were seen so in, the oldest first. */
    scenes: KnownScene[];
    /** Their death, when the line that wrote them dead falls in one of those scenes. */
    death?: KnownDeath;
}

/** One page seen with the same words: every scene it was seen so in, and whether a later scene with its name made some of them its page's. */
interface Sighted
{
    id: string;
    page: Page;
    words: string;
    scenes: LoggedScene[];
    left: LoggedScene[];
    named: boolean;
}

const known = new WeakMap<Lived, Sighted[]>();

/** The strangers as the dashboard shows them (VIEW-15), in the order they were first seen. */
export function shownStrangers(lived: Lived): Stranger[]
{
    return strangersOf(lived).filter((one) => one.left.length > 0).map((one) => {
        const picture = strangerImage(lived.root, lived.context, lived.world, one.page.name);
        const death = deathIn(lived, one.page, one.left, false);
        return {
            id: one.id,
            words: one.words,
            ...(picture === undefined ? {} : { picture }),
            scenes: one.left.map((scene) => scene.shown),
            ...(death === undefined ? {} : { death }),
        };
    });
}

/** Every page seen by its words alone in a scene with a player character, one for each page and words, with the scenes still a stranger's; read once for the log. */
export function strangersOf(lived: Lived): Sighted[]
{
    const kept = known.get(lived);

    if (kept !== undefined) {
        return kept;
    }

    const groups = new Map<string, Sighted>();

    for (const scene of lived.scenes.filter((one) => one.members.some((member) => lived.players.has(member)))) {
        scene.seen.forEach(([page, words, order]) => {
            // Someone of the scene by their own page, never a copy, nor one of the party.
            if (!scene.unnamed.includes(page) || !scene.members.includes(page) || isPartyMember(page)) {
                return;
            }

            const key = `${page.path}\n${comparableText(words)}`;
            const group = groups.get(key) ?? { id: `seen-${scene.shown.number}-${order + 1}`, page, words, scenes: [], left: [], named: false };
            group.scenes.push(scene);
            groups.set(key, group);
        });
    }

    const sighted = [...groups.values()].map((group) => {
        // A sighting becomes their page's only once the player characters know the page: named in a later scene they are still someone until then (VIEW-2).
        const counted = new Set(knowsPage(lived.knowledge, group.page) ? scenesWith(lived, group.page).map((one) => one.scene) : []);
        return { ...group, left: group.scenes.filter((scene) => !counted.has(scene)), named: group.scenes.some((scene) => counted.has(scene)) };
    });
    known.set(lived, sighted);
    return sighted;
}
