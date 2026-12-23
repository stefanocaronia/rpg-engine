import { comparableText, valueNamed } from "../../../../core/text.ts";
import { baseChain, declaredKind, isEmptyField, isStandardField, type Page, type World } from "../../../../pages/index.ts";
import type { GameSystem } from "../../../../systems/index.ts";
import { effectiveFields } from "../effect-layer.ts";
import type { SheetGroupData, SheetValue } from "./types.ts";
import { sheetValue, valueText } from "./values.ts";

/**
 * The stat block of a companion who keeps no sheet, as the creature it derives from writes it (D-275): one group named after the creature, with the fields the
 * game system declares, in the order the creature writes them, as the companion reads them, and beside a field what the sheet shows beside it, such as str-mod
 * by str. None for a page that derives from no creature.
 */
export function statBlock(world: World, system: GameSystem | undefined, page: Page): SheetGroupData[]
{
    const creature = baseChain(world, page).find((base) => base.type === "creature");
    return creature === undefined ? [] : declaredBlock(world, system, page, creature.name);
}

/**
 * The numbers of a character who keeps no sheet, or of a creature, as the author of a campaign for writing reads them (AUT-6): the stat block of the creature
 * it is or derives from, with what it adds; else the fields the game system declares that it writes, in a group named after it.
 */
export function authorBlock(world: World, system: GameSystem | undefined, page: Page): SheetGroupData[]
{
    const creature = [page, ...baseChain(world, page)].find((holder) => holder.type === "creature");
    return declaredBlock(world, system, page, (creature ?? page).name);
}

/**
 * What a thing's or a topic's page says of it as data, for its card on the dashboard (D-573, D-581): the fields the system declares, of its own and of the
 * pages it derives from, as damage and weight or a spell's range; never the formulas it gives who holds it, as an attack, nor a bonus of 0. None for any other page.
 */
export function thingBlock(world: World, system: GameSystem | undefined, page: Page): SheetGroupData[]
{
    if (system === undefined || (page.type !== "item" && page.type !== "topic")) {
        return [];
    }

    const fields = effectiveFields(world, page);
    const given = new Set(Object.values(system.itemFormulas).flat().map(comparableText));
    const names = [...new Set([...baseChain(world, page)].reverse().concat(page).flatMap((holder) => Object.keys(holder.fields)))];
    const values = names.flatMap((field): SheetValue[] => {
        const value = valueNamed(fields, field);
        const kind = declaredKind(world, field);

        if (kind === undefined || isStandardField(page.type, field) || given.has(comparableText(field)) || isEmptyField(value) || (kind === "bonus" && Number(value) === 0)) {
            return [];
        }

        return [sheetValue(world, fields, field, value)];
    });
    return values.length === 0 ? [] : [{ name: page.name, values }];
}

/** The fields the game system declares of a page and of what it derives from, in the order the root writes them, as one group by this name; none without any. */
function declaredBlock(world: World, system: GameSystem | undefined, page: Page, name: string): SheetGroupData[]
{
    if (system === undefined) {
        return [];
    }

    const fields = effectiveFields(world, page);
    const besides = new Map(system.sheet.flatMap((group) => group.entries).flatMap((entry): [string, string][] => (entry.beside === undefined ? [] : [[comparableText(entry.field), entry.beside]])));
    // From the creature at the root of the chain to the companion: the order of the stat block, then what the companion adds.
    const names = [...new Set([...baseChain(world, page)].reverse().concat(page).flatMap((holder) => Object.keys(holder.fields)))];
    const values = names.flatMap((field): SheetValue[] => {
        const value = valueNamed(fields, field);

        if (declaredKind(world, field) === undefined || isStandardField(page.type, field) || isEmptyField(value)) {
            return [];
        }

        const besideField = besides.get(comparableText(field));
        const besideValue = besideField === undefined ? undefined : valueNamed(fields, besideField);
        const beside = besideField === undefined || isEmptyField(besideValue) ? undefined : valueText(world, besideField, besideValue);
        return [{ ...sheetValue(world, fields, field, value), ...(beside === undefined ? {} : { beside }) }];
    });
    return values.length === 0 ? [] : [{ name, values }];
}
