// What write asks OpenStreetMap in a real city (CIT-9–CIT-11), and only then: before a place is written, the search of its name or of the address `at` gives;
// after a city or a quarter of a large one is written, its centre and its streets. Saved in the region's file; a failure leaves the city as invented, and says so.
import type { Context } from "../../core/context.ts";
import { files } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { boundsAround, centreOf, distanceBetween, type Found, isInhabited, kindText, levelText, type Point, type RealFile, realFileText, realKinds } from "../../map/index.ts";
import { isEmptyField, locate, type Page, pageCalled, parsePageReference, type World } from "../../pages/index.ts";
import { builtRegionOf } from "../shared/places/built.ts";
import { placedPosition, type Region, regionsOf } from "../shared/places/placed.ts";
import { readRegionFile, realFilePath, realOf, savedSearch } from "../shared/real/file.ts";
import { mapPointOf, realCityProblem, realTownOf } from "../shared/real/lines.ts";
import { fetchExtract, reasonOf, searchOffText, searchPlaces, sourcesOf } from "../shared/real/network.ts";

/** A place about to be written, as the search before it needs it: its name, its page when it exists, the name of what will hold it, its fields. */
export interface RealPlacing
{
    name: string;
    existing?: Page;
    holder?: string;
    position: unknown;
    stops: unknown;
}

// Up to this radius a city takes every way; past it, its main ways, and each quarter its own (CIT-10).
export const allDetailRadius = 3000;

// The largest circle that takes streets, in m (CIT-10): a city's main ways, up to some 360 tiles; a quarter's every way, up to some 230.
const largestTown = 25_000;
const largestQuarter = 5000;

// What a failed download says the player can do (CIT-13).
const ownMap = "The player can give a map of their own in campaign.yaml's street-maps, the https address of a .pmtiles file or one of this computer by its full path: it takes the place of the default ones, which are no longer tried.";

// How long the requests of one write may take in all, in ms.
const networkTime = 40_000;

// How many places a search gives, at most: of a place, the first inside the city's circle is taken; of a city, the first inhabited one.
export const searchLimit = 10;

/** The time the requests of a write may take, and the call's own cancel. */
export function networkSignal(context: Context): AbortSignal
{
    return AbortSignal.any([...(context.signal === undefined ? [] : [context.signal]), AbortSignal.timeout(networkTime)]);
}

/** The text a place is searched by in a real city (CIT-11): an address `at` gives, or a new place's name when it has no position; undefined for any other. */
export function searchedText(placing: RealPlacing): string | undefined
{
    const at = typeof placing.position === "string" ? /^\s*at\s+(.+?)\s*$/i.exec(placing.position) : null;

    if (at !== null) {
        return at[1];
    }

    return placing.existing === undefined && placing.position === undefined && isEmptyField(placing.stops) ? placing.name : undefined;
}

/**
 * The search before a place is written in a real city (CIT-11), saved in the city's file, the places that found nothing too; what write says when it could not
 * search. Nothing for a place outside one, or one already searched.
 */
