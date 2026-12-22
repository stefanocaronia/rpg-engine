// What a real city's map holds from OpenStreetMap (CIT-10): its ways with their names and kinds, its squares, water, parks and railways, as lines in whole metres from
// the city's anchor, read from the vector tiles of a PMTiles archive (Protomaps Basemap's layers). Only the layers roads, water and landuse are read: never
// landcover, which is another source's, nor pois, where the parks keep their names. Nodes ways share land on the same metres, so that a route could be worked out over them one day.
import { circlePolygon } from "../cells.ts";
import type { Point } from "../geometry.ts";
import { readTile, type TileFeature, tilesCovering } from "./mvt.ts";
import { cleanName } from "./names.ts";
import { type Archive, openArchive, type RangeReader } from "./pmtiles.ts";
import { type Bounds, boundsAround, type LatLon, toMetres } from "./projection.ts";
import { clipLines } from "./queries.ts";

/** The kinds of a real line: the town's kinds of way (CIT-4), then water, parks, squares, the ground of a square to walk on, and railways. The ways first, the most important first. */
export const realKinds = ["avenue", "street", "alley", "stairs", "river", "canal", "water", "park", "square", "rail"] as const;

export type RealKind = (typeof realKinds)[number];

/** How much of a city an extract holds: every way, or for a large one the main ways alone, with squares, water, parks and railways. */
export type Detail = "all" | "main";

/**
 * The zoom each detail reads: 15, the archive's deepest, with every way; 13 for the main ways, the deepest where trunk, primary, secondary and tertiary
 * roads and the railways keep their names, at a tenth of the bytes of 15 for a city of 5 km.
 */
export const detailZooms: Record<Detail, number> = { all: 15, main: 13 };

/** A line of a real city: its name when it has one, its kind, its points in whole metres from the anchor, and whether it closes on itself, as a park. */
export interface RealLine
{
    id?: number;
    name?: string;
    kind: RealKind;
    points: Point[];
    closed: boolean;
    /** A hole of the area before it of the same feature: an island in a lake, ground. */
    hole?: boolean;
}

/** Where an extract comes from: the archive's source, its build, the version of its schema and the day of its data, empty when the archive does not say. */
export interface Source
{
    source: string;
    build: string;
    schema: string;
    built: string;
}

/** What an extract was asked for: around which point, in metres from the anchor, how far and how much; its source, the box and zoom read, and the day. */
export interface Asked extends Source
{
    anchor: LatLon;
    around: Point;
    radius: number;
    detail: Detail;
    date: string;
}

/** A piece of OpenStreetMap (CIT-10), with its credit, its licence and their link, the box and the zoom of the tiles read. */
export interface Extract extends Asked
{
    credit: string;
    license: string;
    link: string;
    bounds: Bounds;
    zoom: number;
    lines: RealLine[];
}

/** The credit, licence and link every extract carries (ODbL). */
export const osmCredit = { credit: "© OpenStreetMap contributors", license: "ODbL-1.0", link: "https://opendatacommons.org/licenses/odbl/1-0/" };

// The layers read, and only these.
const layers = ["roads", "water", "landuse"];

/** How far past its circle an extract keeps its lines, in metres: what a place by the edge needs to keep clear of. */
export const extractMargin = 50;

/** The ground an extract covers: its circle and the margin, as a polygon in metres from the anchor. */
export function extractCover(extract: { around: Point; radius: number; }): Point[]
{
    return circlePolygon({ centre: extract.around, radius: extract.radius + extractMargin });
}

/**
 * The extract of a circle from an archive read by ranges (CIT-10): the tiles of the circle's box at the detail's zoom, each feature cut to its tile and to the
 * circle with its margin, as lines in whole metres from the anchor. Throws, saying why, when the archive does not read or gives nothing.
 */
export async function readExtract(read: RangeReader, asked: Asked): Promise<Extract>
{
    const archive = await openArchive(read);
    const zoom = Math.min(detailZooms[asked.detail], archive.header.maxZoom);
    const bounds = boundsAround(asked.anchor, asked.around, asked.radius + extractMargin);
    const found: RealLine[] = [];

    const covering = tilesCovering(bounds, zoom);
    const tiles = await archive.tiles(covering);

    for (const [index, at] of covering.entries()) {
        const bytes = tiles[index];
        found.push(...(bytes === undefined ? [] : readTile(bytes, at, layers).flatMap((feature) => linesOfFeature(feature, asked))));
    }

    const lines = clipLines(found, extractCover(asked)).flatMap((line) => {
        const points = wholeMetres(line.points);
        return points.length < (line.closed ? 3 : 2) ? [] : [{ ...line, points }];
    });

    if (lines.length === 0) {
        throw new Error("the archive gave no street there");
    }

    return { ...asked, ...(await describedBy(archive, asked)), ...osmCredit, bounds, zoom, lines };
}

