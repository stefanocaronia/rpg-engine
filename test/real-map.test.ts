// A real city's map as data (MECCANICHE, CIT-9, CIT-10, CIT-11, CIT-12): the projection, the PMTiles archive and its vector tiles, the extract, its file, the
// geocoder's address and answer, and the questions asked of the lines. Synthetic tiles only, around an anchor in the open sea, with invented names.
import * as fc from "fast-check";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { largestRange } from "../src/core/download.ts";
import { fileRange } from "../src/core/files.ts";
import {
    boundsAround,
    centreOf,
    clipLines,
    detailZooms,
    insideArea,
    isStreetKind,
    joinLines,
    kindOfFeature,
    kindText,
    latestBuild,
    type LatLon,
    levelText,
    linesNamed,
    linesNear,
    openArchive,
    type RangeReader,
    readDirectory,
    readExtract,
    readHeader,
    readRealFile,
    readSearch,
    readTile,
    readVarint,
    realFileText,
    type RealLine,
    searchAddress,
    type TileFeature,
    tileId,
    tilesCovering,
    toLatLon,
    toMetres,
} from "../src/map/index.ts";
import { encodeArchive, encodeTile, lineAt, type SyntheticFeature, tilesOf } from "./real-tiles.ts";
import { makeTempFolder, removeFolder } from "./support.ts";

// Open sea in the Pacific: no real place.
const anchor: LatLon = { lat: 10.5, lon: -140.25 };
const source = { source: "test", build: "test.pmtiles", schema: "", built: "" };

function reader(bytes: Uint8Array): RangeReader & { reads: number; }
{
    const read = Object.assign(async (offset: number, length: number) => {
        read.reads++;
        return bytes.subarray(offset, offset + length);
    }, { reads: 0 });
    return read;
}

function road(name: string | undefined, kind: string, detail: string, points: [number, number][], extra: Record<string, string | boolean> = {}): SyntheticFeature
{
    return { layer: "roads", properties: { kind, kind_detail: detail, ...(name === undefined ? {} : { name }), ...extra }, parts: [lineAt(anchor, points)] };
}

function square(layer: string, kind: string, east: number, north: number, side: number, name?: string): SyntheticFeature
{
    const ring: [number, number][] = [[east, north], [east + side, north], [east + side, north + side], [east, north + side], [east, north]];
    return { layer, area: true, properties: { kind, ...(name === undefined ? {} : { name }) }, parts: [lineAt(anchor, ring)] };
}

/** The east, in metres from the anchor, where the anchor's tile of zoom 15 meets the one west of it. */
function tileBorderEast(): number
{
    const at = tilesCovering(boundsAround(anchor, { east: 0, north: 0 }, 1), 15)[0];
    return toMetres(anchor, { lat: anchor.lat, lon: (at.x / 2 ** 15) * 360 - 180 }).east;
}

describe("the projection (CIT-9)", () => {
    it("CIT-9: metres and degrees go back and forth to a millimetre, anywhere a city may be", async () => {
        await fc.assert(fc.property(
            fc.double({ min: -70, max: 70, noNaN: true }),
            fc.double({ min: -179, max: 179, noNaN: true }),
            fc.double({ min: -20000, max: 20000, noNaN: true }),
            fc.double({ min: -20000, max: 20000, noNaN: true }),
            (lat, lon, east, north) => {
                const back = toMetres({ lat, lon }, toLatLon({ lat, lon }, { east, north }));
                return Math.abs(back.east - east) < 0.001 && Math.abs(back.north - north) < 0.001;
            },
        ));
    });

    it("CIT-9: a degree of latitude is some 111 km north, a degree of longitude shrinks with the latitude's cosine", () => {
        expect(toMetres(anchor, { lat: anchor.lat + 1, lon: anchor.lon }).north).toBeCloseTo(111195, 0);
        expect(toMetres({ lat: 60, lon: 0 }, { lat: 60, lon: 1 }).east).toBeCloseTo(111195 / 2, 0);
    });
});

