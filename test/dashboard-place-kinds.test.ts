// The kinds of square a game adds or redraws, on the page (GRD-7): a game's own thing stands on the squares as the engine's it is like; its strokes are drawn
// in their box, in the map's materials, one a footprint or one a square; without strokes, or where they fail, the engine's drawing of its like, then a box;
// the key draws each thing small with the same drawing. A package's page code draws a kind the game declares over its strokes, the nearest package's.
import { type ComponentChildren, Fragment, h, type VNode } from "preact";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ShownGrid, ShownModule } from "../src/dashboard/data.ts";
import { groundBeside, groundUnder, kindAt, piecesOf, standsAs } from "../src/dashboard/place/map.ts";
import { drawMaterials } from "../src/map/index.ts";

type Feature = ShownGrid["legend"][number];
type At = { x: number; y: number; w: number; h: number; cells: number[][]; squares?: string[]; tone?: number; };
type SquareProps = { kind: string; box: [number, number]; squares: string[]; tone: number; material(name: string): string; words(text: string): string; };
type SquareCode = { package: string; version: string; draw: (props: SquareProps) => ComponentChildren; page(): object; };

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
const { Drawn, FallsBack, pathReads } = await import(new URL("../src/dashboard/place/drawn.tsx", import.meta.url).href) as {
    Drawn: (props: { feature: Feature; } & At) => VNode;
    FallsBack: { getDerivedStateFromError(): { broken: true; }; new(props: object): { state: object; render(): ComponentChildren; componentDidCatch(error: unknown): void; }; };
    pathReads: (d: string) => boolean;
};
const { MapKey } = await import(new URL("../src/dashboard/place/key.tsx", import.meta.url).href) as { MapKey: (props: { map: ShownGrid; reach: boolean; }) => VNode; };
const { Floor } = await import(new URL("../src/dashboard/place/floor.tsx", import.meta.url).href) as { Floor: (props: { map: ShownGrid; id: string; laid: object; }) => VNode; };
const { layPlace } = await import(new URL("../src/dashboard/place/laying.ts", import.meta.url).href) as { layPlace: (map: ShownGrid, self: undefined) => object; };
const { mapMaterials, materialClass } = await import(new URL("../src/dashboard/place/drawn.tsx", import.meta.url).href) as {
    mapMaterials: string[];
    materialClass: (name: string, tone: number) => string;
};
const { SquareCodes, squareCodeFor, squareCodesOf } = await import(new URL("../src/dashboard/packages/page-code.tsx", import.meta.url).href) as {
    SquareCodes: { Consumer: unknown; };
    squareCodesOf: (loaded: { module: ShownModule; loaded: unknown; }[]) => Map<string, SquareCode[]>;
    squareCodeFor: (codes: ReadonlyMap<string, SquareCode[]>, feature: { kind: string; drawers?: string[]; }) => SquareCode | undefined;
};

/** An element as drawn, its components worked out: its tag, its attributes, what it holds. */
interface Drawing
{
    type: string;
    props: Record<string, unknown>;
    children: Drawing[];
}

/**
 * What a node draws, its function components called, the outermost `broken` fences fallen back, down to the SVG's elements and their words; the packages'
 * drawings of kinds of square, `codes`, as the page's context gives them.
 */
function drawn(node: ComponentChildren, broken = 0, codes?: ReadonlyMap<string, SquareCode[]>): Drawing[]
{
    if (Array.isArray(node)) {
        return node.flatMap((one: ComponentChildren) => drawn(one, broken, codes));
    }

    if (typeof node === "string" || typeof node === "number") {
        return [{ type: "#text", props: { value: String(node) }, children: [] }];
    }

    if (node === null || typeof node !== "object" || !("type" in node)) {
        return [];
    }

    const { type, props } = node as VNode<Record<string, unknown> & { children?: ComponentChildren; }>;

    if (type === Fragment) {
        return drawn(props.children, broken, codes);
    }

    if (typeof type === "function") {
        if ((type as unknown) === FallsBack) {
            return broken > 0 ? drawn(props.to as ComponentChildren, broken - 1, codes) : drawn(props.children, 0, codes);
        }

        if ((type as unknown) === SquareCodes.Consumer) {
            return drawn((props.children as unknown as (value: unknown) => ComponentChildren)(codes), broken, codes);
        }

        return drawn((type as (props: object) => ComponentChildren)(props), broken, codes);
    }

    return [{ type, props, children: drawn(props.children, broken, codes) }];
}

