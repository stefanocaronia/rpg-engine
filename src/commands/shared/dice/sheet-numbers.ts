import type { Context } from "../../../core/context.ts";
import { numberOf } from "../../../core/formula/index.ts";
import { comparableText, sameName, valueNamed } from "../../../core/text.ts";
import { diceProblem, parseNotation } from "../../../dice/index.ts";
import { declaredKind, findPage, type Page, pagesWithName, type World } from "../../../pages/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { campaignWorld, missingSystemHint } from "../campaign/world.ts";
import { copyPage, readOpenScene } from "../scene/scene.ts";
import { effectiveFields } from "../sheet/effect-layer.ts";
import { itemList } from "../sheet/system-fields.ts";
import { workedFields } from "../sheet/worked-out.ts";
import { signedText } from "../sheet/worked-text.ts";

/** The dice a game system rolls a number of its sheet with, for an example: that field's, else its first; 2d6 without them (D-280, D-514). */
export function sheetDiceOf(system: GameSystem | undefined, field?: string): string
{
    const dice = Object.entries(system?.sheetDice ?? {});
    const own = field === undefined ? undefined : dice.find(([listed]) => comparableText(listed) === comparableText(field))?.[1];
    return own ?? dice[0]?.[1] ?? "2d6";
}

/**
 * The page of who rolls, a character or a copy in the open scene, with its world; undefined when who names neither, as a free label does. Without names to
 * read, a name two pages share is a label too: the roll needs no sheet.
 */
export function rollerOf(root: string, context: Context, who: string | undefined, readsSheet: boolean): { world: World; page: Page; } | undefined
{
    if (who === undefined) {
        return undefined;
    }

    const world = campaignWorld(root, context);
    const named = pagesWithName(world, who);
    const page = readsSheet ? findPage(world, who) : named.length === 1 ? named[0] : undefined;

    if (page !== undefined) {
        return { world, page };
    }

    const { scene } = readOpenScene(root);
    const copy = scene === undefined ? undefined : sameName(Object.keys(scene.copies), who);
    return scene === undefined || copy === undefined ? undefined : { world, page: copyPage(copy, scene.copies[copy]) };
}

/** Whether a notation names a field, such as athletics in 1d20+athletics (DAT-8). */
export function hasNames(notation: string): boolean
{
    return [...notation.matchAll(namePattern)].some((match) => !diePattern.test(notation.slice((match.index ?? 0) + match[1].length + match[2].length)));
}

/** The notation with each name of a field as 0, to tell whether it is dice before a sheet is read: 1d20+athletics as 1d20+0. */
export function namesAsZero(notation: string): string
{
    return notation.replace(namePattern, (whole: string, sign: string, space: string, name: string, offset: number) => (diePattern.test(notation.slice(offset + sign.length + space.length)) ? whole : whole.replace(name, "0")));
}

/** The notation with each name of a field replaced by its value on the sheet of who rolls, effects and formulas included, and the values taken (DAT-8). */
export function withSheetValues(given: string, roller: { world: World; page: Page; } | undefined, who: string | undefined, system: GameSystem | undefined): { notation: string; taken: Record<string, number>; }
{
    const taken: Record<string, number> = {};
    const fields = roller === undefined ? undefined : effectiveFields(roller.world, roller.page);
    const notation = fields === undefined ? given : withNumbersApart(given, fields);
    const replaced = notation.replace(namePattern, (whole: string, sign: string, space: string, written: string, offset: number) => {
        if (diePattern.test(notation.slice(offset + sign.length + space.length))) {
            return whole;
        }

        // "sleight of hand": a name of several words, which a notation cannot hold.
        const words = /^\s+[A-Za-z]/.test(notation.slice(offset + whole.length));
        const name = modifierBeside(roller, system, fields, written) ?? written;
        checkSheetDice(roller, system, notation, name);
        const value = sheetValue(roller, fields, name, who, words, system);
        taken[name] = value;
        const negative = (sign === "-") !== (value < 0);
        return `${negative ? "-" : sign === "" ? "" : "+"}${Math.abs(value)}`;
    });
    return { notation: replaced, taken };
}

/** The notation with a number glued to a name taken as what it subtracts, notice-1 as notice - 1, where the sheet has a notice and no notice-1 (T-624). */
function withNumbersApart(notation: string, fields: Record<string, unknown>): string
{
    return notation.replace(namePattern, (whole: string, sign: string, space: string, name: string) => {
        const [, field, number] = /^(.+?)-(\d+)$/.exec(name) ?? [];
        return field === undefined || valueNamed(fields, name) !== undefined || valueNamed(fields, field) === undefined ? whole : `${sign}${space}${field} - ${number}`;
    });
}

