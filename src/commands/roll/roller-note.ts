import { fieldsRead, numberOf } from "../../core/formula/index.ts";
import { comparableText, valueNamed } from "../../core/text.ts";
import { readCounter } from "../../counters/index.ts";
import { declaredKind, type Page, type World } from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { systemNamed } from "../shared/scene/effects.ts";
import { effectiveFields, effectsOf } from "../shared/sheet/effect-layer.ts";

/**
 * "Lena has Poisoned, Bless, exhaustion 1: see whether they change this roll.": the effects on who rolls that are not already in their numbers, being no more
 * than a name, and the conditions, maybe in the campaign's language (DAT-6, D-403); then the fields of their line written with ?, when they are not at zero,
 * but pools and what the roll read (DAT-8).
 */
export function rollerNote(world: World, system: GameSystem | undefined, page: Page, words: Record<string, string> | undefined, taken: string[]): string | undefined
{
    const fields = effectiveFields(world, page);
    const effects = effectsOf(page).filter((effect) => effect.values.length === 0 || systemNamed(system?.conditions ?? [], effect.name, words) !== undefined);
    const read = readByRoll(system, taken);
    // Kept rolls are no number that changes a roll: use takes them; nor is a pool, as armor points, nor what the roll already holds.
    const changesRolls = (field: string): boolean => declaredKind(world, field) !== "rolls" && !isPool(system, field) && !read.has(comparableText(field));
    const marked = (system?.statusLine ?? []).filter((entry) => entry.whenSet && changesRolls(entry.field)).flatMap((entry) => {
        const value = valueNamed(fields, entry.field);
        const number = readCounter(value)?.value ?? numberOf(value);
        return number === undefined || number === 0 ? [] : [`${entry.field} ${number}`];
    });
    const all = [...effects.map((effect) => effect.name), ...marked];
    return all.length === 0
        ? undefined
        : `${page.name} has ${all.join(", ")}: if they change this roll, complete it: roll only what they add, such as one more die, and keep this one; never roll it again; a reroll of one die rolls that die alone and keeps the rest.`;
}

/** Whether a counter is a pool spent and filled again, as armor points or temporary hit points: one with a maximum, a refill or a counter it shields. */
function isPool(system: GameSystem | undefined, field: string): boolean
{
    const limits = valueNamed(system?.formulas.counters, field);
    const shields = Object.keys(system?.shields ?? {}).some((name) => comparableText(name) === comparableText(field));
    return shields || limits?.max !== undefined || limits?.refill !== undefined;
}

/** The fields a roll read, in its notation and through the formulas of the computed fields it named, each once, as comparable text. */
function readByRoll(system: GameSystem | undefined, taken: string[]): Set<string>
{
    const computed = new Map((system?.formulas.computed ?? []).map(([name, formula]) => [comparableText(name), formula]));
    const read = new Set<string>();
    const queue = taken.map(comparableText);

    while (queue.length > 0) {
        const field = queue.pop() as string;

        if (read.has(field)) {
            continue;
        }

        read.add(field);
        const formula = computed.get(field);
        queue.push(...(formula === undefined ? [] : fieldsRead(formula).map(comparableText)));
    }

    return read;
}
