// The street on a place's map (D-660, GRD-7), as the page works it out: things of a size one a footprint, turned as their piece lies; the ground under a
// thing; the sidewalk's kerb; which way a ground runs; a gate and a double door along the line they are in.
import { describe, expect, it } from "vitest";
import type { ShownGrid } from "../src/dashboard/data.ts";
import { doorAcross, footprintTiles, groundBeside, groundEdge, groundRun, groundUnder, type Piece, piecesOf, type Square } from "../src/dashboard/place/map.ts";

type Legend = ShownGrid["legend"];

/** A map of the rows given, its legend from symbol and kind. */
function street(lines: string[], kinds: Record<string, string>): ShownGrid
{
    const legend: Legend = Object.entries(kinds).map(([symbol, kind]) => ({ symbol, name: kind, kind }));
    return { columns: Math.max(...lines.map((line) => line.length)), rows: lines.length, lines, legend, ground: "paving", exits: [], at: [] };
}

/** A rectangle of squares as a piece, from its top left, columns and rows. */
function box(left: number, top: number, columns: number, rows: number): Piece
{
    const squares: Square[] = Array.from({ length: columns * rows }, (_, index) => ({ column: left + (index % columns), row: top + Math.floor(index / columns) }));
    return { squares, left, top, right: left + columns, bottom: top + rows };
}

describe("a thing of a size, one drawing a footprint (GRD-7)", () => {
    it("cuts a row of cars into cars, turned as the row lies", () => {
        // Three cars of 1 × 3 in a row of nine, across; the same row standing, down.
        expect(footprintTiles(box(0, 2, 9, 1), [1, 3])).toEqual([
            { left: 0, top: 2, width: 3, height: 1 },
            { left: 3, top: 2, width: 3, height: 1 },
            { left: 6, top: 2, width: 3, height: 1 },
        ]);
        expect(footprintTiles(box(4, 0, 1, 6), [1, 3])).toEqual([{ left: 4, top: 0, width: 1, height: 3 }, { left: 4, top: 3, width: 1, height: 3 }]);
    });

    it("draws only whole ones, the room left spread between them: three squares of a car of two are one car, centred", () => {
        expect(footprintTiles(box(0, 0, 3, 1), [1, 2])).toEqual([{ left: 0.5, top: 0, width: 2, height: 1 }]);
        // Eight squares of a car of three: two cars, a square's room after each.
        expect(footprintTiles(box(0, 0, 8, 1), [1, 3]).map((tile) => tile.left)).toEqual([0.5, 4.5]);
    });

    it("puts as many rows side by side as fit: a parking lot of two by three is two cars standing side by side", () => {
        expect(footprintTiles(box(2, 5, 2, 3), [1, 3])).toEqual([{ left: 2, top: 5, width: 1, height: 3 }, { left: 3, top: 5, width: 1, height: 3 }]);
        // Turned the way that holds more: four by three holds four cars standing, one lying a row.
        expect(footprintTiles(box(0, 0, 4, 3), [1, 3])).toHaveLength(4);
    });

    it("squeezes one into a piece too small for any, and drops those off an uneven piece's squares", () => {
        expect(footprintTiles(box(1, 1, 1, 1), [1, 3])).toEqual([{ left: 1, top: 1, width: 1, height: 1 }]);
        // An L: three across on top, one more under its left end. Its box of three by two holds two cars lying, the lower off the piece.
        const corner: Piece = { squares: [...box(0, 0, 3, 1).squares, { column: 0, row: 1 }], left: 0, top: 0, right: 3, bottom: 2 };
        expect(footprintTiles(corner, [1, 3])).toEqual([{ left: 0, top: 0, width: 3, height: 1 }]);
    });
});

