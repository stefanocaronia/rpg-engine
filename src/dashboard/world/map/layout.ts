// The world map as the page works it out (D-318): what is drawn as a point or an area, the towns and what they hold as they open (CIT-7), the maps
// of the world and their keys (POS-8, VIEW-7), the ways out of a place. Pure, so the tests read it.
import type { KnownMap, MapPlace, MapPoint, WorldMap } from "../../data.ts";
import { hexCentre, hexCorners, hexKey, hexKm, type Region } from "./geography.ts";

/**
 * What the map draws: the places as points, a town among them (CIT-1, CIT-7); the regions as areas of hexes, by their circle or the hexes they paint
 * (D-637); a town's quarters; the places each one holds, the town a place is in, and the point of the party's place.
 */
export interface MapLayout
{
    spots: Spot[];
    regions: Region[];
    towns: Area[];
    quarters: Area[];
    inside: (name: string) => MapPlace[];
    townOf: (place: MapPlace) => Area | undefined;
    partySpot?: Spot;
}

export type Spot = MapPlace & MapPoint;

export type Area = MapPlace & MapPoint & { radius: number; };

/** A way out of a place, as its card says it: the road, its kind, the next stop the character knows and how far; none past a stop it does not know. */
export interface Way
{
    road: string;
    kind: string;
    to?: string;
    km?: number;
    /** The map the next stop is on, when it is another, through a passage (ROA-8). */
    map?: string;
}

/**
 * What one map draws (POS-8, D-320): its places, its roads cut where they leave it, its party and the runs of the trail on it; the passages from it to other
 * maps; and, under a map aligned with another, that other one as a ghost.
 */
export interface MapPart
{
    name: string;
    places: WorldMap["places"];
    roads: WorldMap["roads"];
    party?: WorldMap["party"];
    trails: WorldMap["trail"][];
    passages: { place: string; road: string; to: string; map: string; }[];
    ghost?: { name: string; places: WorldMap["places"]; roads: WorldMap["roads"]; };
}

// How wide a town's radius is on the screen, in pixels, when its symbol opens into its quarters, ways and places (CIT-7); when its places have room for their
// symbols and names, and its quarters for theirs.
export const townOpens = 60;

export const townRoomy = 170;

export function mapLayout(map: WorldMap): MapLayout
{
    const painted = (place: MapPlace): boolean => place.hexes !== undefined && place.hexes.length > 0;
    const areas = map.places.filter((place): place is Area => place.x !== undefined && place.y !== undefined && place.radius !== undefined && !painted(place));
    const builtNames = new Set(areas.filter(isBuilt).map((area) => area.name));

    // A town is a built region inside no other: from far its symbol; what it holds, a quarter or a place, appears as it opens.
    const townOf = (place: MapPlace): Area | undefined => {
        const name = [...place.within].reverse().find((holder) => builtNames.has(holder));
        return areas.find((area) => area.name === name);
    };

    const towns = areas.filter((area) => isBuilt(area) && townOf(area) === undefined);
    const quarters = areas.filter((area) => townOf(area) !== undefined);
    const spots = map.places.filter((place): place is Spot => place.x !== undefined && place.y !== undefined && !painted(place) && (place.radius === undefined || towns.includes(place as Area)));
    const regions = map.places.flatMap((place): Region[] => {
        if (painted(place)) {
            return [paintedRegion(place)];
        }

        return areas.includes(place as Area) && !towns.includes(place as Area) && !quarters.includes(place as Area) ? [place as Area] : [];
    });
    const partySpot = spots.find((spot) => spot.name === map.party?.place);
    return { spots, regions, towns, quarters, inside: (name) => map.places.filter((place) => place.within[0] === name), townOf, ...(partySpot === undefined ? {} : { partySpot }) };
}

/**
 * A region that paints hexes (D-637): where the map brings it, the hex of it nearest the middle of them all, and as wide as they are; with the circle its page
 * gives it too, kept apart: the shore beside a town (CIT-3).
 */
