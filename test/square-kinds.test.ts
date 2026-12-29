// The kinds of square a game adds to a place's map, or redraws (GRD-7, GRD-2, D-660): only things, each with the engine's it stands as, drawn in strokes of the
// map's materials; a game system's, its extensions' and the campaign's in layers (CAM-2), a wrong layer left out (CAM-3); what write says and view sends.
import { appendFileSync, cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { howToDrawMap } from "../src/commands/shared/places/index.ts";
import type { Context } from "../src/core/context.ts";
import { drawMaterials, groundKinds, kindLook, pathReads, squareKindIssues, squareKinds, squareKindsIssues, thingKinds } from "../src/map/index.ts";
import type { World } from "../src/pages/index.ts";
import { findSystem } from "../src/systems/index.ts";
import { systemChecks } from "../src/testing/system-checks.ts";
import { inPlay, madeSystem, makeTempFolder, removeFolder, testContext, testSystemFolders } from "./support.ts";

const box = "M4 4h32v32h-32Z";

describe("the engine's kinds and what a game may add (GRD-7)", () => {
    it("splits the engine's list into ground and structures, closed, and things, the rest; a stroke names a material, never a colour", () => {
        expect(thingKinds).toEqual(squareKinds.filter((kind) => !groundKinds.includes(kind)));
        expect(thingKinds).toEqual(expect.arrayContaining(["tree", "pillar", "vehicle", "table"]));
        expect(thingKinds).not.toEqual(expect.arrayContaining(["wall"]));
        expect(drawMaterials).toEqual(["wood", "dark-wood", "stone", "metal", "cloth", "glass", "paint", "leaf", "water", "fire", "paper", "ink", "line", "bodywork"]);
    });

    it("takes a thing of the game's own that stands as one of the engine's, and the engine's own thing with only its drawing", () => {
        expect(squareKindIssues("gallows", { like: "pillar", draw: [{ d: box, material: "dark-wood" }], size: { width: "2 m", length: "2 m" } })).toEqual([]);
        expect(squareKindIssues("hay-cart", { like: "vehicle" })).toEqual([]);
        expect(squareKindIssues("table", { draw: [{ d: box, material: "wood" }] })).toEqual([]);
    });

    it("refuses ground or a structure, more than a drawing for the engine's thing, a like that is no thing, a colour (GRD-7)", () => {
        expect(squareKindIssues("road", { draw: [{ d: box, material: "stone" }] })).toEqual([
            "square-kinds.road: road is ground or a structure, which the page draws by its neighbours, and a game adds or redraws only things: take it away",
        ]);
        // The street's own, which the engine draws by their neighbours whether its list has them yet or not.
        expect(squareKindIssues("sidewalk", { like: "pillar" })).toHaveLength(1);
        expect(squareKindIssues("table", { like: "pillar", size: { width: "1 m", length: "2 m" }, draw: [{ d: box, material: "wood" }] })).toEqual([
            "square-kinds.table: table is one of the engine's things, and a game changes only its drawing: take away like and size",
        ]);
        expect(squareKindIssues("table", {})).toEqual(["square-kinds.table: give draw, the strokes that take the place of the engine's drawing of table, or take the entry away"]);
        expect(squareKindIssues("gallows", { draw: [{ d: box, material: "wood" }] })[0]).toMatch(/^square-kinds\.gallows: give like, one of the engine's things, .*such as like: pillar$/);
        expect(squareKindIssues("gallows", { like: "road" })[0]).toMatch(/^square-kinds\.gallows\.like: road is not one of the engine's things: give one of low-wall, hedge/);
        expect(squareKindIssues("gallows", { like: "pillar", draw: [{ d: box, material: "wood" }, { d: box, material: "#ff0000" }] })).toEqual([
            "square-kinds.gallows.draw.1.material: #ff0000 is not one of the map's materials, and a drawing names no colour: give one of wood, dark-wood, stone, metal, cloth, glass, paint, leaf, water, fire, paper, ink, line, bodywork",
        ]);
        expect(squareKindIssues("gallows", { like: "pillar", draw: [{ d: "M4 4L", material: "wood" }] })[0]).toMatch(/^square-kinds\.gallows\.draw\.0\.d: it does not read as the d of an SVG path, .*such as M4 4h32v32h-32Z$/);
        const many = Object.fromEntries(Array.from({ length: 31 }, (_, index) => [`prop-${index}`, { like: "crate" }]));
        expect(squareKindsIssues(many)).toEqual(["square-kinds: give at most 30 kinds, each a thing of the game's own"]);
    });

    it("counts a thing's size in squares of the system's, never less than one, and draws a game's strokes in a box of 20 to a metre (GRD-7)", () => {
        const played = {
            gallows: { like: "pillar", draw: [{ d: box, material: "wood" }], size: { width: 2, length: 2 } },
            post: { like: "pillar", draw: [{ d: box, material: "metal" }], size: { width: 0.3, length: 0.3 } },
            "hay-cart": { like: "vehicle" },
            table: { draw: [{ d: box, material: "wood" }] },
        };
        // The engine's car, 2 m by 4.5 m: one square by two of 2 m, one by three of 1.5 m.
        expect(kindLook("car", {}, 2)).toEqual({ footprint: [1, 2] });
        expect(kindLook("car", {}, 1.5)).toEqual({ footprint: [1, 3] });
        expect(kindLook("gallows", played, 1.5)).toEqual({ footprint: [1, 1], like: "pillar", draw: played.gallows.draw, box: [40, 40] });
        expect(kindLook("post", played, 1.5)).toMatchObject({ footprint: [1, 1], box: [6, 6] });
        // A kind of the game's without strokes has its box too, for its package's page code.
        expect(kindLook("hay-cart", played, 1.5)).toEqual({ like: "vehicle", box: [40, 40] });
        expect(kindLook("table", played, 1.5)).toEqual({ draw: played.table.draw, box: [40, 40] });
        expect([kindLook("wall", played, 1.5), kindLook("siege-engine", played, 1.5), kindLook("toString", played, 1.5)]).toEqual([{}, {}, {}]);
    });
});

describe("a stroke's d as the engine and the page read it (GRD-7)", () => {
    it("gives one answer in the engine and on the page", async () => {
        const page = await import(new URL("../src/dashboard/place/drawn.tsx", import.meta.url).href) as { pathReads: (d: string) => boolean; };
        const strokes = ["M4 4h32v32h-32Z", "M10 21c0 8 4 8 4 0", "m1.5.5l-2-2 3 3", "M8 19a6 6 0 1 1 12 0", "M0 0a1 1 0 0012 0z", "M1 2 3 4", "", "L4 4", "M4", "M4 4L", "M4 4h", "M4 4 5", "M0 0a1 1 0 2 1 2 0"];
        expect(strokes.map(pathReads)).toEqual(strokes.map(page.pathReads));
        expect(strokes.map(pathReads)).toEqual([true, true, true, true, true, true, false, false, false, false, false, false, false]);
    });
});

describe("a game system's square-kinds (GRD-7)", () => {
    const base = "title: one of our own\nlanguage: it\n";

    it("reads its kinds with their size in metres, and refuses a name, a stroke or a size written wrongly", () => {
        const yaml = (kinds: string): string => join(madeSystem("nostro", { "system.yaml": `${base}square-kinds:\n${kinds}` }), "nostro");
        const read = findSystem([join(yaml("  gallows: {like: pillar, draw: [{d: M4 4h32v32h-32Z, material: wood}], size: {width: 2 m, length: 3 m}}\n"), "..")], "nostro");
        expect(read?.squareKinds).toEqual({ gallows: { like: "pillar", draw: [{ d: box, material: "wood" }], size: { width: 2, length: 3 } } });
        expect(findSystem([join(yaml("  hay-cart: {like: vehicle}\n"), "..")], "nostro")?.squareKinds).toEqual({ "hay-cart": { like: "vehicle" } });
        const refused = (kinds: string): () => unknown => () => findSystem([join(yaml(kinds), "..")], "nostro");
        expect(refused("  Forca: {like: pillar}\n")).toThrow("write a kind's name in English, lowercase with hyphens, such as gallows or hay-cart");
        expect(refused("  gallows: {like: pillar, draw: [{d: M4 4h32v32h-32Z}]}\n")).toThrow("square-kinds.gallows.draw.0.material");
        expect(refused("  gallows: {like: pillar, draw: [{d: \"<path d='M4 4'/>\", material: wood}]}\n")).toThrow("write it as the d of an SVG path");
        expect(refused("  gallows: {like: pillar, size: {width: 6 ft, length: 6 ft}}\n")).toThrow("square-kinds.gallows.size.width: write it in km or m");
        expect(refused("  gallows: {like: pillar, size: {width: 2 m}}\n")).toThrow("square-kinds.gallows.size.length");
        expect(refused("  ship: {like: vehicle, size: {width: 8 m, length: 40 m}}\n")).toThrow("a thing is 0.1 m to 30 m a side");
        expect(refused("  speck: {like: pillar, size: {width: 0.01 m, length: 1 m}}\n")).toThrow("a thing is 0.1 m to 30 m a side");
        expect(refused(`  gallows: {like: pillar, draw: [${Array.from({ length: 41 }, () => `{d: ${box}, material: wood}`).join(", ")}]}\n`)).toThrow("give at most 40 strokes");
        expect(refused("  gallows: {like: pillar, colour: red}\n")).toThrow('square-kinds.gallows: unknown key "colour"');
    });

    it("says in the checks of a system what of its kinds the map refuses (GRD-7)", () => {
        const systems = madeSystem("stretto", { "system.yaml": `${base}square-kinds:\n  road: {draw: [{d: ${box}, material: stone}]}\n  gallows: {like: pillar}\n` });
        expect(systemChecks(join(systems, "stretto")).declarations).toEqual([
            "square-kinds.road: road is ground or a structure, which the page draws by its neighbours, and a game adds or redraws only things: take it away",
        ]);
    });
});

describe("the kinds of square in play (GRD-2, GRD-7, CAM-2, CAM-3)", () => {
    let folder: string;
    let context: Context;

    const ok = async (...args: string[]): Promise<string> => {
        const result = await runCommandLine(args, context);
        expect(result.exitCode, result.output).toBe(0);
        return result.output;
    };

    const refused = async (...args: string[]): Promise<string> => {
        const result = await runCommandLine(args, context);
        expect(result.exitCode, result.output).not.toBe(0);
        return result.output;
    };

    /** An extension of data alone, made for this API, with these square-kinds in its extension.yaml; the campaign lists it. */
    const extension = (name: string, kinds: string): void => {
        const own = join(folder, "packages", name);
        mkdirSync(own, { recursive: true });
        writeFileSync(join(own, "package.json"), JSON.stringify({ name: `@rpgengine/${name}`, version: "1.0.0", "rpg-engine": { kind: "extension", api: 24 } }));
        writeFileSync(join(own, "extension.yaml"), `title: ${name}\nabout: a test extension\nlanguage: en\nsquare-kinds:\n${kinds}`);
        context = { ...context, extensionFolders: [join(folder, "packages")] };
        appendFileSync(join(folder, "campaign.yaml"), `extensions:\n  "@rpgengine/${name}": 1.0.0\n`);
    };

    const legend = async (): Promise<Record<string, unknown>[]> => JSON.parse(await ok("view", "--json")).place.map.legend;

    const square = "```map\n#####\n#.F.#\n#.t.#\n#####\n\nF forca: gallows, blocks\nt tavolo: table\n```";

    beforeEach(async () => {
        folder = makeTempFolder();
        context = testContext(folder);
        await runCommandLine(["init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
        inPlay(folder);
        await ok("write", "Kira", "--type", "character", "--set", "role=pc");
    });

    afterEach(() => removeFolder(folder));

    it("says which kinds of a package taken out the maps still draw, with their places (GRD-7)", async () => {
        extension("props", "  gallows: {like: pillar}\n  well-sweep: {like: well}\n");
        await ok("write", "Piazza", "--type", "place", "--text", square);
        const output = await ok("package", "remove", "props");
        expect(output).toContain("neutral from now on: gallows (Piazza). Give each another kind");
        expect(output).not.toContain("well-sweep");
    });

    it("says which lines of the legend give no kind, whose flags would be read as part of the name (GRD-2)", async () => {
        const output = await ok("write", "Grotta", "--type", "place", "--text", "```map\n~.r\n\n~ deep water, difficult\nr slippery rocks\n```");
        expect(output).toContain("The map draws ~ deep water, difficult, r slippery rocks neutral: write each with one of its kinds after its name and a colon, in English:");
    });

    it("draws a kind no layer gives neutral, and says so with the game's kinds before the engine's (GRD-2)", async () => {
        expect(await ok("write", "Piazza", "--type", "place", "--text", square)).toContain(`The map draws F gallows neutral: write each with one of its kinds after its name and a colon, in English: ${squareKinds.join(", ")}.`);
        extension("props", "  gallows: {like: pillar}\n  well-sweep: {like: well}\n");
        expect(await ok("write", "Piazza", "--text", `${square}\n`)).not.toContain("neutral");
        const unknown = await ok("write", "Piazza", "--text", square.replace("table", "siege-engine"));
        expect(unknown).toContain(`The map draws t siege-engine neutral: write each with one of its kinds after its name and a colon, in English: gallows, well-sweep, ${squareKinds.join(", ")}.`);
        // Taken away, its kind is one the map does not know again.
        writeFileSync(join(folder, "campaign.yaml"), readFileSync(join(folder, "campaign.yaml"), "utf8").replace(/extensions:\n.*\n/, ""));
        expect(await ok("write", "Piazza", "--text", square)).toContain("The map draws F gallows neutral");
    });

    it("sends the page, for each kind of the map used, what the system's layers give it: the campaign's over an extension's (CAM-2, GRD-7)", async () => {
        extension("props", `  gallows: {like: pillar, draw: [{d: ${box}, material: wood}], size: {width: 2 m, length: 4 m}}\n`);
        await ok("write", "Piazza", "--type", "place", "--text", square, "--add", "contains=[[Kira]]");
        expect(await legend()).toEqual([
            { symbol: "#", name: "wall", kind: "wall", blocks: true },
            { symbol: ".", name: "floor", kind: "floor" },
            { symbol: "F", name: "forca", kind: "gallows", blocks: true, footprint: [1, 2], like: "pillar", draw: [{ d: box, material: "wood" }], box: [40, 80], drawers: ["@rpgengine/props"] },
            { symbol: "t", name: "tavolo", kind: "table" },
        ]);
        await ok("config", "square-kinds", `gallows: {like: statue, draw: [{d: ${box}, material: dark-wood}]}`);
        await ok("config", "square-kinds", "table: {draw: [{d: M2 2h36v36h-36Z, material: wood}, {d: M10 10h20, material: line}]}");
        const [, , gallows, table] = await legend();
        expect(gallows).toEqual({ symbol: "F", name: "forca", kind: "gallows", blocks: true, like: "statue", draw: [{ d: box, material: "dark-wood" }], box: [40, 40] });
        expect(table).toEqual({ symbol: "t", name: "tavolo", kind: "table", draw: [{ d: "M2 2h36v36h-36Z", material: "wood" }, { d: "M10 10h20", material: "line" }], box: [40, 40] });
        // Whoever is told to draw a map is told the kinds first, the game's own before the engine's (GRD-2, GRD-7).
        await ok("write", "Cortile", "--type", "place");
        expect(await refused("move", "Kira", "--to", "Cortile", "--at", "A1")).toMatch(/Cortile has no map, .* its kind, in English, one of gallows, wall, .* Draw each thing as long and wide as it is\. Nothing moved\.$/);
        // A game system that gives no square has one of 1.5 m, said with its half (GRD-4, GRD-7).
        expect(howToDrawMap("Draw it", { root: folder } as World, undefined)).toContain("one character a square, a square 1.5 m a side, # wall");
        // Only the kinds the map uses.
        expect(JSON.stringify(await legend())).not.toContain("well");
    });

    it("names the packages whose page code may draw a kind, the nearest first: who declares it and those over it, never one below, none where the campaign does (CAM-2, GRD-7)", async () => {
        const drawers = async (): Promise<unknown[]> => (await legend()).filter((one) => one.symbol === "F" || one.symbol === "t").map((one) => one.drawers);
        const strokes = `draw: [{d: ${box}, material: wood}]`;
        extension("low", `  gallows: {like: pillar}\n  table: {${strokes}}\n`);
        await ok("write", "Piazza", "--type", "place", "--text", square, "--add", "contains=[[Kira]]");
        expect(await drawers()).toEqual([["@rpgengine/low"], ["@rpgengine/low"]]);
        extension("high", `  table: {${strokes}}\n`);
        const listed = join(folder, "campaign.yaml");
        writeFileSync(listed, readFileSync(listed, "utf8").replace(/extensions:\n(.*\n)extensions:\n(.*\n)/, "extensions:\n$1$2"));
        expect(await drawers()).toEqual([["@rpgengine/high", "@rpgengine/low"], ["@rpgengine/high"]]);
        await ok("config", "square-kinds", "gallows: {like: statue}");
        expect(await drawers()).toEqual([undefined, ["@rpgengine/high"]]);
    });

    it("refuses with config what the map does not take, writing nothing (CAM-3, GRD-7)", async () => {
        const before = readFileSync(join(folder, "campaign.yaml"), "utf8");
        expect(await refused("config", "square-kinds", `road: {draw: [{d: ${box}, material: stone}]}`)).toContain(
            "With this, the system fake would not read: square-kinds.road: road is ground or a structure, which the page draws by its neighbours, and a game adds or redraws only things: take it away. Nothing changed.",
        );
        expect(await refused("config", "square-kinds", "gallows: {like: road}")).toContain("square-kinds.gallows.like: road is not one of the engine's things");
        expect(await refused("config", "square-kinds", `gallows: {like: pillar, draw: [{d: ${box}, material: gold}]}`)).toContain("gold is not one of the map's materials");
        expect(await refused("config", "square-kinds", "Gallows: {like: pillar}")).toContain("lowercase with hyphens");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).toBe(before);
        expect(await ok("config", "square-kinds", "gallows: {like: pillar}")).toContain("gallows");
        expect(await ok("config", "square-kinds", "--remove", "gallows")).not.toContain("Nothing changed");
        expect(readFileSync(join(folder, "campaign.yaml"), "utf8")).not.toContain("gallows");
    });

    it("leaves out a layer written wrongly by hand, which validate names: the campaign's played without, an extension's stopping the game (CAM-3)", async () => {
        appendFileSync(join(folder, "campaign.yaml"), "square-kinds:\n  gallows: {like: pillar}\n  table: {like: pillar}\n");
        expect(await ok("validate")).toContain(
            "What campaign.yaml adds to the system fake does not read, so the campaign plays without it: square-kinds.table: table is one of the engine's things, and a game changes only its drawing: take away like.",
        );
        expect(await ok("write", "Piazza", "--type", "place", "--text", square)).toContain("The map draws F gallows neutral");
        writeFileSync(join(folder, "campaign.yaml"), readFileSync(join(folder, "campaign.yaml"), "utf8").replace(/square-kinds:\n(  .*\n)+/, ""));
        extension("props", "  gallows: {like: crossing}\n");
        expect(await ok("validate")).toContain("What the extension props adds to the system fake does not read, so the game stops until it is fixed: square-kinds.gallows.like: crossing is not one of the engine's things");
    });

    it("tells validate what of the game system's own kinds the map leaves out, and draws them as kinds it does not know (GRD-7)", async () => {
        const systems = makeTempFolder();
        cpSync(join(testSystemFolders[1], "fake"), join(systems, "fake"), { recursive: true });
        appendFileSync(join(systems, "fake", "system.yaml"), `square-kinds:\n  rubble: {draw: [{d: ${box}, material: stone}]}\n  gallows: {like: pillar}\n`);
        context = { ...context, systemFolders: [systems, ...testSystemFolders] };
        expect(await ok("validate")).toContain(
            "The map leaves out one of the kinds of square of the game system fake: square-kinds.rubble: rubble is ground or a structure, which the page draws by its neighbours, and a game adds or redraws only things: take it away.",
        );
        await ok("write", "Piazza", "--type", "place", "--text", square.replace("table", "rubble"), "--add", "contains=[[Kira]]");
        expect((await legend()).map((one) => Object.keys(one).length)).toEqual([4, 3, 7, 3]);
    });
});