describe("the archive (CIT-10)", () => {
    it("CIT-10: the number of a tile follows the Hilbert curve of PMTiles v3, every tile of a zoom once", () => {
        expect([tileId(0, 0, 0), tileId(1, 0, 0), tileId(1, 0, 1), tileId(1, 1, 1), tileId(1, 1, 0), tileId(2, 0, 0)]).toEqual([0, 1, 2, 3, 4, 5]);

        for (const zoom of [2, 3, 5]) {
            const ids = new Set<number>();

            for (let x = 0; x < 2 ** zoom; x++) {
                for (let y = 0; y < 2 ** zoom; y++) {
                    ids.add(tileId(zoom, x, y));
                }
            }

            const first = tileId(zoom, 0, 0);
            expect(ids.size).toBe(4 ** zoom);
            expect(Math.min(...ids)).toBe(first);
            expect(Math.max(...ids)).toBe(first + 4 ** zoom - 1);
        }
    });

    it("CIT-10: an archive gives its tiles by ranges, from the root or from a leaf directory, a run of equal tiles from one entry, none where it has none", async () => {
        const tile = (x: number, text: string): { zoom: number; x: number; y: number; bytes: Uint8Array; } => ({ zoom: 15, x, y: 100, bytes: new TextEncoder().encode(text) });

        for (const leaves of [false, true]) {
            const bytes = encodeArchive([tile(10, "a"), tile(11, "b"), tile(12, "b")], { leaves });
            const archive = await openArchive(reader(bytes));

            const read = async (x: number): Promise<string | undefined> => {
                const found = await archive.tile(15, x, 100);
                return found === undefined ? undefined : new TextDecoder().decode(found);
            };

            expect(await read(10)).toBe("a");
            expect(await read(11)).toBe("b");
            expect(await read(9)).toBeUndefined();
            expect(await read(13)).toBeUndefined();
            expect(archive.header.maxZoom).toBe(15);
        }
    });

    it("CIT-10: many tiles are read six requests at a time, those next to each other in the file in one request, each as when read alone", async () => {
        // Forty tiles in two runs of the file, apart: two requests in all; the tiles of a run of one entry once.
        const tile = (x: number, y: number): { zoom: number; x: number; y: number; bytes: Uint8Array; } => ({ zoom: 15, x, y, bytes: new TextEncoder().encode(`tile ${x} ${y}`) });
        const near = Array.from({ length: 20 }, (_, index) => tile(100 + (index % 5), 200 + Math.floor(index / 5)));
        const far = Array.from({ length: 20 }, (_, index) => tile(3000 + (index % 5), 4000 + Math.floor(index / 5)));
        const bytes = encodeArchive([...near, ...far]);
        const asked: number[] = [];
        let flying = 0;
        let most = 0;

        const slow: RangeReader = async (offset, length) => {
            asked.push(offset);
            flying++;
            most = Math.max(most, flying);
            await new Promise((done) => setTimeout(done, 1));
            flying--;
            return bytes.subarray(offset, offset + length);
        };

        const archive = await openArchive(slow);
        const before = asked.length;
        const wanted = [...near, ...far, tile(9, 9)];
        const read = await archive.tiles(wanted);
        expect(read.map((one) => (one === undefined ? undefined : new TextDecoder().decode(one)))).toEqual([...near, ...far].map((one) => `tile ${one.x} ${one.y}`).concat([undefined as unknown as string]));
        expect(asked.length - before).toBeLessThanOrEqual(2);
        expect(most).toBeLessThanOrEqual(6);
        // Apart in the file, many ranges: still six at a time at most.
        const spread = encodeArchive(Array.from({ length: 30 }, (_, index) => tile(index * 97, index * 89)), { gaps: true });
        const spreadArchive = await openArchive(async (offset, length) => {
            flying++;
            most = Math.max(most, flying);
            await new Promise((done) => setTimeout(done, 1));
            flying--;
            return spread.subarray(offset, offset + length);
        });
        most = 0;
        expect((await spreadArchive.tiles(Array.from({ length: 30 }, (_, index) => tile(index * 97, index * 89)))).every((one) => one !== undefined)).toBe(true);
        expect(most).toBeLessThanOrEqual(6);
        expect(most).toBeGreaterThan(1);
    });

    it("CIT-10: a request of many that fails makes the whole read fail, with its reason", async () => {
        const tile = (x: number): { zoom: number; x: number; y: number; bytes: Uint8Array; } => ({ zoom: 15, x: x * 50, y: x * 31, bytes: new TextEncoder().encode(`t${x}`) });
        const tiles = Array.from({ length: 12 }, (_, index) => tile(index));
        const bytes = encodeArchive(tiles, { gaps: true });
        let calls = 0;
        const archive = await openArchive(async (offset, length) => {
            calls++;

            if (calls === 4) {
                throw new Error("answered 502");
            }

            return bytes.subarray(offset, offset + length);
        });
        await expect(archive.tiles(tiles)).rejects.toThrow("answered 502");
    });

    it("CIT-10: what is not PMTiles v3 of vector tiles is refused, saying why; metadata that does not read is as none", async () => {
        expect(() => readHeader(new TextEncoder().encode("<html>not found</html>".padEnd(200)))).toThrow("it is not a PMTiles archive of version 3");
        const raster = encodeArchive([]);
        raster[99] = 2;
        expect(() => readHeader(raster)).toThrow("the archive holds no vector tiles");
        const broken = encodeArchive([], { metadata: { version: "4.1.0" } });
        broken[broken.length - 1] ^= 0xff;
        expect(await (await openArchive(reader(broken))).metadata()).toEqual({});
    });

    it("CIT-10: a tile's features come with their properties, cut to the tile's square, only from the layers asked", () => {
        const at = tilesCovering(boundsAround(anchor, { east: 0, north: 0 }, 1), 15)[0];
        const border = tileBorderEast();
        const street = road("Via Prima", "minor_road", "residential", [[border - 300, 0], [border + 300, 0]], { oneway: true });
        const cover = square("landcover", "forest", border - 200, 50, 100);
        const features = readTile(encodeTile([street, cover], at), at, ["roads"]);
        expect(features).toHaveLength(1);
        expect(features[0]).toMatchObject({ layer: "roads", area: false, properties: { name: "Via Prima", kind: "minor_road", oneway: true } });
        const ends = features[0].parts[0].map((place) => toMetres(anchor, place).east);
        expect(Math.min(...ends)).toBeCloseTo(border, -1);
        expect(Math.max(...ends)).toBeCloseTo(border + 300, -1);
    });
});

