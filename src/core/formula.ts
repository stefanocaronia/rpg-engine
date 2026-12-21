// The formulas of a game system (FOR-1–FOR-11, D-199): arithmetic on the fields of a page, read once and worked out on any page. They know no game: a system
// writes what a modifier or a bonus is, and the core only counts.
import type { FieldKind } from "./field-kind.ts";
import { comparableText, linkTargetName, valueNamed } from "./text.ts";

/** A formula read from its text (FOR-2); a computed field's may need fields it does not read, which say whose it is (FOR-11). */
export type Formula =
    | { kind: "number"; value: number; }
    | { kind: "field"; name: string; }
    | { kind: "negate"; operand: Formula; }
    | { kind: "operation"; operator: "+" | "-" | "*" | "/"; left: Formula; right: Formula; }
    | { kind: "math"; name: MathName; operands: Formula[]; }
    | { kind: "table"; table: string; key: Formula; }
    | { kind: "list"; name: ListName; list: string; item?: string; where?: { field: string; value: string; }; of?: string; }
    | { kind: "first"; options: Formula[]; }
    | { kind: "needs"; fields: string[]; formula: Formula; };

/** A table read by value: by number, the highest row not above the key; by name, the row with that name (FOR-2). */
export interface Table
{
    rows: [string, number][];
}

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

/** A computed field as system.yaml writes it: a formula, a number or formulas in order, alone or with the fields it needs (FOR-11). */
export type ComputedData = Formulas | { needs: string | string[]; formula: Formulas; };

type Formulas = number | string | (number | string)[];

/** What a system.yaml writes of its formulas: computed fields, tables, and the limits of counters. */
export interface FormulaData
{
    computed?: Record<string, ComputedData>;
    tables?: Record<string, Record<string, number>>;
    counters?: Record<string, { min?: number | string; max?: number | string; refill?: string | Record<string, number | string>; }>;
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
        table: (name) => Object.entries(formulas.tables).find(([candidate]) => comparableText(candidate) === comparableText(name))?.[1],
    };
    return formulas.computed.filter((entry) => valueOf(entry) !== undefined).map(([name]) => name);
}

/** The fields a computed field needs besides those it reads, to say whose it is (FOR-11); none for a formula without needs. */
export function fieldsNeeded(formula: Formula): string[]
{
    return formula.kind === "needs" ? formula.fields : [];
}

type MathName = "floor" | "ceil" | "min" | "max" | "best";
type ListName = "has" | "count" | "item" | "sum" | "highest" | "lowest";

