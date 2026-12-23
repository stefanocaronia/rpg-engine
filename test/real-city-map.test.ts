// A real city on the page's map (CIT-12): its streets, squares, water, parks and railways in place of the blocks, one path a kind; a street's pieces joined, so
// that its name is written once; the kinds the zoom shows (D-619, D-622); names that keep off each other and off the page's own. The lines are the demo's,
// invented around an anchor in the open sea (test/demo/real-city.ts): never a real place.
import { describe, expect, it } from "vitest";
import type { MapPoint, RealStreets } from "../src/dashboard/data.ts";
import { screenAt } from "../src/dashboard/world/map/screen.ts";
import { blocksFrom } from "../src/dashboard/world/town/blocks.ts";
import { alleysFrom, boxesAlong, joinPieces, piecesIn, placeRealNames, realCity, realShown, sightOf } from "../src/dashboard/world/town/real/city.ts";
import { demoRealLines } from "./demo/real-city.ts";

type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown; }; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { TownDrawing } = await import(new URL("../src/dashboard/world/town/drawing.tsx", import.meta.url).href) as { TownDrawing: (props: Record<string, unknown>) => Node; };
const { pavedFrom, realWayParts } = await import(new URL("../src/dashboard/world/town/real/drawing.tsx", import.meta.url).href) as {
    pavedFrom: number;
    realWayParts: (city: unknown, view: unknown, sight: unknown, weight: number, transform: string) => Record<"water" | "land", Record<"under" | "over", unknown[]>>;
};

/** The demo's lines as view gives them, in km of the map around a centre. */
function streetsAt(centre: MapPoint): RealStreets
{
    return {
        town: "Altamarea",
        version: "1",
        credit: "© OpenStreetMap contributors",
        lines: [
            ...demoRealLines().map((line) => ({
                kind: line.kind,
                ...(line.name === undefined ? {} : { name: line.name }),
                closed: line.closed,
                ...(line.hole === true ? { hole: true as const } : {}),
                points: line.points.map((point) => ({ x: centre.x + point.east / 1000, y: centre.y + point.north / 1000 })),
            })),
            // A shore as the engine works it out, after the lines: open, with no name.
            { kind: "shore", closed: false, points: [{ x: centre.x - 0.3, y: centre.y - 0.2 }, { x: centre.x - 0.1, y: centre.y - 0.25 }] },
        ],
    };
}

/** Every element of a drawing, the parts it holds drawn too. */
function nodesOf(node: unknown): Node[]
{
    if (Array.isArray(node)) {
        return node.flatMap(nodesOf);
    }

    if (node === null || typeof node !== "object" || !("props" in node)) {
        return [];
    }

    const element = node as Node;
    return typeof element.type === "function" ? nodesOf((element.type as (props: unknown) => unknown)(element.props)) : [element, ...nodesOf(element.props.children)];
}

/** The screen of a view: its size, and the functions that bring km onto it. */
function screenOf(view: { x: number; y: number; s: number; }, size = { width: 900, height: 540 })
{
    const X = (x: number): number => size.width / 2 + (x - view.x) * view.s;
    const Y = (y: number): number => size.height / 2 - (y - view.y) * view.s;
    const line = (points: MapPoint[]): string => points.map((point, index) => `${index === 0 ? "M" : "L"}${X(point.x)} ${Y(point.y)}`).join("");
    return { size, X, Y, line, screen: (points: MapPoint[]): MapPoint[] => points.map((point) => ({ x: X(point.x), y: Y(point.y) })) };
}

const overlap = (one: { x: number; y: number; width: number; height: number; }, other: typeof one): boolean => one.x < other.x + other.width && other.x < one.x + one.width && one.y < other.y + other.height && other.y < one.y + one.height;

