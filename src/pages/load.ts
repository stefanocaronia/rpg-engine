// What a character carries weighs (D-432, LOAD-1): its stacks by their bundle, its items with what they hold, and its coins.
import { valueNamed } from "../core/text.ts";
import { inheritedFields } from "./inheritance.ts";
import { readEntry } from "./stacks/entry.ts";
import { entryKind, entryPage, stacksOf } from "./stacks/kinds.ts";
import { containerFieldOf } from "./standard-fields.ts";
import { type Page, textsIn, validHoldersOf, type World } from "./world/index.ts";

/**
 * How a system weighs what one carries: the field of an item's weight, how many coins make one unit of weight, the field of an item whose contents weigh
 * nothing, and the field of how many pieces one of a kind sold by the bundle holds, its weight the bundle's.
 */
export interface LoadRule
{
    field: string;
    coins?: number;
    weightless?: string;
    bundle?: string;
}

/** The weight a holder carries, coins included (LOAD-1). */
export function carriedWeight(world: World, rule: LoadRule, holder: Page): number
{
    return carriedLoad(world, rule, holder) + coinsWeight(inheritedFields(world, holder), rule.coins);
}

/**
 * What the entries of a list weigh, as LOAD-1 counts them: a stack by its pieces over its bundle, an item at its weight with what it holds, unless the system's
 * weightless field is true on it; for what a container holds by weight (LIM-3).
 */
export function entriesWeight(world: World, rule: LoadRule, entries: string[]): number
{
    return entries.reduce((total, entry) => {
        const stack = entryKind(world, entry);

        if (stack !== undefined) {
            return total + (weightOf(world, rule.field, stack.kind) * stack.count) / bundleOf(rule.bundle, stack.kind);
        }

        const read = readEntry(entry);
        const page = read.shape === "text" ? undefined : entryPage(world, read.page);

        if (page === undefined || page.type !== "item") {
            return total;
        }

        return total + weightOf(world, rule.field, page) + (holdsWeightless(world, rule, page) ? 0 : carriedLoad(world, rule, page));
    }, 0);
}

/** Whether what an item holds weighs nothing, as in a Bag of Holding: the system's weightless field is true on it or on its base. */
export function holdsWeightless(world: World, rule: LoadRule, item: Page): boolean
{
    return rule.weightless !== undefined && isTrue(valueNamed(inheritedFields(world, item), rule.weightless));
}

/** The unit the system's weights are written in, as lb; undefined when no page says. */
export function weightUnit(world: World, field: string): string | undefined
{
    const written = (world.system?.pages ?? []).map((page) => page.fields[field]).find((value) => typeof value === "string" && /\p{L}/u.test(value));
    return typeof written === "string" ? /(\p{L}[\p{L}.]*)\s*$/u.exec(written)?.[1] : undefined;
}

/** A weight written in pounds told in kilograms at the system's pound, its note kept: 6 lb is 3 kg, 5 lb (full) 2.5 kg (full); any other text unchanged. */
export function poundsInKilograms(text: string, pound: number): string
{
    const match = /^\s*([\d,]*(?:\.\d+)?)\s*(½|¼|¾|\d+\/\d+)?\s*(?:lbs?\.?|pounds?)\s*(\([^()]*\))?\s*$/iu.exec(text);

    if (match === null || (match[1] === "" && match[2] === undefined)) {
        return text;
    }

    const kilograms = Math.round(writtenWeight(match[1], match[2]) * pound * 1000) / 1000;
    return match[3] === undefined ? `${kilograms} kg` : `${kilograms} kg ${match[3]}`;
}

/** How many pieces one of a kind holds, by the field the system declares for its bundle: 1 for a kind not sold by the bundle (STK-2). */
export function bundleOf(field: string | undefined, kind: Page): number
{
    const pieces = field === undefined ? Number.NaN : Number(valueNamed(kind.fields, field));
    return Number.isSafeInteger(pieces) && pieces > 1 ? pieces : 1;
}

/**
 * The weight a holder carries (LOAD-1): each stack by its pieces, at its kind's weight over its bundle; each item at its own weight or its base's, and what it
 * holds, unless the system's weightless field is true on it, as on a Bag of Holding.
 */
function carriedLoad(world: World, rule: LoadRule, holder: Page, seen = new Set<Page>()): number
{
    const container = containerFieldOf(holder.type);
    const stacks = stacksOf(world, holder);
    const counted = new Set<Page>();

    return (container === undefined ? [] : textsIn(holder.fields[container])).reduce((total, entry) => {
        const kind = entryKind(world, entry)?.kind;
        const stack = kind === undefined ? undefined : stacks.find((candidate) => candidate.kind === kind);

        if (stack !== undefined) {
            const first = !counted.has(stack.kind);
            counted.add(stack.kind);
            return first ? total + (weightOf(world, rule.field, stack.kind) * stack.count) / bundleOf(rule.bundle, stack.kind) : total;
        }

        const read = readEntry(entry);
        const page = read.shape === "text" ? undefined : entryPage(world, read.page);

        if (page === undefined || page.type !== "item" || seen.has(page) || validHoldersOf(world, page)[0]?.path !== holder.path) {
            return total;
        }

        seen.add(page);
        return total + weightOf(world, rule.field, page) + (holdsWeightless(world, rule, page) ? 0 : carriedLoad(world, rule, page, seen));
    }, 0);
}

/** A page's weight as a number of the system's unit, its own or its base's: 1 lb, 1/2 lb, 1½ lb, 1,000 lb, 0.5 kg, 0,5 kg; 0 when it has none. */
function weightOf(world: World, field: string, page: Page): number
{
    const value = valueNamed(inheritedFields(world, page), field);
    // A note may follow the unit, as a waterskin's 5 lb (full).
    const match = typeof value === "string" ? /^\s*([\d,]*(?:\.\d+)?)\s*(½|¼|¾|\d+\/\d+)?\s*[\p{L}.]*\s*(?:\([^()]*\))?\s*$/u.exec(value) : null;

    if (typeof value === "number") {
        return value;
    }

    if (match === null || (match[1] === "" && match[2] === undefined)) {
        return 0;
    }

    return writtenWeight(match[1], match[2]);
}

/** A weight's number from its whole part and its fraction, as written: 1,000, 0,5, 1 and ½, and 1/4. */
function writtenWeight(whole: string, fraction: string | undefined): number
{
    // A comma before three digits groups thousands, as 1,000; any other is a decimal comma, as 0,5.
    const number = whole === "" ? 0 : Number(whole.replace(/,(?=\d{3}(?!\d))/g, "").replace(",", "."));
    const part = fraction === undefined ? 0 : ({ "½": 0.5, "¼": 0.25, "¾": 0.75 } as Record<string, number>)[fraction] ?? Number(fraction.split("/")[0]) / Number(fraction.split("/")[1]);
    return number + part;
}

/** What the coins of a purse weigh, as many coins as the system says make one unit of weight; 0 when it says none. */
function coinsWeight(fields: Record<string, unknown>, perUnit: number | undefined): number
{
    const money = valueNamed(fields, "money");
    // Thousands written with commas, as 1,000 gp.
    const coins = typeof money === "string" ? [...money.matchAll(/(\d{1,3}(?:,\d{3})+|\d+)\s*\p{L}+/gu)].reduce((total, match) => total + Number(match[1].replace(/,/g, "")), 0) : 0;
    return perUnit === undefined ? 0 : coins / perUnit;
}

/** Whether a field is true, as YAML reads it or as text written by hand. */
function isTrue(value: unknown): boolean
{
    return value === true || (typeof value === "string" && value.trim().toLowerCase() === "true");
}
