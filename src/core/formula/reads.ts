import { comparableText } from "../text.ts";
import type { Formula } from "./parse.ts";

/** The fields a computed field needs besides those it reads, to say whose it is (FOR-11); none for a formula without needs. */
export function fieldsNeeded(formula: Formula): string[]
{
    return formula.kind === "needs" ? formula.fields : [];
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

/** The fields a formula reads on the pages of a list's entries, as armor in highest(equipped, armor). */
export function fieldsOpened(formula: Formula, list: string): string[]
{
    switch (formula.kind) {
        case "negate":
            return fieldsOpened(formula.operand, list);
        case "operation":
            return unique([...fieldsOpened(formula.left, list), ...fieldsOpened(formula.right, list)]);
        case "math":
            return unique(formula.operands.flatMap((operand) => fieldsOpened(operand, list)));
        case "table":
            return fieldsOpened(formula.key, list);
        case "list":
            return formula.of !== undefined && comparableText(formula.list) === comparableText(list) ? [formula.of] : [];
        case "first":
            return unique(formula.options.flatMap((option) => fieldsOpened(option, list)));
        case "needs":
            return fieldsOpened(formula.formula, list);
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

function unique(names: string[]): string[]
{
    return names.filter((name, index) => names.findIndex((other) => comparableText(other) === comparableText(name)) === index);
}
