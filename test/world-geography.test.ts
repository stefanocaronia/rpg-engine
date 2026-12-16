// The geography the master paints, as the page draws it (D-637, POS-9): which region a hex takes, the town's hex and circle, the wider hexes of a far map,
// the shore's loops, the way round painted water, and what the fog lifts of a painted sea.
import { describe, expect, it } from "vitest";
import type { MapPlace, MapPoint, WorldMap } from "../src/dashboard/data.ts";
import { waterOf, wayShapes } from "../src/dashboard/world/map/courses.ts";
import { liftedOf, paintedFocus } from "../src/dashboard/world/map/fog.ts";
import { geographyOf, type GridHex, hexCentre, hexKey, hexNeighbours, hexOfPoint, ownCircle, type Region, roundWater, shoreLoops } from "../src/dashboard/world/map/geography.ts";
import { mapLayout } from "../src/dashboard/world/map/layout.ts";

// A sea of the columns -6 to -1, rows -6 to 6, west of the map's centre; an island of one hex in it; a forest east, with a lake by its circle inside.
const sea = hexesIn(-6, -1, -6, 6);
const places: MapPlace[] = [
    { name: "Mare", within: [], biome: "water", hexes: sea },
    { name: "Isola", within: [], biome: "hills", hexes: [{ column: -4, row: 0 }] },
    { name: "Bosco", within: [], biome: "forest", hexes: hexesIn(1, 4, -2, 2) },
    { name: "Lago", within: [], biome: "water", x: hexCentre(2, 0, 6).x, y: hexCentre(2, 0, 6).y, radius: 2 },
];
const map: WorldMap = { unit: { name: "km", km: 1 }, maps: [], places, roads: [], trail: [] };

