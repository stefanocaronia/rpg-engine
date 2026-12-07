// A real city's streets as the player character may see them (CIT-12, VIEW-7): only the part inside the cells of the quarters it knows, or the city's circle
// when it has none, with the credit; never what lies beyond. The map gives each real city a version, so that the page asks the lines once, when it changes.
import { comparableText } from "../../core/text.ts";
import { circlePolygon, clipLines, clipOpen, distanceBetween, lineLength, nearestOnLine, type Point } from "../../map/index.ts";
import { locate, mapKey, mapOf, type Page, pagesWithName } from "../../pages/index.ts";
import { knowsPage } from "../shared/characters/knowledge.ts";
import { measuredStops, placedPosition, regionsOf } from "../shared/places/placed.ts";
import { roadsOf } from "../shared/places/roads.ts";
import { quarterCell, realRoadLine } from "../shared/places/town.ts";
import { type LaidReal, realLaid } from "../shared/real/lines.ts";
import { realWalk } from "../shared/real/walk.ts";
import type { PlaceSight } from "./place.ts";

/** A real city on the map: its name, the version of what the character sees of its streets, and their credit. */
export interface RealCityShown
{
    town: string;
    version: string;
    credit: string;
}

/** The streets of a real city the character sees: lines in km east and north of the map's centre, with their kind and name, and the credit. */
export interface StreetsShown
{
    town: string;
    version: string;
    credit: string;
    lines: { kind: string; name?: string; closed: boolean; hole?: true; points: { x: number; y: number; }[]; }[];
}

/** The real cities the character knows, each with the version of what it sees of their streets; none outside real cities. */
export function realCitiesShown(sight: PlaceSight): RealCityShown[]
{
    return knownLaid(sight).map(({ laid, cells, roads }) => ({ town: laid.town.page.name, version: versionOf(laid, cells, roads), credit: creditOf(laid) }));
}

/** The streets of a real city the character knows, by its name, cut to the cells it knows; undefined for any other name. */
export function streetsShown(sight: PlaceSight, town: string): StreetsShown | undefined
{
    const found = knownLaid(sight).find(({ laid }) => laid.town.page.name === town);

    if (found === undefined) {
        return undefined;
    }

    const km = (point: Point): { x: number; y: number; } => ({ x: Math.round(point.east) / 1000, y: Math.round(point.north) / 1000 });
    // A street a known road page is comes with that road, on the map, never twice (CIT-12).
    const own = found.laid.ways.map((one) => one.line).filter((line) => line.name === undefined || !found.roads.has(comparableText(line.name)));
    const lines = found.cells.flatMap((cell) => clipLines(own, cell));
    // The shores cut as open lines: where a cell known ends the water, no shore is drawn along it.
    const shores = found.cells.flatMap((cell) => found.laid.shores.flatMap((shore) => clipOpen(shore, cell)));
    return {
        town,
        version: versionOf(found.laid, found.cells, found.roads),
        credit: creditOf(found.laid),
        lines: [
            ...lines.map((line) => ({ kind: line.kind, ...(line.name === undefined ? {} : { name: line.name }), closed: line.closed, ...(line.hole === true ? { hole: true as const } : {}), points: line.points.map(km) })),
            ...shores.map((points) => ({ kind: "shore", closed: false, points: points.map(km) })),
        ],
    };
}

/**
 * The course of a road page that is a street of a real city (CIT-12): the page is that street, all of it, so its whole real line, cut to the cells the
 * character knows as the other real streets, with the stops it knows named where they stand on it; none when it knows none; undefined for any other road.
 */
export function realRoadCourses(sight: PlaceSight, road: Page): { points: ShownPoint[]; }[] | undefined
{
    const { world, knowledge } = sight;
    const real = realRoadLine(world, road);

    if (real === undefined) {
        return undefined;
    }

    const found = knownLaid(sight).find(({ laid }) => laid.town.page === real.town.page);
    const map = mapKey(world, real.town.page);
    const stops = (measuredStops(world, road)?.stops ?? []).flatMap((name) => {
        const page = pagesWithName(world, name)[0];
        const point = page === undefined || page.system !== undefined || !knowsPage(knowledge, page) || mapKey(world, page) !== map ? undefined : placedPosition(world, page);
        const on = point === undefined ? undefined : nearestOnLine(point, real.line)?.point;
        return on === undefined || page === undefined ? [] : [{ name: page.name, point: on }];
    });
    const root = mapOf(world, real.town.page).root;
    return (found?.cells ?? []).flatMap((cell) => clipOpen(real.line, cell)).map((piece) => ({ points: shownPoints(withStops(piece, stops), root?.name) }));
}

/** A point of the trail: where it is, and the page that gives it. */
export interface TrailStep
{
    at: Point;
    page: Page;
}

/**
 * The trail's way between two of its points in one real city the character knows (CIT-12), made once for the map: the points of the walk along its streets,
 * in km, between the two; undefined outside real cities, where no way joins them, or where the walk leaves the cells known: there the trail goes straight.
 */
