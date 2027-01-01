// The recipes of a game system (D-185, DAT-4): which pages a rest goes to, the effects it ends, the fields it brings back, and what it leaves to the master.
import type { Formula } from "../../../core/formula/index.ts";
import { comparableText, standsFor } from "../../../core/text.ts";
import { readCounter } from "../../../counters/index.ts";
import type { Effect } from "../../../effects/index.ts";
import { findPage, heldNames, isDeclaredUncounted, isInParty, locate, type Page, playerCharacters, sharedBase, sharedNameMessage, type World } from "../../../pages/index.ts";
import type { GameSystem, Recipe, Threshold } from "../../../systems/index.ts";
import { effectiveFields, effectsOf } from "../sheet/effect-layer.ts";
import { formulaValue } from "../sheet/formula-scope.ts";
import { thresholdValue } from "../sheet/thresholds.ts";
import { refillAmount } from "../sheet/worked-out.ts";

/** The recipe of the game system with this name, with the system; refused, with those it has, when it has none. */
export function recipeNamed(system: GameSystem | undefined, name: string): { system: GameSystem; recipe: Recipe; }
{
    const recipe = system?.recipes.find((candidate) => comparableText(candidate.name) === comparableText(name.trim()));

    if (system === undefined || recipe === undefined) {
        const recipes = system === undefined || system.recipes.length === 0 ? "" : ` Its recipes: ${system.recipes.map((candidate) => candidate.name).join(", ")}.`;
        throw new Error(`${system === undefined ? "The campaign has no game system, so it has no" : `The system ${system.name} has no`} recipe "${name.trim()}".${recipes} Nothing changed.`);
    }

    return { system, recipe };
}

/** The pages a recipe without a page goes to: the living player characters, and the living companions where one of them is. */
export function partyPages(world: World): Page[]
{
    const players = playerCharacters(world).filter(isInParty);
    const places = new Set(players.map((page) => locate(world, page).chain[0]?.name));
    const companions = world.pages.filter((page) => isInParty(page) && page.fields.role === "companion" && places.has(locate(world, page).chain[0]?.name));
    return [...players, ...companions];
}

/** The effects of a page split by the recipe: those that last until one of its occasions, which it ends (DAT-5), and the others. */
export function effectsAtRecipe(page: Page, recipe: Recipe): { ending: Effect[]; remaining: Effect[]; }
{
    const ends = (effect: Effect): boolean => {
        const end = effect.end;
        return end !== undefined && "occasion" in end && recipe.ends.some((occasion) => comparableText(occasion) === comparableText(end.occasion));
    };

    const effects = effectsOf(page);
    return { ending: effects.filter(ends), remaining: effects.filter((effect) => !ends(effect)) };
}

/**
 * The counters of a page that the recipe brings back, as the page reads them, with the value each goes to (DAT-4, DAT-9): "max", which a counter without a
 * maximum cannot take, or a value. Those it names, then the uses whose occasion it ends, as much as their refill gives, then those it regains, when no choice
 * is left to the player. `regained` is how many times it regains: several rests in one advance bring it back together (RST-1).
 */
export function recipeTargets(world: World, recipe: Recipe, page: Page, regained = 1): { field: string; target: "max" | number; }[]
{
    const fields = effectiveFields(world, page);
    const named = Object.entries(fields).flatMap(([field, value]) => {
        const target = targetOf(recipe, field);
        const counter = isDeclaredUncounted(world, field) ? undefined : readCounter(value);
        return target === undefined || counter === undefined || (target === "max" && counter.max === undefined) ? [] : [{ field, target }];
    });
    const refilled = Object.entries(fields).flatMap(([field, value]) => {
        const counter = isDeclaredUncounted(world, field) || targetOf(recipe, field) !== undefined ? undefined : readCounter(value);
        const amount = counter?.max === undefined ? undefined : refillAmount(world, fields, field, recipe.ends, counter.max);
        return counter?.max === undefined || amount === undefined || amount === 0 || counter.value >= counter.max ? [] : [{ field, target: Math.min(counter.max, counter.value + amount) }];
    });
    // What it lowers, as exhaustion after a long rest, never below 0 (D-449).
    const lowered = Object.entries(fields).flatMap(([field, value]) => {
        const formula = Object.entries(recipe.lower).find(([name]) => standsFor(name, field))?.[1];
        const amount = formula === undefined ? 0 : Math.max(0, formulaValue(world, fields, formula) ?? 0);
        const counter = amount === 0 || isDeclaredUncounted(world, field) ? undefined : readCounter(value);
        return counter === undefined || counter.value <= 0 ? [] : [{ field, target: Math.max(0, counter.value - amount) }];
    });
    return [...named, ...refilled, ...lowered, ...regainsOf(world, recipe.regain, fields, regained).flatMap((pool) => pool.targets)];
}

