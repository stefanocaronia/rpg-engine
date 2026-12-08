// The world map as the page works it out (D-318): what is drawn as a point or an area, the ways as drawn by hand, what the fog lifts, the hexes and the
// regions' edges, where the labels go, the ways of a place. Hexes are only the drawing, never a measure: they grow as the map goes farther. Pure, so the tests
// read it; what looks random is seeded by names and places, so the map is the same at every drawing.
import type { KnownMap, MapPlace, MapPoint, WorldMap } from "../data.ts";
import { numberText, t } from "../text.ts";
import { geographyOf, hexCentre, hexCorners, hexKey, hexKm, hexOfPoint, ownCircle, type PaintedWater, type Region, roundWater } from "./geography.ts";

export { hexCentre, hexCorners, type Region };

/** Where the map looks and how near: its centre in km, and pixels a km. */
export interface MapView
{
    x: number;
    y: number;
    s: number;
}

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

/** What the fog lifts, in km: around each place, over each region, along the known roads and the trail; the 6 km hexes of painted regions, by key. */
export interface Lifted
{
    circles: { x: number; y: number; r: number; }[];
    lines: MapPoint[][];
    hexes?: Map<string, MapPoint>;
}

/** A hex of the drawing: its centre in km, whether something known is near, the smallest region over it and its biome, and its tone, from 0 to 1. */
export interface Hex
{
    x: number;
    y: number;
    lit: boolean;
    region?: string;
    biome?: string;
    tone: number;
}

/**
 * A way as drawn by hand (D-318): its course wandering through every point of the road, in km, the place of each point in the course, and the tails that
 * fade into the fog beyond the known ends, in the direction the road goes on.
 */
export interface WayShape
{
    name: string;
    kind: string;
    course: MapPoint[];
    stops: number[];
    /** Between which stops its name may run: a street's places and ends alone, as a real street's line comes with all its bends (CIT-12). */
    nameStops: number[];
    tails: { from: "before" | "after"; course: MapPoint[]; }[];
}

