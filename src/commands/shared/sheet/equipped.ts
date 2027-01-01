// What a character carries and has not equipped, nor put where else it counts, told once when it arrives (CON-12, STK-11), as move, trade and write use it.
import { comparableText, valueNamed } from "../../../core/text.ts";
import { containerFieldOf, deepListValue, entryPage, inheritedFields, isDeepList, linksIn, ownStack, type Page, pageListType, textsIn, type World } from "../../../pages/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { newlyBound } from "./bonds.ts";
import { effectiveFields } from "./effect-layer.ts";
import { rollOdds } from "./shown/index.ts";
import type { StackStep } from "./stacks.ts";
import { hasSheet, keyOf } from "./system-fields.ts";

/** Something that came to a holder: an item, or a kind it had none of, with how many. */
export interface Arrival
{
    page: Page;
    holder: Page;
    count?: number;
}

/**
 * "Gara carries Spada, not in Gara's equipped: …", a line for each holder and place: what came to who keeps the sheet and would change it once equipped, as a weapon
 * its attacks, or in another list the system reads for bonuses, as an implant once fitted; where it counts in more than one, all are named and the master chooses.
 * In a playtest a rifle taken back from its rack stayed out of the attacks for a whole fight.
 */
export function notEquippedNotes(world: World, system: GameSystem | undefined, arrivals: Arrival[]): string[]
{
    const lists = placesOf(world, system);
    return [...new Set(arrivals.map((arrival) => arrival.holder.path))].flatMap((path) => {
        const holder = world.pages.find((page) => page.path === path && page.system === undefined);

        if (holder === undefined || !hasSheet(world, holder)) {
            return [];
        }

        const placed = lists.flatMap((list) => textsIn(deepListValue(world, list, listOf(world, holder, list)))).flatMap(linksIn).flatMap((name) => entryPage(world, name)?.path ?? []);
        const came = arrivals.filter((arrival) => arrival.holder.path === path)
            .filter(({ page }, index, all) => page.type === "item" && !placed.includes(page.path) && all.findIndex((other) => other.page.path === page.path) === index);
        const groups = new Map<string, { places: string[]; things: Arrival[]; }>();

        for (const arrival of came) {
            const places = lists.filter((list) => countsIn(world, system, holder, list, arrival.page));
            groups.set(places.join(), { places, things: [...(groups.get(places.join())?.things ?? []), arrival] });
        }

        return [...groups.values()].filter((group) => group.places.length > 0).map((group) => waitingNote(world, holder, group.places, group.things));
    });
}

/** The kinds that came as stacks to who had none (STK-11): more of what one already carried is no news. */
export function stackArrivals(steps: StackStep[]): Arrival[]
{
    return steps.filter((step) => step.before === 0 && step.after > 0).map((step) => ({ page: step.kind, holder: step.container, count: step.after }));
}

/**
 * What a write put in a character's inventory, all it carries when the write begins its sheet, as a character of the master's who joins the party (T-621); but what it bound too, whose own note says when its bonuses count (BND-4).
 */
export function writtenArrivals(before: World, now: World, system: GameSystem | undefined, existing: Page | undefined, page: Page): Arrival[]
{
    const had = existing === undefined || !hasSheet(before, existing) ? [] : carried(before, existing).map((item) => item.path);
    const bound = Object.entries(system?.bonds ?? {}).filter(([, bond]) => bond.while !== undefined && comparableText(bond.while) === "equipped")
        .flatMap(([field]) => newlyBound(now, field, existing, page)).flatMap((name) => entryPage(now, name)?.path ?? []);
    return carried(now, page).filter((item) => ![...had, ...bound].includes(item.path)).map((item) => ({ page: item, holder: page, count: ownStack(now, page, item)?.count }));
}

/** The pages a character's own list names, items and kinds. */
function carried(world: World, page: Page): Page[]
{
    return textsIn(page.fields[containerFieldOf(page.type) ?? ""]).flatMap(linksIn).flatMap((name) => entryPage(world, name) ?? []);
}

/** The lists where a thing gives something to who has it there: equipped, and the system's bonus lists of items, but the bonds, which have a note of their own (BND-4). */
function placesOf(world: World, system: GameSystem | undefined): string[]
{
    const others = (system?.bonusLists ?? []).filter((list) => pageListType(world, list) === "item" && comparableText(list) !== "equipped" && valueNamed(system?.bonds, list) === undefined);
    return ["equipped", ...others];
}

/** What waits, where it counts and the calls that put it there; a deep list holds its things, which leave the inventory for it, a stack with its count (SYS-15). */
function waitingNote(world: World, holder: Page, places: string[], things: Arrival[]): string
{
    const names = things.map((thing) => `[[${thing.page.name}]]`).join(", ");
    const counted = things.map(({ page, count = 1 }) => `[[${page.name}]]${count > 1 ? ` ${count}` : ""}`).join(", ");
    const inventory = containerFieldOf(holder.type) ?? "inventory";
    const calls = places.map((list) => `write ${holder.name}, ${isDeepList(world, list) ? `remove ${inventory}=${names}, add ${list}=${counted}` : `add ${list}=${names}`}`);
    const alone = things.length === 1;
    const how = places.length > 1
        ? `Put ${alone ? "it" : "each"} where it goes: ${calls.map((call, index) => (places[index] === "equipped" ? `worn or in hand, ${call}` : call)).join("; or ")}`
        : `${places[0] === "equipped" ? "Worn or in hand" : "If that is its place"}, ${calls[0]}`;
    return `${holder.name} carries ${things.map((thing) => thing.page.name).join(", ")}, not in ${holder.name}'s ${places.join(" or ")}: until then the sheet has nothing of what ${alone ? "it gives" : "they give"}. ${how}.`;
}

/**
 * Whether a thing in a list of a character would change its sheet: against the same list with an entry that names no page, so that one more entry is no change by
 * itself, and with what the thing holds, which a deep list reads too.
 */
function countsIn(world: World, system: GameSystem | undefined, holder: Page, list: string, thing: Page): boolean
{
    const inside = isDeepList(world, list) ? textsIn(thing.fields.contains) : [];
    return sheetWith(world, system, holder, list, [`[[${thing.name}]]`]) !== sheetWith(world, system, holder, list, ["[[—]]", ...inside]);
}

/** The sheet of a character with more entries in a list, to compare: its other fields, effects and formulas included, and what betters or worsens its rolls. */
function sheetWith(world: World, system: GameSystem | undefined, holder: Page, list: string, more: string[]): string
{
    const page = { ...holder, fields: { ...holder.fields, [keyOf(holder.fields, list) ?? list]: [...textsIn(listOf(world, holder, list)), ...more] } };
    const fields = effectiveFields(world, page);
    const values = Object.entries(fields).filter(([field, value]) => value !== undefined && comparableText(field) !== comparableText(list)).sort(([one], [other]) => (one < other ? -1 : 1));
    return JSON.stringify([values, rollOdds(world, system, fields)]);
}

/** A list of a character as it reads it, its own or its base's. */
function listOf(world: World, holder: Page, list: string): unknown
{
    return valueNamed(inheritedFields(world, holder), list);
}
