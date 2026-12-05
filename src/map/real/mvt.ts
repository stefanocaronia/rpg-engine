// A vector tile (MVT 2) read as a real city needs it (CIT-10): the essentials of protobuf, the layers with their keys and values, the commands of each
// feature's geometry, cut to the tile's own square so that the margin tiles share is never twice; then the tile's points as latitude and longitude.
import type { Point } from "../geometry.ts";
import { readVarint } from "./pmtiles.ts";
import type { LatLon } from "./projection.ts";
import { clipArea, clipOpen } from "./queries.ts";

/** A feature of a tile: its layer, its id when it has one, its properties, and its lines or rings in latitude and longitude, cut to the tile. */
export interface TileFeature
{
    layer: string;
    id?: number;
    properties: Record<string, string | number | boolean>;
    area: boolean;
    parts: LatLon[][];
    /** For an area, which of its parts are holes, an island in a lake; false for every part of a line. */
    holes: boolean[];
}

/** A tile's column and row at a zoom. */
export interface TileAt
{
    zoom: number;
    x: number;
    y: number;
}

/** The features of a tile's layers, those named, each cut to the tile's square; points left out. */
export function readTile(bytes: Uint8Array, at: TileAt, layers: string[]): TileFeature[]
{
    return fieldsOf(bytes).filter((field) => field.number === 3 && field.bytes !== undefined).flatMap((field) => readLayer(field.bytes as Uint8Array, at, layers));
}

