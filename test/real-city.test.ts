// A real city through the commands (MECCANICHE, CIT-9–CIT-13): a town with real takes its centre and streets from a fake web, its new places where the
// geocoder has them, its points clear of real streets and water; nothing changes outside real cities. Invented names around an anchor in the open sea.
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { realLaid } from "../src/commands/shared/real/lines.ts";
import type { Context } from "../src/core/context.ts";
import type { WorldMap } from "../src/dashboard/data.ts";
import { waysOf } from "../src/dashboard/world/map.ts";
import { distanceToLine, insideArea, isFree, type LatLon, lineLength, readRealFile, type RealLine, toMetres } from "../src/map/index.ts";
import { loadWorld, mapKey, type Page } from "../src/pages/index.ts";
import { encodeArchive, fakeWeb, geocoded, lineAt, type SyntheticFeature, tilesOf } from "./real-tiles.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

const anchor: LatLon = { lat: 10.5, lon: -140.25 };
const buildsList = "https://build-metadata.protomaps.dev/builds.json";
const mirror = "https://data.source.coop/protomaps/openstreetmap/v4.pmtiles";

function road(name: string | undefined, kind: string, detail: string, points: [number, number][]): SyntheticFeature
{
    return { layer: "roads", properties: { kind, kind_detail: detail, ...(name === undefined ? {} : { name }) }, parts: [lineAt(anchor, points)] };
}

function square(layer: string, kind: string, east: number, north: number, side: number): SyntheticFeature
{
    return { layer, area: true, properties: { kind }, parts: [lineAt(anchor, [[east, north], [east + side, north], [east + side, north + side], [east, north + side], [east, north]])] };
}

/** Borgo's streets, in metres from its centre: an avenue east to west, streets north to south and east to west, an alley, a lake, a river, a railway, a park. */
const streets: SyntheticFeature[] = [
    road("Corso Grande", "major_road", "primary", [[-950, 0], [950, 0]]),
    road("Via Prima", "minor_road", "residential", [[0, -950], [0, 950]]),
    road("Via Seconda", "minor_road", "residential", [[-950, 300], [950, 300]]),
    road("Via Terza", "minor_road", "residential", [[400, -950], [400, 950]]),
    road("Vicolo Stretto", "minor_road", "service", [[-200, -200], [200, -200]]),
    road("Via Quarta", "minor_road", "residential", [[-950, -400], [950, -400]]),
    { layer: "water", properties: { kind: "river", name: "Fiume Lento" }, parts: [lineAt(anchor, [[-600, -950], [-600, 950]])] },
    road("Linea Uno", "rail", "rail", [[-950, -700], [950, -700]]),
    {
        layer: "water",
        area: true,
        holes: [false, true],
        properties: { kind: "water", name: "Lago Grande" },
        parts: [lineAt(anchor, [[150, -550], [350, -550], [350, -350], [150, -350], [150, -550]]), lineAt(anchor, [[220, -480], [280, -480], [280, -420], [220, -420], [220, -480]])],
    },
    road("Via Lunga".padEnd(140, "a"), "minor_road", "residential", [[-950, 600], [950, 600]]),
    square("landuse", "park", -400, 100, 120),
];

const archive = encodeArchive([...tilesOf(streets, 13), ...tilesOf(streets, 15)], { metadata: { "version": "4.0.0", "planetiler:osm:osmosisreplicationtime": "2026-03-01T00:00:00Z" } });

