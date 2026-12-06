// Synthetic maps for the real cities' tests (CIT-10): a small writer of vector tiles (MVT 2) and of PMTiles v3 archives, and a fake web that answers byte
// ranges, Protomaps's list of builds and the geocoder. Invented streets around an invented anchor: never a real tile, nor a real place.
import { gzipSync } from "node:zlib";
import { type LatLon, tileId, tilesCovering, toLatLon } from "../src/map/index.ts";

/** A feature to write: its layer, its properties, and its lines or rings in latitude and longitude; `area` for polygons, `holes` for which rings are holes. */
export interface SyntheticFeature
{
    layer: string;
    properties: Record<string, string | number | boolean>;
    area?: boolean;
    holes?: boolean[];
    id?: number;
    parts: LatLon[][];
}

const extent = 4096;

/** The bytes of a vector tile with the features given, in its own units, past its square too, as a tile's margin. */
export function encodeTile(features: SyntheticFeature[], at: { zoom: number; x: number; y: number; }): Uint8Array
{
    const layers = [...new Set(features.map((feature) => feature.layer))];
    return concat(layers.map((name) => message(3, encodeLayer(name, features.filter((feature) => feature.layer === name), at))));
}

/**
 * A PMTiles v3 archive of the tiles given, gzip inside and out; with `leaves`, its root points to a leaf directory, as large archives do; with `metadata`, its JSON. Tiles with the same
 * bytes one after another make one run.
 */
export function encodeArchive(tiles: { zoom: number; x: number; y: number; bytes: Uint8Array; }[], options: { leaves?: boolean; metadata?: Record<string, unknown>; gaps?: boolean; } = {}): Uint8Array
{
    const sorted = tiles.map((tile) => ({ id: tileId(tile.zoom, tile.x, tile.y), bytes: gzipSync(tile.bytes) })).sort((first, second) => first.id - second.id);
    const data: Uint8Array[] = [];
    const entries: { tileId: number; offset: number; length: number; runLength: number; }[] = [];
    let offset = 0;

    for (const tile of sorted) {
        const last = entries[entries.length - 1];

        if (last !== undefined && last.tileId + last.runLength === tile.id && Buffer.compare(Buffer.from(data[data.length - 1]), Buffer.from(tile.bytes)) === 0) {
            last.runLength++;
            continue;
        }

        entries.push({ tileId: tile.id, offset, length: tile.bytes.length, runLength: 1 });
        data.push(tile.bytes);
        offset += tile.bytes.length;

        // A byte between tiles, as an archive whose tiles of one place are apart in the file.
        if (options.gaps === true) {
            data.push(new Uint8Array(1));
            offset++;
        }
    }

    const leaves = options.leaves === true;
    const metadata = options.metadata === undefined ? new Uint8Array() : gzipSync(JSON.stringify(options.metadata));
    const leaf = leaves ? gzipSync(directory(entries)) : new Uint8Array();
    const root = gzipSync(directory(leaves ? [{ tileId: entries[0]?.tileId ?? 0, offset: 0, length: leaf.length, runLength: 0 }] : entries));
    const header = new Uint8Array(127);
    const view = new DataView(header.buffer);
    header.set(new TextEncoder().encode("PMTiles"), 0);
    header[7] = 3;
    const rootOffset = 127;
    const metadataOffset = rootOffset + root.length;
    const leavesOffset = metadataOffset + metadata.length;
    const tilesOffset = leavesOffset + leaf.length;
    view.setBigUint64(8, BigInt(rootOffset), true);
    view.setBigUint64(16, BigInt(root.length), true);
    view.setBigUint64(24, BigInt(metadataOffset), true);
    view.setBigUint64(32, BigInt(metadata.length), true);
    view.setBigUint64(40, BigInt(leavesOffset), true);
    view.setBigUint64(48, BigInt(leaf.length), true);
    view.setBigUint64(56, BigInt(tilesOffset), true);
    view.setBigUint64(64, BigInt(offset), true);
    header[97] = 2;
    header[98] = 2;
    header[99] = 1;
    header[100] = 0;
    header[101] = 15;
    return concat([header, root, metadata, leaf, ...data]);
}