describe("the ground under things and the sidewalk's kerb (D-660)", () => {
    const banchina = street(
        [
            "HHHHHH",
            ",,l,,,",
            "......",
            "aaa...",
            "......",
            ",,,,,,",
        ],
        { H: "building", ",": "sidewalk", l: "lamp", ".": "asphalt", a: "car" },
    );

    it("puts under a thing the ground round it the most: the car on the asphalt, the lamp on the sidewalk", () => {
        const under = groundUnder(banchina);
        expect([under.get("A4"), under.get("C4"), under.get("C2")]).toEqual(["asphalt", "asphalt", "sidewalk"]);
        // A building stands on the sidewalk along it; nothing is under the ground itself.
        expect([under.get("A1"), under.get("A2")]).toEqual(["sidewalk", undefined]);
    });

    it("between two grounds as much round a piece, takes the wider on the map: a row of cars between the asphalt and the sidewalk is on the asphalt", () => {
        const kerbside = street(["....", "....", "aa##", ",,,,"], { ".": "asphalt", a: "car", "#": "wall", ",": "sidewalk" });
        expect(groundUnder(kerbside).get("A3")).toBe("asphalt");
        // A bench in a yard's row, a lane under it longer than the yard: in the yard, as its ends are.
        const yard = street(["ffffff", "::ss::", "rrrrrr", "rrrrrr"], { f: "fence", ":": "ground", s: "seat", r: "road" });
        expect(groundUnder(yard).get("C2")).toBe("ground");
    });

    it("stands a fence and its gate half on each side's ground, across or down as they run; a door in a wall on none", () => {
        const lot = street([",,,,,", "ffggf", "..a..", "..a..", "f...."], { ",": "sidewalk", f: "fence", g: "door", ".": "asphalt", a: "car" });
        const under = groundUnder(lot);
        expect(groundBeside(lot, under, { column: 0, row: 1 })).toEqual({ across: true, before: "sidewalk", after: "asphalt" });
        // The gate above the car: the car's ground under its lower half.
        expect(groundBeside(lot, under, { column: 2, row: 1 })).toEqual({ across: true, before: "sidewalk", after: "asphalt" });
        // A post of fence alone lies across; a fence that runs down is split left and right.
        expect(groundBeside(lot, under, { column: 0, row: 4 })).toEqual({ across: true, before: "asphalt" });
        const down = street([",f.", ",f.", ",f."], { ",": "sidewalk", f: "fence", ".": "asphalt" });
        expect(groundBeside(down, groundUnder(down), { column: 1, row: 1 })).toEqual({ across: false, before: "sidewalk", after: "asphalt" });
        const room = street(["#+#", "..."], { "#": "wall", "+": "door", ".": "floor" });
        expect(groundBeside(room, groundUnder(room), { column: 1, row: 0 })).toEqual({ across: true });
    });

    it("draws the kerb where the sidewalk meets another ground or a thing on one, never along the building on it", () => {
        const under = groundUnder(banchina);
        const kerb = groundEdge(banchina, "sidewalk", under, (column) => column, (row) => row);
        // Row 2's bottom side along all six columns, the lamp's square too, and row 6's top side; nothing at row 1, the buildings.
        expect(kerb.split("M").filter((side) => side !== "").sort()).toEqual(
            [...Array.from({ length: 6 }, (_, column) => `${column} 2L${column + 1} 2`), ...Array.from({ length: 6 }, (_, column) => `${column} 5L${column + 1} 5`)].sort(),
        );
    });
});

describe("which way a ground runs, and a door along its line", () => {
    it("runs a crossing down where it is taller than wide, a road across where it is longer that way, both where as long", () => {
        const crossing = street([".xx.", ".xx.", ".xx.", ".xx."], { ".": "asphalt", x: "crossing" });
        expect([groundRun(crossing, { column: 1, row: 1 }), groundRun(crossing, { column: 0, row: 0 })]).toEqual(["down", "down"]);
        const road = street(["rrrr", "...."], { r: "road", ".": "floor" });
        expect(groundRun(road, { column: 1, row: 0 })).toBe("across");
        expect(groundRun(street(["rr", "rr"], { r: "road" }), { column: 0, row: 0 })).toBe("both");
    });

    it("lays a gate along its fence, a double door and a shutter along their wall, a door in a wall across the room as before", () => {
        const yard = street([",,,,,", "ffgff", "....."], { ",": "sidewalk", f: "fence", g: "door", ".": "ground" });
        expect(doorAcross(yard, { column: 2, row: 1 })).toBe(true);
        // A shutter of four in a warehouse's front, and a double door of two in a wall that runs down.
        const shutter = street(["#====#", "#....#"], { "#": "wall", "=": "door", ".": "floor" });
        expect([0, 1, 2, 3].map((index) => doorAcross(shutter, { column: index + 1, row: 0 }))).toEqual([true, true, true, true]);
        const tall = street(["#.", "+.", "+.", "#."], { "#": "wall", "+": "door", ".": "floor" });
        expect([doorAcross(tall, { column: 0, row: 1 }), doorAcross(tall, { column: 0, row: 2 })]).toEqual([false, false]);
        // A gate at a fence's end, open ground past it: along the fence still.
        expect(doorAcross(street(["....", "ffg.", "...."], { f: "fence", g: "door", ".": "ground" }), { column: 2, row: 1 })).toBe(true);
        expect(piecesOf(yard, "f", "fence")).toHaveLength(2);
    });
});