function paintedRegion(place: MapPlace): Region
{
    const hexes = place.hexes ?? [];
    const corners = hexes.flatMap((hex) => hexCorners(hexCentre(hex.column, hex.row, hexKm), hexKm));
    const [xs, ys] = [corners.map((corner) => corner.x), corners.map((corner) => corner.y)];
    const across = Math.max(Math.max(...xs) - Math.min(...xs), Math.max(...ys) - Math.min(...ys));
    const keys = new Set(hexes.map((hex) => hexKey(hex.column, hex.row)));
    const circle = place.x !== undefined && place.y !== undefined && place.radius !== undefined ? { circle: { x: place.x, y: place.y, radius: place.radius } } : {};
    const middle = { x: (Math.max(...xs) + Math.min(...xs)) / 2, y: (Math.max(...ys) + Math.min(...ys)) / 2 };
    const centres = hexes.map((hex) => hexCentre(hex.column, hex.row, hexKm));
    const nearest = centres.reduce((best, centre) => Math.hypot(centre.x - middle.x, centre.y - middle.y) < Math.hypot(best.x - middle.x, best.y - middle.y) ? centre : best);
    return { ...place, x: nearest.x, y: nearest.y, radius: across / 2, painted: { hexes, keys, across, ...circle } };
}

/** How many places the character knows on a map: those it draws, the regions, the towns and their quarters among them (T-353). */
export function placesKnown(map: WorldMap): number
{
    return map.places.filter((place) => (place.x !== undefined && place.y !== undefined) || (place.hexes?.length ?? 0) > 0).length;
}

/**
 * What the World shows of a map laid out as `layout`, of the world map `full`: its card; where nothing the character knows is drawn on it, as a ship's own map
 * above its decks, the maps' tabs alone, the way back to the others, or nothing when it is the only map.
 */
export function mapShown(full: WorldMap, layout: MapLayout): "card" | "tabs" | "none"
{
    if (layout.spots.length > 0 || layout.regions.length > 0) {
        return "card";
    }

    return full.maps.length > 1 ? "tabs" : "none";
}

/** Whether a region is built (CIT-1): a fabric is what says it. */
export function isBuilt(place: MapPlace): boolean
{
    return place.fabric !== undefined && place.radius !== undefined;
}

/** Whether a town is open at a zoom: its radius wide enough on the screen for what it holds (CIT-7). */
export function townOpen(town: Area, s: number): boolean
{
    return town.radius * s >= townOpens;
}

/** The places drawn at a zoom: a town as its symbol until it opens, what it holds once it has; every other place always. */
export function shownSpots(layout: MapLayout, s: number): Spot[]
{
    return layout.spots.filter((spot) => {
        if (layout.towns.includes(spot as Area)) {
            return !townOpen(spot as Area, s);
        }

        const town = layout.townOf(spot);
        return town === undefined || townOpen(town, s);
    });
}

/** The town a point stands in, of those drawn; none outside them. */
export function townAt(layout: MapLayout, point: MapPoint): Area | undefined
{
    return layout.towns.find((town) => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius);
}

/** The town a way belongs to: the one that holds all its stops; none for a way that leaves it, as a road out of a gate. */
export function wayTown(layout: MapLayout, points: MapPoint[]): Area | undefined
{
    const town = points[0] === undefined ? undefined : townAt(layout, points[0]);
    return town !== undefined && points.every((point) => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius) ? town : undefined;
}

/** The town a name of the map stands in: a place's, a quarter's or a way's; none for a name outside every town. */
export function townOfName(layout: MapLayout, roads: WorldMap["roads"], name: string): Area | undefined
{
    const place = [...layout.spots, ...layout.quarters].find((one) => one.name === name);

    if (place !== undefined) {
        return layout.townOf(place);
    }

    const pieces = roads.filter((road) => road.name === name);
    const towns = pieces.map((road) => wayTown(layout, road.points));
    return pieces.length > 0 && towns.every((town) => town !== undefined && town === towns[0]) ? towns[0] : undefined;
}

/** The town still closed at a zoom whose symbol stands for the party in it (CIT-7); none when the party is drawn where it is. */
export function partyTown(layout: MapLayout, party: MapPoint, s: number): Area | undefined
{
    return layout.towns.find((town) => !townOpen(town, s) && (layout.partySpot === town || Math.hypot(party.x - town.x, party.y - town.y) <= town.radius));
}

/** Where the party is drawn at a zoom: at its town's symbol while the town is closed, elsewhere where it is. */
export function partyDrawnAt(layout: MapLayout, party: MapPoint, s: number): MapPoint
{
    return partyTown(layout, party, s) ?? party;
}

