// The requests a real city makes (CIT-10, CIT-11, CIT-13): the latest build of Protomaps Basemap from its list; the address of a search of OpenStreetMap's
// geocoder, Nominatim, and what its answer says of each place found.
import { comparableText } from "../../core/text.ts";
import { cleanName } from "./names.ts";
import type { Bounds, LatLon } from "./projection.ts";

/**
 * A place the geocoder found: its name, its kind (pub, station…), its street and number when it has them, and where it is; the part of an address it is (city,
 * suburb, province…) and the larger places it is in, when the answer says them.
 */
export interface Found
{
    name: string;
    kind: string;
    street?: string;
    number?: string;
    at: LatLon;
    level?: string;
    within?: string;
}

/** A build of Protomaps Basemap: its key, the file's name, the version of its schema, and the day it was uploaded, empty when the list does not say. */
export interface Build
{
    key: string;
    version: string;
    day: string;
}

/** The latest build a list of Protomaps's builds names, by when it was uploaded; throws, saying why, when the list does not read or names none. */
export function latestBuild(text: string): Build
{
    let list: unknown;

    try {
        list = JSON.parse(text);
    } catch {
        throw new Error("the list of builds is not JSON");
    }

    const builds = (Array.isArray(list) ? list : []).flatMap((item: unknown) => {
        const build = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
        return typeof build.key === "string" && build.key.endsWith(".pmtiles") && /^[\w.-]+$/.test(build.key)
            ? [{ key: build.key, version: String(build.version ?? ""), uploaded: String(build.uploaded ?? "") }]
            : [];
    }).sort((first, second) => first.uploaded.localeCompare(second.uploaded) || first.key.localeCompare(second.key));
    const latest = builds[builds.length - 1];

    if (latest === undefined) {
        throw new Error("the list of builds names none");
    }

    return { key: latest.key, version: latest.version, day: /^\d{4}-\d\d-\d\d/.test(latest.uploaded) ? latest.uploaded.slice(0, 10) : "" };
}

/** The address of a search of Nominatim: within a box when given, bounded to it, with the address of each place, at most `limit` places. */
export function searchAddress(server: string, text: string, limit: number, bounds?: Bounds): string
{
    const box = bounds === undefined ? [] : [["viewbox", [bounds.west, bounds.north, bounds.east, bounds.south].map(degrees).join(",")], ["bounded", "1"]];
    const parameters = new URLSearchParams([["q", text], ...box, ["format", "jsonv2"], ["addressdetails", "1"], ["limit", String(limit)]]);
    return `${server}?${parameters.toString()}`;
}

/** The places an answer of Nominatim gives, in its order. Throws, saying why, when it is not JSON or not a list. */
export function readSearch(text: string): Found[]
{
    let answer: unknown;

    try {
        answer = JSON.parse(text);
    } catch {
        throw new Error(`the answer is not JSON (${text.slice(0, 60).replace(/\s+/g, " ").trim()}…)`);
    }

    if (!Array.isArray(answer)) {
        throw new Error("the answer is not a list of places");
    }

    return answer.flatMap((item: unknown) => {
        const place = (typeof item === "object" && item !== null ? item : {}) as Record<string, unknown>;
        const [lat, lon] = [Number(place.lat), Number(place.lon)];
        const address = (typeof place.address === "object" && place.address !== null ? place.address : {}) as Record<string, unknown>;
        const name = cleanName(place.name) ?? cleanName(String(place.display_name ?? "").split(",")[0]);
        const street = cleanName(address.road) ?? cleanName(address.pedestrian) ?? cleanName(address.footway) ?? cleanName(address.square);
        const number = cleanName(address.house_number);
        // The part of an address it is: Nominatim's addresstype, or the kind of a place of category place, as a city or a suburb.
        const level = cleanName(place.addresstype) ?? (place.category === "place" ? cleanName(place.type) : undefined);
        const within = withinOf(name, address, String(place.display_name ?? ""));

        if (!Number.isFinite(lat) || !Number.isFinite(lon) || name === undefined) {
            return [];
        }

        return [{
            name,
            kind: cleanName(place.type) ?? cleanName(place.category) ?? "place",
            ...(street === undefined ? {} : { street }),
            ...(number === undefined ? {} : { number }),
            at: { lat, lon },
            ...(level === undefined ? {} : { level }),
            ...(within === undefined ? {} : { within }),
        }];
    });
}

