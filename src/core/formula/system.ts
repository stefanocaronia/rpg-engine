import type { FieldKind } from "../field-kind.ts";
import { comparableText, valueNamed } from "../text.ts";
import { type Formula, formulaOf } from "./parse.ts";
import { fieldsNeeded, fieldsRead, tablesRead } from "./reads.ts";
import { type Table, tableOf } from "./values.ts";
import { absentValue, type FormulaScope, workOut } from "./work-out.ts";

/** What a system.yaml writes of its formulas: computed fields, tables, and the limits of counters. */
export interface FormulaData
{
    computed?: Record<string, ComputedData>;
    tables?: Record<string, Record<string, number>>;
    counters?: Record<string, { min?: number | string; max?: number | string; refill?: string | Record<string, number | string>; }>;
}

/** A computed field as system.yaml writes it: a formula, a number or formulas in order, alone or with the fields it needs (FOR-11). */
export type ComputedData = Formulas | { needs: string | string[]; formula: Formulas; };

type Formulas = number | string | (number | string)[];

/**
 * What a game system works out (FOR-1): its computed fields, in the order it gives them, its tables, and the limits of its counters, with how much of each comes
 * back on an occasion, such as a long rest, where the field max is the counter's maximum (DAT-9).
 */
export interface SystemFormulas
{
    computed: [string, Formula][];
    tables: Record<string, Table>;
    counters: Record<string, { min?: Formula; max?: Formula; refill?: Record<string, Formula>; }>;
}

/**
 * Reads the formulas of a system (FOR-1, FOR-9): each must read as a formula, name only tables the system has, and computed fields must not read each other
 * in a circle. Refused with the place of the first that does not.
 */
export function readFormulas(data: FormulaData): SystemFormulas
{
    const tables = Object.fromEntries(Object.entries(data.tables ?? {}).map(([name, rows]) => [name, tableOf(rows)]));
    const computed = Object.entries(data.computed ?? {}).map(([name, given]): [string, Formula] => [name, computedFormula(name, given)]);
    const twice = computed.find(([name], index) => computed.findIndex(([other]) => comparableText(other) === comparableText(name)) !== index);

    if (twice !== undefined) {
        throw new Error(`computed.${twice[0]}: the field is given twice, in different cases: give it once.`);
    }

    const counters = Object.fromEntries(
        Object.entries(data.counters ?? {}).map(([name, limits]) => [name, {
            ...(limits.min === undefined ? {} : { min: placed(`counters.${name}.min`, () => formulaOf(limits.min as number | string)) }),
            ...(limits.max === undefined ? {} : { max: placed(`counters.${name}.max`, () => formulaOf(limits.max as number | string)) }),
            ...(limits.refill === undefined ? {} : { refill: refillOf(name, limits.refill) }),
        }]),
    );
    const all: [string, Formula][] = [
        ...computed.map(([name, formula]): [string, Formula] => [`computed.${name}`, formula]),
        ...Object.entries(counters).flatMap(([name, limits]) => [
            ...[limits.min, limits.max].flatMap((formula, index) => (formula === undefined ? [] : [[`counters.${name}.${index === 0 ? "min" : "max"}`, formula] as [string, Formula]])),
            ...Object.entries(limits.refill ?? {}).map(([occasion, formula]): [string, Formula] => [`counters.${name}.refill.${occasion}`, formula]),
        ]),
    ];

    for (const [place, formula] of all) {
        const missing = tablesRead(formula).find((table) => !Object.keys(tables).some((name) => comparableText(name) === comparableText(table)));

        if (missing !== undefined) {
            throw new Error(`${place}: there is no table "${missing}" in tables.`);
        }
    }

    checkCircles(computed);
    return { computed, tables, counters };
}

/**
 * The computed fields that have a value on a page with no fields (FOR-11): formulas of optionals alone, which every page would show, places and items too.
 * A missing field reads as absentValue gives it, with a rigor set, since every campaign has one; load-limit by the system's formula for it, when it has one.
 */