/** A rectangle on the screen, in pixels. */
export interface Box
{
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A label to place by its mark: its text, the mark's centre and radius in pixels, its font size, and how much it weighs against the others. */
export interface LabelWish
{
    text: string;
    x: number;
    y: number;
    r: number;
    size: number;
    weight: number;
}

/** A label placed: where, anchored how; hidden when it found no room, to come back as the map comes nearer. */
export interface PlacedLabel
{
    text: string;
    x: number;
    y: number;
    anchor: "start" | "middle" | "end";
    hidden: boolean;
}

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

/** How a kind of way wanders off the straight line: at most a share of the stretch, and so many km; and how long its bends are, in km. */
interface Wander
{
    share: number;
    most: number;
    bend: number;
}

// How each kind of way wanders.
const wander: Record<string, Wander> = {
    river: { share: 0.09, most: 1.6, bend: 7 },
    road: { share: 0.05, most: 0.9, bend: 7 },
    path: { share: 0.1, most: 1.3, bend: 2.6 },
    trail: { share: 0.06, most: 0.8, bend: 4 },
    other: { share: 0.03, most: 0.8, bend: 9 },
};
// How many marks a hex of each biome holds, and where, as shares of its radius from its centre.
const markCounts: Record<string, number> = { forest: 3, moor: 3, swamp: 2, hills: 2, mountains: 2, plains: 2, desert: 2, snow: 2, water: 2 };
const markPattern: [number, number][] = [[-0.36, -0.18], [0.34, -0.12], [0.0, 0.36]];
// How far past a lake's or a sea's hexes a road or a path goes round it, in km.
const shore = 0.8;
// How far at least a river and a way between the same two places keep off the line between them, each on its side, in km.
const bank = 0.3;
// How far a way's tail goes into the fog, in km: a hex and a half.
const tailKm = 9;
// How near a place, in km, the fog lifts around it, and along a road or the trail.
const placeReach = 5;
const lineReach = 3.4;
// How near what the character knows a painted region's hexes are lit, in km: three hexes, as far as one sees across a sea or a plain.
const paintedReach = 18;
// The narrowest a hex is drawn, in pixels: past it, the hexes double.
const narrowestHex = 20;
// The nearest and the farthest the map goes, in pixels a km: near, two pixels a metre, a town's street (CIT-7).
export const nearest = 2000;
export const farthest = 0.05;
// The nearest the map went before towns: up to it the drawing's lengths in km hold as they are; nearer, they shrink with the zoom, to keep their size on the
// screen, so that the fog, the tails and the beginnings of the ways measure metres in a town.
export const worldNearest = 60;
// How wide a town's radius is on the screen, in pixels, when its symbol opens into its quarters, ways and places (CIT-7); when its places have room for their
// symbols and names, and its quarters for theirs.
export const townOpens = 60;
export const townRoomy = 170;
// How many square pixels of a town a place's symbol and name take, so that a big town far is not a wall of names.
export const labelRoom = 14000;
// How wide the column of the map's tools is on its right edge, in pixels: what a view framed for the player leaves free.
export const toolsWidth = 64;
// The width of water in a town, in metres, as the engine's (map/placing.ts), which a test checks: a place set on its bank stays out of it on the map too.
export const waterWidths: Record<string, number> = { river: 30, canal: 14 };
// The kinds of a town's ways (CIT-4), the engine's streetKinds: they go straight through their stops.
export const streetKinds = ["avenue", "street", "alley", "canal", "stairs"];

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

/** The view that shows a town whole, in the part of the map the tools on its right edge leave free. */
export function townView(town: Area, width: number, height: number): MapView
{
    const s = clampScale(Math.min(width - toolsWidth, height) / (town.radius * 2) * 0.9);
    return { x: town.x + toolsWidth / 2 / s, y: town.y, s };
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

/** A length in km of the world's drawing at a zoom: as it is up to worldNearest, nearer the same on the screen as there. */
export function nearReach(km: number, s: number): number
{
    return s <= worldNearest ? km : km * worldNearest / s;
}

/** How strong the hexes' lines are at a zoom: whole up to worldNearest, gone by four times nearer, where a town's streets are drawn. */
export function hexStrength(s: number): number
{
    return s <= worldNearest ? 1 : Math.max(0, 1 - Math.log(s / worldNearest) / Math.log(4));
}

/** Whether a lake or a sea is drawn by its circle at a zoom: near, a hex of 6 km would cut its shore by kilometres. */
export function waterAsCircles(s: number): boolean
{
    return s > worldNearest * 2;
}

/** A line cut where it has gone `km` along: the tail of a way at a zoom. */
export function cutLine(points: MapPoint[], km: number): MapPoint[]
{
    const out = points.slice(0, 1);
    let left = km;

    for (let index = 1; index < points.length && left > 0; index++) {
        const [from, to] = [points[index - 1], points[index]];
        const length = Math.hypot(to.x - from.x, to.y - from.y);

        // A hair past the end is the end: a tail as long as its cut is drawn as it was.
        if (length <= left + 1e-9) {
            out.push(to);
        } else {
            out.push({ x: from.x + (to.x - from.x) * left / length, y: from.y + (to.y - from.y) * left / length });
        }

        left -= length;
    }

    return out;
}

/** What the fog lifts: around the places and over the regions, along the ways as drawn and their beginnings toward the unknown, and along the trail. */
export function liftedOf(map: WorldMap, layout: MapLayout, ways: WayShape[], trails: MapPoint[][]): Lifted
{
    const beginnings = map.roads.flatMap((road) => [
        ...(road.before === undefined || road.points[0] === undefined ? [] : [[road.points[0], road.before]]),
        ...(road.after === undefined || road.points.at(-1) === undefined ? [] : [[road.points.at(-1) as MapPoint, road.after]]),
    ]);
    const lifted: Lifted = {
        circles: [...layout.spots.map((spot) => ({ x: spot.x, y: spot.y, r: placeReach })), ...layout.regions.flatMap((region) => ownCircle(region) ?? []).map((circle) => ({ x: circle.x, y: circle.y, r: circle.radius }))],
        lines: [...ways.map((way) => way.course), ...beginnings, ...trails].filter((line) => line.length > 0),
    };
    // A region painted is lit near what the character knows, a place, a way or the trail; never whole, as a sea would light its far coasts. One known only
    // by its name, far from all that, is lit at its middle, where its name goes.
    const grid = segmentGrid(lifted);
    const hexes = new Map(layout.regions.flatMap((region) => {
        const centres = (region.painted?.hexes ?? []).map((hex) => [hexKey(hex.column, hex.row), hexCentre(hex.column, hex.row, hexKm)] as const);
        const seen = centres.filter(([, centre]) => layout.spots.some((spot) => Math.hypot(spot.x - centre.x, spot.y - centre.y) <= paintedReach) || nearSegment(grid, centre, paintedReach));
        const middle = hexOfPoint(region, hexKm);
        return seen.length > 0 || region.painted === undefined ? seen : [[hexKey(middle.column, middle.row), hexCentre(middle.column, middle.row, hexKm)] as const];
    }));
    return hexes.size === 0 ? lifted : { ...lifted, hexes };
}

/**
 * Where the map brings a region chosen: its own point; for one it paints (D-637), the hex of it the character sees nearest the middle of those it sees, never
 * its shore by a town.
 */
export function paintedFocus(region: Region, lifted: Lifted): MapPoint
{
    const seen = (region.painted?.hexes ?? []).flatMap((hex) => lifted.hexes?.get(hexKey(hex.column, hex.row)) ?? []);

    if (seen.length === 0) {
        return region;
    }

    const middle = { x: seen.reduce((sum, point) => sum + point.x, 0) / seen.length, y: seen.reduce((sum, point) => sum + point.y, 0) / seen.length };
    return seen.reduce((best, point) => (Math.hypot(point.x - middle.x, point.y - middle.y) < Math.hypot(best.x - middle.x, best.y - middle.y) ? point : best));
}

/** The ways as drawn by hand: each road's course wandering through its points, seeded by its name, and its tails into the fog beyond its known ends. */
export function wayShapes(map: WorldMap): WayShape[]
{
    const water = waterOf(map);
    const banks = sharedStretches(map.roads);
    // A town's ways go straight through their stops, and so do a river and a canal inside a town (CIT-8): a place set on them stays beside them.
    const towns = map.places.filter((place): place is Area => isBuilt(place) && place.x !== undefined && place.y !== undefined);
    const inTown = (point: MapPoint): boolean => towns.some((town) => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius + 0.001);
    return map.roads.map((road) => {
        // A river may run into a lake and out of it; a road or a path goes round it. Between two places a river and a way share, each keeps to its bank.
        const around = road.kind === "river" ? [] : water;
        const side = (from: MapPoint, to: MapPoint): number => banks.has(stretchKey(from, to)) ? (road.kind === "river" ? 1 : -1) * (pointKey(from) < pointKey(to) ? 1 : -1) : 0;
        const straight = (from: MapPoint, to: MapPoint): boolean => streetKinds.includes(road.kind) || (inTown(from) && inTown(to));
        const { course, stops } = meander(road.points, road.kind, road.name, around, side, straight);

        const tail = (end: MapPoint | undefined, toward: MapPoint | undefined, from: "before" | "after"): WayShape["tails"] => {
            const length = end === undefined || toward === undefined ? 0 : Math.hypot(toward.x - end.x, toward.y - end.y);

            if (end === undefined || toward === undefined || length === 0) {
                return [];
            }

            const far = { x: end.x + (toward.x - end.x) / length * tailKm, y: end.y + (toward.y - end.y) / length * tailKm };
            return [{ from, course: meander([end, far], road.kind, `${road.name} ${from}`, around, undefined, straight).course }];
        };

        const last = road.points.length - 1;
        const nameStops = streetKinds.includes(road.kind) ? stops.filter((_, index) => index === 0 || index === last || road.points[index].name !== undefined) : stops;
        return { name: road.name, kind: road.kind, course, stops, nameStops, tails: [...tail(road.points[0], road.before, "before"), ...tail(road.points.at(-1), road.after, "after")] };
    });
}

/**
 * A line drawn by hand through its points, in km: each stretch wanders off the straight line and back, as a kind of way does, the same at every drawing for
 * the same seed; one that would cross a lake or a sea of `around` goes round it, and one that `sideOf` gives a side, 1 or -1, keeps to that side of its line.
 * Returns the course and the place of each point in it.
 */
export function meander(
    points: MapPoint[],
    kind: string,
    seed: string,
    around: (Water | PaintedWater)[] = [],
    sideOf = (from: MapPoint, to: MapPoint): number => 0,
    straight = (from: MapPoint, to: MapPoint): boolean => false,
): {
    course: MapPoint[];
    stops: number[];
}
{
    const random = seeded(seed);
    const style = wander[kind] ?? wander.other;
    const course: MapPoint[] = [];
    const stops: number[] = [];

    for (const [index, point] of points.entries()) {
        const from = points[index - 1];

        if (from !== undefined && !straight(from, point)) {
            course.push(...stretch(from, point, around, style, random, sideOf(from, point)));
        }

        course.push(point);
        stops.push(course.length - 1);
    }

    return { course, stops };
}

/** A lake or a sea of the map, in km: its circle, and how far from its centre a way keeps when it can, past the hexes it is drawn with at the nearest. */
export interface Water
{
    x: number;
    y: number;
    radius: number;
    reach: number;
}

/** The lakes and the seas of a map: its regions whose biome is water, by their circle, and the water they paint, by its hexes (D-637). */
export function waterOf(map: WorldMap): (Water | PaintedWater)[]
{
    const layout = mapLayout(map);
    const wet = geographyOf(layout.regions, layout.towns).paintedWater();
    return [...circleWaters(map), ...(wet.size === 0 ? [] : [{ wet, towns: layout.towns }])];
}

/** The lakes and the seas of a map by their circle. */
function circleWaters(map: WorldMap): Water[]
{
    const hexRadius = hexKm / Math.sqrt(3);
    return map.places.flatMap((place) => {
        if (place.biome !== "water" || place.radius === undefined || place.x === undefined || place.y === undefined) {
            return [];
        }

        // The water as drawn: the hexes whose centre is in its circle, whose corners reach past it.
        const [x, y, radius] = [place.x, place.y, place.radius];
        const [firstColumn, lastColumn] = [Math.floor((x - radius) / (hexRadius * 1.5)), Math.ceil((x + radius) / (hexRadius * 1.5))];
        const [firstRow, lastRow] = [Math.floor((y - radius) / hexKm) - 1, Math.ceil((y + radius) / hexKm)];
        let reach = radius;

        for (let column = firstColumn; column <= lastColumn; column++) {
            for (let row = firstRow; row <= lastRow; row++) {
                const centre = hexCentre(column, row, hexKm);
                const distance = Math.hypot(centre.x - x, centre.y - y);

                if (distance <= radius) {
                    reach = Math.max(reach, distance + hexRadius);
                }
            }
        }

        return [{ x, y, radius, reach: reach + shore }];
    });
}

/**
 * The trail as drawn: in a real city, along the walk the engine found on its streets (CIT-12); else along a way between two of its points where it went by
 * one, else wandering a little, as one walks in the open, round the water.
 */
export function trailCourse(trail: WorldMap["trail"], ways: WayShape[], around: (Water | PaintedWater)[] = []): MapPoint[]
{
    const same = (first: MapPoint, second: MapPoint): boolean => Math.abs(first.x - second.x) < 0.02 && Math.abs(first.y - second.y) < 0.02;
    return trail.flatMap((point, index) => {
        const before = trail[index - 1];

        if (before === undefined) {
            return [point];
        }

        // The engine's walk already takes the ways written as pages: the map draws the street that route and move tell.
        if (point.via !== undefined) {
            return [...point.via, point];
        }

        for (const way of ways) {
            const [from, to] = [way.stops.find((stop) => same(way.course[stop], before)), way.stops.find((stop) => same(way.course[stop], point))];

            if (from !== undefined && to !== undefined) {
                return from < to ? way.course.slice(from + 1, to + 1) : way.course.slice(to, from).reverse();
            }
        }

        // A stretch walked there and back is one course, the same wandering from either end.
        const [first, second] = [before, point].sort((one, other) => one.x - other.x || one.y - other.y);
        const course = meander([first, second], "trail", `${first.x} ${first.y} ${second.x} ${second.y}`, around).course;
        return (first === before ? course : [...course].reverse()).slice(1);
    });
}

/** The view that shows all the character knows; a view around the origin when it knows nothing. */
export function fitView(lifted: Lifted, width: number, height: number): MapView
{
    const painted = [...(lifted.hexes?.values() ?? [])];
    const xs = [...lifted.circles.flatMap((circle) => [circle.x - circle.r, circle.x + circle.r]), ...lifted.lines.flat().map((point) => point.x), ...painted.map((point) => point.x)];
    const ys = [...lifted.circles.flatMap((circle) => [circle.y - circle.r, circle.y + circle.r]), ...lifted.lines.flat().map((point) => point.y), ...painted.map((point) => point.y)];

    if (xs.length === 0) {
        return { x: 0, y: 0, s: clampScale(width / 60) };
    }

    const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min(width / Math.max(right - left, 10), height / Math.max(high - low, 10)) * 0.92;
    return { x: (left + right) / 2, y: (low + high) / 2, s: clampScale(s) };
}

/** The view zoomed by a factor around a point of the screen, which stays where it is. */
export function zoomedView(view: MapView, factor: number, at: { x: number; y: number; }, width: number, height: number): MapView
{
    const s = clampScale(view.s * factor);
    const x = view.x + (at.x - width / 2) / view.s - (at.x - width / 2) / s;
    const y = view.y - (at.y - height / 2) / view.s + (at.y - height / 2) / s;
    return { x, y, s };
}

/**
 * The view at a new zoom that keeps a point of the world where the screen shows it now; `then`, where the same thing is drawn at the new zoom when it moves,
 * as the party from its town's symbol to its place.
 */
export function heldView(view: MapView, s: number, point: MapPoint, then: MapPoint, width: number, height: number): MapView
{
    const at = { x: width / 2 + (point.x - view.x) * view.s, y: height / 2 - (point.y - view.y) * view.s };
    const scale = clampScale(s);
    return { x: then.x - (at.x - width / 2) / scale, y: then.y + (at.y - height / 2) / scale, s: scale };
}

/** The view of a pinch: the point of the world between the fingers at the start stays between them, at the zoom their spread gives. */
export function pinchedView(start: MapView, from: { x: number; y: number; }, to: { x: number; y: number; }, s: number, width: number, height: number): MapView
{
    const point = { x: start.x + (from.x - width / 2) / start.s, y: start.y - (from.y - height / 2) / start.s };
    const scale = clampScale(s);
    return { x: point.x - (to.x - width / 2) / scale, y: point.y + (to.y - height / 2) / scale, s: scale };
}

export function clampScale(s: number): number
{
    return Math.min(nearest, Math.max(farthest, s));
}

/** How wide a hex is drawn, in km: 6, or twice as much as often as it takes to stay wider than narrowestHex pixels. */
export function hexAcross(s: number): number
{
    let across = hexKm;

    while (across * s < narrowestHex) {
        across *= 2;
    }

    return across;
}

/**
 * The hexes on the screen, flat on top: lit when something known is near their centre, or a painted hex lit is in them; coloured by the region the
 * geography gives them (D-637), the hex of a town never water. A place lights the hex it stands in at least, however wide the hexes are.
 */
export function hexesOf(view: MapView, width: number, height: number, lifted: Lifted, regions: Region[], towns: Area[] = []): { across: number; hexes: Hex[]; }
{
    const across = hexAcross(view.s);
    const radius = across / Math.sqrt(3);
    const [halfWidth, halfHeight] = [width / 2 / view.s, height / 2 / view.s];
    const [firstColumn, lastColumn] = [Math.floor((view.x - halfWidth) / (radius * 1.5)) - 1, Math.ceil((view.x + halfWidth) / (radius * 1.5)) + 1];
    const [firstRow, lastRow] = [Math.floor((view.y - halfHeight) / across) - 1, Math.ceil((view.y + halfHeight) / across) + 1];
    const geography = geographyOf(regions, towns);
    const paintedLit = litOn(lifted, across);
    const hexes: Hex[] = [];

    for (let column = firstColumn; column <= lastColumn; column++) {
        for (let row = firstRow; row <= lastRow; row++) {
            const centre = hexCentre(column, row, across);
            const lit = lifted.circles.some((circle) => Math.hypot(centre.x - circle.x, centre.y - circle.y) <= Math.max(circle.r, radius))
                || nearSegment(segmentGrid(lifted), centre, Math.max(lineReach, radius * 0.9)) || paintedLit.has(hexKey(column, row));
            const region = geography.regionAt(column, row, across);
            hexes.push({ ...centre, lit, ...(region === undefined ? {} : { region: region.name }), ...(region?.biome === undefined ? {} : { biome: region.biome }), tone: toneOf(column, row) });
        }
    }

    return { across, hexes };
}

/**
 * The edges between a region's lit hexes and those outside it, by region: the ink line around a region, as a hexcrawl map draws it. An edge at the screen's
 * border, with no hex beyond it, is not drawn, nor one by the water, whose shore is drawn by hand (D-637).
 */
export function regionEdges(hexes: Hex[], across: number): Map<string, [MapPoint, MapPoint][]>
{
    const key = (point: MapPoint): string => `${Math.round(point.x * 10)},${Math.round(point.y * 10)}`;
    const byPlace = new Map(hexes.map((hex) => [key(hex), hex]));
    const edges = new Map<string, [MapPoint, MapPoint][]>();

    for (const hex of hexes) {
        const region = hex.region;

        if (!hex.lit || region === undefined || hex.biome === "water") {
            continue;
        }

        const corners = hexCorners(hex, across);

        for (let side = 0; side < 6; side++) {
            const angle = Math.PI / 6 + Math.PI / 3 * side;
            const neighbour = byPlace.get(key({ x: hex.x + across * Math.cos(angle), y: hex.y + across * Math.sin(angle) }));

            if (neighbour !== undefined && (neighbour.region !== region || !neighbour.lit) && !(neighbour.lit && neighbour.biome === "water")) {
                edges.set(region, [...(edges.get(region) ?? []), [corners[side], corners[(side + 1) % 6]]]);
            }
        }
    }

    return edges;
}

/**
 * Where a region's name may go, as shares of its radius north of its centre, below its middle first, then above, across it: those over its own hexes, not
 * over a region inside it, as a lake; all of them when none is.
 */
export function nameShares(region: Area, hexes: Hex[]): number[]
{
    const shares = [-0.55, 0.55, 0, -0.8, 0.8];
    const own = shares.filter((share) => hexAt(hexes, { x: region.x, y: region.y + region.radius * share })?.region === region.name);
    return own.length > 0 ? own : shares;
}

/** The hex a point stands in, of those given: the one whose centre is nearest; none when there are none. */
export function hexAt(hexes: Hex[], point: MapPoint): Hex | undefined
{
    const distance = (hex: Hex): number => Math.hypot(hex.x - point.x, hex.y - point.y);
    return hexes.reduce<Hex | undefined>((best, hex) => (best === undefined || distance(hex) < distance(best) ? hex : best), undefined);
}

/**
 * The labels where they fit, heaviest first: right of the mark, left, above, below, then at its corners; a label that finds no room on the screen, or that
 * would cover another label, a mark or a reserved box, is hidden. Where it can, a label keeps off the `lines` too, the ways in a town, which a name across
 * would hide. Widths are estimated from the text.
 */
export function placeLabels(wishes: LabelWish[], marks: Box[], reserved: Box[], width: number, height: number, lines: MapPoint[][] = []): PlacedLabel[]
{
    const taken = [...reserved, ...marks];
    const placed = new Map<LabelWish, PlacedLabel>();

    for (const wish of [...wishes].sort((first, second) => second.weight - first.weight)) {
        const textWidth = wish.text.length * wish.size * 0.56;
        const [up, down] = [wish.y - wish.r * 0.7 - 2, wish.y + wish.r * 0.7 + wish.size];
        const tries: [number, number, PlacedLabel["anchor"]][] = [
            [wish.x + wish.r + 4, wish.y + wish.size * 0.35, "start"],
            [wish.x - wish.r - 4, wish.y + wish.size * 0.35, "end"],
            [wish.x, wish.y - wish.r - 5, "middle"],
            [wish.x, wish.y + wish.r + wish.size, "middle"],
            [wish.x + wish.r * 0.7 + 2, up, "start"],
            [wish.x + wish.r * 0.7 + 2, down, "start"],
            [wish.x - wish.r * 0.7 - 2, up, "end"],
            [wish.x - wish.r * 0.7 - 2, down, "end"],
        ];
        const free = (box: Box): boolean => box.x > 4 && box.y > 4 && box.x + box.width < width - 4 && box.y + box.height < height - 4 && !taken.some((other) => overlaps(box, other));
        const clear = (box: Box): boolean => !lines.some((line) => crosses(box, line));
        const boxOf = ([x, y, anchor]: [number, number, PlacedLabel["anchor"]]): Box => labelBox(x, y, anchor, textWidth, wish.size);
        // The corners only where there are lines to keep off, and with none clear, the place covering the least of them: elsewhere the names stay where they
        // always went.
        const fit = tries.slice(0, 4).find((tried) => free(boxOf(tried)) && clear(boxOf(tried)))
            ?? (lines.length > 0 ? tries.find((tried) => free(boxOf(tried)) && clear(boxOf(tried))) : undefined)
            ?? (lines.length > 0 ? leastCrossed(tries.filter((tried) => free(boxOf(tried))), (tried) => crossing(boxOf(tried), lines)) : undefined)
            ?? tries.slice(0, 4).find((tried) => free(boxOf(tried)));

        if (fit !== undefined) {
            taken.push(labelBox(fit[0], fit[1], fit[2], textWidth, wish.size));
        }

        placed.set(wish, { text: wish.text, x: fit?.[0] ?? wish.x, y: fit?.[1] ?? wish.y, anchor: fit?.[2] ?? "start", hidden: fit === undefined });
    }

    return wishes.map((wish) => placed.get(wish) as PlacedLabel);
}

/** An area's name to place: its text's box, and the points to try its middle at, in order. */
export interface AreaLabelWish
{
    points: MapPoint[];
    width: number;
    height: number;
}

/**
 * The areas' names where they fit, at the first point that leaves the marks free and stays on the screen, and keeps off the `lines` where one does; none
 * where none does.
 */
export function placeAreaLabels(wishes: AreaLabelWish[], marks: Box[], reserved: Box[], width: number, height: number, lines: MapPoint[][] = []): (MapPoint | undefined)[]
{
    const taken = [...reserved, ...marks];
    return wishes.map((wish) => {
        const boxAt = (candidate: MapPoint): Box => ({ x: candidate.x - wish.width / 2 - 3, y: candidate.y - 15, width: wish.width + 6, height: wish.height });

        const free = (candidate: MapPoint): boolean => {
            const box = boxAt(candidate);
            return box.x > 4 && box.y > 4 && box.x + box.width < width - 4 && box.y + box.height < height - 4 && !taken.some((other) => overlaps(box, other));
        };

        const point = wish.points.find((candidate) => free(candidate) && !lines.some((line) => crosses(boxAt(candidate), line))) ?? wish.points.find(free);

        if (point === undefined) {
            return undefined;
        }

        taken.push(boxAt(point));
        return { x: point.x, y: point.y };
    });
}

/**
 * Where a way's name goes on the screen: the longest run of its course between two of its stops, from left to right so that the name reads upright, when it is
 * at least `minimum` pixels long; none otherwise.
 */
export function nameRun(points: MapPoint[], stops: number[], minimum: number): MapPoint[] | undefined
{
    const runs = stops.slice(1).map((stop, index) => points.slice(stops[index], stop + 1));
    const longest = runs.sort((first, second) => lengthOf(second) - lengthOf(first))[0];

    if (longest === undefined || lengthOf(longest) < minimum) {
        return undefined;
    }

    return (longest[0]?.x ?? 0) <= (longest.at(-1)?.x ?? 0) ? longest : [...longest].reverse();
}

/** The longest part of a line on the screen that the screen shows, cut at its edges less a margin: where a way's name goes once the map is near. */
export function visiblePart(points: MapPoint[], width: number, height: number, margin = 24): MapPoint[]
{
    const runs: MapPoint[][] = [];

    for (let index = 1; index < points.length; index++) {
        const piece = clipSegment(points[index - 1], points[index], margin, margin, width - margin, height - margin);

        if (piece === undefined) {
            continue;
        }

        const last = runs.at(-1);
        const joined = last !== undefined && Math.hypot((last.at(-1)?.x ?? 0) - piece[0].x, (last.at(-1)?.y ?? 0) - piece[0].y) < 1e-6;
        joined ? last.push(piece[1]) : runs.push(piece);
    }

    return runs.sort((first, second) => lengthOf(second) - lengthOf(first))[0] ?? [];
}

/** The box a placed name takes on the screen, as placeLabels measured it. */
export function placedBox(label: PlacedLabel, size: number): Box
{
    return labelBox(label.x, label.y, label.anchor, label.text.length * size * 0.56, size);
}

/**
 * The ways' names that leave the other names free: a way's name, centred on its run, that would cover a place's or an area's is dropped, to come back as the
 * map comes nearer (T-353).
 */
export function freeWayNames(runs: (MapPoint[] | undefined)[], widths: number[], names: Box[]): (MapPoint[] | undefined)[]
{
    return runs.map((run, index) => (run === undefined || names.some((box) => overlaps(wayNameBox(run, widths[index]), box)) ? undefined : run));
}

/** A line on the screen as an SVG path. */
export function pathOf(points: MapPoint[]): string
{
    return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("");
}

/** A river on the screen as water: a shape around its course, `from` pixels wide at its source and `to` at its mouth. */
export function riverOutline(points: MapPoint[], from: number, to: number): string
{
    if (points.length < 2) {
        return "";
    }

    const sides = points.map((point, index) => {
        const [before, after] = [points[Math.max(0, index - 1)], points[Math.min(points.length - 1, index + 1)]];
        const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
        const half = (from + (to - from) * index / (points.length - 1)) / 2;
        const [nx, ny] = [-(after.y - before.y) / length * half, (after.x - before.x) / length * half];
        return { left: { x: point.x + nx, y: point.y + ny }, right: { x: point.x - nx, y: point.y - ny } };
    });
    return `${pathOf(sides.map((side) => side.left))}L${pathOf([...sides].reverse().map((side) => side.right)).slice(1)}Z`;
}

/** A tail into the fog in pieces, each fainter than the one before. */
export function fading(points: MapPoint[]): { points: MapPoint[]; opacity: number; }[]
{
    const shades = [0.7, 0.5, 0.32, 0.18, 0.08];
    const size = Math.max(1, Math.ceil((points.length - 1) / shades.length));
    return shades.flatMap((opacity, index) => {
        const piece = points.slice(index * size, (index + 1) * size + 1);
        return piece.length < 2 ? [] : [{ points: piece, opacity }];
    });
}

/** Where a hex's marks go, in pixels from its centre, and how large, by its biome: a few, turned by the hex's tone so that no two hexes look alike. */
export function marksOf(hex: Hex, hexPixels: number): { x: number; y: number; scale: number; }[]
{
    const radius = hexPixels / Math.sqrt(3);
    const count = hex.biome === undefined ? 0 : markCounts[hex.biome] ?? 2;
    const size = Math.min(1.6, Math.max(0.75, hexPixels / 56)) * (hex.biome === "mountains" ? 1.35 : 1);
    const turn = hex.tone * Math.PI * 2;
    return markPattern.slice(0, count).map(([x, y], index) => ({
        x: (x * Math.cos(turn) - y * Math.sin(turn)) * radius,
        y: (x * Math.sin(turn) + y * Math.cos(turn)) * radius + 2,
        scale: size * (0.85 + ((hex.tone * 7 + index * 0.37) % 1) * 0.3),
    }));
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

/** A length in km as the player measures it, as the chat writes it: km or m, or the game's miles or feet below a mile. */
export function lengthText(km: number, unit: WorldMap["unit"]): string
{
    const value = Math.round(km / unit.km * 10) / 10;

    if (unit.name === "km") {
        return km >= 0.9995 ? t("{count} km", { count: numberText(value) }) : t("{count} m", { count: numberText(Math.round(km * 1000)) });
    }

    return value >= 1 ? value === 1 ? t("1 mile") : t("{count} miles", { count: numberText(value) }) : t("{count} feet", { count: numberText(Math.round(km * 1000 / (unit.foot ?? 0.3048))) });
}

/**
 * The scale bar: a round number of the player's units about as wide as `about` pixels, and its width in pixels; where a whole unit is far wider, a round
 * number of metres, or of feet for miles, `small`.
 */
export function scaleBar(s: number, unit: WorldMap["unit"], about = 96): { value: number; width: number; small?: true; }
{
    const rounds = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    const perUnit = s * unit.km;

    if (perUnit > about * 1.4) {
        const perSmall = s * (unit.name === "km" ? 0.001 : (unit.foot ?? 0.3048) / 1000);
        const value = rounds.slice(1).find((candidate) => candidate * perSmall >= about * 0.7) ?? 5000;
        return { value, width: value * perSmall, small: true };
    }

    const value = rounds.find((candidate) => candidate * perUnit >= about * 0.7) ?? 5000;
    return { value, width: value * perUnit };
}

/**
 * The points a stretch is drawn through between its ends, them left out: wandering off the straight line and back, on either side or on the one given, and
 * round the water it would cross.
 */
function stretch(from: MapPoint, to: MapPoint, around: (Water | PaintedWater)[], style: Wander, random: () => number, side: number): MapPoint[]
{
    for (const water of around) {
        if ("wet" in water) {
            const through = roundWater(from, to, water);

            if (through.length > 0) {
                const rest = around.filter((other) => other !== water);
                const stops = [from, ...through, to];
                return stops.slice(1).flatMap((stop, index) => [...stretch(stops[index], stop, rest, style, random, side), ...(index < through.length ? [stop] : [])]);
            }

            continue;
        }

        const arc = shoreArc(from, to, water, style, random);

        if (arc.length > 0) {
            const rest = around.filter((other) => other !== water);
            return [...stretch(from, arc[0], rest, style, random, side), ...arc, ...stretch(arc[arc.length - 1], to, rest, style, random, side)];
        }
    }

    const length = Math.hypot(to.x - from.x, to.y - from.y);

    if (length === 0) {
        return [];
    }

    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const steps = stepsAlong(length);
    const offset = swing(length, style, random, side);
    return Array.from({ length: steps - 1 }, (_, index) => {
        const share = (index + 1) / steps;
        return { x: from.x + dx * share - dy / length * offset(share), y: from.y + dy * share + dx / length * offset(share) };
    });
}

/**
 * The way round a lake or a sea a stretch would cross, the short way: from where the line from its start touches the water's reach, along it, to where the
 * line to its end leaves it, wandering only outward; from a place on the shore it starts at the place and swings out. None when the stretch does not cross
 * it, or starts or ends on the water, as at a port.
 */
function shoreArc(from: MapPoint, to: MapPoint, water: Water, style: Wander, random: () => number): MapPoint[]
{
    const [fromDistance, toDistance] = [from, to].map((point) => Math.hypot(point.x - water.x, point.y - water.y));
    const [fromAngle, toAngle] = [from, to].map((point) => Math.atan2(point.y - water.y, point.x - water.x));
    // How near the water the way starts and ends its turn round it, and how far round from each end the line touches it there.
    const [fromRadius, toRadius] = [fromDistance, toDistance].map((distance) => Math.min(water.reach, Math.max(water.radius, distance - 0.05)));
    const [fromTouch, toTouch] = [Math.acos(fromRadius / fromDistance), Math.acos(toRadius / toDistance)];
    const total = Math.atan2(Math.sin(toAngle - fromAngle), Math.cos(toAngle - fromAngle));

    if (Math.min(fromDistance, toDistance) <= water.radius || Math.abs(total) <= fromTouch + toTouch) {
        return [];
    }

    const sign = Math.sign(total);
    const sweep = total - sign * (fromTouch + toTouch);
    const length = Math.abs(sweep) * Math.max(fromRadius, toRadius);
    // From a place on the shore the way swings out to the reach, as little as a short way allows.
    const top = Math.min(water.reach, Math.max(fromRadius, toRadius) + length / 4);
    const steps = stepsAlong(length);
    const offset = swing(length, style, random, 1);
    return Array.from({ length: steps + 1 }, (_, index) => {
        const at = index / steps;
        const angle = fromAngle + sign * fromTouch + sweep * at;
        const radius = top - (top - fromRadius) * (1 - at) ** 4 - (top - toRadius) * at ** 4 + offset(at);
        return { x: water.x + radius * Math.cos(angle), y: water.y + radius * Math.sin(angle) };
    });
}

/**
 * How far off its line a stretch of a way wanders at each share of it, in km, to its left: either side, or only on the side given, 1 for the left and -1 for
 * the right, and then at least a bank off it.
 */
function swing(length: number, style: Wander, random: () => number, side = 0): (share: number) => number
{
    const amplitude = Math.min(style.most, length * style.share);
    const bends = Math.max(0.6, length / style.bend);
    const least = Math.min(bank, length * 0.08);
    const [first, second, weight] = [random() * Math.PI * 2, random() * Math.PI * 2, 0.25 + random() * 0.3];

    return (share) => {
        const wave = Math.sin(2 * Math.PI * bends * share + first) * (1 - weight) + Math.sin(2 * Math.PI * bends * 2.3 * share + second) * weight;
        return Math.sin(Math.PI * share) * (side === 0 ? amplitude * wave : side * (least + amplitude * (1 + wave) / 2));
    };
}

/** The stretches between two places that a river shares with a road or a path, by their stretchKey. */
function sharedStretches(roads: WorldMap["roads"]): Set<string>
{
    const keys = (rivers: boolean): string[] => roads.filter((road) => (road.kind === "river") === rivers).flatMap((road) => road.points.slice(1).map((point, index) => stretchKey(road.points[index], point)));
    const river = new Set(keys(true));
    return new Set(keys(false).filter((key) => river.has(key)));
}

/** A stretch between two points, the same both ways. */
function stretchKey(from: MapPoint, to: MapPoint): string
{
    return [pointKey(from), pointKey(to)].sort().join(" ");
}

function pointKey(point: MapPoint): string
{
    return `${point.x.toFixed(3)},${point.y.toFixed(3)}`;
}

/** In how many steps a line of this length is drawn: one each 250 m, from 2 to 160. */
function stepsAlong(length: number): number
{
    return Math.max(2, Math.min(160, Math.ceil(length / 0.25)));
}

/** Numbers that look random, the same for the same seed: mulberry32 over a hash of the seed. */
export function seeded(seed: string): () => number
{
    let state = [...seed].reduce((hash, character) => Math.imul(hash ^ character.charCodeAt(0), 16777619), 2166136261) >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}

/** A hex's tone, from 0 to 1, by its column and row: the same at every drawing. */
function toneOf(column: number, row: number): number
{
    return seeded(`${column} ${row}`)();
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

function labelBox(x: number, y: number, anchor: PlacedLabel["anchor"], width: number, size: number): Box
{
    const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
    return { x: left - 3, y: y - size - 1, width: width + 6, height: size + 4 };
}

function overlaps(first: Box, second: Box): boolean
{
    return first.x < second.x + second.width && second.x < first.x + first.width && first.y < second.y + second.height && second.y < first.y + first.height;
}

/** About the box of a way's name, written along its run from the middle and just above it: the text's width turned as the run turns there. */
function wayNameBox(run: MapPoint[], textWidth: number): Box
{
    let left = lengthOf(run) / 2;
    let index = 1;

    while (index < run.length - 1 && Math.hypot(run[index].x - run[index - 1].x, run[index].y - run[index - 1].y) < left) {
        left -= Math.hypot(run[index].x - run[index - 1].x, run[index].y - run[index - 1].y);
        index++;
    }

    const [from, to] = [run[index - 1], run[index] ?? run[index - 1]];
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length];
    const middle = { x: from.x + dx * Math.min(left, length), y: from.y + dy * Math.min(left, length) };
    const across = 16;
    const width = Math.abs(dx) * textWidth + Math.abs(dy) * across;
    const height = Math.abs(dy) * textWidth + Math.abs(dx) * across;
    return { x: middle.x - width / 2, y: middle.y - height / 2 - 6, width, height };
}

/** Whether a line on the screen passes through a box. */
function crosses(box: Box, line: MapPoint[]): boolean
{
    return line.slice(1).some((to, index) => clipSegment(line[index], to, box.x, box.y, box.x + box.width, box.y + box.height) !== undefined);
}

/** How much of the lines runs inside a box, in pixels: a name across a street covers less of it than one along it. */
function crossing(box: Box, lines: MapPoint[][]): number
{
    return lines.reduce((sum, line) =>
        sum + line.slice(1).reduce((inside, to, index) => {
            const part = clipSegment(line[index], to, box.x, box.y, box.x + box.width, box.y + box.height);
            return inside + (part === undefined ? 0 : Math.hypot(part[1].x - part[0].x, part[1].y - part[0].y));
        }, 0), 0);
}

/** The first of the tries with the least of a cost. */
function leastCrossed<T>(tries: T[], cost: (tried: T) => number): T | undefined
{
    const costs = tries.map(cost);
    const least = Math.min(...costs);
    return tries[costs.indexOf(least)];
}

/**
 * Which places of the towns open take their symbol and name at a zoom: the heaviest, as many as the towns' part of the screen has room for, one each
 * `labelRoom` square pixels; the others stay dots until the map comes nearer.
 */
export function namedInTowns(weights: { name: string; weight: number; }[], townPixels: number): Set<string>
{
    const room = Math.max(1, Math.floor(townPixels / labelRoom));
    return new Set([...weights].sort((first, second) => second.weight - first.weight || first.name.localeCompare(second.name)).slice(0, room).map((one) => one.name));
}

/**
 * Which marks a heavier one covers on the screen, the heaviest kept first: those a symbol would hide by more than half, to show as dots until the map comes
 * nearer.
 */
export function coveredMarks(marks: { x: number; y: number; r: number; weight: number; }[]): boolean[]
{
    const kept: { x: number; y: number; r: number; }[] = [];
    const covered = new Set<number>();
    const order = marks.map((_, index) => index).sort((first, second) => marks[second].weight - marks[first].weight);

    for (const index of order) {
        const mark = marks[index];

        if (kept.some((other) => Math.hypot(other.x - mark.x, other.y - mark.y) < (other.r + mark.r) * 0.6)) {
            covered.add(index);
        } else {
            kept.push(mark);
        }
    }

    return marks.map((_, index) => covered.has(index));
}

/**
 * Symbols that overlap on the screen set apart, as a printed map sets crowded marks aside: each at most `reach` pixels from its place, a fixed one, as the
 * party's token, where it is. The same marks are always set the same way.
 */
export function spreadMarks(marks: { x: number; y: number; r: number; fixed?: boolean; }[], reach: number, gap = 2): MapPoint[]
{
    const at = marks.map((mark) => ({ x: mark.x, y: mark.y }));

    for (let round = 0; round < 24; round++) {
        let moved = false;

        for (let first = 0; first < marks.length; first++) {
            for (let second = first + 1; second < marks.length; second++) {
                moved = pushApart(marks, at, first, second, gap) || moved;
            }
        }

        for (const [index, mark] of marks.entries()) {
            const away = Math.hypot(at[index].x - mark.x, at[index].y - mark.y);

            if (away > reach) {
                at[index] = { x: mark.x + (at[index].x - mark.x) * reach / away, y: mark.y + (at[index].y - mark.y) * reach / away };
            }
        }

        if (!moved) {
            break;
        }
    }

    return at;
}

/** Two marks pushed apart where they overlap, the fixed one staying; two on the same point part along an angle of their own. */
function pushApart(marks: { r: number; fixed?: boolean; }[], at: MapPoint[], first: number, second: number, gap: number): boolean
{
    const [one, other] = [at[first], at[second]];
    const apart = Math.hypot(other.x - one.x, other.y - one.y);
    const need = marks[first].r + marks[second].r + gap - apart;

    if (need <= 0.01 || (marks[first].fixed === true && marks[second].fixed === true)) {
        return false;
    }

    const angle = apart > 0.01 ? Math.atan2(other.y - one.y, other.x - one.x) : (first + second) * 2.39996;
    const [shareOne, shareOther] = marks[first].fixed === true ? [0, 1] : marks[second].fixed === true ? [1, 0] : [0.5, 0.5];
    at[first] = { x: one.x - Math.cos(angle) * need * shareOne, y: one.y - Math.sin(angle) * need * shareOne };
    at[second] = { x: other.x + Math.cos(angle) * need * shareOther, y: other.y + Math.sin(angle) * need * shareOther };
    return true;
}

/** A segment cut to a box (Liang and Barsky), none when it lies outside. */
function clipSegment(from: MapPoint, to: MapPoint, left: number, top: number, right: number, bottom: number): [MapPoint, MapPoint] | undefined
{
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    let [enter, leave] = [0, 1];

    for (const [p, q] of [[-dx, from.x - left], [dx, right - from.x], [-dy, from.y - top], [dy, bottom - from.y]]) {
        if (p === 0) {
            if (q < 0) {
                return undefined;
            }

            continue;
        }

        const share = q / p;

        if (p < 0) {
            enter = Math.max(enter, share);
        } else {
            leave = Math.min(leave, share);
        }
    }

    return enter > leave ? undefined : [{ x: from.x + dx * enter, y: from.y + dy * enter }, { x: from.x + dx * leave, y: from.y + dy * leave }];
}

function lengthOf(points: MapPoint[]): number
{
    return points.reduce((sum, point, index) => (index === 0 ? 0 : sum + Math.hypot(point.x - points[index - 1].x, point.y - points[index - 1].y)), 0);
}

/** The hexes of a grid `across` km wide that a painted hex lit stands in, by key. */
function litOn(lifted: Lifted, across: number): Set<string>
{
    const known = paintedLits.get(lifted)?.get(across);

    if (known !== undefined) {
        return known;
    }

    const found = new Set([...(lifted.hexes?.values() ?? [])].map((centre) => hexOfPoint(centre, across)).map((hex) => hexKey(hex.column, hex.row)));
    paintedLits.set(lifted, new Map([...(paintedLits.get(lifted) ?? []), [across, found]]));
    return found;
}

const paintedLits = new WeakMap<Lifted, Map<number, Set<string>>>();

/** How far a point is from a segment, in km. */
// The segments of the known ways in square cells, built once for each lifting: a hex looks only at the cells near it, however many ways the world has.
const segmentCell = 10;
const segmentGrids = new WeakMap<Lifted, Map<string, [MapPoint, MapPoint][]>>();

function segmentGrid(lifted: Lifted): Map<string, [MapPoint, MapPoint][]>
{
    const known = segmentGrids.get(lifted);

    if (known !== undefined) {
        return known;
    }

    const grid = new Map<string, [MapPoint, MapPoint][]>();

    for (const line of lifted.lines) {
        for (let index = 1; index < line.length; index++) {
            const [from, to] = [line[index - 1], line[index]];

            for (let column = Math.floor(Math.min(from.x, to.x) / segmentCell); column <= Math.floor(Math.max(from.x, to.x) / segmentCell); column++) {
                for (let row = Math.floor(Math.min(from.y, to.y) / segmentCell); row <= Math.floor(Math.max(from.y, to.y) / segmentCell); row++) {
                    const key = `${column} ${row}`;
                    const cell = grid.get(key);

                    if (cell === undefined) {
                        grid.set(key, [[from, to]]);
                    } else {
                        cell.push([from, to]);
                    }
                }
            }
        }
    }

    segmentGrids.set(lifted, grid);
    return grid;
}

/** Whether a segment of the grid passes within `reach` of a point: the same answer as looking at every segment. */
function nearSegment(grid: Map<string, [MapPoint, MapPoint][]>, point: MapPoint, reach: number): boolean
{
    const [firstColumn, lastColumn] = [Math.floor((point.x - reach) / segmentCell), Math.floor((point.x + reach) / segmentCell)];
    const [firstRow, lastRow] = [Math.floor((point.y - reach) / segmentCell), Math.floor((point.y + reach) / segmentCell)];

    for (let column = firstColumn; column <= lastColumn; column++) {
        for (let row = firstRow; row <= lastRow; row++) {
            if ((grid.get(`${column} ${row}`) ?? []).some(([from, to]) => toSegment(point, from, to) <= reach)) {
                return true;
            }
        }
    }

    return false;
}

function toSegment(point: MapPoint, from: MapPoint, to: MapPoint): number
{
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const share = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(point.x - from.x - share * dx, point.y - from.y - share * dy);
}