/** Every element of a drawing, its own first. */
function all(drawings: Drawing[]): Drawing[]
{
    return drawings.flatMap((one) => [one, ...all(one.children)]);
}

/** The classes of the paths among elements. */
function pathClasses(elements: Drawing[]): string[]
{
    return elements.filter((one) => one.type === "path").map((one) => String(one.props.class));
}

const handcart: Feature = {
    symbol: "k",
    name: "carretto",
    kind: "handcart",
    like: "vehicle",
    footprint: [1, 2],
    box: [24, 48],
    draw: [{ d: "M4 14h16v32h-16z", material: "wood" }, { d: "M7 14L6 1M17 14L18 1", material: "line" }],
};
const rack: Feature = { symbol: "x", name: "rastrelliera", kind: "rope-rack", like: "counter", box: [40, 40], draw: [{ d: "M8 18h24v4h-24z", material: "wood" }] };
const coil: Feature = { symbol: "o", name: "rotoli", kind: "rope-coil", like: "barrel" };
const bench: Feature = { symbol: "s", name: "panca", kind: "seat", box: [40, 40], draw: [{ d: "M2 9h36v7h-36z", material: "dark-wood" }] };

describe("a game's own kind stands as the engine's thing it is like (GRD-7)", () => {
    const map: ShownGrid = {
        columns: 5,
        rows: 3,
        lines: [",,,,,", "ooo..", "....."],
        legend: [{ symbol: ",", name: "sidewalk", kind: "sidewalk" }, { symbol: ".", name: "asphalt", kind: "asphalt" }, coil],
        ground: "paving",
        exits: [],
        at: [],
    };

    it("is its like on the squares: a row of coils like barrels is a barrel a square, standing on the ground round it", () => {
        expect([standsAs(coil), standsAs(bench), kindAt(map, { column: 1, row: 1 })]).toEqual(["barrel", "seat", "barrel"]);
        expect(piecesOf(map, "o", standsAs(coil))).toHaveLength(3);
        expect(groundUnder(map).get("B2")).toBe("asphalt");
    });

    it("stands a row on the ground past its ends, whatever runs along it: planters against the houses are on the sidewalk, not the road", () => {
        const planters: ShownGrid = {
            ...map,
            lines: ["HHHHH", ",vvv,", "....."],
            legend: [{ symbol: "H", name: "houses", kind: "building" }, ...map.legend.slice(0, 2), { symbol: "v", name: "planter", kind: "planter", like: "counter" }],
        };
        expect(groundUnder(planters).get("C2")).toBe("sidewalk");
    });
});

