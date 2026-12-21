// Who fights the party in the open scene, and who of the order has still to act in the round
import { comparableText, sameName } from "../../../core/text.ts";
import { findPage, isInParty, type World } from "../../../pages/index.ts";
import { actedInRound, type Scene } from "../../../scene/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { isFallen } from "./loot.ts";
import { copyPage } from "./scene.ts";

/**
 * Whether `name` fights the party (SCN-5): marked hostile, when someone is; in a combat scene with none marked, a copy or one not of the party, an ally who is
 * not a companion too.
 */
export function isFoe(world: World, scene: Scene, name: string): boolean
{
    if ((scene.hostile ?? []).length > 0) {
        return sameName(scene.hostile ?? [], name) !== undefined;
    }

    if (scene.type !== "combat") {
        return false;
    }

    const page = findPage(world, name);
    return name in scene.copies || page === undefined || !isInParty(page);
}

/** One of the scene still on their feet: one fallen, dead or at the system's down value, has no turn to lose. */
export function isStanding(world: World, system: GameSystem | undefined, scene: Scene, name: string): boolean
{
    const copy = scene.copies[name];
    const page = copy === undefined ? findPage(world, name) : copyPage(name, copy);
    return page === undefined || !isFallen(world, system, page);
}

/** Who of the order has neither acted in the round nor the turn now (SCN-6, T-564): a new order in the middle of a round keeps who acted done. */
export function stillToCome(scene: Scene): string[]
{
    const order = scene.order ?? [];
    const done = [...actedInRound(order, scene.turn, scene.acted), ...(scene.turn === undefined ? [] : [scene.turn])].map(comparableText);
    return order.filter((name) => !done.includes(comparableText(name)));
}

/**
 * The foes of the round whose turn was never told (T-564): the one whose turn it is, then those still to come; in a playtest the master ended the turns
 * before three of them acted, and their shots were told with no die.
 */
export function foesStillToAct(world: World, system: GameSystem | undefined, scene: Scene): string[]
{
    const now = scene.turn === undefined ? [] : [scene.turn];
    return [...now, ...stillToCome(scene)].filter((name) => isFoe(world, scene, name) && isStanding(world, system, scene, name));
}

/** "\nGuardia 1, Guardia 2 had not acted yet in round 4: tell…", on a line of its own, or nothing: as the turns end, one leaves or the scene closes (T-564). */
export function unactedText(unacted: { names: string[]; round: number; } | undefined): string
{
    if (unacted === undefined) {
        return "";
    }

    const one = unacted.names.length === 1;
    return `\n${unacted.names.join(", ")} had not acted yet in round ${unacted.round}: tell what ${one ? "they do" : "each does"}, rolled first where it can fail, or why ${one ? "they do" : "each does"} not act.`;
}
