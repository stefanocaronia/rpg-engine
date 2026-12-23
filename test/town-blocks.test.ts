// A town's blocks on the map (CIT-8, D-619): drawing, never data. Born from the coordinates, the same at every drawing; a new way changes only the blocks
// near it; a cell made once is not made again as the map moves; nothing where the character knows nothing; fewer toward the edge, none in the water.
import { describe, expect, it } from "vitest";
import type { MapPoint } from "../src/dashboard/data.ts";
import { type Block, blocksFrom, blocksOf, cellKm, placeReach, townLevel, type TownScene, wayReach, wayWidths } from "../src/dashboard/world/town/blocks.ts";
import { centroid, circle, distance, toSegment } from "../src/dashboard/world/town/polygons.ts";

type Node = { type: unknown; props: Record<string, unknown> & { children?: unknown; }; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { TownDrawing } = await import(new URL("../src/dashboard/world/town/drawing.tsx", import.meta.url).href) as { TownDrawing: (props: Record<string, unknown>) => Node; };

/** How far a point is from a line. */
function toLine(point: MapPoint, line: MapPoint[]): number
{
    return Math.min(...line.slice(1).map((end, index) => toSegment(point, line[index], end)));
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

// A town of 600 m round its centre, its places on a ring, a street east to west through it; each test has its own centre, as the cells made are kept.
function sceneAt(centre: MapPoint): TownScene
{
    const at = (x: number, y: number): MapPoint => ({ x: centre.x + x, y: centre.y + y });
    return {
        town: { name: "Borgo", within: [], ...at(0, 0), radius: 0.6, fabric: "dense" },
        quarters: [],
        places: [at(0, 0), at(0.3, 0.2), at(-0.3, 0.2), at(0.3, -0.25), at(-0.3, -0.25), { ...at(0, 0.35), kind: "square" }],
        ways: [{ kind: "street", course: [at(-0.6, 0), at(0.6, 0)] }],
        waters: [],
    };
}

const whole = (centre: MapPoint) => ({ left: centre.x - 1, right: centre.x + 1, low: centre.y - 1, high: centre.y + 1 });
const keyOf = (block: Block): string => `${block.seed} ${block.polygon.map((point) => `${point.x.toFixed(6)},${point.y.toFixed(6)}`).join(" ")}`;

describe("a town's blocks (CIT-8, D-619)", () => {
    it("draws the quarters as a scheme far, the blocks nearer, and blocks still at the nearest zoom (D-622)", () => {
        expect([townLevel(blocksFrom - 1), townLevel(blocksFrom), townLevel(2000)]).toEqual(["scheme", "blocks", "blocks"]);
    });

    it("gives the same blocks at every drawing, and a new way changes only those near it", () => {
        const centre = { x: 40, y: 40 };
        const before = sceneAt(centre);
        const after = { ...before, ways: [...before.ways, { kind: "avenue", course: [{ x: 40.15, y: 39.4 }, { x: 40.15, y: 40.6 }] }] };
        const first = blocksOf(before, whole(centre), 200).blocks;
        expect(blocksOf(sceneAt(centre), whole(centre), 200).blocks.map(keyOf)).toEqual(first.map(keyOf));
        const changed = new Set(blocksOf(after, whole(centre), 200).blocks.map(keyOf));
        const far = first.filter((block) => Math.abs(centroid(block.polygon).x - 40.15) > cellKm * 2 + wayReach);
        expect(far.length).toBeGreaterThan(50);
        expect(far.filter((block) => !changed.has(keyOf(block)))).toEqual([]);
        // Near it, the way cuts the blocks and lights the ground along it.
        expect(first.filter((block) => !changed.has(keyOf(block))).length).toBeGreaterThan(0);
    });

    it("makes only the cells coming into sight as the map moves, and none drawn again", () => {
        const centre = { x: -70, y: 25 };
        const scene = sceneAt(centre);
        const box = { left: centre.x - 0.4, right: centre.x, low: centre.y - 0.3, high: centre.y + 0.3 };
        const first = blocksOf(scene, box, 200);
        expect(first.made).toBe(first.cells);
        expect(blocksOf(scene, box, 200).made).toBe(0);
        // A cell to the east: at most two columns of cells across the box are new.
        const moved = blocksOf(scene, { ...box, left: box.left + cellKm, right: box.right + cellKm }, 200);
        expect(moved.made).toBeLessThanOrEqual(2 * Math.ceil((box.high - box.low) / cellKm + 3));
        // The cells looked at are those of the box, never the whole town.
        expect(first.cells).toBeLessThanOrEqual(Math.ceil((box.right - box.left) / cellKm + 3) * Math.ceil((box.high - box.low) / cellKm + 3));
        expect(first.cells).toBeLessThan(blocksOf(scene, whole(centre), 200).cells);
    });

    it("builds only where the character knows: near its places and along its ways, never on the street or the square", () => {
        const centre = { x: 12, y: -33 };
        const scene = sceneAt(centre);
        const { blocks } = blocksOf(scene, whole(centre), 200);
        const [street] = scene.ways;

        for (const block of blocks) {
            const point = centroid(block.polygon);
            const lit = scene.places.some((place) => distance(place, point) < placeReach) || toLine(point, street.course) < wayWidths.street / 2 + wayReach;
            expect(lit).toBe(true);
            expect(toLine(point, street.course)).toBeGreaterThan(wayWidths.street / 2);
            expect(distance(point, scene.places[5])).toBeGreaterThan(0.03);
        }
    });

    it("thins toward the edge, as a town with no walls has none, and leaves the water open", () => {
        const centre = { x: 0, y: 90 };
        const scene = { ...sceneAt(centre), places: [] as MapPoint[], ways: [{ kind: "street", course: [{ x: -0.7, y: 90 }, { x: 0.7, y: 90 }] }] };
        const share = (blocks: Block[], from: number, to: number): number =>
            blocks.filter((block) => {
                const away = distance(centroid(block.polygon), centre) / 0.6;
                return away >= from && away < to;
            }).length / (to - from);
        const { blocks } = blocksOf(scene, whole(centre), 200);
        expect(blocks.every((block) => distance(centroid(block.polygon), centre) <= 0.6)).toBe(true);
        expect(share(blocks, 0.9, 1)).toBeLessThan(share(blocks, 0.3, 0.7) * 0.7);
        const bay = { name: "Baia", within: [], x: 0.3, y: 90, radius: 0.12 };
        const wet = blocksOf({ ...scene, waters: [bay] }, whole(centre), 200).blocks;
        expect(wet.length).toBeLessThan(blocks.length);
        expect(wet.some((block) => distance(centroid(block.polygon), bay) < bay.radius)).toBe(false);
    });

    it("draws the blocks in their fabric's tone and hatching, edged in ink, a big one with its yard open; never a house (D-622)", () => {
        const centre = { x: -25, y: 60 };
        const scene = { ...sceneAt(centre), quarters: [{ name: "Orti", within: [], ...centre, radius: 0.15, fabric: "park", cell: [{ x: -25.3, y: 59.7 }, { x: -25.05, y: 59.7 }, { x: -25.05, y: 60.3 }, { x: -25.3, y: 60.3 }] }] };
        const view = { x: centre.x, y: centre.y, s: 2000 };
        const size = { width: 800, height: 500 };
        const X = (x: number): number => size.width / 2 + (x - view.x) * view.s;
        const Y = (y: number): number => size.height / 2 - (y - view.y) * view.s;
        const line = (points: MapPoint[]): string => points.map((point, index) => `${index === 0 ? "M" : "L"}${X(point.x)} ${Y(point.y)}`).join("");
        const drawing = TownDrawing({ scene, index: 0, view, size, line, X, Y });
        const nodes = nodesOf(drawing);
        const classes = nodes.map((node) => String(node.props.class ?? ""));
        expect(classes).toContain("block");
        expect(classes.filter((name) => name === "block").length).toBe(new Set(blocksOf(scene, { left: -25.2, right: -24.8, low: 59.875, high: 60.125 }, 2000).blocks.map((block) => block.fabric)).size);
        expect(classes.some((name) => /house|court|stall|trees/.test(name))).toBe(false);
        const parkHatch = nodes.find((node) => node.props.class === "block" && node.props.fill === "url(#map-block-park)");
        expect(parkHatch).toBeDefined();
        // A dense block of 40 m and more has its yard: a second ring, the other way round, in the same path.
        const dense = nodes.find((node) => node.props.class === "fabric-dense" && node.type === "g")?.props.children;
        const denseBlock = nodesOf(dense).find((node) => node.props.class === "block");
        expect(String(denseBlock?.props.d).split("M").length - 1).toBeGreaterThan(blocksOf(scene, { left: -25.2, right: -24.8, low: 59.875, high: 60.125 }, 2000).blocks.filter((block) => block.fabric === "dense").length);
    });

    it("gives the ground where two quarters overlap to the smaller, one inside the other or halfway, and draws it over the larger (CIT-8)", () => {
        const centre = { x: 77, y: -12 };
        const quarter = (name: string, x: number, radius: number, fabric: string) => ({ name, within: [], x: centre.x + x, y: centre.y, radius, fabric, cell: circle({ x: centre.x + x, y: centre.y }, radius, 48) });
        const fabricsAt = (quarters: ReturnType<typeof quarter>[], x: number): string[] =>
            blocksOf({ ...sceneAt(centre), quarters }, whole(centre), 400).blocks.filter((block) => distance(centroid(block.polygon), { x: centre.x + x, y: centre.y }) < 0.06).map((block) => block.fabric);
        // A market of 300 m with a park of 100 m inside it, the park listed first: in the park, park; round it, market.
        const nested = [quarter("Orti", 0.1, 0.1, "park"), quarter("Mercato", 0, 0.3, "market")];
        expect(new Set(fabricsAt(nested, 0.1))).toEqual(new Set(["park"]));
        expect(new Set(fabricsAt(nested, -0.2))).toEqual(new Set(["market"]));
        // Halfway: where the docks of 200 m overlap the market of 300 m, docks.
        const halfway = [quarter("Mercato", -0.15, 0.3, "market"), quarter("Porto", 0.15, 0.2, "docks")];
        expect(new Set(fabricsAt(halfway, 0.05))).toEqual(new Set(["docks"]));
        expect(new Set(fabricsAt(halfway, -0.3))).toEqual(new Set(["market"]));
        // On the map the larger first, and none of it under the smaller: its tile masked where the smaller lies.
        const view = { x: centre.x, y: centre.y, s: 60 };
        const size = { width: 800, height: 500 };
        const X = (x: number): number => size.width / 2 + (x - view.x) * view.s;
        const Y = (y: number): number => size.height / 2 - (y - view.y) * view.s;
        const line = (points: MapPoint[]): string => points.map((point, index) => `${index === 0 ? "M" : "L"}${X(point.x)} ${Y(point.y)}`).join("");
        const nodes = nodesOf(TownDrawing({ scene: { ...sceneAt(centre), quarters: nested }, index: 0, view, size, line, X, Y }));
        const tiles = nodes.filter((node) => node.props.class === "quarter");
        expect(tiles.map((node) => node.props.d)).toEqual([line(nested[1].cell) + "Z", line(nested[0].cell) + "Z"]);
        const masks = nodes.filter((node) => node.type === "mask" && String(node.props.id).startsWith("map-quarter-"));
        expect(masks).toHaveLength(1);
        expect(nodesOf(masks[0].props.children).some((node) => node.props.d === line(nested[0].cell) + "Z" && node.props.fill === "#000")).toBe(true);
    });
});
