// Who the party knows in a scene and by what name: a page by its own name, a copy or a stranger by what they saw of it.
import { comparableText } from "../../../core/text.ts";
import { type Page, pagesWithName, parsePageReference, type World } from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";
import { knowsPage } from "../../shared/characters/knowledge.ts";
import type { PlaceSight } from "./shown.ts";

/**
 * Whether the open scene gives someone by what the character sees of them (D-568), by their name, a copy's or its creature's: one in the scene the master gave
 * seen for, known by name or not, while the scene keeps them; never one of the party.
 */
export function seenInScene(world: World, party: Page[], scene: Pick<Scene, "with" | "copies" | "gone" | "seen"> | undefined, name: string): boolean
{
    if (scene === undefined) {
        return false;
    }

    const copies = { ...scene.gone, ...scene.copies };
    const copy = Object.keys(copies).find((copyName) => comparableText(copyName) === comparableText(name));

    // A copy that entered with words of its own is given by them, whatever is seen of its creature (D-416).
    if (copy !== undefined && seenOf(scene, copy) !== undefined) {
        return true;
    }

    const key = parsePageReference(copy === undefined ? name : copies[copy].creature).name;
    const inScene = [...scene.with, ...Object.values(copies).map((one) => one.creature)].some((link) => comparableText(parsePageReference(link).name) === comparableText(key));
    const page = pagesWithName(world, key)[0];
    return inScene && seenOf(scene, key) !== undefined && (page === undefined || !party.includes(page));
}

/** The page the character knows by a link or a name, of the campaign or of the system. */
export function knownPage(sight: PlaceSight, name: string | undefined): Page | undefined
{
    if (name === undefined) {
        return undefined;
    }

    const page = pagesWithName(sight.world, parsePageReference(name).name)[0];
    return page !== undefined && knowsPage(sight.knowledge, page) ? page : undefined;
}

/**
 * Whose turn it is, as the character knows them: a character it knows by name, a copy by its own name when it knows the creature, else creature and its number;
 * by what is seen while the scene gives them so (D-568).
 */
export function shownTurn(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "seen">, name: string): string
{
    const copy = Object.entries(scene.copies).find(([copyName]) => comparableText(copyName) === comparableText(name));

    if (copy === undefined) {
        return knownInScene(sight, scene, name)?.name ?? seenName(scene, name);
    }

    return knownCopy(sight, scene, copy[0]) === undefined ? strangerName(scene, copy[0]) : copy[0];
}

/** The page the character knows by a name in the open scene: none while the scene gives them by what is seen (D-568), known or not. */
export function knownInScene(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "seen"> | undefined, name: string | undefined): Page | undefined
{
    return name === undefined || seenInScene(sight.world, sight.party, scene, name) ? undefined : knownPage(sight, name);
}

/** The creature of a copy of the open scene, as the character knows it: none while the scene gives the copy, or its creature, by what is seen (D-568). */
export function knownCopy(sight: PlaceSight, scene: Pick<Scene, "with" | "copies" | "gone" | "seen">, copy: string): Page | undefined
{
    const creature = Object.entries({ ...scene.gone, ...scene.copies }).find(([name]) => name === copy)?.[1].creature;
    return creature === undefined || seenInScene(sight.world, sight.party, scene, copy) ? undefined : knownPage(sight, creature);
}

/**
 * The name the player hears for a copy of a creature its character does not know (D-325, D-331, D-416): what the master said the character sees of its kind and
 * its number, brigante 2; else creature 1, and with more kinds of creature in the scene a letter for each kind, in the order of their names and counting those
 * that left, so that it never changes: creature A1, creature B1.
 */
export function strangerName(scene: Pick<Scene, "copies" | "gone" | "seen">, copy: string): string
{
    const all = { ...scene.gone, ...scene.copies };
    const kindOf = (name: string): string | undefined => (all[name] === undefined ? undefined : comparableText(parsePageReference(all[name].creature).name));
    const kinds = [...new Set(Object.keys(all).map(kindOf).filter((kind) => kind !== undefined))].sort();
    const kind = kindOf(copy);
    const number = /\d+$/.exec(copy)?.[0] ?? "";
    const shown = (name: string): string | undefined => seenOf(scene, name) ?? (kindOf(name) === undefined ? undefined : seenOf(scene, kindOf(name) ?? ""));
    const seen = shown(copy);
    // A copy's own words, when the master gave it some (D-416), name it alone, without a number, while no other copy shows by the same (VIEW-4).
    const alone = seenOf(scene, copy) !== undefined && !Object.keys(all).some((name) => name !== copy && comparableText(shown(name) ?? "") === comparableText(seen ?? ""));

    if (seen !== undefined) {
        return alone ? seen : `${seen} ${number}`.trim();
    }

    const letter = kinds.length > 1 && kind !== undefined ? String.fromCharCode(65 + kinds.indexOf(kind)) : "";
    return `creature ${letter}${number}`.trim();
}

/** What the character sees of a character it does not know by name, as the master said (D-416); someone when the master said nothing. */
export function seenName(scene: Pick<Scene, "seen"> | undefined, name: string): string
{
    const said = scene === undefined ? undefined : seenOf(scene, name);

    if (scene === undefined || said === undefined) {
        return "someone";
    }

    // Two seen alike are numbered as copies are, in the order the master named them, so that the player and the master tell them apart: uomo incappucciato 2.
    const alike = Object.entries(scene.seen ?? {}).filter(([, words]) => comparableText(words) === comparableText(said)).map(([key]) => comparableText(key));
    return alike.length < 2 ? said : `${said} ${alike.indexOf(comparableText(parsePageReference(name).name)) + 1}`;
}

/** What the master said the character sees of a character or a kind of creature, by its name. */
export function seenOf(scene: Pick<Scene, "seen">, name: string): string | undefined
{
    return Object.entries(scene.seen ?? {}).find(([key]) => comparableText(key) === comparableText(parsePageReference(name).name))?.[1];
}