describe("a game's strokes on the map (GRD-7)", () => {
    it("draws a thing of a size in its footprint's box, its strokes fitted to their box, turned a quarter where the box lies", () => {
        const upright = all(drawn(Drawn({ feature: handcart, x: 40, y: 80, w: 40, h: 80, cells: [[40, 80], [40, 120]] })));
        const svg = upright.find((one) => one.type === "svg");
        expect(svg?.props).toMatchObject({ width: 40, height: 80, viewBox: "0 0 24 48" });
        expect(upright.find((one) => one.type === "g")?.props.transform).toBe("translate(40 80)");
        expect(pathClasses(upright)).toEqual(["lm-draw wood", "lm-draw line"]);
        const lying = all(drawn(Drawn({ feature: handcart, x: 0, y: 0, w: 80, h: 40, cells: [[0, 0], [40, 0]] })));
        expect(lying.find((one) => one.type === "g")?.props.transform).toBe("translate(80 0) rotate(90)");
        expect(lying.find((one) => one.type === "svg")?.props).toMatchObject({ width: 40, height: 80 });
    });

    it("draws a thing of no size one a square along its piece, never stretched over it", () => {
        const drawing = all(drawn(Drawn({ feature: rack, x: 0, y: 0, w: 120, h: 40, cells: [[0, 0], [40, 0], [80, 0]] })));
        const boxes = drawing.filter((one) => one.type === "svg").map((one) => [one.props.width, one.props.height, one.props.viewBox]);
        expect(boxes).toEqual([[40, 40, "0 0 40 40"], [40, 40, "0 0 40 40"], [40, 40, "0 0 40 40"]]);
        expect(drawing.filter((one) => one.type === "g").map((one) => one.props.transform)).toEqual(["translate(0 0)", "translate(40 0)", "translate(80 0)"]);
    });

    it("draws a game's own kind without strokes as its like, and an engine's thing redrawn with the game's strokes in place of its own", () => {
        const barrels = all(drawn(Drawn({ feature: coil, x: 0, y: 0, w: 80, h: 40, cells: [[0, 0], [40, 0]] })));
        expect(barrels.filter((one) => one.type === "circle").map((one) => one.props.class)).toEqual(["lm-wood", "lm-detail", "lm-wood", "lm-detail"]);
        expect(pathClasses(all(drawn(Drawn({ feature: bench, x: 0, y: 0, w: 40, h: 40, cells: [[0, 0]] }))))).toEqual(["lm-draw dark-wood"]);
    });
});

describe("a drawing that fails gives way (GRD-7)", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    it("reads a stroke as SVG does: a move first, whole groups of numbers, an arc's flags alone or run together", () => {
        expect(["M4 4h32v32h-32Z", "M10 21c0 8 4 8 4 0", "m1.5.5l-2-2 3 3", "M8 19a6 6 0 1 1 12 0", "M0 0a1 1 0 0012 0z", "M1 2 3 4"].map(pathReads)).toEqual([true, true, true, true, true, true]);
        expect(["", "L4 4", "M4", "M4 4L", "M4 4h", "M4 4 5", "M0 0a1 1 0 2 1 2 0"].map(pathReads)).toEqual([false, false, false, false, false, false, false]);
    });

    it("draws the like in place of strokes that do not read, and the engine's own drawing in place of a redrawn engine's thing", () => {
        const broken = { ...handcart, draw: [{ d: "M4 4L", material: "wood" }] };
        const at = { x: 0, y: 0, w: 40, h: 80, cells: [[0, 0], [0, 40]] };
        expect(() => drawn(Drawn({ feature: broken, ...at }))).toThrow("The stroke M4 4L is not the d of an SVG path.");
        // Fenced, the cart the handcart is like, the engine's: its bed's planks and wheels, none of the game's strokes.
        const cart = all(drawn(Drawn({ feature: broken, ...at }), 1));
        expect(pathClasses(cart)).not.toContain("lm-draw wood");
        expect(cart.filter((one) => one.props.class === "lm-wood")).toHaveLength(1);
        const seat = drawn(Drawn({ feature: { ...bench, draw: [{ d: "Z", material: "wood" }] }, x: 0, y: 0, w: 40, h: 40, cells: [[0, 0]] }), 1);
        expect(all(seat).map((one) => one.props.class)).toEqual(["lm-wood"]);
    });

    it("draws a box with the symbol where the engine's drawing throws too, and says a failure once in the console", () => {
        expect(FallsBack.getDerivedStateFromError()).toEqual({ broken: true });
        const warn = vi.spyOn(console, "warn").mockImplementation(() => undefined);
        const fence = new FallsBack({ what: "barrel", instead: "a box", to: "the box", children: "the barrel" });
        // The state Preact gives a component before its first render.
        fence.state = {};
        expect(fence.render()).toBe("the barrel");
        fence.state = { broken: true };
        expect(fence.render()).toBe("the box");
        fence.componentDidCatch(new TypeError("cells is undefined"));
        fence.componentDidCatch(new TypeError("cells is undefined"));
        expect(warn.mock.calls).toEqual([["barrel: its drawing on the map failed, and the map draws a box in its place. cells is undefined"]]);
        // Two fences, one in the other: the engine's thing, and past it the box.
        const engine = all(drawn(Drawn({ feature: coil, x: 0, y: 0, w: 40, h: 40, cells: [[0, 0]] }), 1));
        expect(engine.filter((one) => one.type !== "#text").map((one) => one.props.class)).toEqual(["lm-thing-any", "lm-thing-symbol"]);
        expect(engine.find((one) => one.type === "#text")?.props.value).toBe("o");
    });
});