export async function searchBeforeWrite(world: World, context: Context, placing: RealPlacing, signal: AbortSignal): Promise<string[]>
{
    const text = searchedText(placing);
    const holder = placing.holder === undefined ? (placing.existing === undefined ? undefined : locate(world, placing.existing).chain[0]) : pageCalled(world, parsePageReference(placing.holder).name);
    // Only a place a region holds gets a point; what an inn holds stands where the inn is (CIT-3).
    const region = holder !== undefined && regionsOf(world).some((one) => one.page === holder);
    const real = text === undefined || holder === undefined || !region ? undefined : realTownOf(world, holder);

    if (text === undefined || real === undefined || savedSearch(real.file, text) !== undefined) {
        return [];
    }

    const { town, anchor } = real;
    const invented = `${placing.name} is placed as in an invented town`;

    const server = sourcesOf(world.root).places;

    // Why the city has no centre, and what brings it: never a write that would search nothing.
    if (anchor === undefined) {
        const unsearched = `${town.page.name} has no centre from OpenStreetMap, so ${text} was not searched: ${invented}.`;
        const known = real.file?.real !== undefined && comparableText(real.file.real) === comparableText(real.real);
        const why = server === undefined
            ? `${searchOffText}, then write ${town.page.name} again.`
            : context.download === undefined
            ? `Here the engine does not reach the web: a write of ${town.page.name} where it does looks for its centre.`
            : known
            ? `OpenStreetMap knows no ${real.real}: give ${town.page.name} a real it knows, such as a district and its city.`
            : `Writing ${town.page.name} again looks for it.`;
        return [`${unsearched} ${why}`];
    }

    if (server === undefined || context.download === undefined) {
        return [server === undefined ? `${searchOffText}: ${invented}.` : `Here the engine does not reach OpenStreetMap: ${invented}.`];
    }

    try {
        const found = await searchPlaces(context, server, text, searchLimit, signal, boundsAround(anchor, { east: 0, north: 0 }, town.radius));
        saveSearch(world.root, town.page, real.file, text, found);
        return [];
    } catch (error) {
        return [`OpenStreetMap's search failed (${reasonOf(error)}): ${invented}. To look again, write ${placing.name}, set position="at ${text}".`];
    }
}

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
 * After a city or a quarter is written (CIT-9, CIT-10): for a city with `real`, its centre once and its streets, every way up to 3 km of radius, past it the
 * main ones; for a quarter of a city past 3 km, its own circle's. What write says: how many ways came and their credit, or that the city stays invented and
 * the next write tries again.
 */
export async function downloadAfterWrite(world: World, context: Context, page: Page, signal: AbortSignal): Promise<string[]>
{
    const real = realTownOf(world, page);
    const town = builtRegionOf(world, page);

    // real belongs to the town: a quarter takes its city's streets, never its own.
    const own = realOf(page);
    const fix = real === undefined ? `write ${town?.page.name}, set real="${own}", and take real off ${page.name}` : `${town?.page.name} has its own already: take real off ${page.name}`;
    const misplaced = own === undefined || town === undefined || town.page === page ? [] : [`${page.name} is in ${town.page.name}, and only the town that holds its quarters takes real, its quarters its streets: ${fix}.`];

    if (real === undefined) {
        // Of a real city that has no position the write said why before it was written (CIT-9).
        const problem = own === undefined || misplaced.length > 0 ? undefined : realCityProblem(world, page);
        return problem === undefined || problem.lacks === "position" ? misplaced : [problem.text];
    }

    if (real.town.page.path === page.path) {
        return townDownload(world, context, real, signal);
    }

    const quarter = regionsOf(world).find((region) => region.page.path === page.path);
    const streets = quarter === undefined || real.anchor === undefined || real.town.radius <= allDetailRadius ? [] : await quarterDownload(world, context, quarter, { town: real.town, anchor: real.anchor }, signal);
    return [...misplaced, ...streets];
}

/** Saves what the search of a city's `real` found, its centre the first inhabited place (CIT-9): another city's searches go with it, as they found its places. */
export function saveCentre(root: string, page: Page, real: string, found: Found[]): RealFile
{
    const anchor = centreOf(found)?.at;
    const file = { searches: { [comparableText(real)]: found }, real, ...(anchor === undefined ? {} : { anchor }) };
    writeFile(root, page, file);
    return file;
}

