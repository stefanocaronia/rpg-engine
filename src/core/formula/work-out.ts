import type { FieldKind } from "../field-kind.ts";
import { comparableText, valueNamed } from "../text.ts";
import type { Formula, ListName, MathName } from "./parse.ts";
import { listItems, numberOf, type Table } from "./values.ts";

/** What a formula reads: the value of a field as a page holds it, undefined when it holds none; and the tables of its system. */
export interface FormulaScope
{
    field(name: string): unknown;
    table(name: string): Table | undefined;
    /** The fields of the page an item of a list names, such as the class of [[Fighter]] 3, for sum with a field and a value (D-215). */
    page?(name: string): Record<string, unknown> | undefined;
    /** Whether a list holds things, read by their pieces, as a deep list (SYS-15): [[X]] 2 is two of X, and an entry with no number one. */
    pieces?(list: string): boolean;
    /** What each item of a list gives a field its page has a formula for (PRO-5), worked out on who lists it, for sum(list, field); undefined for another field. */
    itemValues?(list: string, field: string): { name: string; value: number; }[] | undefined;
}

/** A value a formula read to work out its result: a field and the number it read, or the dice a roll took from it, a name looked for in a list, or a row of a table. */
export type FormulaRead =
    | { field: string; value: number; key?: true; }
    | { field: string; dice: string; }
    | { list: string; item: string; value: number; of?: string; }
    | { list: string; value: number; where?: string; count?: true; }
    | { table: string; key: string; value: number; };

/** A formula worked out: its value, undefined when the page lacks something it needs (FOR-4), and what it read. */
export interface WorkedOut
{
    value: number | undefined;
    reads: FormulaRead[];
}

/** Works a formula out on what a page holds (FOR-4): no value when a field it needs is missing, a table has no row for the key, or it divides by zero. */
export function workOut(formula: Formula, scope: FormulaScope): WorkedOut
{
    const reads: FormulaRead[] = [];
    const value = evaluate(formula, scope, reads);
    // Never -0, which a sheet would show as such.
    return { value: value === undefined || !Number.isFinite(value) ? undefined : value === 0 ? 0 : value, reads };
}

/**
 * What a result came from (FOR-8): the values it read that change it, a number tried higher, lower and at 0, and a list tried empty; a value multiplied by 0,
 * as a proficiency without the skill, did not count. The rows of tables, and what gives their keys, always count.
 */
export function contributingReads(formula: Formula, scope: FormulaScope, worked: WorkedOut): FormulaRead[]
{
    return worked.reads.filter((read) => {
        if ("table" in read || "dice" in read || ("field" in read && read.key === true)) {
            return true;
        }

        const name = "field" in read ? read.field : read.list;
        // Tried in several ways: a value halved and rounded down moves only on one side of it.
        const probes: unknown[] = "field" in read ? [read.value + 1, read.value - 1, 0, read.value + 10] : [[]];
        return probes.some((probe) => workOut(formula, { ...scope, field: (field) => (comparableText(field) === comparableText(name) ? probe : scope.field(field)) }).value !== worked.value);
    });
}

/**
 * What a formula reads for a field a page lacks, by the kind its system declares (FOR-4, FOR-5): a bonus as 0, a factor as 1, rigor as the campaign's;
 * undefined for any other field.
 */
export function absentValue(name: string, kind: FieldKind | undefined, rigor: string | undefined): unknown
{
    if (kind === "bonus" || kind === "factor") {
        return kind === "bonus" ? 0 : 1;
    }

    return comparableText(name) === "rigor" ? rigor : undefined;
}

function evaluate(formula: Formula, scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    switch (formula.kind) {
        case "number":
            return formula.value;
        case "field":
            return fieldNumber(formula.name, scope, reads);

        case "negate": {
            const operand = evaluate(formula.operand, scope, reads);
            return operand === undefined ? undefined : -operand;
        }

        case "operation":
            return operate(formula.operator, evaluate(formula.left, scope, reads), evaluate(formula.right, scope, reads));
        case "math":
            return mathValue(formula.name, formula.operands, scope, reads);

        case "table": {
            const before = reads.length;
            const key = evaluate(formula.key, scope, reads);

            // What gives the key always counts: a level one higher may stay in the same row (FOR-8).
            for (const read of reads.slice(before)) {
                if ("value" in read && "field" in read) {
                    read.key = true;
                }
            }

            return tableValue(formula.table, key, formula.key, scope, reads);
        }

        case "list":
            return listValue(formula, scope, reads);
        case "first":
            return firstValue(formula.options, scope, reads);
        // Only where the page has every field it needs, written, inherited, given by an effect or worked out; a missing list is not an empty one (FOR-11).
        case "needs":
            return formula.fields.every((field) => isPresent(scope.field(field))) ? evaluate(formula.formula, scope, reads) : undefined;
    }
}

