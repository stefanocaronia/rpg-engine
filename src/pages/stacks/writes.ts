// What write may do to the stacks of a container's list (STK-10): count only kinds, one stack of each, whose counts change only with change, or with write where
// nothing is played (AUT-5).
import { comparableText, withArticle } from "../../core/text.ts";
import { bundleOf } from "../load.ts";
import { containerFieldOf, containerFields, isCoreField, isStandardField } from "../standard-fields.ts";
import { declaredKind } from "../system-pages.ts";
import { newThingCall, strayThing, strayThingsMessage } from "../things.ts";
import type { PageType } from "../types.ts";
import { type Page, pageNamed, pagesWithName, searchSystemPages, systemPageNamed, systemPagesTitled, textsIn, validHoldersOf, type World } from "../world/index.ts";
import type { PageChange } from "../write-page.ts";
import { countedText, countOf, entryOfKind, readEntry, stackEntry } from "./entry.ts";
import { canCount, entryKind, entryPage, goodsLinked, goodsNamed, isKind, notKindReason, ownStack, type Stack, stacksOf } from "./kinds.ts";

/**
 * A stack's count changes with change, never with write (STK-10), or with set where nothing is played (AUT-5): adding a kind the container counts already is refused, and so is taking away a stack by another count
 * than its own, each with the change that does it.
 */
export function checkStackEdits(world: World, existing: Page | undefined, requested: PageChange): void
{
    const field = containerFieldOf(existing?.type);

    if (field === undefined || existing === undefined) {
        return;
    }

    for (const value of requested.add?.[field] ?? []) {
        const counted = typeof value === "string" ? entryKind(world, value) : undefined;
        const held = counted === undefined ? undefined : stacksOf(world, existing).find((stack) => stack.kind === counted.kind);

        if (held !== undefined) {
            const by = counted?.count ?? 1;
            const how = requested.setsCounts === true
                ? `set its count with set, the whole list as it should be, such as ${countSetExample(existing, field, held.kind.name, held.count + by)}`
                : `a stack's count changes with change, such as change ${existing.name}, ${held.kind.name}, by +${by}`;
            throw new Error(`${existing.name} has ${held.count} ${held.kind.name} already: ${how}. Nothing changed.`);
        }
    }

    for (const value of requested.remove?.[field] ?? []) {
        const read = typeof value === "string" ? readEntry(value) : undefined;
        const held = read?.shape === "stack" ? textsIn(existing.fields[field]).map(readEntry).find((entry) => entry.shape === "stack" && comparableText(entry.page) === comparableText(read.page)) : undefined;

        if (read?.shape === "stack" && held?.shape === "stack" && held.count !== read.count) {
            const how = requested.setsCounts === true
                ? `to leave ${Math.max(0, held.count - read.count)}, set its count with set, such as ${countSetExample(existing, field, read.page, held.count - read.count)}`
                : `to take ${read.count}, change ${existing.name}, ${read.page}, spend ${read.count}`;
            throw new Error(`${existing.name} has ${held.count} ${read.page}: remove takes the whole stack, by its link [[${read.page}]]; ${how}. Nothing changed.`);
        }
    }
}

/**
 * The stacks a write adds to a container's list (STK-10): only where a kind is counted, one for each kind, and with a count changed only by change, or by what a pack
 * it opened adds, `opened` by kind (STK-14); with `setsCounts`, where nothing is played, by the write itself (AUT-5). The entries it does not add are validate's.
 */
