import { listItemNames } from "../../../../core/formula/index.ts";
import { comparableText, valueNamed } from "../../../../core/text.ts";
import { type Counter, readCounter } from "../../../../counters/index.ts";
import { declaredKind, isEmptyField, type Page, type World } from "../../../../pages/index.ts";
import type { GameSystem, SheetEntry } from "../../../../systems/index.ts";
import { experienceOf, experienceText, type LevelNeed, levelNeed } from "../experience.ts";
import { counterLimits } from "../worked-out.ts";
import { signedText } from "../worked-text.ts";
import type { Progress, SheetValue } from "./types.ts";

/** A value of the sheet as data, without marks or what is beside it: its kind, its text, a counter with its limits and the names of a list. */
export function sheetValue(world: World, fields: Record<string, unknown>, field: string, value: unknown): SheetValue
{
    const kind = declaredKind(world, field);
    const counter = counterOf(world, fields, field, value);
    const items = Array.isArray(value) ? value.map((item) => linkText(String(item).trim())) : undefined;
    return { field, ...(kind === undefined ? {} : { kind }), text: valueText(world, field, value), ...(counter === undefined ? {} : { counter }), ...(items === undefined ? {} : { items }), marks: 0 };
}

/**
 * A field's value as a counter, with the limits the field writes or the system works out (FOR-6): 18/24, or momentum 4 from -6; undefined for a number that is
 * no counter, such as str 14, and for any other value.
 */
export function counterOf(world: World, fields: Record<string, unknown>, field: string, value: unknown): Counter | undefined
{
    const kind = declaredKind(world, field);
    const read = readCounter(value);
    const limits = counterLimits(world, fields, field);
    // A field the system declares as anything else is never one, as a challenge rating of 1/4.
    const counted = kind === "counter" || (kind === undefined && (read?.max !== undefined || limits.min !== undefined || limits.max !== undefined));
    return read === undefined || !counted ? undefined : { ...limits, ...read };
}

/** A list with what the parts of the character add to it (PRO-7): the names written, then those given, apart and not counted with it. */
export function givenValue(world: World, field: string, value: unknown, given: { name: string; page: Page; }[]): SheetValue
{
    const kind = declaredKind(world, field);
    const written = listItemNames(value).filter((name) => !given.some((item) => comparableText(item.name) === comparableText(name)));
    const always = { from: [...new Set(given.map((item) => item.page.name))], items: given.map((item) => item.name) };
    return { field, ...(kind === undefined ? {} : { kind }), text: listWithGiven(world, field, written, always), items: written.map(linkText), always, marks: 0 };
}

/** "+2": the field shown beside an entry, such as str-mod by str, when it has a value; beside the points, how many the next level needs, or the level they reach (PRO-6). */
export function besideValue(world: World, fields: Record<string, unknown>, entry: SheetEntry): string | undefined
{
    const experience = comparableText(entry.field) === comparableText(world.system?.progression?.experience?.field ?? "") ? experienceOf(world, fields) : undefined;
    const text = experience === undefined ? undefined : experienceText(experience);

    if (text !== undefined) {
        return text;
    }

    const value = entry.beside === undefined ? undefined : valueNamed(fields, entry.beside);
    return entry.beside === undefined || isEmptyField(value) ? undefined : valueText(world, entry.beside, value);
}

/** " (+2)": the field shown beside an entry, such as str-mod by str, when it has a value. */
export function besideText(world: World, fields: Record<string, unknown>, entry: SheetEntry): string
{
    const beside = besideValue(world, fields, entry);
    return beside === undefined ? "" : ` (${beside})`;
}

/** A column of an item's row with the figure the system draws its counter with, given the counter and the item's fields; as it was without one. */
export function withFigure(system: GameSystem, value: SheetValue, fields: Record<string, unknown>): SheetValue
{
    const name = valueNamed(system.counterFigures, value.field);

    if (name === undefined || value.counter === undefined) {
        return value;
    }

    return { ...value, figure: { name, data: { field: value.field, text: value.text, ...value.counter, fields } } };
}

/** The experience between the points of the character's level and those of the next, for the field that counts it (PRO-6); none at the last level. */
export function experienceProgress(world: World, fields: Record<string, unknown>, field: string): Progress | undefined
{
    if (comparableText(field) !== comparableText(world.system?.progression?.experience?.field ?? "")) {
        return undefined;
    }

    const experience = experienceOf(world, fields);
    return experience?.next === undefined ? undefined : { value: experience.points, from: experience.least ?? 0, to: experience.next.points };
}

/** What the points of the field that counts the experience say of the levels (PRO-6); none for another field, or at the last level. */
export function experienceNeed(world: World, fields: Record<string, unknown>, field: string): LevelNeed | undefined
{
    const experience = comparableText(field) === comparableText(world.system?.progression?.experience?.field ?? "") ? experienceOf(world, fields) : undefined;
    return experience === undefined ? undefined : levelNeed(experience);
}

/** A value as the sheet shows it: a modifier with its sign (FOR-8), the items of a list one after the other. */
export function valueText(world: World, field: string, value: unknown): string
{
    if (typeof value === "number") {
        return signedText(world, field, value);
    }

    // Items with commas of their own are told apart by semicolons.
    if (Array.isArray(value)) {
        const items = value.map((item) => linkText(String(item).trim()));
        return items.join(items.some((item) => item.includes(",")) ? "; " : ", ");
    }

    return typeof value === "object" && value !== null ? JSON.stringify(value) : linkText(String(value).trim());
}

/** "Cleric 3" for "[[Cleric]] 3": a sheet reads as on paper, with the label of a link, or the name of its section or page, as Archery for [[Fighter#Archery]]. */
export function linkText(text: string): string
{
    return text.replace(/\[\[([^\]|#]*)(?:#([^\]|]*))?(?:\|([^\]]*))?\]\]/g, (_, page: string, section: string | undefined, label: string | undefined) => label ?? section ?? page);
}

/** "Healing Word, Guiding Bolt; always, from Life Domain: Bless, Cure Wounds": a list with what the parts add to it, apart and not counted with it (PRO-7). */
function listWithGiven(world: World, field: string, written: string[], always: { from: string[]; items: string[]; }): string
{
    const given = `always, from ${always.from.join(" and ")}: ${always.items.join(", ")}`;
    return written.length === 0 ? given : `${valueText(world, field, written)}; ${given}`;
}