describe("the key draws a game's thing small with its own drawing (GRD-7)", () => {
    it("draws the handcart's strokes lying across its swatch, the coils as barrels, under the names the legend gives", () => {
        const map: ShownGrid = { columns: 2, rows: 1, lines: ["ko"], legend: [handcart, coil], ground: "paving", exits: [], at: [] };
        const items = all(drawn(MapKey({ map, reach: false }))).filter((one) => one.type === "li");
        expect(items.map((item) => all(item.children).find((one) => one.props.class === "lm-key-name")?.children[0]?.props.value)).toEqual(["carretto", "rotoli"]);
        const [cart, coils] = items.map((item) => all(item.children));
        expect(pathClasses(cart)).toEqual(["lm-draw wood", "lm-draw line"]);
        expect(cart.find((one) => one.type === "g")?.props.transform).toMatch(/rotate\(90\)/);
        expect(coils.filter((one) => one.type === "circle").map((one) => one.props.class)).toEqual(["lm-wood", "lm-detail"]);
    });
});

describe("a floor and a ground the legend names are drawn as what they are, whatever the place's ground is, and named in the key (GRD-2)", () => {
    const [floor, wall]: Feature[] = [{ symbol: ".", name: "floor", kind: "floor" }, { symbol: "#", name: "wall", kind: "wall", blocks: true }];
    const asphalt: Feature = { symbol: ".", name: "asphalt", kind: "asphalt" };
    const roof: Feature = { symbol: "R", name: "Tetto del magazzino", kind: "floor" };
    const grass: Feature = { symbol: ",", name: "erba", kind: "ground" };
    const vent: Feature = { symbol: "v", name: "sfiato", kind: "crate" };

    const mapOf = (lines: string[], legend: Feature[], ground: string, openGround?: string): ShownGrid => ({
        columns: lines[0].length,
        rows: lines.length,
        lines,
        legend,
        ground,
        ...(openGround === undefined ? {} : { openGround }),
        exits: [],
        at: [],
    });

    /** The grounds a map draws over the place's own, each by its class, with how many squares. */
    const groundsOf = (map: ShownGrid): Record<string, number> => {
        const counts: Record<string, number> = {};

        for (const one of all(drawn(Floor({ map, id: "m", laid: layPlace(map, undefined) }))).filter((each) => each.type === "g" && /^lm-ground-/.test(String(each.props.class)))) {
            counts[String(one.props.class)] = (counts[String(one.props.class)] ?? 0) + 1;
        }

        return counts;
    };

    const keyNames = (map: ShownGrid): unknown[] => all(drawn(MapKey({ map, reach: false }))).filter((one) => one.props.class === "lm-key-name").map((one) => one.children[0]?.props.value);

    it.each(["plain", "forest", "paving", "cave", "urban"])("draws a roof as a floor on a place of %s, under what stands on it too, with its edge", (ground) => {
        const map = mapOf([".....", ".RRR.", ".RvR.", "....."], [asphalt, roof, vent], ground);
        expect(groundsOf(map)).toEqual({ "lm-ground-asphalt": 14, "lm-ground-laid-floor": 6 });
        const edge = all(drawn(Floor({ map, id: "m", laid: layPlace(map, undefined) }))).find((one) => one.props.class === "lm-floor-edge");
        expect(String(edge?.props.d).match(/M/g)).toHaveLength(10);
        expect(keyNames(map)).toEqual(["asphalt", "Tetto del magazzino", "sfiato"]);
        // Its square in the key too.
        expect(all(drawn(MapKey({ map, reach: false }))).filter((one) => one.props.class === "lm-ground-laid-floor")).toHaveLength(1);
    });

    it("tells it from the ground every map has: a deck on the grass, with a gate half on each", () => {
        const map = mapOf(["...", "fff", "RRR"], [floor, roof, { symbol: "f", name: "ringhiera", kind: "fence" }], "forest");
        expect(groundBeside(map, groundUnder(map), { column: 1, row: 1 })).toEqual({ across: true, after: "laid-floor" });
        expect(groundsOf(map)).toEqual({ "lm-ground-laid-floor": 6 });
        expect(keyNames(map)).toEqual(["Tetto del magazzino", "ringhiera"]);
    });

    it("draws a ground named round a building as the place's open ground, not as its floor", () => {
        const map = mapOf([",,,,,", ",###,", ",#.#,", ",#+#,", ",,,,,"], [floor, wall, { symbol: "+", name: "door", kind: "door" }, grass], "floor", "forest");
        const drawing = all(drawn(Floor({ map, id: "m", laid: layPlace(map, undefined) })));
        // Sixteen squares, and the half of the door toward it.
        const open = drawing.filter((one) => one.props.class === "lm-open-ground lm-look-forest");
        expect(open.map((one) => String(one.children[0].props.d).match(/M/g)?.length)).toEqual([17]);
        expect(keyNames(map)).toEqual(["wall", "door", "erba"]);
    });

    it("leaves as they are a floor on a floor and a ground on open ground", () => {
        expect(groundsOf(mapOf(["#####", "#.RR#", "#####"], [floor, wall, roof], "floor"))).toEqual({});
        const meadow = mapOf([",,."], [grass, asphalt], "plain");
        expect(groundsOf(meadow)).toEqual({ "lm-ground-ground": 2, "lm-ground-asphalt": 1 });
        expect(all(drawn(Floor({ map: meadow, id: "m", laid: layPlace(meadow, undefined) }))).some((one) => String(one.props.class).startsWith("lm-open-ground"))).toBe(false);
    });

    it("names in the key neither the floor every map has nor one called just that, and names the one the master called his own way", () => {
        expect(keyNames(mapOf(["..#"], [floor, wall], "floor"))).toEqual(["wall"]);
        expect(keyNames(mapOf(["..#"], [{ ...floor, name: "Floor" }, wall], "floor"))).toEqual(["wall"]);
        expect(keyNames(mapOf([",,."], [{ ...floor, name: "assi sconnesse" }, { ...grass, name: "ground" }], "floor", "plain"))).toEqual(["assi sconnesse"]);
    });
});