describe("the extract (CIT-10)", () => {
    const border = tileBorderEast();
    const city: SyntheticFeature[] = [
        road("Corso Grande", "major_road", "primary", [[-900, 20], [border, 20], [900, 20]]),
        road("Via Prima", "minor_road", "residential", [[0, -500], [0, 500]]),
        road("Scala Ripida", "path", "steps", [[200, 100], [200, 160]]),
        road(undefined, "path", "sidewalk", [[-50, 30], [50, 30]]),
        road("Galleria", "major_road", "secondary", [[-300, -300], [300, -300]], { is_tunnel: true }),
        road("Linea Uno", "rail", "rail", [[-900, -600], [900, -600]]),
        { layer: "water", properties: { kind: "river", name: "Fiume Lento" }, parts: [lineAt(anchor, [[-400, -900], [-400, 900]])] },
        square("water", "water", 300, 300, 120, "Lago Piccolo"),
        square("landuse", "park", -250, 250, 150),
        square("landuse", "residential", 500, -400, 200),
        square("landcover", "forest", 600, 600, 100),
        { layer: "pois", properties: { kind: "park", name: "Giardino Nascosto" }, parts: [lineAt(anchor, [[-200, 300], [-199, 300]])] },
    ];
    const asked = { ...source, anchor, around: { east: 0, north: 0 }, radius: 1000, detail: "all" as const, date: "2026-12-05" };

    it("CIT-10: every way of the circle in whole metres, a street across two tiles in its two pieces meeting at the border, with credit, licence, box and zoom", async () => {
        const extract = await readExtract(reader(encodeArchive(tilesOf(city, 15))), asked);
        const named = (name: string): RealLine[] => extract.lines.filter((line) => line.name === name);
        expect(extract).toMatchObject({ credit: "© OpenStreetMap contributors", license: "ODbL-1.0", link: "https://opendatacommons.org/licenses/odbl/1-0/", zoom: 15, date: "2026-12-05" });
        expect(named("Corso Grande").length).toBeGreaterThanOrEqual(2);
        expect(named("Corso Grande").every((line) => line.kind === "avenue")).toBe(true);
        const ends = named("Corso Grande").flatMap((line) => [line.points[0].east, line.points[line.points.length - 1].east]);
        expect(ends.filter((east) => Math.abs(east - border) <= 1).length).toBeGreaterThanOrEqual(2);
        expect(named("Via Prima")[0].kind).toBe("street");
        expect(named("Scala Ripida")[0].kind).toBe("stairs");
        expect(named("Linea Uno")[0].kind).toBe("rail");
        expect(named("Fiume Lento")[0].kind).toBe("river");
        expect(named("Lago Piccolo")[0]).toMatchObject({ kind: "water", closed: true });
        // An area across two tiles stays in its two pieces, each cut to its tile.
        expect(extract.lines.filter((line) => line.kind === "park")).toHaveLength(2);
        expect(extract.lines.every((line) => line.points.every((point) => Number.isInteger(point.east) && Number.isInteger(point.north)))).toBe(true);
    });

    it("CIT-10: never landcover nor pois, nor tunnels, sidewalks or land that is not a park", async () => {
        const extract = await readExtract(reader(encodeArchive(tilesOf(city, 15))), asked);
        const names = extract.lines.map((line) => line.name);
        expect(names).not.toContain("Galleria");
        expect(names).not.toContain("Giardino Nascosto");
        expect(extract.lines).toHaveLength(new Set(extract.lines).size);
        expect(extract.lines.filter((line) => line.name === undefined).map((line) => line.kind)).toEqual(expect.not.arrayContaining(["street", "alley"]));
        expect([...new Set(extract.lines.filter((line) => line.closed).map((line) => line.kind))].sort()).toEqual(["park", "water"]);
    });

    it("CIT-10: the main ways of a large city at zoom 13, minor roads and paths left out, rail and water kept", async () => {
        expect(detailZooms).toEqual({ all: 15, main: 13 });
        const extract = await readExtract(reader(encodeArchive(tilesOf(city, 13))), { ...asked, detail: "main" });
        const names = new Set(extract.lines.map((line) => line.name));
        expect(extract.zoom).toBe(13);
        expect([...names].sort()).toEqual(["Corso Grande", "Fiume Lento", "Lago Piccolo", "Linea Uno", undefined].sort());
    });

    it("CIT-10: the archive's metadata gives the schema and the day of its data where the source did not; an archive with nothing there is a failure", async () => {
        const metadata = { "version": "4.1.0", "planetiler:osm:osmosisreplicationtime": "2026-03-01T00:00:00Z" };
        const extract = await readExtract(reader(encodeArchive(tilesOf(city, 15), { metadata })), asked);
        expect(extract).toMatchObject({ schema: "4.1.0", built: "2026-03-01" });
        const said = await readExtract(reader(encodeArchive(tilesOf(city, 15), { metadata })), { ...asked, schema: "4.0.0", built: "2026-01-02" });
        expect(said).toMatchObject({ schema: "4.0.0", built: "2026-01-02" });
        await expect(readExtract(reader(encodeArchive([])), asked)).rejects.toThrow("the archive gave no street there");
    });

    it("CIT-10: the kinds of Protomaps's ways, as the town's (CIT-4)", () => {
        const feature = (layer: string, kind: string, detail: string, area = false): TileFeature => ({ layer, area, properties: { kind, kind_detail: detail }, parts: [], holes: [] });
        const cases: [TileFeature, string | undefined][] = [
            [feature("roads", "highway", "motorway"), "avenue"],
            [feature("roads", "major_road", "tertiary"), "street"],
            [feature("roads", "minor_road", "residential"), "street"],
            [feature("roads", "path", "pedestrian"), "street"],
            [feature("roads", "minor_road", "service"), "alley"],
            [feature("roads", "path", "footway"), "alley"],
            [feature("roads", "path", "steps"), "stairs"],
            [feature("roads", "path", "crossing"), undefined],
            [feature("roads", "rail", "subway"), undefined],
            [feature("roads", "minor_road", "residential", true), undefined],
            [feature("water", "canal", ""), "canal"],
            [{ ...feature("water", "river", ""), properties: { kind: "river", tunnel: "culvert" } }, undefined],
            [feature("water", "ocean", "", true), "water"],
            [feature("landuse", "garden", "", true), "park"],
            [feature("landuse", "industrial", "", true), undefined],
            // A square's ground, as OpenStreetMap maps it; its name is on the way across it, among the roads.
            [feature("landuse", "pedestrian", "", true), "square"],
            [feature("landuse", "pedestrian", "", false), undefined],
        ];

        for (const [one, kind] of cases) {
            expect(kindOfFeature(one, "all"), JSON.stringify(one.properties)).toBe(kind);
        }

        expect(kindOfFeature(feature("roads", "minor_road", "residential"), "main")).toBeUndefined();
    });

    it("CIT-10: the railway proper is kept; trams, light rail, and what is being built, given up or planned are left out, rail or road", () => {
        const feature = (kind: string, detail: string, more: Record<string, unknown> = {}): TileFeature => ({ layer: "roads", area: false, properties: { kind, kind_detail: detail, ...more }, parts: [], holes: [] });
        const cases: [TileFeature, string | undefined][] = [
            [feature("rail", "rail"), "rail"],
            [feature("rail", "narrow_gauge"), "rail"],
            [feature("rail", "tram"), undefined],
            [feature("rail", "light_rail"), undefined],
            [feature("rail", "construction"), undefined],
            [feature("rail", "rail", { construction: "tram" }), undefined],
            [feature("rail", "disused"), undefined],
            [feature("rail", "abandoned"), undefined],
            [feature("rail", "proposed"), undefined],
            [feature("rail", "rail", { is_disused: true }), undefined],
            [feature("minor_road", "construction"), undefined],
            [feature("minor_road", "residential", { construction: "no" }), "street"],
        ];

        for (const [one, kind] of cases) {
            expect(kindOfFeature(one, "all"), JSON.stringify(one.properties)).toBe(kind);
        }
    });
});

