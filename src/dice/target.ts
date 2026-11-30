// What a roll must reach, in any game: its total against a number, at least, more than, less than or at most, and the natural faces that decide alone.
import { DiceError, parseNotation } from "./notation.ts";
import type { DiceRoll } from "./roll-dice.ts";

/** A target: the total against a number, and the natural faces that succeed or fail whatever the total, as a natural 1 that fails. */
export interface Target
{
    operator: ">=" | ">" | "<" | "<=";
    value: number;
    faces: { face: number; succeeds: boolean; }[];
    /** The field of who rolls the number was read from, as dex in <= dex. */
    field?: string;
}

/** A target and how the roll went against it: met or not, and the natural face that decided alone, when one did. */
export interface TargetOutcome extends Target
{
    met: boolean;
    natural?: number;
}

const targetForm = 'give target as a comparison and a number, such as ">= 10" (at least), "> 10" (more than), "< 10" (less than) or "<= 10" (at most); '
    + 'after a comma, a natural face that decides alone, such as ">= 10, natural 1 fails, natural 20 succeeds"';

/** Reads a target such as ">= 15, natural 1 fails"; a name in place of the number is worked out by `valueOf`, as a field of who rolls. */
export function readTarget(text: string, valueOf: (name: string) => number): Target
{
    const [comparison, ...faces] = text.replace(/≥/g, ">=").replace(/≤/g, "<=").split(",").map((part) => part.trim());
    const compared = /^(>=|<=|>|<)\s*(\S.*)$/.exec(comparison);

    if (compared === null) {
        throw new DiceError(`"${text}" is no target: ${targetForm}.`);
    }

    const [, operator, given] = compared;
    const named = !/^[+-]?\d+$/.test(given);
    const value = named ? valueOf(given) : Number(given);
    return { operator: operator as Target["operator"], value, faces: faces.map((face) => naturalFace(face, text)), ...(named ? { field: given } : {}) };
}

/** ">= 15, natural 1 fails", "<= dex": a target as it is written, to be given again. */
export function targetText(target: Target): string
{
    return [`${target.operator} ${target.field ?? target.value}`, ...facesText(target)].join(", ");
}

/** Refuses natural faces on dice that keep more than one die, as 3d6, or a face their die never shows: a natural face is the one die's. */
export function checkTargetDice(target: Target, notation: string): void
{
    if (target.faces.length === 0) {
        return;
    }

    const terms = parseNotation(notation).filter((term) => term.kind === "dice");
    const kept = terms.reduce((sum, term) => sum + (term.keep?.count ?? term.count - (term.drop?.count ?? 0)), 0);

    if (kept !== 1) {
        throw new DiceError(`A natural face decides only a roll that keeps one die, as 1d20 or 2d20kh1; ${notation} keeps ${kept}: leave out the natural faces, and say them in the story.`);
    }

    const sides = terms[0].sides;
    const never = target.faces.find((face) => sides === "F" ? face.face < -1 || face.face > 1 : face.face < 1 || face.face > sides);

    if (never !== undefined) {
        throw new DiceError(`${notation} never shows a natural ${never.face}: give a face its die has.`);
    }
}

/** How the roll went against its target: a natural face that decides wins over the total. */
export function targetOutcome(target: Target, roll: DiceRoll): TargetOutcome
{
    const die = roll.dice.find((thrown) => thrown.dropped !== true);
    const natural = die?.faces?.[0] ?? die?.value;
    const deciding = target.faces.find((face) => face.face === natural);

    if (deciding !== undefined) {
        return { ...target, met: deciding.succeeds, natural: deciding.face };
    }

    return { ...target, met: compared(roll.total, target) };
}

/** "target >= 15: failed, on a natural 1", "target <= dex (13): succeeded": how a roll went against its target, for the master. */
export function outcomeText(outcome: TargetOutcome): string
{
    const number = outcome.field === undefined ? `${outcome.value}` : `${outcome.field} (${outcome.value})`;
    const natural = outcome.natural === undefined ? "" : `, on a natural ${outcome.natural}`;
    return `target ${[`${outcome.operator} ${number}`, ...facesText(outcome)].join(", ")}: ${outcome.met ? "succeeded" : "failed"}${natural}`;
}

/** "natural 1 fails": the faces that decide alone, as written. */
function facesText(target: Target): string[]
{
    return target.faces.map((face) => `natural ${face.face} ${face.succeeds ? "succeeds" : "fails"}`);
}

function compared(total: number, target: Target): boolean
{
    switch (target.operator) {
        case ">=":
            return total >= target.value;
        case ">":
            return total > target.value;
        case "<":
            return total < target.value;
        case "<=":
            return total <= target.value;
    }
}

/** "natural 1 fails": a face that decides alone. */
function naturalFace(text: string, whole: string): Target["faces"][number]
{
    const match = /^natural\s+([+-]?\d+)\s+(fails|succeeds)$/i.exec(text);

    if (match === null) {
        throw new DiceError(`"${text}" in "${whole}" is no natural face: write it as natural 1 fails or natural 20 succeeds; ${targetForm}.`);
    }

    return { face: Number(match[1]), succeeds: match[2].toLowerCase() === "succeeds" };
}
