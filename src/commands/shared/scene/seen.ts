// What a told may not name: who the player's character knows only by what it sees of them in the open scene (D-568, D-657, VIEW-4).
import { comparableText } from "../../../core/text.ts";
import { findPage, parsePageReference, playerCharacters, type World } from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";

/**
 * Refuses a told that names, as a whole word, one the open scene gives by seen: a page, a copy, or a creature all of whose copies in the scene are seen (t313:
 * «l'ogre» for «gigante incatenato dal ghiaione»). A name the seen words hold is theirs to say; a character's name counts only capitalized, as a name is written.
 */
export function refuseSeenNamed(world: World, scene: Scene | undefined, told: string | undefined): void
{
    if (scene?.seen === undefined || told === undefined) {
        return;
    }

    for (const [key, said] of Object.entries(scene.seen)) {
        for (const name of namesSeenAs(world, scene, key)) {
            if (!holdsName(said, name.name, false) && holdsName(told, name.name, name.proper)) {
                const pc = knower(world);
                throw new Error(
                    `Not passed: told names ${name.name}, whom ${pc} knows only as «${said}». Tell it with those words, or reveal ${name.page} first if ${pc} now knows what it is; then call again.`,
                );
            }
        }
    }
}

/** A name told for one seen, the page reveal names it by, and whether it is a character's proper name. */
interface SeenName
{
    name: string;
    page: string;
    proper: boolean;
}

/**
 * The names that tell who `key` of seen is: a copy and its creature, when every copy of it in the scene is seen; a creature and its copies without words of
 * their own; a character by its name.
 */
function namesSeenAs(world: World, scene: Scene, key: string): SeenName[]
{
    const seen = Object.keys(scene.seen ?? {});
    const copies = Object.entries(scene.copies).map(([name, copy]) => ({ name, creature: parsePageReference(copy.creature).name }));
    const isSeen = (name: string): boolean => seen.some((one) => same(one, name));
    const copy = copies.find((one) => same(one.name, key));

    if (copy !== undefined) {
        const kin = copies.filter((one) => same(one.creature, copy.creature));
        const creature = kin.every((one) => isSeen(one.name) || isSeen(one.creature)) ? [{ name: copy.creature, page: copy.creature, proper: false }] : [];
        return [{ name: copy.name, page: copy.creature, proper: false }, ...creature];
    }

    const kin = copies.filter((one) => same(one.creature, key));

    if (kin.length > 0) {
        return [{ name: key, page: key, proper: false }, ...kin.filter((one) => !isSeen(one.name)).map((one) => ({ name: one.name, page: key, proper: false }))];
    }

    const page = findPage(world, key);
    return [{ name: page?.name ?? key, page: page?.name ?? key, proper: page?.type !== "creature" }];
}

/** Whether `text` holds `name` as a whole word, its words parted by any space; a proper name only as written with its first letter, as «Rosa» but never «rosa». */
function holdsName(text: string, name: string, proper: boolean): boolean
{
    const words = written(name).trim().split(/\s+/).map((word) => word.replace(/[.*+?^${}()|[\]\\]/g, "\\$&"));

    if (words.length === 0 || words[0] === "") {
        return false;
    }

    const found = written(text).matchAll(new RegExp(`(?<![\\p{L}\\p{M}\\p{N}])${words.join("\\s+")}(?![\\p{L}\\p{M}\\p{N}])`, "giu"));
    const first = [...written(name).trim()][0];
    return [...found].some((match) => !proper || [...match[0]][0] === first);
}

/** A text as names are compared in it: accents written one way, a curly apostrophe as a straight one. */
function written(text: string): string
{
    return text.normalize("NFC").replace(/[\u2018\u2019]/g, "'");
}

function same(one: string, other: string): boolean
{
    return comparableText(one) === comparableText(other);
}

/** The player's character by name, as the refusal says who knows; with more than one alive, the party. */
function knower(world: World): string
{
    const living = playerCharacters(world).filter((page) => page.fields.status !== "dead");
    return living.length === 1 ? living[0].name : "the party";
}