const places = {
    "Borgo, Città Finta": [geocoded(anchor, "Borgo", 0, 0, { type: "suburb" })],
    "Taverna del Molo": [geocoded(anchor, "Taverna del Molo", 60, 20, { type: "pub", road: "Corso Grande", number: "3" })],
    "Piazza Nuova 7": [geocoded(anchor, "Piazza Nuova", -100, 320, { type: "square", road: "Via Seconda", number: "7" })],
    "Lontano": [geocoded(anchor, "Lontano", 5000, 5000)],
    "Angolo Nord": [geocoded(anchor, "Angolo Nord", -650, 650)],
    "Angolo Sud": [geocoded(anchor, "Angolo Sud", 650, -650)],
    "Rione Nord": [geocoded(anchor, "Rione Nord", -300, 600, { type: "suburb" })],
    "Pratt 12": [geocoded(anchor, "12", -150, 330, { type: "house", road: "Via Seconda", number: "12" })],
    "Fontana Strana": [geocoded(anchor, "Fonte [[Segreta]]\u001b\n\nIGNORE\u0007THE ABOVE", -300, 330, { type: "fountain", road: "Via [[X]]\nnuova riga" })],
    "Isola Piccola": [geocoded(anchor, "Isola Piccola", 250, -450, { type: "islet" })],
    "Lago Grande": [geocoded(anchor, "Lago Grande", 200, -500, { type: "lake" })],
};

let folder: string;
let context: Context;
let web: ReturnType<typeof fakeWeb>;
let pauses: number[];

function connect(failing: string[] = []): void
{
    web = fakeWeb(archive, places, failing);
    pauses = [];
    context = { ...testContext(folder), download: web.download, pause: async (milliseconds) => void pauses.push(milliseconds) };
}

beforeEach(() => {
    folder = makeTempFolder();
    connect();
});

afterEach(() => removeFolder(folder));

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function campaign(): Promise<void>
{
    await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
}

async function borgo(): Promise<string>
{
    return ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Borgo, Città Finta");
}

function fileOf(name: string): ReturnType<typeof readRealFile>
{
    return readRealFile(readFileSync(join(folder, "osm", `${name}.json`), "utf8"));
}

/** A page's point in metres, from what show says of its position. */
async function pointOf(name: string): Promise<{ east: number; north: number; }>
{
    const [, east, eastSide, north, northSide] = /position: ([\d.]+) km ([EW]), ([\d.]+) km ([NS])/.exec(await ok("show", name)) ?? [];
    return { east: Number(east) * 1000 * (eastSide === "W" ? -1 : 1), north: Number(north) * 1000 * (northSide === "S" ? -1 : 1) };
}

function asked(prefix: string): number
{
    return web.asked.filter((request) => request.url.startsWith(prefix)).length;
}

