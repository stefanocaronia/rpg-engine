// The names of the world map where they fit at a view, each leaving the others free: the regions', the towns' and the quarters' first, then the places', the
// ways' along their course, and last a real city's streets'.
import type { MapPoint, WorldMap } from "../../data.ts";
import { terrainLabel } from "../../parts/game-words.ts";
import { placeKinds } from "../../parts/map-symbols.ts";
import { circle, distance, inside, lengthOf, middleOf } from "../town/polygons.ts";
import { boxesAlong, type PlacedName, placeRealNames, type RealCity, sightOf } from "../town/real/city.ts";
import { streetKinds, type WayShape } from "./courses.ts";
import { type Hex, nameShares } from "./fog.ts";
import type { Region } from "./geography.ts";
import { type Area, type MapLayout, townRoomy } from "./layout.ts";
import type { Marks } from "./marks.ts";
import { type AreaLabelWish, type Box, freeWayNames, type MapScreen, nameRun, nameWidth, placeAreaLabels, placedBox, type PlacedLabel, placeLabels, visiblePart } from "./screen.ts";
import { kindOf, radiusOf, weightOf } from "./symbols.tsx";
import { worldNearest } from "./view.ts";
import { wayLook } from "./ways.tsx";

/** An area's name on the screen: its classes, its text and the note under it. */
export interface AreaName
{
    className: string;
    text: string;
    note?: string | undefined;
}

/** The names of a drawing, each where it goes on the screen. */
export interface MapNames
{
    areas: (AreaName & MapPoint)[];
    /** The places' and the party's; `big`, the larger kinds and the party's. */
    places: (PlacedLabel & { big: boolean; })[];
    /** The run each way's name follows, in the ways' order; none for one that does not fit. */
    ways: (MapPoint[] | undefined)[];
    streets: PlacedName[];
}

/** What the names are placed among: the map, its marks, the hexes drawn, the towns open, the ways in their order and the real cities whose streets came. */
export interface Named
{
    map: WorldMap;
    layout: MapLayout;
    marks: Marks;
    hexes: Hex[];
    openTowns: Area[];
    ways: WayShape[];
    cities: RealCity[];
    narrow: boolean;
    printed: boolean;
}

// How wide a letter of a way's name is, in pixels.
const wayLetter = 7.5;

/** The names that fit at this view. */
export function namesAt(named: Named, screen: MapScreen): MapNames
{
    const { map, layout, marks, openTowns, ways, cities } = named;
    const { view, width, height } = screen;
    // On paper the page's tools are not over the map.
    const reserved = named.printed ? drawnBoxes(height) : reservedBoxes(map, layout, width, height, named.narrow);
    // In a town the names keep off its ways where they can.
    const townLines = ways.filter((way) => openTowns.some((town) => way.course.some((point) => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius))).map((way) => screen.points(way.course));

    // The regions' names go first, below their middle, above, across it.
    const wishes = areaWishes(named, screen);
    const areas = placeAreaLabels(wishes, marks.boxes, reserved, width, height, townLines).flatMap((placed, index) => placed === undefined ? [] : [{ ...wishes[index], ...placed }]);
    const areaBoxes = areas.map((area) => ({ x: area.x - area.width / 2 - 3, y: area.y - 15, width: area.width + 6, height: area.height }));
    const places = placeNames(layout, marks, [...reserved, ...areaBoxes], townLines, screen);
    const nameBoxes = [...areaBoxes, ...places.map((label) => placedBox(label, nameSize(label.big)))];
    const wayNames = freeWayNames(ways.map((way) => wayRun(way, screen)), ways.map((way) => nameWidth(way.name, wayLetter)), nameBoxes);

    // A real city's streets' names fit after every other name (CIT-12), and never one a way of the page writes already, as a street page that is a real street.
    const written = new Set(ways.map((way) => way.name.toLocaleLowerCase()));
    const taken = [...reserved, ...marks.boxes, ...nameBoxes, ...wayNames.flatMap((run) => run === undefined ? [] : boxesAlong(run, 12))];
    const streets = cities.flatMap((city) => {
        const placed = placeRealNames(city, view.s, screen.points, { width, height }, taken, written, sightOf(view, { width, height }));
        taken.push(...placed.flatMap((one) => boxesAlong(one.run, 12)));
        return placed;
    });
    return { areas, places, ways: wayNames, streets };
}

/** What of the drawing itself every name leaves free: the compass, the scale. */
function drawnBoxes(height: number): Box[]
{
    return [{ x: 0, y: 0, width: 80, height: 86 }, { x: 0, y: height - 50, width: 210, height: 50 }];
}

/** What every name leaves free: the tools, the compass, the scale. */
function reservedBoxes(map: WorldMap, layout: MapLayout, width: number, height: number, narrow: boolean): Box[]
{
    const credited = (map.real ?? []).some((one) => layout.towns.some((town) => town.name === one.town));
    return [
        { x: width - 64, y: 0, width: 64, height: 220 },
        ...drawnBoxes(height),
        // The credit of a real city's map, at the top beside the tools, on a phone maybe on two lines (card.tsx).
        ...(credited ? [{ x: Math.max(80, width - 64 - 240), y: 0, width: Math.min(240, width - 144), height: narrow ? 52 : 36 }] : []),
    ];
}

