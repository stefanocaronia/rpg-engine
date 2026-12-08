// A town as the engine lays it out (CIT-3, CIT-6, CIT-8): the cells of its quarters, its ways as lines through their stops, the places with a point; the ground
// where a place may go, and the words that say where a point is, places and ways first, the metres in brackets.
import { readLog } from "../../../../core/log.ts";
import { comparableText } from "../../../../core/text.ts";
import {
    cellOf,
    directionName,
    directionTo,
    distanceBetween,
    distanceToLine,
    type Ground,
    hexCentre,
    hexOf,
    hexWidth,
    insidePolygon,
    isAlike,
    joinLines,
    nearestOnLine,
    type Point,
    type RealGround,
    spacingOf,
    type TownWay,
    waterWidths,
} from "../../../../map/index.ts";
import { environmentAt, locate, mapKey, type Page, pagesWithName, type World } from "../../../../pages/index.ts";
import type { GameSystem } from "../../../../systems/index.ts";
import { type LaidReal, realLaid, realWaterOf, realWaysBeside, realWaysNamed } from "../real/lines.ts";
import { builtRegionOf, realOf, roadToTown } from "../world/built.ts";
import { lengthText, type Measures } from "../world/measures.ts";
import { paintedOf, paintedRegions } from "../world/painted.ts";
import { isInside, measuredStops, placedPosition, type Region, regionsOf } from "../world/placed.ts";
import { ownFabric, pointOf, relationText } from "../world/positions.ts";
import { roadsOf } from "../world/roads.ts";

/** A way of the town with its page. */
export interface LaidWay
{
    page: Page;
    way: TownWay;
}

/** A way a place is put on (CIT-3, CIT-11): its name, its page when it has one, its lines, the pieces of a real street. */
export interface NamedWay
{
    name: string;
    page?: Page;
    ways: TownWay[];
}

// How near a way passes for a place to be said beside it, and how near the places said around one are (CIT-3, CIT-6).
const besideMetres = 20;
const aroundMetres = 150;

// A person's walk, 4.5 km an hour, in metres: only for the minutes on foot in a town whose system gives no pace, never a rule of a game.
const walkingSpeed = 4500;

/**
 * The ways of a map, by its key (POS-8): each road with two stops or more with a point there, as a line through them in order, water with its width; a way of
 * a real city named as a real one, along that one's line (CIT-12).
 */
export function townWays(world: World, map: string): LaidWay[]
{
    let byMap = laidWays.get(world);

    if (byMap === undefined) {
        byMap = new Map();
        laidWays.set(world, byMap);
    }

    const real = realLaid(world, map);
    const known = byMap.get(map);

    // A real city's file written since keeps the world's pages, never its ways.
    if (known !== undefined && known.real.length === real.length && known.real.every((laid, index) => laid === real[index])) {
        return known.ways;
    }

    const ways = [...roadsOf(world).pages.values()].filter((road) => mapKey(world, road) === map || stopPages(world, road).some((stop) => mapKey(world, stop) === map)).flatMap((road) => {
        const line = realRoadLine(world, road)?.line ?? stopPages(world, road).filter((stop) => mapKey(world, stop) === map).flatMap((stop) => placedPosition(world, stop) ?? []);
        return line.length < 2 ? [] : [{ page: road, way: { line, water: waterWidthOf(road) } }];
    });
    byMap.set(map, { real, ways });
    return ways;
}

const laidWays = new WeakMap<World, Map<string, { real: LaidReal[]; ways: LaidWay[]; }>>();

/**
 * The line of a way of a real city that has the name of one of that city's streets (CIT-12), with its town: its pieces joined, the longest run; undefined for
 * any other road.
 */
