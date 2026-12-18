// An area a package marks on the map of the scene's place (API 21, 23): the squares within its reach as the fake system counts a move, 2 m a square and 1.5
// a diagonal step; through walls, or, screened, only those a move reaches round walls and what blocks, difficult ground no farther.
import { describe, expect, it } from "vitest";
import { shownMap } from "../src/commands/shared/packages/marks.ts";
import { readGrid } from "../src/grid/index.ts";

// Two rooms, B2 to C4 and E2 to F4, a wall between them and a door in it at D4; a crate that blocks in C2, mud in B3.
const grid = readGrid(["#######", "#.x#..#", "#~.#..#", "#..+..#", "#######", "", "x crate: crate, blocks", "~ mud: mud, difficult"].join("\n")).grid;
const map = { place: "Rooms", grid, rules: { square: 2, diagonal: 1.5, difficult: 3, speed: "stride", footprints: {} } };

function area(screened?: boolean): string[] | undefined
{
    return shownMap({ areas: [{ around: "C3", reach: 6, label: "Link", ...(screened === undefined ? {} : { screened }) }] }, map)?.areas?.[0]?.squares;
}

describe("an area on the map", () => {
    it("takes every square within its reach, through the walls and into the other room, as before API 23", () => {
        expect(area()).toEqual(["A1", "B1", "C1", "D1", "E1", "A2", "B2", "C2", "D2", "E2", "A3", "B3", "C3", "D3", "E3", "F3", "A4", "B4", "C4", "D4", "E4", "A5", "B5", "C5", "D5", "E5"]);
        expect(area(false)).toEqual(area());
    });

    it("screened, takes only the squares a move reaches round walls and what blocks: not the crate, the mud no farther, the other room by the door alone", () => {
        // E4 is three steps away, by C4 and the door: a diagonal across the corner of the wall is no way.
        expect(area(true)).toEqual(["B2", "B3", "C3", "B4", "C4", "D4", "E4"]);
    });
});