const mathNames: MathName[] = ["floor", "ceil", "min", "max", "best"];
const listNames: ListName[] = ["has", "count", "item", "sum", "highest", "lowest"];
const namePattern = /[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/y;
const numberPattern = /\d+(?:\.\d+)?/y;
// "[[Cleric]] 3", "Perception +3": a name in a list, and the number after it.
const itemPattern = /^(.*?)\s+([+-]?\d+)$/;
// "Channel Divinity (2/rest)": a name and a value in parentheses after it.
const valuePattern = /^(.*?\S)\s*\(([^()]*)\)$/;
// [[Page]], [[Page#Section]], [[Page|label]].
const linkPattern = /^\[\[([^\]|#]+)(?:#([^\]|]+))?(?:\|[^\]]*)?\]\]$/;

/** Reads a formula; refused, with where and why, when it does not read as one (FOR-9). */
export function parseFormula(text: string): Formula
{
    const reader = new FormulaReader(text);
    const formula = reader.expression();
    reader.end();
    return formula;
}

/** A formula of a page that may begin with dice and end with words, as a weapon's damage "1d8 + str-mod slashing" (PRO-5): its parts. */
export interface RollFormula
{
    /** The dice it begins with: one choice for 1d8; several for dice(…), of which the largest counts (PRO-5, D-235). None for a plain formula. */
    dice?: DiceChoice[];
    /** The formula after the dice; none for dice alone. */
    formula?: Formula;
    /** The words it ends with, such as slashing. */
    words?: string;
}

/** One of the dice a roll may begin with (D-235): dice as written, a number, as an unarmed strike's 1, or a field that holds dice, as a monk's martial-arts. */
type DiceChoice = { dice: string; } | { number: number; } | { field: string; };

/**
 * Reads a formula that may begin with dice, such as 1d8 or 2d6, or with dice(…), the largest of several, such as dice(1d6, martial-arts) (D-235), and end with
 * words, such as a damage type: "1d8 + str-mod + bonus slashing". Refused, with why, when what is between does not read as a formula (FOR-9).
 */
export function parseRollFormula(text: string): RollFormula
{
    const opening = openingDice(text);
    const dice = opening?.choices;
    const rest = (opening === undefined ? text : text.slice(opening.length)).trim();
    const words = rest.split(/\s+/).filter((word) => word !== "");

    if (dice !== undefined && words.length > 0 && !/^[+-]/.test(rest)) {
        return { dice, words: rest };
    }

    // The longest beginning that reads as a formula; the words after it are said as they are.
    for (let count = words.length; count > 0; count--) {
        const formula = tryFormula(words.slice(0, count).join(" ").replace(/^\+\s*/, ""));
        const tail = words.slice(count).join(" ");

        if (formula !== undefined && /^[\p{L} ]*$/u.test(tail)) {
            return { ...(dice === undefined ? {} : { dice }), formula, ...(tail === "" ? {} : { words: tail }) };
        }
    }

    if (dice !== undefined && words.length === 0) {
        return { dice };
    }

    // Read again, after the dice, which are allowed, for the reason it does not read.
    return { formula: parseFormula(dice === undefined ? text : rest.replace(/^\+\s*/, "")) };
}

/**
 * The dice a roll takes (D-235): of its choices, the largest that has a value, by the average it rolls, the first of two alike; a field gives dice it holds,
 * such as a monk's martial-arts 1d6, or a number. Undefined when none has a value, as martial-arts for one who is no monk.
 */
export function chosenDice(choices: DiceChoice[], scope: FormulaScope): { dice?: string; number?: number; reads: FormulaRead[]; } | undefined
{
    type Valued = { dice?: string; number?: number; reads: FormulaRead[]; };
    const valued = choices.flatMap((choice): Valued[] => {
        if ("dice" in choice) {
            return [{ dice: choice.dice, reads: [] }];
        }

        if ("number" in choice) {
            return [{ number: choice.number, reads: [] }];
        }

        const value = scope.field(choice.field);
        const number = numberOf(value);
        const dice = typeof value === "string" && dicePattern.test(value.trim()) ? value.trim() : undefined;
        return dice !== undefined ? [{ dice, reads: [{ field: choice.field, dice }] }] : number !== undefined ? [{ number, reads: [{ field: choice.field, value: number }] }] : [];
    });
    const average = (choice: Valued): number => (choice.dice === undefined ? (choice.number ?? 0) : diceAverage(choice.dice));
    return valued.reduce<Valued | undefined>((best, choice) => (best === undefined || average(choice) > average(best) ? choice : best), undefined);
}

/** The fields a roll's dice read, as martial-arts in dice(1d6, martial-arts) (D-235). */
export function diceFields(roll: RollFormula): string[]
{
    return (roll.dice ?? []).flatMap((choice) => ("field" in choice ? [choice.field] : []));
}

// 1d8, d6, 2d6: dice as a roll writes them.
const dicePattern = /^(\d*)d(\d+)$/i;

/** A formula given as a number or as text, as system.yaml writes it. */
export function formulaOf(value: number | string): Formula
{
    return typeof value === "number" ? { kind: "number", value } : parseFormula(value);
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

/** The fields a formula reads, lists included, each once and in order: what it comes from. */
export function fieldsRead(formula: Formula): string[]
{
    switch (formula.kind) {
        case "number":
            return [];
        case "field":
            return [formula.name];
        case "negate":
            return fieldsRead(formula.operand);
        case "operation":
            return unique([...fieldsRead(formula.left), ...fieldsRead(formula.right)]);
        case "math":
            return unique(formula.operands.flatMap(fieldsRead));
        case "table":
            return fieldsRead(formula.key);
        case "list":
            return [formula.list];
        case "first":
            return unique(formula.options.flatMap(fieldsRead));
        // What it needs only says whose it is: the value does not come from it (FOR-8, FOR-11).
        case "needs":
            return fieldsRead(formula.formula);
    }
}

/** The lists a formula opens as pages (SYS-14): count and sum with a field and a value, highest and lowest; has and item read only the entries' names. */
export function listsOpened(formula: Formula): string[]
{
    switch (formula.kind) {
        case "negate":
            return listsOpened(formula.operand);
        case "operation":
            return unique([...listsOpened(formula.left), ...listsOpened(formula.right)]);
        case "math":
            return unique(formula.operands.flatMap(listsOpened));
        case "table":
            return listsOpened(formula.key);
        case "list":
            return formula.where !== undefined || formula.of !== undefined ? [formula.list] : [];
        case "first":
            return unique(formula.options.flatMap(listsOpened));
        case "needs":
            return listsOpened(formula.formula);
        default:
            return [];
    }
}

/** The tables a formula reads. */
export function tablesRead(formula: Formula): string[]
{
    switch (formula.kind) {
        case "negate":
            return tablesRead(formula.operand);
        case "operation":
            return unique([...tablesRead(formula.left), ...tablesRead(formula.right)]);
        case "math":
            return unique(formula.operands.flatMap(tablesRead));
        case "table":
            return unique([formula.table, ...tablesRead(formula.key)]);
        case "first":
            return unique(formula.options.flatMap(tablesRead));
        case "needs":
            return tablesRead(formula.formula);
        default:
            return [];
    }
}

/** A table from its rows as system.yaml writes them, `{1: 2, 5: 3}` or `{troublesome: 12}`. */
export function tableOf(rows: Record<string, number>): Table
{
    return { rows: Object.entries(rows) };
}

/** The names of the items of a list field, as has, count and item read them (FOR-2): a link as the page or the section it names, without the number after a name. */
export function listItemNames(value: unknown): string[]
{
    return listItems(value).map((item) => item.name);
}

/**
 * The items of a list field, each with its name and the number after it, if any, such as Fighter and 3 for [[Fighter]] 3 (FOR-2). A link reads as the page
 * it names, or as its section, as a feature [[Cleric#Channel Divinity]] does. A value in parentheses after the name is not part of it, and gives the number it
 * begins with when no number follows the name: Channel Divinity (2/rest) is Channel Divinity with 2, Bardic Inspiration (d8) has none (D-220). A single value
 * is a list of one.
 */
export function listItems(value: unknown): { name: string; number?: number; }[]
{
    const values = value === undefined || value === null ? [] : Array.isArray(value) ? value : [value];
    return values.map((item) => {
        const text = String(item).trim();
        const match = itemPattern.exec(text);
        const valued = match === null ? valuePattern.exec(text) : null;
        const written = (match !== null ? match[1] : valued !== null ? valued[1] : text).trim();
        const link = linkPattern.exec(written);
        const name = link === null ? written : (link[2] ?? linkTargetName(link[1])).trim();
        const inside = valued === null ? null : /^\s*([+-]?\d+)/.exec(valued[2]);
        return { name, number: match !== null ? Number(match[2]) : inside === null ? undefined : Number(inside[1]) };
    });
}

/** A factor as an effect gives it (FOR-5): 2, 0.5, 1/2 or ½; undefined for anything else. */
export function factorOf(value: unknown): number | undefined
{
    const text = typeof value === "number" ? String(value) : typeof value === "string" ? value.trim() : "";
    const fraction = /^(\d+)\s*\/\s*(\d+)$/.exec(text);
    const signs: Record<string, number> = { "½": 0.5, "¼": 0.25, "¾": 0.75 };

    if (fraction !== null) {
        return Number(fraction[2]) === 0 ? undefined : Number(fraction[1]) / Number(fraction[2]);
    }

    return signs[text] ?? (/^\d+(\.\d+)?$/.test(text) ? Number(text) : undefined);
}

/** A field's value read as a number (FOR-2): a number, a counter's current value, text such as +2, or a measure such as 25 ft. Undefined for anything else. */
export function numberOf(value: unknown): number | undefined
{
    if (typeof value === "number") {
        return Number.isFinite(value) ? value : undefined;
    }

    if (typeof value !== "string") {
        return undefined;
    }

    // A unit is a short word, as ft, m, km or lb: "3 bludgeoning" is no measure. A note in brackets may follow a unit, as 40 ft (hover).
    const match = /^\s*([+-]?\d+(?:\.\d+)?)\s*(?:\/\s*\d+\s*|\p{L}{1,3}\.?\s*(?:\([^()]*\)\s*)?)?$/u.exec(value);
    return match === null ? undefined : Number(match[1]);
}

/** What dice roll on average, as 4.5 for 1d8. */
function diceAverage(dice: string): number
{
    const [, count, faces] = dicePattern.exec(dice) ?? [];
    return (count === "" || count === undefined ? 1 : Number(count)) * (Number(faces) + 1) / 2;
}

/** The dice a roll formula begins with, and how much of its text they take: 1d8, or dice(…) with dice, numbers and fields (D-235); undefined for none. */
function openingDice(text: string): { choices: DiceChoice[]; length: number; } | undefined
{
    const written = /^\s*(\d*d\d+)\b/i.exec(text);

    if (written !== null) {
        return { choices: [{ dice: written[1] }], length: written[0].length };
    }

    const call = /^\s*dice\s*\(([^()]*)\)/i.exec(text);

    if (call === null && /^\s*dice\s*\(/i.test(text)) {
        throw new Error(`"${text}" is not a formula: dice() holds only dice, numbers and fields, between commas, such as dice(1d6, martial-arts).`);
    }

    if (call === null) {
        return undefined;
    }

    const choices = call[1].split(",").map((part): DiceChoice => {
        const choice = part.trim();
        namePattern.lastIndex = 0;
        const name = namePattern.exec(choice);

        if (dicePattern.test(choice)) {
            return { dice: choice };
        }

        if (/^\d+$/.test(choice)) {
            return { number: Number(choice) };
        }

        if (name !== null && name[0] === choice) {
            return { field: choice };
        }

        throw new Error(`"${text}" is not a formula: dice, a number or a field that holds dice was expected in dice() at "${choice}", such as dice(1d6, martial-arts).`);
    });
    return { choices, length: call[0].length };
}

function tryFormula(text: string): Formula | undefined
{
    try {
        return parseFormula(text);
    } catch {
        return undefined;
    }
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

function unique(names: string[]): string[]
{
    return names.filter((name, index) => names.findIndex((other) => comparableText(other) === comparableText(name)) === index);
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

/** Reads the text of a formula from left to right: an expression is terms added or subtracted, a term factors multiplied or divided. */
class FormulaReader
{
    private position = 0;
    private readonly text: string;

    constructor(text: string)
    {
        this.text = text;
    }

    expression(): Formula
    {
        let formula = this.term();

        for (let operator = this.operator("+-"); operator !== undefined; operator = this.operator("+-")) {
            formula = { kind: "operation", operator, left: formula, right: this.term() };
        }

        return formula;
    }

    end(): void
    {
        this.skipSpaces();

        if (this.position < this.text.length) {
            this.fail("an operator, or the end of the formula");
        }
    }

    private term(): Formula
    {
        let formula = this.factor();

        for (let operator = this.operator("*/"); operator !== undefined; operator = this.operator("*/")) {
            formula = { kind: "operation", operator, left: formula, right: this.factor() };
        }

        return formula;
    }

    private factor(): Formula
    {
        this.skipSpaces();

        if (this.take("-")) {
            return { kind: "negate", operand: this.factor() };
        }

        if (this.take("(")) {
            const inner = this.expression();
            this.expect(")");
            return inner;
        }

        const number = this.match(numberPattern);

        if (number !== undefined) {
            return { kind: "number", value: Number(number) };
        }

        const name = this.match(namePattern);

        if (name === undefined) {
            this.fail("a number, a field, a function or (");
        }

        this.skipSpaces();
        return this.take("(") ? this.call(name) : { kind: "field", name };
    }

    private call(name: string): Formula
    {
        const lower = name.toLowerCase();

        if (mathNames.includes(lower as MathName)) {
            const operands = [this.expression()];

            while (this.take(",")) {
                operands.push(this.expression());
            }

            this.expect(")");

            if ((lower === "floor" || lower === "ceil") !== (operands.length === 1)) {
                this.fail(lower === "floor" || lower === "ceil" ? `one value in ${lower}()` : `at least two values in ${lower}()`);
            }

            return { kind: "math", name: lower as MathName, operands };
        }

        if (lower === "table") {
            const table = this.name("the name of a table");
            this.expect(",");
            const key = this.expression();
            this.expect(")");
            return { kind: "table", table, key };
        }

        if (listNames.includes(lower as ListName)) {
            const list = this.name("the name of a list");

            // sum(classes, hit-die = d10), count(classes, spellcasting = full): only the items whose page has that value (D-215, D-227).
            if ((lower === "sum" || lower === "count") && this.take(",")) {
                const [field, value, ...rest] = this.rawUntilClose().split("=").map((part) => part.trim());

                // sum(classes, max-prepared): what each item's page gives the field, added up (FOR-2).
                if (lower === "sum" && value === undefined && field !== undefined && /^[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*$/.test(field)) {
                    return { kind: "list", name: lower, list, of: field };
                }

                if (field === undefined || field === "" || value === undefined || value === "" || rest.length > 0) {
                    this.fail(lower === "sum" ? "a field, such as max-prepared, or a field = value, such as hit-die = d10, then )" : "a field = value, such as hit-die = d10, then )");
                }

                return { kind: "list", name: lower, list, where: { field, value } };
            }

            // highest(equipped, armor): a field of the items' pages, the highest or the lowest of them.
            if (lower === "highest" || lower === "lowest") {
                this.expect(",");
                const of = this.name("a field of the items' pages, such as highest(equipped, armor)");
                this.expect(")");
                return { kind: "list", name: lower, list, of };
            }

            if (lower === "count" || lower === "sum") {
                this.expect(")");
                return { kind: "list", name: lower as ListName, list };
            }

            this.expect(",");
            const item = this.rawUntilClose();
            return { kind: "list", name: lower as ListName, list, item };
        }

        // Dice only begin the formula of an item's page (D-235).
        if (lower === "dice") {
            throw new Error(`"${this.text}" is not a formula: dice() goes only at the beginning of an item's formula, such as dice(1d6, martial-arts) + dex-mod.`);
        }

        this.fail(`a function: ${[...mathNames, "table", ...listNames].join(", ")}`);
    }

    /** The name of an item in has() or item(), as it is written: it may hold spaces, as in Dwarven Toughness. */
    private rawUntilClose(): string
    {
        const close = this.text.indexOf(")", this.position);
        const item = close === -1 ? "" : this.text.slice(this.position, close).trim();

        if (item === "") {
            this.fail("the name of an item, then )");
        }

        this.position = close + 1;
        return item;
    }

    private name(what: string): string
    {
        this.skipSpaces();
        const name = this.match(namePattern);

        if (name === undefined) {
            this.fail(what);
        }

        return name;
    }

    private operator(operators: string): "+" | "-" | "*" | "/" | undefined
    {
        this.skipSpaces();
        const next = this.text[this.position];

        if (next !== undefined && operators.includes(next)) {
            this.position++;
            return next as "+" | "-" | "*" | "/";
        }

        return undefined;
    }

    private match(pattern: RegExp): string | undefined
    {
        pattern.lastIndex = this.position;
        const match = pattern.exec(this.text);

        if (match === null) {
            return undefined;
        }

        this.position += match[0].length;
        return match[0];
    }

    private take(text: string): boolean
    {
        this.skipSpaces();

        if (this.text.startsWith(text, this.position)) {
            this.position += text.length;
            return true;
        }

        return false;
    }

    private expect(text: string): void
    {
        if (!this.take(text)) {
            this.fail(`"${text}"`);
        }
    }

    private skipSpaces(): void
    {
        while (this.text[this.position] === " " || this.text[this.position] === "\t") {
            this.position++;
        }
    }

    private fail(expected: string): never
    {
        const rest = this.text.slice(this.position);
        throw new Error(`"${this.text}" is not a formula: ${expected} was expected ${rest === "" ? "at the end" : `at "${rest}"`}.`);
    }
}
