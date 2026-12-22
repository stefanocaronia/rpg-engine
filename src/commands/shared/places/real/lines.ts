// A real city as the engine lays it out (CIT-9, CIT-12): its centre, found once; its lines from its file and from its quarters', in metres of its map, the
// region's centre being the city's anchor; the ground a place keeps clear of, by a grid. Outside a real city, nothing.
import { readLength } from "../../../../core/length.ts";
import { comparableText } from "../../../../core/text.ts";
import {
    cutOpen,
    distanceToLine,
    type Extract,
    extractCover,
    insidePolygon,
    type LatLon,
    lineGrid,
    linesNamed,
    type Point,
    type RealFile,
    type RealGround,
    type RealKind,
    type RealLine,
    shoreLines,
    tileSeams,
    toMetres,
    type TownWay,
    waterWidths,
} from "../../../../map/index.ts";
import { isEmptyField, mapKey, type Page, type World } from "../../../../pages/index.ts";
import { builtRegionOf, realOf } from "../world/built.ts";
import { isBuilt, isInside, type Region, regionsOf } from "../world/placed.ts";
import { readRegionFile } from "./file.ts";

/** A real city (CIT-9): its region, the place its `real` names, its file, and its anchor once found: where its metres start. */
export interface RealTown
{
    town: Region;
    real: string;
    file?: RealFile;
    anchor?: LatLon;
}

/** A line of a real city on its map, with the way a place keeps clear of. */
export interface RealWay
{
    line: RealLine;
    way: TownWay;
}

/** A real city's lines on its map, the ground they make, and the credit they carry. */
export interface LaidReal
{
    town: Region;
    anchor: LatLon;
    ways: RealWay[];
    credit: string;
    ground: RealGround;
    rivers: TownWay[];
    lineOf: Map<TownWay, RealLine>;
    /** The shores of its water (CIT-10), as open lines in metres of its map: never a way, nor ground a place keeps clear of. */
    shores: Point[][];
    /** What the lines came from, as the page's version of them reads it. */
    stamp: string;
}

/** The kinds of way, the most important first, as route names them (CIT-12). */
export const streetOrder: RealKind[] = ["avenue", "street", "alley", "stairs"];

// The side of a cell of the grid, in metres.
const gridMetres = 50;

/** The real city a page is in (CIT-9): the town of its chain, when it has `real`; its anchor only when its file found the place it names now. Undefined elsewhere. */
export function realTownOf(world: World, page: Page): RealTown | undefined
{
    const town = builtRegionOf(world, page);
    const real = town === undefined ? undefined : realOf(town.page);

    if (town === undefined || real === undefined) {
        return undefined;
    }

    const file = readRegionFile(world.root, town.page);
    const anchor = file?.real !== undefined && comparableText(file.real) === comparableText(real) ? file.anchor : undefined;
    return { town, real, ...(file === undefined ? {} : { file }), ...(anchor === undefined ? {} : { anchor }) };
}

/**
 * Why a page with `real` is no real city (CIT-9), and what to write on it: in another town, which takes it; no radius or no fabric, which a town needs; no
 * position. Undefined for a real city, or a page without `real`.
 */
export function realCityProblem(world: World, page: Page): { lacks: "town" | "position"; text: string; } | undefined
{
    const town = builtRegionOf(world, page);

    if (realOf(page) === undefined || town?.page === page) {
        return undefined;
    }

    if (town !== undefined) {
        return { lacks: "town", text: `${page.name} is in ${town.page.name}, and only the town that holds its quarters takes real: write real on ${town.page.name}, and take it off ${page.name}.` };
    }

    const lacks = [
        ...(isEmptyField(page.fields.radius) || readLength(page.fields.radius) === undefined ? ['a radius, such as radius="2 km"'] : []),
        ...(isBuilt(world, page) ? [] : ['a fabric in its environment, as add environment="fabric: dense"']),
    ];

    if (lacks.length > 0) {
        return { lacks: "town", text: `${page.name} has real, but only a town, with a radius and a fabric, takes streets from OpenStreetMap: give it ${lacks.join(", and ")}.` };
    }

    return {
        lacks: "position",
        text: `${page.name} has real, but no position, which the engine gives a real city from where OpenStreetMap finds it: write ${page.name} again to try, or give it one, such as position="0 km E, 0 km N".`,
    };
}