/** The centre and the streets of a city, as needed: the centre once for what `real` names, the streets when they are missing or for another circle. */
async function townDownload(world: World, context: Context, real: NonNullable<ReturnType<typeof realTownOf>>, signal: AbortSignal): Promise<string[]>
{
    const { town } = real;
    const name = town.page.name;
    const servers = sourcesOf(world.root);
    let file = real.file;
    let anchor = real.anchor;

    if (town.radius > largestTown) {
        return [
            `${name} is ${km(town.radius)} km of radius, past the ${
                km(largestTown)
            } km a real town takes: it stays an invented town, and nothing was asked of OpenStreetMap. real names a city, never a region or a country: give ${name} its city's radius; a larger city takes quarters, each with its own streets.`,
        ];
    }

    const searched = file?.real !== undefined && comparableText(file.real) === comparableText(real.real);
    const stays = `${name} works as an invented town meanwhile, and the next write of ${name} tries again`;
    // What the search took for the centre, said once, when it takes it.
    let taken: string[] = [];

    if (anchor === undefined && searched) {
        return [`OpenStreetMap knows no ${real.real}: ${name} stays an invented town. Give real a place it knows, such as a district and its city.`];
    }

    if (anchor === undefined) {
        if (context.download === undefined) {
            return [`Here the engine does not reach the web, where OpenStreetMap finds ${real.real}: ${name} works as an invented town until a write of it where it does.`];
        }

        if (servers.places === undefined) {
            return [`${searchOffText}. Meanwhile the engine cannot find where ${real.real} is: ${name} stays an invented town.`];
        }

        let found: Found[];

        try {
            found = await searchPlaces(context, servers.places, real.real, searchLimit, signal);
        } catch (error) {
            return [`OpenStreetMap's search failed (${reasonOf(error)}): ${stays}.`];
        }

        const centre = centreOf(found);
        anchor = centre?.at;
        file = saveCentre(world.root, town.page, real.real, found);

        if (centre === undefined || anchor === undefined) {
            return [`OpenStreetMap knows no ${real.real}: ${name} stays an invented town. Give real a place it knows, such as a district and its city.`];
        }

        taken = [centreText(name, centre)];
    }

    const before = needsStreets(file, anchor, { east: 0, north: 0 }, town.radius) ? await streetsOf(world, context, servers.streets, town, anchor, { east: 0, north: 0 }, signal) : undefined;

    if (before !== undefined && "failed" in before) {
        return [...taken, `The streets of ${name} did not come (${before.failed}): ${stays}. ${ownMap}`, ...newlyReal(world, real, anchor)];
    }

    if (before !== undefined) {
        // Read again: another write in this city may have saved a search while the streets came.
        writeFile(world.root, town.page, { ...(readRegionFile(world.root, town.page) ?? file ?? { searches: {} }), extract: before.extract });
    }

    const came = before === undefined
        ? []
        : [cameText(name, before.extract.lines, town.radius > allDetailRadius), `New places in ${name}: a real one with no position, found by its name; an invented one at a street or an address; never a distance.`];
    return [...taken, ...came, ...newlyReal(world, real, anchor)];
}

/**
 * What a search took for the centre of a city (CIT-9), for a namesake or a province to be seen: "Found on OpenStreetMap: Ferrara, a city, in Emilia-Romagna,
 * Italia."; with how to take another.
 */
