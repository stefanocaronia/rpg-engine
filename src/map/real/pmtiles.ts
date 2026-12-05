// A PMTiles v3 archive read by byte ranges (CIT-10): its header of 127 bytes, its directories of entries (variable-length numbers, compressed), the number of a
// tile on the Hilbert curve, the search in the root directory and in the leaves, runs of one tile. Who reads the ranges is given: the web or a file of the disk.
import { brotliDecompressSync, gunzipSync } from "node:zlib";
import { largestRange } from "../../core/download.ts";

/** Reads `length` bytes of an archive from `offset`. */
export type RangeReader = (offset: number, length: number) => Promise<Uint8Array>;

/** What the header of an archive says: where its parts are, how they are compressed, its zooms. */
export interface ArchiveHeader
{
    rootOffset: number;
    rootLength: number;
    metadataOffset: number;
    metadataLength: number;
    leavesOffset: number;
    tilesOffset: number;
    internalCompression: number;
    tileCompression: number;
    tileType: number;
    minZoom: number;
    maxZoom: number;
}

/** An entry of a directory: a run of tiles from `tileId`, or with a run of 0, a leaf directory. */
interface Entry
{
    tileId: number;
    offset: number;
    length: number;
    runLength: number;
}

// How much the first request reads: the header and, as the format advises, the root directory.
const firstRead = 16384;

// The deepest a tile is found, leaves of leaves.
const deepest = 4;

// The most a part of an archive may weigh once decompressed: what a web or a file gives is never taken at its word.
const largestInflated = 32 * 1024 * 1024;

// The most bytes a varint takes, as protobuf writes a 64-bit number.
const longestVarint = 10;

// How many requests go at a time.
const together = 6;

/**
 * An archive opened: its header; the tile at a zoom and a column and row, its bytes decompressed, undefined where the archive has none; its metadata, the
 * object its JSON holds, empty when it holds none or does not read.
 */
export interface Archive
{
    header: ArchiveHeader;
    tile(zoom: number, x: number, y: number): Promise<Uint8Array | undefined>;
    /** Many tiles, in their order: read six requests at a time, the tiles next to each other in the file in one request. */
    tiles(wanted: { zoom: number; x: number; y: number; }[]): Promise<(Uint8Array | undefined)[]>;
    metadata(): Promise<Record<string, unknown>>;
}

/** Opens an archive by its first bytes; throws, saying why, when it is not PMTiles v3, or holds no vector tiles. */
export async function openArchive(given: RangeReader): Promise<Archive>
{
    const read = bounded(given);
    const first = await read(0, firstRead);
    const header = readHeader(first);
    const leaves = new Map<number, Promise<Entry[]>>();
    const root = readDirectory(decompress(slice(first, header.rootOffset, header.rootLength) ?? (await read(header.rootOffset, header.rootLength)), header.internalCompression));

    // Where a tile is in the archive, its run's entry; undefined where it has none. A leaf is read once, however many tiles ask for it at a time.
    const entryOf = async (zoom: number, x: number, y: number): Promise<Entry | undefined> => {
        const wanted = tileId(zoom, x, y);
        let entries = root;

        for (let depth = 0; depth < deepest; depth++) {
            const entry = findEntry(entries, wanted);

            if (entry === undefined || entry.runLength > 0) {
                return entry;
            }

            const offset = header.leavesOffset + entry.offset;
            const leaf = leaves.get(offset) ?? read(offset, entry.length).then((bytes) => readDirectory(decompress(bytes, header.internalCompression)));
            leaves.set(offset, leaf);
            entries = await leaf;
        }

        return undefined;
    };

    return {
        header,
        async tile(zoom, x, y)
        {
            const entry = await entryOf(zoom, x, y);
            return entry === undefined ? undefined : decompress(await read(header.tilesOffset + entry.offset, entry.length), header.tileCompression);
        },
        async tiles(wanted)
        {
            const entries = await inGroups(wanted, together, (at) => entryOf(at.zoom, at.x, at.y));
            const ranges = joinedRanges(entries.filter((entry) => entry !== undefined));
            const bodies = await inGroups(ranges, together, (range) => read(header.tilesOffset + range.offset, range.length));
            return entries.map((entry) => {
                const index = entry === undefined ? -1 : ranges.findIndex((range) => range.offset <= entry.offset && entry.offset + entry.length <= range.offset + range.length);
                const range = ranges[index];
                return entry === undefined || range === undefined
                    ? undefined
                    : decompress(bodies[index].subarray(entry.offset - range.offset, entry.offset - range.offset + entry.length), header.tileCompression);
            });
        },
        async metadata()
        {
            if (header.metadataLength === 0) {
                return {};
            }

            try {
                const bytes = slice(first, header.metadataOffset, header.metadataLength) ?? (await read(header.metadataOffset, header.metadataLength));
                const value: unknown = JSON.parse(new TextDecoder().decode(decompress(bytes, header.internalCompression)));
                return typeof value === "object" && value !== null && !Array.isArray(value) ? (value as Record<string, unknown>) : {};
            } catch {
                // Metadata that does not come or does not read only leaves the extract without the build's date and schema.
                return {};
            }
        },
    };
}

