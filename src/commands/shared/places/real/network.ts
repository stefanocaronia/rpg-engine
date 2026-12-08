// What a real city asks of the web (CIT-10, CIT-11, CIT-13), only as the master writes: the maps of streets campaign.yaml names, else the latest build of
// Protomaps Basemap, each tried once; the geocoder, OpenStreetMap's by default; the engine's name and the repository's link with each request, and a search
// a second at least after the one before. The streets come through one function, so that nothing else knows where from.
import { basename, isAbsolute } from "node:path";
import { readOneSetting, readStreetMaps, realServers } from "../../../../campaign/index.ts";
import type { Context } from "../../../../core/context.ts";
import { fileRange } from "../../../../core/files.ts";
import { getVersion } from "../../../../core/version.ts";
import { pauseFor } from "../../../../core/wait.ts";
import { type Bounds, type Detail, type Extract, type Found, latestBuild, type LatLon, type Point, type RangeReader, readExtract, readSearch, searchAddress, type Source } from "../../../../map/index.ts";

/** What write says while campaign.yaml turns the search of places off: that it is off, and how to turn it on (CIT-13). */
export const searchOffText = `campaign.yaml turns the search of places off (place-server: off); config place-server ${realServers.places} turns it on`;

/** Where a campaign's real cities come from: the maps of streets, tried in order, none when turned off; the geocoder, none when off. */
export interface RealSources
{
    streets: string[];
    places?: string;
}

// The most a list of builds and an answer of the geocoder may weigh.
const largestList = 4 * 1024 * 1024;
const largestSearch = 1024 * 1024;

// The least time between two searches of the geocoder, as its policy asks.
const searchGap = 1000;

// When the last search went, in the clock of the context that sent it: one process, one gap.
let lastSearch: number | undefined;

// How long the requests of one command may take in all, in ms.
const networkTime = 40_000;

/** The time the requests of a command may take, and the call's own cancel. */
export function networkSignal(context: Context): AbortSignal
{
    return AbortSignal.any([...(context.signal === undefined ? [] : [context.signal]), AbortSignal.timeout(networkTime)]);
}

/** The sources campaign.yaml names (CIT-13): unset, the latest build of Protomaps and OpenStreetMap's geocoder; street-maps none, or place-server off, none. */
export function sourcesOf(root: string): RealSources
{
    const places = readOneSetting(root, "place-server");
    const place = typeof places === "string" && /^https:\/\/\S+$/.test(places) ? places : places === "off" ? undefined : realServers.places;
    return { streets: readStreetMaps(root), ...(place === undefined ? {} : { places: place }) };
}

/** The User-Agent of the engine's requests for a real city: its name, its version and the repository's link. */
export function userAgent(): string
{
    return `rpg-engine/${getVersion()} (+https://github.com/stefanocaronia/rpg-engine)`;
}

/** The places the geocoder finds for a text, at most `limit`, within a box when given; a second at least after the search before. Throws, saying why, on failure. */
export async function searchPlaces(context: Context, server: string, text: string, limit: number, signal: AbortSignal, bounds?: Bounds): Promise<Found[]>
{
    const download = context.download;

    if (download === undefined) {
        throw new Error("here the engine does not reach the web");
    }

    const wait = lastSearch === undefined ? 0 : searchGap - (context.now().getTime() - lastSearch);

    if (wait > 0) {
        await (context.pause ?? pauseFor)(Math.min(wait, searchGap));
    }

    lastSearch = context.now().getTime();
    const bytes = await download(searchAddress(server, text, limit, bounds), largestSearch, signal, { "User-Agent": userAgent() }).catch((error: unknown) => {
        throw new Error(reasonOf(error));
    });
    return readSearch(new TextDecoder().decode(bytes));
}

/**
 * The extract of a circle, its centre in metres from the anchor (CIT-10): from the first of the maps that gives one, each tried once, read by byte ranges.
 * Throws, naming each map tried and why it failed, when none gives one.
 */
export async function fetchExtract(context: Context, maps: string[], asking: { anchor: LatLon; around: Point; radius: number; detail: Detail; }, signal: AbortSignal): Promise<Extract>
{
    if (maps.length === 0) {
        throw new Error("campaign.yaml names no map of streets (street-maps: none)");
    }

    const reasons: string[] = [];

    for (const map of maps) {
        if (signal.aborted) {
            reasons.push(`${map}: not tried, the time ran out`);
            continue;
        }

        try {
            const { read, source } = await openSource(context, map, signal);
            return await readExtract(read, { ...asking, ...source, date: context.now().toISOString().slice(0, 10) });
        } catch (error) {
            reasons.push(`${map}: ${reasonOf(error)}`);
        }
    }

    throw new Error(`tried ${reasons.join("; ")}`);
}

/** Why a request failed, in a few words: the download's reason without its address and its remedy for a file. */
export function reasonOf(error: unknown): string
{
    const text = error instanceof Error ? error.message : String(error);
    return text.replace(/^https:\/\/\S+ /, "").replace(/: check the address.*$/, "").replace(/\.$/, "");
}

/** How a map of streets is read, by ranges, and what its extract says it came from: a list of Protomaps's builds, its latest; an https file; a file of this computer. */
async function openSource(context: Context, map: string, signal: AbortSignal): Promise<{ read: RangeReader; source: Source; }>
{
    const download = context.download;

    if (!/^https:\/\//i.test(map)) {
        if (/^[\\/]{2}/.test(map)) {
            throw new Error("a path of the network is not read, as opening it hands this computer's login to that server: copy the .pmtiles file here and give its full path");
        }

        if (/^http:\/\//i.test(map)) {
            throw new Error("only an https address is read: write it with https://");
        }

        if (!isAbsolute(map)) {
            throw new Error("a file of this computer is given by its full path");
        }

        return { read: async (offset, length) => fileRange(map, offset, length), source: { source: "a file of this computer", build: basename(map), schema: "", built: "" } };
    }

    if (download === undefined) {
        throw new Error("here the engine does not reach the web");
    }

    const headers = { "User-Agent": userAgent() };
    const byRanges = (url: string): RangeReader => (offset, length) => download(url, length, signal, { ...headers, Range: `bytes=${offset}-${offset + length - 1}` });

    // A list of builds, as Protomaps's: the latest, every time.
    if (/\.json$/i.test(new URL(map).pathname)) {
        const build = latestBuild(new TextDecoder().decode(await download(map, largestList, signal, headers)));
        return { read: byRanges(`${realServers.builds}${build.key}`), source: { source: "Protomaps Basemap", build: build.key, schema: build.version, built: build.day } };
    }

    // Any other archive says its schema and the day of its data in its metadata, when it does (readExtract).
    return { read: byRanges(map), source: { source: new URL(map).host, build: basename(new URL(map).pathname), schema: "", built: "" } };
}
