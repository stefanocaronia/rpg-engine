// The position the engine gives a real city written without one (CIT-9): the first real city of a map at its centre, the others where they really are from
// one already placed, by their two centres. Worked out before the write, so the page is written once with it, as any position (POS-3).
import type { Context } from "../../core/context.ts";
import { readLength } from "../../core/length.ts";
import { comparableText } from "../../core/text.ts";
import { centreOf, distanceBetween, type Found } from "../../map/index.ts";
import { changedEnvironment, formatPosition, isEmptyField, locate, mapKey, type Page, pageCalled, parsePageReference, readEnvironment, type World } from "../../pages/index.ts";
import { isBuilt } from "../shared/places/placed.ts";
import { searchLimit } from "../shared/real/found.ts";
import { mapPointOf, realCitiesOf, realTownOf } from "../shared/real/lines.ts";
import { reasonOf, searchOffText, searchPlaces, sourcesOf } from "../shared/real/network.ts";
import { centreText } from "./real.ts";

/** A place about to be written, as its fields will be: what is set, added to a list, removed from one, unset. */
export interface CityPlacing
{
    name: string;
    existing?: Page;
    holder?: string;
    set: Record<string, unknown>;
    add: Record<string, unknown[]>;
    remove: Record<string, unknown[]>;
    unset: string[];
}

/** What the engine gives a real city without a position: the position, when it found one; what write says; the search that found it, to save with the city. */
export interface CityPosition
{
    position?: string;
    notes: string[];
    found?: Found[];
}

/**
 * The position of a city about to be written with `real`, a radius and a fabric of its own and no position, in no town (CIT-9); undefined for any other
 * page. The first real city of its map at the centre, with no search; another from a real city placed on that map, by the centre OpenStreetMap gives it.
 */
export async function cityPosition(world: World, context: Context, placing: CityPlacing, signal: AbortSignal): Promise<CityPosition | undefined>
{
    const { name, existing } = placing;
    const field = (key: string): unknown => fieldOf(placing, key);
    const real = typeof field("real") === "string" ? String(field("real")).trim() : "";
    const holder = placing.holder === undefined ? (existing === undefined ? undefined : locate(world, existing).chain[0]) : pageCalled(world, parsePageReference(placing.holder).name);

    if (real === "" || !isEmptyField(field("position")) || readLength(field("radius")) === undefined || !hasFabric(placing) || (holder !== undefined && isBuilt(world, holder))) {
        return undefined;
    }

    const map = holder !== undefined ? mapKey(world, holder) : existing === undefined ? "" : mapKey(world, existing);
    const others = realCitiesOf(world).filter((city) => city.page !== existing && mapKey(world, city.page) === map);
    const move = `To move it, write ${name} with another position`;

    if (others.length === 0) {
        const position = formatPosition({ east: 0, north: 0 });
        return { position, notes: [`${name} had no position: the first real city of its map, it stands at the map's centre, position="${position}". ${move}, such as position="5 km W, 2 km N".`] };
    }

    const placed = others.flatMap((city) => {
        const anchor = realTownOf(world, city.page)?.anchor;
        return anchor === undefined ? [] : [{ town: city, anchor }];
    })[0];
    const by = placed ?? { town: others[0] };
    const own = `or give it one, such as position="40 km SE of [[${by.town.page.name}]]"`;
    const none = `so ${name} has no position: the engine places a real city as far from ${by.town.page.name} as it really is`;
    const server = sourcesOf(world.root).places;

    if (placed === undefined) {
        return { notes: [`${by.town.page.name} has no centre from OpenStreetMap yet, ${none}. Write ${by.town.page.name} again, then ${name}, ${own}.`] };
    }

    if (context.download === undefined || server === undefined) {
        const why = server === undefined ? `OpenStreetMap is not asked where ${real} is, ${none}: ${searchOffText}.` : `Here the engine does not reach the web, where OpenStreetMap finds ${real}, ${none}.`;
        return { notes: [`${why} Or give it a position, such as position="40 km SE of [[${by.town.page.name}]]".`] };
    }

    let found: Found[];

    try {
        found = await searchPlaces(context, server, real, searchLimit, signal);
    } catch (error) {
        return { notes: [`OpenStreetMap's search failed (${reasonOf(error)}), ${none}. Write ${name} again to try, ${own}.`] };
    }

    const centre = centreOf(found);

    if (centre === undefined) {
        return { notes: [`OpenStreetMap knows no ${real}, ${none}. Give real a place it knows, such as a district and its city, ${own}.`] };
    }

    const point = mapPointOf(placed, centre.at);
    const position = formatPosition(point);
    const km = Math.round(distanceBetween(placed.town.centre, point) / 100) / 10;
    return {
        position,
        found,
        notes: [
            centreText(name, centre),
            `${name} had no position: it stands where it really is, ${km} km from ${placed.town.page.name}, position="${position}". ${move}, such as position="40 km SE of [[${placed.town.page.name}]]".`,
        ],
    };
}

/** A field of the page as the write leaves it, by its name in any case: set, kept, or unset. */
function fieldOf(placing: CityPlacing, name: string): unknown
{
    const named = (record: Record<string, unknown> | undefined): unknown => Object.entries(record ?? {}).find(([key]) => comparableText(key) === name)?.[1];

    if (placing.unset.some((one) => comparableText(one) === name)) {
        return undefined;
    }

    return named(placing.set) ?? named(placing.existing?.fields);
}

/** Whether the city will have a fabric of its own in its environment (CIT-1), as the write leaves it. */
function hasFabric(placing: CityPlacing): boolean
{
    const items = (record: Record<string, unknown[]>): unknown[] => Object.entries(record).flatMap(([key, value]) => (comparableText(key) === "environment" ? value : []));

    try {
        const lines = changedEnvironment(fieldOf(placing, "environment"), items(placing.add), items(placing.remove), placing.name);
        const read = readEnvironment(lines);
        return !("problem" in read) && read.entries.some((entry) => comparableText(entry.name) === "fabric" && entry.value.trim() !== "");
    } catch {
        // An environment that does not read is refused by the write itself, with its reason.
        return false;
    }
}
