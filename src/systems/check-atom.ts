// The two sides of a state check, as system.yaml writes them (CHK-2)
import { formulaOf } from "../core/formula/index.ts";
import type { CheckAtom, CheckOperator } from "./game-system.ts";

const checkForm = "write a formula, one of < <= = != >= >, and another, such as hp <= 0, spent > combat-awareness or has(roles, Solo) = 1; or an effect's name, such as Stable";

/** What a state check reads, as written (CHK-2): "hp <= 0" a formula against another, compared outside any brackets; anything else an effect's name. */
export function checkAtom(text: string): CheckAtom
{
    const trimmed = text.trim();
    const found = comparisonIn(trimmed);

    if (found === undefined) {
        return { effect: trimmed };
    }

    const left = trimmed.slice(0, found.at).trim();
    const right = trimmed.slice(found.at + found.op.length).trim();
    return { text: trimmed, left: formulaOf(/^-?\d+$/.test(left) ? Number(left) : left), op: found.op, right: formulaOf(/^-?\d+$/.test(right) ? Number(right) : right) };
}

/** Why a state check's atom does not read (CHK-2): a side that is no formula, or a formula with no comparison, which an effect's name never is. */
export function checkAtomProblem(text: string): string | undefined
{
    const trimmed = text.trim();

    if (comparisonIn(trimmed) === undefined) {
        return /[()*/+<>=!]/.test(trimmed) ? `"${trimmed}" is neither a comparison nor an effect's name: ${checkForm}` : undefined;
    }

    try {
        checkAtom(trimmed);
        return undefined;
    } catch (error) {
        return `"${trimmed}" does not read, ${error instanceof Error ? error.message.replace(/\.$/, "") : String(error)}: ${checkForm}`;
    }
}

/** Where the comparison of a check stands, outside any brackets, as the = of count(classes, spellcasting = full) is not; undefined without one. */
function comparisonIn(text: string): { at: number; op: CheckOperator; } | undefined
{
    let depth = 0;

    for (let index = 0; index < text.length; index++) {
        const char = text[index];
        depth += char === "(" ? 1 : char === ")" ? -1 : 0;

        if (depth === 0 && "<>=!".includes(char)) {
            const op = (["<=", ">=", "!=", "<", ">", "="] as const).find((candidate) => text.startsWith(candidate, index));
            return op === undefined ? undefined : { at: index, op };
        }
    }

    return undefined;
}
