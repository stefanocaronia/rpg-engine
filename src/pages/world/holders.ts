import { rememberedByObject } from "../../core/memo.ts";
import { comparableText, groupedByName } from "../../core/text.ts";
import { linkedPages } from "../markdown.ts";
import { readEntry } from "../stacks/entry.ts";
import { canHold, containerFieldOf } from "../standard-fields.ts";
import { linksIn, textsIn } from "./links.ts";
import type { Page, World } from "./types.ts";

/**
 * Where a page is: the page that holds it, the one that holds that, and so on, climbing the containers that can hold each (CON-1, CON-3), up to a page already seen.
 * `alsoIn` lists other holders, which should not exist.
 */
export function locate(world: World, page: Page): { chain: Page[]; alsoIn: Page[]; }
{
    const chain: Page[] = [];
    let holders = validHoldersOf(world, page);
    const alsoIn = holders.slice(1);

    while (holders.length > 0 && holders[0] !== page && !chain.includes(holders[0])) {
        chain.push(holders[0]);
        holders = validHoldersOf(world, holders[0]);
    }

    return { chain, alsoIn };
}

/** The nearest place that holds a page, through whatever holds it; undefined in none. */
export function nearestPlace(world: World, page: Page): Page | undefined
{
    return locate(world, page).chain.find((holder) => holder.type === "place");
}

/**
 * The containers that list a page and can hold it, itself left out, in the order of the world's pages. A page of the game system is in none (SYS-6), nor an item of the campaign
 * that an entry counts, a kind (STK-3).
 */
export function validHoldersOf(world: World, page: Page): Page[]
{
    return page.system !== undefined || isCountedItem(world, page) ? [] : holdersOf(world, page.name).filter((holder) => holder !== page && canHold(holder.type, page.type));
}

/** The pages whose container field, by their type, or one of their deep lists lists the page named `name`, in the order of the world's pages (CON-1, SYS-15). */
export function holdersOf(world: World, name: string): Page[]
{
    return holderIndexOf(world).get(comparableText(name)) ?? [];
}

/**
 * The names a page lists in its container field, by its type (CON-1), and with the world in the deep lists of its system (SYS-15), but those it counts in a
 * stack, which holds no page (STK-3): none for a page that holds nothing.
 */
export function heldNames(page: Page, world?: World): string[]
{
    const own = containerFieldOf(page.type);
    const fields = world !== undefined ? holdingFields(world, page) : own === undefined ? [] : [own];
    return fields.flatMap((field) => textsIn(page.fields[field]).filter((entry) => readEntry(entry).shape !== "stack").flatMap(linkedPages));
}

/** The fields of a page that hold things: its container field, by its type (CON-1), then each deep list of the system it writes (SYS-15), as written. */
export function holdingFields(world: World, page: Page): string[]
{
    const deep = world.system?.deepLists ?? [];
    const own = containerFieldOf(page.type);
    return [...(own === undefined ? [] : [own]), ...Object.keys(page.fields).filter((field) => deep.some((list) => comparableText(list) === comparableText(field)))];
}

/** The field where a holder lists the page named `name`, the first of its holding fields that does; undefined when none does (CON-1, SYS-15). */
export function holdingField(world: World, holder: Page, name: string): string | undefined
{
    return holdingFields(world, holder).find((field) => linksIn(holder.fields[field]).some((linked) => comparableText(linked) === comparableText(name)));
}

/** Whether an item of the campaign is counted by some entry of a container, as [[Lembas]] 3: a kind, which is nowhere (STK-1, STK-3). */
export function isCountedItem(world: World, page: Page): boolean
{
    return page.system === undefined && page.type === "item" && countedIn(world).has(comparableText(page.name));
}

const countedIn = rememberedByObject((world: World): Set<string> => {
    return new Set(world.pages.flatMap((holder) => {
        const field = containerFieldOf(holder.type);
        return field === undefined ? [] : textsIn(holder.fields[field]).flatMap((entry) => {
            const read = readEntry(entry);
            return read.shape === "stack" ? [comparableText(read.page)] : [];
        });
    }));
});

// Who lists each name in their contents or inventory, so that locating a page costs as much as its chain.
const holderIndexOf = rememberedByObject((world: World) => groupedByName(world.pages, (page) => heldNames(page, world)));