describe("the file of a real region (CIT-10)", () => {
    const extract = {
        ...source,
        anchor,
        around: { east: 0, north: 0 },
        radius: 1000,
        detail: "all" as const,
        date: "2026-12-05",
        credit: "© OpenStreetMap contributors",
        license: "ODbL-1.0",
        link: "https://opendatacommons.org/licenses/odbl/1-0/",
        bounds: boundsAround(anchor, { east: 0, north: 0 }, 1000),
        zoom: 15,
        lines: [{ id: 7, name: "Via Prima", kind: "street" as const, points: [{ east: 0, north: -5 }, { east: 0, north: 5 }], closed: false }, {
            kind: "park" as const,
            points: [{ east: 1, north: 1 }, { east: 2, north: 1 }, { east: 2, north: 2 }],
            closed: true,
        }],
    };

    it("CIT-10: what it holds reads back the same, one row of the file for each line, the searches that found nothing too", () => {
        const file = { real: "Borgo, Città Finta", anchor, searches: { "taverna": [{ name: "Taverna", kind: "pub", at: anchor }], "nessuno": [] }, extract };
        const text = realFileText(file);
        expect(readRealFile(text)).toEqual(file);
        expect(text.split("\n").filter((row) => row.startsWith('    {"kind"'))).toHaveLength(2);
    });

    it("CIT-10: a file that is not one is refused, saying what is wrong", () => {
        expect(() => readRealFile(JSON.stringify({ format: 2 }))).toThrow("it is not the file of a real region");
        expect(() => readRealFile(JSON.stringify({ format: 1, extract, lines: [{ kind: "street", points: [1, 2, 3] }] }))).toThrow("a line has two points or more");
    });
});