function isPresent(value: unknown): boolean
{
    return value !== undefined && value !== null && !(typeof value === "string" && value.trim() === "");
}

/** The value of the first of a field's formulas that has one, with only what that one read (D-210). */
function firstValue(options: Formula[], scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    for (const option of options) {
        const tried: FormulaRead[] = [];
        const value = evaluate(option, scope, tried);

        if (value !== undefined && Number.isFinite(value)) {
            reads.push(...tried);
            return value;
        }
    }

    return undefined;
}

function fieldNumber(name: string, scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    const value = numberOf(scope.field(name));

    if (value !== undefined) {
        reads.push({ field: name, value });
    }

    return value;
}

function operate(operator: "+" | "-" | "*" | "/", left: number | undefined, right: number | undefined): number | undefined
{
    if (left === undefined || right === undefined) {
        return undefined;
    }

    switch (operator) {
        case "+":
            return left + right;
        case "-":
            return left - right;
        case "*":
            return left * right;
        case "/":
            return right === 0 ? undefined : left / right;
    }
}

/** A function of its operands; min, max and best keep only what the operand that gives the result read, as first does (FOR-8). */
function mathValue(name: MathName, operands: Formula[], scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    const tried = operands.map((operand) => {
        const own: FormulaRead[] = [];
        return { value: evaluate(operand, scope, own), reads: own };
    });
    const value = mathOf(name, tried.map((operand) => operand.value));
    // Of operands that tie, one that read something: min(1, level) at level 1 comes from the level.
    const winners = tried.filter((operand) => operand.value === value);
    const chosen = value !== undefined && (name === "min" || name === "max" || name === "best") ? [winners.find((operand) => operand.reads.length > 0) ?? winners[0]] : tried;
    reads.push(...chosen.flatMap((operand) => operand.reads));
    return value;
}

function mathOf(name: MathName, operands: (number | undefined)[]): number | undefined
{
    // The highest of those that have a value, as the best of the ways to work out an armor class (FOR-2).
    if (name === "best") {
        const values = operands.filter((operand) => operand !== undefined);
        return values.length === 0 ? undefined : Math.max(...values);
    }

    if (operands.some((operand) => operand === undefined)) {
        return undefined;
    }

    const values = operands as number[];

    switch (name) {
        case "floor":
            return Math.floor(values[0]);
        case "ceil":
            return Math.ceil(values[0]);
        case "min":
            return Math.min(...values);
        case "max":
            return Math.max(...values);
    }
}

function tableValue(name: string, key: number | undefined, keyFormula: Formula, scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    const table = scope.table(name);
    const text = key === undefined && keyFormula.kind === "field" ? scope.field(keyFormula.name) : key;

    if (table === undefined || text === undefined) {
        return undefined;
    }

    const row = typeof text === "number" ? numberRow(table, text) : table.rows.find(([candidate]) => comparableText(candidate) === comparableText(String(text)));

    if (row !== undefined) {
        reads.push({ table: name, key: String(text), value: row[1] });
    }

    return row?.[1];
}

function numberRow(table: Table, key: number): [string, number] | undefined
{
    return table.rows.filter(([row]) => numberOf(row) !== undefined && Number(row) <= key).sort(([first], [second]) => Number(second) - Number(first))[0];
}