/** The kind of a feature of Protomaps Basemap's layers; undefined for one a real map does not draw, or not at this detail. */
export function kindOfFeature(feature: TileFeature, detail: Detail): RealKind | undefined
{
    const { kind, kind_detail: detailKind, is_tunnel: tunnel } = feature.properties;

    if (feature.layer === "landuse") {
        return !feature.area ? undefined : kind === "park" || kind === "garden" ? "park" : kind === "pedestrian" ? "square" : undefined;
    }

    if (feature.layer === "water") {
        // A river under the streets, in a culvert, is no bank to stand on (the water layer says it as a text, tunnel).
        const under = feature.properties.tunnel;
        return under !== undefined && under !== "" && under !== "no" && under !== false ? undefined : feature.area ? "water" : kind === "river" || kind === "canal" ? kind : undefined;
    }

    if (feature.layer !== "roads" || feature.area || tunnel === true || notThere(feature.properties)) {
        return undefined;
    }

    // The railway proper: no tram nor light rail, which run along the streets and would draw tracks down them.
    if (kind === "rail") {
        return ["rail", "narrow_gauge"].includes(String(detailKind)) ? "rail" : undefined;
    }

    if (detail === "main") {
        return kind === "highway" || kind === "major_road" ? (detailKind === "tertiary" || detailKind === "tertiary_link" ? "street" : "avenue") : undefined;
    }

    return roadKind(String(kind), String(detailKind));
}

/** Whether a way is not there to walk or ride: being built, given up or only planned, by its kind_detail or a property that says so. */
function notThere(properties: TileFeature["properties"]): boolean
{
    const states = ["construction", "proposed", "planned", "disused", "abandoned", "razed", "demolished"];
    const said = (value: unknown): boolean => value !== undefined && value !== null && value !== false && value !== "" && value !== "no";
    return states.includes(String(properties.kind_detail)) || states.some((state) => said(properties[state]) || said(properties[`is_${state}`]));
}

/** A road's kind by Protomaps's kind and kind_detail: highways and major roads avenues, tertiary and minor roads streets, service ways and paths alleys, steps stairs. */
function roadKind(kind: string, detail: string): RealKind | undefined
{
    if (kind === "highway" || kind === "major_road") {
        return detail.startsWith("tertiary") ? "street" : "avenue";
    }

    if (detail === "steps") {
        return "stairs";
    }

    if (["service", "alley", "driveway", "parking_aisle", "footway", "path", "cycleway", "track", "bridleway"].includes(detail)) {
        return "alley";
    }

    // Sidewalks and crossings run beside and across the streets that are there already; corridors are inside buildings.
    if (["sidewalk", "crossing", "corridor"].includes(detail)) {
        return undefined;
    }

    return kind === "minor_road" || detail === "pedestrian" || detail === "living_street" ? "street" : undefined;
}

/** The schema and the day of the data an archive's metadata says, as Protomaps writes them, where the source did not say them already. */
async function describedBy(archive: Archive, asked: Asked): Promise<Pick<Source, "schema" | "built">>
{
    if (asked.schema !== "" && asked.built !== "") {
        return { schema: asked.schema, built: asked.built };
    }

    const metadata = await archive.metadata();
    const day = metadata["planetiler:osm:osmosisreplicationtime"] ?? metadata["planetiler:buildtime"];
    return {
        schema: asked.schema !== "" ? asked.schema : typeof metadata.version === "string" ? metadata.version : "",
        built: asked.built !== "" ? asked.built : typeof day === "string" && /^\d{4}-\d\d-\d\d/.test(day) ? day.slice(0, 10) : "",
    };
}

/** Points to the whole metre, a point repeated one after the other dropped. */
function wholeMetres(points: Point[]): Point[]
{
    const kept: Point[] = [];

    for (const metres of points) {
        const point = { east: Math.round(metres.east) + 0, north: Math.round(metres.north) + 0 };
        const last = kept[kept.length - 1];

        if (last === undefined || last.east !== point.east || last.north !== point.north) {
            kept.push(point);
        }
    }

    return kept;
}

/** A feature's lines in whole metres from the anchor, repeated points dropped. */
function linesOfFeature(feature: TileFeature, asked: Asked): RealLine[]
{
    const kind = kindOfFeature(feature, asked.detail);
    const name = cleanName(feature.properties.name);

    if (kind === undefined) {
        return [];
    }

    const own = { ...(feature.id === undefined ? {} : { id: feature.id }), ...(name === undefined ? {} : { name }), kind };
    return feature.parts.flatMap((part, index) => {
        const points = wholeMetres(part.map((place) => toMetres(asked.anchor, place)));
        return points.length < (feature.area ? 3 : 2) ? [] : [{ ...own, points, closed: feature.area, ...(feature.holes[index] === true ? { hole: true } : {}) }];
    });
}