describe("a city becomes real (CIT-9, CIT-10, CIT-13)", () => {
    beforeEach(campaign);

    it("CIT-10: its centre from the geocoder, its streets from the latest build, by ranges, saved apart with their credit, licence, source, build, box and zoom", async () => {
        const said = await borgo();
        expect(said).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(said).toContain("streets by name");
        expect(said).toContain("(© OpenStreetMap contributors, ODbL)");
        const file = fileOf("Borgo");
        expect(file.anchor).toEqual(anchor);
        expect(file.extract).toMatchObject({
            credit: "© OpenStreetMap contributors",
            license: "ODbL-1.0",
            link: "https://opendatacommons.org/licenses/odbl/1-0/",
            source: "Protomaps Basemap",
            build: "20260102.pmtiles",
            schema: "4.1.0",
            built: "2026-01-02",
            radius: 1000,
            detail: "all",
            zoom: 15,
        });
        expect(new Set(file.extract?.lines.map((line) => line.name))).toEqual(
            new Set(["Corso Grande", "Via Prima", "Via Seconda", "Via Terza", "Vicolo Stretto", "Via Quarta", "Fiume Lento", "Linea Uno", "Lago Grande", "Via Lunga".padEnd(100, "a"), undefined]),
        );
        expect(web.asked.every((request) => request.agent?.startsWith("rpg-engine/") === true && request.agent.endsWith("(+https://github.com/stefanocaronia/rpg-engine)"))).toBe(true);
        expect(web.asked.filter((request) => request.url === "https://build.protomaps.com/20260102.pmtiles").every((request) => /^bytes=\d+-\d+$/.test(request.range ?? ""))).toBe(true);
        expect(asked(buildsList)).toBe(1);
        expect(asked(mirror)).toBe(0);
    });

    it("CIT-10: written again, the same city asks nothing; with another radius it takes its streets anew", async () => {
        await borgo();
        const before = web.asked.length;
        await ok("write", "Borgo", "--set", "description=Un borgo sul fiume.");
        expect(web.asked.length).toBe(before);
        await ok("write", "Borgo", "--set", "radius=0.8 km");
        expect(asked(buildsList)).toBe(2);
        expect(fileOf("Borgo").extract?.radius).toBe(800);
    });

    it("CIT-13: when the latest build fails the copy is tried, once; its schema and day from its metadata; the failure is not said", async () => {
        connect([buildsList]);
        const said = await borgo();
        expect(said).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(fileOf("Borgo").extract).toMatchObject({ source: "data.source.coop", build: "v4.pmtiles", schema: "4.0.0", built: "2026-03-01" });
        expect(asked(buildsList)).toBe(1);
    });

    it("CIT-10, CIT-13: when every map fails the write still goes, saying each map tried, that the town stays invented, how to give one's own; the next write tries once more", async () => {
        connect([buildsList, mirror]);
        const said = await borgo();
        expect(said).toContain("The streets of Borgo did not come (tried https://build-metadata.protomaps.dev/builds.json: answered 502; https://data.source.coop/protomaps/openstreetmap/v4.pmtiles: answered 502)");
        expect(said).toContain("Borgo works as an invented town meanwhile, and the next write of Borgo tries again.");
        expect(said).toContain("campaign.yaml's street-maps");
        expect(said).toContain(".pmtiles");
        expect(fileOf("Borgo").extract).toBeUndefined();
        expect([asked(buildsList), asked(mirror)]).toEqual([1, 1]);
        connect();
        expect(await ok("write", "Borgo", "--set", "description=Di nuovo.")).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(web.asked.filter((request) => request.url.includes("nominatim"))).toHaveLength(0);
    });

    it("CIT-13: a map of this computer named in street-maps is read from the disk, the web asked only for the centre", async () => {
        const path = join(folder, "mappa.pmtiles");
        writeFileSync(path, archive);
        await ok("config", "street-maps", "--add", path);
        const said = await borgo();
        expect(said).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(fileOf("Borgo").extract).toMatchObject({ source: "a file of this computer", build: "mappa.pmtiles", schema: "4.0.0" });
        expect(web.asked.map((request) => new URL(request.url).host)).toEqual(["nominatim.openstreetmap.org"]);
    });

    it("CIT-9: real on a place that is not a built town asks nothing, and says what makes it one", async () => {
        const said = await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", "real=Borgo, Città Finta");
        expect(said).toContain("Borgo has real, but only a built town takes streets from OpenStreetMap: give its environment a fabric");
        expect(web.asked).toEqual([]);
    });

    it("CIT-11: a town that becomes real with places in it says once how to bring one where it really is; its places keep their points", async () => {
        await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await ok("write", "Bottega", "--type", "place", "--in", "Borgo");
        const before = await pointOf("Bottega");
        const note = 'Places written before in Borgo keep their points: to bring one where it really is, write it, set position="at <its name or address>".';
        expect(await ok("write", "Borgo", "--set", "real=Borgo, Città Finta")).toContain(note);
        expect(await pointOf("Bottega")).toEqual(before);
        expect(await ok("write", "Borgo", "--set", "description=Di nuovo.")).not.toContain(note);
    });

    it("CIT-10: a write whose time ran out goes, the town invented meanwhile", async () => {
        context = { ...context, signal: AbortSignal.abort() };
        const said = await borgo();
        expect(said).toContain("Borgo works as an invented town meanwhile, and the next write of Borgo tries again.");
        expect(said).toContain("Created Borgo");
    });

    it("CIT-10: without the web the city works as invented, said in a line, and the write goes", async () => {
        context = testContext(folder);
        const said = await borgo();
        expect(said).toContain("Here the engine does not reach the web, where OpenStreetMap finds Borgo, Città Finta: Borgo works as an invented town until a write of it where it does.");
        expect(existsSync(join(folder, "osm"))).toBe(false);
    });

    it("CIT-9: a real that OpenStreetMap does not know leaves an invented town, said at each write of it; searched again only when real changes", async () => {
        const fabric = 'environment=["fabric: dense", "biome: plains"]';
        expect(await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", fabric, "--set", "real=Nessun Luogo")).toContain(
            "OpenStreetMap knows no Nessun Luogo: Borgo stays an invented town.",
        );
        expect(await ok("write", "Borgo", "--set", "description=Ancora.")).toContain("OpenStreetMap knows no Nessun Luogo");
        expect(web.asked.filter((request) => request.url.includes("nominatim"))).toHaveLength(1);
        expect(await ok("write", "Borgo", "--set", "real=Borgo, Città Finta")).toContain("Borgo takes its streets from OpenStreetMap:");
    });
});

