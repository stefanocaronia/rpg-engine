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

export type MathName = "floor" | "ceil" | "min" | "max" | "best";
export type ListName = "has" | "count" | "item" | "sum" | "highest" | "lowest";

const mathNames: MathName[] = ["floor", "ceil", "min", "max", "best"];
const listNames: ListName[] = ["has", "count", "item", "sum", "highest", "lowest"];
export const namePattern = /[A-Za-z][A-Za-z0-9]*(?:-[A-Za-z0-9]+)*/y;
const numberPattern = /\d+(?:\.\d+)?/y;

/** Reads a formula; refused, with where and why, when it does not read as one (FOR-9). */
export function parseFormula(text: string): Formula
{
    const reader = new FormulaReader(text);
    const formula = reader.expression();
    reader.end();
    return formula;
}

/** A formula given as a number or as text, as system.yaml writes it. */
export function formulaOf(value: number | string): Formula
{
    return typeof value === "number" ? { kind: "number", value } : parseFormula(value);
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