function listValue(formula: Extract<Formula, { kind: "list"; }>, scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    const raw = scope.field(formula.list);

    if (formula.of !== undefined) {
        return formula.name === "sum" ? totalValue(formula.list, formula.of, raw, scope, reads) : extremeValue(formula, formula.of, raw, scope, reads);
    }

    // Only sum needs the list: has, count and item read a missing one as empty (FOR-4).
    if (formula.name === "sum" && raw === undefined) {
        return undefined;
    }

    // sum(classes, hit-die = d10): only the items whose page has that value in that field (D-215).
    const where = formula.where;
    const items = listItems(raw).filter((item) => {
        const fields = where === undefined ? undefined : scope.page?.(item.name);
        const value = fields === undefined || where === undefined ? undefined : valueNamed(fields, where.field);
        return where === undefined || (value !== undefined && comparableText(String(value).trim()) === comparableText(where.value));
    });
    const named = (item: { name: string; }): boolean => comparableText(item.name) === comparableText(formula.item ?? "");
    const value = scope.pieces?.(formula.list) === true ? piecesValue(formula.name, items, named) : entriesValue(formula.name, items, named);
    // "5 in classes, spellcasting full": a filtered total says its filter; a count says how many, not a number of the list.
    const filter = where === undefined ? {} : { where: `${where.field} ${where.value}` };
    const counted = formula.name === "count" ? { count: true as const } : {};
    reads.push(formula.item === undefined ? { list: formula.list, value, ...filter, ...counted } : { list: formula.list, item: formula.item, value });
    return value;
}

/** has, count, item and sum on a list's entries (FOR-2): count the entries, item the number after the first of that name, sum the numbers written. */
function entriesValue(name: ListName, items: { name: string; number?: number; }[], named: (item: { name: string; }) => boolean): number
{
    return name === "has"
        ? (items.some(named) ? 1 : 0)
        : name === "count"
        ? items.length
        : name === "item"
        ? (items.find(named)?.number ?? 0)
        : items.reduce((total, item) => total + (item.number ?? 0), 0);
}

/**
 * has, count, item and sum on a list of things by their pieces (SYS-15, STK-1): an entry with no number one piece, a stack its number; count and sum the
 * pieces, item those of that name across all the entries, so that a stack, several entries or several containers give the same.
 */
function piecesValue(name: ListName, items: { name: string; number?: number; }[], named: (item: { name: string; }) => boolean): number
{
    const pieces = (some: { number?: number; }[]): number => some.reduce((total, item) => total + (item.number ?? 1), 0);
    return name === "has" ? (items.some(named) ? 1 : 0) : name === "item" ? pieces(items.filter(named)) : pieces(items);
}

/**
 * sum(classes, max-prepared): the total of what each item's page gives the field, its item formula worked out on who lists it (PRO-5) or its number, as each
 * class's prepared spells add up in multiclass (FOR-2); no value when no item gives one (FOR-4).
 */
function totalValue(list: string, field: string, raw: unknown, scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    const items = listItems(raw);
    // Only the items the list holds as it is read, so that what it came from can be told by reading it without them (FOR-8).
    const listed = new Set(items.map((item) => comparableText(item.name)));
    const given = scope.itemValues?.(list, field)?.filter((item) => listed.has(comparableText(item.name)));
    const valued = given ?? items.flatMap((item) => {
        const fields = scope.page?.(item.name);
        const value = fields === undefined ? undefined : numberOf(valueNamed(fields, field));
        return value === undefined ? [] : [{ name: item.name, value }];
    });

    if (valued.length === 0) {
        return undefined;
    }

    reads.push(...valued.map((item) => ({ list, item: item.name, value: item.value, of: field })));
    return valued.reduce((total, item) => total + item.value, 0);
}

/**
 * highest(equipped, armor) and lowest(…): the number a field has on the pages of the items of a list, the highest or the lowest, the first of those alike, with the
 * item it comes from; no value when no item's page gives one (FOR-4).
 */
function extremeValue(formula: Extract<Formula, { kind: "list"; }>, field: string, raw: unknown, scope: FormulaScope, reads: FormulaRead[]): number | undefined
{
    const valued = listItems(raw).flatMap((item) => {
        const fields = scope.page?.(item.name);
        const value = fields === undefined ? undefined : numberOf(valueNamed(fields, field));
        return value === undefined ? [] : [{ item: item.name, value }];
    });
    const chosen = valued.reduce<{ item: string; value: number; } | undefined>(
        (best, candidate) => (best === undefined || (formula.name === "lowest" ? candidate.value < best.value : candidate.value > best.value) ? candidate : best),
        undefined,
    );

    if (chosen !== undefined) {
        reads.push({ list: formula.list, item: chosen.item, value: chosen.value });
    }

    return chosen?.value;
}