/** The whole number a field holds on the sheet of who rolls; refused, with the numbers it has, when there is no sheet or it holds none. */
export function sheetValue(roller: { world: World; page: Page; } | undefined, fields: Record<string, unknown> | undefined, name: string, who: string | undefined, words: boolean, system: GameSystem | undefined): number
{
    const page = roller?.page;

    if (roller === undefined || fields === undefined || page === undefined) {
        throw new Error(
            who === undefined
                ? `"${name}" is no die: to take it from a sheet, give who rolls, such as who Bruna; or give the number, such as ${sheetDiceOf(system)}+2.`
                : `There is no page named ${who}, nor a copy of that name in the open scene, to take ${name} from: give who as the name of a character, or the number in the notation.`,
        );
    }

    const value = valueNamed(fields, name);
    const number = numberOf(value);

    if (value === undefined) {
        // Only numbers: a class's martial-arts 1d6 or its features are no bonus (PRO-2).
        const numbers = workedFields(roller.world, fields).filter((worked) => numberOf(worked.value) !== undefined).map((worked) => `${worked.field} ${signedText(roller.world, worked.field, worked.value)}`);
        const has = numbers.length === 0 ? "" : ` Its numbers: ${numbers.join(", ")}.`;
        // The master's own field in the example, as athletics - 1 for athletics-1.
        const subtracted = /^(.+)-(\d+)$/.exec(name);
        const subtraction = subtracted === null ? "" : ` To subtract, put spaces around the minus, such as ${sheetDiceOf(system, subtracted[1])}+${subtracted[1]} - ${subtracted[2]}.`;
        const hyphens = words ? " A name of several words is written with hyphens, such as sleight-of-hand." : "";
        throw new Error(`${page.name} has no ${name}.${has} Give one of them, or the number, such as ${sheetDiceOf(system)}+2.${subtraction}${hyphens}${missingSystemHint(roller.world)}`);
    }

    // One value for each item of a list, as the attacks of two weapons (PRO-5): the roll takes the number of the one used.
    const list = itemList(roller.world, name);
    const first = typeof value === "string" ? /[+-]\d+/.exec(value)?.[0] : undefined;

    if (number === undefined && list !== undefined && first !== undefined) {
        throw new Error(`${name} on ${page.name} is ${JSON.stringify(value)}, one for each item in its ${list}: give the number of the one used, such as ${sheetDiceOf(system, name)}${first}.`);
    }

    if (number === undefined || !Number.isInteger(number)) {
        throw new Error(`${name} on ${page.name} is ${JSON.stringify(value)}, not a whole number: give the number in the notation.`);
    }

    return number;
}

/** The dice of a notation, without its numbers, to tell whether two throw the same. */
export function diceKey(notation: string): string
{
    return JSON.stringify(parseNotation(notation).filter((term) => term.kind === "dice"));
}

/**
 * The modifier a roll adds where it names the score the sheet shows it beside, as str-mod for str (DAT-2, DAT-8): the sheet reads "str 14 (+2)", and a master
 * writes the name it reads. Undefined for any other name, and where who rolls has no such number.
 */
function modifierBeside(roller: { world: World; page: Page; } | undefined, system: GameSystem | undefined, fields: Record<string, unknown> | undefined, name: string): string | undefined
{
    // Only a modifier, as str-mod; not a speed with the one written beside it (SPD-1).
    const beside = system?.sheet.flatMap((group) => group.entries).find((entry) => entry.beside !== undefined && comparableText(entry.field) === comparableText(name))?.beside;
    return beside !== undefined && roller !== undefined && declaredKind(roller.world, beside) === "modifier" && numberOf(valueNamed(fields ?? {}, beside)) !== undefined ? beside : undefined;
}

/**
 * Refuses a number of the sheet rolled with the dice the system gives others of it, as an initiative on a plain die rolled with the dice of a check (DAT-8): a
 * slip between two of the sheet's own dice. Dice the system gives no number, as those a rule changes, pass.
 */
function checkSheetDice(roller: { page: Page; } | undefined, system: GameSystem | undefined, notation: string, name: string): void
{
    const dice = Object.entries(system?.sheetDice ?? {}).map(([field, text]) => ({ field: comparableText(field), text, key: diceKey(text) }));
    const own = dice.find((entry) => entry.field === comparableText(name));
    const thrown = own === undefined || diceProblem(namesAsZero(notation)) !== undefined ? undefined : diceKey(namesAsZero(notation));

    if (roller === undefined || own === undefined || thrown === undefined || thrown === own.key) {
        return;
    }

    const others = dice.find((entry) => entry.key === thrown && diceSidesOf(entry.text) === diceSidesOf(own.text));
    // Two numbers of different dice in one roll: whose they are is the master's to say.
    const mixed = [...notation.matchAll(namePattern)].some((match) => dice.some((entry) => entry.key === thrown && entry.field === comparableText(match[3])));

    if (others !== undefined && !mixed) {
        throw new Error(
            `The sheet of the system ${
                system?.name ?? ""
            } rolls ${name} with ${own.text}, not with ${others.text}, the dice of its other numbers: roll it with ${own.text}, the rest as it is. Where a rule changes its dice this time, give the number in place of its name. Nothing rolled.`,
        );
    }
}

/** How many dice, of how many sides, the terms of a notation throw. */
function diceSidesOf(notation: string): string
{
    return parseNotation(notation).flatMap((term) => (term.kind === "dice" ? [`${term.count}d${term.sides}`] : [])).join("+");
}

// A name in a notation, at the start of a term: a field of the sheet of who rolls, such as athletics or sleight-of-hand (DAT-8). A hyphen inside a name is the
// name's, as in formulas (FOR-2); a die such as d20 or dF is no name.
const namePattern = /(^|[+-])(\s*)(\p{L}[\p{L}0-9]*(?:-[\p{L}0-9]+)*)/gu;
const diePattern = /^\d*d(\d+|%|F)/i;