/** The ways out of a place by the roads through it (D-318): to the next stop the character knows each way, the km summed; past a stop it does not know, no distance. */
export function waysOf(map: WorldMap, name: string): Way[]
{
    return map.roads.flatMap((road) => {
        const at = road.points.findIndex((point) => point.name === name);

        if (at < 0) {
            return [];
        }

        return ([-1, 1] as const).flatMap((step): Way[] => {
            let km = 0;

            for (let index = at + step; index >= 0 && index < road.points.length; index += step) {
                km += road.points[step > 0 ? index : index + 1].km;
                const point = road.points[index];

                // To the metre, as a trapdoor between two decks is 6 m (T-471): lengthText rounds it as the unit asks.
                if (point.name !== undefined) {
                    const there = mapNameOf(map, point);
                    return [{ road: road.name, kind: road.kind, to: point.name, km: Math.round(km * 1000) / 1000, ...(there === mapNameOf(map, road.points[at]) ? {} : { map: there }) }];
                }
            }

            const beyond = step > 0 ? road.after : road.before;
            const passed = step > 0 ? at < road.points.length - 1 : at > 0;
            return beyond !== undefined || passed ? [{ road: road.name, kind: road.kind }] : [];
        });
    });
}

/** The map a point or a place is on, by its key: the main map's for one that names none. */
export function mapNameOf(map: WorldMap, thing: { map?: string; }): string
{
    const main = map.maps.find((known) => known.main);
    return thing.map ?? (main === undefined ? "" : mapKey(main));
}

/** The key that names a map everywhere on the page: its name, or for one the character does not know its id, "?1" (VIEW-7). */
export function mapKey(known: KnownMap): string
{
    return known.name ?? known.id ?? "";
}

/** A map's name for the page's words, by its key; none for one the character does not know, never its id. */
export function mapTitle(map: WorldMap, key: string): string | undefined
{
    const known = map.maps.find((one) => mapKey(one) === key);
    return known === undefined ? (key.startsWith("?") ? undefined : key) : known.name;
}

/** One map of the world as drawn (POS-8): what is on it, its roads cut where they leave it, the trail's runs on it, its passages, the map it lies over as a ghost. */
export function mapPart(map: WorldMap, name: string): MapPart
{
    const on = (thing: { map?: string; }): boolean => mapNameOf(map, thing) === name;
    const known = map.maps.find((one) => mapKey(one) === name);
    const under = known?.under ?? known?.mirror;
    const passages = map.roads.flatMap((road) =>
        road.points.flatMap((point, index) => {
            const others = [road.points[index - 1], road.points[index + 1]].filter((other) => other !== undefined && !on(other) && other.name !== undefined);
            return on(point) && point.name !== undefined ? others.map((other) => ({ place: point.name as string, road: road.name, to: other.name as string, map: mapNameOf(map, other) })) : [];
        })
    );
    const part = (wanted: (thing: { map?: string; }) => boolean): Pick<MapPart, "places" | "roads"> => ({
        places: map.places.filter(wanted),
        roads: map.roads.flatMap((road) =>
            runsOf(road.points, wanted).map((points, index, runs) => ({
                ...road,
                points,
                ...(index === 0 && road.before !== undefined && wanted(road.points[0]) ? { before: road.before } : { before: undefined }),
                ...(index === runs.length - 1 && road.after !== undefined && wanted(road.points.at(-1) ?? {}) ? { after: road.after } : { after: undefined }),
            }))
        ).map((road) => withoutUndefined(road)),
    });
    return {
        name,
        ...part(on),
        ...(map.party !== undefined && on(map.party) ? { party: map.party } : {}),
        trails: runsOf(map.trail, on).filter((run) => run.length > 1),
        passages,
        ...(under === undefined ? {} : { ghost: { name: under, ...part((thing) => mapNameOf(map, thing) === under) } }),
    };
}

/** The runs of points that stand where `wanted` says, in order: a line cut where it leaves a map. */
function runsOf<T>(points: T[], wanted: (point: T) => boolean): T[][]
{
    return points.reduce<T[][]>((runs, point, index) => {
        if (!wanted(point)) {
            return runs;
        }

        if (index > 0 && wanted(points[index - 1]) && runs.length > 0) {
            runs[runs.length - 1].push(point);
        } else {
            runs.push([point]);
        }

        return runs;
    }, []);
}

/** A road without the ends it does not have. */
function withoutUndefined<T extends { before?: MapPoint; after?: MapPoint; }>(road: T): T
{
    const { before, after, ...rest } = road;
    return { ...rest, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) } as T;
}