export function checkStacks(
    world: World,
    holder: Page,
    field: string,
    before: unknown,
    after: unknown,
    options: { opened?: Record<string, number>; setsCounts?: boolean; } = {},
): void
{
    const opened = options.opened ?? {};
    const was = textsIn(before).map((entry) => entry.trim());
    const now = textsIn(after).map((entry) => entry.trim());
    const added = now.filter((entry) => !was.includes(entry));
    // Every entry that is wrong in one refusal, so that the master fixes them all at once; those that name no page with their ways out said once (CON-13).
    const strays = added.flatMap((entry) => strayThing(world, holder, field, entry) ?? []);
    const unnamed = added.map(readEntry).flatMap((read) => (read.shape === "stack" && entryPage(world, read.page) === undefined && namedKindMessage(world, holder, field, read) === undefined ? [read] : []));
    const problems = [
        ...added.flatMap((entry) => entryProblem(world, holder, field, entry) ?? []),
        ...(unnamed.length === 0 ? [] : [missingKindsMessage(world, holder, field, unnamed)]),
        ...(strays.length === 0 ? [] : [strayThingsMessage(holder, field, strays)]),
    ];

    if (problems.length > 0) {
        throw new Error(`${problems.join(" ")} Nothing changed.`);
    }

    const kindOf = kindOfEntry(world);

    for (const kind of new Set(added.flatMap(kindOf))) {
        const counts = (entries: string[]): number[] => entries.filter((entry) => kindOf(entry).includes(kind)).map(countOf);
        const total = (values: number[]): number => values.reduce((sum, value) => sum + value, 0);
        const [old, fresh] = [counts(was), counts(now)];
        // An item of the campaign listed alone is one thing, not yet a kind: counting it rewrites that entry, never adds a second one beside it.
        const alone = now.filter((entry) => was.includes(entry) && readEntry(entry).shape === "link" && entryPageName(world, entry) === kind);

        if (alone.length > 0 && !isKindNamed(world, kind)) {
            throw new Error(
                `${holder.name} lists ${kind} already, as one thing without a count: to count it, write ${holder.name}, remove ${field}="${alone[0]}"; then write ${holder.name}, add ${field}="[[${kind}]] ${
                    total(fresh) + alone.length
                }". Nothing changed.`,
            );
        }

        const listed = now.filter((entry) => entryPageName(world, entry) === kind).length;

        if (listed > fresh.length && fresh.length > 0) {
            const count = total(fresh) + listed - fresh.length;
            throw new Error(`${holder.name} would list ${kind} ${listed} times: a container has one stack of each kind, such as ${field}="[[${kind}]] ${count}". Nothing changed.`);
        }

        if (old.length > 0 && total(old) + (opened[kind] ?? 0) !== total(fresh) && options.setsCounts !== true) {
            const by = total(fresh) - total(old);
            throw new Error(`${holder.name} has ${total(old)} ${kind} already: a stack's count changes with change, such as change ${holder.name}, ${kind}, by ${by > 0 ? "+" : ""}${by}. Nothing changed.`);
        }

        if (fresh.length > 1) {
            throw new Error(`${holder.name} would list ${kind} ${fresh.length} times: a container has one stack of each kind, such as ${field}="[[${kind}]] ${total(fresh)}". Nothing changed.`);
        }
    }
}

/**
 * Stacks a write adds to a field of a container that is not its list, as contents: [[Torch]] 3 on an item, are refused: they would count nothing (STK-10). Only fields
 * the type does not use and the system does not declare; a link alone or text stays free.
 */
export function checkStrayStacks(world: World, existing: Page | undefined, page: { name: string; type?: PageType; }, fields: Record<string, unknown>, changedFields: string[]): void
{
    const own = containerFieldOf(page.type);
    const holder = existing ?? { ...page, path: "", fields: {}, body: "" };

    for (const field of changedFields) {
        const written = new Set(textsIn(existing?.fields[field]).map((entry) => entry.trim()));
        const strays = strayStacks(world, page.type, field, fields[field]).filter((stray) => !written.has(stray.entry.trim()));

        if (own !== undefined && strays.length > 0) {
            const entries = strays.map((stray) => `"${stray.entry.trim()}"`).join(", ");
            throw new Error(
                `${page.name} is ${withArticle(page.type ?? "page")}: what it holds goes in ${own}, where a stack counts; in ${field}, ${entries} would count nothing. Write ${strays.length === 1 ? "it" : "them"} in ${own}: ${
                    listedStacksCalls(world, holder, own, strays).join("; ")
                }. Nothing changed.`,
            );
        }
    }
}

