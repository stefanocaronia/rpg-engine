// The World map as the page works it out (D-318): what is a point and what an area, the ways of a place, the hexes, the labels, the scale; the page's
// symbols and biomes are the engine's (POS-7).
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import type { MapPoint, WorldMap } from "../src/dashboard/data.ts";
import { biomes as pageBiomes, placeKinds as pageKinds } from "../src/dashboard/parts/map-symbols.ts";
import { cutLine, meander, streetKinds as pageStreetKinds, trailCourse, waterWidths as pageWaterWidths, wayShapes } from "../src/dashboard/world/map/courses.ts";
import { hexAcross, hexAt, hexesOf, liftedOf, marksOf, nameShares, regionEdges } from "../src/dashboard/world/map/fog.ts";
import { hexCentre } from "../src/dashboard/world/map/geography.ts";
import { isBuilt, mapKey, mapLayout, mapNameOf, mapPart, mapShown, mapTitle, partyDrawnAt, placesKnown, shownSpots, townAt, townOfName, townOpen, townOpens, waysOf, wayTown } from "../src/dashboard/world/map/layout.ts";
import { coveredMarks, fading, freeWayNames, namedInTowns, nameRun, placeAreaLabels, placedBox, placeLabels, riverOutline, spreadMarks, visiblePart } from "../src/dashboard/world/map/screen.ts";
import { clampScale, farthest, heldView, hexStrength, lengthText, nearest, pinchedView, scaleBar, townView, waterAsCircles, worldNearest, zoomedView } from "../src/dashboard/world/map/view.ts";
import { fabricLook, fabrics as pageFabrics, wayWidths } from "../src/dashboard/world/town/blocks.ts";
import { biomes, fabrics, placeKinds, streetKinds, waterWidths } from "../src/map/index.ts";

type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown; }; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { Drawing } = await import(new URL("../src/dashboard/world/map/drawing.tsx", import.meta.url).href) as { Drawing: (props: Record<string, unknown>) => Node; };

// Guado at the centre in the Colli, a hills region; Rocca 20 km north; the road Guado –8– (a stop the character does not know) –12– Rocca, then on toward
// another; the Locanda inside Guado; the party at Guado.
const map: WorldMap = {
    unit: { name: "km", km: 1 },
    maps: [{ name: "Valle", main: true }],
    places: [
        { name: "Guado", kind: "village", x: 0, y: 0, within: ["Colli"], from: { km: 0 } },
        { name: "Colli", x: 1, y: 0, within: [], radius: 6, biome: "hills" },
        { name: "Rocca", kind: "castle", x: 0, y: 20, within: [], from: { km: 20, direction: "north" } },
        { name: "Locanda", kind: "inn", within: ["Guado", "Colli"] },
    ],
    roads: [{ name: "Strada", kind: "road", points: [{ name: "Guado", x: 0, y: 0, km: 0 }, { x: 0, y: 8, km: 8 }, { name: "Rocca", x: 0, y: 20, km: 12 }], after: { x: 0, y: 23 } }],
    party: { x: 0, y: 0, place: "Guado" },
    trail: [{ x: 0, y: 20 }, { x: 0, y: 0 }],
};

