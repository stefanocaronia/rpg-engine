// What packages mark on the map of a place (API 21), as the page reads it from the widgets: only on the map of the place named, never from a widget turned
// off; marks of one name, line and tone on one line of the key, numbered when the key has more than one; an area on its squares of the floor alone.
import { describe, expect, it } from "vitest";
import type { ShownGrid, ShownWidget, WidgetMapShows } from "../src/dashboard/data.ts";

type Square = { column: number; row: number; };
type Marks = {
    marks: { name: string; squares: { name: string; at: Square; }[]; line: "solid" | "dashed"; tone?: "good" | "bad"; number?: number; }[];
    areas: { name: string; squares: Square[]; }[];
};

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { placeMarks } = await import(new URL("../src/dashboard/place/marks.tsx", import.meta.url).href) as {
    placeMarks: (widgets: ShownWidget[], place: string, map: ShownGrid) => Marks;
};

// A room of 4 by 3 inside its walls: A1 to F5, the floor B2 to E4.
const map = {
    columns: 6,
    rows: 5,
    lines: ["######", "#....#", "#....#", "#....#", "######"],
    legend: [{ symbol: "#", kind: "wall", name: "wall" }, { symbol: ".", kind: "floor", name: "floor" }],
    exits: [],
    at: [],
    ground: "plain",
} satisfies ShownGrid;

function widget(id: string, shows: WidgetMapShows, place: ShownWidget["place"] = "page"): ShownWidget
{
    return { id, extension: id, from: id, title: id, place, order: 0, own: { place, order: 0 }, shows: { map: shows } };
}

const named = (marks: Marks) => marks.marks.map((mark) => [mark.name, mark.squares.map((square) => square.name), mark.line, mark.tone, mark.number]);

describe("the marks of packages on a place's map (API 21)", () => {
    it("draws only those for the place the map shows, never from a widget turned off", () => {
        const widgets = [
            widget("net", { place: "Sala", marks: [{ square: "C3", label: "Access point" }] }),
            widget("elsewhere", { place: "Corridoio", marks: [{ square: "B2", label: "Camera" }] }),
            widget("off", { place: "Sala", marks: [{ square: "D2", label: "Hidden" }] }, "off"),
        ];
        expect(named(placeMarks(widgets, "Sala", map))).toEqual([["Access point", ["C3"], "solid", undefined, undefined]]);
        expect(placeMarks(widgets, "Cantina", map)).toEqual({ marks: [], areas: [] });
    });

    it("puts marks of one name, line and tone on one line of the key, and numbers the lines when there is more than one", () => {
        const widgets = [
            widget("net", {
                place: "Sala",
                marks: [
                    { square: "C3", label: "Access point", tone: "good" },
                    { square: "E2", label: "Doors", line: "dashed" },
                    { square: "E4", label: "Doors", line: "dashed" },
                    { square: "B4", label: "Doors" },
                ],
            }),
            widget("wards", { place: "Sala", marks: [{ square: "D3", label: { text: "Ward {n}", values: { n: 2 } }, tone: "bad" }] }),
        ];
        expect(named(placeMarks(widgets, "Sala", map))).toEqual([
            ["Access point", ["C3"], "solid", "good", 1],
            ["Doors", ["E2", "E4"], "dashed", undefined, 2],
            ["Doors", ["B4"], "solid", undefined, 3],
            // A phrase, its values written as the page writes them, isolated where its words may turn.
            [expect.stringMatching(/^Ward \u2068?2\u2069?$/), ["D3"], "solid", "bad", 4],
        ]);
    });

    it("keeps an area on its squares of the floor, the walls out, and leaves out one with none", () => {
        const widgets = [widget("net", { place: "Sala", areas: [{ around: "B2", label: "Reach", squares: ["A1", "B1", "A2", "B2", "C2", "B3"] }, { around: "A1", label: "Wall", squares: ["A1"] }] })];
        expect(placeMarks(widgets, "Sala", map).areas).toEqual([{ name: "Reach", squares: [{ column: 1, row: 1 }, { column: 2, row: 1 }, { column: 1, row: 2 }] }]);
    });
    it("draws the marks a widget in place person gives on each of the party, beside those of a card (D-514)", () => {
        const person: ShownWidget = {
            id: "reach",
            extension: "reach",
            from: "reach",
            title: "reach",
            place: "person",
            order: 0,
            own: { place: "person", order: 0 },
            people: {
                Mira: { map: { place: "Sala", marks: [{ square: "B2", label: "Mira's ward" }] } },
                Ettore: { chip: "Hasted" },
                Tobia: { map: { place: "Corridoio", marks: [{ square: "C2", label: "Tobia's ward" }] } },
            },
        };
        const widgets = [widget("net", { place: "Sala", marks: [{ square: "C3", label: "Access point" }] }), person, { ...person, id: "off", place: "off" as const }];
        expect(named(placeMarks(widgets, "Sala", map))).toEqual([
            ["Access point", ["C3"], "solid", undefined, 1],
            ["Mira's ward", ["B2"], "solid", undefined, 2],
        ]);
    });
});