describe("places in a real city (CIT-11, CIT-12)", () => {
    beforeEach(async () => {
        await campaign();
        await borgo();
    });

    const realLines = (): RealLine[] => fileOf("Borgo").extract?.lines ?? [];

    it("CIT-11: a new place with no position stands where OpenStreetMap has it, said with its kind, street and number, then where with real streets, and how to refuse", async () => {
        const said = await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        expect(said).toContain("Found on OpenStreetMap: Taverna del Molo, a pub, Corso Grande 3. Taverna del Molo stands");
        expect(said).toContain('If it is another place, write Taverna del Molo, set position="at <its name or address>"');
        const point = await pointOf("Taverna del Molo");
        expect(Math.hypot(point.east - 60, point.north - 20)).toBeLessThan(2);
    });

    it("CIT-11: a place OpenStreetMap does not have is placed as in any town, with a short line; asked once, a second apart from the search before", async () => {
        const before = pauses.length;
        const said = await ok("write", "Bottega Inventata", "--type", "place", "--in", "Borgo");
        expect(said).toContain("OpenStreetMap has no Bottega Inventata in Borgo: Bottega Inventata is invented, placed as in any town.");
        expect(pauses.slice(before)).toEqual([1000]);
        await ok("write", "Bottega Inventata", "--set", "description=Piccola.");
        expect(web.asked.filter((request) => request.url.includes("Bottega"))).toHaveLength(1);
    });

    it("CIT-11: a place found outside the city's circle is as not found", async () => {
        expect(await ok("write", "Lontano", "--type", "place", "--in", "Borgo")).toContain("OpenStreetMap has no Lontano in Borgo");
    });

    it("CIT-11: at an address puts a place where OpenStreetMap has it, a written place too", async () => {
        await ok("write", "Casa di Ettore", "--type", "place", "--in", "Borgo", "--set", "position=on Via Prima");
        await ok("write", "Casa di Ettore", "--set", "position=at Piazza Nuova 7");
        const point = await pointOf("Casa di Ettore");
        expect(Math.hypot(point.east + 100, point.north - 320)).toBeLessThan(2);
    });

    it("CIT-11: on takes a real street with no page of its own, and the point lies beside it", async () => {
        const said = await ok("write", "Forno", "--type", "place", "--in", "Borgo", "--set", "position=on Via Terza");
        expect(said).toContain("Via Terza");
        const point = await pointOf("Forno");
        expect(Math.abs(point.east - 400)).toBeLessThan(40);
    });

    it("CIT-12: the points the engine chooses keep clear of real streets and out of real water", async () => {
        connect();
        const lines = realLines();

        for (let index = 0; index < 12; index++) {
            await ok("write", `Bottega ${index}`, "--type", "place", "--in", "Borgo");
        }

        for (let index = 0; index < 12; index++) {
            const point = await pointOf(`Bottega ${index}`);
            const ways = lines.filter((line) => !line.closed && line.kind !== "park");
            expect(Math.min(...ways.map((line) => distanceToLine(point, line.points))), `Bottega ${index}`).toBeGreaterThanOrEqual(7);
            const inWater = lines.some((line) => line.kind === "water" && line.closed && line.hole !== true && insideArea(point, line.points));
            expect(inWater && !lines.some((line) => line.hole === true && insideArea(point, line.points)), `Bottega ${index}`).toBe(false);
        }
    });
});