export function realRoadLine(world: World, road: Page): { town: Region; line: Point[]; } | undefined
{
    const town = stopPages(world, road).map((stop) => builtRegionOf(world, stop)).find((one) => one !== undefined);
    const pieces = town === undefined || roadToTown(world, road, town.page) !== "way" ? [] : realWaysNamed(world, town.page, road.name);
    return town === undefined || pieces.length === 0 ? undefined : { town, line: joinLines(pieces.map((piece) => piece.line.points))[0] };
}

/** How wide a way of water is by its kind, in metres; 0 for any other way. */
function waterWidthOf(road: Page): number
{
    const kind = typeof road.fields.kind === "string" ? comparableText(road.fields.kind) : "road";
    return waterWidths[kind] ?? 0;
}

/** The places of a map with a point of their own or from their roads, regions and roads left out, and the pages given with what they hold. */
export function townPoints(world: World, map: string, except: Page[]): { page: Page; point: Point; }[]
{
    const regions = new Set(regionsOf(world).map((region) => region.page));
    const roads = roadsOf(world).pages;
    return world.pages.flatMap((page) => {
        const point = page.type === "place" && !regions.has(page) && !roads.has(page.name) ? placedPosition(world, page) : undefined;
        const left = except.includes(page) || locate(world, page).chain.some((holder) => except.includes(holder));
        return point === undefined || left || mapKey(world, page) !== map ? [] : [{ page, point }];
    });
}

/** The region that holds a page first, itself left out; undefined when none does. */
export function quarterOf(world: World, page: Page): Region | undefined
{
    const regions = regionsOf(world);
    return locate(world, page).chain.map((holder) => regions.find((region) => region.page === holder)).find((region) => region !== undefined);
}

/**
 * A region's sisters (CIT-8), itself among them: the regions its container holds directly, on its map, in the order of the pages; with the container, when it is
 * a region whose circle cuts their cells.
 */
export function sistersOf(world: World, region: Region): { sisters: Region[]; container?: Region; }
{
    const regions = regionsOf(world);
    const holder = locate(world, region.page).chain[0];
    const sisters = holder === undefined ? [region] : regions.filter((other) => locate(world, other.page).chain[0] === holder && mapKey(world, other.page) === mapKey(world, region.page));
    const container = regions.find((other) => other.page === holder && mapKey(world, other.page) === mapKey(world, region.page));
    return { sisters, ...(container === undefined ? {} : { container }) };
}

/**
 * A quarter's cell (CIT-8): its circle cut to its container's and, against a sister alike, to its side of the line between their centres; for a region held by a
 * region of the same town, undefined for the town itself and any other region.
 */
export function quarterCell(world: World, region: Region): Point[] | undefined
{
    const { sisters, container } = sistersOf(world, region);
    const town = builtRegionOf(world, region.page);
    return container === undefined || town === undefined || town.page === region.page ? undefined : cellOf(sisters.indexOf(region), sisters, container);
}

/** The quarters a region holds directly, on its map (CIT-8), in the order of the pages. */
export function heldQuarters(world: World, region: Region): Region[]
{
    return regionsOf(world).filter((other) => locate(world, other.page).chain[0] === region.page && mapKey(world, other.page) === mapKey(world, region.page));
}

/**
 * Where a place may go in a region (CIT-3): its circle and cell, out of its smaller sisters' circles (CIT-8) and of the cells of the quarters it holds; the other places with a point but those given, the
 * ways and the waters of its map; the spacing, 10 m by a hint, else a tenth of the radius, at least 10 m.
 */
