// What one does in a turn (D-453, TRN-1–TRN-4): the uses the system names, as an action, a bonus action, a reaction, the attacks of an action and what a
// feature gives once a turn, each at most so many until it comes back.
import { comparableText, sameName, sameWord, valueNamed } from "../../../core/text.ts";
import { readCounter } from "../../../counters/index.ts";
import type { Page, World } from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";
import type { GameSystem, TurnUse } from "../../../systems/index.ts";
import { effectiveFields } from "./effect-layer.ts";
import { formulaValue } from "./formula-scope.ts";
import { workedMaximum } from "./worked-out.ts";

/** What a use did: the uses of the one who used it, as the scene keeps them, the line that says it, and the counter of the sheet it spends (TRN-5). */
export interface UsedInTurn
{
    used: string[];
    line: string;
    spends?: { field: string; before: number; max?: number; };
}

/**
 * One use of a turn (TRN-1, TRN-2): refused past its most, or in another's turn when it goes only in one's own, unless the master names what gives one more
 * (`by`, as Action Surge); a use within another, as an attack within the action, takes that one first, and counts within it (TRN-3). `paid` says whether the
 * counter `by` names was already spent for it in this turn, with change: then the use is marked and nothing spent again (T-565). An action marked by itself is
 * the attack's when `by` names it, or `justMarked`, nothing done since its line asked to mark each attack; later it may have gone for something else (T-625).
 */