/**
 * What a recipe's regain leaves to the player (DAT-4): "which hit-dice come back, up to 2 of hit-dice-d10 1/3, hit-dice-d6 0/2", when fewer
 * come back than are spent, in more than one counter.
 */
export function recipeChoices(world: World, recipe: Recipe, page: Page, regained = 1): string[]
{
    return regainsOf(world, recipe.regain, effectiveFields(world, page), regained).flatMap((pool) => (pool.choice === undefined ? [] : [pool.choice]));
}

/**
 * The page's other counters away from their usual value, which the recipe leaves to the master: their maximum, or zero for those the status line shows only
 * when they are not, such as exhaustion; each with the rule of a threshold it is at, or of one without a value, as in "exhaustion 1/6 (rules "Exhaustion")".
 * Not one the system works out, as the armor's from the items worn, which hold their own, nor a full one with no rule to read (T-615).
 */
export function notBroughtBack(world: World, system: GameSystem, recipe: Recipe, page: Page): string[]
{
    const atZero = (field: string): boolean => system.statusLine.some((entry) => entry.whenSet && comparableText(entry.field) === comparableText(field));
    const valueless = (threshold: Threshold): boolean => threshold.value === undefined && threshold.at === undefined;
    const fields = effectiveFields(world, page);

    return Object.entries(fields).flatMap(([field, value]) => {
        // What the recipe sets or lowers, or leaves to the player among what it regains, is not left to the master.
        const handled = targetOf(recipe, field) !== undefined || nameOf(recipe.regain, field) !== undefined || Object.keys(recipe.lower).some((name) => standsFor(name, field));
        const workedOut = world.system?.formulas?.computed.some(([name]) => comparableText(name) === comparableText(field)) === true;
        const counter = isDeclaredUncounted(world, field) || handled || workedOut ? undefined : readCounter(value);

        if (counter?.max === undefined || counter.value === (atZero(field) ? 0 : counter.max)) {
            return [];
        }

        // The rule of a threshold that holds at every value, or at this one.
        const rule = system.thresholds.find((threshold) => comparableText(threshold.field) === comparableText(field) && (valueless(threshold) || thresholdValue(threshold, { world, fields }) === counter.value))?.rule;
        return rule === undefined && counter.value === counter.max ? [] : [`${field} ${String(value).trim()}${rule === undefined ? "" : ` (rules "${rule}")`}`];
    });
}

/**
 * What a recipe brings back on the items a page carries, also inside others (DAT-4): for each, the counters with the value each goes to, as the armor under the
 * skin with its wearer's rest, and what it leaves to the player when fewer come back than are spent, in more than one.
 */
export function carriedTargets(world: World, recipe: Recipe, page: Page, regained: number): { item: Page; targets: { field: string; target: number; }[]; choices: string[]; }[]
{
    // A page of the game system is never written: it stands at its maximum.
    return carriedItems(world, page, new Set([page])).filter((item) => item.system === undefined).flatMap((item) => {
        const pools = regainsOf(world, recipe.carried, effectiveFields(world, item), regained);
        const choices = pools.flatMap((pool) => (pool.choice === undefined ? [] : [`on ${item.name}, ${pool.choice}`]));
        return pools.length === 0 ? [] : [{ item, targets: pools.flatMap((pool) => pool.targets), choices }];
    });
}

/**
 * The counters below their maximum of the items a page carries, also inside others, as in "Wand charges 3/7": what comes back to them, and when, only
 * their text says, which a rest never applies by itself. Those one of these recipes brings back are not among them (DAT-4).
 */