/** The names of the regions, the open towns and their quarters, with the points each may go at; their letters are spaced, as world.css writes them. */
function areaWishes({ layout, hexes, openTowns }: Named, { view, X, Y }: MapScreen): (AreaName & AreaLabelWish)[]
{
    return [
        ...layout.regions.map((region) => ({
            className: "map-label region-label",
            text: region.name,
            note: region.terrain === undefined ? undefined : terrainLabel(region.terrain),
            points: region.painted === undefined
                ? nameShares(region, hexes).map((share) => ({ x: X(region.x), y: Y(region.y + region.radius * share) }))
                : paintedNameSpots(region, hexes).map((hex) => ({ x: X(hex.x), y: Y(hex.y) + 5 })),
            width: nameWidth(region.name, 9.2, 4.8),
            height: region.terrain === undefined ? 20 : 34,
        })),
        // A town open but small: its name over it; roomy, its quarters' names in their cells.
        ...openTowns.filter((town) => town.radius * view.s < townRoomy).map((town) => ({
            className: "map-label region-label town-label",
            text: town.name,
            points: [{ x: X(town.x), y: Y(town.y + town.radius) - 10 }, { x: X(town.x), y: Y(town.y - town.radius) + 26 }],
            width: nameWidth(town.name, 11.9, 4.1),
            height: 22,
        })),
        ...layout.quarters.filter((quarter) => {
            const town = layout.townOf(quarter);
            return town !== undefined && openTowns.includes(town) && town.radius * view.s >= townRoomy;
        }).map((quarter) => {
            const middle = nameSpot(quarter, layout.quarters);
            const points = [0, -0.5, 0.5, -0.25, 0.25].map((share) => ({ x: X(middle.x), y: Y(middle.y + quarter.radius * share) + 5 }));
            return { className: "map-label region-label quarter-label", text: quarter.name, points, width: nameWidth(quarter.name, 9.25, 2.75), height: 18 };
        }),
    ];
}

/** The names of the places with a symbol and the party's, where they fit; the party's place and the larger kinds are named bigger. */
function placeNames(layout: MapLayout, marks: Marks, reserved: Box[], lines: MapPoint[][], { width, height, X, Y }: MapScreen): MapNames["places"]
{
    const { partySpot } = marks;
    const named = [...marks.spots.filter((spot) => !marks.tiny(spot)), ...(partySpot === undefined ? [] : [partySpot])];
    const big = named.map((spot) => spot === partySpot || (placeKinds[kindOf(spot, layout) ?? ""]?.size ?? 0) >= 2);
    const wishes = named.map((spot, index) => {
        const isParty = spot === partySpot;
        const point = isParty ? { x: X(spot.x), y: Y(spot.y) } : marks.at(spot);
        // The party's name a little past its token's box, as rounding would make the two touch.
        return { text: spot.name, x: point.x, y: point.y, r: isParty ? 20.5 : radiusOf(spot, false) + 1, size: nameSize(big[index]), weight: weightOf(spot, layout, isParty) };
    });
    const labels = placeLabels(wishes, marks.boxes, reserved, width, height, lines);

    return labels.map((label, index) => ({ ...label, big: big[index] })).filter((label) => !label.hidden);
}

/** How big a place's name is, in pixels. */
function nameSize(big: boolean): number
{
    return big ? 16 : 13.5;
}

/** Where a way's name may go: along its longest run between two stops on the screen, following its bends, when the run holds it. */
function wayRun(way: WayShape, { view, width, height, points }: MapScreen): MapPoint[] | undefined
{
    const minimum = nameWidth(way.name, wayLetter) + 60;
    const whole = nameRun(points(way.course), way.nameStops, minimum);
    // Near a town, a street runs off the screen: its name goes on the part in sight.
    const seen = whole === undefined || view.s <= worldNearest ? whole : visiblePart(whole, width, height);
    const run = seen === undefined || seen.length < 2 || lengthOf(seen) < minimum ? undefined : seen;
    // The bends of a river or a path would scatter its name: it goes along their way instead, beside them.
    return run === undefined || ["road", ...streetKinds].includes(wayLook(way.kind)) ? run : [run[0], run.at(-1) as MapPoint];
}

/** Where a painted region's name may go: over its hexes lit on the screen, from the middle of them out. */
function paintedNameSpots(region: Region, hexes: Hex[]): Hex[]
{
    const own = hexes.filter((hex) => hex.lit && hex.region === region.name);
    const middle = own.length === 0 ? region : middleOf(own);
    return own.sort((first, second) => Math.hypot(first.x - middle.x, first.y - middle.y) - Math.hypot(second.x - middle.x, second.y - middle.y)).slice(0, 12);
}

/**
 * Where a quarter's name goes: the middle of its tile, or, where a smaller quarter lies over that, the nearest point of its own ground outside every smaller
 * one, so that each name reads as its own quarter's (CIT-8).
 */
function nameSpot(quarter: Area, quarters: Area[]): MapPoint
{
    const shape = (one: Area): MapPoint[] => one.cell ?? circle(one, one.radius, 48);
    const over = quarters.filter((other) => other !== quarter && other.radius < quarter.radius && distance(other, quarter) < other.radius + quarter.radius).map(shape);
    const middle = middleOf(quarter.cell ?? [quarter]);
    const tries = [
        middle,
        ...[0.35, 0.6].flatMap((share) => Array.from({ length: 8 }, (_, index) => ({ x: middle.x + Math.cos(index * Math.PI / 4) * quarter.radius * share, y: middle.y + Math.sin(index * Math.PI / 4) * quarter.radius * share }))),
    ];
    return tries.find((point) => inside(point, shape(quarter)) && !over.some((other) => inside(point, other))) ?? middle;
}
