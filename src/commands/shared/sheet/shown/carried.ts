import { valueNamed } from "../../../../core/text.ts";
import { carriedWeight, containerFieldOf, entryKind, entryPage, inheritedFields, isEmptyField, linksIn, type Page, readEntry, stackName, stacksOf, textsIn, validHoldersOf, weightUnit, type World } from "../../../../pages/index.ts";
import type { GameSystem } from "../../../../systems/index.ts";
import { effectiveFields } from "../effect-layer.ts";
import { carriedIn } from "../effect-values.ts";
import { formulaValue } from "../formula-scope.ts";
import { hasSheet } from "../system-fields.ts";
import type { SheetItem, SheetValue } from "./types.ts";
import { sheetValue } from "./values.ts";

/** A character's load when it is over its limit, as status says it under the rigor «rules» or «simulation» (LOAD-3): "load 230 / 210 lb, over the limit"; undefined otherwise. */
export function overLoad(world: World, system: GameSystem | undefined, page: Page): string | undefined
{
    if (system?.load === undefined || !hasSheet(world, page)) {
        return undefined;
    }

    const fields = effectiveFields(world, page);
    const load = carriedIn(fields) ?? carriedWeight(world, system.load, page);
    const limit = formulaValue(world, fields, system.load.limit);
    const value = loadValue(world, system, page, fields);
    return limit === undefined || load <= limit || value === undefined ? undefined : `load ${value.text}, over the limit`;
}

/** For an item created without a weight, its own or its base's, when the system counts loads: the AI estimates one (LOAD-1). */
export function weightlessNote(system: GameSystem | undefined, world: World, page: Page): string[]
{
    if (system?.load === undefined || page.type !== "item" || valueNamed(inheritedFields(world, page), system.load.field) !== undefined) {
        return [];
    }

    const unit = weightUnit(world, system.load.field) ?? "lb";
    return [`${page.name} has no ${system.load.field}, so it adds nothing to a load: if it weighs, estimate it from things like it, such as set ${system.load.field}="2 ${unit}".`];
}

/** What a character carries weighs, against its limit, as the sheet shows it (D-432, LOAD-2): "23 / 210 lb", in the system's unit; none when the system counts no load. */
export function loadValue(world: World, system: GameSystem, page: Page, fields: Record<string, unknown>): SheetValue | undefined
{
    if (system.load === undefined) {
        return undefined;
    }

    const load = carriedIn(fields) ?? carriedWeight(world, system.load, page);

    // Empty hands, no line: a character who carries nothing has no Equipment to show.
    if (load === 0) {
        return undefined;
    }

    // The limit is the system's formula, which reads the size's factor as the system says (LOAD-4).
    const limit = formulaValue(world, fields, system.load.limit);
    const unit = weightUnit(world, system.load.field);
    const text = `${weightText(load)}${limit === undefined ? "" : ` / ${weightText(limit)}`}${unit === undefined ? "" : ` ${unit}`}`;
    const stage = system.load.stages?.findLast((one) => (formulaValue(world, fields, one.formula) ?? 0) > 0)?.name;
    const shown = { value: Math.round(load * 10) / 10, ...(limit === undefined ? {} : { limit: Math.round(limit * 10) / 10 }), ...(stage === undefined ? {} : { stage }) };
    return { field: "load", text, marks: 0, load: shown };
}

/** The pages a character has in each list of bonds of the system, items or kinds, each with the lists it is in, as the attuned (BND-1). */
export function bondedPages(world: World, system: GameSystem, page: Page): Map<Page, string[]>
{
    const bonded = new Map<Page, string[]>();

    for (const list of Object.keys(system.bonds)) {
        for (const name of linksIn(valueNamed(page.fields, list))) {
            const found = entryPage(world, name);

            if (found !== undefined) {
                bonded.set(found, [...(bonded.get(found) ?? []), list]);
            }
        }
    }

    return bonded;
}

/** The pages a character has equipped, items or kinds (CON-12, STK-11). */
export function equippedPages(world: World, page: Page): Page[]
{
    return linksIn(page.fields.equipped).flatMap((name) => entryPage(world, name) ?? []);
}

/**
 * What a holder carries, as rows of the sheet (D-431): a stack with its count (STK-1), an item with a story of its own, 1, and below it what it holds, one level deeper, and
 * text as written; marked when equipped. Pages that are elsewhere, or not items, are left out.
 */
export function carriedRows(world: World, holder: Page, marks: { equipped: Page[]; bonds: Map<Page, string[]>; }, depth = 0, seen = new Set<Page>()): SheetItem[]
{
    const field = containerFieldOf(holder.type);
    const stacks = stacksOf(world, holder);
    const shown = new Set<Page>();

    const row = (item: string, count: string, page?: Page): SheetItem => {
        const bonds = page === undefined ? undefined : marks.bonds.get(page);
        return {
            item,
            ...(page === undefined ? {} : { page: page.name }),
            values: [{ field: "quantity", text: count, marks: 0 }],
            ...(depth === 0 ? {} : { depth, inside: holder.name }),
            ...(page !== undefined && marks.equipped.includes(page) ? { equipped: true } : {}),
            ...(bonds === undefined ? {} : { bonds }),
            ...(page !== undefined && isDocument(page) ? { document: true as const } : {}),
        };
    };

    return (field === undefined ? [] : textsIn(holder.fields[field])).flatMap((entry): SheetItem[] => {
        const counted = entryKind(world, entry);
        const stack = counted === undefined ? undefined : stacks.find((candidate) => candidate.kind === counted.kind);

        if (stack !== undefined) {
            // Two entries of a kind are one stack, shown once (STK-3).
            const first = !shown.has(stack.kind);
            shown.add(stack.kind);
            return first ? [row(stackName(stack), quantity(stack.count), stack.kind)] : [];
        }

        const read = readEntry(entry);

        if (read.shape === "text") {
            return [row(entry.trim(), "")];
        }

        const page = entryPage(world, read.page);

        if (page === undefined || page.type !== "item" || seen.has(page) || validHoldersOf(world, page)[0] !== holder) {
            return [];
        }

        seen.add(page);
        const counters = ownCounters(world, page);
        return [{ ...row(page.name, "", page), ...(counters.length === 0 ? {} : { counters }) }, ...carriedRows(world, page, marks, depth + 1, seen)];
    });
}

/** The counters of a thing's own page that have a most, as a car's structure 15/50, in the order its fields come, what it derives from included. */
function ownCounters(world: World, page: Page): SheetValue[]
{
    const fields = effectiveFields(world, page);
    return Object.entries(fields).flatMap(([field, value]) => {
        const shown = isEmptyField(value) ? undefined : sheetValue(world, fields, field, value);
        return shown?.counter?.max === undefined ? [] : [shown];
    });
}

/** A weight as the sheet writes it: whole, or with one decimal. */
function weightText(weight: number): string
{
    return String(Math.round(weight * 10) / 10);
}

/** How many there are, as the sheet shows it: blank for one, which goes without saying (Stefano, 14 October). */
function quantity(count: number): string
{
    return count === 1 ? "" : String(count);
}

/** Whether a thing is a document, as a letter: an item with a document field. */
function isDocument(page: Page): boolean
{
    const value = page.fields.document;
    return page.type === "item" && typeof value === "string" && value.trim() !== "";
}