describe("a package's page code draws a kind the game declares (GRD-7)", () => {
    afterEach(() => {
        vi.restoreAllMocks();
    });

    const scooter: Feature = { symbol: "z", name: "scooter", kind: "scooter", like: "vehicle", footprint: [1, 2], box: [24, 48], draw: [{ d: "M6 4h12v40h-12z", material: "metal" }], drawers: ["street-life"] };
    const page = { words: (text: string) => `«${text}»` };
    // A scooter in its paint, the words of its package and what it was given, as a package draws it.
    const given: SquareProps[] = [];

    const paint = (props: SquareProps) => {
        given.push(props);
        return h("path", { d: "M6 4h12v40h-12z", class: props.material("bodywork"), "aria-label": props.words("scooter") });
    };

    const codes = (draw: SquareCode["draw"], kind = "scooter"): Map<string, SquareCode[]> => new Map([[kind, [{ package: "street-life", version: "1.0.0", draw, page: () => page }]]]);

    it("draws in the kind's box, over its strokes, given the kind, its box, the squares one takes, its tone and the map's paint for it", () => {
        given.length = 0;
        const at = { x: 0, y: 40, w: 40, h: 80, cells: [[0, 40], [0, 80]], squares: ["A2", "A3"], tone: 6 };
        const drawing = all(drawn(Drawn({ feature: scooter, ...at }), 0, codes(paint)));
        expect(drawing.find((one) => one.type === "svg")?.props).toMatchObject({ width: 40, height: 80, viewBox: "0 0 24 48" });
        expect(pathClasses(drawing)).toEqual(["lm-draw bodywork tone-2"]);
        expect(drawing.find((one) => one.type === "path")?.props["aria-label"]).toBe("«scooter»");
        expect(given.map(({ kind, box, squares, tone }) => ({ kind, box, squares, tone }))).toEqual([{ kind: "scooter", box: [24, 48], squares: ["A2", "A3"], tone: 2 }]);
    });

    it("draws a kind of no size one a square, the next square the next tone, each with its square", () => {
        given.length = 0;
        const at = { x: 0, y: 0, w: 120, h: 40, cells: [[0, 0], [40, 0], [80, 0]], squares: ["A1", "B1", "C1"], tone: 3 };
        expect(pathClasses(all(drawn(Drawn({ feature: { ...rack, drawers: ["street-life"] }, ...at }), 0, codes(paint, "rope-rack"))))).toEqual(["lm-draw bodywork tone-3", "lm-draw bodywork tone-0", "lm-draw bodywork tone-1"]);
        expect(given.map((props) => props.squares)).toEqual([["A1"], ["B1"], ["C1"]]);
    });

    it("gives the classes of the map's materials, the engine's own list, and throws for a colour", () => {
        expect(mapMaterials).toEqual([...drawMaterials]);
        expect([materialClass("leaf", 1), materialClass("bodywork", 5)]).toEqual(["lm-draw leaf", "lm-draw bodywork tone-1"]);
        expect(() => materialClass("red", 0)).toThrow("red is not one of the map's materials");
    });

    it("gives way to the game's strokes where it throws, else to the like, saying whose code broke; the map draws on", () => {
        const at = { x: 0, y: 0, w: 40, h: 80, cells: [[0, 0], [0, 40]], squares: ["A1", "A2"] };
        const broken = codes(() => {
            throw new TypeError("wheels is undefined");
        });
        expect(() => drawn(Drawn({ feature: scooter, ...at }), 0, broken)).toThrow("wheels is undefined");
        expect(pathClasses(all(drawn(Drawn({ feature: scooter, ...at }), 1, broken)))).toEqual(["lm-draw metal"]);
        // Without strokes, the cart it is like: its bed in wood.
        const bare = { ...scooter, draw: undefined };
        expect(all(drawn(Drawn({ feature: bare, ...at }), 1, broken)).filter((one) => one.props.class === "lm-wood")).toHaveLength(1);
        // The fence round it names the kind, the package and what stands in its place.
        const fence = (Drawn({ feature: bare, ...at }).props.children as (value: unknown) => VNode<{ what: string; instead: string; }>)(broken);
        expect([fence.type, fence.props.what, fence.props.instead]).toEqual([FallsBack, "scooter (street-life 1.0.0's page code)", "the engine's vehicle"]);
        // A colour where a material goes throws too, and gives way the same.
        const red = codes((props) => h("path", { d: "M0 0h4v4z", class: props.material("red") }));
        expect(() => drawn(Drawn({ feature: scooter, ...at }), 0, red)).toThrow("red is not one of the map's materials");
    });

    it("draws the strokes without a module, and never draws by code a kind the game does not declare", () => {
        const at = { x: 0, y: 0, w: 40, h: 80, cells: [[0, 0], [0, 40]] };
        expect(pathClasses(all(drawn(Drawn({ feature: scooter, ...at }))))).toEqual(["lm-draw metal"]);
        expect(pathClasses(all(drawn(Drawn({ feature: scooter, ...at }), 0, new Map())))).toEqual(["lm-draw metal"]);
        // The coils have no box, as the game declares no such kind: barrels, whatever a package draws as rope-coil.
        const coils = all(drawn(Drawn({ feature: coil, x: 0, y: 0, w: 40, h: 40, cells: [[0, 0]] }), 0, codes(paint, "rope-coil")));
        expect([pathClasses(coils), coils.filter((one) => one.type === "circle").map((one) => one.props.class)]).toEqual([[], ["lm-wood", "lm-detail"]]);
    });

    it("draws it small in the key with the same drawing", () => {
        const map: ShownGrid = { columns: 1, rows: 2, lines: ["z", "z"], legend: [scooter], ground: "paving", exits: [], at: [] };
        const item = all(drawn(MapKey({ map, reach: false }), 0, codes(paint))).filter((one) => one.type === "li")[0];
        expect(pathClasses(all(item.children))).toEqual(["lm-draw bodywork tone-0"]);
    });

    it("draws the strokes of a nearer layer, never the code of a package under it: only the kind's drawers may draw it", () => {
        const at = { x: 0, y: 0, w: 40, h: 80, cells: [[0, 0], [0, 40]] };
        const redrawn = (drawers?: string[]): Feature => ({ ...scooter, drawers });
        expect(pathClasses(all(drawn(Drawn({ feature: redrawn(), ...at }), 0, codes(paint))))).toEqual(["lm-draw metal"]);
        expect(pathClasses(all(drawn(Drawn({ feature: redrawn(["night-life"]), ...at }), 0, codes(paint))))).toEqual(["lm-draw metal"]);
        expect(pathClasses(all(drawn(Drawn({ feature: redrawn(["night-life", "street-life"]), ...at }), 0, codes(paint))))).toEqual(["lm-draw bodywork tone-0"]);
    });

    it("takes the nearest package's of the kind's drawers; none of a module coming or broken", () => {
        const module = (name: string, kind: "system" | "extension"): ShownModule => ({ package: name, kind, version: "1.0.0", address: `/pkg/${name}/page.js`, figures: {} });
        const [system, street, night] = [() => null, () => null, () => null];
        const loaded = [
            { module: module("street-life", "extension"), loaded: { squares: { scooter: street, bin: street } } },
            { module: module("black-city", "system"), loaded: { squares: { scooter: system, kiosk: system, van: "not a component" } } },
            { module: module("night-life", "extension"), loaded: { squares: { bin: night } } },
            { module: module("coming", "extension"), loaded: undefined },
            { module: module("broken", "extension"), loaded: new Error("gone") },
        ];
        const drawings = squareCodesOf(loaded);
        expect([...drawings].map(([kind, found]) => [kind, found.map((code) => [code.package, code.draw])])).toEqual([
            ["scooter", [["street-life", street], ["black-city", system]]],
            ["bin", [["street-life", street], ["night-life", night]]],
            ["kiosk", [["black-city", system]]],
        ]);
        const drawer = (kind: string, ...drawers: string[]): string | undefined => squareCodeFor(drawings, { kind, drawers })?.package;
        expect(drawer("scooter", "night-life", "street-life", "black-city")).toBe("street-life");
        expect(drawer("bin", "night-life", "street-life")).toBe("night-life");
        // The system's code under an extension that redrew the kiosk with strokes.
        expect(drawer("kiosk", "night-life", "street-life")).toBeUndefined();
        expect(squareCodeFor(drawings, { kind: "scooter" })).toBeUndefined();
    });
});
