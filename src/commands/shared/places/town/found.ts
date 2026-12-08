// What OpenStreetMap found for a place of a real city (CIT-11), from the searches saved in the city's file: the point, and the words that say what it is.
import type { Context } from "../../../../core/context.ts";
import { comparableText } from "../../../../core/text.ts";
import { boundsAround, distanceBetween, type Found, isInhabited, isStreetKind, kindText, type LatLon, levelText, type Point, type RealFile } from "../../../../map/index.ts";
import type { Page, World } from "../../../../pages/index.ts";
import { readRegionFile, savedSearch, writeRegionFile } from "../real/file.ts";
import { mapPointOf, realStreetOf, type RealTown, realTownOf } from "../real/lines.ts";
import { reasonOf, searchPlaces, sourcesOf } from "../real/network.ts";
import type { Measures } from "../world/measures.ts";
import { type Region, regionsOf } from "../world/placed.ts";
import { groundOf, onOwnGround, whereText } from "./town.ts";

/** A spot of a real city (CIT-11): the point OpenStreetMap gives, when it found one, and what write says. */
export interface RealSpot
{
    point?: Point;
    notes: string[];
}

// How many places a search gives, at most: of a place, the first inside the city's circle is taken; of a city, the first inhabited one.
export const searchLimit = 10;

/**
 * What a city's saved search found for a text (CIT-11): the first place inside its circle, for a quarter the first inhabited one there before any other, with
 * its point on the city's map; none when it found none there; undefined when it was never made, or the city has no centre yet.
 */
export function foundInTown(world: World, holder: Page, text: string, quarter = false): { found?: { place: Found; point: Point; }; town: Region; } | undefined
{
    const real = realTownOf(world, holder);
    const saved = real === undefined ? undefined : savedSearch(real.file, text);

    if (real?.anchor === undefined || saved === undefined) {
        return undefined;
    }

    const { town, anchor } = real;
    const inside = saved.map((place) => ({ place, point: mapPointOf({ town, anchor }, place.at) })).filter((one) => distanceBetween(one.point, town.centre) <= town.radius);
    const found = (quarter ? inside.find((one) => isInhabited(one.place)) : undefined) ?? inside[0];
    return { ...(found === undefined ? {} : { found }), town };
}

/**
 * "Found on OpenStreetMap: The Dublin Castle, a pub, Parkway 94."; "a house, Pratt Street 12." when its name is its number or its street; "Piazza Grande, a
 * pedestrian street or square." when its street is its name. For a centre, the part of an address it is and the larger places it is in: "Ferrara, a city, in
 * Emilia-Romagna, Italia."
 */
export function foundText(place: Found, centre = false): string
{
    if (centre) {
        return `Found on OpenStreetMap: ${[place.name, levelText(place), ...(place.within === undefined ? [] : [`in ${place.within}`])].join(", ")}.`;
    }

    const address = [place.street, place.number].filter((part) => part !== undefined).join(" ");
    const same = (one: string | undefined, other: string | undefined): boolean => one !== undefined && other !== undefined && comparableText(one) === comparableText(other);
    const nameless = same(place.name, place.number) || (place.number !== undefined && same(place.name, place.street));
    const parts = [...(nameless ? [] : [place.name]), kindText(place.kind), ...(address === "" || same(address, place.name) ? [] : [address])];
    return `Found on OpenStreetMap: ${parts.join(", ")}.`;
}

/** Why a text was not searched in a real city (CIT-13): the search of places is off, or else the engine does not reach the web here; the request failed. */
export type Unsearched = { off: boolean; } | { failed: string; };

/**
 * Searches a text in a real city with a centre, within its circle, and saves the answer, an empty one too (CIT-11); nothing asked for a text searched before.
 * Undefined when searched, else why not.
 */
export async function searchInTown(root: string, context: Context, real: RealTown & { anchor: LatLon; }, text: string, signal: AbortSignal): Promise<Unsearched | undefined>
{
    const server = sourcesOf(root).places;

    if (savedSearch(real.file, text) !== undefined) {
        return undefined;
    }

    if (server === undefined || context.download === undefined) {
        return { off: server === undefined };
    }

    try {
        const found = await searchPlaces(context, server, text, searchLimit, signal, boundsAround(real.anchor, { east: 0, north: 0 }, real.town.radius));
        saveSearch(root, real.town.page, real.file, text, found);
        return undefined;
    } catch (error) {
        return { failed: reasonOf(error) };
    }
}

/** A city's file with a search added. */
export function saveSearch(root: string, town: Page, file: RealFile | undefined, text: string, found: Found[]): void
{
    // Read again: another write in this city may have saved its own search, or the streets, while this one waited on the web.
    const now = readRegionFile(root, town) ?? file;
    writeRegionFile(root, town, { ...(now ?? { searches: {} }), searches: { ...now?.searches, [comparableText(text)]: found } });
}

/**
 * Where OpenStreetMap has a place of a real city, by the search saved before (CIT-11): its point, and what it found, said for a namesake to be seen, with how
 * to refuse it; when it found nothing, a line, and the point is chosen as in any town. Undefined outside a real city, for a place not held by a region of it,
 * or one never searched.
 */
export function realSpot(world: World, measures: Measures, placing: { name: string; page?: Page; holder?: Page; }, text: string, quarter = false): RealSpot | undefined
{
    const { name, holder } = placing;
    const region = holder === undefined ? undefined : regionsOf(world).find((one) => one.page === holder);
    const result = holder === undefined || region === undefined ? undefined : foundInTown(world, holder, text, quarter);

    if (region === undefined || result === undefined) {
        return undefined;
    }

    if (result.found === undefined) {
        return {
            notes: [
                `OpenStreetMap has no ${text} in ${result.town.page.name}: ${name} is invented, placed as in any town.`,
                'If it is a real place, write it, set position="at <its name on the map, or its address>".',
            ],
        };
    }

    const { place, point } = result.found;
    const except = placing.page === undefined ? [] : [placing.page];
    const said = `${foundText(place, quarter)} ${name} stands ${whereText(world, point, region, measures, except)}.`;
    // A place named as the street it was found as: the street is the map's already, the place a spot on it; a square found as itself is a place of its own.
    const street = place.street ?? place.name;
    const bare = (text: string): string => comparableText(text).replace(/\s+/g, "");
    const square = bare(place.name) === bare(street) && !isStreetKind(place.kind);
    const named = bare(name) === bare(street) && !square && realStreetOf(world, holder, street).length > 0
        ? [`${street} is a street of the map already: this place is a spot on it, named for what is there, such as a shop or a portico.`]
        : [];
    const refuse = `If it is another place, write ${name}, set position="at <its name or address>", or a hint such as near [[<a place>]].`;
    // A real point stands where it is, the ground of another quarter too; what holds the place stays as written (D-318).
    const outside = region.page === result.town.page || onOwnGround(region, groundOf(world, region, except, false), point)
        ? []
        : [`That point is outside ${region.page.name}'s ground on the map: ${name} stays in ${region.page.name}, as written.`];
    return { point, notes: [said, ...named, refuse, ...outside] };
}