describe("the geocoder and the builds (CIT-11, CIT-13)", () => {
    it("CIT-11: a search within a box is bounded to it, with the address of each place, in jsonv2", () => {
        const address = new URL(searchAddress("https://geo.invalid/search", "Taverna del Molo", 10, { south: 1, west: 2, north: 3, east: 4 }));
        expect(Object.fromEntries(address.searchParams)).toEqual({ q: "Taverna del Molo", viewbox: "2,3,4,1", bounded: "1", format: "jsonv2", addressdetails: "1", limit: "10" });
        expect(new URL(searchAddress("https://geo.invalid/search", "Borgo", 1)).searchParams.has("viewbox")).toBe(false);
    });

    it("CIT-11: an answer gives each place's name, kind, street, number and point; what is not a list is refused", () => {
        const answer = [{ lat: "10.5", lon: "-140.25", name: "Taverna", type: "pub", address: { road: "Via Prima", house_number: "3" } }, { lat: "x", lon: "1", name: "Rotto" }, {
            lat: "1",
            lon: "2",
            display_name: "Piazza Vuota, Borgo",
            category: "place",
        }];
        expect(readSearch(JSON.stringify(answer))).toEqual([{ name: "Taverna", kind: "pub", street: "Via Prima", number: "3", at: anchor }, { name: "Piazza Vuota", kind: "place", at: { lat: 1, lon: 2 }, within: "Borgo" }]);
        expect(() => readSearch("<html>")).toThrow("the answer is not JSON");
        expect(() => readSearch("{}")).toThrow("the answer is not a list of places");
    });

    it("CIT-9: of an answer whose province comes first, the centre is the city, with the part of an address it is and where it is; with no inhabited place, the first", () => {
        const address = { county: "Ferrara", "ISO3166-2-lvl6": "IT-FE", state: "Emilia-Romagna", country: "Italia", country_code: "it" };
        const provinceOf = { lat: "44.7667642", lon: "11.827939", category: "boundary", type: "administrative", place_rank: 12, addresstype: "county", name: "Ferrara", address };
        const city = { ...provinceOf, lat: "44.8381237", lon: "11.619789", place_rank: 16, addresstype: "city", address: { city: "Ferrara", ...address, postcode: "44121" } };
        const found = readSearch(JSON.stringify([provinceOf, city]));
        expect(centreOf(found)).toEqual({ name: "Ferrara", kind: "administrative", level: "city", within: "Emilia-Romagna, Italia", at: { lat: 44.8381237, lon: 11.619789 } });
        expect(centreOf(found.slice(0, 1))).toMatchObject({ level: "county", at: { lat: 44.7667642 } });
        expect(levelText(found[0])).toBe("a county");
        // With no address, the larger places from the display name, its postcode left out.
        const bare = readSearch(JSON.stringify([{ lat: "1", lon: "2", name: "Pieve", category: "place", type: "village", display_name: "Pieve, Comune, Provincia, Regione, 25010, Paese" }]));
        expect(bare[0]).toMatchObject({ level: "village", within: "Comune, Regione, Paese" });
        expect(centreOf([])).toBeUndefined();
    });

    it("CIT-11: the kinds an answer gives raw are said in words: a road of any rank a street, a square and a path as such, the rest as written", () => {
        const said = ["tertiary", "residential", "motorway_link", "pedestrian", "cycleway", "administrative", "yes", "pub", "place_of_worship", "inn"].map(kindText);
        expect(said).toEqual(["a street", "a street", "a street", "a pedestrian street or square", "a cycle path", "a town or district", "a building", "a pub", "a place of worship", "an inn"]);
        expect(["secondary", "service", "trunk_link"].every(isStreetKind)).toBe(true);
        expect(["pedestrian", "square", "footway", "pub"].some(isStreetKind)).toBe(false);
    });

    it("CIT-13: the latest build of a list, by when it was uploaded, with its schema and day; a list that names none is refused", () => {
        const list = [{ key: "20260102.pmtiles", uploaded: "2026-01-02T10:00:00Z", version: "4.1.0" }, { key: "20260101.pmtiles", uploaded: "2026-01-01T10:00:00Z", version: "4.0.0" }, { key: "../bad.pmtiles", uploaded: "2027-01-01" }];
        expect(latestBuild(JSON.stringify(list))).toEqual({ key: "20260102.pmtiles", version: "4.1.0", day: "2026-01-02" });
        expect(() => latestBuild("[]")).toThrow("the list of builds names none");
        expect(() => latestBuild("nope")).toThrow("the list of builds is not JSON");
    });
});