describe("the world map's drawing (D-318)", () => {
    it("draws as points the places with one, as areas the regions; a place inside another is in its card", () => {
        const layout = mapLayout(map);
        expect(layout.spots.map((spot) => spot.name)).toEqual(["Guado", "Rocca"]);
        expect(layout.regions.map((region) => region.name)).toEqual(["Colli"]);
        expect(layout.inside("Guado").map((place) => place.name)).toEqual(["Locanda"]);
        expect(layout.partySpot?.name).toBe("Guado");
    });

    it("gives a place's ways to the next stop the character knows, the km summed over the ones it does not; past them, no distance", () => {
        expect(waysOf(map, "Guado")).toEqual([{ road: "Strada", kind: "road", to: "Rocca", km: 20 }]);
        // From Rocca back to Guado, and on toward a stop it does not know.
        expect(waysOf(map, "Rocca")).toEqual([{ road: "Strada", kind: "road", to: "Guado", km: 20 }, { road: "Strada", kind: "road" }]);
    });

    it("draws hexes 6 km wide, doubled as the map goes farther; a place lights the hex it stands in, the region colours its own", () => {
        expect([hexAcross(10), hexAcross(3), hexAcross(2), hexAcross(0.5)]).toEqual([6, 12, 12, 48]);
        const layout = mapLayout(map);
        const ways = wayShapes(map);
        const lifted = liftedOf(map, layout, ways, [trailCourse(map.trail, ways)]);
        const near = hexesOf({ x: 0, y: 10, s: 10 }, 400, 400, lifted, layout.regions);
        const at = (x: number, y: number) => hexAt(near.hexes, { x, y });
        expect(at(0, 20)).toMatchObject({ lit: true });
        expect(at(1, 0)).toMatchObject({ lit: true, biome: "hills" });
        expect(at(18, 10)).toMatchObject({ lit: false });
        // Far away the hexes are 48 km wide: Rocca still lights the one it stands in.
        const far = hexesOf({ x: 0, y: 10, s: 0.5 }, 400, 400, lifted, layout.regions);
        expect(far.across).toBe(48);
        expect(far.hexes.filter((hex) => hex.lit).some((hex) => Math.hypot(hex.x, hex.y - 20) <= 48 / Math.sqrt(3))).toBe(true);
        // Galleries 28 km wide with a lake below their middle: their name goes over their own hexes, never on the lake; a plain the lake covers goes anywhere.
        const galleries = { name: "Gallerie", x: 0, y: 0, within: [], radius: 14, biome: "mountains" };
        const lake = { name: "Lago", x: 0, y: -8, within: [], radius: 6, biome: "water" };
        const plain = { name: "Piana", x: 0, y: -8, within: [], radius: 6.5, biome: "plains" };
        const nothing = { circles: [], lines: [] };
        expect(nameShares(galleries, hexesOf({ x: 0, y: 0, s: 10 }, 600, 600, nothing, [galleries, lake]).hexes)).toEqual([0.55, 0, 0.8]);
        expect(nameShares(plain, hexesOf({ x: 0, y: 0, s: 10 }, 600, 600, nothing, [plain, lake]).hexes)).toEqual([-0.55, 0.55, 0, -0.8, 0.8]);
    });

    it("puts a name right of its mark, else left, above or below, the heaviest first; one with no room is hidden", () => {
        const wishes = [
            { text: "Rocca", x: 100, y: 100, r: 10, size: 14, weight: 1 },
            { text: "Guado", x: 150, y: 100, r: 10, size: 14, weight: 9 },
        ];
        const marks = [{ x: 90, y: 90, width: 20, height: 20 }, { x: 140, y: 90, width: 20, height: 20 }];
        const [rocca, guado] = placeLabels(wishes, marks, [], 400, 300);
        expect(guado).toMatchObject({ anchor: "start", hidden: false });
        // Right of Rocca is Guado's mark: its name goes left.
        expect(rocca).toMatchObject({ anchor: "end", hidden: false });
        expect(placeLabels([{ text: "Lontano", x: 10, y: 10, r: 10, size: 14, weight: 1 }], [], [{ x: 0, y: 0, width: 400, height: 300 }], 400, 300)[0].hidden).toBe(true);
        expect(placeAreaLabels([{ points: [{ x: 200, y: 100 }, { x: 200, y: 200 }], width: 80, height: 20 }], [{ x: 150, y: 80, width: 100, height: 30 }], [], 400, 300)).toEqual([{ x: 200, y: 200 }]);
    });

    it("writes a way's name along its longest stretch, upright; a scale and lengths in the player's units", () => {
        // The longest run between two stops, turned to read from left to right; none shorter than asked.
        expect(nameRun([{ x: 300, y: 0 }, { x: 150, y: 5 }, { x: 0, y: 0 }, { x: 0, y: 50 }], [0, 2, 3], 100)).toEqual([{ x: 0, y: 0 }, { x: 150, y: 5 }, { x: 300, y: 0 }]);
        expect(nameRun([{ x: 0, y: 0 }, { x: 50, y: 0 }], [0, 1], 100)).toBeUndefined();
        expect(lengthText(20, map.unit)).toBe("20 km");
        expect(lengthText(1.5, { name: "mi", km: 1.5 })).toBe("1 mile");
        expect(scaleBar(10, map.unit)).toEqual({ value: 10, width: 100 });
        expect(scaleBar(10, { name: "mi", km: 1.5 })).toEqual({ value: 5, width: 75 });
    });

    it("draws the ways by hand: through every point of the road, the same at every drawing, off the straight line between them; tails beyond the known ends", () => {
        const [road] = wayShapes(map);
        expect(road.stops.map((stop) => road.course[stop])).toEqual(map.roads[0].points.map((point) => ({ x: point.x, y: point.y, ...(point.name === undefined ? {} : { name: point.name }), km: point.km })));
        expect(wayShapes(map)[0].course).toEqual(road.course);
        expect(road.course.some((point) => Math.abs(point.x) > 0.05)).toBe(true);
        // Toward the stop beyond Rocca the road goes on into the fog, 9 km.
        expect(road.tails).toHaveLength(1);
        expect(road.tails[0].course.at(-1)?.y).toBeCloseTo(29);
        expect(meander([{ x: 0, y: 0 }, { x: 10, y: 0 }], "river", "Fiume").course).not.toEqual(meander([{ x: 0, y: 0 }, { x: 10, y: 0 }], "river", "Torrente").course);
        // The trail goes along the road where it went by it.
        expect(trailCourse(map.trail, [road]).length).toBeGreaterThan(map.trail.length);
        // A stretch walked there and back in the open is one course, the same wandering from either end.
        const there = trailCourse([{ x: 0, y: 0 }, { x: 9, y: 4 }], []);
        const back = trailCourse([{ x: 9, y: 4 }, { x: 0, y: 0 }], []);
        expect(back.toReversed()).toEqual(there);
        expect(there.length).toBeGreaterThan(2);
        // In a real city the trail follows the engine's walk along the streets as it is, even where a way drawn joins the same two points (CIT-12).
        const via = [{ x: 0.4, y: 3 }, { x: -0.3, y: 6 }];
        expect(trailCourse([{ x: 0, y: 0 }, { x: 0, y: 8, via }, { x: 9, y: 4 }], [road]).slice(0, 4)).toEqual([{ x: 0, y: 0 }, ...via, { x: 0, y: 8, via }]);
    });

    it("takes a road round a lake as the lake is drawn, never across its hexes, and a river through it; a river and a road between the same places meet only there", () => {
        // A lake 8 km wide halfway between two villages 24 km apart, a road straight across it, a river from one village to the other and a road along it.
        const ends = [{ name: "Ovest", x: 0, y: 0, km: 0 }, { name: "Est", x: 24, y: 0, km: 30 }];
        const lake = { name: "Lago", x: 12, y: 0, within: [], radius: 4, biome: "water" };
        const [road, river] = wayShapes({ ...map, places: [lake], roads: [{ name: "Strada", kind: "road", points: ends }, { name: "Fiume", kind: "river", points: ends }] });
        const lakeHexes = (point: MapPoint): boolean => Math.hypot(nearestHex(point).x - 12, nearestHex(point).y) <= 4;
        expect(road.course.some(lakeHexes)).toBe(false);
        expect(road.stops.map((stop) => road.course[stop].x)).toEqual([0, 24]);
        expect(river.course.some(lakeHexes)).toBe(true);
        // Between two places on its shore 3 km apart, the road swings out only a little.
        const [shore] = wayShapes({ ...map, places: [lake], roads: [{ name: "Riva", kind: "road", points: [{ x: 10.5, y: 4.3, km: 0 }, { x: 13.5, y: 4.3, km: 3 }] }] });
        expect(Math.max(...shore.course.map((point) => point.y))).toBeLessThan(5.5);
        expect(shore.course.some(lakeHexes)).toBe(false);
        // Apart, they would cross each other between the villages; together, the river keeps to one bank and the road to the other.
        const along = wayShapes({ ...map, places: [], roads: [{ name: "Strada", kind: "road", points: ends }, { name: "Fiume", kind: "river", points: ends }] });
        expect(crossings(meander(ends, "road", "Strada").course, meander(ends, "river", "Fiume").course)).toBeGreaterThan(0);
        expect(crossings(along[0].course, along[1].course)).toBe(0);
    });

    it("draws the ink round a region along its hexes' edges, a river widening to its mouth, tails fading, a few marks a hex", () => {
        const hex = (x: number, y: number, region?: string) => ({ x, y, lit: true, tone: 0.5, ...(region === undefined ? {} : { region, biome: "forest" }) });
        const across = 6;
        // A forest of one hex, ringed by six others: its six edges.
        const ring = Array.from({ length: 6 }, (_, side) => hex(across * Math.cos(Math.PI / 6 + Math.PI / 3 * side), across * Math.sin(Math.PI / 6 + Math.PI / 3 * side)));
        expect(regionEdges([hex(0, 0, "Bosco"), ...ring], across).get("Bosco")).toHaveLength(6);
        const outline = riverOutline([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 0 }], 2, 6);
        expect(outline.endsWith("Z")).toBe(true);
        expect(outline).toContain("L20.0 3.0");
        expect(fading(Array.from({ length: 11 }, (_, index) => ({ x: index, y: 0 }))).map((piece) => piece.opacity)).toEqual([0.7, 0.5, 0.32, 0.18, 0.08]);
        expect(marksOf(hex(0, 0, "Bosco"), 60)).toHaveLength(3);
        expect(marksOf({ x: 0, y: 0, lit: true, tone: 0 }, 60)).toHaveLength(0);
    });

    it("has a symbol for every kind of place and a look for every biome the engine names (POS-7)", () => {
        expect(Object.keys(pageKinds)).toEqual([...placeKinds]);
        expect(Object.keys(pageBiomes)).toEqual([...biomes]);
    });
});