export function trailWalks(sight: PlaceSight): (from: TrailStep, to: TrailStep) => { x: number; y: number; }[] | undefined
{
    const { world } = sight;
    const cities = knownLaid(sight);
    const cityOf = (page: Page): KnownLaid | undefined => cities.find(({ laid }) => [page, ...locate(world, page).chain].includes(laid.town.page) && mapKey(world, page) === mapKey(world, laid.town.page));

    return (from, to) => {
        const city = cityOf(from.page);

        if (city === undefined || cityOf(to.page) !== city) {
            return undefined;
        }

        const walk = realWalk(world, city.laid.town.page, from.at, to.at);
        const course = [from.at, ...(walk?.legs.flatMap((leg) => leg.points) ?? []), to.at];

        if (walk === undefined || !withinCells(course, city.cells)) {
            return undefined;
        }

        const km = (point: Point): { x: number; y: number; } => ({ x: Math.round(point.east) / 1000, y: Math.round(point.north) / 1000 });
        const points = course.map(km).filter((point, index, all) => index === 0 || point.x !== all[index - 1].x || point.y !== all[index - 1].y);
        return points.slice(1, -1);
    };
}

/** A point of a road on the map, in km, with the name of the stop there and the km from the point before. */
interface ShownPoint
{
    x: number;
    y: number;
    map?: string;
    name?: string;
    km: number;
}

// How near a line a stop's point is to stand on that piece of it, in metres.
const onPiece = 0.5;

/** A piece of a line with the stops that stand on it added where they are along it, each with its name; a stop on a corner names the corner. */
function withStops(piece: Point[], stops: { name: string; point: Point; }[]): { point: Point; name?: string; }[]
{
    const lengths = piece.map((_, index) => lineLength(piece.slice(0, index + 1)));
    const marks = stops.flatMap((stop) => {
        const on = nearestOnLine(stop.point, piece);
        return on === undefined || on.distance > onPiece ? [] : [{ name: stop.name, point: on.point, along: on.along }];
    });
    const corners: { point: Point; along: number; name?: string; }[] = piece.map((point, index) => ({ point, along: lengths[index] }));

    for (const mark of marks) {
        const corner = corners.find((one) => Math.abs(one.along - mark.along) < onPiece && one.name === undefined);

        if (corner === undefined) {
            corners.push(mark);
        } else {
            corner.name = mark.name;
        }
    }

    return corners.sort((first, second) => first.along - second.along).map(({ point, name }) => ({ point, ...(name === undefined ? {} : { name }) }));
}

/** Points in km of the map, each with the km from the one before. */
function shownPoints(points: { point: Point; name?: string; }[], map: string | undefined): ShownPoint[]
{
    const km = (metres: number): number => Math.round(metres) / 1000;
    return points.map(({ point, name }, index) => ({
        x: km(point.east),
        y: km(point.north),
        ...(map === undefined ? {} : { map }),
        ...(name === undefined ? {} : { name }),
        km: index === 0 ? 0 : km(distanceBetween(points[index - 1].point, point)),
    }));
}

/** A real city the character knows: its lines, the cells of it it knows, the names of the known road pages that are its streets. */
interface KnownLaid
{
    laid: LaidReal;
    cells: Point[][];
    roads: Set<string>;
}

// How much of a walk, in metres, may lie outside the cells known, as their edges round it.
const cellSlack = 1;

/** Whether a line lies within the cells, but for a metre: cut to each, its pieces as long as all of it. */
function withinCells(line: Point[], cells: Point[][]): boolean
{
    const inside = cells.reduce((sum, cell) => sum + clipOpen(line, cell).reduce((pieces, piece) => pieces + lineLength(piece), 0), 0);
    return inside >= lineLength(line) - cellSlack;
}

/**
 * The real cities the character knows with their lines, the cells of each it knows (those of its known quarters, or its circle when it has none), and the
 * names of the known road pages that are its streets.
 */
function knownLaid(sight: PlaceSight): KnownLaid[]
{
    const { world, knowledge } = sight;
    const known = (page: Page): boolean => page.system === undefined && knowsPage(knowledge, page);
    const maps = new Set(world.pages.filter((page) => page.type === "place" && known(page)).map((page) => mapKey(world, page)));
    return [...maps].flatMap((map) => realLaid(world, map)).filter((laid) => known(laid.town.page)).flatMap((laid) => {
        const quarters = regionsOf(world).filter((region) => region.page !== laid.town.page && locate(world, region.page).chain.includes(laid.town.page));
        const cells = quarters.length === 0
            ? [circlePolygon({ centre: laid.town.centre, radius: laid.town.radius })]
            : quarters.filter((quarter) => known(quarter.page)).map((quarter) => quarterCell(world, quarter) ?? []).filter((cell) => cell.length >= 3);
        const roads = [...roadsOf(world).pages.values()].filter((road) => known(road) && realRoadLine(world, road)?.town.page === laid.town.page);
        return cells.length === 0 ? [] : [{ laid, cells, roads: new Set(roads.map((road) => comparableText(road.name))) }];
    });
}

// What the lines sent hold, in the version too: a page open since before they held the shores asks for them again.
const linesShape = "shores";

/** A version of what the character sees: the lines laid, the cells known and the streets its roads give, so that the page asks again only when one changes. */
function versionOf(laid: LaidReal, cells: Point[][], roads: Set<string>): string
{
    const text = `${linesShape} ${laid.stamp} ${cells.map((cell) => cell.map((point) => `${Math.round(point.east)},${Math.round(point.north)}`).join(" ")).join("|")} ${[...roads].sort().join("|")}`;
    let hash = 0;

    for (const character of text) {
        hash = (hash * 31 + (character.codePointAt(0) ?? 0)) >>> 0;
    }

    return hash.toString(36);
}

function creditOf(laid: LaidReal): string
{
    return laid.credit === "" ? "© OpenStreetMap contributors" : laid.credit;
}