describe("an archive that lies (CIT-10)", () => {
    const varint = (value: number): number[] => {
        const bytes: number[] = [];

        for (let rest = value;; rest = Math.floor(rest / 128)) {
            bytes.push(rest >= 128 ? (rest % 128) | 128 : rest);

            if (rest < 128) {
                return bytes;
            }
        }
    };

    it("CIT-10: a directory that claims more entries than its bytes hold is refused before anything is made of it", () => {
        expect(() => readDirectory(Uint8Array.from(varint(30_000_000)))).toThrow("a directory of the archive claims more entries than it holds");
    });

    it("CIT-10: a number longer than ten bytes is refused", () => {
        expect(() => readVarint({ bytes: Uint8Array.from([...Array(40).fill(0x80), 1]), at: 0 })).toThrow("a number of the data is longer than ten bytes");
        expect(readVarint({ bytes: Uint8Array.from(varint(2 ** 40 + 12345)), at: 0 })).toBe(2 ** 40 + 12345);
    });

    it("CIT-10: a part the header says is huge is never asked for: the reader asks the first bytes alone", async () => {
        const header = encodeArchive([]).subarray(0, 127);
        new DataView(header.buffer, header.byteOffset).setBigUint64(16, 2n ** 45n, true);
        const asked: number[] = [];
        await expect(openArchive(async (offset, length) => {
            asked.push(length);
            return offset === 0 ? header : new Uint8Array(length);
        })).rejects.toThrow("past what a part of it may weigh");
        expect(asked).toEqual([16384]);
        expect(largestRange).toBe(8 * 1024 * 1024);
    });

    it("CIT-10: a tile that grows past 32 MB once decompressed is refused, saying so", async () => {
        const archive = await openArchive(reader(encodeArchive([{ zoom: 15, x: 1, y: 1, bytes: new Uint8Array(40 * 1024 * 1024) }])));
        await expect(archive.tile(15, 1, 1)).rejects.toThrow("a part of the archive grows past 32 MB once decompressed");
    });

    it("CIT-10: a file of this computer is never read in a range past the most a range weighs", () => {
        const folder = makeTempFolder();

        try {
            const file = join(folder, "map.pmtiles");
            writeFileSync(file, "PMTiles");
            expect(new TextDecoder().decode(fileRange(file, 0, 100))).toBe("PMTiles");
            expect(() => fileRange(file, 0, largestRange + 1)).toThrow("more than a range is read in");
        } finally {
            removeFolder(folder);
        }
    });
});

