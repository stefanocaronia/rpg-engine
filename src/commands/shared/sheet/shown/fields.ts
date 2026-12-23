import { comparableText, valueNamed } from "../../../../core/text.ts";
import { isEmptyField, type Page, type World } from "../../../../pages/index.ts";
import { fieldName } from "../../../../progression/index.ts";
import type { GameSystem, SheetEntry, SheetGroup } from "../../../../systems/index.ts";
import { effectiveFields } from "../effect-layer.ts";
import { progressionOf } from "../progression.ts";
import { hasSheet, isUse, itemList } from "../system-fields.ts";

/** The names of the groups of a character's sheet, for a message; none for a page that shows no sheet. */
export function sheetGroupNames(world: World, system: GameSystem | undefined, page: Page): string[]
{
    return system === undefined || !hasSheet(world, page) ? [] : system.sheet.map((group) => group.name);
}

/**
 * The fields the sheet of a character shows (DAT-2), those the rows of its classes give included (PRO-4), and what the items of its lists give (PRO-5), which
 * show leaves out of the fields as written; none for a page that shows no sheet.
 */
export function sheetFieldNames(world: World, system: GameSystem | undefined, page: Page): string[]
{
    if (system === undefined || !hasSheet(world, page)) {
        return [];
    }

    const fields = effectiveFields(world, page);
    const shown = entryFields(system.sheet.flatMap((group) => groupEntries(world, system, group, fields)));
    // What the items of a list the sheet shows give is part of the values that read it, as an armor's armor-class in ac (PRO-5).
    const given = Object.entries(system.itemFormulas).filter(([list]) => shown.some((field) => comparableText(field) === comparableText(list)) || comparableText(list) === comparableText(system.progression?.list ?? "")).flatMap((
        [, names],
    ) => names);
    return [...shown, ...given.filter((field) => !shown.some((other) => comparableText(other) === comparableText(field)))];
}

/**
 * The entries of a group: those the system lists, and in the group of the features those the rows of the character's classes give, in order (PRO-4), then the
 * uses it has that no other group shows, such as channel-divinity (DAT-9).
 */
export function groupEntries(world: World, system: GameSystem, group: SheetGroup, fields: Record<string, unknown>): SheetEntry[]
{
    const features = system.progression === undefined ? undefined : fieldName(system.progression.features);

    if (features === undefined || !group.entries.some((entry) => comparableText(entry.field) === comparableText(features))) {
        return group.entries;
    }

    const listed = new Set(entryFields(system.sheet.flatMap((other) => other.entries)).map(comparableText));
    const rows = (progressionOf(world, fields)?.values ?? []).map((value) => value.field).filter((field) => !listed.has(comparableText(field)));
    const uses = Object.keys(world.system?.formulas?.counters ?? {}).filter((field) =>
        isUse(world, field) && !listed.has(comparableText(field)) && !rows.some((row) => comparableText(row) === comparableText(field)) && !isEmptyField(valueNamed(fields, field))
    );
    return [...group.entries, ...[...rows, ...uses].map((field) => ({ field, optional: true }))];
}

export function entryFields(entries: SheetEntry[]): string[]
{
    return entries.flatMap((entry) => (entry.beside === undefined ? [entry.field] : [entry.field, entry.beside]));
}

/** Every field the sheet shows, as names are compared. */
export function sheetFields(system: GameSystem): Set<string>
{
    return new Set(entryFields(system.sheet.flatMap((group) => group.entries)).map(comparableText));
}

/** The list whose items' formulas give every field of a group, as equipped for the attacks; undefined for any other group (PRO-5). */
export function itemGroupList(world: World, group: SheetGroup): string | undefined
{
    const lists = [...new Set(entryFields(group.entries).map((field) => itemList(world, field)))];
    return lists.length === 1 ? lists[0] : undefined;
}