/** A point of the Earth as a point of a real city's map. */
export function mapPointOf(real: { town: Region; anchor: LatLon; }, at: LatLon): Point
{
    const metres = toMetres(real.anchor, at);
    return { east: Math.round(real.town.centre.east + metres.east) + 0, north: Math.round(real.town.centre.north + metres.north) + 0 };
}

/** Whether a real city's file has water in its circle (CIT-3): a sea, a lake, a river or a canal, as its shore is there already. False for any other town. */
export function realWaterOf(world: World, town: Region): boolean
{
    const laid = realLaid(world, mapKey(world, town.page)).find((one) => one.town.page === town.page);
    const near = (point: Point): boolean => Math.hypot(point.east - town.centre.east, point.north - town.centre.north) < town.radius;
    return laid !== undefined && (laid.ground.waters.some((water) => water.some(near)) || laid.rivers.some((river) => distanceToLine(town.centre, river.line) < town.radius));
}

/** The real cities of a map, each with its lines laid out: from its file and its quarters', those of its anchor alone, each once. */
export function realLaid(world: World, map: string): LaidReal[]
{
    return realCitiesOf(world).filter((region) => mapKey(world, region.page) === map).flatMap((region) => {
        const real = realTownOf(world, region.page);
        return real?.anchor === undefined ? [] : [laidTown(world, { ...real, anchor: real.anchor })];
    });
}

const cities = new WeakMap<World, Region[]>();

/** The towns of a world with `real`, worked out once for it: only their files change under it. */
export function realCitiesOf(world: World): Region[]
{
    let found = cities.get(world);

    if (found === undefined) {
        found = regionsOf(world).filter((region) => realOf(region.page) !== undefined && builtRegionOf(world, region.page)?.page === region.page);
        cities.set(world, found);
    }

    return found;
}

/** The ways of a real city with a name, by it: a street of many pieces is one (CIT-11); none for a town that is not real, whatever the others of its map have. */
export function realWaysNamed(world: World, town: Page, name: string): RealWay[]
{
    return realLaid(world, mapKey(world, town)).filter((laid) => laid.town.page === town).flatMap((laid) => {
        const named = new Set(linesNamed(laid.ways.map((one) => one.line), name));
        return laid.ways.filter((one) => named.has(one.line) && streetOrder.concat(["river", "canal", "rail"]).includes(one.line.kind));
    });
}

/** The pieces of a real street of the real city a place goes in, by name (CIT-11); none elsewhere. */
export function realStreetOf(world: World, holder: Page | undefined, name: string): TownWay[]
{
    const real = holder === undefined ? undefined : realTownOf(world, holder);
    return real?.anchor === undefined ? [] : realWaysNamed(world, real.town.page, name).map((one) => one.way);
}

/** The real ways with a name within `reach` of a point, the nearest piece of each name first, each name once (CIT-12). */
export function realWaysBeside(world: World, map: string, point: Point, reach: number): { name: string; way: TownWay; distance: number; }[]
{
    const found = realLaid(world, map).flatMap((laid) =>
        laid.ground.near(point, reach).concat(laid.rivers).flatMap((way) => {
            const name = laid.lineOf.get(way)?.name;
            const distance = name === undefined ? Number.POSITIVE_INFINITY : distanceToLine(point, way.line);
            return name === undefined || distance > reach + way.water / 2 ? [] : [{ name, way, distance }];
        })
    ).sort((first, second) => first.distance - second.distance);
    return found.filter((one, index) => found.findIndex((other) => comparableText(other.name) === comparableText(one.name)) === index);
}

/** The lines of extracts, every way's first and the main ways' last, each cut out of the ground of those before it: a street is never there twice. */
function withoutCovered(extracts: Extract[]): RealLine[]
{
    const ordered = [...extracts].sort((first, second) => (first.detail === second.detail ? 0 : first.detail === "all" ? -1 : 1));
    const covers: Point[][] = [];
    return ordered.flatMap((extract) => {
        const own = extract.lines.flatMap((line) => covers.reduce<RealLine[]>((pieces, cover) => pieces.flatMap((piece) => cutOut(piece, cover)), [line]));
        covers.push(extractCover(extract));
        return own;
    });
}

