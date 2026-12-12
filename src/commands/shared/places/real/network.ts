// What a real city asks of the web (CIT-10, CIT-11, CIT-13), only as the master writes: the maps of streets campaign.yaml names, else the latest build of
// Protomaps Basemap, each tried once; the geocoder campaign.yaml names, else the one the project's site names, else OpenStreetMap's; the engine's name and the
// repository's link with each request, and a search a second at least after the one before. The streets come through one function, so that nothing else
// knows where from.
import { basename, isAbsolute, join } from "node:path";
import { placeServerAddress, readOneSetting, readStreetMaps, realServers } from "../../../../campaign/index.ts";
import type { Context } from "../../../../core/context.ts";
import { readDataFile, writeDataFile } from "../../../../core/data-file.ts";
import { fileRange } from "../../../../core/files.ts";
import { keepPace } from "../../../../core/pace.ts";
import { getVersion } from "../../../../core/version.ts";
import { pauseFor } from "../../../../core/wait.ts";
import { type Bounds, type Detail, type Extract, type Found, latestBuild, type LatLon, type Point, type RangeReader, readExtract, readSearch, searchAddress, type Source } from "../../../../map/index.ts";

/** What write says while campaign.yaml turns the search of places off: that it is off, and how to turn it on (CIT-13). */
export const searchOffText = "campaign.yaml turns the search of places off (place-server: off); config place-server none turns it on, with the engine's own";

/** Where a campaign's real cities come from: the maps of streets, tried in order, none when turned off; the geocoder, none when off. */
export interface RealSources
{
    streets: string[];
    places?: PlaceServer;
}

/** The geocoder a campaign asks: the one the player chose in campaign.yaml, else the engine's (CIT-13). */
export interface PlaceServer
{
    chosen?: string;
}

// The most a list of builds, an answer of the geocoder and the site's file of the geocoder may weigh.
const largestList = 4 * 1024 * 1024;
const largestSearch = 1024 * 1024;
const largestServerFile = 16 * 1024;

// The least time between two searches of the geocoder, as its policy asks, for every process of this computer: the time of the last in the player's data folder.
const searchGap = 1000;
const searchTimeFile = "last-place-search";

// When the last search of this process went, where there is no data folder to share it: one process, one gap.
let lastSearch: number | undefined;

// The geocoder the project's site names, kept in the player's data folder and asked again a day later, for at most a few seconds.
const serverFile = "place-server.json";
const serverHolds = 24 * 60 * 60 * 1000;
const serverWait = 5000;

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
    const chosen = typeof places === "string" && isServer(places) ? places : undefined;
    return { streets: readStreetMaps(root), ...(places === "off" ? {} : { places: chosen === undefined ? {} : { chosen } }) };
}

/** The User-Agent of the engine's requests for a real city: its name, its version and the repository's link. */
export function userAgent(): string
{
    return `rpg-engine/${getVersion()} (+https://github.com/stefanocaronia/rpg-engine)`;
}

/**
 * The places the geocoder finds for a text, at most `limit`, within a box when given; a second at least after the search before, of any process of this
 * computer. Throws, saying why, on failure.
 */
export async function searchPlaces(context: Context, server: PlaceServer, text: string, limit: number, signal: AbortSignal, bounds?: Bounds): Promise<Found[]>
{
    const download = context.download;

    if (download === undefined) {
        throw new Error("here the engine does not reach the web");
    }

    const address = server.chosen ?? await engineServer(context, download, signal);
    await searchTurn(context);
    const bytes = await download(searchAddress(address, text, limit, bounds), largestSearch, signal, { "User-Agent": userAgent() }).catch((error: unknown) => {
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

/**
 * The geocoder the project's site names (CIT-13), so that it changes without an update, as Nominatim's policy asks: asked only for a search, once a day at
 * most and for a few seconds; while the site does not answer or says nothing readable, the last it named, else the engine's own. With no data folder to keep
 * it in, the site would be asked at every search: the engine's own.
 */
async function engineServer(context: Context, download: NonNullable<Context["download"]>, signal: AbortSignal): Promise<string>
{
    if (context.home === undefined) {
        return realServers.places;
    }

    const file = join(context.home, serverFile);
    const kept = keptServer(readDataFile(file));
    const now = context.now().getTime();

    if (kept.checked !== undefined && now - kept.checked >= 0 && now - kept.checked < serverHolds) {
        return kept.server ?? realServers.places;
    }

    // Only the file's own address and the engine's name: nothing of the player or of the campaign goes with this request.
    const read = await download(placeServerAddress, largestServerFile, AbortSignal.any([signal, AbortSignal.timeout(serverWait)]), { "User-Agent": userAgent() })
        .then((bytes) => serverOf(bytes), () => undefined);
    const server = read ?? kept.server;

    try {
        // A failed ask is kept too: the site is asked again a day later, never at each search while it does not answer.
        writeDataFile(file, { checked: new Date(now).toISOString(), ...(server === undefined ? {} : { server }) });
    } catch {
        // A folder that cannot be written only means the site is asked again at the next search.
    }

    return server ?? realServers.places;
}

/** What the kept file says: when the site was last asked and the last geocoder it named, each missing where it does not read. */
function keptServer(kept: unknown): { checked?: number; server?: string; }
{
    const read = (typeof kept === "object" && kept !== null ? kept : {}) as Record<string, unknown>;
    const checked = typeof read.checked === "string" ? Date.parse(read.checked) : Number.NaN;
    return { ...(Number.isNaN(checked) ? {} : { checked }), ...(typeof read.server === "string" && isServer(read.server) ? { server: read.server } : {}) };
}

/** The geocoder the site's file names; undefined where it is not JSON or names no https address. */
function serverOf(bytes: Uint8Array): string | undefined
{
    try {
        const read = JSON.parse(new TextDecoder().decode(bytes)) as unknown;
        const server = typeof read === "object" && read !== null ? (read as Record<string, unknown>).server : undefined;
        return typeof server === "string" && isServer(server) ? server : undefined;
    } catch {
        return undefined;
    }
}

/** Whether a text is the https address of a geocoder's search, of a reasonable length. */
function isServer(text: string): boolean
{
    return text.length <= 2000 && /^https:\/\/\S+$/.test(text);
}

/** Waits for this search's turn, a second at least after the one before: of any process of this computer, by the file in the player's data folder. */
async function searchTurn(context: Context): Promise<void>
{
    const pause = context.pause ?? pauseFor;

    if (context.home !== undefined) {
        await keepPace(join(context.home, searchTimeFile), searchGap, { now: () => context.now().getTime(), pause });
        return;
    }

    const wait = lastSearch === undefined ? 0 : searchGap - (context.now().getTime() - lastSearch);

    if (wait > 0) {
        await pause(Math.min(wait, searchGap));
    }

    lastSearch = context.now().getTime();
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