export function groundOf(world: World, region: Region, except: Page[], hinted: boolean): Ground & { laid: LaidWay[]; }
{
    const map = mapKey(world, region.page);
    const laid = townWays(world, map);
    const cell = quarterCell(world, region);
    const smaller = cell === undefined ? [] : sistersOf(world, region).sisters.filter((sister) => sister.radius < region.radius && !isAlike(sister, region));
    const around = [region.page, ...locate(world, region.page).chain];
    // A bay or a lake: a region of the map whose biome is water, but the one the place goes in and those that hold it.
    const waters = regionsOf(world).filter((other) => mapKey(world, other.page) === map && !around.includes(other.page) && biomeOf(world, other.page) === "water");
    // A real city's ways and water too (CIT-12), by a grid; its rivers kept clear of, never a bank to keep to, as a real city has its bridges.
    const real = realLaid(world, map);
    const ground: RealGround = {
        near: (point, reach) => real.flatMap((one) => one.ground.near(point, reach)),
        waters: real.flatMap((one) => one.ground.waters),
        islands: real.flatMap((one) => one.ground.islands),
        rivers: real.flatMap((one) => one.rivers),
    };
    return {
        area: { centre: region.centre, radius: region.radius },
        ...(cell === undefined ? {} : { cell }),
        smaller: smaller.map((sister) => ({ centre: sister.centre, radius: sister.radius })),
        held: heldQuarters(world, region).map((quarter) => quarterCell(world, quarter)).filter((one) => one !== undefined),
        points: townPoints(world, map, except).map((place) => place.point),
        ways: laid.map((one) => one.way),
        waters: waters.map((water) => ({ centre: water.centre, radius: water.radius })),
        ...(real.length === 0 ? {} : { real: ground }),
        laid,
        spacing: hinted ? spacingOf(0) : spacingOf(region.radius),
    };
}

/** Whether a point is on a region's own ground (CIT-8): its circle and cell, out of its smaller sisters' circles and of the quarters it holds. */
export function onOwnGround(region: Region, ground: Ground, point: Point): boolean
{
    return distanceBetween(point, region.centre) <= region.radius && (ground.cell === undefined || insidePolygon(point, ground.cell))
        && (ground.smaller ?? []).every((sister) => distanceBetween(point, sister.centre) > sister.radius) && ground.held.every((cell) => !insidePolygon(point, cell));
}

/**
 * Where a point is, in words the master repeats (CIT-3): "on the north side of Via Larga, near Molo (80 m west)": the way it is on, or one within 20 m, then
 * the nearest place with a point within 150 m; the region's middle when there is neither. `on` names the ways it was put on. In a real city, its ways too.
 */
export function whereText(world: World, point: Point, region: Region, measures: Measures, except: Page[], on: NamedWay[] = []): string
{
    const map = mapKey(world, region.page);
    const laid = townWays(world, map);
    // Only a place a walk away is "near": past 150 m the region's middle says it better.
    const nearest = townPoints(world, map, except).filter((place) => distanceBetween(place.point, point) <= aroundMetres).sort((first, second) => distanceBetween(first.point, point) - distanceBetween(second.point, point))[0];
    const beside = besideWays(laid, point)[0];
    const real = beside === undefined ? realWaysBeside(world, map, point, besideMetres)[0] : undefined;
    const way = on.length === 2
        ? `at the corner of ${on[0].name} and ${on[1].name}`
        : on.length === 1
        ? sideText(point, nearestPiece(on[0], point))
        : sideText(point, beside === undefined ? real : { name: beside.page.name, way: beside.way });
    const near = nearest === undefined ? "" : `near ${nearest.page.name} (${relationText(nearest.point, point, measures)})`;
    const parts = [way, near].filter((part) => part !== "");
    return parts.length > 0 ? parts.join(", ") : `in ${region.page.name} (${relationText(region.centre, point, measures)} of its middle)`;
}

/**
 * Around a place of a town, for who arrives (CIT-6): "in Alto, by Via del Porto; near it Banco (40 m east), Locanda (120 m north)": the region that holds it,
 * the ways within 20 m, the three nearest places within 150 m. Undefined outside a region.
 */
