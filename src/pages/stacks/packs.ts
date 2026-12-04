// The packs (STK-14, D-615): an item page of the game system with opens lists what it holds, as stacks; written into a list of things it is its contents, never itself.
import { comparableText, valueNamed } from "../../core/text.ts";
import type { FieldChange } from "../file.ts";
import { inheritedFields } from "../inheritance.ts";
import { thingListsOf } from "../things.ts";
import type { PageType } from "../types.ts";
import { type Page, textsIn, type World } from "../world.ts";
import { countOf, readEntry, stackEntry } from "./entry.ts";
import { entryPage } from "./kinds.ts";

/** What a pack an entry names opens into: its page, how many, and its contents times as many; undefined for any other entry. */
export interface OpenedPack
{
    pack: Page;
    count: number;
    contents: { kind: string; count: number; }[];
}

/** The pack an entry of a list of things names, by its link alone or with a count (STK-14); undefined for any other entry. */
export function packOf(world: World, entry: string): OpenedPack | undefined
{
    const read = readEntry(entry);
    const page = read.shape === "stack" || (read.shape === "link" && read.section === undefined) ? entryPage(world, read.page) : undefined;
    const opens = page?.system === undefined || page.type !== "item" ? [] : textsIn(valueNamed(page.fields, "opens"));

    if (page === undefined || opens.length === 0) {
        return undefined;
    }

    const count = read.shape === "stack" ? read.count : 1;
    const contents = opens.flatMap((one) => {
        const content = readEntry(one);
        return content.shape === "stack" || content.shape === "link" ? [{ kind: content.page, count: countOf(one) * count }] : [];
    });
    return { pack: page, count, contents };
}

/**
 * A write's change with the packs it puts into lists of things opened (STK-14): each pack's contents in its place, merged with the stacks the list has or is given,
 * as add or set gives them; with what each list adds to stacks already there, by kind, which STK-10 then lets pass, and a note of what was written.
 */
export function openPacks(world: World, target: Page | undefined, type: PageType | undefined, change: FieldChange): { change: FieldChange; added: Record<string, Record<string, number>>; notes: string[]; }
{
    let opened = change;
    const added: Record<string, Record<string, number>> = {};
    const notes: string[] = [];

    for (const field of thingListsOf(type)) {
        const setName = fieldIn(change.set, field);
        const addName = fieldIn(change.add, field);
        const given = setName === undefined ? undefined : textsIn(change.set?.[setName]);
        const adds = addName === undefined ? [] : textsIn(change.add?.[addName]);
        const packs = [...(given ?? []), ...adds].flatMap((entry) => packOf(world, entry) ?? []);

        if (packs.length === 0) {
            continue;
        }

        const isPack = (entry: string): boolean => packOf(world, entry) !== undefined;
        const contents = packs.flatMap((pack) => pack.contents);
        // A set writes the list as given; an add, over what the list holds now, without what the change removes.
        const removeName = fieldIn(change.remove, field);
        const removed = removeName === undefined ? [] : textsIn(change.remove?.[removeName]).map((entry) => entry.trim());
        const held = target === undefined ? [] : textsIn(valueNamed(inheritedFields(world, target), field)).filter((entry) => !removed.includes(entry.trim()));
        const base = given !== undefined ? given.filter((entry) => !isPack(entry)) : [...held, ...adds.filter((entry) => !isPack(entry))];
        const merged = mergedStacks(world, base, contents);
        const name = setName ?? addName ?? field;
        added[name] = merged.added;
        notes.push(packNote(packs, name, merged));
        opened = {
            ...opened,
            set: { ...withoutField(opened.set, name), [name]: merged.list },
            ...(addName === undefined ? {} : { add: withoutField(opened.add, addName) }),
            ...(removeName === undefined || given !== undefined ? {} : { remove: withoutField(opened.remove, removeName) }),
        };
    }

    return { change: tidy(opened), added, notes };
}

/** The entries of a list with the contents of packs merged in: each kind it has already grows by them, the others come after as stacks (STK-10, STK-14). */
function mergedStacks(world: World, entries: string[], contents: { kind: string; count: number; }[]): { list: string[]; added: Record<string, number>; written: string[]; }
{
    const list = [...entries];
    const added: Record<string, number> = {};
    const written: string[] = [];

    const kindOf = (entry: string): string | undefined => {
        const read = readEntry(entry);
        return read.shape === "stack" || (read.shape === "link" && read.section === undefined) ? entryPage(world, read.page)?.name ?? read.page : undefined;
    };

    for (const content of contents) {
        const kind = entryPage(world, content.kind)?.name ?? content.kind;
        const at = list.findIndex((entry) => kindOf(entry) !== undefined && comparableText(kindOf(entry) ?? "") === comparableText(kind));

        if (at === -1) {
            list.push(stackEntry(kind, content.count));
            written.push(stackEntry(kind, content.count));
            continue;
        }

        const read = readEntry(list[at]);
        const was = countOf(list[at]);
        list[at] = stackEntry(kind, was + content.count, read.shape === "stack" || read.shape === "link" ? read.label : undefined);
        added[kind] = (added[kind] ?? 0) + content.count;
        written.push(`${stackEntry(kind, content.count)} (now ${was + content.count})`);
    }

    return { list, added, written };
}

/** "Explorer's Pack opened into what it holds, written in inventory: [[Backpack]] 1, [[Torch]] 10 (now 12)…": what the write put in its place (STK-14). */
function packNote(packs: OpenedPack[], field: string, merged: { written: string[]; }): string
{
    const named = packs.map((one) => (one.count === 1 ? one.pack.name : `${one.pack.name} ×${one.count}`)).join(", ");
    return `${named} opened into what ${packs.length === 1 && packs[0].count === 1 ? "it holds" : "they hold"}, written in ${field}: ${merged.written.join(", ")}.`;
}

/** The name a change gives a field, in any case; undefined when it does not give it. */
function fieldIn(fields: Record<string, unknown> | undefined, field: string): string | undefined
{
    return Object.keys(fields ?? {}).find((name) => comparableText(name) === comparableText(field));
}

function withoutField<T>(fields: Record<string, T> | undefined, field: string): Record<string, T>
{
    return Object.fromEntries(Object.entries(fields ?? {}).filter(([name]) => name !== field));
}

/** A change without the parts left empty. */
function tidy(change: FieldChange): FieldChange
{
    const empty = (part: Record<string, unknown> | undefined): boolean => part === undefined || Object.keys(part).length === 0;
    return {
        ...change,
        ...(empty(change.set) ? { set: undefined } : {}),
        ...(empty(change.add) ? { add: undefined } : {}),
        ...(empty(change.remove) ? { remove: undefined } : {}),
    };
}
