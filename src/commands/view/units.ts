// The measures of the sheets and the layers told in the units of the story (D-328, LOAD-2): the game's own text keeps the system's.
import { lengthsInUnits } from "../../core/length.ts";
import { comparableText } from "../../core/text.ts";
import { kindIn, pageNamedQuietly, poundsInKilograms, type World } from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import type { Measures } from "../shared/places/index.ts";
import type { SheetGroupData, SheetValue } from "../shared/sheet/shown/index.ts";

/** How a value a page writes in a field is told in the units of the story: a weight in the system's field of it in kilograms, the lengths of any other in metres. */
export function writtenInUnits(system: GameSystem | undefined, measures: Measures): (field: string, text: string) => string
{
    const pound = measures.units === "metric" ? system?.pound : undefined;
    const weightField = system?.load?.field;
    return (field, text) =>
        pound !== undefined && weightField !== undefined && comparableText(field) === comparableText(weightField)
            ? poundsInKilograms(text, pound)
            : lengthsInUnits(text, measures.units, measures.imperial);
}

/** A sheet with its measures told in the units of the story (D-328, LOAD-2), as the maps tell theirs: 30 ft is 9 m in metric, 6 lb is 3 kg. */
export function sheetInUnits(world: World, groups: SheetGroupData[], system: GameSystem | undefined, measures: Measures): SheetGroupData[]
{
    const field = system?.grid?.speed;
    // The load in kilograms for a player who counts in metric, with the system's pound (LOAD-2).
    const pound = system?.pound;
    const kilograms = (text: string): string => text.replace(/\d[\d,.]*/g, (number) => String(Math.round(Number(number.replaceAll(",", "")) * (pound ?? 1) * 10) / 10)).replace(/\s*\p{L}[\p{L}.]*\s*$/u, " kg");
    // The speeds the system works out are lengths too (SPD-1).
    const declared = (name: string, wanted: string): boolean => kindIn(system?.fields, name) === wanted;
    const inUnits = (text: string): string => lengthsInUnits(text, measures.units, measures.imperial);
    const written = writtenInUnits(system, measures);

    // What is beside a length is told in the same units, as the speed written beside the one worked out, and left out when it says the same.
    const lengthTold = ({ beside, ...value }: SheetValue): SheetValue => {
        const text = inUnits(value.text);
        const shownBeside = beside === undefined ? undefined : inUnits(beside);
        return { ...value, text, ...(shownBeside === undefined || shownBeside === text ? {} : { beside: shownBeside }) };
    };

    // An item that names a page keeps its name, a rope of 50 feet too: the page finds it by that.
    const itemTold = (field: string, item: string): string => (pageNamedQuietly(world, item) === undefined ? written(field, item) : item);

    const told = (value: SheetValue): SheetValue =>
        (field !== undefined && comparableText(value.field) === comparableText(field)) || declared(value.field, "length")
            ? lengthTold(value)
            : (value.field === "load" || declared(value.field, "weight")) && measures.units === "metric" && pound !== undefined
            ? { ...value, text: kilograms(value.text), ...(value.load === undefined ? {} : { load: inKilograms(value.load, pound) }) }
            : value.kind === "text"
            // A text a page writes, as a creature's swim or an item's weight.
            ? { ...value, text: written(value.field, value.text) }
            : value.items !== undefined
            ? { ...value, items: value.items.map((item) => itemTold(value.field, item)) }
            : value;
    return groups.map((group) => ({ ...group, values: group.values.map(told), ...(group.items === undefined ? {} : { items: group.items.map((item) => ({ ...item, values: item.values.map(told) })) }) }));
}

/** A load's numbers in kilograms, at the system's pound (LOAD-2). */
function inKilograms(load: NonNullable<SheetValue["load"]>, pound: number): NonNullable<SheetValue["load"]>
{
    const kilograms = (weight: number): number => Math.round(weight * pound * 10) / 10;
    return { ...load, value: kilograms(load.value), ...(load.limit === undefined ? {} : { limit: kilograms(load.limit) }) };
}