/** The header of an archive, from its first 127 bytes or more. */
export function readHeader(bytes: Uint8Array): ArchiveHeader
{
    const text = new TextDecoder().decode(bytes.subarray(0, 7));

    if (bytes.length < 127 || text !== "PMTiles" || bytes[7] !== 3) {
        throw new Error("it is not a PMTiles archive of version 3");
    }

    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    const number = (at: number): number => Number(view.getBigUint64(at, true));
    const header = {
        rootOffset: number(8),
        rootLength: number(16),
        metadataOffset: number(24),
        metadataLength: number(32),
        leavesOffset: number(40),
        tilesOffset: number(56),
        internalCompression: bytes[97],
        tileCompression: bytes[98],
        tileType: bytes[99],
        minZoom: bytes[100],
        maxZoom: bytes[101],
    };

    if (header.tileType !== 1) {
        throw new Error("the archive holds no vector tiles");
    }

    return header;
}

/** The number of a tile in an archive (PMTiles v3): the tiles of the lower zooms, then its place on the Hilbert curve of its zoom. */
export function tileId(zoom: number, x: number, y: number): number
{
    let before = 0;

    for (let level = 0; level < zoom; level++) {
        before += 4 ** level;
    }

    let [column, row, along] = [x, y, 0];

    for (let side = 2 ** (zoom - 1); side >= 1; side /= 2) {
        const right = (column & side) > 0 ? 1 : 0;
        const down = (row & side) > 0 ? 1 : 0;
        along += side * side * ((3 * right) ^ down);

        // The quadrant turned, as the curve goes through it.
        if (down === 0) {
            if (right === 1) {
                [column, row] = [side - 1 - column, side - 1 - row];
            }

            [column, row] = [row, column];
        }
    }

    return before + along;
}

/** The entries of a directory, decompressed: their count, then the tile numbers by difference, the runs, the lengths and the offsets, each a list of varints. */
export function readDirectory(bytes: Uint8Array): Entry[]
{
    const reader = { bytes, at: 0 };
    const count = readVarint(reader);

    // Each entry takes four varints of a byte at least: a count past what is left is a broken or hostile directory, refused before anything is made of it.
    if (count * 4 > bytes.length - reader.at) {
        throw new Error("a directory of the archive claims more entries than it holds");
    }

    const entries: Entry[] = Array.from({ length: count }, () => ({ tileId: 0, offset: 0, length: 0, runLength: 0 }));
    let last = 0;

    for (const entry of entries) {
        last += readVarint(reader);
        entry.tileId = last;
    }

    for (const entry of entries) {
        entry.runLength = readVarint(reader);
    }

    for (const entry of entries) {
        entry.length = readVarint(reader);
    }

    for (const [index, entry] of entries.entries()) {
        const value = readVarint(reader);
        // 0 after the first: right after the entry before.
        entry.offset = value === 0 && index > 0 ? entries[index - 1].offset + entries[index - 1].length : value - 1;
    }

    return entries;
}

