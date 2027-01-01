// What a list of things holds (D-661, LIM-3, LIM-4): the most the system's formula works out on who holds, and what each thing takes, once for each piece of a
// stack; a container's contents, and what a character has equipped, as the hands. A thing that writes nothing takes nothing, as a file in a cyberdeck or a
// worn armor; a list whose most has no value, as a cart's, holds all.
import { numberOf } from "../../../core/formula/index.ts";
import type { Problem } from "../../../core/problem.ts";
import { comparableText, valueNamed } from "../../../core/text.ts";
import {
    baseChain,
    containerFieldOf,
    entriesWeight,
    type FieldChange,
    holdsWeightless,
    inheritedFields,
    type MovePlan,
    type Page,
    pagesWithName,
    type PageType,
    readEntry,
    systemPageNamed,
    textsIn,
    thingListsOf,
    weightUnit,
    type World,
} from "../../../pages/index.ts";
import { effectiveFields } from "./effect-layer.ts";
import { formulaValue } from "./formula-scope.ts";
import { fieldsAfter } from "./limits.ts";

/**
 * Refuses a write that would bring a list of things past what it holds (LIM-3, LIM-4), before anything is written: how much is free, and how much the things
 * take. Only the lists the write gives: one already past it by hand stays, for validate to flag.
 */
export function checkCapacity(world: World, page: Page | undefined, change: FieldChange): void
{
    const touched = (field: string): boolean => [change.set, change.add].some((values) => Object.keys(values ?? {}).some((key) => comparableText(key) === field));
    const fields = thingListsOf(page?.type).filter(touched);

    if (page === undefined || fields.length === 0) {
        return;
    }

    const after = fieldsAfter(effectiveFields(world, page), change);

    for (const field of fields) {
        checkRoom(world, { name: page.name, type: page.type, fields: after }, field, textsIn(valueNamed(page.fields, field)), textsIn(valueNamed(after, field)), "Nothing changed.");
    }
}

/** Refuses what a move, or a write with in, would bring into a container past what it holds (LIM-3): whole pages, and the pieces of stacks. */
export function checkMoveRoom(world: World, destination: Page, pages: Page[], pieces: { kind: Page; count: number; }[], ending: string): void
{
    const field = containerFieldOf(destination.type);

    if (field === undefined) {
        return;
    }

    const before = textsIn(valueNamed(destination.fields, field));
    const listed = (page: Page): boolean => before.some((entry) => comparableText(readEntryPage(entry) ?? "") === comparableText(page.name));
    const coming = [...pages.filter((page) => !listed(page)).map((page) => `[[${page.name}]]`), ...pieces.map((piece) => `[[${piece.kind.name}]] ${piece.count}`)];
    checkRoom(world, { name: destination.name, type: destination.type, fields: effectiveFields(world, destination) }, field, before, [...before, ...coming], ending);
}

/** Refuses edits of containers, as a trade's or a stack's change, that would bring one past what it holds (LIM-3): what goes out in the same edits makes room. */
export function checkEditsRoom(world: World, edits: MovePlan["edits"]): void
{
    for (const holder of new Set(edits.map((edit) => edit.holder))) {
        const field = containerFieldOf(holder.type);

        if (field === undefined) {
            continue;
        }

        const before = textsIn(valueNamed(holder.fields, field));
        const after = edits.filter((edit) => edit.holder === holder && comparableText(edit.field) === field).reduce((entries, { remove, add, stacks }) => {
            const set = (stacks ?? []).filter((stack) => stack.count > 0).map((stack) => `[[${stack.kind}]] ${stack.count}`);
            const counted = (entry: string): boolean => (stacks ?? []).some((stack) => comparableText(stack.kind) === comparableText(readEntryPage(entry) ?? ""));
            return [...entries.filter((entry) => !remove.includes(entry) && !counted(entry)), ...add, ...set];
        }, before);
        checkRoom(world, { name: holder.name, type: holder.type, fields: effectiveFields(world, holder) }, field, before, after, "Nothing changed.");
    }
}

/** Whether an item is made to hold others: the system gives it room for them, says that what it holds weighs nothing, or its base writes a contains, empty too. */
export function isMadeToHold(world: World, item: Page): boolean
{
    const load = world.system?.load;
    const field = containerFieldOf(item.type) ?? "";
    return (roomOf(world, field, effectiveFields(world, item))?.most ?? 0) > 0
        || (load !== undefined && holdsWeightless(world, load, item))
        || baseChain(world, item).some((base) => valueNamed(base.fields, field) !== undefined);
}

/** Lists of things written by hand past what they hold (LIM-3, LIM-4): a container's contents, and what a character has equipped. */
export function capacityProblems(world: World): Problem[]
{
    return world.pages.filter((page) => page.system === undefined).flatMap((page) =>
        thingListsOf(page.type).flatMap((field): Problem[] => {
            const rule = capacityOf(world, field);
            const entries = textsIn(valueNamed(page.fields, field));
            const total = rule === undefined ? 0 : taken(world, entries, rule.each);
            // Most lists take nothing, as a place's: the sheet is worked out only for those that do.
            const room = total === 0 ? undefined : roomOf(world, field, effectiveFields(world, page));

            if (room === undefined || total <= room.most) {
                return [];
            }

            const last = readEntryPage(entries.at(-1) ?? "") ?? "";
            const fix = field === containerFieldOf(page.type) ? `move, page ${last}, to <where it goes>` : `write, page ${page.name}, remove ${field}=[[${last}]]`;
            return [{ path: page.path, message: `${page.name} holds ${total} ${unitOf(world, room.each)} in ${field}, more than ${room.most}, the most.`, fix }];
        })
    );
}