describe("the geography the master paints (D-637)", () => {
    it("gives a hex the smallest region over it, by the hexes it paints or by its circle round the hex's centre", () => {
        const { regions } = mapLayout(map);
        const geography = geographyOf(regions, []);
        expect(geography.regionAt(-3, 0, 6)?.name).toBe("Mare");
        expect(geography.regionAt(-4, 0, 6)?.name).toBe("Isola");
        expect(geography.regionAt(3, 1, 6)?.name).toBe("Bosco");
        // A lake of 2 km is smaller than the forest's 16 hexes: it takes the hex its circle holds the centre of.
        expect(geography.regionAt(2, 0, 6)?.name).toBe("Lago");
        expect(geography.regionAt(8, 0, 6)).toBeUndefined();
        // A painted region is where its hexes are, its name and focus on one of them.
        const mare = regions.find((region) => region.name === "Mare") as Region;
        expect(sea.some((hex) => hexKey(hex.column, hex.row) === keyOf(hexOfPoint(mare, 6)))).toBe(true);
    });

    it("keeps a town's hex land, even where the sea is painted", () => {
        const town = { name: "Porto", within: [], x: hexCentre(-1, 0, 6).x, y: hexCentre(-1, 0, 6).y, radius: 1, fabric: "dense" };
        const { regions, towns } = mapLayout({ ...map, places: [...places, town] });
        const geography = geographyOf(regions, towns);
        expect(geography.regionAt(-1, 0, 6)).toBeUndefined();
        expect(geography.water(6).has(hexKey(-1, 0))).toBe(false);
        expect(geography.water(6).has(hexKey(-2, 0))).toBe(true);
    });

    it("gives a wider hex the region of most of the 6 km hexes in it", () => {
        const geography = geographyOf(mapLayout(map).regions, []);
        const deep = hexOfPoint(hexCentre(-4, -4, 6), 24);
        const east = hexOfPoint({ x: 60, y: 0 }, 24);
        expect(geography.regionAt(deep.column, deep.row, 24)?.name).toBe("Mare");
        expect(geography.regionAt(east.column, east.row, 24)).toBeUndefined();
    });

    it("draws the water's shore as loops round its hexes, an island a loop of its own", () => {
        const one = new Map([[hexKey(0, 0), { column: 0, row: 0 }]]);
        expect(shoreLoops(one, 6)).toHaveLength(1);
        expect(shoreLoops(one, 6)[0]).toHaveLength(6);
        const ring = new Map(hexNeighbours({ column: 0, row: 0 }).map((hex) => [hexKey(hex.column, hex.row), hex] as const));
        expect(shoreLoops(ring, 6)).toHaveLength(2);
        expect(geographyOf(mapLayout(map).regions, []).shore(6)).toMatch(/^M.*Z$/);
    });

    it("takes a road round painted water, never across it, and leaves a road on land as it is", () => {
        const wet = new Set(hexesIn(-1, 1, -3, 3).map((hex) => hexKey(hex.column, hex.row)));
        const [from, to] = [{ x: -15, y: 0 }, { x: 15, y: 0 }];
        const through = roundWater(from, to, { wet, towns: [] });
        expect(through.length).toBeGreaterThan(0);
        const stops = [from, ...through, to];
        expect(stops.slice(1).every((stop, index) => !crossesWet(stops[index], stop, wet))).toBe(true);
        expect(roundWater({ x: -15, y: 40 }, { x: 15, y: 40 }, { wet, towns: [] })).toEqual([]);
        // Within a town the painting stops: a road through it needs no way round.
        expect(roundWater(from, to, { wet, towns: [{ name: "Grande", within: [], x: 0, y: 0, radius: 25 }] })).toEqual([]);
        // The ways of a map with painted water go round it.
        expect(waterOf(map).some((water) => "wet" in water)).toBe(true);
        const road = { name: "Strada", kind: "road", points: [{ name: "A", x: -40, y: -45, km: 0 }, { name: "B", x: -40, y: 45, km: 90 }] };
        const course = wayShapes({ ...map, places: [{ name: "Lungo", within: [], biome: "water", hexes: hexesIn(-10, -4, -2, 2) }], roads: [road] })[0].course;
        const wetLong = new Set(hexesIn(-10, -4, -2, 2).map((hex) => hexKey(hex.column, hex.row)));
        expect(course.slice(1).filter((point, index) => crossesWet(course[index], point, wetLong)).length).toBe(0);
    });

    it("lifts the fog over a painted sea near what the character knows, never over all of it; one known by name alone at its middle", () => {
        const port = { name: "Porto", kind: "port", within: [], x: hexCentre(0, 0, 6).x, y: hexCentre(0, 0, 6).y };
        const known = { ...map, places: [...places, port] };
        const layout = mapLayout(known);
        const lifted = liftedOf(known, layout, [], []);
        const lit = (hex: GridHex): boolean => lifted.hexes?.has(hexKey(hex.column, hex.row)) === true;
        expect(lit({ column: -1, row: 0 })).toBe(true);
        expect(lit({ column: -6, row: 6 })).toBe(false);
        const mare = layout.regions.find((region) => region.name === "Mare") as Region;
        expect(Math.hypot(paintedFocus(mare, lifted).x - port.x, paintedFocus(mare, lifted).y - port.y)).toBeLessThan(25);
        // A sea with a circle of its own too, its shore by a town (CIT-3): its point and the map's way to it follow its hexes, never that shore.
        const bay = { ...places[0], x: 3, y: 0, radius: 1.5 };
        const withBay = mapLayout({ ...known, places: [bay, ...places.slice(1), port] }).regions.find((region) => region.name === "Mare") as Region;
        expect(ownCircle(withBay)).toMatchObject({ x: 3, y: 0, radius: 1.5 });
        expect(sea.some((hex) => keyOf(hex) === keyOf(hexOfPoint(withBay, 6)))).toBe(true);
        expect(sea.some((hex) => keyOf(hex) === keyOf(hexOfPoint(paintedFocus(withBay, lifted), 6)))).toBe(true);
        expect(ownCircle(mare)).toBeUndefined();
        // Far from all it knows, a sea known by its name is lit at the hex of its name.
        const far = { ...map, places: [places[0]] };
        const alone = liftedOf(far, mapLayout(far), [], []);
        expect(alone.hexes?.size).toBe(1);
    });
});

function hexesIn(firstColumn: number, lastColumn: number, firstRow: number, lastRow: number): GridHex[]
{
    return Array.from({ length: lastColumn - firstColumn + 1 }, (_, column) => Array.from({ length: lastRow - firstRow + 1 }, (_, row) => ({ column: firstColumn + column, row: firstRow + row }))).flat();
}

function keyOf(hex: GridHex): string
{
    return hexKey(hex.column, hex.row);
}

/** Whether a stretch passes through a wet hex, looked at every 200 m. */
function crossesWet(from: MapPoint, to: MapPoint, wet: Set<string>): boolean
{
    const steps = Math.max(1, Math.ceil(Math.hypot(to.x - from.x, to.y - from.y) / 0.2));
    return Array.from({ length: steps + 1 }, (_, step) => ({ x: from.x + (to.x - from.x) * step / steps, y: from.y + (to.y - from.y) * step / steps })).some((point) => wet.has(keyOf(hexOfPoint(point, 6))));
}