/** A variable-length number, as protobuf writes it, read from where the reader is; it moves the reader past it. */
export function readVarint(reader: { bytes: Uint8Array; at: number; }): number
{
    let [value, scale] = [0, 1];

    for (let taken = 0;; taken++) {
        if (taken === longestVarint) {
            throw new Error("a number of the data is longer than ten bytes");
        }

        const byte = reader.bytes[reader.at++];

        if (byte === undefined) {
            throw new Error("a number runs past the end of the data");
        }

        value += (byte & 0x7f) * scale;
        scale *= 128;

        if (byte < 0x80) {
            return value;
        }
    }
}

/** The entry that holds a tile: the last whose number is not past it, when its run covers it, or a leaf directory that may. */
function findEntry(entries: Entry[], wanted: number): Entry | undefined
{
    let [low, high] = [0, entries.length - 1];

    while (low <= high) {
        const middle = (low + high) >> 1;
        const difference = wanted - entries[middle].tileId;

        if (difference === 0) {
            return entries[middle];
        }

        [low, high] = difference > 0 ? [middle + 1, high] : [low, middle - 1];
    }

    const before = entries[high];
    return before !== undefined && (before.runLength === 0 || wanted - before.tileId < before.runLength) ? before : undefined;
}

/**
 * The ranges that hold some tiles' entries, each once: those next to each other in the file joined into one, as long as it stays within what a request may
 * weigh. In the order of the file.
 */
function joinedRanges(entries: Entry[]): { offset: number; length: number; }[]
{
    const ordered = [...new Map(entries.map((entry) => [entry.offset, entry])).values()].sort((first, second) => first.offset - second.offset);
    const ranges: { offset: number; length: number; }[] = [];

    for (const entry of ordered) {
        const last = ranges[ranges.length - 1];

        if (last !== undefined && last.offset + last.length === entry.offset && last.length + entry.length <= largestRange) {
            last.length += entry.length;
        } else if (last === undefined || entry.offset + entry.length > last.offset + last.length) {
            ranges.push({ offset: entry.offset, length: entry.length });
        }
    }

    return ranges;
}

/** The work on each item, `size` at a time, the results in the items' order; the first failure stops the items not yet begun and is thrown. */
async function inGroups<Item, Result>(items: Item[], size: number, work: (item: Item) => Promise<Result>): Promise<Result[]>
{
    const results: Result[] = [];
    let next = 0;
    let failed = false;

    const worker = async (): Promise<void> => {
        while (!failed && next < items.length) {
            const index = next++;

            try {
                results[index] = await work(items[index]);
            } catch (error) {
                failed = true;
                throw error;
            }
        }
    };

    await Promise.all(Array.from({ length: Math.min(size, items.length) }, worker));
    return results;
}

/** Bytes decompressed by the archive's kind of compression: 1 none, 2 gzip, 3 brotli. */
function decompress(bytes: Uint8Array, compression: number): Uint8Array
{
    if (compression > 3) {
        throw new Error(`the archive is compressed in a way the engine does not read (${compression})`);
    }

    try {
        return compression === 2
            ? new Uint8Array(gunzipSync(bytes, { maxOutputLength: largestInflated }))
            : compression === 3
            ? new Uint8Array(brotliDecompressSync(bytes, { maxOutputLength: largestInflated }))
            : bytes;
    } catch (error) {
        throw new Error(error instanceof RangeError ? `a part of the archive grows past ${largestInflated / 1024 / 1024} MB once decompressed` : "a part of the archive does not decompress");
    }
}

/** A reader that never asks more than a range may weigh, whatever the archive says, nor takes more than it asked. */
function bounded(read: RangeReader): RangeReader
{
    return async (offset, length) => {
        if (!Number.isSafeInteger(offset) || !Number.isSafeInteger(length) || offset < 0 || length < 0 || length > largestRange) {
            throw new Error(`the archive asks to read ${Math.round(length / 1024)} KB at ${offset}, past what a part of it may weigh`);
        }

        const bytes = await read(offset, length);
        return bytes.length > length ? bytes.subarray(0, length) : bytes;
    };
}

/** A part of bytes already read, or undefined when they do not hold it all. */
function slice(bytes: Uint8Array, offset: number, length: number): Uint8Array | undefined
{
    return offset + length <= bytes.length ? bytes.subarray(offset, offset + length) : undefined;
}