/** The hex a point stands in at the nearest, 6 km wide: the nearest centre of the grid. */
function nearestHex(point: MapPoint): MapPoint
{
    const column = Math.round(point.x / (6 / Math.sqrt(3) * 1.5));
    const centres = [column - 1, column, column + 1].flatMap((each) => [-1, 0, 1].map((row) => hexCentre(each, Math.round(point.y / 6) + row, 6)));
    return centres.reduce((best, centre) => (Math.hypot(centre.x - point.x, centre.y - point.y) < Math.hypot(best.x - point.x, best.y - point.y) ? centre : best));
}

/** How many times two lines cross, touching at an end not counted. */
function crossings(first: MapPoint[], second: MapPoint[]): number
{
    const side = (from: MapPoint, to: MapPoint, point: MapPoint): number => Math.sign((to.x - from.x) * (point.y - from.y) - (to.y - from.y) * (point.x - from.x));
    const cross = (a: MapPoint, b: MapPoint, c: MapPoint, d: MapPoint): boolean => side(a, b, c) * side(a, b, d) < 0 && side(c, d, a) * side(c, d, b) < 0;
    return first.slice(1).reduce((count, to, index) => count + second.slice(1).filter((other, at) => cross(first[index], to, second[at], other)).length, 0);
}

describe("the maps on the page (D-320)", () => {
    // Guado on the main map; the Sottosuolo under it, its city reached by a well from Guado.
    const worlds: WorldMap = {
        unit: { name: "km", km: 1 },
        maps: [{ name: "Valle", main: true }, { name: "Sottosuolo", under: "Valle" }],
        places: [
            { name: "Guado", x: 0, y: 0, within: [] },
            { name: "Città", x: 0, y: -3, map: "Sottosuolo", within: ["Sottosuolo"] },
        ],
        roads: [{ name: "Pozzo", kind: "portal", points: [{ name: "Guado", x: 0, y: 0, km: 0 }, { name: "Città", x: 0, y: -3, map: "Sottosuolo", km: 0.5 }] }],
        party: { x: 0, y: 0, place: "Guado" },
        trail: [{ x: 0, y: 5 }, { x: 0, y: 0 }, { x: 0, y: -3, map: "Sottosuolo" }],
    };

    it("draws one map at a time: its places, its roads cut where they leave it, its trail; the passages from it; the map it lies under as a ghost", () => {
        const under = mapPart(worlds, "Sottosuolo");
        expect(under.places.map((place) => place.name)).toEqual(["Città"]);
        expect(under.party).toBeUndefined();
        expect(under.passages).toEqual([{ place: "Città", road: "Pozzo", to: "Guado", map: "Valle" }]);
        expect(under.ghost?.places.map((place) => place.name)).toEqual(["Guado"]);
        const main = mapPart(worlds, "Valle");
        expect(main.trails).toEqual([[{ x: 0, y: 5 }, { x: 0, y: 0 }]]);
        expect(main.roads[0].points).toHaveLength(1);
        expect(main.ghost).toBeUndefined();
        expect(waysOf(worlds, "Guado")).toEqual([{ road: "Pozzo", kind: "portal", to: "Città", km: 0.5, map: "Sottosuolo" }]);
    });

    it("says a way of a few metres in metres, never 0 m: a trapdoor 6 m down between two decks (T-471)", () => {
        const decks: WorldMap = {
            ...worlds,
            roads: [{ name: "Boccaporto", kind: "trapdoor", points: [{ name: "Guado", x: 0, y: 0, km: 0 }, { name: "Città", x: 0, y: -3, map: "Sottosuolo", km: 0.006 }] }],
        };
        const [way] = waysOf(decks, "Guado");
        expect(way.km).toBe(0.006);
        expect(lengthText(way.km ?? 0, decks.unit)).toBe("6 m");
    });

    it("keys a map the character does not know by its id, and never names it (VIEW-7)", () => {
        const unknown: WorldMap = {
            ...worlds,
            maps: [{ name: "Valle", main: true }, { id: "?1", under: "Valle" }],
            places: [worlds.places[0], { ...worlds.places[1], map: "?1" }],
            roads: [{ ...worlds.roads[0], points: [worlds.roads[0].points[0], { ...worlds.roads[0].points[1], map: "?1" }] }],
        };
        expect(mapKey(unknown.maps[1])).toBe("?1");
        expect(mapPart(unknown, "?1").places.map((place) => place.name)).toEqual(["Città"]);
        expect(mapPart(unknown, "?1").ghost?.places.map((place) => place.name)).toEqual(["Guado"]);
        expect(mapNameOf(unknown, { map: "?1" })).toBe("?1");
        expect([mapTitle(unknown, "?1"), mapTitle(unknown, "?2"), mapTitle(unknown, "Valle")]).toEqual([undefined, undefined, "Valle"]);
    });

    it("keeps the maps' tabs on a map with nothing known drawn on it, as a ship's own above its decks, for the way back (T-529)", () => {
        const ship: WorldMap = {
            ...worlds,
            maps: [{ name: "Valle", main: true }, { name: "Nave" }, { name: "Coperta", under: "Nave", level: { structure: "Nave", number: 1 } }],
            places: [worlds.places[0], { name: "Cassero", x: 0, y: 0, map: "Coperta", within: ["Coperta", "Nave"] }],
            roads: [],
        };
        const shown = (name: string): string => mapShown(ship, mapLayout({ ...ship, ...mapPart(ship, name) }));
        expect([shown("Valle"), shown("Nave"), shown("Coperta")]).toEqual(["card", "tabs", "card"]);
        // The only map the character knows, empty: nothing to go back to.
        const alone: WorldMap = { ...ship, maps: [{ name: "Valle", main: true }], places: [] };
        expect(mapShown(alone, mapLayout(alone))).toBe("none");
    });

    it("lights the same hexes near the known ways however many segments they have, found by their cells rather than one by one", async () => {
        const point = fc.record({ x: fc.double({ min: -200, max: 200, noNaN: true }), y: fc.double({ min: -200, max: 200, noNaN: true }) });

        const toSegment = (at: { x: number; y: number; }, from: { x: number; y: number; }, to: { x: number; y: number; }): number => {
            const [dx, dy] = [to.x - from.x, to.y - from.y];
            const share = Math.max(0, Math.min(1, ((at.x - from.x) * dx + (at.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
            return Math.hypot(at.x - from.x - share * dx, at.y - from.y - share * dy);
        };

        await fc.assert(
            fc.property(fc.array(fc.array(point, { minLength: 2, maxLength: 8 }), { maxLength: 6 }), fc.double({ min: 0.5, max: 20, noNaN: true }), (lines, scale) => {
                const lifted = { circles: [], lines: lines.map((line) => line.map((one) => ({ ...one, km: 0 }))) };
                const { across, hexes } = hexesOf({ x: 0, y: 0, s: scale }, 800, 600, lifted, []);
                const reach = Math.max(3.4, (across / Math.sqrt(3)) * 0.9);
                return hexes.every((hex) => hex.lit === lines.some((line) => line.some((one, index) => index > 0 && toSegment(hex, line[index - 1], one) <= reach)));
            }),
            { numRuns: 60 },
        );
    });
});

describe("a town on the map (CIT-7)", () => {
    // Vellmar, a town of 1 km among the hills, with two quarters, a square inside one of them and an inn just inside its gate; Guado 8 km east of it, in the
    // open; a street between the square and the inn, the road from Guado to the inn.
    const town: WorldMap = {
        unit: { name: "km", km: 1 },
        maps: [{ name: "Valle", main: true }],
        places: [
            { name: "Vellmar", x: 0, y: 0, within: ["Colli"], radius: 1, fabric: "dense", from: { km: 0.4, direction: "west" } },
            { name: "Colli", x: 2, y: 0, within: [], radius: 12, biome: "hills" },
            { name: "Porto", x: -0.5, y: 0, within: ["Vellmar", "Colli"], radius: 0.5, fabric: "docks", cell: [{ x: -1, y: -1 }, { x: 0, y: -1 }, { x: 0, y: 1 }, { x: -1, y: 1 }] },
            { name: "Alto", x: 0.5, y: 0, within: ["Vellmar", "Colli"], radius: 0.5, fabric: "market" },
            { name: "Piazza", kind: "square", x: 0.5, y: 0.2, within: ["Alto", "Vellmar", "Colli"], from: { km: 0.3, direction: "north" } },
            { name: "Locanda", kind: "inn", x: 0.9, y: 0, within: ["Alto", "Vellmar", "Colli"], from: { km: 0 } },
            { name: "Guado", kind: "village", x: 8, y: 0, within: ["Colli"], from: { km: 7.1, direction: "east" } },
        ],
        roads: [
            { name: "Via Lunga", kind: "street", points: [{ name: "Piazza", x: 0.5, y: 0.2, km: 0 }, { name: "Locanda", x: 0.9, y: 0, km: 0.45 }] },
            { name: "Strada", kind: "road", points: [{ name: "Guado", x: 8, y: 0, km: 0 }, { name: "Locanda", x: 0.9, y: 0, km: 7.1 }] },
        ],
        party: { x: 0.9, y: 0, place: "Locanda" },
        trail: [],
    };
    const layout = mapLayout(town);

    it("draws a built region inside no other as a town, its quarters and what they hold apart from the regions", () => {
        expect(layout.towns.map((one) => one.name)).toEqual(["Vellmar"]);
        expect(layout.quarters.map((one) => one.name)).toEqual(["Porto", "Alto"]);
        expect(layout.regions.map((one) => one.name)).toEqual(["Colli"]);
        expect(layout.spots.map((one) => one.name)).toEqual(["Vellmar", "Piazza", "Locanda", "Guado"]);
        expect(layout.townOf(town.places[4])?.name).toBe("Vellmar");
        expect(layout.townOf(town.places[6])).toBeUndefined();
        expect(isBuilt(town.places[1])).toBe(false);
        // The count says every place known, the regions and the town's quarters too: only regions known is not "0 places".
        expect(placesKnown(town)).toBe(7);
        expect(placesKnown({ ...map, places: map.places.filter((place) => place.radius !== undefined) })).toBe(1);
        expect(placesKnown(map)).toBe(3);
    });

    it("shows from far the town's symbol alone, and what it holds once its radius passes the threshold on the screen", () => {
        const names = (s: number): string[] => shownSpots(layout, s).map((one) => one.name);
        expect(townOpens).toBe(60);
        expect(names(59)).toEqual(["Vellmar", "Guado"]);
        expect(townOpen(layout.towns[0], 59)).toBe(false);
        expect(names(60)).toEqual(["Piazza", "Locanda", "Guado"]);
        expect(names(2000)).toEqual(["Piazza", "Locanda", "Guado"]);
        expect(townAt(layout, { x: 0.9, y: 0 })?.name).toBe("Vellmar");
        expect(townAt(layout, { x: 8, y: 0 })).toBeUndefined();
        // The party's button frames the town whole, open, in the part the tools on the right edge leave free.
        const view = townView(layout.towns[0], 1280, 540);
        expect(view.y).toBe(0);
        expect(1280 / 2 + (0 - view.x) * view.s).toBeCloseTo((1280 - 64) / 2);
        expect(townOpen(layout.towns[0], view.s)).toBe(true);
        expect(view.s).toBeLessThanOrEqual(nearest);
    });

    it("leaves a campaign without a town as it was: no town, no quarter, every place shown at every zoom", () => {
        const plain = mapLayout(map);
        expect(plain.towns).toEqual([]);
        expect(plain.quarters).toEqual([]);
        expect(shownSpots(plain, 0.05)).toEqual(plain.spots);
        expect(shownSpots(plain, 2000)).toEqual(plain.spots);
    });

    it("zooms down to the street, and writes the scale in metres, or feet, where a whole km or mile is far wider", () => {
        expect(clampScale(5000)).toBe(nearest);
        expect(nearest).toBeGreaterThanOrEqual(2000);
        expect(clampScale(0.001)).toBe(farthest);
        expect(scaleBar(100, town.unit)).toEqual({ value: 1, width: 100 });
        expect(scaleBar(1000, town.unit)).toEqual({ value: 100, width: 100, small: true });
        expect(scaleBar(2000, town.unit)).toMatchObject({ value: 50, small: true });
        expect(scaleBar(400, { name: "mi", km: 1.609344, foot: 0.3048 })).toMatchObject({ value: 1000, small: true });
    });

    it("keeps the world's hexes as they were up to the old nearest zoom, fading nearer", () => {
        expect(hexStrength(worldNearest)).toBe(1);
        expect(hexStrength(worldNearest * 2)).toBeCloseTo(0.5);
        expect(hexStrength(worldNearest * 4)).toBe(0);
        expect(waterAsCircles(worldNearest)).toBe(false);
        expect(waterAsCircles(worldNearest * 3)).toBe(true);
        const cut = cutLine([{ x: 0, y: 0 }, { x: 0, y: 4 }, { x: 4, y: 4 }], 6);
        expect(cut).toEqual([{ x: 0, y: 0 }, { x: 0, y: 4 }, { x: 2, y: 4 }]);
    });

    it("draws a town's ways straight through their stops, and the road from the world straight once both its ends are in town", () => {
        const [street, road] = wayShapes(town);
        expect(street.course).toEqual(street.stops.map((stop) => street.course[stop]));
        expect(street.course).toHaveLength(2);
        expect(road.course.length).toBeGreaterThan(2);
    });

    it("joins its ways as a road map does: every edge first, then every paving, so that where the street meets the road no edge crosses it", () => {
        const ways = wayShapes(town);
        const drawn = (s: number): string[] =>
            nodesOf(Drawing({ map: town, layout, ways, trails: [], lifted: liftedOf(town, layout, ways, []), passages: [], view: { x: 0.9, y: 0, s }, size: { width: 800, height: 500 }, narrow: false }))
                .flatMap((node) => typeof node.type === "function" ? nodesOf((node.type as (props: unknown) => unknown)(node.props)) : [node])
                .map((node) => String(node.props.class ?? ""));
        const near = drawn(900);
        const edges = near.flatMap((name, index) => /^(street-edge|road-ink)/.test(name) ? [index] : []);
        const pavings = near.flatMap((name, index) => /^(street-paving|road-paper)/.test(name) ? [index] : []);
        expect([edges.length, pavings.length]).toEqual([2, 2]);
        expect(Math.max(...edges)).toBeLessThan(Math.min(...pavings));
        // Without a town open, each way whole, one after the other, as ever.
        expect(near).toContain("ways-joined");
        expect(drawn(20)).not.toContain("ways-joined");
        expect(drawn(20).filter((name) => name.startsWith("way-drawing"))).toHaveLength(2);
    });

    it("keeps the point under the pointer, or between the fingers, where it is at every zoom, and the party's token under it as its town opens", async () => {
        const [width, height] = [900, 540];
        const screenOf = (view: { x: number; y: number; s: number; }, point: MapPoint): MapPoint => ({ x: width / 2 + (point.x - view.x) * view.s, y: height / 2 - (point.y - view.y) * view.s });
        await fc.assert(fc.property(fc.double({ min: 0.05, max: 2000, noNaN: true }), fc.double({ min: 0.5, max: 2, noNaN: true }), fc.integer({ min: 0, max: width }), fc.integer({ min: 0, max: height }), (s, factor, x, y) => {
            const view = { x: 3, y: -2, s };
            const under = { x: view.x + (x - width / 2) / s, y: view.y - (y - height / 2) / s };
            const zoomed = zoomedView(view, factor, { x, y }, width, height);
            const pinched = pinchedView(view, { x, y }, { x: x + 20, y: y - 10 }, s * factor, width, height);
            expect(screenOf(zoomed, under).x).toBeCloseTo(x, 6);
            expect(screenOf(zoomed, under).y).toBeCloseTo(y, 6);
            expect(screenOf(pinched, under).x).toBeCloseTo(x + 20, 6);
            expect(screenOf(pinched, under).y).toBeCloseTo(y - 10, 6);
        }));
        // At the nearest zoom, a turn more of the wheel moves nothing.
        const still = zoomedView({ x: 1, y: 1, s: 2000 }, 1.2, { x: 10, y: 10 }, width, height);
        expect([still.x, still.y, still.s].map((value) => Math.round(value * 1e9) / 1e9)).toEqual([1, 1, 2000]);
        // The party in Vellmar is drawn at the town's symbol while it is closed, then at the inn: the token stays under the pointer through the opening.
        const party = town.party as MapPoint;
        expect(partyDrawnAt(layout, party, 30)).toBe(layout.towns[0]);
        expect(partyDrawnAt(layout, party, 61)).toBe(party);
        let view = { x: 2, y: 1, s: 20 };
        const start = screenOf(view, partyDrawnAt(layout, party, view.s));

        for (let turn = 0; turn < 30; turn++) {
            const s = clampScale(view.s * 1.2);
            view = heldView(view, s, partyDrawnAt(layout, party, view.s), partyDrawnAt(layout, party, s), width, height);
            expect(screenOf(view, partyDrawnAt(layout, party, view.s)).x).toBeCloseTo(start.x, 6);
            expect(screenOf(view, partyDrawnAt(layout, party, view.s)).y).toBeCloseTo(start.y, 6);
        }

        expect(view.s).toBe(nearest);
    });

    it("names a quarter on its own ground, outside a smaller quarter lying over its middle (CIT-8)", () => {
        const nested: WorldMap = {
            ...town,
            places: [
                town.places[0],
                town.places[1],
                { name: "Grande", x: 0, y: 0, within: ["Vellmar", "Colli"], radius: 0.8, fabric: "dense" },
                { name: "Piccolo", x: 0, y: 0, within: ["Vellmar", "Colli"], radius: 0.3, fabric: "market" },
            ],
            roads: [],
            party: { x: 0.9, y: 0 },
        };
        const nestedLayout = mapLayout(nested);
        const view = { x: 0, y: 0, s: 300 };
        const size = { width: 900, height: 700 };
        const labels = nodesOf(Drawing({ map: nested, layout: nestedLayout, ways: [], trails: [], lifted: liftedOf(nested, nestedLayout, [], []), passages: [], view, size, narrow: false }))
            .filter((node) => String(node.props.class ?? "").includes("quarter-label"));

        const at = (name: string): MapPoint => {
            const label = labels.find((node) => node.props.children === name) as Node;
            return { x: view.x + (Number(label.props.x) - size.width / 2) / view.s, y: view.y - (Number(label.props.y) - 5 - size.height / 2) / view.s };
        };

        expect(Math.hypot(at("Grande").x, at("Grande").y)).toBeGreaterThan(0.3);
        expect(Math.hypot(at("Grande").x, at("Grande").y)).toBeLessThan(0.8);
        expect(Math.hypot(at("Piccolo").x, at("Piccolo").y)).toBeLessThan(0.3);
    });

    it("knows the town a way or a name stands in: a street with all its stops inside, never a road out of a gate", () => {
        expect(wayTown(layout, town.roads[0].points)?.name).toBe("Vellmar");
        expect(wayTown(layout, town.roads[1].points)).toBeUndefined();
        expect(townOfName(layout, town.roads, "Via Lunga")?.name).toBe("Vellmar");
        expect(townOfName(layout, town.roads, "Strada")).toBeUndefined();
        expect(townOfName(layout, town.roads, "Porto")?.name).toBe("Vellmar");
        expect(townOfName(layout, town.roads, "Piazza")?.name).toBe("Vellmar");
        expect(townOfName(layout, town.roads, "Guado")).toBeUndefined();
        expect(townOfName(layout, town.roads, "Vellmar")).toBeUndefined();
    });

    it("names in a town only as many places as it has room for, the heaviest first; sets crowded symbols apart, the party's token staying", () => {
        const weights = [{ name: "Casa", weight: 0 }, { name: "Porta", weight: 35 }, { name: "Tempio", weight: 20 }, { name: "Bottega", weight: 0 }];
        expect([...namedInTowns(weights, 30_000)]).toEqual(["Porta", "Tempio"]);
        expect(namedInTowns(weights, 1_000_000).size).toBe(4);
        expect([...namedInTowns(weights, 10)]).toEqual(["Porta"]);
        // Five symbols on one point round the party's token: none left on another, each within its reach, the token where it was, the same every time.
        const marks = [{ x: 100, y: 100, r: 17, fixed: true }, ...Array.from({ length: 5 }, () => ({ x: 104, y: 98, r: 10 }))];
        const spread = spreadMarks(marks, 40);
        expect(spread[0]).toEqual({ x: 100, y: 100 });
        expect(spreadMarks(marks, 40)).toEqual(spread);

        for (const [index, point] of spread.entries()) {
            expect(Math.hypot(point.x - marks[index].x, point.y - marks[index].y)).toBeLessThanOrEqual(40 + 1e-9);

            for (const [other, there] of spread.entries()) {
                if (other > index) {
                    expect(Math.hypot(point.x - there.x, point.y - there.y)).toBeGreaterThan(marks[index].r + marks[other].r - 1);
                }
            }
        }

        // Symbols apart already stay where they are.
        expect(spreadMarks([{ x: 0, y: 0, r: 10 }, { x: 50, y: 0, r: 10 }], 30)).toEqual([{ x: 0, y: 0 }, { x: 50, y: 0 }]);
    });

    it("has the engine's town kinds, fabrics and water widths (CIT-1, CIT-4)", () => {
        expect(pageStreetKinds).toEqual([...streetKinds]);
        expect(pageWaterWidths).toEqual(waterWidths);
        expect(fabrics.map(fabricLook)).toEqual([...fabrics]);
        expect(pageFabrics).toEqual([...fabrics]);
        expect([wayWidths.river, wayWidths.canal]).toEqual([waterWidths.river / 1000, waterWidths.canal / 1000]);
        expect(fabricLook("glass")).toBe("neutral");
        expect(Object.keys(pageKinds).slice(-6)).toEqual(["gate", "square", "shop", "hall", "station", "house"]);
    });
});

describe("how wide a name of any script is (T-353)", () => {
    const boxWidth = (text: string): number => placedBox({ text, x: 0, y: 0, anchor: "start", hidden: false }, 13.5).width - 6;

    it("counts an ideograph and a kana whole, a mark on its letter as nothing, a joined Arabic letter less than a Latin one, whose names stay as wide as ever", () => {
        expect(boxWidth("Locanda del Guado")).toBeCloseTo(17 * 13.5 * 0.56);
        expect(boxWidth("Wiśniowy Młyn")).toBeCloseTo(boxWidth("Wiśniowy Młyn".normalize("NFD")));
        // Measured in Chrome: thirteen characters as wide as the letters are tall, 13.5 pixels each.
        expect(boxWidth("妖精の森にあるささやきの塔")).toBeGreaterThanOrEqual(13 * 13.5);
        expect(boxWidth("요정의 숲속 탑")).toBeGreaterThanOrEqual(75);
        expect(boxWidth("قَلْعَةُ القِمَّة")).toBeCloseTo(boxWidth("قلعة القمة"));
        // 121 pixels in Chrome, where a Latin name of as many letters takes 190.
        expect(boxWidth("برج الهمسات في غابة الجنيات")).toBeGreaterThanOrEqual(121);
        expect(boxWidth("برج الهمسات في غابة الجنيات")).toBeLessThan(175);
    });

    it("keeps a long Japanese name off the compass, and shows a long Arabic one that fits (the print's small map)", () => {
        const compass = { x: 0, y: 0, width: 80, height: 86 };
        const mark = { x: 252, y: 56, r: 12, size: 13.5, weight: 1 };
        const markBox = { x: 240, y: 44, width: 24, height: 24 };
        const [tower] = placeLabels([{ ...mark, text: "妖精の森にあるささやきの塔" }], [markBox], [compass], 350, 290);
        expect(tower.anchor).toBe("middle");
        const [arabic] = placeLabels([{ ...mark, text: "برج الهمسات في غابة الجنيات" }], [markBox], [compass], 350, 290);
        expect(arabic.hidden).toBe(false);
    });
});

describe("the names on a crowded map (T-353)", () => {
    it("drops a way's name that would cover a place's name, keeps one that leaves it free, and measures a placed name as placeLabels does", () => {
        const run = [{ x: 0, y: 100 }, { x: 300, y: 100 }];
        const name = placedBox({ text: "Locanda", x: 120, y: 98, anchor: "start", hidden: false }, 13.5);
        expect(name).toMatchObject({ x: 117, width: 7 * 13.5 * 0.56 + 6 });
        expect(freeWayNames([run, undefined], [100, 50], [name])).toEqual([undefined, undefined]);
        expect(freeWayNames([run], [100], [{ ...name, y: 200 }])).toEqual([run]);
        // A street across the whole screen and beyond: its name on the part in sight, inside the margin; none for one out of sight.
        expect(visiblePart([{ x: -500, y: 100 }, { x: 1500, y: 100 }], 800, 400)).toEqual([{ x: 24, y: 100 }, { x: 776, y: 100 }]);
        expect(visiblePart([{ x: -500, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 900 }], 800, 400)).toEqual([{ x: 24, y: 100 }, { x: 100, y: 100 }, { x: 100, y: 376 }]);
        expect(visiblePart([{ x: -500, y: -100 }, { x: 1500, y: -100 }], 800, 400)).toEqual([]);
        // Up a street, the name turns with it.
        expect(freeWayNames([[{ x: 100, y: 0 }, { x: 100, y: 300 }]], [100], [{ x: 140, y: 120, width: 60, height: 18 }])).toHaveLength(1);
        expect(freeWayNames([[{ x: 100, y: 0 }, { x: 100, y: 300 }]], [100], [{ x: 140, y: 120, width: 60, height: 18 }])[0]).toBeDefined();
    });

    it("in a town, keeps a name off the streets, at a corner when it must; hides the lesser of two marks one on the other (D-619)", () => {
        const street = [{ x: 0, y: 104 }, { x: 400, y: 104 }];
        const wish = { text: "Locanda", x: 100, y: 100, r: 10, size: 14, weight: 1 };
        // Right and left cross the street: above it goes.
        expect(placeLabels([wish], [], [], 400, 300, [street])[0]).toMatchObject({ anchor: "middle", y: 85, hidden: false });
        // A second street up through the mark: a corner, clear of both.
        expect(placeLabels([wish], [], [], 400, 300, [street, [{ x: 100, y: 0 }, { x: 100, y: 300 }]])[0]).toMatchObject({ anchor: "start", y: 91, hidden: false });
        // Without streets, as before.
        expect(placeLabels([wish], [], [], 400, 300)[0]).toMatchObject({ anchor: "start" });
        expect(placeAreaLabels([{ points: [{ x: 200, y: 100 }, { x: 200, y: 200 }], width: 80, height: 20 }], [], [], 400, 300, [[{ x: 0, y: 95 }, { x: 400, y: 95 }]])).toEqual([{ x: 200, y: 200 }]);
        expect(coveredMarks([{ x: 0, y: 0, r: 10, weight: 1 }, { x: 4, y: 0, r: 10, weight: 5 }, { x: 40, y: 0, r: 10, weight: 1 }])).toEqual([true, false, false]);
    });

    it("on paper gives a name with no other room that of the tools, which are not there", () => {
        const forest: WorldMap = { ...map, roads: [], party: undefined, places: [{ name: "妖精の森にあるささやきの塔", kind: "tower", x: 0, y: 0, within: [] }] };

        const names = (printed: boolean): unknown[] => {
            const drawing = Drawing({
                map: forest,
                layout: mapLayout(forest),
                ways: [],
                trails: [],
                lifted: { circles: [], lines: [] },
                passages: [],
                view: { x: -1.3, y: -1.5, s: 60 },
                size: { width: 350, height: 290 },
                narrow: true,
                printed,
            });
            return nodesOf(drawing).filter((node) => node.type === "text" && String(node.props.children).startsWith("妖精")).map((node) => node.props["text-anchor"]);
        };

        expect(names(false)).toEqual([]);
        expect(names(true)).toEqual(["middle"]);
    });

    it("reserves the party's token for the names even when its place is no point of the map", () => {
        // The party on the road 250 m east of Guado: at 60 pixels a km its token stands right where Guado's name would go.
        const roadside: WorldMap = { ...map, places: map.places.filter((place) => place.radius === undefined), party: { x: 0.25, y: 0 } };
        const layout = mapLayout(roadside);
        expect(layout.partySpot).toBeUndefined();
        const drawing = Drawing({ map: roadside, layout, ways: [], trails: [], lifted: { circles: [], lines: [] }, passages: [], view: { x: 0, y: 0, s: 60 }, size: { width: 800, height: 500 }, narrow: false });
        const guado = nodesOf(drawing).find((node) => node.type === "text" && node.props.children === "Guado");
        expect(guado?.props["text-anchor"]).toBeDefined();
        expect(guado?.props["text-anchor"]).not.toBe("start");
        const party = nodesOf(drawing).find((node) => typeof node.type === "function" && node.type.name === "PartyMark");
        expect(nodesOf((party?.type as (props: unknown) => unknown)(party?.props))[0].props.class).toBe("party-mark");
    });
});

/** Every element of a drawing, as its function gives them, without calling the parts it holds. */
function nodesOf(node: unknown): Node[]
{
    if (Array.isArray(node)) {
        return node.flatMap(nodesOf);
    }

    if (node === null || typeof node !== "object" || !("props" in node)) {
        return [];
    }

    return [node as Node, ...nodesOf((node as Node).props.children)];
}