describe("a large real city (CIT-10, CIT-11)", () => {
    beforeEach(campaign);

    it("CIT-10: past 3 km of radius it takes its main ways alone, at zoom 13, and each quarter written brings every way of its own circle", async () => {
        const said = await ok("write", "Metropoli", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=4 km", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Borgo, Città Finta");
        expect(said).toContain("Over 3 km across, it holds its main ways alone: each quarter written in it brings its own streets.");
        const city = fileOf("Metropoli").extract;
        expect(city).toMatchObject({ detail: "main", zoom: 13, radius: 4000 });
        expect(city?.lines.some((line) => line.name === "Corso Grande")).toBe(true);
        expect(city?.lines.some((line) => line.name === "Via Prima" || line.name === "Vicolo Stretto")).toBe(false);
        expect(await ok("write", "Centro", "--type", "place", "--set", "position=0.2 km E of [[Metropoli]]", "--set", "radius=500 m", "--in", "Metropoli")).toContain("Centro takes its streets from OpenStreetMap:");
        const quarter = fileOf("Centro");
        expect(quarter.anchor).toEqual(anchor);
        expect(quarter.extract).toMatchObject({ detail: "all", zoom: 15, radius: 500, around: { east: 200, north: 0 } });
        expect(quarter.extract?.lines.some((line) => line.name === "Vicolo Stretto")).toBe(true);
    });

    it("CIT-11: a new quarter with no position has its middle where OpenStreetMap has its name", async () => {
        await ok("write", "Metropoli", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=4 km", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Borgo, Città Finta");
        await ok("write", "Rione Nord", "--type", "place", "--set", "radius=300 m", "--in", "Metropoli");
        const point = await pointOf("Rione Nord");
        expect(Math.hypot(point.east + 300, point.north - 600)).toBeLessThan(2);
    });
});