/** The stacks a container keeps in a field that is not its list, as validate says them (STK-13): each field with the calls that move them there. */
export function strayStackProblems(world: World, holder: Page): { message: string; fix: string; }[]
{
    const own = containerFieldOf(holder.type);

    return own === undefined ? [] : Object.entries(holder.fields).flatMap(([field, value]) => {
        const strays = strayStacks(world, holder.type, field, value);

        if (strays.length === 0) {
            return [];
        }

        // The field goes whole when it holds only these stacks; else only their entries.
        const others = textsIn(value).length > strays.length;
        const out = others ? strays.map((stray) => `remove ${field}="${stray.entry.trim()}"`).join(", ") : `unset ${field}`;
        const calls = listedStacks(world, holder, own, strays);
        const fix = [`write ${holder.name}, ${[out, ...calls.adds].join(", ")}`, ...calls.changes].join("; ");
        const kinds = [...new Set(strays.map((stray) => stray.kind.name))].join(", ");
        return [{ message: `${holder.name} counts ${kinds} in ${field}, where a stack counts nothing: what ${withArticle(holder.type ?? "page")} holds goes in ${own}.`, fix }];
    });
}

/** The stacks of kinds a field of a page of this type lists outside its container's list (STK-10): none in its own list, a field the type uses, or one the system declares. */
function strayStacks(world: World, type: PageType | undefined, field: string, value: unknown): (Stack & { entry: string; })[]
{
    if (containerFieldOf(type) === undefined || containerFields.includes(field) || isStandardField(type, field) || isCoreField(field) || declaredKind(world, field) !== undefined) {
        return [];
    }

    return textsIn(value).flatMap((entry) => {
        const read = readEntry(entry);
        const page = read.shape === "stack" ? entryPage(world, read.page) ?? goodsNamed(world, read.page) : undefined;
        return read.shape === "stack" && page !== undefined && page.type === "item" && (isKind(world, page) || canCount(world, page)) ? [{ kind: page, count: read.count, entry }] : [];
    });
}

/** The calls that put stacks in a holder's list, one count for each kind: a write that adds those it lacks, a change for each it has (STK-5, STK-10). */
function listedStacksCalls(world: World, holder: Page, field: string, stacks: Stack[]): string[]
{
    const calls = listedStacks(world, holder, field, stacks);
    return [...(calls.adds.length === 0 ? [] : [`write ${holder.name}, ${calls.adds.join(", ")}`]), ...calls.changes];
}

/** The adds of a write for the kinds a holder lacks and the changes for those it has, one count for each kind. */
function listedStacks(world: World, holder: Page, field: string, stacks: Stack[]): { adds: string[]; changes: string[]; }
{
    const totals = new Map<Page, number>();

    for (const stack of stacks) {
        totals.set(stack.kind, (totals.get(stack.kind) ?? 0) + stack.count);
    }

    const held = stacksOf(world, holder);
    const kinds = [...totals.keys()];
    const adds = kinds.filter((kind) => !held.some((stack) => stack.kind === kind)).map((kind) => `add ${field}="${stackEntry(kind.name, totals.get(kind) ?? 0)}"`);
    const changes = kinds.filter((kind) => held.some((stack) => stack.kind === kind)).map((kind) => `change ${holder.name}, ${kind.name}, by +${totals.get(kind) ?? 0}`);
    return { adds, changes };
}

/** 'set inventory=["[[Frecce]] 25", "[[Corda]]"]': a holder's list with the stack of a kind at a count, or without it at none, as write sets it (AUT-5). */
function countSetExample(holder: Page, field: string, kind: string, count: number): string
{
    const entries = textsIn(holder.fields[field]).map((entry) => entry.trim());
    const at = entries.findIndex((entry) => entryOfKind(entry, kind));
    const read = at < 0 ? undefined : readEntry(entries[at]);
    const label = read !== undefined && (read.shape === "stack" || read.shape === "link") ? read.label : undefined;
    const others = entries.filter((entry) => !entryOfKind(entry, kind));
    const list = count <= 0 ? others : [...others.slice(0, Math.max(at, 0)), stackEntry(kind, count, label), ...others.slice(Math.max(at, 0))];
    return `set ${field}=${JSON.stringify(list)}`;
}

