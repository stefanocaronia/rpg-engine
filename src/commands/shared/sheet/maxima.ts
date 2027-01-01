// The written maxima of counters brought to what the game system works out (FOR-6): of the page written, and of who holds or wears what another write changed
import type { Context } from "../../../core/context.ts";
import { appendLogEntry } from "../../../core/log.ts";
import { comparableText, sameName } from "../../../core/text.ts";
import { formatCounter, readCounter } from "../../../counters/index.ts";
import { declaredKind, inheritedFields, type Page, withPage, type World, writePage } from "../../../pages/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { campaignSystem, systemProblems } from "../campaign/world.ts";
import { newDatedLogEntry } from "../time/time.ts";
import { askedFields, hasSheet, isUse, keyOf } from "./system-fields.ts";
import { counterLimits, maximumSources, missingUses, workedMaximum } from "./worked-out.ts";
import { workedParts } from "./worked-text.ts";

/**
 * After a change from `before` to `now`, the pages whose maxima it moved without writing them, as a character's when a piece goes inside another it wears
 * (T-669), written as the system works them out, each with its hidden line in the log and a note; all but `except`, which its write brought up to date. A
 * maximum wrong before the change, as one written by hand, stays for validate to flag.
 */
export function settleMaxima(root: string, context: Context, before: World, now: World, except?: Page): { world: World; notes: string[]; }
{
    const counters = Object.keys(now.system?.formulas?.counters ?? {});
    const old = new Set(before.pages);
    const touched = counters.length === 0 ? [] : now.pages.filter((page) => !old.has(page));
    // What a thing, a kind or a topic says is read by other pages; a place or a character only by itself.
    const isRead = before.system?.pages !== now.system?.pages || touched.some((page) => page.type !== "place" && page.type !== "character");
    const moved = (isRead ? now.pages : touched).filter((page) => page.path !== except?.path).flatMap((page) => {
        const written = counters.filter((field) => keyOf(page.fields, field) !== undefined);
        const was = written.length === 0 ? undefined : before.pages.find((other) => other.path === page.path);

        if (was === undefined) {
            return [];
        }

        const [then, is] = [inheritedFields(before, was), inheritedFields(now, page)];
        return written.some((field) => counterLimits(before, then, field).max !== counterLimits(now, is, field).max) ? [{ was, page }] : [];
    });

    // While what campaign.yaml adds does not read, the maxima are not judged by the system alone (CAM-3).
    if (moved.length === 0 || systemProblems(root, context).length > 0) {
        return { world: now, notes: [] };
    }

    const system = campaignSystem(root, context);
    let world = now;
    const notes: string[] = [];

    for (const { was, page } of moved) {
        const change = workedLimitsChange(system, before, was, world, page);

        if (Object.keys(change.set).length === 0 && change.unset.length === 0) {
            continue;
        }

        const written = writePage(world, page.name, undefined, { set: change.set, unset: change.unset }).page;
        logWorkedOut(root, context, page.name, change);
        world = withPage(world, page, written);
        notes.push(...change.notes.map((note) => (note.startsWith(page.name) ? note : `${page.name}: ${note}`)));
    }

    return { world, notes };
}

/** The hidden line of the log for maxima written as the system works them out. */
export function logWorkedOut(root: string, context: Context, page: string, change: { set: Record<string, unknown>; unset: string[]; }): void
{
    appendLogEntry(root, newDatedLogEntry(root, context, "page-updated", "hidden", { page, set: change.set, unset: change.unset, why: "worked out by the game system" }));
}

/**
 * The counters of a page whose written maximum is not what the game system works out from the page without its effects, set to it, and a note (FOR-6). A use
 * that only the lists give and that the page no longer has, with a maximum of 0 or none where it had one, is taken off (DAT-9).
 */
export function workedLimitsChange(system: GameSystem | undefined, before: World, existing: Page | undefined, world: World, page: Page): { set: Record<string, unknown>; unset: string[]; notes: string[]; }
{
    const fields = inheritedFields(world, page);
    const old = existing === undefined ? undefined : inheritedFields(before, existing);
    const changes = Object.keys(world.system?.formulas?.counters ?? {}).flatMap((field) => {
        const key = sameName(Object.keys(page.fields), field);
        const counter = key === undefined ? undefined : readCounter(page.fields[key]);
        const { max } = counterLimits(world, fields, field);
        const had = old === undefined || max !== undefined ? undefined : counterLimits(before, old, field).max;
        const limit = max ?? (had === undefined ? undefined : 0);

        if (key === undefined || counter === undefined || limit === undefined || counter.max === limit) {
            return [];
        }

        // Of a use, what was spent stays spent, as a table counts it: a maximum that grows by 3 gives 3 more; one that falls only caps the current, as the SRD does,
        // but for what an effect allows above the written maximum (FOR-6, D-228). Any other counter keeps its current, which reads no higher than the maximum.
        const grows = counter.max !== undefined && limit > counter.max;
        const capped = counter.max !== undefined && counter.value <= counter.max ? Math.max(0, Math.min(counter.value, limit)) : counter.value;
        const value = !isUse(world, key) || counter.max === undefined ? counter.value : grows ? counter.value + limit - counter.max : capped;
        return [{ key, before: counter.max, value: formatCounter({ value, max: limit }), reads: formatCounter({ value: Math.min(value, limit), max: limit }), max: limit, lost: max === undefined }];
    });
    // Only a use that the lists give, such as rages from the classes, never one the sheet asks to write, as hp: it stays at any maximum.
    const asked = askedFields(system);

    // A maximum from a class's row, with no formula, has no sources: the lists give it.
    const givenByLists = (field: string): boolean => {
        const sources = maximumSources(world, field, fields);
        return !asked.has(comparableText(field)) && (sources.length === 0 || sources.some((name) => declaredKind(world, name) === "list"));
    };

    // A use whose maximum has no value now, where it had one, as the slots of a caster who is one no more, is no longer the character's either.
    const gone = changes.filter((change) => change.max <= 0 && isUse(world, change.key) && !asked.has(comparableText(change.key)) && (change.lost || givenByLists(change.key)));
    const kept = changes.filter((change) => !gone.includes(change));
    // "hp 10/17 (max 10 → 17: hp-base 10, level 2, con-mod +2)": what the maximum comes from, so that a written maximum is not taken for the dice.
    const said = kept.map((change) => {
        const parts = workedParts(world, workedMaximum(world, fields, change.key)?.reads ?? []);
        return `${change.key} ${change.reads} (max ${change.before ?? "none"} → ${change.max}${parts === "" ? "" : `: ${parts}`})`;
    });
    // A use the page gets, such as a new level's channel-divinity, is written full on who keeps the sheet (DAT-9, D-225).
    const added = hasSheet(world, page) ? missingUses(world, fields).map((use) => ({ key: use.field, value: formatCounter({ value: use.max, max: use.max }) })) : [];
    const name = world.system?.name ?? "";
    const notes = [
        said.length === 0 ? "" : `${said.join(", ")}: worked out by the system ${name}.`,
        added.length === 0 ? "" : `${page.name} has ${added.map((use) => `${use.key} ${use.value}`).join(", ")}, full: uses of the system ${name} that come back with a rest.`,
        gone.length === 0 ? "" : `${page.name} no longer has ${gone.map((change) => change.key).join(", ")}: the system ${name} gives no uses of ${gone.length === 1 ? "it" : "them"} now.`,
    ];
    return {
        set: Object.fromEntries([...kept, ...added].map((change) => [change.key, change.value])),
        unset: gone.map((change) => change.key),
        notes: notes.filter((note) => note !== ""),
    };
}