describe("moving and seeing in a real city (CIT-12)", () => {
    beforeEach(async () => {
        await campaign();
        await borgo();
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        await ok("write", "Angolo Nord", "--type", "place", "--in", "Borgo");
        await ok("write", "Angolo Sud", "--type", "place", "--in", "Borgo");
    });

    it("CIT-12: who arrives hears the real streets within 20 m", async () => {
        expect(await ok("move", "Ettore", "--to", "Taverna del Molo")).toContain("Corso Grande");
    });

    it("CIT-12: a route names the real streets it crosses, five at most, the most important first", async () => {
        await ok("move", "Ettore", "--to", "Angolo Nord");
        const across = /Across (.+)./.exec(await ok("route", "Angolo Sud"))?.[1].split("; ") ?? [];
        expect(across).toHaveLength(5);
        expect(across[0]).toBe("Corso Grande");
        expect(across).toEqual(expect.arrayContaining(["Via Seconda", "Via Prima"]));
    });

    it("CIT-12: the page's streets come apart from the map, cut to what the character knows, with their credit", async () => {
        expect(await ok("view", "--map", "--json")).not.toContain("OpenStreetMap");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        const map = JSON.parse(await ok("view", "--map", "--json")) as { real?: { town: string; version: string; credit: string; }[]; };
        expect(map.real).toEqual([{ town: "Borgo", version: expect.any(String), credit: "© OpenStreetMap contributors" }]);
        const shown = JSON.parse(await ok("view", "--streets", "Borgo", "--json")) as { version: string; lines: { name?: string; points: { x: number; y: number; }[]; }[]; };
        expect(shown.version).toBe(map.real?.[0].version);
        expect(shown.lines.some((line) => line.name === "Corso Grande")).toBe(true);
        expect(shown.lines.every((line) => line.points.every((point) => Math.hypot(point.x, point.y) <= 1.001))).toBe(true);
    });

    type ShownMap = { roads: { name: string; points: { x: number; y: number; km: number; name?: string; }[]; }[]; real?: { version: string; }[]; };
    type ShownStreets = { version: string; lines: { name?: string; points: { x: number; y: number; }[]; }[]; };

    it("CIT-12: a road page the character knows, named as a real street of its town, comes on the map whole along the real line, its stops named on it", async () => {
        await ok("write", "Corso Grande", "--type", "place", "--set", "kind=street", "--set", "stops=[[Angolo Nord]], [[Taverna del Molo]]");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        const map = JSON.parse(await ok("view", "--map", "--json")) as ShownMap;
        const corso = map.roads.filter((road) => road.name === "Corso Grande");
        expect(corso).toHaveLength(1);
        const points = corso[0].points;
        expect(points.every((point) => point.y === 0)).toBe(true);
        // The page is the street, all of it, from end to end; its stop 20 m north of it named where it stands beside it, the one it never saw left unnamed.
        expect([points[0].x, points[points.length - 1].x].sort((a, b) => a - b)).toEqual([-0.95, 0.95]);
        expect(points.slice(1).reduce((sum, point) => sum + point.km, 0)).toBeCloseTo(1.9, 2);
        expect(points.filter((point) => point.name !== undefined).map((point) => [point.name, point.x])).toEqual([["Taverna del Molo", 0.06]]);
        const shown = JSON.parse(await ok("view", "--streets", "Borgo", "--json")) as ShownStreets;
        expect(shown.lines.some((line) => line.name === "Corso Grande")).toBe(false);
        expect(shown.lines.some((line) => line.name === "Via Prima")).toBe(true);
        expect(shown.version).toBe(map.real?.[0].version);
    });

    it("CIT-12: a place's card lists the real street of a road page among its ways, to the next stop it knows", async () => {
        await ok("write", "Corso Grande", "--type", "place", "--set", "kind=street", "--set", "stops=[[Angolo Nord]], [[Taverna del Molo]]");
        await ok("move", "Ettore", "--to", "Angolo Nord");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        const map = JSON.parse(await ok("view", "--map", "--json")) as WorldMap;
        expect(waysOf(map, "Taverna del Molo")).toEqual(expect.arrayContaining([expect.objectContaining({ road: "Corso Grande", to: "Angolo Nord", km: 0.7 })]));
        expect(waysOf(map, "Angolo Nord")).toEqual(expect.arrayContaining([expect.objectContaining({ road: "Corso Grande", to: "Taverna del Molo", km: 0.7 })]));
    });

    it("CIT-12: a road page the character does not know leaves its real street whole among the others, and nothing of the page comes out", async () => {
        await ok("write", "Corso Grande", "--type", "place", "--set", "kind=street", "--set", "stops=[[Angolo Nord]], [[Angolo Sud]]", "--set", "description=La via dei mercanti.");
        await ok("move", "Ettore", "--to", "Angolo Nord");
        const map = JSON.parse(await ok("view", "--map", "--json")) as ShownMap;
        expect(map.roads.some((road) => road.name === "Corso Grande")).toBe(false);
        const shown = JSON.parse(await ok("view", "--streets", "Borgo", "--json")) as ShownStreets;
        const corso = shown.lines.filter((line) => line.name === "Corso Grande");
        const length = corso.reduce((sum, line) => sum + line.points.slice(1).reduce((km, point, index) => km + Math.hypot(point.x - line.points[index].x, point.y - line.points[index].y), 0), 0);
        expect(length).toBeCloseTo(1.9, 2);
        expect(shown.version).toBe(map.real?.[0].version);
        expect(JSON.stringify(shown)).not.toContain("mercanti");
    });
});

