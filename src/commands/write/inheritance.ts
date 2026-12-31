// What a write says of the pages its page derives from and of those deriving from it: keepers, own values, bases
import { listItemNames } from "../../core/formula/index.ts";
import { comparableText, valueNamed, valueText, withArticle } from "../../core/text.ts";
import type { Coin } from "../../money/index.ts";
import {
    baseChain,
    baseFieldOf,
    baseValue,
    containerFieldOf,
    declaredKind,
    type FieldChange,
    inheritedFields,
    isEmptyField,
    isNeverInherited,
    keepersOf,
    linksIn,
    notKindReason,
    type Page,
    partContent,
    removedFieldName,
    systemLabel,
    systemPageNamed,
    withPage,
    type World,
    writtenFieldName,
} from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { systemBaseHint } from "../shared/campaign/world.ts";
import { keepersNote } from "../shared/notes.ts";
import { isMadeToHold } from "../shared/sheet/capacity.ts";
import { changedNames, isBaseType } from "../shared/sheet/followers.ts";
import { weightlessNote } from "../shared/sheet/shown/index.ts";
import { guarded } from "./checks.ts";

/**
 * A list written whole that leaves out items the page read from a base, as an elf's Perception from its race: said, since the page no longer reads them (INH-7).
 */
export function droppedFromBaseNotes(now: World, page: Page, set: Record<string, unknown> | undefined): string[]
{
    return Object.entries(set ?? {}).filter(([, value]) => Array.isArray(value)).flatMap(([field, value]) => {
        const base = baseValue(now, page, field);

        if (base === undefined || !Array.isArray(base.value)) {
            return [];
        }

        const held = new Set(listItemNames(value).map(comparableText));
        const missing = listItemNames(base.value).filter((name) => !held.has(comparableText(name)));
        const them = missing.length === 1 ? "it" : "them";
        return missing.length === 0 ? [] : [`${field} on ${page.name} leaves out ${missing.join(", ")}, which it read from ${base.base.name}: if the character keeps ${them}, add ${them}, such as add ${field}=${missing[0]}.`];
    });
}

/** A section written without secret that a base keeps as a secret: written as one, as the base's (INH-13, D-124), which the master did not ask for. */
export function baseSecretNotes(now: World, before: Page | undefined, after: Page, section: string, secret: boolean | undefined): string[]
{
    const base = baseChain(now, after).find((candidate) => partContent(candidate.body, section)?.secret === true);
    const own = (page: Page | undefined): boolean | undefined => (page === undefined ? undefined : partContent(page.body, section)?.secret);

    if (secret === true || base === undefined || own(before) !== undefined || own(after) !== true) {
        return [];
    }

    return [`"${section}" is a secret of ${base.name}, which ${after.name} derives from, so it is a secret here too: reveal gives it to who learns it; for a section anyone reads, give it another name.`];
}

/** What a new page is told of its base; a weight is asked only of an item with no base to look for, which would give one (LOAD-1). */
export function baseNotesOrWeight(system: GameSystem | undefined, now: World, page: Page): string[]
{
    const notes = [...derivesFromNothingNote(now, page), ...noBaseNote(now, page)];
    return notes.length > 0 ? notes : weightlessNote(system, now, page);
}

/**
 * For an item created with only its base, a page of the system, and nothing of its own, not even text: the system's page listed with the master's words as its
 * label shows it so, and a page of its own is for a thing with a story (CON-13), or with a counter or contents, which only its own page keeps. A note, never a
 * refusal; with the holder `in` gave, the call that swaps them.
 */
export function bareItemNote(now: World, page: Page, holder: Page | undefined): string[]
{
    const base = page.type === "item" ? baseChain(now, page)[0] : undefined;
    const own = Object.keys(page.fields).filter((field) => comparableText(field) !== "item");

    if (base?.system === undefined || own.length > 0 || page.body.trim() !== "" || keepsItsOwn(now, page, base)) {
        return [];
    }

    const field = holder === undefined ? undefined : containerFieldOf(holder.type);
    const entry = `[[${base.name}|${page.name}]]`;
    const swap = holder === undefined || field === undefined
        ? `inventory="${entry}" where it is held`
        : `write ${holder.name}, remove ${field}="[[${page.name}]]", add ${field}="${entry}"`;
    return [
        `${page.name} has nothing of its own beyond ${base.name}, ${systemLabel(base)}: a thing with no story of its own is listed as the system's page with your words `
        + `as its label, such as ${swap}; a page of its own is for a thing with a story, which its text tells.`,
    ];
}

/** Whether an item derived from a page of the system has something only its own page can keep: a counter, or what it is made to hold. */
function keepsItsOwn(now: World, page: Page, base: Page): boolean
{
    return notKindReason(now, base) !== undefined || Object.keys(inheritedFields(now, page)).some((field) => declaredKind(now, field) === "counter") || isMadeToHold(now, page);
}

/** A page created with a name that other pages give as their creature or item, though it is not one: they derive from nothing (INH-2). */
function derivesFromNothingNote(now: World, page: Page): string[]
{
    return (["creature", "item"] as const).filter((field) => field !== page.type).flatMap((field) => {
        const linking = now.pages.filter((other) => baseFieldOf(other.type) === field && linksIn(other.fields[field]).some((name) => comparableText(name) === comparableText(page.name)));
        return linking.length === 0
            ? []
            : [`${linking.map((other) => other.name).join(", ")} name ${page.name} as their ${field}, but it is ${withArticle(page.type ?? "free page")}: they derive from nothing until ${field} links to ${withArticle(field)}.`];
    });
}

/**
 * For a creature or an item created without a base, when the game system has pages of its type: it may be a kind of one of them (D-165, SYS-7).
 * When another field already links to one, the field to use instead.
 */