/** A line with what a cover holds cut out: an open one in its pieces outside; an area left out only when the cover holds it all, as it is not cut. */
function cutOut(line: RealLine, cover: Point[]): RealLine[]
{
    if (line.closed) {
        return line.points.every((point) => insidePolygon(point, cover)) ? [] : [line];
    }

    return cutOpen(line.points, cover).map((points) => ({ ...line, points }));
}

const laidCache = new WeakMap<World, Map<string, { files: (RealFile | undefined)[]; laid: LaidReal; }>>();

/** A real city's lines laid out on its map, kept for the world while its files are the same. */
function laidTown(world: World, real: RealTown & { anchor: LatLon; }): LaidReal
{
    const quarters = regionsOf(world).filter((region) => region.page !== real.town.page && isInside(world, region.page, real.town.page));
    const files = [real.file, ...quarters.map((quarter) => readRegionFile(world.root, quarter.page))];
    const key = `${real.town.page.path} ${real.town.centre.east},${real.town.centre.north}`;
    let byTown = laidCache.get(world);

    if (byTown === undefined) {
        byTown = new Map();
        laidCache.set(world, byTown);
    }

    const kept = byTown.get(key);

    if (kept !== undefined && kept.files.length === files.length && kept.files.every((file, index) => file === files[index])) {
        return kept.laid;
    }

    const laid = layLines(real, files);
    byTown.set(key, { files, laid });
    return laid;
}

/**
 * The lines of some files on a city's map, those of the city's anchor alone, each line once: where a quarter has every way of its own (CIT-10), the city's main
 * ways are left out, and a quarter's where a quarter before it has them; the ground they make.
 */
function layLines(real: RealTown & { anchor: LatLon; }, files: (RealFile | undefined)[]): LaidReal
{
    const sameAnchor = (anchor: LatLon): boolean => anchor.lat === real.anchor.lat && anchor.lon === real.anchor.lon;
    const extracts = files.flatMap((file) => (file?.extract !== undefined && sameAnchor(file.extract.anchor) ? [file.extract] : []));
    const seen = new Set<string>();
    const lines = withoutCovered(extracts).filter((line) => {
        const key = `${line.id ?? ""} ${line.points.map((point) => `${point.east},${point.north}`).join(" ")}`;
        const fresh = !seen.has(key);
        seen.add(key);
        return fresh;
    });
    const stamp = extracts.map((extract) => `${extract.build} ${extract.date} ${extract.radius} ${extract.around.east},${extract.around.north}`).join("|");
    const { east, north } = real.town.centre;
    const ways = lines.map((line): RealWay => {
        const points = line.points.map((point) => ({ east: point.east + east, north: point.north + north }));
        return { line: { ...line, points }, way: { line: points, water: line.closed ? 0 : (waterWidths[line.kind] ?? 0) } };
    });
    // Parks and squares are ground like any other; rivers and canals are kept clear of, on either bank (CIT-3).
    const kept = ways.filter((one) => one.line.kind !== "park" && one.line.kind !== "square");
    const rivers = kept.filter((one) => one.way.water > 0).map((one) => one.way);
    const near = lineGrid(kept.filter((one) => one.way.water === 0), (one) => one.way.line, gridMetres);
    const ground: RealGround = {
        near: (point, reach) => near(point, reach).map((one) => one.way),
        waters: ways.filter((one) => one.line.kind === "water" && one.line.closed && one.line.hole !== true).map((one) => one.line.points),
        islands: ways.filter((one) => one.line.kind === "water" && one.line.hole === true).map((one) => one.line.points),
        rivers,
    };
    // The water's sides where tiles or an extract's cover cut it are no shore: those of every extract, as a tile's edge at zoom 13 is one at 15 too.
    const seams = extracts.map(tileSeams);
    const rings = lines.filter((line) => line.kind === "water" && line.closed).map((line) => line.points);
    const shores = shoreLines(rings, { east: seams.flatMap((one) => one.east), north: seams.flatMap((one) => one.north) }, extracts.map(extractCover))
        .map((shore) => shore.map((point) => ({ east: point.east + east, north: point.north + north })));
    const lineOf = new Map(ways.map((one) => [one.way, one.line]));
    return { town: real.town, anchor: real.anchor, ways, credit: extracts[0]?.credit ?? "", ground, rivers, lineOf, shores, stamp };
}