export function carriedCounters(world: World, recipes: Recipe[], page: Page): string[]
{
    return carriedItems(world, page, new Set([page])).flatMap((item) => {
        const fields = effectiveFields(world, item);

        return Object.entries(fields).flatMap(([field, value]) => {
            const counter = isDeclaredUncounted(world, field) || comesWithRecipe(world, recipes, fields, field) ? undefined : readCounter(value);
            return counter?.max === undefined || counter.value >= counter.max ? [] : [`${item.name} ${field} ${counter.value}/${counter.max}`];
        });
    });
}

/**
 * Of a page a recipe goes to, and of what it carries when the recipe brings something back there, those whose base two pages share by name: what they read from
 * it did not come back (INH-3), and how to fix it.
 */
export function sharedBaseNotes(world: World, recipe: Recipe, page: Page): string[]
{
    const items = Object.keys(recipe.carried).length === 0 ? [] : carriedItems(world, page, new Set([page]));
    return [page, ...items].flatMap((reader) => {
        const shared = sharedBase(world, reader);
        return shared === undefined
            ? []
            : [`${reader.name} reads nothing from its base, so this brought back nothing its base says. ${sharedNameMessage(shared)} Then give with change what is missing.`];
    });
}

/** Whether one of these recipes brings back this counter of an item carried, by an amount above 0 on its page (DAT-4). */
function comesWithRecipe(world: World, recipes: Recipe[], fields: Record<string, unknown>, field: string): boolean
{
    return recipes.some((recipe) => {
        const name = nameOf(recipe.carried, field);
        return name !== undefined && (formulaValue(world, fields, recipe.carried[name]) ?? 0) >= 1;
    });
}

/** The items a holder carries, and those inside them, each once: in its deep lists too, as the implants fitted in a character (SYS-15). */
function carriedItems(world: World, holder: Page, seen: Set<Page>): Page[]
{
    const held = heldNames(holder, world).flatMap((name) => findPage(world, name) ?? []).filter((item) => item.type === "item" && !seen.has(item));

    for (const item of held) {
        seen.add(item);
    }

    return held.flatMap((item) => [item, ...carriedItems(world, item, seen)]);
}

/**
 * What a recipe brings back on these fields, by the names of its regain or of its carried (DAT-4): for each, the counters it names that are spent and how many
 * come back in all. When all that is spent comes back, or only one counter is spent, they are targets; otherwise the player chooses.
 */
function regainsOf(world: World, amounts: Record<string, Formula>, fields: Record<string, unknown>, times: number): { targets: { field: string; target: number; }[]; choice?: string; }[]
{
    return Object.entries(amounts).flatMap(([name, formula]) => {
        const spent = Object.entries(fields).flatMap(([field, value]) => {
            const counter = isDeclaredUncounted(world, field) || nameOf(amounts, field) !== name ? undefined : readCounter(value);
            return counter?.max === undefined || counter.value >= counter.max ? [] : [{ field, value: counter.value, max: counter.max }];
        });
        const budget = times * Math.max(0, Math.floor(formulaValue(world, fields, formula) ?? 0));
        const missing = spent.reduce((total, counter) => total + counter.max - counter.value, 0);

        if (spent.length === 0 || budget === 0) {
            return [];
        }

        if (missing <= budget || spent.length === 1) {
            return [{ targets: spent.map((counter) => ({ field: counter.field, target: Math.min(counter.max, counter.value + budget) })) }];
        }

        const counters = spent.map((counter) => `${counter.field} ${counter.value}/${counter.max}`).join(", ");
        return [{ targets: [], choice: `which ${name.replace(/-?\*$/, "")} come back, up to ${budget} of ${counters}: change each one by what they take` }];
    });
}

/** The one name of a recipe's amounts that brings a field back: its own, before one ending in *, so that two names never give it twice. */
function nameOf(amounts: Record<string, Formula>, field: string): string | undefined
{
    const names = Object.keys(amounts).filter((name) => standsFor(name, field));
    return names.find((name) => !name.endsWith("*")) ?? names[0];
}

/** What a recipe asks of a field: "max", a value, or nothing; a name ending in * stands for every field that begins so, such as slots-*. */
function targetOf(recipe: Recipe, field: string): "max" | number | undefined
{
    const entry = Object.entries(recipe.set).find(([name]) => standsFor(name, field));
    return entry?.[1];
}