export function aroundText(world: World, page: Page, point: Point | undefined, measures: Measures): string | undefined
{
    const quarter = quarterOf(world, page);

    if (quarter === undefined) {
        return undefined;
    }

    const map = mapKey(world, page);
    // Not the place itself, what it holds, nor what holds it.
    const holders = locate(world, page).chain;
    const own = point === undefined ? [] : besideWays(townWays(world, map), point).map((one) => one.page.name);
    // A real city's ways within 20 m, each name once, those a page has already named left out (CIT-12).
    const real = point === undefined ? [] : realWaysBeside(world, map, point, besideMetres).map((one) => one.name).filter((name) => !own.some((other) => comparableText(other) === comparableText(name)));
    const ways = [...own, ...real];
    const near = point === undefined
        ? []
        : townPoints(world, map, [page])
            .filter((place) => !holders.includes(place.page))
            .map((place) => ({ ...place, distance: distanceBetween(point, place.point) }))
            .filter((place) => place.distance <= aroundMetres)
            .sort((first, second) => first.distance - second.distance)
            .slice(0, 3)
            .map((place) => `${place.page.name} (${relationText(point, place.point, measures)})`);
    return [`in ${quarter.page.name}`, ways.length === 0 ? "" : `, by ${ways.join(" and ")}`, near.length === 0 ? "" : `; near it ${near.join(", ")}`].join("");
}

/** The whole minutes a walk of so many metres takes in a town (CIT-6), at the system's usual pace or else a person's walk; 0 under half a minute. */
export function walkingMinutes(system: GameSystem | undefined, metres: number): number
{
    const pace = system?.travel?.pace;
    const speed = pace === undefined ? undefined : system?.travel?.paces[pace];
    return Math.round((metres / (speed === undefined || speed <= 0 ? walkingSpeed : speed)) * 60);
}

/** "11 minutes", "1 hour 20 minutes": a time in town in words, as minutes beside metres would read as metres ("11m"). */
export function minutesText(minutes: number): string
{
    const [hours, rest] = [Math.floor(minutes / 60), minutes % 60];
    const count = (amount: number, unit: string): string => `${amount} ${unit}${amount === 1 ? "" : "s"}`;
    return [hours > 0 ? count(hours, "hour") : "", rest > 0 || hours === 0 ? count(rest, "minute") : ""].filter((part) => part !== "").join(" ");
}

/** A point of a place a character has been at, with the key of its map (POS-8). */
export interface BeenAt
{
    point: Point;
    map: string;
}

/**
 * The ways of a town that pass beside places a character has been at (CIT-7, VIEW-2), within 20 m as on arrival (CIT-6), each with those places' points: only
 * a way of the town, every stop inside it; a place outside a built region, or without a point of its own, makes none known.
 */
export function waysBesidePlaces(world: World, places: Page[]): Map<Page, BeenAt[]>
{
    const found = new Map<Page, BeenAt[]>();

    for (const place of new Set(places)) {
        const town = builtRegionOf(world, place);
        const point = town === undefined ? undefined : pointOf(world, place);

        if (town === undefined || point === undefined) {
            continue;
        }

        const map = mapKey(world, place);

        // Only the ways of the town, every stop inside it: a road that leaves it is known as the roads of the world are.
        for (const one of besideWays(townWays(world, map), point).filter((laid) => roadToTown(world, laid.page, town.page) === "way")) {
            found.set(one.page, [...(found.get(one.page) ?? []), { point, map }]);
        }
    }

    return found;
}

/** Whether a stretch of a way, a line between two of its stops, passes within 20 m of a point (CIT-7), its half width more for water. */
export function passesBeside(road: Page, line: Point[], point: Point): boolean
{
    return distanceToLine(point, line) <= besideMetres + waterWidthOf(road) / 2;
}

/** The ways that pass within 20 m of a point, the nearest first. */
function besideWays(laid: LaidWay[], point: Point): LaidWay[]
{
    return laid.map((one) => ({ one, distance: distanceToLine(point, one.way.line) }))
        .filter((found) => found.distance <= besideMetres + found.one.way.water / 2)
        .sort((first, second) => first.distance - second.distance)
        .map((found) => found.one);
}

