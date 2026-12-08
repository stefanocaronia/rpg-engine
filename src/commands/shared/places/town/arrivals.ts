// A place with no position that comes into a real city after it was written (CIT-11): moved there, added to contains, or there already when the city becomes
// real. Searched by its title as a new place; found, it takes its true point; not found, one added to contains gets a point as in any town, any other none.
import type { Context } from "../../../../core/context.ts";
import { appendLogEntry } from "../../../../core/log.ts";
import type { LatLon } from "../../../../map/index.ts";
import { formatPosition, isEmptyField, locate, type Page, withPage, type World, writePage } from "../../../../pages/index.ts";
import { newDatedLogEntry } from "../../time/time.ts";
import { type RealTown, realTownOf } from "../real/lines.ts";
import { searchOffText } from "../real/network.ts";
import type { Measures } from "../world/measures.ts";
import { placedPosition, regionsOf } from "../world/placed.ts";
import { realSpot, searchInTown, type Unsearched } from "./found.ts";

/** A place that comes into a real city, and whether the engine chooses its point when OpenStreetMap does not have it, as for one added to contains (CIT-3). */
export interface Arrival
{
    page: Page;
    chosen: boolean;
}

/** The real city with a centre whose region holds a place with no point of its own or from its roads, no stops and no radius (CIT-11); undefined for any other. */
export function arrivalTown(world: World, page: Page): (RealTown & { anchor: LatLon; holder: Page; }) | undefined
{
    const { fields } = page;

    if (page.type !== "place" || page.system !== undefined || !isEmptyField(fields.position) || !isEmptyField(fields.stops) || !isEmptyField(fields.radius)) {
        return undefined;
    }

    // Only a place a region holds gets a point; what an inn holds stands where the inn is (CIT-3).
    const holder = locate(world, page).chain[0];
    const real = holder === undefined || !regionsOf(world).some((region) => region.page === holder) ? undefined : realTownOf(world, holder);
    return holder === undefined || real?.anchor === undefined || placedPosition(world, page) !== undefined ? undefined : { ...real, anchor: real.anchor, holder };
}

/**
 * Searches each arrival by its title and writes the point found, with its line in the log (CIT-11). Returns the world after it, what the command says, and the
 * arrivals added to contains that took no point here, for the caller to place as in any town.
 */
export async function placeArrivals(root: string, context: Context, world: World, measures: Measures, arrivals: Arrival[], signal: AbortSignal): Promise<{ world: World; notes: string[]; toChoose: Page[]; }>
{
    let now = world;
    const notes: string[] = [];
    const toChoose: Page[] = [];

    for (const arrival of arrivals) {
        const page = now.pages.find((one) => one.path === arrival.page.path) ?? arrival.page;
        const real = arrivalTown(now, page);

        if (real === undefined) {
            toChoose.push(...(arrival.chosen ? [page] : []));
            continue;
        }

        const unsearched = signal.aborted ? "late" : await searchInTown(root, context, real, page.name, signal);
        const spot = unsearched === undefined ? realSpot(now, measures, { name: page.name, page, holder: real.holder }, page.name) : undefined;

        if (spot?.point !== undefined) {
            const position = formatPosition(spot.point);
            now = withPage(now, page, writePage(now, page.name, undefined, { set: { position } }).page);
            appendLogEntry(root, newDatedLogEntry(root, context, "page-updated", "hidden", { page: page.name, set: { position }, why: `found on OpenStreetMap in ${real.town.page.name}` }));
            notes.push(...spot.notes);
            continue;
        }

        if (arrival.chosen) {
            toChoose.push(page);
        }

        notes.push(...(arrival.chosen && spot !== undefined ? spot.notes : unplacedNotes(page.name, real.town.page.name, unsearched, arrival.chosen)));
    }

    return { world: now, notes, toChoose };
}

/** Why an arrival took no true point: for one the engine places, as for a new place; for any other, that it has none, and how to give it one (CIT-11). */
function unplacedNotes(name: string, town: string, unsearched: Unsearched | "late" | undefined, chosen: boolean): string[]
{
    const invented = `${name} is placed as in an invented town`;
    const again = `To look again, write ${name}, set position="at ${name}".`;
    const remedy = `To give it one, write ${name}, set position="at <its name on the map, or its address>", or position="on <a street>", or position="near [[<a place>]]".`;

    if (unsearched === undefined) {
        return [`OpenStreetMap has no ${name} in ${town}: ${name} has no point there. ${remedy}`];
    }

    if (unsearched === "late") {
        const late = `The time for this command's requests ran out before ${name} was searched in ${town}`;
        return [chosen ? `${late}: ${invented}. ${again}` : `${late}: it has no point there. ${remedy}`];
    }

    if ("failed" in unsearched) {
        return [chosen ? `OpenStreetMap's search failed (${unsearched.failed}): ${invented}. ${again}` : `OpenStreetMap's search failed (${unsearched.failed}), so ${name} has no point in ${town}. ${remedy}`];
    }

    const why = unsearched.off ? searchOffText : "Here the engine does not reach OpenStreetMap";
    return [chosen ? `${why}: ${invented}.` : `${why}, so ${name} was not searched in ${town} and has no point there. ${remedy}`];
}