/**
 * What a count beside a link to no page means (STK-10): a name of a kind, as Arrows (20), in its units, or its name in the campaign's language (SYS-13); else a kind
 * goes by the name find shows; only what the system lacks becomes a kind of the campaign. Said by write and validate.
 */
export function missingKindMessage(world: World, holder: Page, field: string, read: { page: string; count: number; }): string
{
    return namedKindMessage(world, holder, field, read) ?? missingKindsMessage(world, holder, field, [read]);
}

/** Whether a name leads to a kind, counted as a stack of 1 when its link stands alone (STK-1). */
export function isKindNamed(world: World, name: string): boolean
{
    const page = entryPage(world, name);
    return page !== undefined && isKind(world, page);
}

/** A count beside a link to no page that is a name of a kind, as Arrows (20) or its name in the campaign's language, with its stack; undefined for any other name. */
function namedKindMessage(world: World, holder: Page, field: string, read: { page: string; count: number; }): string | undefined
{
    const named = goodsNamed(world, read.page);
    // A kind the holder has already grows with change, never with a second stack (STK-5, STK-10).
    const call = (kind: Page, count: number, label?: string): string =>
        ownStack(world, holder, kind) === undefined ? `write ${holder.name}, add ${field}="${stackEntry(kind.name, count, label)}"` : `change ${holder.name}, ${kind.name}, by +${count}`;

    if (named !== undefined) {
        const bundle = bundleOf(world.system?.load?.bundle, named);
        const pieces = read.count * bundle;
        const unit = bundle > 1 ? `counted in pieces, ${bundle} for each bought` : "counted in the units the system sells it in";
        return `There is no page named ${read.page}, but it is a name of ${named.name}, ${unit}: ${call(named, pieces)}.`;
    }

    // A link takes a page's own name, never its name in the campaign's language (SYS-13).
    const titled = systemPagesTitled(world, read.page).filter((page) => isKind(world, page));

    return titled.length === 1
        ? `There is no page named ${read.page}, but it is the name in the campaign's language of ${titled[0].name}, and a link takes a page's own name: ${call(titled[0], read.count, read.page)}.`
        : undefined;
}

/**
 * Counts beside links to no page that name no kind (STK-10), said once for them all: the system's goods by the name find shows, where the system has goods; else a
 * page first, for goods, or a thing with a story written in the hands of who holds it.
 */
function missingKindsMessage(world: World, holder: Page, field: string, reads: { page: string; count: number; }[]): string
{
    const names = `No page for ${reads.map((read) => read.page).join(", ")}`;
    const own = `goods counted in pieces get their page first (write "<name>", type item), then this again; one thing with a story is written in the hands of who holds it: ${newThingCall(holder)}.`;

    if (!(world.system?.pages.some((page) => page.type === "item") ?? false)) {
        return `${names}: ${own}`;
    }

    const near = reads.flatMap((read) => {
        const like = goodsLike(world, read.page);
        return like.length === 0 ? [] : [` For ${read.page} the system has ${like.map((page) => page.name).join(", ")}: if it is one of them, ${field}="[[${like[0].name}]] ${read.count}".`];
    });
    return `${names}. Goods the system has go by the name find shows, or by their name in the campaign's language written as text, such as write ${holder.name}, add ${field}="<name> ${reads[0].count}", and it is written as its link.${
        near.join("")
    } What it lacks: ${own}`;
}