/** "on the north side of Via Larga", "on the west bank of Fiume", or "on Via Larga" on its line; nothing without a way. */
function sideText(point: Point, laid: { name: string; way: TownWay; } | undefined): string
{
    const nearest = laid === undefined ? undefined : nearestOnLine(point, laid.way.line);

    if (laid === undefined || nearest === undefined) {
        return "";
    }

    if (nearest.distance < 0.5) {
        return `on ${laid.name}`;
    }

    // The side by the eight points of the compass: a street has a north side, not a north-north-east one.
    const degrees = (Math.atan2(point.east - nearest.point.east, point.north - nearest.point.north) * 180) / Math.PI;
    const side = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][((Math.round(degrees / 45) % 8) + 8) % 8];
    return `on the ${side} ${laid.way.water > 0 ? "bank" : "side"} of ${laid.name}`;
}

/** The piece of a way nearest a point, with the way's name. */
function nearestPiece(named: NamedWay, point: Point): { name: string; way: TownWay; } | undefined
{
    const way = [...named.ways].sort((first, second) => distanceToLine(point, first.line) - distanceToLine(point, second.line))[0];
    return way === undefined ? undefined : { name: named.name, way };
}

/**
 * What write says once in a town without water (CIT-1, CIT-3), when a port or a quarter of docks comes into it: how to write the water beside it, and that a
 * place near the water stands on its bank. Once: for the town's first port or docks.
 */
export function waterNotes(before: World, existing: Page | undefined, after: World, page: Page, measures: Measures): string[]
{
    const town = builtRegionOf(after, page);
    const harbour = (world: World, candidate: Page | undefined): boolean =>
        candidate !== undefined && candidate.type === "place" && (comparableText(String(candidate.fields.kind ?? "")) === "port" || comparableText(ownFabric(candidate) ?? "") === "docks");

    if (town === undefined || !harbour(after, page) || harbour(before, existing)) {
        return [];
    }

    const others = after.pages.some((other) => other.path !== page.path && isInside(after, other, town.page) && harbour(after, other));

    if (others || hasWater(after, town)) {
        return [];
    }

    const painted = paintedWaterBy(after, town);

    // The sea painted round the town is a hex of 6 km, never its shore (POS-9): what is missing is the shore.
    if (painted !== undefined) {
        return [`${town.page.name} has no shore on its map, so ${page.name} stands among its houses: ${painted.name} is painted around it, in hexes of 6 km. ${shoreHint(after, town, painted, page.name)}`];
    }

    const example = `write "<the sea>", type place, set position="${lengthText(town.radius + 300, measures)} W of [[${town.page.name}]]", radius=500 m, add environment="biome: water"`;
    return [
        `${town.page.name} has no water on its map, so ${page.name} stands among its houses. If it lies on the sea, a lake or a river, write the water's shore: a region with biome water beside it, such as ${example}; or a way of kind river or canal through it. A place near [[<the water>]] stands on its bank. The open sea beyond is painted on the world map with hexes, as write's description shows.`,
    ];
}

/**
 * Where one stands who is right in a way, with no journey under way (POS-4): on its line, at the point nearest the place they came there from, by the log;
 * else at its first stop with a point; with that stop. Undefined for one not right in a way, or in a way with no stop on a map.
 */
export function wayPoint(root: string, world: World, page: Page): { point: Point; stop: Page; } | undefined
{
    const road = locate(world, page).chain[0];
    const stops = road === undefined || !roadsOf(world).pages.has(road.name)
        ? []
        : stopPages(world, road).flatMap((stop) => {
            const point = placedPosition(world, stop);
            return point === undefined ? [] : [{ stop, point, map: mapKey(world, stop) }];
        });
    const first = stops[0];

    if (road === undefined || first === undefined) {
        return undefined;
    }

    const line = stops.filter((one) => one.map === first.map).map((one) => one.point);
    const came = readLog(root).findLast((entry) => entry.type === "moved" && Array.isArray(entry.data.pages) && entry.data.pages.includes(page.name) && entry.data.to === road.name);
    const left = came === undefined ? undefined : (came.data.from as Record<string, unknown> | undefined)?.[page.name];
    const from = typeof left === "string" ? pagesWithName(world, left)[0] : undefined;
    const fromPoint = from === undefined || mapKey(world, from) !== first.map ? undefined : pointOf(world, from);
    const nearest = fromPoint === undefined || line.length < 2 ? undefined : nearestOnLine(fromPoint, line)?.point;
    return { point: nearest ?? first.point, stop: first.stop };
}

