// A real city through the commands (MECCANICHE, CIT-9–CIT-13): a town with real takes its centre and streets from a fake web, its new places where the
// geocoder has them, its points clear of real streets and water; nothing changes outside real cities. Invented names around an anchor in the open sea.
import { appendFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { gameViewOf } from "../src/commands/shared/packages/code/index.ts";
import { realLaid } from "../src/commands/shared/places/index.ts";
import type { Context } from "../src/core/context.ts";
import { readLog } from "../src/core/log.ts";
import type { GameView } from "../src/core/packages/api.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { withFiles } from "../src/core/store.ts";
import type { WorldMap } from "../src/dashboard/data.ts";
import { waysOf } from "../src/dashboard/world/map/layout.ts";
import type { CodePackage } from "../src/extensions/index.ts";
import { distanceToLine, insideArea, isFree, type LatLon, lineLength, readRealFile, type RealLine, tileSeams, toMetres } from "../src/map/index.ts";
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

/** Borgo's ways in metres from its centre, each a straight line: an avenue east to west, streets north to south and east to west, an alley. */
const ways: [string, string, string, [number, number][]][] = [
    ["Corso Grande", "major_road", "primary", [[-950, 0], [950, 0]]],
    ["Via Prima", "minor_road", "residential", [[0, -950], [0, 950]]],
    ["Via Seconda", "minor_road", "residential", [[-950, 300], [950, 300]]],
    ["Via Terza", "minor_road", "residential", [[400, -950], [400, 950]]],
    ["Vicolo Stretto", "minor_road", "service", [[-200, -200], [200, -200]]],
    ["Via Quarta", "minor_road", "residential", [[-950, -400], [950, -400]]],
    ["Via Lunga".padEnd(140, "a"), "minor_road", "residential", [[-950, 600], [950, 600]]],
];

/** A straight way with a point where each other way crosses it, as OpenStreetMap's crossing ways share one. */
function crossed(line: [number, number][]): [number, number][]
{
    const [[x1, y1], [x2, y2]] = line;
    const shares = ways.flatMap(([, , , [[x3, y3], [x4, y4]]]) => {
        const denominator = (x2 - x1) * (y4 - y3) - (y2 - y1) * (x4 - x3);
        const share = denominator === 0 ? -1 : ((x3 - x1) * (y4 - y3) - (y3 - y1) * (x4 - x3)) / denominator;
        const other = denominator === 0 ? -1 : ((x3 - x1) * (y2 - y1) - (y3 - y1) * (x2 - x1)) / denominator;
        return share > 0 && share < 1 && other >= 0 && other <= 1 ? [share] : [];
    }).sort((a, b) => a - b);
    return [line[0], ...shares.map((share): [number, number] => [Math.round(x1 + (x2 - x1) * share), Math.round(y1 + (y2 - y1) * share)]), line[1]];
}

/** Borgo's streets: its ways, a lake, a river, a railway, a park. */
const streets: SyntheticFeature[] = [
    ...ways.map(([name, kind, detail, line]) => road(name, kind, detail, crossed(line))),
    { layer: "water", properties: { kind: "river", name: "Fiume Lento" }, parts: [lineAt(anchor, [[-600, -950], [-600, 950]])] },
    road("Linea Uno", "rail", "rail", [[-950, -700], [950, -700]]),
    {
        layer: "water",
        area: true,
        holes: [false, true],
        properties: { kind: "water", name: "Lago Grande" },
        parts: [lineAt(anchor, [[150, -550], [350, -550], [350, -350], [150, -350], [150, -550]]), lineAt(anchor, [[220, -480], [280, -480], [280, -420], [220, -420], [220, -480]])],
    },
    square("landuse", "park", -400, 100, 120),
    // A pond across the edge of two tiles at zoom 15, 160 m west of the centre: its shore never along the edge.
    square("water", "water", -200, -880, 80),
    // Across the river from the middle, as a street of a real city past a canal; one whose sides are taken by two lanes; a square.
    road("Via Oltre", "minor_road", "residential", [[-880, 480], [-680, 480]]),
    road("Via Doppia", "minor_road", "residential", [[550, -650], [700, -650]]),
    road(undefined, "minor_road", "service", [[530, -638], [720, -638]]),
    road(undefined, "minor_road", "service", [[530, -662], [720, -662]]),
    road("Piazza Larga", "minor_road", "pedestrian", [[600, 700], [700, 700]]),
    square("landuse", "pedestrian", 600, 660, 80),
    // Castello's, a town 5 km east and 3 km south.
    road("Via del Castello", "minor_road", "residential", [[4800, -3000], [5200, -3000]]),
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
    "Castello, Città Finta": [geocoded(anchor, "Castello", 5000, -3000, { type: "town" })],
    // The geocoder knows the street, not the number: it gives the street, at a point of it far from the middle.
    "Via Seconda 99": [geocoded(anchor, "Via Seconda", -900, 300, { type: "residential", road: "Via Seconda" })],
    "Via Terza": [geocoded(anchor, "Via Terza", 400, 100, { type: "residential", road: "Via Terza" })],
    // As a real answer for an address on a long street: its pieces, of different kinds, none with the number.
    "Via Oltre 18": [
        geocoded(anchor, "Via Oltre", -700, 480, { type: "tertiary", road: "Via Oltre" }),
        geocoded(anchor, "Via Oltre", -800, 480, { type: "cycleway", road: "Via Oltre" }),
        geocoded(anchor, "Via Oltre", -860, 480, { type: "secondary", road: "Via Oltre" }),
    ],
    "Via Doppia 5": [geocoded(anchor, "Via Doppia", 650, -650, { type: "residential", road: "Via Doppia" })],
    "Piazza Larga": [geocoded(anchor, "Piazza Larga", 650, 700, { type: "pedestrian", road: "Piazza Larga" })],
    // As OpenStreetMap answered for Ferrara: the province of the same name first, out in the fields; the city after it.
    "Borgo, Paese Finto": [province("Borgo", 30_000, 20_000), town("Borgo", 0, 0, "city")],
    "Borgo, Provincia": [province("Borgo", 30_000, 20_000)],
    "Castello, Paese Finto": [province("Castello", 40_000, -30_000), town("Castello", 5000, -3000, "town")],
    // A quarter's name, a church's first, the suburb after it.
    "Rione Sud": [
        geocoded(anchor, "Rione Sud", 500, -500, { category: "amenity", type: "place_of_worship", addresstype: "amenity", address: { suburb: "Rione Sud", city: "Borgo", country: "Paese Finto" } }),
        geocoded(anchor, "Rione Sud", -300, -600, { category: "place", type: "suburb", addresstype: "suburb", address: { suburb: "Rione Sud", city: "Borgo", state: "Regione Finta", country: "Paese Finto" } }),
    ],
};

/** A province as Nominatim answers it: an administrative boundary whose part of an address is a county. */
function province(name: string, east: number, north: number): unknown
{
    return geocoded(anchor, name, east, north, { category: "boundary", type: "administrative", addresstype: "county", address: { county: name, state: "Regione Finta", country: "Paese Finto" } });
}

/** A city or a town as Nominatim answers it: an administrative boundary too, the part of an address it is said apart. */
function town(name: string, east: number, north: number, level: string): unknown
{
    return geocoded(anchor, name, east, north, {
        category: "boundary",
        type: "administrative",
        addresstype: level,
        address: { [level]: name, county: name, state: "Regione Finta", postcode: "44121", country: "Paese Finto" },
    });
}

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
            new Set(["Corso Grande", "Via Prima", "Via Seconda", "Via Terza", "Vicolo Stretto", "Via Quarta", "Fiume Lento", "Linea Uno", "Lago Grande", "Via Lunga".padEnd(100, "a"), "Via Oltre", "Via Doppia", "Piazza Larga", undefined]),
        );
        expect(web.asked.every((request) => request.agent?.startsWith("rpg-engine/") === true && request.agent.endsWith("(+https://github.com/stefanocaronia/rpg-engine)"))).toBe(true);
        expect(web.asked.filter((request) => request.url === "https://build.protomaps.com/20260102.pmtiles").every((request) => /^bytes=\d+-\d+$/.test(request.range ?? ""))).toBe(true);
        expect(asked(buildsList)).toBe(1);
        expect(asked(mirror)).toBe(0);
    });

    it("API 33: a package knows where on Earth the party is in a real city, never elsewhere, and the player's own time", async () => {
        const game = (): GameView => gameViewOf(folder, context, { kind: "extension", name: "tides" } as CodePackage);
        await ok("write", "Torre", "--type", "place");
        await ok("move", "Ettore", "--to", "Torre");
        expect(withFiles(new SessionStore(), () => game().party()?.earth)).toBeUndefined();
        await borgo();
        await ok("move", "Ettore", "--to", "Borgo");
        expect(withFiles(new SessionStore(), () => game().party()?.earth)).toEqual({ name: "Borgo, Città Finta", ...anchor });
        expect(game().clock()).toBe(context.now().getTime());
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
        expect(said).toContain(".pmtiles file or one of this computer by its full path: it takes the place of the default ones, which are no longer tried.");
        expect(said).not.toContain("first in the list");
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

    it("CIT-13: street-maps written by hand: none asks no map of streets; one map alone is read as a list of one", async () => {
        appendFileSync(join(folder, "campaign.yaml"), "street-maps: none\n");
        await borgo();
        expect(asked(buildsList) + asked(mirror)).toBe(0);
        expect(existsSync(join(folder, "osm", "Borgo.json")) ? fileOf("Borgo").extract : undefined).toBeUndefined();
        const path = join(folder, "mappa.pmtiles");
        writeFileSync(path, archive);
        writeFileSync(join(folder, "campaign.yaml"), readFileSync(join(folder, "campaign.yaml"), "utf8").replace("street-maps: none", `street-maps: '${path}'`));
        await ok("write", "Borgo", "--set", "radius=0.9 km");
        expect(fileOf("Borgo").extract).toMatchObject({ source: "a file of this computer", build: "mappa.pmtiles" });
        expect(asked(buildsList) + asked(mirror)).toBe(0);
    });

    it("CIT-13: street-maps none from config is written none and asks no map; an emptied list, or [] by hand, is the default ones again; config says which", async () => {
        await ok("config", "street-maps", "none");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toMatch(/^street-maps: none$/m);
        expect(await ok("config", "street-maps")).toContain("street-maps: none (never asked");
        await borgo();
        expect(asked(buildsList) + asked(mirror)).toBe(0);
        const path = join(folder, "mappa.pmtiles");
        writeFileSync(path, archive);
        // A map added turns the maps on again, none gone; removed, the list is empty, the default ones.
        await ok("config", "street-maps", "--add", path);
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).not.toMatch(/^street-maps: none$|^ +- none$/m);
        await ok("write", "Borgo", "--set", "radius=0.9 km");
        expect(fileOf("Borgo").extract).toMatchObject({ source: "a file of this computer" });
        await ok("config", "street-maps", "--remove", path);
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toMatch(/^street-maps: \[\]$/m);
        expect(await ok("config", "street-maps")).toContain(`street-maps: ${buildsList}, ${mirror} (empty: the default ones)`);
        await ok("write", "Borgo", "--set", "radius=0.8 km");
        expect(fileOf("Borgo").extract).toMatchObject({ source: "Protomaps Basemap" });
        expect(asked(buildsList)).toBe(1);
    });

    it("CIT-13: street-maps [] written by hand is the default ones", async () => {
        appendFileSync(join(folder, "campaign.yaml"), "street-maps: []\n");
        expect(await borgo()).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(asked(buildsList)).toBe(1);
    });

    it("CIT-9: the centre is the first inhabited place the search gives, not a province of the same name before it, and said with where it is", async () => {
        const said = await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense"]', "--set", "real=Borgo, Paese Finto");
        expect(fileOf("Borgo").anchor).toEqual(anchor);
        expect(said).toContain(
            'Found on OpenStreetMap: Borgo, a city, in Regione Finta, Paese Finto. Borgo has its centre there: if that is another place, write Borgo, set real="<the place, its region and its country>".',
        );
        expect(said).not.toContain("It is no city");
        expect(new URL(web.asked.find((request) => request.url.includes("nominatim"))?.url ?? "").searchParams.get("limit")).toBe("10");
        // Said once, when the centre is taken.
        expect(await ok("write", "Borgo", "--set", "description=Di nuovo.")).not.toContain("Found on OpenStreetMap");
    });

    it("CIT-9: a search that finds only a province takes it, saying it is no city, and how to take another", async () => {
        const said = await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense"]', "--set", "real=Borgo, Provincia");
        expect(said).toContain("Found on OpenStreetMap: Borgo, a county, in Regione Finta, Paese Finto. It is no city, town or part of one. Borgo has its centre there: if that is another place");
        expect(toMetres(anchor, fileOf("Borgo").anchor ?? anchor)).toEqual({ east: expect.closeTo(30_000, 0), north: expect.closeTo(20_000, 0) });
    });

    it("CIT-10: a real city renamed keeps its streets: its file follows the page's", async () => {
        await borgo();
        await ok("rename", "Borgo", "Borgo Vecchio");
        expect(existsSync(join(folder, "osm", "Borgo.json"))).toBe(false);
        expect(fileOf("Borgo Vecchio").anchor).toEqual(anchor);
    });

    it("CIT-9: real on a place that is not a built town asks nothing, and says what makes it one", async () => {
        const said = await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", "real=Borgo, Città Finta");
        expect(said).toContain('Borgo has real, but only a town, with a radius and a fabric, takes streets from OpenStreetMap: give it a fabric in its environment, as add environment="fabric: dense".');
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

describe("a real city written without a position (CIT-9)", () => {
    beforeEach(campaign);

    const fabric = 'environment=["fabric: dense"]';

    function castello(): Promise<string>
    {
        return ok("write", "Castello", "--type", "place", "--set", "kind=city", "--set", "radius=500 m", "--set", fabric, "--set", "real=Castello, Città Finta");
    }

    it("CIT-9: the first real city of a map, written as a master wrote it in a playtest, stands at the map's centre, takes its streets, and the places after are searched", async () => {
        const said = await ok("write", "Borgo", "--type", "place", "--set", "kind=city", "--set", "radius=1 km", "--add", "environment=fabric: dense", "--set", "real=Borgo, Città Finta");
        expect(said).toContain('Borgo had no position: the first real city of its map, it stands at the map\'s centre, position="0 km E, 0 km N". To move it, write Borgo with another position');
        expect(said).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(said).not.toContain("a fabric in its environment");
        expect(await pointOf("Borgo")).toEqual({ east: 0, north: 0 });
        expect(await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo")).toContain("Found on OpenStreetMap: Taverna del Molo");
        await ok("write", "Stazione", "--type", "place", "--in", "Borgo", "--set", "position=at Piazza Nuova 7");
        const point = await pointOf("Stazione");
        expect(Math.hypot(point.east + 100, point.north - 320)).toBeLessThan(2);
    });

    it("CIT-9: the first real city takes the map's centre even when OpenStreetMap is not reached, and says the town stays invented", async () => {
        context = testContext(folder);
        const said = await ok("write", "Borgo", "--type", "place", "--set", "radius=1 km", "--set", fabric, "--set", "real=Borgo, Città Finta");
        expect(said).toContain('position="0 km E, 0 km N"');
        expect(said).toContain("Here the engine does not reach the web, where OpenStreetMap finds Borgo, Città Finta");
        expect(await pointOf("Borgo")).toEqual({ east: 0, north: 0 });
    });

    it("CIT-9: another real city of the map stands where it really is from one already placed, its centre searched once", async () => {
        await ok("write", "Borgo", "--type", "place", "--set", "position=2 km E, 1 km N", "--set", "radius=1 km", "--set", fabric, "--set", "real=Borgo, Città Finta");
        const before = asked("https://nominatim");
        const said = await castello();
        expect(said).toContain('Castello had no position: it stands where it really is, 5.8 km from Borgo, position="7 km E, 2 km S".');
        expect(said).toContain("Castello takes its streets from OpenStreetMap:");
        expect(asked("https://nominatim") - before).toBe(1);
        const centre = fileOf("Castello").anchor;
        expect(centre === undefined ? undefined : toMetres(anchor, centre)).toEqual({ east: expect.closeTo(5000, 0), north: expect.closeTo(-3000, 0) });
    });

    it("CIT-9: another real city whose search gives its province first stands where the town is, said with where it is", async () => {
        await ok("write", "Borgo", "--type", "place", "--set", "position=2 km E, 1 km N", "--set", "radius=1 km", "--set", fabric, "--set", "real=Borgo, Città Finta");
        const said = await ok("write", "Castello", "--type", "place", "--set", "radius=500 m", "--set", fabric, "--set", "real=Castello, Paese Finto");
        expect(said).toContain("Found on OpenStreetMap: Castello, a town, in Regione Finta, Paese Finto. Castello has its centre there");
        expect(said).toContain('it stands where it really is, 5.8 km from Borgo, position="7 km E, 2 km S".');
        const centre = fileOf("Castello").anchor;
        expect(centre === undefined ? undefined : toMetres(anchor, centre)).toEqual({ east: expect.closeTo(5000, 0), north: expect.closeTo(-3000, 0) });
    });

    it("CIT-9: another real city whose centre is not found stays without a position, and says why and what to write", async () => {
        await borgo();
        connect(["https://nominatim"]);
        const failed = await castello();
        expect(failed).toContain("OpenStreetMap's search failed (answered 502), so Castello has no position: the engine places a real city as far from Borgo as it really is.");
        expect(failed).toContain('Write Castello again to try, or give it one, such as position="40 km SE of [[Borgo]]".');
        expect(await ok("show", "Castello")).not.toContain("position:");
        connect();
        const unknown = await ok("write", "Castello", "--set", "real=Nessun Luogo");
        expect(unknown).toContain("OpenStreetMap knows no Nessun Luogo, so Castello has no position");
        expect(unknown).not.toContain("a fabric in its environment");
    });

    it("CIT-9: what a city lacks to be real is said, each cause its own, never a fabric to one that has it", async () => {
        const noRadius = await ok("write", "Borgo", "--type", "place", "--set", fabric, "--set", "real=Borgo, Città Finta");
        expect(noRadius).toContain('Borgo has real, but only a town, with a radius and a fabric, takes streets from OpenStreetMap: give it a radius, such as radius="2 km".');
        const noFabric = await ok("write", "Pieve", "--type", "place", "--set", "radius=1 km", "--set", "real=Borgo, Città Finta");
        expect(noFabric).toContain('give it a fabric in its environment, as add environment="fabric: dense".');
        expect(noFabric).not.toContain("radius=");
        expect(await ok("write", "Vuoto", "--type", "place", "--set", "real=Borgo, Città Finta")).toContain('give it a radius, such as radius="2 km", and a fabric in its environment');
        expect(web.asked).toEqual([]);
        const fixed = await ok("write", "Borgo", "--set", "radius=1 km");
        expect(fixed).toContain('Borgo had no position: the first real city of its map, it stands at the map\'s centre, position="0 km E, 0 km N".');
        expect(fixed).toContain("Borgo takes its streets from OpenStreetMap:");
    });

    it("CIT-9: at in a city that has real but is not real yet says why, and what to write on the city", async () => {
        await ok("write", "Bologna", "--type", "place", "--set", "kind=city", "--set", fabric, "--set", "real=Borgo, Città Finta");
        await ok("write", "Piazza", "--type", "place", "--in", "Bologna");
        const result = await runCommandLine(["write", "Piazza", "--set", "position=at Piazza Nuova 7"], context);
        expect(result.exitCode).not.toBe(0);
        expect(result.output).toContain('"at Piazza Nuova 7" is a position only in a real city, where OpenStreetMap finds the place, and Bologna has real, but only a town, with a radius and a fabric');
        expect(result.output).toContain('give it a radius, such as radius="2 km". Then write Piazza again.');
        expect(result.output).not.toContain("not in one");
    });

    it("CIT-9: outside real cities a town without a position gets none, and asks nothing", async () => {
        const said = await ok("write", "Paese", "--type", "place", "--set", "radius=1 km", "--set", fabric);
        expect(said).not.toContain("had no position");
        expect(await ok("show", "Paese")).not.toContain("position:");
        expect(web.asked).toEqual([]);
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

describe("a square of a real city (CIT-10, CIT-12)", () => {
    beforeEach(campaign);

    it("comes with its own shape, and is ground like any other: never a way, nor something a place keeps clear of", async () => {
        await borgo();
        const world = loadWorld(folder);
        const [laid] = realLaid(world, mapKey(world, world.pages.find((page) => page.name === "Borgo") as Page));
        const squares = laid.ways.filter((one) => one.line.kind === "square");
        expect(squares).toHaveLength(1);
        expect(squares[0].line).toMatchObject({ closed: true });
        const near = laid.ground.near({ east: 650, north: 700 }, 60).map((way) => laid.lineOf.get(way));
        expect(near.map((line) => line?.name)).toContain("Piazza Larga");
        expect(near.some((line) => line?.kind === "square")).toBe(false);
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

    it("CIT-11: a new quarter takes the inhabited place of its name before another found first, said with where it is", async () => {
        await ok("write", "Metropoli", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=4 km", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Borgo, Città Finta");
        const said = await ok("write", "Rione Sud", "--type", "place", "--set", "radius=300 m", "--in", "Metropoli");
        expect(said).toContain("Found on OpenStreetMap: Rione Sud, a suburb, in Borgo, Regione Finta, Paese Finto. Rione Sud stands");
        const point = await pointOf("Rione Sud");
        expect(Math.hypot(point.east + 300, point.north + 600)).toBeLessThan(2);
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

    const lunga = "Via Lunga".padEnd(100, "a");

    it("CIT-12: route walks along the real streets: their length, the minutes on foot by them, the streets in order with their turns, the straight line beside", async () => {
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        const said = await ok("route", "Angolo Nord");
        // 20 m to the avenue, 60 m west on it, 600 m north on Via Prima, 650 m west on Via Lunga, 50 m to the corner: never across the blocks.
        expect(said).toContain("Taverna del Molo to Angolo Nord, in Borgo: 1.4 km along the streets, about 18 minutes on foot; 949 m north-west in a straight line.");
        expect(said).toContain(`On foot: west along Corso Grande 60 m, then right into Via Prima 600 m, then left into ${lunga} 650 m.`);
        expect(said).toContain("Tell it as the character walks it, or as a local gives it: a landmark and a street or two that matter, not every turning.");
        expect(said).not.toContain("Across");
    });

    it("CIT-6, CIT-12: move in a real city says the walk along the streets, its main ones, and its minutes, by which the events on the way are judged", async () => {
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        await ok("advance", "--to", "day 1, 18:00");
        // Due within the walk's minutes, past those of the straight line.
        await ok("write", "Incontro", "--type", "event", "--set", "status=planned", "--set", "date=day 1, 18:15");
        const moved = await ok("move", "Ettore", "--to", "Angolo Nord");
        expect(moved).toContain(`Angolo Nord is 1.4 km from Taverna del Molo along Via Prima and ${lunga} (about 18 minutes on foot), 949 m north-west in a straight line, in Borgo`);
        expect(moved).toContain("Within those 18 minutes: Incontro is due at day 1, 18:15.");
    });

    it("CIT-12: a way of a page with its stops placed is walked as the real streets are", async () => {
        await ok("write", "Scorciatoia", "--type", "place", "--set", "kind=alley", "--set", "stops=[[Taverna del Molo]], [[Angolo Nord]]", "--in", "Borgo");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        const said = await ok("route", "Angolo Nord");
        expect(said).toContain("along the streets");
        expect(said).toContain("Scorciatoia");
        expect(said).not.toContain(lunga);
    });

    it("CIT-12: a place past 150 m from every way walks no street: the straight line, and the real streets it crosses, five at most, the most important first", async () => {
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

    it("CIT-10, CIT-12: the shores of the water come as open lines, never as ways, none of their sides on a seam of the tiles", async () => {
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        const extract = fileOf("Borgo").extract;
        const seams = tileSeams(extract as NonNullable<typeof extract>);
        const shown = JSON.parse(await ok("view", "--streets", "Borgo", "--json")) as { lines: { kind: string; closed: boolean; points: { x: number; y: number; }[]; }[]; };
        const shores = shown.lines.filter((line) => line.kind === "shore");
        const waters = extract?.lines.filter((line) => line.kind === "water") ?? [];
        const onSeam = (points: { east: number; north: number; }[]): number =>
            points.slice(1).filter((point, index) => (point.east === points[index].east && seams.east.includes(point.east)) || (point.north === points[index].north && seams.north.includes(point.north))).length;
        // The pond comes in two pieces, each with a side on the seam at 160 m west; the lake and its island whole.
        expect(seams.east).toContain(-160);
        expect(waters.reduce((count, line) => count + onSeam([...line.points, line.points[0]]), 0)).toBe(2);
        expect(shores.every((line) => !line.closed)).toBe(true);
        expect(shores.reduce((count, line) => count + onSeam(line.points.map((point) => ({ east: Math.round(point.x * 1000), north: Math.round(point.y * 1000) }))), 0)).toBe(0);
        expect(shores.filter((line) => line.points.some((point) => point.x === -0.2 || point.x === -0.12))).toHaveLength(2);
        expect(shores.filter((line) => line.points.some((point) => point.x === 0.15 || point.x === 0.22))).toHaveLength(2);
        const world = loadWorld(folder);
        const laid = realLaid(world, mapKey(world, world.pages.find((page) => page.name === "Borgo") as Page))[0];
        expect(laid.shores).toHaveLength(4);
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
        expect(waysOf(map, "Taverna del Molo")).toEqual(expect.arrayContaining([expect.objectContaining({ road: "Corso Grande", to: "Angolo Nord", km: 0.71 })]));
        expect(waysOf(map, "Angolo Nord")).toEqual(expect.arrayContaining([expect.objectContaining({ road: "Corso Grande", to: "Taverna del Molo", km: 0.71 })]));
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

    it("CIT-13: a map at an http address is not read, and the write says to give it with https", async () => {
        await ok("config", "street-maps", "--add", "http://example.org/mappa.pmtiles");
        expect(await borgo()).toContain("http://example.org/mappa.pmtiles: only an https address is read: write it with https://");
    });

    it("CIT-10: a real town past 25 km of radius, a country, asks nothing of the web, stays invented, and says the most and what to write", async () => {
        const before = web.asked.length;
        const said = await ok("write", "Italia", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=200 km", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Italia");
        expect(said).toContain("Italia is 200 km of radius, past the 25 km a real town takes: it stays an invented town, and nothing was asked of OpenStreetMap.");
        expect(said).toContain("real names a city, never a region or a country");
        expect(web.asked.length).toBe(before);
        expect(existsSync(join(folder, "osm"))).toBe(false);
    });

    it("CIT-10: a quarter past 5 km of radius in a large real city asks nothing, and says to write it smaller", async () => {
        await ok("write", "Metropoli", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=20 km", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Borgo, Città Finta");
        const before = web.asked.length;
        const said = await ok("write", "Periferia", "--type", "place", "--set", "position=0.5 km E of [[Metropoli]]", "--set", "radius=6 km", "--in", "Metropoli");
        expect(said).toContain("Periferia is 6 km of radius, past the 5 km a quarter of a real town takes: it has only the main ways of Metropoli.");
        expect(web.asked.length).toBe(before);
        expect(existsSync(join(folder, "osm", "Periferia.json"))).toBe(false);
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
        const real = { near: () => [], waters: lake.map((line) => line.points), islands: island.map((line) => line.points), rivers: [] };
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
        expect(said).toContain("New places in Borgo: a real one with no position, found by its name; an invented one at a street or an address; never a distance.");
        expect(await ok("write", "Borgo", "--set", "description=Di nuovo.")).not.toContain("New places in Borgo");
    });

    it("CIT-11: a position written as a distance goes, with a line that the engine finds the point", async () => {
        await borgo();
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        const said = await ok("write", "Bottega", "--type", "place", "--in", "Borgo", "--set", "position=200 m N of [[Taverna del Molo]]");
        expect(said).toContain('In a real city the engine finds the point: leave position out, or set position="at <its name or address>".');
        expect(await pointOf("Bottega")).toEqual({ east: 60, north: 220 });
    });

    it("CIT-3, POS-9: a real city's shore is in its file: write never asks it, and near a sea only painted puts a place at an address or on a street", async () => {
        expect(await borgo()).not.toContain("Water: a region");
        await ok("write", "Mare", "--type", "place", "--add", "hexes=0 km E, 0 km N", "--add", "environment=biome: water");
        const result = await runCommandLine(["write", "Banchina", "--type", "place", "--in", "Borgo", "--set", "position=near [[Mare]]"], context);
        expect(result.output).toBe(
            "Mare is painted in hexes of 6 km, with no point beside Borgo: near takes a place with one. Borgo is a real city, whose shore is in its file: put Banchina at an address or on a street by the water, "
                + 'such as write Banchina, set position="at <its address>", or position="on <a street of the waterfront>". Nothing changed.',
        );
    });

    it("CIT-3: a port in a real city whose file has water, a lake and a river, is never told the town has none", async () => {
        await borgo();
        expect(await ok("write", "Molo Vecchio", "--type", "place", "--set", "kind=port", "--in", "Borgo")).not.toMatch(/has no (water|shore)/);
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

    it("CIT-11, CIT-3: an address whose street OpenStreetMap knows but not its number goes along that street, as on it, and says so", async () => {
        await borgo();
        const said = await ok("write", "Casa di Giulia", "--type", "place", "--in", "Borgo", "--set", "position=at Via Seconda 99");
        expect(said).toContain("OpenStreetMap knows Via Seconda, not the number 99 on it: Casa di Giulia is put along it, as on [[Via Seconda]].");
        expect(said).toContain('If its door is elsewhere on it, write Casa di Giulia, set position="on [[Via Seconda]], near [[<a place by it>]]".');
        expect(said).not.toContain("Found on OpenStreetMap");
        const point = await pointOf("Casa di Giulia");
        // Beside the street, as on it from the city's middle: never at the point the geocoder gave for the street, 900 m west.
        expect(Math.abs(point.north - 300)).toBeLessThan(30);
        expect(Math.abs(point.east)).toBeLessThan(300);
    });

    it("CIT-11: a place named as the street it is found as is told that the street is the map's already", async () => {
        await borgo();
        const said = await ok("write", "Via Terza", "--type", "place", "--in", "Borgo", "--set", "position=at Via Terza");
        expect(said).toContain("Via Terza is a street of the map already: this place is a spot on it, named for what is there, such as a shop or a portico.");
        expect(await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo")).not.toContain("a street of the map already");
    });

    it("CIT-11: what OpenStreetMap found is said in words, a street as a street, its name once; a square found as itself is no street of the map", async () => {
        await borgo();
        expect(await ok("write", "Via Terza", "--type", "place", "--in", "Borgo", "--set", "position=at Via Terza")).toContain("Found on OpenStreetMap: Via Terza, a street. Via Terza stands");
        const square = await ok("write", "Piazza Larga", "--type", "place", "--in", "Borgo");
        expect(square).toContain("Found on OpenStreetMap: Piazza Larga, a pedestrian street or square. Piazza Larga stands");
        expect(square).not.toContain("a street of the map already");
    });

    it("CIT-11, CIT-3: an address on a street across a river from the city's middle goes along it, as on that street; a bridge away is no other bank", async () => {
        await borgo();
        const said = await ok("write", "Casa di Giulia", "--type", "place", "--in", "Borgo", "--set", "position=at Via Oltre 18");
        expect(said).toContain("OpenStreetMap knows Via Oltre, not the number 18 on it: Casa di Giulia is put along it, as on [[Via Oltre]].");
        expect(Math.abs((await pointOf("Casa di Giulia")).north - 480)).toBeLessThan(30);
        expect(await ok("write", "Bottega", "--type", "place", "--in", "Borgo", "--set", "position=on Via Oltre")).toContain("Bottega stands on the");
        const point = await pointOf("Bottega");
        expect(Math.abs(point.north - 480)).toBeLessThan(30);
        expect(point.east).toBeLessThan(-600);
    });

    it("CIT-11: an address on a street with no free point is never refused: it goes beside the street where OpenStreetMap has it", async () => {
        await borgo();
        expect(await runCommandLine(["write", "Banco", "--type", "place", "--in", "Borgo", "--set", "position=on Via Doppia"], context)).toMatchObject({ exitCode: 1 });
        const said = await ok("write", "Casa di Marco", "--type", "place", "--in", "Borgo", "--set", "position=at Via Doppia 5");
        expect(said).toContain("OpenStreetMap knows Via Doppia, not the number 5 on it: Casa di Marco is put along it, as on [[Via Doppia]].");
        expect(said).toContain("Casa di Marco stands on the north side of Via Doppia.");
        expect(await pointOf("Casa di Marco")).toEqual({ east: 650, north: -638 });
    });

    it("CIT-13: with the search of places off, write says so and how to turn it on, never that writing again searches", async () => {
        await ok("config", "place-server", "off");
        const town = await borgo();
        expect(town).toContain(
            "campaign.yaml turns the search of places off (place-server: off); config place-server none turns it on, with the engine's own. Meanwhile the engine cannot find where Borgo, Città Finta is: Borgo stays an invented town.",
        );
        const place = await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        expect(place).toContain("Borgo has no centre from OpenStreetMap, so Taverna del Molo was not searched: Taverna del Molo is placed as in an invented town.");
        expect(place).toContain("turns it on, with the engine's own, then write Borgo again.");
        expect(place).not.toContain("looks for it");
        expect(web.asked).toEqual([]);
        await ok("config", "place-server", "none");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).not.toContain("place-server");
        expect(await ok("write", "Borgo", "--set", "description=Di nuovo.")).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(web.asked.filter((request) => request.url.startsWith("https://nominatim.openstreetmap.org/search?"))).toHaveLength(1);
    });

    it("CIT-11: outside a real city, none of these words", async () => {
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await ok("write", "Molo", "--type", "place", "--set", "position=100 m W of [[Vellmar]]", "--in", "Vellmar");
        const said = await ok("write", "Bottega", "--type", "place", "--in", "Vellmar", "--set", "position=200 m N of [[Molo]]");
        const refused = await runCommandLine(["write", "Banco", "--type", "place", "--in", "Vellmar", "--set", "position=on the market"], context);
        expect(`${said}\n${refused.output}`).not.toMatch(/real city|street of the map|OpenStreetMap/);
    });
});

describe("a place that comes into a real city after it was written (CIT-11)", () => {
    beforeEach(campaign);

    const remedy = (name: string): string => `To give it one, write ${name}, set position="at <its name on the map, or its address>", or position="on <a street>", or position="near [[<a place>]]".`;

    /** A place written outside any town, with no position. */
    async function outside(name: string): Promise<void>
    {
        await ok("write", name, "--type", "place");
    }

    it("CIT-11: a place moved into a real city is searched by its title and stands where OpenStreetMap has it, said, with its line in the log", async () => {
        await borgo();
        await outside("Taverna del Molo");
        const said = await ok("move", "Taverna del Molo", "--to", "Borgo");
        expect(said).toContain("Moved Taverna del Molo: now in Borgo");
        expect(said).toContain("Found on OpenStreetMap: Taverna del Molo, a pub, Corso Grande 3. Taverna del Molo stands");
        expect(said).toContain('If it is another place, write Taverna del Molo, set position="at <its name or address>"');
        const point = await pointOf("Taverna del Molo");
        expect(Math.hypot(point.east - 60, point.north - 20)).toBeLessThan(2);
        expect(readLog(folder).at(-1)).toMatchObject({ type: "page-updated", data: { page: "Taverna del Molo", why: "found on OpenStreetMap in Borgo" } });
    });

    it("CIT-11: a place moved into a real city that OpenStreetMap does not have stays without a position, as a ship would, and the move says how to give it one", async () => {
        await borgo();
        await outside("Nave");
        const said = await ok("move", "Nave", "--to", "Borgo");
        expect(said).toContain(`OpenStreetMap has no Nave in Borgo: Nave has no point there. ${remedy("Nave")}`);
        expect(await ok("show", "Nave")).not.toContain("position:");
    });

    it("CIT-11: moved out and in again, a place asks nothing new: the empty answer is saved", async () => {
        await borgo();
        await outside("Nave");
        await outside("Mare");
        await ok("move", "Nave", "--to", "Borgo");
        await ok("move", "Nave", "--to", "Mare");
        const before = web.asked.length;
        expect(await ok("move", "Nave", "--to", "Borgo")).toContain("OpenStreetMap has no Nave in Borgo");
        expect(web.asked.length).toBe(before);
    });

    it("CIT-11: a place moved into an invented town, with a real city on the map, moves as before: no search, no point, no word of OpenStreetMap", async () => {
        await borgo();
        await ok("write", "Vellmar", "--type", "place", "--set", "position=5 km E, 5 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await outside("Taverna del Molo");
        const before = web.asked.length;
        const said = await ok("move", "Taverna del Molo", "--to", "Vellmar");
        expect(said).not.toMatch(/OpenStreetMap|position/);
        expect(web.asked.length).toBe(before);
        expect(await ok("show", "Taverna del Molo")).not.toContain("position:");
    });

    it("CIT-11, CIT-13: with the search of places off a move asks nothing, and says why the place has no point and how to give it one", async () => {
        await borgo();
        await ok("config", "place-server", "off");
        await outside("Taverna del Molo");
        const before = web.asked.length;
        const said = await ok("move", "Taverna del Molo", "--to", "Borgo");
        expect(said).toContain(
            `campaign.yaml turns the search of places off (place-server: off); config place-server none turns it on, with the engine's own, so Taverna del Molo was not searched in Borgo and has no point there. ${
                remedy("Taverna del Molo")
            }`,
        );
        expect(web.asked.length).toBe(before);
        expect(await ok("show", "Taverna del Molo")).not.toContain("position:");
    });

    it("CIT-11: a move whose time ran out says the place was not searched, and how to give it a point", async () => {
        await borgo();
        await outside("Taverna del Molo");
        context = { ...context, signal: AbortSignal.abort() };
        expect(await ok("move", "Taverna del Molo", "--to", "Borgo")).toContain(
            `The time for this command's requests ran out before Taverna del Molo was searched in Borgo: it has no point there. ${remedy("Taverna del Molo")}`,
        );
    });

    it("CIT-11: a place added to contains of a real city stands where OpenStreetMap has it; one it does not have is placed as in any town (CIT-3)", async () => {
        await borgo();
        await outside("Taverna del Molo");
        await outside("Bottega Inventata");
        const found = await ok("write", "Borgo", "--add", "contains=[[Taverna del Molo]]");
        expect(found).toContain("Found on OpenStreetMap: Taverna del Molo, a pub, Corso Grande 3. Taverna del Molo stands");
        const point = await pointOf("Taverna del Molo");
        expect(Math.hypot(point.east - 60, point.north - 20)).toBeLessThan(2);
        const invented = await ok("write", "Borgo", "--add", "contains=[[Bottega Inventata]]");
        expect(invented).toContain("OpenStreetMap has no Bottega Inventata in Borgo: Bottega Inventata is invented, placed as in any town.");
        expect(invented).toContain("Bottega Inventata stands");
        expect(await ok("show", "Bottega Inventata")).toContain("position:");
    });

    it("CIT-11: a city written real with a place added to contains in the same write searches it once its centre is there, never on invented ground first", async () => {
        await outside("Taverna del Molo");
        const said = await ok(
            "write",
            "Borgo",
            "--type",
            "place",
            "--set",
            "position=0 km E, 0 km N",
            "--set",
            "radius=1 km",
            "--set",
            'environment=["fabric: dense", "biome: plains"]',
            "--set",
            "real=Borgo, Città Finta",
            "--add",
            "contains=[[Taverna del Molo]]",
        );
        expect(said).toContain("Borgo takes its streets from OpenStreetMap:");
        expect(said).toContain("Found on OpenStreetMap: Taverna del Molo, a pub, Corso Grande 3.");
        const point = await pointOf("Taverna del Molo");
        expect(Math.hypot(point.east - 60, point.north - 20)).toBeLessThan(2);
        expect(readLog(folder).filter((entry) => entry.type === "page-updated" && entry.data.page === "Taverna del Molo")).toHaveLength(1);
    });

    it("CIT-11: a city written real without the web places a place added to contains as in any town, as before", async () => {
        context = testContext(folder);
        await outside("Taverna del Molo");
        await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense"]', "--set", "real=Borgo, Città Finta", "--add", "contains=[[Taverna del Molo]]");
        expect(await ok("show", "Taverna del Molo")).toContain("position:");
    });

    it("CIT-11: the places with no position a town holds when it becomes real are searched: found, at their true point; not found, without one, and how to give it", async () => {
        await ok("write", "Borgo", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await outside("Taverna del Molo");
        await outside("Nave");
        await ok("move", "Taverna del Molo", "--to", "Borgo");
        await ok("move", "Nave", "--to", "Borgo");
        expect(await ok("show", "Taverna del Molo")).not.toContain("position:");
        const said = await ok("write", "Borgo", "--set", "real=Borgo, Città Finta");
        expect(said).toContain("Found on OpenStreetMap: Taverna del Molo, a pub, Corso Grande 3.");
        expect(said).toContain(`OpenStreetMap has no Nave in Borgo: Nave has no point there. ${remedy("Nave")}`);
        const point = await pointOf("Taverna del Molo");
        expect(Math.hypot(point.east - 60, point.north - 20)).toBeLessThan(2);
        expect(await ok("show", "Nave")).not.toContain("position:");
        // Written again, the city is real already: nothing searched anew, nothing said.
        const before = web.asked.length;
        expect(await ok("write", "Borgo", "--set", "description=Di nuovo.")).not.toContain("Nave");
        expect(web.asked.length).toBe(before);
    });

    it("CIT-11: a town with no position that becomes real takes its centre and searches the places it holds all the same", async () => {
        await ok("write", "Borgo", "--type", "place");
        await outside("Taverna del Molo");
        await ok("move", "Taverna del Molo", "--to", "Borgo");
        const said = await ok("write", "Borgo", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Borgo, Città Finta");
        expect(said).toContain("Found on OpenStreetMap: Taverna del Molo, a pub, Corso Grande 3.");
        const point = await pointOf("Taverna del Molo");
        expect(Math.hypot(point.east - 60, point.north - 20)).toBeLessThan(2);
    });

    it("CIT-11: a second real city with no position, placed by its centre, searches the places it holds as the first does", async () => {
        await borgo();
        await ok("write", "Castello", "--type", "place");
        await outside("Nave");
        await ok("move", "Nave", "--to", "Castello");
        const said = await ok("write", "Castello", "--set", "kind=city", "--set", "radius=500 m", "--set", 'environment=["fabric: dense", "biome: plains"]', "--set", "real=Castello, Città Finta");
        expect(said).toContain(`OpenStreetMap has no Nave in Castello: Nave has no point there. ${remedy("Nave")}`);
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

describe("the trail in a real city (CIT-12)", () => {
    type Trail = { x: number; y: number; via?: { x: number; y: number; }[]; }[];
    type Lines = { lines: { points: { x: number; y: number; }[]; }[]; };

    async function trail(): Promise<Trail>
    {
        return (JSON.parse(await ok("view", "--map", "--json")) as { trail: Trail; }).trail;
    }

    /** How far a point is from the nearest of the lines, in metres. */
    function offLines(point: { x: number; y: number; }, lines: Lines["lines"]): number
    {
        const metres = (one: { x: number; y: number; }): { east: number; north: number; } => ({ east: one.x * 1000, north: one.y * 1000 });
        return Math.min(...lines.map((line) => distanceToLine(metres(point), line.points.map(metres))));
    }

    function length(points: { x: number; y: number; }[]): number
    {
        return points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
    }

    beforeEach(async () => {
        await campaign();
        await borgo();
    });

    it("CIT-12: between two places of a real city the trail follows the walk along the streets, on them, as long as the walk, not the straight line", async () => {
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        await ok("write", "Angolo Nord", "--type", "place", "--in", "Borgo");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        await ok("move", "Ettore", "--to", "Angolo Nord");
        const [taverna, angolo] = await trail();
        expect(taverna.via).toBeUndefined();
        const via = angolo.via ?? [];
        const streets = (JSON.parse(await ok("view", "--streets", "Borgo", "--json")) as Lines).lines;
        expect(via.length).toBeGreaterThan(2);
        expect(via.every((point) => offLines(point, streets) < 1)).toBe(true);
        // 20 m to the avenue, 60 m on it, 600 m on Via Prima, 650 m on Via Lunga, 50 m to the corner: the 1.4 km route says, never the 949 m across.
        expect(length([taverna, ...via, angolo])).toBeCloseTo(1.38, 3);
    });

    it("CIT-12: where no way joins the two places the trail goes straight", async () => {
        // Via Doppia stands apart from every other street.
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        await ok("write", "Bottega Doppia", "--type", "place", "--in", "Borgo", "--set", "position=at Via Doppia 5");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        await ok("move", "Ettore", "--to", "Bottega Doppia");
        const points = await trail();
        expect(points).toHaveLength(2);
        expect(points.some((point) => point.via !== undefined)).toBe(false);
    });

    it("CIT-12: a walk that passes through a quarter the character does not know leaves the trail straight, never showing its streets", async () => {
        for (const [name, position] of [["Rione Est", "0.2 km E, 0 km N"], ["Rione Ovest", "0.6 km W, 0.6 km N"], ["Rione Mezzo", "0 km E, 0.3 km N"]]) {
            await ok("write", name, "--type", "place", "--set", `position=${position}`, "--set", "radius=400 m", "--in", "Borgo");
        }

        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Rione Est");
        await ok("write", "Angolo Nord", "--type", "place", "--in", "Rione Ovest");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        await ok("move", "Ettore", "--to", "Angolo Nord");
        const map = JSON.parse(await ok("view", "--map", "--json")) as { trail: Trail; places: { name: string; }[]; };
        expect(map.places.map((place) => place.name)).not.toContain("Rione Mezzo");
        expect(map.trail).toHaveLength(2);
        expect(map.trail.some((point) => point.via !== undefined)).toBe(false);
    });

    it("CIT-12: the same walk within quarters it knows follows the streets", async () => {
        for (const [name, position] of [["Rione Est", "0.2 km E, 0 km N"], ["Rione Ovest", "0.6 km W, 0.6 km N"], ["Rione Mezzo", "0 km E, 0.3 km N"]]) {
            await ok("write", name, "--type", "place", "--set", `position=${position}`, "--set", "radius=400 m", "--in", "Borgo");
        }

        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Rione Est");
        await ok("write", "Angolo Nord", "--type", "place", "--in", "Rione Ovest");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        await ok("move", "Ettore", "--to", "Rione Mezzo");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        await ok("move", "Ettore", "--to", "Angolo Nord");
        const last = (await trail()).at(-1);
        expect(last?.via?.length).toBeGreaterThan(2);
    });

    it("CIT-12: outside real cities, and from a real city to a town that is not, the trail is its points alone", async () => {
        await ok("write", "Vellmar", "--type", "place", "--set", "position=5 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
        await ok("write", "Molo", "--type", "place", "--set", "position=100 m W of [[Vellmar]]", "--in", "Vellmar");
        await ok("write", "Bottega", "--type", "place", "--in", "Vellmar", "--set", "position=200 m N of [[Molo]]");
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        await ok("move", "Ettore", "--to", "Molo");
        await ok("move", "Ettore", "--to", "Bottega");
        await ok("move", "Ettore", "--to", "Taverna del Molo");
        expect(await trail()).toEqual([{ x: 4.9, y: 0 }, { x: 4.9, y: 0.2 }, { x: 0.06, y: 0.02 }]);
    });
});

describe("the geocoder the project's site names (CIT-13)", () => {
    const siteFile = "https://stefanocaronia.github.io/rpg-engine/place-server.json";
    let home: string;
    let site: string | Error;

    beforeEach(async () => {
        home = makeTempFolder();
        site = JSON.stringify({ server: "https://geo.example.org/search" });
        const download = web.download;
        context = {
            ...context,
            home,
            download: async (url, most, signal, headers) => {
                if (url !== siteFile) {
                    return download(url, most, signal, headers);
                }

                web.asked.push({ url, ...(headers?.["User-Agent"] === undefined ? {} : { agent: headers["User-Agent"] }) });

                if (site instanceof Error) {
                    throw site;
                }

                return new TextEncoder().encode(site);
            },
        };
        await campaign();
    });

    afterEach(() => removeFolder(home));

    function searchHosts(): string[]
    {
        return web.asked.filter((request) => new URL(request.url).searchParams.has("q")).map((request) => new URL(request.url).host);
    }

    it("a search asks the geocoder the site names; the site is asked once a day, with nothing but its address and the engine's name", async () => {
        await borgo();
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        expect(searchHosts()).toEqual(["geo.example.org", "geo.example.org"]);
        expect(web.asked.filter((request) => request.url === siteFile)).toEqual([{ url: siteFile, agent: expect.stringMatching(/^rpg-engine\/\S+ \(\+https:\/\/github\.com\/stefanocaronia\/rpg-engine\)$/) as string }]);
        expect(JSON.parse(readFileSync(join(home, "place-server.json"), "utf8"))).toEqual({ checked: "2026-10-02T10:00:00.000Z", server: "https://geo.example.org/search" });
        context.now = () => new Date("2026-10-03T10:00:01Z");
        site = JSON.stringify({ server: "https://other.example.org/search" });
        await ok("write", "Bottega Inventata", "--type", "place", "--in", "Borgo");
        expect(asked(siteFile)).toBe(2);
        expect(searchHosts().at(-1)).toBe("other.example.org");
    });

    it("while the site does not answer, or says nothing readable, the last it named, else OpenStreetMap's; asked again only a day later", async () => {
        site = new Error(`${siteFile} did not answer`);
        await borgo();
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        expect(searchHosts()).toEqual(["nominatim.openstreetmap.org", "nominatim.openstreetmap.org"]);
        expect(asked(siteFile)).toBe(1);
        writeFileSync(join(home, "place-server.json"), JSON.stringify({ checked: "2026-10-01T09:00:00.000Z", server: "https://kept.example.org/search" }));
        site = '{ "server": "http://plain.example.org/search" }';
        await ok("write", "Bottega Inventata", "--type", "place", "--in", "Borgo");
        expect(asked(siteFile)).toBe(2);
        expect(searchHosts().at(-1)).toBe("kept.example.org");
        expect(JSON.parse(readFileSync(join(home, "place-server.json"), "utf8"))).toEqual({ checked: "2026-10-02T10:00:00.000Z", server: "https://kept.example.org/search" });
    });

    it("the player's place-server wins: the site is never asked", async () => {
        await ok("config", "place-server", "https://mine.example.org/search");
        await borgo();
        expect(searchHosts()).toEqual(["mine.example.org"]);
        expect(asked(siteFile)).toBe(0);
        await ok("config", "place-server", "none");
        await ok("write", "Taverna del Molo", "--type", "place", "--in", "Borgo");
        expect(searchHosts()).toEqual(["mine.example.org", "geo.example.org"]);
        expect(asked(siteFile)).toBe(1);
    });

    it("a search another process sent 400 ms before makes this one wait the rest of the second, by the file they share", async () => {
        writeFileSync(join(home, "last-place-search"), String(context.now().getTime() - 400));
        await borgo();
        expect(pauses).toEqual([600]);
        expect(Number(readFileSync(join(home, "last-place-search"), "utf8"))).toBe(context.now().getTime() + 600);
    });
});
