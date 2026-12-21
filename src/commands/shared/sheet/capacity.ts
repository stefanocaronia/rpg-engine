// What a container of things holds (D-661, LIM-3): the most the system's formula works out on who holds, and what each thing takes, once for each piece of a
// stack. A thing that writes nothing takes nothing, as a file in a cyberdeck; a container whose most has no value, as a cart, holds all.
import { numberOf } from "../../../core/formula.ts";
import type { Problem } from "../../../core/problem.ts";
import { comparableText, valueNamed } from "../../../core/text.ts";
import { containerFieldOf, type FieldChange, inheritedFields, type Page, pagesWithName, type PageType, readEntry, systemPageNamed, textsIn, type World } from "../../../pages/index.ts";
import { effectiveFields } from "./effect-layer.ts";
import { formulaValue } from "./formula-scope.ts";
import { fieldsAfter } from "./limits.ts";

/** Refuses a write that would bring a container past what it holds (LIM-3), before anything is written: how much is free, and how much the things take. */
export function checkCapacity(world: World, page: Page | undefined, change: FieldChange): void
{
    const field = containerFieldOf(page?.type);
    const touched = [change.set, change.add].some((values) => Object.keys(values ?? {}).some((key) => comparableText(key) === field));

    if (page === undefined || field === undefined || !touched) {
        return;
    }

    const after = fieldsAfter(effectiveFields(world, page), change);
    checkRoom(world, { name: page.name, type: page.type, fields: after }, textsIn(valueNamed(page.fields, field)), textsIn(valueNamed(after, field)), "Nothing changed.");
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
    checkRoom(world, { name: destination.name, type: destination.type, fields: effectiveFields(world, destination) }, before, [...before, ...coming], ending);
}

/** Containers written by hand past what they hold (LIM-3). */
export function capacityProblems(world: World): Problem[]
{
    return world.pages.filter((page) => page.system === undefined).flatMap((page): Problem[] => {
        const field = containerFieldOf(page.type);
        const room = field === undefined ? undefined : roomOf(world, field, effectiveFields(world, page));
        const entries = field === undefined ? [] : textsIn(valueNamed(page.fields, field));
        const total = room === undefined ? 0 : taken(world, entries, room.each);

        if (room === undefined || total <= room.most) {
            return [];
        }

        const last = readEntryPage(entries.at(-1) ?? "") ?? "";
        return [{ path: page.path, message: `${page.name} holds ${total} ${room.each} in ${field}, more than ${room.most}, the most.`, fix: `move, page ${last}, to <where it goes>` }];
    });
}

function checkRoom(world: World, holder: { name: string; type?: PageType; fields: Record<string, unknown>; }, before: string[], after: string[], ending: string): void
{
    const field = containerFieldOf(holder.type);
    const room = field === undefined ? undefined : roomOf(world, field, holder.fields);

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
    const free = Math.max(0, room.most - was);
    throw new Error(`${holder.name} holds ${room.most} ${room.each}, ${free} free, and ${coming} takes ${will - was}: move something out of it first, or put ${coming} elsewhere. ${ending}`);
}

/** The most a container holds by the system's formula on its fields, read through what it derives from, and the field each thing takes; undefined without one. */
function roomOf(world: World, field: string, fields: Record<string, unknown>): { most: number; each: string; } | undefined
{
    const rule = Object.entries(world.system?.capacity ?? {}).find(([list]) => comparableText(list) === field)?.[1];
    const most = rule === undefined ? undefined : formulaValue(world, fields, rule.most);
    return rule === undefined || most === undefined ? undefined : { most, each: rule.each };
}

/** What the entries of a container take: each thing its field, through what it derives from, and a stack once for each piece. */
function taken(world: World, entries: string[], each: string): number
{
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