/** The place a search gives for the centre of a city or a quarter (CIT-9): the first that is inhabited, as a city, a village or a suburb; else the first. */
export function centreOf(found: Found[]): Found | undefined
{
    return found.find(isInhabited) ?? found[0];
}

/** Whether a place found is inhabited, a city, a town, a village or a part of one, by the part of an address it is: never a province, a region or a state. */
export function isInhabited(place: Found): boolean
{
    return place.level !== undefined && inhabitedLevels.has(place.level);
}

/** The kind of a city or a quarter found, in words with its article: "a city", "a province"; for a place that does not say, as kindText. */
export function levelText(place: Found): string
{
    return place.level === undefined ? kindText(place.kind) : kindText(place.level);
}

/** Whether a kind of place Nominatim gives is a street proper (CIT-11): a road of any rank, never a square, a pedestrian area or a path. */
export function isStreetKind(kind: string): boolean
{
    return streetKinds.has(kind) || kind.endsWith("_link");
}

/** A kind of place Nominatim gives, in words with its article (CIT-11): "a street" for a road of any rank, "a pedestrian street or square", "a pub". */
export function kindText(kind: string): string
{
    const words = isStreetKind(kind) ? "street" : (kindWords.get(kind) ?? kind.replace(/_/g, " "));
    return `${/^[aeiou]/i.test(words) ? "an" : "a"} ${words}`;
}

// The roads of OpenStreetMap by rank, and the words for the other kinds Nominatim gives raw.
const streetKinds = new Set(["motorway", "trunk", "primary", "secondary", "tertiary", "unclassified", "residential", "service", "living_street", "road", "busway"]);
const kindWords = new Map([
    ["pedestrian", "pedestrian street or square"],
    ["footway", "footpath"],
    ["cycleway", "cycle path"],
    ["bridleway", "bridle path"],
    ["steps", "flight of steps"],
    ["administrative", "town or district"],
    ["yes", "building"],
]);

// The parts of an address Nominatim gives an inhabited place: a city, a town, a village and their parts.
const inhabitedLevels = new Set(["city", "town", "village", "hamlet", "municipality", "borough", "city_district", "suburb", "quarter", "neighbourhood", "isolated_dwelling", "locality"]);

// The parts of an address, from the smallest, of which the nearest larger place is said.
const nearestParts = ["suburb", "city_district", "city", "town", "village", "municipality", "county"];

/**
 * The larger places a place is in, enough to know a namesake (CIT-9): the nearest of its address, its state and its country, as "Emilia-Romagna, Italia";
 * from its display name when the answer has no address. Undefined when it says none.
 */
function withinOf(name: string | undefined, address: Record<string, unknown>, display: string): string | undefined
{
    const same = (one: string, other: string | undefined): boolean => other !== undefined && comparableText(one) === comparableText(other);
    const shown = display.split(",").map(cleanName).filter((part): part is string => part !== undefined && !/^\d[\d\s-]*$/.test(part)).slice(1);
    const parts = Object.keys(address).length > 0
        ? [nearestParts.map((key) => cleanName(address[key])).find((part) => part !== undefined && !same(part, name)), cleanName(address.state), cleanName(address.country)]
        : shown.length > 3
        ? [shown[0], ...shown.slice(-2)]
        : shown;
    const kept = parts.filter((part): part is string => part !== undefined && !same(part, name)).filter((part, index, all) => all.findIndex((other) => same(part, other)) === index);
    return cleanName(kept.join(", "));
}

/** Degrees to seven decimals, a centimetre: as the requests write them. */
function degrees(value: number): string
{
    return String(Math.round(value * 1e7) / 1e7);
}