/** What is wrong with an entry a write adds to a container's list, with how to fix it; undefined when nothing is. */
function entryProblem(world: World, holder: Page, field: string, entry: string): string | undefined
{
    const read = readEntry(entry);
    const page = read.shape === "text" ? undefined : entryPage(world, read.page);

    if (read.shape === "text") {
        return countedTextProblem(world, holder, field, entry);
    }

    if (read.shape === "other" && page !== undefined && isKind(world, page)) {
        return `"${entry}" is no stack: a stack is a link and a count from 1 up, such as write ${holder.name}, add ${field}="[[${page.name}]] 3".`;
    }

    if (read.shape === "link") {
        return missingLinkProblem(world, holder, field, read.page);
    }

    return read.shape === "stack" ? countedProblem(world, holder, field, read, page) : undefined;
}

/**
 * A link alone to no page that is a name of goods, as Arrows (20), becomes its stack (STK-10); any other link to no page is a stray thing, refused before (CON-13). Not
 * judged while the campaign's system is missing or not chosen, whose pages it may name (D-167).
 */
function missingLinkProblem(world: World, holder: Page, field: string, name: string): string | undefined
{
    // A link leads to a page's own name, never to an alias (LNK-4).
    const exists = pagesWithName(world, name).length > 0 || systemPageNamed(world, name) !== undefined;

    if (exists || world.noSystem === true || world.missingSystem !== undefined || goodsLinked(world, name) === undefined) {
        return undefined;
    }

    return missingKindMessage(world, holder, field, { page: name, count: 1 });
}

/** A count beside a link counts only a kind (STK-1, STK-10): never a page with a story of its own, nor one that is not there, which the message tells how to find or make. */
function countedProblem(world: World, holder: Page, field: string, read: { page: string; count: number; }, page: Page | undefined): string | undefined
{
    // A name of no kind is said once with the others, by checkStacks.
    if (page === undefined) {
        return namedKindMessage(world, holder, field, read);
    }

    const reason = notKindReason(world, page);
    const elsewhere = validHoldersOf(world, page).filter((other) => other.path !== holder.path);

    if (reason !== undefined) {
        return `${page.name} is no kind to count: ${reason}.`;
    }

    if (!isKind(world, page) && elsewhere.length > 0) {
        return `${page.name} is in ${elsewhere[0].name} as one thing with a story of its own: a count goes only beside a kind, as [[Name]] 7.`;
    }

    return undefined;
}

/** Text with a count at one end, as Torch 7, is a count inside a text (STK-10): refused when the rest names a kind, with its stack. */
function countedTextProblem(world: World, holder: Page, field: string, entry: string): string | undefined
{
    const counted = countedText(entry);
    const page = counted === undefined ? undefined : pageNamed(world, counted.name);
    return counted !== undefined && page !== undefined && isKind(world, page) ? `"${entry}" is a count inside a text: write ${holder.name}, add ${field}="[[${page.name}]] ${counted.count}", a stack of ${page.name}.` : undefined;
}

/** The system's goods whose names hold a word, the shortest first, as Arrows for Arrow: for a refusal to name them, which saves a find (STK-10). */
function goodsLike(world: World, word: string): Page[]
{
    const named = searchSystemPages(world, { text: word, type: "item" }).filter((match) => match.excerpt === undefined && canCount(world, match.page)).map((match) => match.page);
    return named.sort((one, other) => one.name.length - other.name.length).slice(0, 3);
}

/** The name of the page an entry's link leads to, alone or with a count; undefined for any other entry. */
function entryPageName(world: World, entry: string): string | undefined
{
    const read = readEntry(entry);
    return read.shape === "stack" || (read.shape === "link" && read.section === undefined) ? entryPage(world, read.page)?.name : undefined;
}

/** The kind an entry counts, alone or with a count, as a list of one; none for any other entry. */
function kindOfEntry(world: World): (entry: string) => string[]
{
    return (entry) => {
        const read = readEntry(entry);
        const page = read.shape === "stack" || (read.shape === "link" && read.section === undefined) ? entryPage(world, read.page) : undefined;
        const counted = page !== undefined && (isKind(world, page) || (read.shape === "stack" && notKindReason(world, page) === undefined));
        return counted && page !== undefined ? [page.name] : [];
    };
}