export function useInTurn(
    world: World,
    system: GameSystem | undefined,
    scene: Scene,
    actor: { name: string; page: Page; },
    asked: string,
    by?: string,
    paid: (field: string) => boolean = () => false,
    justMarked = false,
): UsedInTurn
{
    const uses = system?.turnUses ?? {};
    const use = sameName(Object.keys(uses), asked);

    if (system === undefined || use === undefined) {
        const named = Object.keys(uses);

        // A game that counts no uses of a turn: nothing to mark (review of 17 October, on Ironsworn).
        if (named.length === 0) {
            throw new Error(`${system?.name ?? "The campaign's game"} counts no uses of a turn: leave scene use out. Nothing changed.`);
        }

        throw new Error(`${asked} is no use of a turn in ${system?.name}: give one of ${named.join(", ")}. Nothing changed.`);
    }

    const rule = uses[use];
    const fields = effectiveFields(world, actor.page);
    const name = actor.name;

    if (!hasUse(world, fields, rule)) {
        throw new Error(`${name} has no ${use}: it comes from what the sheet has, as a feature. Nothing changed.`);
    }

    const ownTurn = scene.turn !== undefined && comparableText(scene.turn) === comparableText(name);

    if (!rule.anyTurn && !ownTurn && by === undefined) {
        const whose = scene.turn === undefined ? "no one's turn" : `${scene.turn}'s turn`;
        const anyTurn = Object.entries(uses).filter(([, other]) => other.anyTurn && other.needs === undefined).map(([other]) => other);
        const instead = anyTurn.length === 0 ? "" : `; what one does in another's turn takes ${anyTurn.join(" or ")}: mark that`;
        throw new Error(`It is ${whose}, not ${name}'s: ${use} goes in its own turn${instead}. Nothing changed.`);
    }

    const byHolder = rule.within !== undefined && by !== undefined && sameWord(by, rule.within);

    if (rule.within !== undefined && (byHolder || (justMarked && (mostOf(world, fields, rule) ?? 0) > 1))) {
        const used = takenFor(scene.used?.[name] ?? [], use, rule.within, byHolder);

        if (used !== undefined) {
            const most = mostOf(world, fields, rule);
            return { used, line: `${name}: ${use} 1${most === undefined ? "" : ` of ${most}`}, within the ${rule.within} already used.` };
        }
    }

    // The action by its own name gives no other one.
    by = byHolder ? undefined : by;
    // What gives one more, when the sheet counts it, as action-surge for Action Surge, is spent with it (TRN-5), once.
    const counter = counterOfBy(system, by);
    const already = counter !== undefined && paid(counter);
    const spends = already ? undefined : spentCounter(world, fields, name, by, counter);
    const spent = already ? `; ${counter} already spent for it in this turn` : spends === undefined ? "" : `; ${spends.field} ${spends.before} → ${spends.before - 1}`;
    const list = [...(scene.used?.[name] ?? [])];
    const tagged = (entry: string, by?: string): string => (by === undefined ? entry : `${entry} by ${by}`);
    const noteOf = (other: TurnUse): string => (other.note !== undefined && (other.noteWhen === undefined || (formulaValue(world, fields, other.noteWhen) ?? 0) > 0) ? ` ${other.note}` : "");

    if (rule.within === undefined) {
        const count = timesUsed(list, use);
        const limit = mostOf(world, fields, rule);

        if (limit !== undefined && count >= limit && by === undefined) {
            throw new Error(`${name} has used ${limit === 1 ? `its ${use}` : `${count} ${use}`} until its next turn${giveMore(uses, use)}. Nothing changed.`);
        }

        const note = noteOf(rule);
        // An action that holds more than one attack is marked by its attacks, each in turn (TRN-3); their note, as a weapon's rate of fire, goes with them.
        const inner = Object.entries(uses).find(([, other]) => other.within !== undefined && sameWord(other.within, use) && (mostOf(world, fields, other) ?? 0) > 1);
        const attacks = inner === undefined ? "" : ` If it is to attack, mark each ${inner[0]} too, ${mostOf(world, fields, inner[1])} for ${name}, the first by ${use}, within this one; else it has none.${noteOf(inner[1])}`;
        return { used: [...list, tagged(use, by)], line: `${name}: ${use} used${by === undefined ? "" : `, by ${by}`}${spent}.${note}${attacks}`, ...(spends === undefined ? {} : { spends }) };
    }

    // An attack counts within the action it took, until another action is used (TRN-3).
    const within = rule.within;
    const next = nextWithin(world, system, fields, list, use, within);
    const of = next.limit === undefined ? "" : ` of ${next.limit}`;

    if (next.goes === "taken") {
        return { used: [...list, use], line: `${name}: ${use} ${next.counted + 1}${of}.` };
    }

    if (next.goes === "none" && by === undefined) {
        const done = next.taken ? `, with ${next.counted} ${use}${of}` : "";
        const same = takenFor(list, use, within, true) === undefined ? "" : `; if that ${within} was this ${use}, mark it by ${within}`;
        throw new Error(`${name} has used its ${within} until its next turn${done}${same}${giveMore(uses, within)}. Nothing changed.`);
    }

    return { used: [...list, tagged(`${within} for ${use}`, by), use], line: `${name}: ${use} 1${of}, its ${within} used${by === undefined ? "" : `, by ${by}`}${spent}.${noteOf(rule)}`, ...(spends === undefined ? {} : { spends }) };
}

/** The uses that are left when a turn begins (TRN-4): none of the one whose turn it is, and of the others only those that last past a turn. */
export function usesAtTurn(system: GameSystem | undefined, used: Scene["used"], turn: string): Scene["used"]
{
    const uses = system?.turnUses ?? {};

    const lasting = (entry: string): boolean => {
        const use = Object.keys(uses).find((name) => sameWord(name, baseOf(entry)));
        return use === undefined || uses[use].resets !== "each turn";
    };

    const left = Object.entries(used ?? {}).flatMap(([name, entries]): [string, string[]][] => {
        const kept = sameWord(name, turn) ? [] : entries.filter(lasting);
        return kept.length === 0 ? [] : [[name, kept]];
    });
    return left.length === 0 ? undefined : Object.fromEntries(left);
}