describe("a real city on the map (CIT-12)", () => {
    const centre = { x: 21, y: 21 };
    const city = realCity(streetsAt(centre));

    it("makes a path a kind of line for each square of the map, and one a kind of area, the areas' pieces together so that their cuts take no edge", () => {
        expect([...city.lines.keys()].sort()).toEqual(["alley", "avenue", "rail", "river", "stairs", "street"]);
        expect([...city.areas.keys()].sort()).toEqual(["park", "square", "water"]);
        // The engine's shores apart from the lines, so that no way, name or key entry is made of them.
        expect(city.shores).toHaveLength(1);
        expect(city.shores[0].d.startsWith("M")).toBe(true);
        expect(city.names.some((one) => one.kind === "shore")).toBe(false);
        // The river's water in two pieces, cut where a tile would, the pond and its island: one path of four rings, the island's turned against the pond's,
        // though the data gives both the same way, so that it stays ground.
        const water = city.areas.get("water") ?? "";
        expect(water.match(/M/g)?.length).toBe(4);
        const rings = water.split("M").slice(1).map((ring) => ring.replace("Z", "").split("L").map((pair) => pair.split(" ").map(Number)));
        const turn = (ring: number[][]): number => Math.sign(ring.reduce((sum, [x, y], index) => sum + x * ring[(index + 1) % ring.length][1] - ring[(index + 1) % ring.length][0] * y, 0));
        expect(rings.map(turn)).toEqual([1, 1, 1, -1]);
        const streets = city.lines.get("street") ?? [];
        expect(streets.length).toBeGreaterThan(4);
        expect(streets.every((piece) => piece.d.startsWith("M"))).toBe(true);
        // Near, only the squares in sight: the whole city far.
        const near = piecesIn(city, "street", sightOf({ ...centre, s: 2000 }, { width: 400, height: 300 }));
        expect(near.length).toBeGreaterThan(0);
        expect(near.length).toBeLessThan(streets.length);
        expect(piecesIn(city, "street", sightOf({ ...centre, s: 100 }, { width: 900, height: 540 }))).toHaveLength(streets.length);
    });

    it("joins a street's pieces where they meet, and writes each name once, the avenues first", () => {
        const names = city.names.map((one) => one.name);
        expect(new Set(names).size).toBe(names.length);
        expect(city.names.find((one) => one.name === "Via del Sale")?.runs).toHaveLength(1);
        expect(city.names.find((one) => one.name === "Viale delle Saline")?.runs).toHaveLength(1);
        expect(city.names[0].kind).toBe("avenue");
        expect(names).not.toContain("Ferrovia Costiera");
        expect(joinPieces([[{ x: 0, y: 0 }, { x: 1, y: 0 }], [{ x: 2, y: 0 }, { x: 1, y: 0 }], [{ x: 5, y: 5 }, { x: 6, y: 5 }]])).toEqual([
            [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 2, y: 0 }],
            [{ x: 5, y: 5 }, { x: 6, y: 5 }],
        ]);
    });

    it("shows the avenues, the water, the parks and the railways far, the streets with the blocks, the alleys and stairs nearer (D-619)", () => {
        expect(["avenue", "river", "water", "park", "rail"].every((kind) => realShown(kind, 60))).toBe(true);
        expect([realShown("street", blocksFrom - 1), realShown("street", blocksFrom)]).toEqual([false, true]);
        expect([realShown("alley", alleysFrom - 1), realShown("alley", alleysFrom), realShown("stairs", alleysFrom)]).toEqual([false, true, true]);
    });

    it("places the names where they fit, each once, left to right, never over another, nor over a name the page writes", () => {
        const view = { ...centre, s: 600 };
        const { size, screen } = screenOf(view);
        const taken = [{ x: 0, y: 0, width: 80, height: 86 }];
        const placed = placeRealNames(city, view.s, screen, size, taken, new Set(["corso del faro"]), sightOf(view, size));
        expect(placed.length).toBeGreaterThan(5);
        expect(new Set(placed.map((one) => one.name)).size).toBe(placed.length);
        expect(placed.map((one) => one.name)).not.toContain("Corso del Faro");
        expect(placed.every((one) => one.run[0].x <= (one.run.at(-1)?.x ?? 0))).toBe(true);
        const boxes = placed.map((one) => boxesAlong(one.run, 11));
        const crossing = boxes.some((mine, index) => boxes.slice(index + 1).some((other) => mine.some((box) => other.some((that) => overlap(box, that)))));
        expect(crossing).toBe(false);
        expect(boxes.flat().some((box) => overlap(box, taken[0]))).toBe(false);
        // Far, the alleys' names wait with their lines.
        const far = placeRealNames(city, alleysFrom - 1, screenOf({ ...centre, s: alleysFrom - 1 }).screen, size, [], new Set(), sightOf({ ...centre, s: alleysFrom - 1 }, size));
        expect(far.some((one) => one.kind === "alley")).toBe(false);
    });

    it("draws a square in its own shape once the streets are paved: its edge under every way's, its ground over their edges and under their pavings", () => {
        const classesOf = (s: number, pass: "under" | "over"): string[] => {
            const view = { ...centre, s };
            return nodesOf(realWayParts(city, view, sightOf(view, screenOf(view).size), 1, "").land[pass]).map((node) => String(node.props.class ?? "")).filter((one) => one !== "");
        };

        expect(classesOf(600, "under").slice(0, 2)).toEqual(["real-square-edge", "street-edge"]);
        expect(classesOf(600, "over")[0]).toBe("real-square");
        expect(classesOf(600, "over")[1]).toContain("street-paving");
        expect([...classesOf(pavedFrom - 1, "under"), ...classesOf(pavedFrom - 1, "over")].some((one) => one.startsWith("real-square"))).toBe(false);
    });

    it("draws a real city's ground in place of the blocks, nothing while its streets come, the blocks for an invented town", () => {
        const view = { ...centre, s: 600 };
        const { size } = screenOf(view);
        const scene = { town: { name: "Altamarea", within: [], ...centre, radius: 0.8, fabric: "dense" }, quarters: [], places: [centre], ways: [], waters: [] };
        const classesOf = (real: unknown): string[] => nodesOf(TownDrawing({ scene, index: 0, screen: screenAt(view, size), real, transform: "matrix(1 0 0 1 0 0)" })).map((node) => String(node.props.class ?? ""));
        const real = classesOf(city);
        expect(real).toEqual(expect.arrayContaining(["real-ground", "real-water-edge", "real-water", "real-park", "rail-bed"]));
        // The engine's shores under the water's fill, so that where one runs inside other water the water covers it.
        expect(real.filter((one) => one === "real-water-edge")).toHaveLength(1);
        expect(real.indexOf("real-water-edge")).toBeLessThan(real.indexOf("real-water"));
        expect(real).not.toContain("block");
        expect(classesOf("waiting")).not.toContain("block");
        expect(classesOf("waiting")).not.toContain("real-ground");
        expect(classesOf(undefined)).toContain("block");
        // Two real cities open together: each its own park pattern, by the town's index.
        const ids = [0, 1].map((index) => nodesOf(TownDrawing({ scene, index, screen: screenAt(view, size), real: city, transform: "" })).filter((node) => node.type === "pattern").map((node) => node.props.id));
        expect(ids).toEqual([["map-real-park-0"], ["map-real-park-1"]]);
    });
});