export function centreText(name: string, place: Found): string
{
    const not = isInhabited(place) ? "" : " It is no city, town or part of one.";
    return `${foundText(place, true)}${not} ${name} has its centre there: if that is another place, write ${name}, set real="<the place, its region and its country>".`;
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

/** A quarter's own streets, in a city past 3 km of radius (CIT-10). */
async function quarterDownload(world: World, context: Context, quarter: Region, real: { town: Region; anchor: { lat: number; lon: number; }; }, signal: AbortSignal): Promise<string[]>
{
    const file = readRegionFile(world.root, quarter.page);

    if (quarter.radius > largestQuarter) {
        return [
            `${quarter.page.name} is ${km(quarter.radius)} km of radius, past the ${km(largestQuarter)} km a quarter of a real town takes: it has only the main ways of ${real.town.page.name}. Write it smaller, or as several quarters.`,
        ];
    }

    const around = { east: quarter.centre.east - real.town.centre.east, north: quarter.centre.north - real.town.centre.north };

    if (!needsStreets(file, real.anchor, around, quarter.radius)) {
        return [];
    }

    const came = await streetsOf(world, context, sourcesOf(world.root).streets, quarter, real.anchor, around, signal);

    if ("failed" in came) {
        return [`The streets of ${quarter.page.name} did not come (${came.failed}): it has only the main ways of ${real.town.page.name} meanwhile, and the next write of ${quarter.page.name} tries again. ${ownMap}`];
    }

    writeFile(world.root, quarter.page, { searches: {}, anchor: real.anchor, extract: came.extract });
    return [cameText(quarter.page.name, came.extract.lines, false)];
}

/** The streets of a circle, every way, or the main ones for a city past 3 km; why they did not come. */
async function streetsOf(
    world: World,
    context: Context,
    servers: string[],
    region: Region,
    anchor: { lat: number; lon: number; },
    around: { east: number; north: number; },
    signal: AbortSignal,
): Promise<{ extract: Awaited<ReturnType<typeof fetchExtract>>; } | { failed: string; }>
{
    const isTown = around.east === 0 && around.north === 0 && realTownOf(world, region.page)?.town.page === region.page;
    const detail = isTown && region.radius > allDetailRadius ? "main" : "all";

    try {
        return { extract: await fetchExtract(context, servers, { anchor, around, radius: region.radius, detail }, signal) };
    } catch (error) {
        return { failed: reasonOf(error) };
    }
}

/** Whether a region's file lacks the streets of its circle: none yet, or of another anchor, centre or radius. */
function needsStreets(file: RealFile | undefined, anchor: { lat: number; lon: number; }, around: { east: number; north: number; }, radius: number): boolean
{
    const extract = file?.extract;
    return extract === undefined || extract.anchor.lat !== anchor.lat || extract.anchor.lon !== anchor.lon || Math.abs(extract.around.east - around.east) >= 1
        || Math.abs(extract.around.north - around.north) >= 1 || Math.abs(extract.radius - radius) >= 1;
}

/** "Camden has 1,520 lines from OpenStreetMap: 840 ways, 310 of them named, …": what came, and its credit (CIT-10). */
function cameText(name: string, lines: { kind: string; name?: string; }[], main: boolean): string
{
    const ways = lines.filter((line) => realKinds.indexOf(line.kind as (typeof realKinds)[number]) < 4);
    const named = new Set(ways.flatMap((line) => (line.name === undefined ? [] : [comparableText(line.name)])));
    const others = lines.length - ways.length;
    const part = main ? " Over 3 km across, it holds its main ways alone: each quarter written in it brings its own streets." : "";
    return `${name} takes its streets from OpenStreetMap: ${ways.length} ways, ${named.size} streets by name, ${others} lines of water, parks and railways (© OpenStreetMap contributors, ODbL).${part}`;
}

/** Once, as a city becomes real with places already written: they keep their points, and how to bring one where it really is (CIT-11). */
function newlyReal(world: World, real: NonNullable<ReturnType<typeof realTownOf>>, anchor: { lat: number; lon: number; }): string[]
{
    if (real.anchor !== undefined && real.anchor.lat === anchor.lat && real.anchor.lon === anchor.lon) {
        return [];
    }

    const placed = world.pages.some((page) => page !== real.town.page && page.type === "place" && placedPosition(world, page) !== undefined && locate(world, page).chain.includes(real.town.page));
    return placed ? [`Places written before in ${real.town.page.name} keep their points: to bring one where it really is, write it, set position="at <its name or address>".`] : [];
}

/** A city's file with a search added. */
function saveSearch(root: string, town: Page, file: RealFile | undefined, text: string, found: Found[]): void
{
    // Read again: another write in this city may have saved its own search, or the streets, while this one waited on the web.
    const now = readRegionFile(root, town) ?? file;
    writeFile(root, town, { ...(now ?? { searches: {} }), searches: { ...now?.searches, [comparableText(text)]: found } });
}

function writeFile(root: string, page: Page, file: RealFile): void
{
    files().write(realFilePath(root, page), realFileText(file));
}

/** Metres as kilometres, for a message. */
function km(metres: number): number
{
    return metres / 1000;
}