/** The tiles of an area at a zoom holding the features, each feature in every tile of its box, in that tile's units: a feature crossing tiles goes past their squares. */
export function tilesOf(features: SyntheticFeature[], zoom: number): { zoom: number; x: number; y: number; bytes: Uint8Array; }[]
{
    const covered = new Map<string, { zoom: number; x: number; y: number; features: SyntheticFeature[]; }>();

    for (const feature of features) {
        const places = feature.parts.flat();
        const box = { south: Math.min(...places.map((place) => place.lat)), north: Math.max(...places.map((place) => place.lat)), west: Math.min(...places.map((place) => place.lon)), east: Math.max(...places.map((place) => place.lon)) };

        for (const at of tilesCovering(box, zoom)) {
            const key = `${at.x},${at.y}`;
            const tile = covered.get(key) ?? { ...at, features: [] };
            tile.features.push(feature);
            covered.set(key, tile);
        }
    }

    return [...covered.values()].map((tile) => ({ zoom, x: tile.x, y: tile.y, bytes: encodeTile(tile.features, tile) }));
}

/** A line of metres east and north of an anchor as latitude and longitude. */
export function lineAt(anchor: LatLon, points: [number, number][]): LatLon[]
{
    return points.map(([east, north]) => toLatLon(anchor, { east, north }));
}

/** What the fake web was asked: each address, with its Range when it had one, and its User-Agent. */
export interface Asked
{
    url: string;
    range?: string;
    agent?: string;
}

/**
 * A fake download: an archive at Protomaps's latest build and at any address ending in .pmtiles, by ranges; the list of builds; the geocoder's answers by the
 * text searched, an empty list for any other; `failing` addresses answer 502.
 */
export function fakeWeb(
    archive: Uint8Array,
    places: Record<string, unknown[]>,
    failing: string[] = [],
): { download: (url: string, most: number, signal?: AbortSignal, headers?: Record<string, string>) => Promise<Uint8Array>; asked: Asked[]; }
{
    const asked: Asked[] = [];

    const download = async (url: string, most: number, signal?: AbortSignal, headers?: Record<string, string>): Promise<Uint8Array> => {
        asked.push({ url, ...(headers?.Range === undefined ? {} : { range: headers.Range }), ...(headers?.["User-Agent"] === undefined ? {} : { agent: headers["User-Agent"] }) });

        if (signal?.aborted === true) {
            throw new Error(`${url} did not answer (This operation was aborted): check the address, or download it and give the file.`);
        }

        if (failing.some((address) => url.startsWith(address))) {
            throw new Error(`${url} answered 502: check the address, or download it and give the file.`);
        }

        if (url.endsWith("builds.json")) {
            return text(JSON.stringify([{ key: "20260101.pmtiles", uploaded: "2026-01-01T00:00:00Z", version: "4.0.0" }, { key: "20260102.pmtiles", uploaded: "2026-01-02T00:00:00Z", version: "4.1.0" }]));
        }

        if (url.endsWith(".pmtiles")) {
            const [from, to] = (headers?.Range ?? "bytes=0-").replace("bytes=", "").split("-").map(Number);
            return archive.subarray(from, Math.min(archive.length, (to ?? archive.length) + 1, from + most));
        }

        const query = new URL(url).searchParams.get("q") ?? "";
        return text(JSON.stringify(places[query] ?? []));
    };

    return { download, asked };
}

/** A place as the geocoder answers it, at a point in metres from an anchor. */
export function geocoded(
    anchor: LatLon,
    name: string,
    east: number,
    north: number,
    extra: { type?: string; road?: string; number?: string; category?: string; addresstype?: string; address?: Record<string, string>; } = {},
): unknown
{
    const at = toLatLon(anchor, { east, north });
    const address = { ...extra.address, ...(extra.road === undefined ? {} : { road: extra.road }), ...(extra.number === undefined ? {} : { house_number: extra.number }) };
    const more = { ...(extra.category === undefined ? {} : { category: extra.category }), ...(extra.addresstype === undefined ? {} : { addresstype: extra.addresstype }) };
    return { lat: String(at.lat), lon: String(at.lon), name, type: extra.type ?? "pub", ...more, address };
}

function text(value: string): Uint8Array
{
    return new TextEncoder().encode(value);
}