function checkRoom(world: World, holder: { name: string; type?: PageType; fields: Record<string, unknown>; }, field: string, before: string[], after: string[], ending: string): void
{
    const room = roomOf(world, field, holder.fields);

    if (room === undefined) {
        return;
    }

    const was = taken(world, before, room.each);
    const will = taken(world, after, room.each);

    // Only what brings the total up, and past the most: taking out of a container written past it is never refused.
    if (will <= room.most || will <= was) {
        return;
    }

    // What comes in by its pieces, as a second chip written beside the first or as a stack that grows.
    const comingNames = [...new Set(after.map((entry) => readEntryPage(entry) ?? entry))].filter((name) => piecesNamed(after, name) > piecesNamed(before, name));
    const coming = comingNames.join(", ");
    const takes = comingNames.length > 1 ? "take" : "takes";
    const free = Math.max(0, room.most - was);
    const unit = unitOf(world, room.each);

    // What a character has equipped, as its hands: what holds them now, to take out first (LIM-4).
    if (field !== containerFieldOf(holder.type)) {
        const holding = takers(world, before, room.each).join(", ");
        const now = holding === "" ? "" : ` (${holding})`;
        throw new Error(`${holder.name} has ${room.most} ${unit} for ${field}, ${free} free${now}, and ${coming} ${takes} ${will - was}: take something out of ${field} first. ${ending}`);
    }

    throw new Error(`${holder.name} holds ${room.most} ${unit}, ${free} free, and ${coming} ${takes} ${will - was}: move something out of it first, or put ${coming} elsewhere. ${ending}`);
}

/** What a capacity counts in: the unit of the load's weights, as lb, where it counts by weight; else the field each thing takes. */
function unitOf(world: World, each: string): string
{
    const load = world.system?.load;
    return load !== undefined && comparableText(load.field) === comparableText(each) ? weightUnit(world, each) ?? each : each;
}

/** The entries that take something, each with what it takes: "Greatsword 2". */
function takers(world: World, entries: string[], each: string): string[]
{
    return entries.flatMap((entry) => {
        const takes = taken(world, [entry], each);
        return takes === 0 ? [] : [`${readEntryPage(entry) ?? entry} ${takes}`];
    });
}

/** What the system says a list of things holds, and the field each takes; undefined for a list that holds all. */
function capacityOf(world: World, field: string): NonNullable<NonNullable<World["system"]>["capacity"]>[string] | undefined
{
    return valueNamed(world.system?.capacity, field);
}

/** The most a container holds by the system's formula on its fields, read through what it derives from, and the field each thing takes; undefined without one. */
function roomOf(world: World, field: string, fields: Record<string, unknown>): { most: number; each: string; } | undefined
{
    const rule = capacityOf(world, field);
    const most = rule === undefined ? undefined : formulaValue(world, fields, rule.most);
    return rule === undefined || most === undefined ? undefined : { most, each: rule.each };
}

/**
 * What the entries of a container take: each thing its field, through what it derives from, and a stack once for each piece; by the load's weight, as the
 * load weighs them, a bundle and what a thing holds included (LIM-3).
 */
function taken(world: World, entries: string[], each: string): number
{
    const load = world.system?.load;

    if (load !== undefined && comparableText(load.field) === comparableText(each)) {
        // Weights in fractions, as a bolt's 1.5 lb over 20, add up without the float's tail.
        return Math.round(entriesWeight(world, load, entries) * 1000) / 1000;
    }

    return entries.reduce((total, entry) => {
        const read = readEntry(entry);
        const count = read.shape === "stack" ? read.count : read.shape === "link" && read.section === undefined ? 1 : 0;
        const page = count === 0 || !("page" in read) ? undefined : (pagesWithName(world, read.page)[0] ?? systemPageNamed(world, read.page));
        const takes = page === undefined ? 0 : (numberOf(valueNamed(inheritedFields(world, page), each)) ?? 0);
        return total + count * takes;
    }, 0);
}

/** How many pieces of a name the entries hold: a link one, a stack its count, text written as it is one. */
function piecesNamed(entries: string[], name: string): number
{
    return entries.reduce((total, entry) => {
        const read = readEntry(entry);
        const same = comparableText(readEntryPage(entry) ?? entry) === comparableText(name);
        return total + (same ? (read.shape === "stack" ? read.count : 1) : 0);
    }, 0);
}

/** The page an entry of a container names, alone or with a count. */
function readEntryPage(entry: string): string | undefined
{
    const read = readEntry(entry);
    return read.shape === "text" ? undefined : read.page;
}