describe("the questions asked of the lines (CIT-11, CIT-12)", () => {
    const lines: RealLine[] = [
        { name: "Via Città", kind: "street", points: [{ east: 0, north: 0 }, { east: 100, north: 0 }], closed: false },
        { name: "VIA CITTÀ", kind: "street", points: [{ east: 100, north: 0 }, { east: 200, north: 0 }], closed: false },
        { name: "Vicolo", kind: "alley", points: [{ east: 0, north: 50 }, { east: 100, north: 50 }], closed: false },
        { kind: "water", points: [{ east: 300, north: 0 }, { east: 400, north: 0 }, { east: 400, north: 100 }, { east: 300, north: 100 }], closed: true },
    ];

    it("CIT-11: a street of many pieces is one name, capitals aside; pieces meeting at their ends join", () => {
        expect(linesNamed(lines, "via città")).toHaveLength(2);
        expect(linesNamed(lines, "")).toEqual([]);
        expect(joinLines(linesNamed(lines, "Via Città").map((line) => line.points))).toEqual([[{ east: 0, north: 0 }, { east: 100, north: 0 }, { east: 200, north: 0 }]]);
        const long = [{ east: 0, north: 1000 }, { east: 1000, north: 1000 }];
        const short = [0, 1, 2, 3, 4].map((east) => ({ east: east * 10, north: 2000 }));
        expect(joinLines([short, long])[0]).toEqual(long);
        expect(linesNear(lines, { east: 50, north: 40 }, 20).map((found) => found.line.name)).toEqual(["Vicolo"]);
        expect(insideArea({ east: 350, north: 50 }, lines[3].points)).toBe(true);
        expect(insideArea({ east: 250, north: 50 }, lines[3].points)).toBe(false);
    });

    it("CIT-12: lines cut to a cell keep only what is inside it, an area cut as an area", () => {
        const cell = [{ east: 50, north: -10 }, { east: 350, north: -10 }, { east: 350, north: 60 }, { east: 50, north: 60 }];
        const cut = clipLines(lines, cell);
        expect(cut.find((line) => line.name === "Via Città")?.points).toEqual([{ east: 50, north: 0 }, { east: 100, north: 0 }]);
        expect(cut.find((line) => line.kind === "water")?.points.every((point) => point.east >= 300 && point.east <= 350 && point.north <= 60)).toBe(true);
        expect(clipLines(lines, cell.slice(0, 2))).toEqual([]);
    });
});
