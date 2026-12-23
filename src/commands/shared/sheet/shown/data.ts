// The sheet's groups as data, for show and the page.
import { listItemNames, listItems, numberOf } from "../../../../core/formula/index.ts";
import { comparableText, valueNamed } from "../../../../core/text.ts";
import { baseChain, entryReference, isEmptyField, type Page, pageListType, type World } from "../../../../pages/index.ts";
import type { GameSystem, SheetGroup } from "../../../../systems/index.ts";
import { effectiveFields } from "../effect-layer.ts";
import { featureSource, givenItems, type Progression, progressionOf } from "../progression.ts";
import { hasSheet } from "../system-fields.ts";
import { entryLines, itemLines, workedFields } from "../worked-out.ts";
import { signedText, workedPartList } from "../worked-text.ts";
import { bondedPages, carriedRows, equippedPages, loadValue } from "./carried.ts";
import { entryFields, groupEntries, itemGroupList } from "./fields.ts";
import { rollWith, sheetRoll } from "./rolls.ts";
import type { SheetGroupData, SheetValue } from "./types.ts";
import { besideValue, experienceNeed, experienceProgress, givenValue, linkText, sheetValue, withFigure } from "./values.ts";

/**
 * The sheet of a player character or a companion as data, a group for each that has a value, as the character reads it, effects and formulas included (DAT-2).
 * None for other pages, which show their fields as written, with where each comes from.
 */
export function sheetData(world: World, system: GameSystem | undefined, page: Page): SheetGroupData[]
{
    if (system === undefined || !hasSheet(world, page)) {
        return [];
    }

    const fields = effectiveFields(world, page);
    const marks = markCounts(world, system, fields);
    return system.sheet.flatMap((group): SheetGroupData[] => {
        // The group of what a character carries (D-431): its purse and the other values, then a row for each thing, stack or text, with what each item holds below it.
        if (group.entries.some((entry) => comparableText(entry.field) === "inventory")) {
            const values = group.entries.filter((entry) => comparableText(entry.field) !== "inventory").flatMap((entry) => {
                const value = valueNamed(fields, entry.field);
                const most = valueNamed(system.bonds, entry.field)?.most;
                return isEmptyField(value) ? [] : [{ ...sheetValue(world, fields, entry.field, value), ...(most === undefined ? {} : { most }) }];
            });
            const items = carriedRows(world, page, { equipped: equippedPages(world, page), bonds: bondedPages(world, system, page) });
            const load = loadValue(world, system, page, fields);
            const shown = [...values, ...(load === undefined ? [] : [load])];
            return shown.length + items.length === 0 ? [] : [{ name: group.name, ...iconOf(group), values: shown, ...(items.length === 0 ? {} : { items }) }];
        }

        const list = itemGroupList(world, group);

        // A group of what the items of one list give is shown item by item, as the attacks of the weapons equipped (PRO-5).
        if (list !== undefined) {
            // The columns of the items' own pages after what they give, as a magazine's rounds, each read as its page has it. What an item gives that the system
            // rolls, as an attack, has its free roll (D-280).
            const items = itemLines(world, fields, list, entryFields(group.entries)).map((item) => ({
                item: item.item,
                values: [
                    ...item.values.map((value) => {
                        const roll = rollWith(world, system, fields, value.field, numberOf(value.value), { list, item: item.item });
                        return { ...sheetValue(world, fields, value.field, value.value), ...(roll === undefined ? {} : { roll }) };
                    }),
                    ...item.columns.map((column) => withFigure(system, sheetValue(world, column.fields, column.field, column.value), column.fields)),
                ],
            }));
            return items.length === 0 ? [] : [{ name: group.name, ...iconOf(group), values: [], items }];
        }

        const progression = progressionOf(world, fields);
        const values = groupEntries(world, system, group, fields).flatMap((entry): SheetValue[] => {
            const value = valueNamed(fields, entry.field);
            const given = givenItems(progression, entry.field);

            if (given.length > 0) {
                const listed = givenValue(world, entry.field, value, given);
                const pages = itemPages(world, page, entry.field, listed.items ?? [], progression);
                return [pages === undefined || listed.always === undefined ? listed : { ...listed, pages, always: { ...listed.always, pages: listed.always.items } }];
            }

            const beside = besideValue(world, fields, entry);
            const roll = sheetRoll(world, system, fields, entry);
            const progress = experienceProgress(world, fields, entry.field);
            const need = experienceNeed(world, fields, entry.field);
            const entries = isEmptyField(value) ? undefined : entriesOf(world, system, fields, entry.field, value);
            const pages = Array.isArray(value) ? itemPages(world, page, entry.field, value.map(String), progression) : undefined;
            return isEmptyField(value) ? [] : [{
                ...sheetValue(world, fields, entry.field, value),
                ...(pages === undefined ? {} : { pages }),
                ...entries,
                marks: marks.get(comparableText(entry.field)) ?? 0,
                ...(beside === undefined ? {} : { beside }),
                ...(beside === undefined || entry.beside === undefined ? {} : { besideField: entry.beside }),
                ...(roll === undefined ? {} : { roll }),
                ...(progress === undefined ? {} : { progress }),
                ...(need === undefined ? {} : { levelNeed: need }),
            }];
        });
        return values.length === 0 ? [] : [{ name: group.name, ...iconOf(group), values }];
    });
}