export function everyonesFields(formulas: SystemFormulas, kindOf: (field: string) => FieldKind | undefined, loadLimit?: Formula): string[]
{
    const done = new Map<string, number | undefined>();

    // Each worked out once: the circles are refused before.
    const valueOf = ([name, formula]: [string, Formula]): number | undefined => {
        const key = comparableText(name);

        if (!done.has(key)) {
            done.set(key, workOut(formula, scope).value);
        }

        return done.get(key);
    };

    const scope: FormulaScope = {
        field: (name) => {
            const entry = formulas.computed.find(([candidate]) => comparableText(candidate) === comparableText(name));
            const limit = loadLimit !== undefined && comparableText(name) === "load-limit" ? workOut(loadLimit, scope).value : undefined;
            return (entry === undefined ? undefined : valueOf(entry)) ?? limit ?? absentValue(name, kindOf(name), "rules");
        },
        table: (name) => valueNamed(formulas.tables, name),
    };
    return formulas.computed.filter((entry) => valueOf(entry) !== undefined).map(([name]) => name);
}

/**
 * A computed field as system.yaml writes it: one formula, or several in order, of which the first with a value counts (FOR-1, D-210); with needs, only where the
 * page has those fields (FOR-11).
 */
function computedFormula(name: string, given: ComputedData): Formula
{
    if (typeof given === "object" && !Array.isArray(given)) {
        const fields = (Array.isArray(given.needs) ? given.needs : [given.needs]).map((field) => field.trim());
        const unnamed = fields.length === 0 || fields.some((field) => field === "");

        if (unnamed) {
            throw new Error(`computed.${name}: needs names the fields a page must have for the field to have a value, such as {needs: [a field], formula: …}.`);
        }

        return { kind: "needs", fields, formula: computedFormula(name, given.formula) };
    }

    if (!Array.isArray(given)) {
        return placed(`computed.${name}`, () => formulaOf(given));
    }

    if (given.length === 0) {
        throw new Error(`computed.${name}: give a formula, or formulas in order, such as [a formula, another].`);
    }

    const options = given.map((option, index) => placed(`computed.${name}[${index + 1}]`, () => formulaOf(option)));
    return options.length === 1 ? options[0] : { kind: "first", options };
}

/** How much of a counter comes back on each occasion (DAT-9): an occasion alone brings it all back, as "long rest" does max; or by occasion, a formula. */
function refillOf(name: string, refill: string | Record<string, number | string>): Record<string, Formula>
{
    const all: Formula = { kind: "field", name: "max" };
    return typeof refill === "string"
        ? { [refill.trim()]: all }
        : Object.fromEntries(Object.entries(refill).map(([occasion, amount]) => [occasion.trim(), placed(`counters.${name}.refill.${occasion}`, () => formulaOf(amount))]));
}

/** A formula read at its place in system.yaml, such as computed.insight, which a refusal names first. */
function placed(place: string, read: () => Formula): Formula
{
    try {
        return read();
    } catch (error) {
        throw new Error(`${place}: ${error instanceof Error ? error.message : String(error)}`);
    }
}

/** Refuses computed fields that read each other in a circle, such as a → b → a: none of them could be worked out. */
function checkCircles(computed: [string, Formula][]): void
{
    const named = (name: string): [string, Formula] | undefined => computed.find(([candidate]) => comparableText(candidate) === comparableText(name));

    const visit = (name: string, path: string[]): void => {
        if (path.some((step) => comparableText(step) === comparableText(name))) {
            throw new Error(`computed fields read each other in a circle: ${[...path, name].join(" → ")}. Give one of them a formula that does not.`);
        }

        const entry = named(name);

        // A field it needs counts as one it reads: it is worked out first (FOR-11).
        for (const next of entry === undefined ? [] : [...fieldsNeeded(entry[1]), ...fieldsRead(entry[1])].filter((field) => named(field) !== undefined)) {
            visit(next, [...path, name]);
        }
    };

    for (const [name] of computed) {
        visit(name, []);
    }
}