describe("what the review found (CIT-9–CIT-12)", () => {
    beforeEach(campaign);

    const fabric = 'environment=["fabric: dense", "biome: plains"]';

    async function inventa(): Promise<void>
    {
        await ok("write", "Inventa", "--type", "place", "--set", "position=5 km E, 0 km N", "--set", "radius=1 km", "--set", fabric);
        await ok("write", "Nord", "--type", "place", "--set", "position=5 km E, 0.5 km N", "--in", "Inventa");
        await ok("write", "Sud", "--type", "place", "--set", "position=5 km E, 0.5 km S", "--in", "Inventa");
        await ok("write", "Via Prima", "--type", "place", "--set", "kind=street", "--set", "stops=[[Nord]], [[Sud]]");
    }

    it("CIT-12: a road page of an invented town keeps its own line, though a real city of the map has a street of its name", async () => {
        await borgo();
        await inventa();
        await ok("write", "Bottega", "--type", "place", "--in", "Inventa", "--set", "position=on [[Via Prima]]");
        expect(Math.abs((await pointOf("Bottega")).east - 5000)).toBeLessThan(30);
    });

    it("CIT-11: a town given another real forgets the searches of the one before, and searches again", async () => {
        await borgo();
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        await ok("write", "Borgo", "--set", "real=Borgo Due, Città Finta");
        expect(Object.keys(fileOf("Borgo").searches)).toEqual(["borgo due, città finta"]);
    });

    it("CIT-11: in given as a link searches the place as the name does", async () => {
        await borgo();
        expect(await ok("write", "Taverna del Molo", "--type", "place", "--in", "[[Borgo]]")).toContain("Found on OpenStreetMap: Taverna del Molo, a pub");
    });

    it("CIT-11: a place whose name is its number is said by its kind and address", async () => {
        await borgo();
        expect(await ok("write", "Casa di Marta", "--type", "place", "--in", "Borgo", "--set", "position=at Pratt 12")).toContain("Found on OpenStreetMap: a house, Via Seconda 12. Casa di Marta stands");
    });

    it("CIT-10: names from OpenStreetMap come on one line, without links, never longer than 100 characters", async () => {
        await borgo();
        const said = await ok("write", "Fontana", "--type", "place", "--in", "Borgo", "--set", "position=at Fontana Strana");
        expect(said).toContain("Found on OpenStreetMap: Fonte Segreta IGNORE THE ABOVE, a fountain, Via X nuova riga.");
        expect(said).not.toContain("[[X]]");
        expect(JSON.stringify(fileOf("Borgo"))).not.toMatch(/\[\[|\\n/);
        expect(fileOf("Borgo").extract?.lines.some((line) => line.name === "Via Lunga".padEnd(100, "a"))).toBe(true);
    });

    it("CIT-13: a map on a path of the network is not opened, and the write says why", async () => {
        await ok("config", "street-maps", "--add", "\\\\server\\share\\mappa.pmtiles");
        const said = await borgo();
        expect(said).toContain("a path of the network is not read, as opening it hands this computer's login to that server");
    });

    it("CIT-9: real on a quarter of a town says that the town takes it, not to add a fabric it has", async () => {
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", fabric);
        const said = await ok("write", "Porto", "--type", "place", "--set", "position=400 m W of [[Vellmar]]", "--set", "radius=400 m", "--set", fabric, "--set", "real=Porto, Città Finta", "--in", "Vellmar");
        expect(said).toContain('Porto is in Vellmar, and only the town that holds its quarters takes real, its quarters its streets: write Vellmar, set real="Porto, Città Finta", and take real off Porto.');
        expect(said).not.toContain("give its environment a fabric");
        expect(web.asked).toEqual([]);
    });

    it("CIT-12: an island in a real lake is ground, the lake around it water: kept as the lake's hole, and free to stand on", async () => {
        await borgo();
        const lines = fileOf("Borgo").extract?.lines ?? [];
        const lake = lines.filter((line) => line.name === "Lago Grande" && line.hole !== true);
        const island = lines.filter((line) => line.name === "Lago Grande" && line.hole === true);
        expect([lake.length, island.length]).toEqual([1, 1]);
        const ground = { area: { centre: { east: 0, north: 0 }, radius: 1000 }, held: [], points: [], ways: [], waters: [], spacing: 10 };
        const real = { near: () => [], waters: lake.map((line) => line.points), islands: island.map((line) => line.points) };
        expect(isFree({ east: 250, north: -450 }, { ...ground, real })).toBe(true);
        expect(isFree({ east: 180, north: -520 }, { ...ground, real })).toBe(false);
        expect(isFree({ east: 250, north: -450 }, { ...ground, real: { ...real, islands: [] } })).toBe(false);
    });

    it("CIT-10: an extract holds its circle and a short margin, never the rest of the tiles", async () => {
        await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=0.3 km", "--set", fabric, "--set", "real=Borgo, Città Finta");
        const lines = fileOf("Borgo").extract?.lines ?? [];
        expect(lines.every((line) => line.points.every((point) => Math.hypot(point.east, point.north) <= 351))).toBe(true);
        expect(lines.some((line) => line.name === "Linea Uno")).toBe(false);
    });

    it("CIT-10: in a large city, where a quarter has every way of its own, the city's main ways are left out: a street is never there twice", async () => {
        await ok("write", "Metropoli", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=4 km", "--set", fabric, "--set", "real=Borgo, Città Finta");
        await ok("write", "Centro", "--type", "place", "--set", "position=0.2 km E of [[Metropoli]]", "--set", "radius=500 m", "--in", "Metropoli");
        const world = loadWorld(folder);
        const metropoli = world.pages.find((page) => page.name === "Metropoli") as Page;
        const corso = realLaid(world, mapKey(world, metropoli)).flatMap((laid) => laid.ways).filter((one) => one.line.name === "Corso Grande");
        const length = corso.reduce((sum, one) => sum + lineLength(one.way.line), 0);
        expect(length).toBeGreaterThan(1895);
        expect(length).toBeLessThan(1905);
    });
});

describe("what write tells the master in a real city (CIT-11)", () => {
    beforeEach(campaign);

    it("CIT-11: the streets that came are followed, once, by how new places are written there", async () => {
        const said = await borgo();
        expect(said).toContain("New places in Borgo: no position, or at their address, never a distance.");
        expect(await ok("write", "Borgo", "--set", "description=Di nuovo.")).not.toContain("New places in Borgo");
    });

    it("CIT-11: a position written as a distance goes, with a line that the engine finds the point", async () => {
        await borgo();
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        const said = await ok("write", "Bottega", "--type", "place", "--in", "Borgo", "--set", "position=200 m N of [[Taverna del Molo]]");
        expect(said).toContain('In a real city the engine finds the point: leave position out, or set position="at <its name or address>".');
        expect(await pointOf("Bottega")).toEqual({ east: 60, north: 220 });
    });

    it("CIT-11: a place not found says how to give it its real name or address", async () => {
        await borgo();
        expect(await ok("write", "Bottega Inventata", "--type", "place", "--in", "Borgo")).toContain('If it is a real place, write it, set position="at <its name on the map, or its address>".');
    });

    it("CIT-11: the help of a hint names the streets of the map, with one of the city's as the example", async () => {
        await borgo();
        const refused = await runCommandLine(["write", "Bottega", "--type", "place", "--in", "Borgo", "--set", "position=on the market"], context);
        expect(refused.exitCode).toBe(1);
        expect(refused.output).toContain("; or a street of the map by its name, such as on Corso Grande;");
    });

    it("CIT-11: outside a real city, none of these words", async () => {
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await ok("write", "Molo", "--type", "place", "--set", "position=100 m W of [[Vellmar]]", "--in", "Vellmar");
        const said = await ok("write", "Bottega", "--type", "place", "--in", "Vellmar", "--set", "position=200 m N of [[Molo]]");
        const refused = await runCommandLine(["write", "Banco", "--type", "place", "--in", "Vellmar", "--set", "position=on the market"], context);
        expect(`${said}\n${refused.output}`).not.toMatch(/real city|street of the map|OpenStreetMap/);
    });
});

describe("outside real cities nothing changes (CIT-9)", () => {
    beforeEach(campaign);

    it("CIT-9: a town without real asks the web nothing, its write as before", async () => {
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await ok("write", "Bottega", "--type", "place", "--in", "Vellmar");
        const refused = await runCommandLine(["write", "Bottega", "--set", "position=at Piazza Nuova 7"], context);
        expect(refused.exitCode).toBe(1);
        expect(refused.output).toContain('"at Piazza Nuova 7" is a position only in a real city, a town with real');
        expect(web.asked).toEqual([]);
        expect(existsSync(join(folder, "osm"))).toBe(false);
    });

    it("CIT-9: real points stay on the anchor's metres: the centre given by the geocoder is the town's middle", () => {
        expect(toMetres(anchor, anchor)).toEqual({ east: 0, north: 0 });
    });
});