function noBaseNote(now: World, page: Page): string[]
{
    const field = baseFieldOf(page.type);

    if (page.type === "character" || field === undefined || !isEmptyField(page.fields[field])) {
        return [];
    }

    // Only a free field links to its base by mistake: a field the system declares, such as magic, links to something else (D-164).
    const free = Object.entries(page.fields).filter(([name]) => declaredKind(now, name) === undefined);
    const elsewhere = free.flatMap(([name, value]) => linksIn(value).map((link) => ({ name, page: systemPageNamed(now, link) }))).find((link) => link.page?.type === field);

    if (elsewhere?.page !== undefined) {
        const linked = elsewhere.page;
        const system = linked.system ?? "";
        return [
            `${page.name} links to ${linked.name}, ${withArticle(field)} of the system ${system}, in ${elsewhere.name}: if it is a kind of it, the field is ${field}, `
            + `such as write "${page.name}", set ${field}=[[${linked.name}]], unset ${elsewhere.name}.`,
        ];
    }

    // A story item, such as a letter, writes no field of the system: it is no kind of one of its items.
    if (page.type === "item" && !Object.keys(page.fields).some((name) => declaredKind(now, name) !== undefined)) {
        return [];
    }

    const hint = systemBaseHint(now, field, field);
    return hint === "" ? [] : [`${page.name} derives from no ${field}:${hint.replace(" If it", " if it")}`];
}

/** "Not changed, since they hold their own fiuto: Grigio (fiuto 2)": for each field a write changed on a base, the pages deriving from it that keep their own value. */
export function keepersNotes(now: World, before: Page, after: Page): string[]
{
    if (!isBaseType(after.type)) {
        return [];
    }

    return changedNames(before, after).flatMap((field) => {
        const keepers = keepersOf(now, after, field).map((keeper) => `${keeper.name} (${field} ${valueText(valueNamed(inheritedFields(now, keeper), field))})`);
        const note = keepersNote(keepers, field);
        return note === "" ? [] : [note];
    });
}

/** After its creature changes, the values a page keeps that its new bases give otherwise: they may belong to the old one (D-125). */
export function ownValuesNote(now: World, before: Page, after: Page, coins: Coin[] | undefined): string[]
{
    const field = baseFieldOf(after.type);

    if (field === undefined || !changedNames(before, after).some((name) => comparableText(name) === field)) {
        return [];
    }

    const kept = Object.entries(after.fields).filter(([name, value]) => !isEmptyField(value) && !isNeverInherited(name)).flatMap(([name, value]) => {
        const base = baseValue(now, after, name);
        return base === undefined || JSON.stringify(base.value) === JSON.stringify(value) ? [] : [{ field: name, value, base }];
    });

    if (kept.length === 0) {
        return [];
    }

    // A current/max counter or money goes back to the base's value with change; anything else is removed.
    const back = kept.map(({ field, value, base }) => {
        const mine = guarded(value, coins, false);
        const theirs = guarded(base.value, coins, false);
        return mine !== undefined && mine.kind === theirs?.kind ? `change ${field} to ${mine.kind === "money" ? `"${theirs.text}"` : theirs.text}` : `unset ${field}`;
    });
    const listed = kept.map(({ field, value, base }) => `${field} ${valueText(value)} (${base.base.name} gives ${valueText(base.value)})`);
    return [`${after.name} keeps its own ${listed.join(", ")}. If they came from its old ${field}: ${back.join(", ")}.`];
}

/**
 * The names of the fields a write changed, as the page writes them (INH-5). A value equal to the base's is not written (D-125): it is no change, unless the page
 * held another, which it holds no more ("ac again as Lupo").
 */
export function writtenNames(world: World, page: Page | undefined, change: FieldChange, after: Page): { set: string[]; again: string[]; unset: string[]; add: string[]; remove: string[]; }
{
    const names = (fields: string[]): string[] => fields.map((field) => (page === undefined ? field : writtenFieldName(world, page, field)));
    const removed = (change.unset ?? []).map((field) => (page === undefined ? field : removedFieldName(page, field)));
    const [set, add, remove] = [Object.keys(change.set ?? {}), Object.keys(change.add ?? {}), Object.keys(change.remove ?? {})].map(names);
    const now = withPage(world, page, after);
    const base = (field: string): string | undefined => baseValue(now, after, field)?.base.name;
    // What the page held and holds no more, without being removed: it reads it from a base again. What it was given and does not hold: it reads it from a base all the same.
    const gone = page === undefined ? [] : Object.keys(page.fields).filter((field) => !isEmptyField(page.fields[field]) && !Object.hasOwn(after.fields, field) && !removed.includes(field) && base(field) !== undefined);
    const asBase = [...set, ...add, ...remove].filter((field, index, all) => all.indexOf(field) === index && !gone.includes(field) && !Object.hasOwn(after.fields, field) && base(field) !== undefined);
    const shown = (field: string): boolean => !gone.includes(field) && !asBase.includes(field);
    return {
        set: set.filter((field) => shown(field) && JSON.stringify(page?.fields[field]) !== JSON.stringify(after.fields[field])),
        again: [...byBase(gone, base, "again as"), ...byBase(asBase, base, "as")],
        unset: removed,
        add: add.filter(shown),
        remove: remove.filter(shown),
    };
}

/** "hp, ac again as Wolf": fields grouped by the base they are read from. */
function byBase(fields: string[], base: (field: string) => string | undefined, how: string): string[]
{
    return [...new Set(fields.map(base))].map((name) => `${fields.filter((field) => base(field) === name).join(", ")} ${how} ${name ?? ""}`);
}