/** The tiles that cover a box of latitude and longitude at a zoom, in rows. */
export function tilesCovering(bounds: { south: number; west: number; north: number; east: number; }, zoom: number): TileAt[]
{
    const count = 2 ** zoom;
    const column = (lon: number): number => Math.min(count - 1, Math.max(0, Math.floor(((lon + 180) / 360) * count)));

    const row = (lat: number): number => {
        const radians = (Math.max(-85.0511, Math.min(85.0511, lat)) * Math.PI) / 180;
        return Math.min(count - 1, Math.max(0, Math.floor(((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * count)));
    };

    const [west, east, north, south] = [column(bounds.west), column(bounds.east), row(bounds.north), row(bounds.south)];
    return Array.from({ length: (south - north + 1) * (east - west + 1) }, (_, index) => ({ zoom, x: west + (index % (east - west + 1)), y: north + Math.floor(index / (east - west + 1)) }));
}

/** A point of a tile, in its own units, as latitude and longitude (Web Mercator). */
export function tilePointToLatLon(at: TileAt, extent: number, point: Point): LatLon
{
    const count = 2 ** at.zoom;
    const [worldX, worldY] = [(at.x + point.east / extent) / count, (at.y + point.north / extent) / count];
    return { lat: (Math.atan(Math.sinh(Math.PI * (1 - 2 * worldY))) * 180) / Math.PI, lon: worldX * 360 - 180 };
}

/** A field of a protobuf message: its number, and its value, a number or bytes. */
interface Field
{
    number: number;
    value?: number;
    bytes?: Uint8Array;
}

/** The fields of a protobuf message, in order. */
function fieldsOf(bytes: Uint8Array): Field[]
{
    const reader = { bytes, at: 0 };
    const fields: Field[] = [];

    while (reader.at < bytes.length) {
        const key = readVarint(reader);
        const [number, wire] = [Math.floor(key / 8), key % 8];

        if (wire === 0) {
            fields.push({ number, value: readVarint(reader) });
        } else if (wire === 2) {
            const length = readVarint(reader);
            fields.push({ number, bytes: bytes.subarray(reader.at, reader.at + length) });
            reader.at += length;
        } else if (wire === 1 || wire === 5) {
            const size = wire === 1 ? 8 : 4;
            fields.push({ number, bytes: bytes.subarray(reader.at, reader.at + size) });
            reader.at += size;
        } else {
            throw new Error(`a tile holds a field of a kind protobuf does not have (${wire})`);
        }
    }

    return fields;
}

/** A layer's features, when it is one of those wanted. */
function readLayer(bytes: Uint8Array, at: TileAt, wanted: string[]): TileFeature[]
{
    const fields = fieldsOf(bytes);
    const text = (field: Field): string => new TextDecoder().decode(field.bytes);
    const name = text(fields.find((field) => field.number === 1) ?? { number: 1, bytes: new Uint8Array() });

    if (!wanted.includes(name)) {
        return [];
    }

    const keys = fields.filter((field) => field.number === 3).map(text);
    const values = fields.filter((field) => field.number === 4).map((field) => readValue(field.bytes ?? new Uint8Array()));
    const extent = fields.find((field) => field.number === 5)?.value ?? 4096;
    return fields.filter((field) => field.number === 2).flatMap((field) => {
        const feature = readFeature(field.bytes ?? new Uint8Array(), keys, values, extent);
        // An area's outer rings turn one way, its holes the other (MVT 2: outer positive, with y down).
        const parts = feature.type === 3
            ? feature.parts.filter((ring) => ringArea(ring) !== 0).map((ring) => ({ part: clipArea(ring, tileSquare(extent)), hole: ringArea(ring) < 0 }))
            : feature.parts.flatMap((line) => clipOpen(line, tileSquare(extent))).map((part) => ({ part, hole: false }));
        const kept = feature.type === 1 ? [] : parts.filter(({ part }) => part.length >= (feature.type === 3 ? 3 : 2));
        return kept.length === 0 ? [] : [{
            layer: name,
            ...(feature.id === undefined ? {} : { id: feature.id }),
            properties: feature.properties,
            area: feature.type === 3,
            parts: kept.map(({ part }) => part.map((point) => tilePointToLatLon(at, extent, point))),
            holes: kept.map(({ hole }) => hole),
        }];
    });
}

/** A feature: its id, its type (1 points, 2 lines, 3 polygons), its properties by the layer's keys and values, and its parts in tile units. */
function readFeature(bytes: Uint8Array, keys: string[], values: (string | number | boolean)[], extent: number): { id?: number; type: number; properties: TileFeature["properties"]; parts: Point[][]; }
{
    const fields = fieldsOf(bytes);
    const packed = (number: number): number[] => fields.filter((field) => field.number === number).flatMap((field) => packedVarints(field.bytes ?? new Uint8Array()));
    const tags = packed(2);
    const properties: TileFeature["properties"] = {};

    for (let index = 0; index + 1 < tags.length; index += 2) {
        const [key, value] = [keys[tags[index]], values[tags[index + 1]]];

        if (key !== undefined && value !== undefined) {
            properties[key] = value;
        }
    }

    const id = fields.find((field) => field.number === 1)?.value;
    const type = fields.find((field) => field.number === 3)?.value ?? 0;
    return { ...(id === undefined ? {} : { id }), type, properties, parts: geometryParts(packed(4), extent) };
}

/** The parts of a geometry from its commands: move to, line to, close; each parameter a zigzag difference from the cursor. */
function geometryParts(commands: number[], extent: number): Point[][]
{
    const parts: Point[][] = [];
    let [x, y, index] = [0, 0, 0];

    while (index < commands.length) {
        const [command, count] = [commands[index] & 0x7, Math.floor(commands[index] / 8)];
        index++;

        if (command === 7) {
            const part = parts[parts.length - 1];

            if (part !== undefined && part.length > 0) {
                part.push({ ...part[0] });
            }

            continue;
        }

        for (let step = 0; step < count && index + 1 < commands.length + 1; step++) {
            x += zigzag(commands[index]);
            y += zigzag(commands[index + 1]);
            index += 2;

            if (command === 1) {
                parts.push([]);
            }

            parts[parts.length - 1]?.push({ east: x, north: y });
        }
    }

    // A ring of a polygon closed at its first point; nothing past the tile's own world, as a broken geometry would give.
    return parts.filter((part) => part.every((point) => Math.abs(point.east) <= 16 * extent && Math.abs(point.north) <= 16 * extent));
}

/** A value of a layer: text, a number or a yes or no. */
function readValue(bytes: Uint8Array): string | number | boolean
{
    const field = fieldsOf(bytes)[0];

    if (field === undefined) {
        return "";
    }

    const view = field.bytes === undefined ? undefined : new DataView(field.bytes.buffer, field.bytes.byteOffset, field.bytes.byteLength);
    const readers: Record<number, () => string | number | boolean> = {
        1: () => new TextDecoder().decode(field.bytes),
        2: () => view?.getFloat32(0, true) ?? 0,
        3: () => view?.getFloat64(0, true) ?? 0,
        4: () => field.value ?? 0,
        5: () => field.value ?? 0,
        6: () => zigzag(field.value ?? 0),
        7: () => field.value === 1,
    };
    return readers[field.number]?.() ?? "";
}

function packedVarints(bytes: Uint8Array): number[]
{
    const reader = { bytes, at: 0 };
    const numbers: number[] = [];

    while (reader.at < bytes.length) {
        numbers.push(readVarint(reader));
    }

    return numbers;
}

function zigzag(value: number): number
{
    return value % 2 === 0 ? value / 2 : -(value + 1) / 2;
}

/** A tile's own square in its units, counter-clockwise as the clipping reads it, east and north being the tile's x and y. */
function tileSquare(extent: number): Point[]
{
    return [{ east: 0, north: 0 }, { east: extent, north: 0 }, { east: extent, north: extent }, { east: 0, north: extent }];
}

/** A ring's area by the shoelace in tile units, y down: positive for an outer ring, negative for a hole (MVT 2). */
function ringArea(ring: Point[]): number
{
    return ring.reduce((sum, point, index) => {
        const next = ring[(index + 1) % ring.length];
        return sum + point.east * next.north - next.east * point.north;
    }, 0) / 2;
}