/**
 * The uses a turn's reminder names (TRN-1): those that stand alone, as the action, the bonus action and the reaction; the attacks within the action and what
 * a feature gives, as Sneak Attack, stay the master's to mark when it will, and are counted then (playtests 05 and 05b: the master counts them right).
 */
export function turnUsesOf(system: GameSystem | undefined): string[]
{
    return Object.entries(system?.turnUses ?? {}).filter(([, rule]) => standsAlone(rule)).map(([use]) => use);
}

/**
 * A mark of a turn (TRN-4): a use, and whether no more of it can be marked; for a use its system shows, the use it goes within, and how many are left of its
 * most, when the sheet works one out.
 */
export interface TurnMark
{
    use: string;
    used: boolean;
    within?: string;
    left?: number;
    most?: number;
}

/** The uses a turn shows, as the dashboard's marks (TRN-4): those that stand alone, used or not, for who acts; then those its system shows, for who has them. */
export function turnMarks(world: World, system: GameSystem | undefined, scene: Scene, actor: { name: string; page: Page; }): TurnMark[]
{
    const uses = Object.entries(system?.turnUses ?? {});
    const list = scene.used?.[actor.name] ?? [];
    const alone = uses.filter(([, rule]) => standsAlone(rule)).map(([use]) => ({ use, used: list.some((entry) => sameWord(baseOf(entry), use)) }));
    const shown = uses.filter(([, rule]) => rule.shown && !standsAlone(rule));

    if (system === undefined || shown.length === 0) {
        return alone;
    }

    const fields = effectiveFields(world, actor.page);
    return [...alone, ...shown.filter(([, rule]) => hasUse(world, fields, rule)).map(([use, rule]) => shownMark(world, system, fields, list, use, rule))];
}

/** The counter of the game system that `by` names, as action-surge for "Action Surge"; none for a name that is no counter. */
export function counterOfBy(system: GameSystem | undefined, by: string | undefined): string | undefined
{
    const wanted = by === undefined ? undefined : comparableText(by).replace(/\s+/g, "-");
    return wanted === undefined || system === undefined ? undefined : Object.keys(system.fields).find((key) => system.fields[key] === "counter" && comparableText(key) === wanted);
}

/** The counter `field` that `by` names on the sheet, with what it holds, a full one when not written yet; refused at 0. */
function spentCounter(world: World, fields: Record<string, unknown>, name: string, by: string | undefined, field: string | undefined): UsedInTurn["spends"]
{
    if (by === undefined || field === undefined) {
        return undefined;
    }

    const written = readCounter(valueNamed(fields, field));
    const max = workedMaximum(world, fields, field)?.value;
    const most = typeof max === "number" ? max : written?.max;
    const before = written?.value ?? most;

    if (before === undefined) {
        return undefined;
    }

    if (before <= 0) {
        throw new Error(`${name} has ${field} 0: ${by} gives nothing more until it comes back. Nothing changed.`);
    }

    return { field, before, ...(most === undefined ? {} : { max: most }) };
}

/**
 * Where the next of a use within another goes (TRN-3): within the one taken for it, in a new one of the use that holds it, or none; with whether one was taken,
 * how many went within the last, and the use's most for who acts.
 */
interface NextWithin
{
    goes: "taken" | "new" | "none";
    taken: boolean;
    counted: number;
    limit?: number;
}

/** The uses with the last `within`, marked by itself, taken for the first `use`: undefined where it is taken already, or, unless `earlier`, not the last mark. */
function takenFor(list: string[], use: string, within: string, earlier: boolean): string[] | undefined
{
    const last = list.findLastIndex((entry) => sameWord(baseOf(entry), within));
    const alone = last >= 0 && sameWord(withoutBy(list[last]), within) && (earlier || last === list.length - 1);
    return alone ? [...list.with(last, `${within} for ${use}${list[last].slice(withoutBy(list[last]).length)}`), use] : undefined;
}

