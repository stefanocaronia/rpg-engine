// A new page written in the hands of who holds it (CON-13): checked as move checks it before the page is written, then put there as move puts it.
import type { Context } from "../../core/context.ts";
import { bracketsHint, type FieldChange, type Page, pageCalled, pagesWithName, type PageType, parsePageReference, validHoldersOf, withPage, type World } from "../../pages/index.ts";
import { movePages, pagesPlan } from "../shared/moves.ts";
import { checkMoveRoom } from "../shared/sheet/capacity.ts";

/**
 * The page that will hold the page a write creates, given as `in` (CON-13): refused, before anything is written, for a holder that is not there, one that cannot hold
 * the page as it will be written, and a page that exists and is elsewhere, which move takes; undefined for a page already in it.
 */
export function holderOf(world: World, given: string, target: { name: string; type?: PageType; existing?: Page; }, fields: FieldChange): Page | undefined
{
    const name = parsePageReference(given).name;
    const holder = pageCalled(world, name);

    if (holder === undefined) {
        throw new Error(`There is no page named ${name} to hold ${target.name}: in takes the page that holds it, as find shows it.${bracketsHint(name)} Nothing changed.`);
    }

    if (target.existing !== undefined) {
        const holders = validHoldersOf(world, target.existing);

        if (holders.some((one) => one.path === holder.path)) {
            return undefined;
        }

        const where = holders.length === 0 ? "" : ` and is in ${holders[0].name}`;
        throw new Error(`${target.existing.name} exists${where}: in is for a new page. To put it in ${holder.name}, move, page "${target.existing.name}", to ${holder.name}. Nothing changed.`);
    }

    // The new page as it will be written, for what it holds: a thing never goes into what it holds (CON-3).
    const page: Page = { name: target.name, ...(target.type === undefined ? {} : { type: target.type }), path: "", fields: { ...fields.add, ...fields.set }, body: "" };

    try {
        pagesPlan(withPage(world, undefined, page), [page], holder);
        // What the new thing takes of the room its holder has (LIM-3).
        checkMoveRoom(withPage(world, undefined, page), holder, [page], [], "Nothing moved.");
    } catch (error) {
        throw new Error((error as Error).message.replace(/ Nothing moved\.$/, " Nothing changed."));
    }

    return holder;
}

/** Puts a page just written into its holder (CON-13), as move does, with its line in the log and what it sets off; a holder that cannot be written says how to finish. */
export function placeIn(root: string, context: Context, world: World, page: Page, holder: Page): { world: World; notes: string[]; }
{
    try {
        const moved = movePages(root, context, world, [page], pagesWithName(world, holder.name)[0] ?? holder);
        return { world: moved.world, notes: [`${page.name} is in ${holder.name}.`, ...moved.notes] };
    } catch (error) {
        // The page is there: writing it again with in would be refused, and move finishes the work.
        const why = (error as Error).message.split(": fix it")[0].replace(/\.$/, "");
        throw new Error(`${page.name} is written, but not put in ${holder.name}: ${why}. Fix it, then move, page "${page.name}", to ${holder.name}.`);
    }
}
