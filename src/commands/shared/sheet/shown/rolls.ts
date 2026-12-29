import { type Formula, numberOf } from "../../../../core/formula/index.ts";
import { comparableText, valueNamed } from "../../../../core/text.ts";
import { DiceError, notationParts, parseNotation } from "../../../../dice/index.ts";
import type { World } from "../../../../pages/index.ts";
import type { GameSystem, SheetEntry } from "../../../../systems/index.ts";
import { formulaValue, itemFormulaValue } from "../formula-scope.ts";
import type { SheetRoll } from "./types.ts";

/**
 * The free roll of an entry of the sheet (D-280): the dice the system rolls its number with, or the number beside it, as str-mod by str; none for a text. Other
 * dice when the system's formula says so, as Stealth with disadvantage in heavy armor (D-445).
 */
export function sheetRoll(world: World, system: GameSystem, fields: Record<string, unknown>, entry: SheetEntry): SheetRoll | undefined
{
    for (const field of [entry.field, entry.beside].filter((candidate) => candidate !== undefined)) {
        const roll = rollWith(world, system, fields, field, numberOf(valueNamed(fields, field)));

        if (roll !== undefined) {
            return roll;
        }
    }

    return undefined;
}

/**
 * The free roll of a number with the dice the system rolls a field with, as each entry of languages with the dice of languages; none without dice or number. On
 * a row of an item, as a weapon's attack, the odds are that item's (DAT-15).
 */
export function rollWith(world: World, system: GameSystem, fields: Record<string, unknown>, field: string, number: number | undefined, row?: { list: string; item: string; }): SheetRoll | undefined
{
    const usual = valueNamed(system.sheetDice, field);
    const odds = usual === undefined ? undefined : oddsOf(world, system, fields, field, row);
    const better = (odds?.better.length ?? 0) > 0;
    const worse = (odds?.worse.length ?? 0) > 0;
    const dice = better === worse ? usual : better ? system.sheetOdds?.better : system.sheetOdds?.worse;
    const sides = dice === undefined ? undefined : diceSides(dice);

    if (dice === undefined || sides === undefined || number === undefined) {
        return undefined;
    }

    const why = odds === undefined ? undefined : { better: odds.better.flatMap((entry) => entry.why ?? []), worse: odds.worse.flatMap((entry) => entry.why ?? []) };
    const shownWhy = why === undefined || why.better.length + why.worse.length === 0 ? {} : { odds: { better: [...new Set(why.better)], worse: [...new Set(why.worse)] } };
    const notation = number === 0 ? dice : `${dice}${number > 0 ? "+" : "-"}${Math.abs(number)}`;
    const words = notationParts(notation);
    return { notation, dice: sides, modifier: number, ...shownWhy, ...(words === undefined ? {} : { words }) };
}

/** The sides of each die a sheet's dice throw before rerolls and explosions, as 2d6+1d4 is 6, 6, 4; none for dice the system writes that do not read (its checks say why). */
function diceSides(dice: string): number[] | undefined
{
    try {
        return parseNotation(dice).flatMap((term) => (term.kind === "dice" ? Array.from({ length: term.count }, () => term.sides) : [])).filter((sides): sides is number => sides !== "F");
    } catch (error) {
        if (error instanceof DiceError) {
            return undefined;
        }

        throw error;
    }
}

/**
 * What makes a field's roll better and what makes it worse, by the system's formulas above 0 (D-445): its entries of each, which cancel out when both have one;
 * undefined when the system has no odds. On an item's row each formula reads the item's own fields first, then those of who lists it (DAT-15).
 */
function oddsOf(world: World, system: GameSystem, fields: Record<string, unknown>, field: string, row?: { list: string; item: string; }): { better: OddsEntry[]; worse: OddsEntry[]; } | undefined
{
    const odds = system.sheetOdds;

    if (odds === undefined) {
        return undefined;
    }

    const when = odds.when.filter((entry) => entry.fields.some((listed) => comparableText(listed) === comparableText(field)));
    const value = (formula: Formula): number | undefined => (row === undefined ? formulaValue(world, fields, formula) : itemFormulaValue(world, fields, row, formula));
    const above = (formula: Formula | undefined): boolean => formula !== undefined && (value(formula) ?? 0) > 0;
    return { better: when.filter((entry) => above(entry.better)), worse: when.filter((entry) => above(entry.worse)) };
}

/** Whether each entry of the system's odds holds on these fields, better and worse, whatever the field (D-445): to compare two sheets. */
export function rollOdds(world: World, system: GameSystem | undefined, fields: Record<string, unknown>): boolean[]
{
    return (system?.sheetOdds?.when ?? []).flatMap((entry) => [entry.better, entry.worse].map((formula) => formula !== undefined && (formulaValue(world, fields, formula) ?? 0) > 0));
}

type OddsEntry = NonNullable<GameSystem["sheetOdds"]>["when"][number];