function encodeLayer(name: string, features: SyntheticFeature[], at: { zoom: number; x: number; y: number; }): Uint8Array
{
    const keys: string[] = [];
    const values: (string | number | boolean)[] = [];
    const index = <T>(list: T[], item: T): number => (list.includes(item) ? list.indexOf(item) : list.push(item) - 1);
    const encoded = features.map((feature) => {
        const tags = Object.entries(feature.properties).flatMap(([key, value]) => [index(keys, key), index(values, value)]);
        const geometry = encodeGeometry(feature.parts.map((part) => part.map((place) => tileUnits(place, at))), feature.area === true, feature.holes ?? []);
        return concat([...(feature.id === undefined ? [] : [varintField(1, feature.id)]), message(2, packed(tags)), varintField(3, feature.area === true ? 3 : 2), message(4, packed(geometry))]);
    });
    return concat([
        varintField(15, 2),
        message(1, text(name)),
        ...encoded.map((feature) => message(2, feature)),
        ...keys.map((key) => message(3, text(key))),
        ...values.map((value) => message(4, typeof value === "string" ? message(1, text(value)) : typeof value === "boolean" ? varintField(7, value ? 1 : 0) : varintField(5, value))),
        varintField(5, extent),
    ]);
}

/** A place in a tile's units, whole, past its square when it lies outside. */
function tileUnits(place: LatLon, at: { zoom: number; x: number; y: number; }): [number, number]
{
    const count = 2 ** at.zoom;
    const radians = (place.lat * Math.PI) / 180;
    const worldX = ((place.lon + 180) / 360) * count;
    const worldY = ((1 - Math.log(Math.tan(radians) + 1 / Math.cos(radians)) / Math.PI) / 2) * count;
    return [Math.round((worldX - at.x) * extent), Math.round((worldY - at.y) * extent)];
}

/** The commands of a geometry: a move to each part's first point, lines to the rest; a polygon's rings turned outer (positive area, y down) or holes, and closed. */
function encodeGeometry(parts: [number, number][][], area: boolean, holes: boolean[]): number[]
{
    const commands: number[] = [];
    let [x, y] = [0, 0];

    for (const [at, original] of parts.entries()) {
        const signed = original.reduce((sum, point, index) => sum + point[0] * original[(index + 1) % original.length][1] - original[(index + 1) % original.length][0] * point[1], 0);
        const part = area && (signed < 0) !== (holes[at] === true) ? [...original].reverse() : original;
        const ring = area && part.length > 1 && part[0][0] === part[part.length - 1][0] && part[0][1] === part[part.length - 1][1] ? part.slice(0, -1) : part;

        for (const [index, [px, py]] of ring.entries()) {
            if (index === 0) {
                commands.push((1 & 7) | (1 << 3));
            } else if (index === 1) {
                commands.push((2 & 7) | ((ring.length - 1) << 3));
            }

            commands.push(zigzag(px - x), zigzag(py - y));
            [x, y] = [px, py];
        }

        if (area) {
            commands.push(7 | (1 << 3));
        }
    }

    return commands;
}

function zigzag(value: number): number
{
    return value >= 0 ? value * 2 : -value * 2 - 1;
}

function directory(entries: { tileId: number; offset: number; length: number; runLength: number; }[]): Uint8Array
{
    const numbers = [entries.length];
    let last = 0;

    for (const entry of entries) {
        numbers.push(entry.tileId - last);
        last = entry.tileId;
    }

    numbers.push(...entries.map((entry) => entry.runLength), ...entries.map((entry) => entry.length));
    numbers.push(...entries.map((entry, index) => (index > 0 && entry.offset === entries[index - 1].offset + entries[index - 1].length ? 0 : entry.offset + 1)));
    return concat(numbers.map(varint));
}

function varint(value: number): Uint8Array
{
    const bytes: number[] = [];
    let rest = value;

    while (rest >= 128) {
        bytes.push((rest % 128) | 128);
        rest = Math.floor(rest / 128);
    }

    bytes.push(rest);
    return new Uint8Array(bytes);
}

function varintField(number: number, value: number): Uint8Array
{
    return concat([varint(number * 8), varint(value)]);
}

function message(number: number, bytes: Uint8Array): Uint8Array
{
    return concat([varint(number * 8 + 2), varint(bytes.length), bytes]);
}

function packed(numbers: number[]): Uint8Array
{
    return concat(numbers.map(varint));
}

function concat(parts: Uint8Array[]): Uint8Array
{
    const bytes = new Uint8Array(parts.reduce((sum, part) => sum + part.length, 0));
    let at = 0;

    for (const part of parts) {
        bytes.set(part, at);
        at += part.length;
    }

    return bytes;
}