/**
 * How to give a town the shore of a water painted round it (CIT-3, POS-9): a circle of that water beside the town, toward its nearest painted hex, or a region
 * of its own; then a place near it stands on its bank.
 */
export function shoreHint(world: World, town: Region, water: Page, placed: string): string
{
    // A real city has its shore in its file (CIT-11): a place by the water goes at an address or on a street of the waterfront.
    if (realOf(town.page) !== undefined) {
        return `${town.page.name} is a real city, whose shore is in its file: put ${placed} at an address or on a street by the water, `
            + `such as write ${placed}, set position="at <its address>", or position="on <a street of the waterfront>".`;
    }

    // Toward the nearest painted hex but the town's own, which the page draws as land.
    const own = hexOf(town.centre);
    const centres = (paintedOf(water) ?? []).filter((hex) => hex.column !== own.column || hex.row !== own.row).map(hexCentre);
    const nearest = centres.sort((first, second) => distanceBetween(first, town.centre) - distanceBetween(second, town.centre))[0];
    const toward = nearest === undefined ? "W" : directionName(directionTo(town.centre, nearest));
    const position = `${Math.round((town.radius + 300) / 100) / 10} km ${toward} of [[${town.page.name}]]`;
    return `Write its shore beside ${town.page.name}: give ${water.name} a circle there, such as write ${water.name}, set position="${position}", radius=500 m; `
        + `or a region of its own with biome water, such as write "<the shore>", type place, set position="${position}", radius=500 m, add environment="biome: water". `
        + `A place near [[${water.name}]] then stands on its bank.`;
}

/**
 * Whether a town has water (CIT-3): a region of its map whose biome is water and whose circle meets the town's, a river or a canal through it, or in a real
 * city the water of its file near its centre.
 */
function hasWater(world: World, town: Region): boolean
{
    const map = mapKey(world, town.page);
    const regions = regionsOf(world).some((region) => region.page !== town.page && mapKey(world, region.page) === map && biomeOf(world, region.page) === "water" && distanceBetween(region.centre, town.centre) < region.radius + town.radius);
    return regions || realWaterOf(world, town) || townWays(world, map).some((laid) => laid.way.water > 0 && distanceToLine(town.centre, laid.way.line) < town.radius);
}

/** A water painted round a town (POS-9): a place of its map with biome water one of whose hexes meets the town's circle; undefined when none is. */
function paintedWaterBy(world: World, town: Region): Page | undefined
{
    const map = mapKey(world, town.page);
    const reach = town.radius + hexWidth / Math.sqrt(3);
    return paintedRegions(world).find((region) =>
        region.map === map && region.page !== town.page && biomeOf(world, region.page) === "water"
        && (paintedOf(region.page) ?? []).some((hex) => distanceBetween(hexCentre(hex), town.centre) < reach)
    )?.page;
}

/** A place's biome, its own or the nearest around it (ENV-2), in plain letters; undefined without one. */
function biomeOf(world: World, place: Page): string | undefined
{
    const biome = environmentAt(world, place).find(({ entry }) => comparableText(entry.name) === "biome")?.entry.value;
    return biome === undefined ? undefined : comparableText(String(biome));
}

function stopPages(world: World, road: Page): Page[]
{
    return (measuredStops(world, road)?.stops ?? []).flatMap((name) => pagesWithName(world, name).slice(0, 1));
}