/** Where the next of a use within another goes, as one used them (TRN-3). */
function nextWithin(world: World, system: GameSystem, fields: Record<string, unknown>, list: string[], use: string, within: string): NextWithin
{
    const limit = mostOf(world, fields, system.turnUses[use]);
    const last = list.findLastIndex((entry) => sameWord(withoutBy(entry), `${within} for ${use}`));
    const since = last < 0 ? [] : list.slice(last + 1);
    const counted = since.filter((entry) => sameWord(entry, use)).length;
    const found = { taken: last >= 0, counted, ...(limit === undefined ? {} : { limit }) };

    // Within the one taken for it, until another of the use that holds it comes after.
    if (last >= 0 && !since.some((entry) => sameWord(baseOf(entry), within)) && (limit === undefined || counted < limit)) {
        return { goes: "taken", ...found };
    }

    const withinRule = system.turnUses[within];
    const withinLimit = withinRule === undefined ? 1 : mostOf(world, fields, withinRule);
    const spent = withinLimit !== undefined && timesUsed(list, within) >= withinLimit;
    return { goes: spent ? "none" : "new", ...found };
}

/** A mark of a use its system shows (TRN-4): none left once its most is reached, or once the use that holds it went for something else (TRN-3). */
function shownMark(world: World, system: GameSystem, fields: Record<string, unknown>, list: string[], use: string, rule: TurnUse): TurnMark
{
    const next = rule.within === undefined ? undefined : nextWithin(world, system, fields, list, use, rule.within);
    const limit = next === undefined ? mostOf(world, fields, rule) : next.limit;
    const counted = next === undefined ? timesUsed(list, use) : next.goes === "taken" ? next.counted : 0;
    const closed = next?.goes === "none" || (limit !== undefined && counted >= limit);
    // Its count only when the system gives it a most the sheet works out: without one it goes once, as a use that stands alone.
    const counts = rule.most !== undefined && limit !== undefined && Number.isFinite(limit);
    return { use, used: closed, ...(rule.within === undefined ? {} : { within: rule.within }), ...(counts ? { left: closed ? 0 : limit - counted, most: limit } : {}) };
}

/** The most of a use for who acts (TRN-1): one when its system says none, undefined when its formula works out nothing, as for a creature. */
function mostOf(world: World, fields: Record<string, unknown>, rule: TurnUse): number | undefined
{
    return rule.most === undefined ? 1 : formulaValue(world, fields, rule.most);
}

/** Whether who acts has a use (TRN-1): always, unless its needs works out to nothing. */
function hasUse(world: World, fields: Record<string, unknown>, rule: TurnUse): boolean
{
    return rule.needs === undefined || (formulaValue(world, fields, rule.needs) ?? 0) > 0;
}

/** A use that stands alone, as an action: within none, and for anyone. */
function standsAlone(rule: TurnUse): boolean
{
    return rule.within === undefined && rule.needs === undefined;
}

/** How many times a use was taken, for itself or for another within it. */
function timesUsed(list: string[], use: string): number
{
    return list.filter((entry) => sameWord(baseOf(entry), use)).length;
}

/** What a refusal adds (TRN-2): what another use makes is marked as that use, the game's own named; by only for what gives one more. */
function giveMore(uses: Record<string, TurnUse>, use: string): string
{
    const others = Object.entries(uses).filter(([name, rule]) => !sameWord(name, use) && standsAlone(rule)).map(([name]) => name);
    const as = others.length === 0 ? "" : `, as with ${others.join(" or ")},`;
    return `: what another use makes${as} is marked as that use; add by and what only for what gives one more, as a feature by its name`;
}

/** "action for attack by Action Surge" is an action, taken for an attack. */
function baseOf(entry: string): string
{
    return withoutBy(entry).replace(/ for .*$/, "");
}

/** "action for attack by Action Surge" without what gave it: "action for attack". */
function withoutBy(entry: string): string
{
    return entry.replace(/ by .*$/, "");
}
