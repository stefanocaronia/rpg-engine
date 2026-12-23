import { comparableText, valueNamed } from "../../../../core/text.ts";
import { readCounter } from "../../../../counters/index.ts";
import { isEmptyField, type Page, type World } from "../../../../pages/index.ts";
import type { GameSystem } from "../../../../systems/index.ts";
import { effectiveFields } from "../effect-layer.ts";
import { givenItems, progressionOf } from "../progression.ts";
import { hasSheet } from "../system-fields.ts";
import { entryLines, itemLines, workedFields, workedMaximum } from "../worked-out.ts";
import { signedText, workedLine, workedParts } from "../worked-text.ts";
import { sheetData } from "./data.ts";
import { entryFields, groupEntries, itemGroupList } from "./fields.ts";
import type { SheetGroupData } from "./types.ts";
import { besideText, givenValue, valueText } from "./values.ts";

/** "Abilities: str 14 (+2) · dex 12 (+1)…": the sheet as the chat gives it, a line for each group. */
export function sheetText(groups: SheetGroupData[]): string[]
{
    return groups.map((group) => {
        const values = group.values.map((value) => `${value.field} ${value.text}${value.marks === 0 ? "" : ` ${"●".repeat(value.marks)}`}${value.beside === undefined ? "" : ` (${value.beside})`}`);
        const items = (group.items ?? []).map((item) => {
            const text = `${item.item}${item.values.map((value) => value.text).filter((text) => text !== "").map((text) => ` ${text}`).join(",")}${item.equipped === true ? " (equipped)" : ""}`;
            return (item.depth ?? 0) > 0 ? `${"› ".repeat(item.depth ?? 0)}${text}` : text;
        });
        return `${group.name}: ${[...values, ...items].join(" · ")}`;
    });
}

/** The sheet of a player character or a companion as the chat gives it (DAT-2): sheetData as text. */
export function sheetLines(world: World, system: GameSystem | undefined, page: Page): string[]
{
    return sheetText(sheetData(world, system, page));
}

/**
 * A group of a character's sheet, by the name the system gives it, with how each value is made (FOR-8): "insight +5: wis-mod +3, proficiency +2, Insight in
 * skill-proficiencies", for show Page#Group. Undefined when the system's sheet has no group by that name.
 */
export function sheetGroup(world: World, system: GameSystem | undefined, page: Page, name: string): { name: string; lines: string[]; } | undefined
{
    const group = system === undefined || !hasSheet(world, page) ? undefined : system.sheet.find((candidate) => comparableText(candidate.name) === comparableText(name.trim()));

    if (system === undefined || group === undefined) {
        return undefined;
    }

    const fields = effectiveFields(world, page);
    const list = itemGroupList(world, group);

    if (list !== undefined) {
        const items = itemLines(world, fields, list, entryFields(group.entries), true);
        const lines = items.map((item) => `${item.item}: ${[...item.values.map((value) => workedLine(world, value)), ...item.columns.map((column) => `${column.field} ${valueText(world, column.field, column.value)}`)].join("; ")}`);
        const empty = `${page.name} has nothing in ${group.name} yet: the pages of the items in its ${list} give it, as ${entryFields(group.entries).join(" and ")}.`;
        return { name: group.name, lines: lines.length === 0 ? [empty] : lines };
    }

    const worked = workedFields(world, fields, true);
    const lines = groupEntries(world, system, group, fields).flatMap((entry) => {
        const value = valueNamed(fields, entry.field);
        const computed = worked.find((candidate) => comparableText(candidate.field) === comparableText(entry.field));

        if (computed !== undefined) {
            return [workedLine(world, computed)];
        }

        const given = givenItems(progressionOf(world, fields), entry.field);

        if (given.length > 0) {
            return [`${entry.field} ${givenValue(world, entry.field, value, given).text}`];
        }

        if (isEmptyField(value)) {
            return [];
        }

        // "languages Streetslang 9: int +5, Streetslang 2 in languages; Italian 11: …": each entry the system works out, with what it comes from.
        const entries = entryLines(world, fields, entry.field, true);

        if (entries.length > 0) {
            return entries.map(({ item, worked }) => `${entry.field} ${item} ${signedText(world, entry.field, worked.value)}: ${workedParts(world, worked.reads)}`);
        }

        const maximum = readCounter(value) === undefined ? undefined : workedMaximum(world, fields, entry.field);
        const parts = maximum === undefined ? "" : workedParts(world, maximum.reads);
        return [`${entry.field} ${valueText(world, entry.field, value)}${besideText(world, fields, entry)}${parts === "" ? "" : `: the maximum from ${parts}`}`];
    });
    return { name: group.name, lines: lines.length === 0 ? [`${page.name} has nothing in ${group.name} yet.`] : lines };
}
