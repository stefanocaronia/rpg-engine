// A thing on squares that are not a whole box (GRD-6), as a counter in an L or a ring of tables: every kind drawn on its own squares alone, so that nothing it
// does not take, as the table in the counter's elbow, is ever covered.
import { type ComponentChildren, Fragment, type VNode } from "preact";
import { describe, expect, it } from "vitest";
import { drawnKinds } from "../src/dashboard/place/map.ts";

const { fillsBox, squareBoxes, squaresOutline } = await import(new URL("../src/dashboard/place/outline.ts", import.meta.url).href) as typeof import("../src/dashboard/place/outline.ts");
// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { Thing } = await import(new URL("../src/dashboard/place/things.tsx", import.meta.url).href) as {
    Thing: (props: { kind: string; symbol: string; x: number; y: number; w: number; h: number; cells: number[][]; }) => VNode;
};

const side = 40;
const cellsOf = (...rows: string[]): number[][] => rows.flatMap((row, y) => [...row].flatMap((mark, x) => (mark === "x" ? [[x * side, y * side]] : [])));
const shapes: Record<string, string[]> = { "an L": ["x..", "x..", "xxx"], "a ring": ["xxx", "x.x", "xxx"], "a T": ["xxx", ".x."], "an S": ["xx.", ".xx"], "a thick L": ["xx..", "xx..", "xxxx", "xxxx"] };

/** The elements a node draws, its components called; what is drawn turned, as a car, by the box it is laid on. */
function elements(node: ComponentChildren): VNode<Record<string, unknown>>[]
{
    if (Array.isArray(node)) {
        return node.flatMap((one: ComponentChildren) => elements(one));
    }

    if (node === null || typeof node !== "object" || !("type" in node)) {
        return [];
    }

    const { type, props } = node as VNode<Record<string, unknown> & { children?: ComponentChildren; }>;

    // A thing laid on its box is drawn from the box's corner, turned a quarter where it lies: a plain box stands for it.
    if (typeof type === "function" && type.name === "Lying") {
        return [{ type: "rect", props: { x: props.x, y: props.y, width: props.w, height: props.h } } as unknown as VNode<Record<string, unknown>>];
    }

    return type === Fragment ? elements(props.children) : typeof type === "function" ? elements((type as (props: object) => ComponentChildren)(props)) : [node as VNode<Record<string, unknown>>, ...elements(props.children)];
}

/** The loops of an outline, each by its corners. */
function loops(d: string): number[][][]
{
    return d.split("Z").filter((loop) => loop !== "").map((loop) => [...loop.matchAll(/[ML](-?[\d.]+) (-?[\d.]+)(?:Q(-?[\d.]+) (-?[\d.]+))?/g)].map(([, x, y, qx, qy]) => [Number(qx ?? x), Number(qy ?? y)]));
}

/** Whether a point is inside an outline, by the sides a line to its right crosses. */
function inside(d: string, x: number, y: number): boolean
{
    return loops(d).flatMap((loop) => loop.map((from, index) => [from, loop[(index + 1) % loop.length]])).filter(([[x1, y1], [x2, y2]]) => (y1 > y) !== (y2 > y) && x < x1 + (y - y1) / (y2 - y1) * (x2 - x1)).length % 2 === 1;
}

describe("the outline of a thing's squares", () => {
    it.each(Object.entries(shapes))("goes round %s, set in from its sides, with nothing on the squares that are not its own", (_, rows) => {
        const cells = cellsOf(...rows);
        const d = squaresOutline(cells, 5, 4);

        for (const [index, mark] of rows.join("").split("").entries()) {
            const [x, y] = [(index % rows[0].length) * side, Math.floor(index / rows[0].length) * side];
            const points = [[20, 20], [4, 20], [36, 20], [20, 4], [20, 36]].map(([dx, dy]) => inside(d, x + dx, y + dy));

            if (mark === "x") {
                expect(points[0]).toBe(true);
            } else {
                expect(points).toEqual([false, false, false, false, false]);
            }
        }
    });

    it("is a loop a part and a loop a hole, and two squares that touch by a corner stay two", () => {
        expect([loops(squaresOutline(cellsOf("xxx", "x.x", "xxx"), 5)), loops(squaresOutline(cellsOf("x.", ".x"), 5))].map((all) => all.length)).toEqual([2, 2]);
        expect(squaresOutline(cellsOf("xx"), 5)).toBe("M5 5L75 5L75 35L5 35Z");
    });

    it("divides the squares into boxes, the largest first, each square in one", () => {
        expect(squareBoxes(cellsOf("xx..", "xx..", "xxxx"))).toEqual([{ x: 0, y: 0, w: 80, h: 120 }, { x: 80, y: 80, w: 80, h: 40 }]);
        expect([fillsBox(cellsOf("xx"), 80, 40), fillsBox(cellsOf("xx", "x."), 80, 80)]).toEqual([true, false]);
    });
});

describe("a kind drawn on squares that are not a whole box", () => {
    // The squares a shape's box holds and the shape does not, by their middles.
    const missing = (rows: string[]): number[][] => rows.flatMap((row, y) => [...row].flatMap((mark, x) => (mark === "x" ? [] : [[x * side + side / 2, y * side + side / 2]])));

    it.each([...drawnKinds, "a kind of no drawing"])("%s covers no square that is not its own", (kind) => {
        for (const rows of Object.values(shapes)) {
            const [w, h] = [rows[0].length * side, rows.length * side];
            const drawn = elements(Thing({ kind, symbol: "k", x: 0, y: 0, w, h, cells: cellsOf(...rows) }));
            const covered = drawn.filter(({ type, props }) =>
                missing(rows).some(([x, y]) => {
                    const at = (name: string): number => Number(props[name]);
                    return type === "rect"
                        ? x > at("x") && x < at("x") + at("width") && y > at("y") && y < at("y") + at("height")
                        : type === "circle"
                        ? Math.hypot(x - at("cx"), y - at("cy")) < at("r")
                        : type === "text"
                        ? Math.abs(x - at("x")) < side / 2 && Math.abs(y - at("y")) < side / 2
                        : type === "path" && /^M[-\d. LQZM]+$/.test(String(props.d)) && inside(String(props.d), x, y);
                })
            );
            expect(covered.map(({ type, props }) => ({ type, props }))).toEqual([]);
        }
    });

    it("draws a whole box as ever, in one piece", () => {
        const [body] = elements(Thing({ kind: "table", symbol: "k", x: 0, y: 0, w: 80, h: 40, cells: cellsOf("xx") }));
        expect([body.type, Number(body.props.width).toFixed(1), Number(body.props.height).toFixed(1)]).toEqual(["rect", "68.8", "28.8"]);
    });
});