/**
 * The icon on the token of one of the party (D-414): the system's for the first item of its field that has one, by its name or by a page it derives from, as a
 * class of the campaign built on the system's; none when the system gives none.
 */
export function tokenIcon(world: World, system: GameSystem | undefined, page: Page): string | undefined
{
    const rule = system?.tokenIcons;
    const value = rule === undefined ? undefined : valueNamed(effectiveFields(world, page), rule.field);

    if (rule === undefined || isEmptyField(value)) {
        return undefined;
    }

    const iconOf = (name: string): string | undefined => valueNamed(rule.icons, name);
    const item = (name: string): Page | undefined => world.pages.find((candidate) => comparableText(candidate.name) === comparableText(name));
    return listItemNames(value).flatMap((name) => {
        const own = item(name);
        return [name, ...(own === undefined ? [] : baseChain(world, own).map((base) => base.name))];
    }).map(iconOf).find((icon) => icon !== undefined);
}

/** A group's icon, as the data of the sheet carries it: none when the system gives none. */
function iconOf(group: SheetGroup): Pick<SheetGroupData, "icon">
{
    return group.icon === undefined ? {} : { icon: group.icon };
}

/** How many marks each computed field earns (D-217, DAT-2): one for each list of the system's marks that it reads with its item, where that item changes it. */
function markCounts(world: World, system: GameSystem, fields: Record<string, unknown>): Map<string, number>
{
    const marking = new Set(system.marks.map(comparableText));

    if (marking.size === 0) {
        return new Map();
    }

    return new Map(
        workedFields(world, fields, true).map((worked) => [
            comparableText(worked.field),
            // Each list once, though a formula may read it twice, as a skill read for its proficiency and for half of it.
            new Set(worked.reads.flatMap((read) => ("item" in read && read.value === 1 && marking.has(comparableText(read.list)) ? [comparableText(read.list)] : []))).size,
        ]),
    );
}

/** Each entry of a list the system works out entry by entry, with its value and its free roll; the list's text with each entry's value beside it. */
function entriesOf(world: World, system: GameSystem, fields: Record<string, unknown>, field: string, value: unknown): Pick<SheetValue, "entries" | "text"> | undefined
{
    const lines = entryLines(world, fields, field, true);

    if (lines.length === 0) {
        return undefined;
    }

    const entries = lines.flatMap(({ item, number, worked }) => {
        const roll = typeof worked.value === "number" ? rollWith(world, system, fields, field, worked.value) : undefined;
        return typeof worked.value === "number"
            ? [{ item, ...(number === undefined ? {} : { number }), value: worked.value, text: signedText(world, field, worked.value), from: workedPartList(world, worked.reads), ...(roll === undefined ? {} : { roll }) }]
            : [];
    });
    // A list of one may be written as its entry alone.
    const texts = (Array.isArray(value) ? value : [value]).map((written) => {
        const [item] = listItems(written);
        const entry = entries.find((candidate) => item !== undefined && comparableText(candidate.item) === comparableText(item.name));
        return `${linkText(String(written).trim())}${entry === undefined ? "" : ` (${entry.text})`}`;
    });
    return { entries, text: texts.join(texts.some((text) => text.includes(",")) ? "; " : ", ") };
}

/**
 * For a list of pages of the system (SYS-14), where each item leads: its page, or its section, a feature the character's progression gives by the page that
 * gives it (PRO-4); "" for one that leads nowhere. Undefined for any other list.
 */
function itemPages(world: World, page: Page, field: string, items: string[], progression: Progression | undefined): string[] | undefined
{
    if (pageListType(world, field) === undefined) {
        return undefined;
    }

    return items.map((item) => {
        const feature = /\[\[/.test(item) ? undefined : featureSource(progression, item.trim());
        const [first] = feature?.pages ?? [];
        return first === undefined || feature === undefined ? entryReference(world, page, field, item) ?? "" : `${first.name}#${feature.title}`;
    });
}
