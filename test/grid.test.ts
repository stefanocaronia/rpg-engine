// The map of a place (GRD-1–GRD-6, D-324): the grid as the master writes it, who stands where, the doors, the copies of a scene, what the player sees of it.
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import type { ShownGrid } from "../src/dashboard/data.ts";
import { drawnKinds, floorLoops, isOpenAtEdge, isStandable, reachEdge } from "../src/dashboard/place/map.ts";
import { closedSquare, mapBlock, readGrid, readSquare, squareName, withoutMapBlock } from "../src/grid/index.ts";
import { squareKinds } from "../src/map/index.ts";
import { inPlay, makeTempFolder, noMapText, removeFolder, testContext } from "./support.ts";

// The inn of Guado: a hall with a hearth and tables, a door to the kitchen and the door out to the village.
const inn = [
    "```map",
    "##########",
    "#CC.t..#.#",
    "#......+.#",
    "#.t.~~.#k#",
    "####+#####",
    "",
    "C camino: hearth, blocks",
    "t tavolo: table, difficult",
    "~ pozza: water, difficult",
    "k botte: barrel, blocks",
    "E5 → [[Guado]]",
    "```",
].join("\n");

describe("the grid as the master writes it (GRD-1, GRD-2)", () => {
    it("reads the rows, a symbol a square, then the legend with its kinds and flags and where squares lead", () => {
        const { grid, problems } = readGrid(mapBlock(`Una locanda.\n\n${inn}\n`) ?? "");
        expect(problems).toEqual([]);
        expect([grid.columns, grid.rows]).toEqual([10, 5]);
        expect(grid.features.find((feature) => feature.symbol === "t")).toEqual({ symbol: "t", name: "tavolo", kind: "table", blocks: false, difficult: true, hidden: false });
        expect(grid.exits).toEqual([{ square: { column: 4, row: 4 }, to: "Guado" }]);
        expect(withoutMapBlock(`Una locanda.\n\n${inn}\n\nCon le stanze sopra.`)).toBe("Una locanda.\n\nCon le stanze sopra.");
        // A section that held only the map goes with it.
        expect(withoutMapBlock(`Una locanda.\n\n## Pianta\n\n${inn}\n\n## Storia\n\nAntica.`)).toBe("Una locanda.\n\n## Storia\n\nAntica.");
    });

    it("draws a door's sides along the wall with the wall's line, leaving open only its side toward the outside (D-334)", () => {
        const map: ShownGrid = {
            columns: 3,
            rows: 3,
            lines: ["###", "#.#", "#+#"],
            legend: [{ symbol: "#", name: "wall", kind: "wall", blocks: true }, { symbol: ".", name: "floor", kind: "floor" }, { symbol: "+", name: "door", kind: "door" }],
            ground: "floor",
            exits: [],
            at: [],
        };
        const edges = floorLoops(map, (column) => column, (row) => row).flat();
        // The door's left and right sides face walls and are drawn; its bottom side faces the outside and is left open.
        expect(edges.filter((edge) => edge.gap).map((edge) => [edge.x1, edge.y1, edge.x2, edge.y2])).toEqual([[2, 3, 1, 3]]);
        expect(edges.filter((edge) => !edge.gap && edge.y1 >= 2 && edge.y2 >= 2 && edge.x1 === edge.x2)).toHaveLength(2);
    });

    it("draws no wall where open ground reaches the map's end, as a clearing round a hut, and fades it there; a building ends at its walls (T-390)", () => {
        const legend: ShownGrid["legend"] = [{ symbol: "#", name: "wall", kind: "wall", blocks: true }, { symbol: ".", name: "ground", kind: "floor" }, { symbol: "+", name: "door", kind: "door" }];
        const clearing: ShownGrid = { columns: 5, rows: 4, lines: [".....", ".###.", ".#+#.", "....."], legend, ground: "plain", exits: [], at: [] };
        const drawn = floorLoops(clearing, (column) => column, (row) => row).flat().filter((edge) => !edge.gap);
        // Only the hut's walls are drawn: none of the sides at the grid's end.
        expect(drawn.length).toBeGreaterThan(0);
        expect(drawn.filter((edge) => [edge.x1, edge.x2].some((x) => x === 0 || x === 5) && edge.x1 === edge.x2)).toEqual([]);
        expect(drawn.filter((edge) => [edge.y1, edge.y2].some((y) => y === 0 || y === 4) && edge.y1 === edge.y2)).toEqual([]);
        expect(isOpenAtEdge(clearing)).toBe(true);
        const building: ShownGrid = { ...clearing, lines: ["#####", "#...#", "##+##"], rows: 3 };
        expect(isOpenAtEdge(building)).toBe(false);
        // A cave drawn with spaces round its passages ends at the rock.
        const cave: ShownGrid = { ...clearing, lines: [" ... ", " # . "], rows: 2, legend: [{ ...legend[0], kind: "rock" }, ...legend.slice(1)] };
        expect(isOpenAtEdge(cave)).toBe(false);
        expect(floorLoops(cave, (column) => column, (row) => row).flat().every((edge) => !edge.gap)).toBe(true);
    });

    it("draws the edge of a move between the squares reached and the floor not reached, never along a wall or the map's end (D-340)", () => {
        const map: ShownGrid = {
            columns: 4,
            rows: 3,
            lines: ["####", "#..#", "#..."],
            legend: [{ symbol: "#", name: "wall", kind: "wall", blocks: true }, { symbol: ".", name: "floor", kind: "floor" }],
            ground: "floor",
            exits: [],
            at: [],
        };
        // B2 reached: its right side faces C2 and its bottom B3, both floor; its top and left are walls.
        expect(reachEdge(map, [{ column: 1, row: 1 }], (column) => column, (row) => row)).toBe("M2 1L2 2M1 2L2 2");
        // D3 reached too, at the map's end: only its left side, toward C3, is drawn.
        expect(reachEdge(map, [{ column: 3, row: 2 }], (column) => column, (row) => row)).toBe("M3 2L3 3");
        expect(reachEdge(map, [{ column: 1, row: 1 }, { column: 2, row: 1 }, { column: 1, row: 2 }, { column: 2, row: 2 }, { column: 3, row: 2 }], (column) => column, (row) => row)).toBe("");
    });

    it("lets the legend rename and redraw the symbols every map has, never unblock them; the page draws every kind the engine names (D-325)", () => {
        const { grid, problems } = readGrid(["#.+", "", "# parete di roccia: rock", "+ cunicolo: opening", ". terra battuta: ground"].join("\n"));
        expect(problems).toEqual([]);
        expect(grid.features.slice(0, 3)).toMatchObject([
            { symbol: "#", name: "parete di roccia", kind: "rock", blocks: true },
            { symbol: ".", name: "terra battuta", kind: "ground", blocks: false },
            { symbol: "+", name: "cunicolo", kind: "opening", blocks: false },
        ]);
        expect(drawnKinds).toEqual([...squareKinds]);
    });

    it("names the squares from A1 at the top left, AA after Z; says why one cannot stand on a square", () => {
        expect([squareName({ column: 2, row: 3 }), squareName({ column: 26, row: 0 })]).toEqual(["C4", "AA1"]);
        expect([readSquare("c4"), readSquare("AA1"), readSquare("4C"), readSquare("C0")]).toEqual([{ column: 2, row: 3 }, { column: 26, row: 0 }, undefined, undefined]);
        const { grid } = readGrid(mapBlock(inn) ?? "");
        expect([closedSquare(grid, readSquare("A1") ?? { column: 0, row: 0 }), closedSquare(grid, { column: 1, row: 1 }), closedSquare(grid, { column: 3, row: 1 }), closedSquare(grid, { column: 20, row: 1 })])
            .toEqual(["A1 is a wall", "B2 is camino, which blocks", undefined, "U2 is outside the map"]);
    });

    it("says what of the legend cannot be read: a symbol it does not name, a line that is neither, the floor made to block, a flag it does not know", () => {
        const { problems } = readGrid(["#z.#", "", ". fango: mud, blocks", "t tavolo: table, sticky", "Ettore E6", "Z9 → [[Guado]]"].join("\n"));
        expect(problems).toEqual([
            '. is the map\'s floor, which never blocks and is never hidden: change only its name and kind, such as ". fango: mud".',
            "t tavolo has sticky, which the map does not know: after the kind come only blocks, difficult and hidden.",
            'The legend\'s line "Ettore E6" is neither a symbol, such as t table: table, difficult, nor an exit, such as G8 → [[Place]].',
            "Z9 is not a square of the map, which goes from A1 to D1: write the exit on one of its squares.",
            'The map has z, which its legend does not name: add a line for it inside the block, under the rows after a blank line, such as "z its name: its kind".',
        ]);
    });

    it("says which written characters make no square, an emoji or a tab, reads an accent written apart as one, and keeps one off a square the legend does not name", () => {
        const { grid, problems } = readGrid(["#.🌲.#", "#.e\u0301.#", "#.\t.z", "", "🌲 quercia: tree, blocks", "é erba: grass"].join("\n"));
        expect(grid.columns).toBe(5);
        expect(problems).toEqual([
            "The map has 🌲, which is not one character a square: use a letter or a sign, such as T, and name it in the legend.",
            "The map has a tab, which is not a square: write a space for each square outside the map, and a symbol for each of its squares.",
            'The map has z, which its legend does not name: add a line for it inside the block, under the rows after a blank line, such as "z its name: its kind".',
        ]);
        expect([closedSquare(grid, { column: 2, row: 0 }), closedSquare(grid, { column: 2, row: 1 }), closedSquare(grid, { column: 4, row: 2 })])
            .toEqual(["C1 is a square the map cannot read", undefined, "E3 is z, which the legend does not name"]);
    });

    it("says when an exit is written on a wall, where one coming in would stand", () => {
        expect(readGrid(["#####", "#...#", "#####", "", "C1 → [[Guado]]"].join("\n")).problems)
            .toEqual(["C1 leads to Guado, but C1 is a wall: write the exit on the door, or on the square one comes in by."]);
    });
});

describe("who stands where, in play (GRD-3, GRD-6)", () => {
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

    const innPage = (): string => readFileSync(join(folder, "world", "places", "Locanda.md"), "utf8");

    beforeEach(async () => {
        folder = makeTempFolder();
        context = testContext(folder);
        await runCommandLine(["init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
        inPlay(folder);
        await ok("write", "Kira", "--type", "character", "--set", "role=pc");
        await ok("write", "Bran", "--type", "character", "--set", "role=companion");
        await ok("write", "Oste", "--type", "character", "--set", "role=npc");
        await ok("write", "Locanda", "--type", "place", "--text", `Una locanda.\n\n${inn}`);
        await ok("write", "Guado", "--type", "place", "--add", "contains=[[Kira]]", "--add", "contains=[[Bran]]", "--add", "contains=[[Locanda]]");
    });

    afterEach(() => removeFolder(folder));

    it("puts whoever comes in from where a square leads on that square, and takes the squares away from who leaves", async () => {
        const output = await ok("move", "Kira", "Bran", "--to", "Locanda");
        expect(output).toContain("They stand where they came in: Kira on E5, Bran on E5.");
        expect(innPage()).toContain('- "[[Kira]] E5"');
        await ok("move", "Kira", "--to", "Guado");
        expect(innPage()).not.toContain("[[Kira]]");
        expect(innPage()).toContain("[[Bran]] E5");
    });

    it("moves one on the map of the place they are in, or into a place and onto its map; refuses walls, what blocks, places without a map, more than one", async () => {
        await ok("move", "Kira", "--to", "Locanda");
        // Through the pool, three squares for difficult ground, never across the corner of the wall by the door, then one diagonal: four and a half.
        expect(await ok("move", "Kira", "--at", "D3")).toBe("Kira: now on D3 in Locanda, 9 m from E5.");
        expect(innPage()).toContain("[[Kira]] D3");
        expect(innPage()).not.toContain("[[Kira]] E5");
        // The square one already stands on: nothing moves, nothing goes in the log.
        const logged = readFileSync(join(folder, "log.jsonl"), "utf8");
        expect(await ok("move", "Kira", "--at", "D3")).toBe("Nothing changed: Kira already stands on D3 in Locanda.");
        expect(await ok("move", "Kira", "--to", "Locanda", "--at", "D3")).toBe("Nothing changed: Kira already stands on D3 in Locanda.");
        expect(readFileSync(join(folder, "log.jsonl"), "utf8")).toBe(logged);
        expect(await refused("move", "Kira", "--at", "B2")).toContain("B2 is camino, which blocks: Kira cannot stand there.");
        expect(await refused("move", "Kira", "--at", "A1")).toContain("A1 is a wall");
        expect(await refused("move", "Kira", "Bran", "--at", "D3")).toContain("Put one at a time on the map");
        expect(await refused("move", "Bran", "--at", "D3")).toContain("Guado has no map");
        // The refusal says how a map is drawn, its square and its kinds, as the scene's words do (GRD-1, GRD-2).
        expect(await refused("move", "Bran", "--at", "D3")).toMatch(/Draw it first with write, in a new section of its page: .* a square 2 m a side, .* its kind, in English, one of wall, .*\. Nothing moved\.$/);
        // Into a place and onto a wall: refused before anything moves.
        expect(await refused("move", "Oste", "--to", "Locanda", "--at", "A1")).toContain("A1 is a wall");
        expect(innPage()).not.toContain("Oste");
        expect(await ok("move", "Oste", "--to", "Locanda", "--at", "H3")).toContain("Oste: now on H3 in Locanda.");
        expect(innPage()).toContain("[[Oste]] H3");
        expect(await ok("move", "Kira", "--at", "E2")).toBe("Kira: now on E2 in Locanda, 8 m from D3.\nE2 is tavolo, difficult ground.");
    });

    it("says how far one went by the shortest way, whose side they left on it and who stands next to them now; on their turn, what is left of their speed (GRD-5)", async () => {
        await ok("write", "Kira", "--set", "stride=12 m");
        expect(await ok("move", "Kira", "--to", "Locanda", "--at", "B3")).toContain("Kira: now on B3 in Locanda, 13 m from E5, where Kira came in.");
        await ok("move", "Bran", "--to", "Locanda", "--at", "E2");
        await ok("scene", "open", "--title", "Rissa", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=1");
        expect(await ok("move", "Reed Cutter 1", "--at", "C4")).toBe("Reed Cutter 1: now on C4 in Locanda.\nC4 is tavolo, difficult ground.");
        await ok("scene", "order", "--order", "Kira", "--order", "Reed Cutter 1", "--order", "Bran");
        expect(await ok("move", "Kira", "--at", "F3")).toBe([
            "Kira: now on F3 in Locanda, 8 m from B3.",
            "Next to Kira now: Bran.",
            "Along the shortest way Kira leaves the side of Reed Cutter 1: read Disengage.",
            "This turn Kira has moved 8 m of 12 m: 4 m left.",
        ].join("\n"));
        // Away from Bran, of her own side: no rule to read.
        const away = await ok("move", "Kira", "--at", "G4");
        expect(away).toContain("This turn Kira has moved 11 m of 12 m: 1 m left.");
        expect(away).not.toContain("leaves the side");
        expect(await ok("move", "Kira", "--at", "I3")).toContain("This turn Kira has moved 17 m, 5 m beyond the 12 m of Kira's speed: yours to judge, with what lets one go farther.");
        // Bran moves out of turn: only the way. On the cutter's turn, its speed is its creature's.
        expect(await ok("move", "Bran", "--at", "D2")).toBe("Bran: now on D2 in Locanda, 2 m from E2.");
        await ok("scene", "next");
        expect(await ok("move", "Reed Cutter 1", "--at", "D3")).toContain("This turn Reed Cutter 1 has moved 3 m of 10 m: 7 m left.");
    });

    it("tells whose side one left only in a fight: out of one, the innkeeper's side asks for no rule (GRD-5, T-351)", async () => {
        await ok("move", "Kira", "--to", "Locanda", "--at", "B3");
        await ok("move", "Oste", "--to", "Locanda", "--at", "C3");
        expect(await ok("move", "Kira", "--at", "F3")).toBe("Kira: now on F3 in Locanda, 8 m from B3.");
        await ok("move", "Kira", "--at", "B3");
        await ok("scene", "open", "--title", "Rissa", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Oste");
        expect(await ok("move", "Kira", "--at", "F3")).toContain("Along the shortest way Kira leaves the side of Oste: read Disengage.");
    });

    it("counts a turn's move with the speed the sheet works out: slowed by what an effect multiplies, stopped when pinned (GRD-5, SPD-1)", async () => {
        await ok("write", "Kira", "--set", "stride=12 m");
        await ok("effect", "add", "Kira", "Fango", "--set", "stride-factor=1/2");
        await ok("move", "Kira", "--to", "Locanda", "--at", "B3");
        await ok("move", "Bran", "--to", "Locanda", "--at", "E2");
        await ok("scene", "open", "--title", "Rissa", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Bran");
        await ok("scene", "order", "--order", "Kira", "--order", "Bran");
        expect(await ok("move", "Kira", "--at", "E3")).toContain("This turn Kira has moved 6 m of 6 m: 0 m left.");
        await ok("scene", "next");
        await ok("scene", "next");
        await ok("effect", "add", "Kira", "Pinned");
        expect(await ok("move", "Kira", "--at", "F3")).toContain("This turn Kira has moved 2 m, 2 m beyond the 0 m of Kira's speed");
    });

    it("puts one where no way on foot leads, and says so; says what of a large creature's squares it cannot fill (GRD-4, GRD-5)", async () => {
        await ok("write", "Cella", "--type", "place", "--text", "```map\n######\n#.#..#\n#....#\n######\n```", "--add", "contains=[[Oste]]");
        await ok("move", "Oste", "--at", "B2");
        await ok("write", "Cella", "--text", "```map\n######\n#.#..#\n###..#\n######\n```");
        expect(await ok("move", "Oste", "--at", "D2")).toBe("Oste: now on D2 in Cella.\nNo way on foot leads from B2 to D2: Oste stands there all the same, and how is yours to tell.");
        await ok("move", "Kira", "--to", "Locanda", "--at", "D3");
        await ok("scene", "open", "--title", "Bue", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--creatures", "Mire Ox=1");
        await ok("move", "Mire Ox 1", "--at", "F2");
        expect(await ok("move", "Mire Ox 1", "--at", "G2")).toContain("Mire Ox 1 fills G2 to H3, but H2 is a wall.");
    });

    it("puts on a door only who comes in through it: not a thing put down by one who is there, nor one up from a place inside, nor on a wall (GRD-3)", async () => {
        await ok("move", "Kira", "--to", "Locanda", "--at", "D3");
        await ok("write", "Spada", "--type", "item");
        await ok("move", "Spada", "--to", "Kira");
        await ok("move", "Spada", "--to", "Locanda");
        expect(innPage()).not.toMatch(/\[\[Spada\]\] [A-Z]+\d/);
        // A thing that comes in through the door, as a cart from the village, stands on no square either: the master draws it.
        await ok("write", "Carro", "--type", "item");
        await ok("move", "Carro", "--to", "Guado");
        await ok("move", "Carro", "--to", "Locanda");
        expect(innPage()).not.toMatch(/\[\[Carro\]\] [A-Z]+\d/);
        await ok("write", "Cantina", "--type", "place");
        await ok("write", "Locanda", "--add", "contains=[[Cantina]]");
        await ok("move", "Bran", "--to", "Cantina");
        expect(await ok("move", "Bran", "--to", "Locanda")).toContain("Locanda has a map: put Bran on it");
        expect(innPage()).not.toContain("[[Bran]] E5");
        await ok("write", "Torre", "--type", "place", "--text", "```map\n#####\n#...#\n#####\n\nC1 → [[Locanda]]\n```");
        expect(await ok("move", "Kira", "--to", "Torre")).toContain("Torre has a map: put Kira on it");
    });

    it("puts the copies of the open scene on the map of its place, and takes them off when they leave or the scene closes", async () => {
        await ok("move", "Kira", "Bran", "--to", "Locanda");
        const opened = await ok("scene", "open", "--title", "Rissa", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=2");
        expect(opened).toContain("Locanda has a map: put Reed Cutter 1, Reed Cutter 2 on it, one at a time, such as page Reed Cutter 1, at D2.");
        await ok("move", "Reed Cutter 1", "--at", "I2");
        // No turn goes to who is off the map: the master puts them on it first, where they choose (playtest 07, where the wolves never stood anywhere).
        const order = ["scene", "order", "--order", "Kira", "--order", "Reed Cutter 2", "--order", "Bran", "--order", "Reed Cutter 1"];
        expect(await refused(...order)).toContain("Reed Cutter 2 is not on the map of Locanda: choose where each stands and put them there with move Reed Cutter 2 --at");
        await ok("move", "Reed Cutter 2", "--at", "I3");
        await ok(...order);
        await ok("scene", "next");
        expect(innPage()).toContain("Reed Cutter 1 I2");
        expect(await refused("move", "Reed Cutter 1", "--to", "Guado", "--at", "D3")).toContain("Reed Cutter 1 is a copy in the open scene");
        await ok("scene", "leave", "--who", "Reed Cutter 1");
        expect(innPage()).not.toContain("Reed Cutter 1");
        await ok("scene", "close", "--summary", "La rissa finisce.");
        expect(innPage()).not.toContain("Reed Cutter 2");
    });

    it("asks for the copies on the map of the place the scene follows the party to (GRD-3)", async () => {
        await ok("write", "Grotta", "--type", "place", "--text", "```map\n#####\n#...#\n##+##\n\nC3 → [[Guado]]\n```");
        await ok("scene", "open", "--title", "Fuga", "--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=1");
        const output = await ok("move", "Kira", "Bran", "--to", "Grotta");
        expect(output).toContain("They stand where they came in: Kira on C3, Bran on C3.");
        expect(output).toContain("Grotta has a map: put Reed Cutter 1 on it");
    });

    it("gives the dashboard the map of the place where the party is, the text without it, who stands where as the character knows them (GRD-6)", async () => {
        await ok("move", "Kira", "Bran", "--to", "Locanda");
        await ok("move", "Oste", "--to", "Locanda", "--at", "H3");
        await ok("scene", "open", "--title", "Rissa", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=1");
        await ok("move", "Reed Cutter 1", "--at", "D2");
        const place = JSON.parse(await ok("view", "--json")).place;
        expect(place.text).toBe("Una locanda.");
        expect(place.map).toMatchObject({ columns: 10, rows: 5, exits: [{ square: "E5", to: "Guado" }] });
        expect(place.map.legend.map((feature: { symbol: string; }) => feature.symbol)).toEqual(["#", ".", "+", "C", "t", "~", "k"]);
        // Kira and Bran by name; the innkeeper she does not know, out of the scene, not at all; the bandit as a creature.
        expect(place.map.at).toEqual([
            { name: "Kira", role: "pc", square: "E5" },
            { name: "Bran", role: "companion", square: "E5" },
            { name: "creature 1", role: "other", stranger: true, square: "D2", distance: "7 m" },
        ]);
        await ok("write", "Kira", "--add", "knows=[[Oste]]");
        expect(JSON.parse(await ok("view", "--json")).place.map.at).toContainEqual({ name: "Oste", role: "other", square: "H3", distance: "8 m" });
    });

    it("lets the page offer the player exactly the squares the engine lets one stand on (ASK-11)", async () => {
        await ok("move", "Kira", "--to", "Locanda");
        const map: ShownGrid = JSON.parse(await ok("view", "--json")).place.map;
        const { grid } = readGrid(mapBlock(inn) ?? "");
        // The map and a square beyond it each way, which is outside.
        const squares = Array.from({ length: (grid.rows + 1) * (grid.columns + 1) }, (_, index) => ({ column: index % (grid.columns + 1), row: Math.floor(index / (grid.columns + 1)) }));
        const offered = squares.filter((square) => isStandable(map, square)).map((square) => squareName(square));
        expect(offered).toEqual(squares.filter((square) => closedSquare(grid, square) === undefined).map((square) => squareName(square)));
        expect(offered).toContain("E5");
        expect(offered).not.toContain("B2");
    });

    it("gives the dashboard how far each one stands from the player character and how big, and on its turn the squares it can still reach, a hidden pit taken for the floor (D-328)", async () => {
        await ok("write", "Kira", "--set", "stride=4 m");
        await ok("write", "Sala", "--type", "place", "--text", "```map\n#######\n#.....#\n#..^..#\n#.....#\n#######\n\n^ fossa: pit, blocks, hidden\n```");
        await ok("move", "Kira", "--to", "Sala", "--at", "B3");
        await ok("scene", "open", "--title", "Agguato", "--type", "combat", "--place", "Sala", "--with", "Kira", "--creatures", "Reed Cutter=1", "--creatures", "Mire Ox=1");
        await ok("move", "Reed Cutter 1", "--at", "D4");
        await ok("move", "Mire Ox 1", "--at", "E2");
        await ok("scene", "order", "--order", "Kira", "--order", "Reed Cutter 1", "--order", "Mire Ox 1");
        const map = JSON.parse(await ok("view", "--json")).place.map;
        // Two kinds the character does not know: a letter for each, by their names (D-331).
        expect(map.at).toContainEqual(expect.objectContaining({ name: "creature B1", square: "D4", distance: "5 m" }));
        expect(map.at).toContainEqual(expect.objectContaining({ name: "creature A1", square: "E2", side: 2, distance: "6 m" }));
        expect(map.at.find((one: { role: string; }) => one.role === "pc")).not.toHaveProperty("distance");
        // Two squares of speed, a diagonal one and a half: the pit, which the player does not know, is a square like the others.
        expect(map.reach).toEqual(expect.arrayContaining(["B2", "C2", "C3", "D3"]));
        expect(map.reach).not.toContain("D2");
        expect(map.reach).not.toContain("E3");
        await ok("scene", "next");
        expect(JSON.parse(await ok("view", "--json")).place.map.reach).toBeUndefined();
        // When the cutter leaves, the ox keeps its letter: those who left are counted too.
        await ok("scene", "leave", "--who", "Reed Cutter 1");
        expect(JSON.parse(await ok("view", "--json")).place.map.at).toContainEqual(expect.objectContaining({ name: "creature A1", square: "E2" }));
        const sheet = JSON.parse(await ok("view", "Kira", "--json")).sheet as { values: { field: string; text: string; }[]; }[];
        expect(sheet.flatMap((group) => group.values).find((value) => value.field === "speed")?.text).toBe("4 m");
    });

    it("draws the ground by the place: a building's floor, a cave's rock and its walls round, a village's paving, the forest it is in (D-325)", async () => {
        await ok("move", "Kira", "Bran", "--to", "Locanda");
        expect(JSON.parse(await ok("view", "--json")).place.map.ground).toBe("floor");
        await ok("write", "Locanda", "--set", "kind=cave");
        const cave = JSON.parse(await ok("view", "--json")).place.map;
        expect([cave.ground, cave.legend.find((feature: { symbol: string; }) => feature.symbol === "#").kind]).toEqual(["cave", "rock"]);
        await ok("write", "Radura", "--type", "place", "--text", "```map\n..T.\n....\n\nT quercia: tree, blocks\n```");
        await ok("write", "Bosco", "--type", "place", "--add", "environment=biome: forest", "--add", "contains=[[Radura]]");
        await ok("move", "Kira", "--to", "Radura");
        expect(JSON.parse(await ok("view", "--json")).place.map.ground).toBe("forest");
        await ok("write", "Guado", "--set", "kind=village", "--add", "contains=[[Bosco]]");
        await ok("write", "Bosco", "--unset", "environment");
        expect(JSON.parse(await ok("view", "--json")).place.map.ground).toBe("paving");
    });

    it("says how the open ground of a place looks where its floor is a building's and the legend names some, and only there (GRD-2)", async () => {
        const hut = "```map\n,,,,,\n,###,\n,#.#,\n,#+#,\n,,,,,\n\n, erba alta: ground\n```";
        await ok("write", "Capanno", "--type", "place", "--text", hut);
        await ok("write", "Bosco", "--type", "place", "--add", "environment=biome: forest", "--add", "contains=[[Capanno]]");
        await ok("move", "Kira", "--to", "Capanno");
        expect(JSON.parse(await ok("view", "--json")).place.map).toMatchObject({ ground: "floor", openGround: "forest" });
        // On open ground already, or with none named, there is nothing to tell apart.
        await ok("write", "Capanno", "--text", hut.replace("erba alta: ground", "erba alta: brush"));
        expect(JSON.parse(await ok("view", "--json")).place.map).not.toHaveProperty("openGround");
        await ok("write", "Capanno", "--text", hut.replaceAll("#", ","));
        const open = JSON.parse(await ok("view", "--json")).place.map;
        expect(open.ground).toBe("forest");
        expect(open).not.toHaveProperty("openGround");
    });

    it("keeps from the player what is not found yet: a secret door looks like the wall, a trap like the floor, and neither is named nor where it leads (GRD-6)", async () => {
        const text = ["Una locanda.", "", "```map", "####", "#.^S", "####", "", "^ trappola a spuntoni: hazard, hidden", "S porta segreta: secret-door, hidden", "D2 → [[Cantina]]", "```"];
        await ok("write", "Locanda", "--text", text.join("\n"));
        await ok("move", "Kira", "--to", "Locanda", "--at", "B2");
        const map = JSON.parse(await ok("view", "--json")).place.map;
        expect(map.lines).toEqual(["####", "#..#", "####"]);
        expect(map.legend.map((feature: { symbol: string; }) => feature.symbol)).toEqual(["#", "."]);
        expect(map.exits).toEqual([]);
        expect(JSON.stringify(map)).not.toMatch(/trappola|segreta|Cantina/);
        expect(await ok("move", "Kira", "--at", "C2")).toContain("C2 is trappola a spuntoni, hidden: the player does not know it is there.");
    });

    it("lays under a trap not found yet the ground it stands on, a roof, a road or brush, so that nothing shows where it is (GRD-6)", async () => {
        const text = ["Un tetto.", "", "```map", ".RRR.", ".R^R.", ".RRR.", "=^=,,", ".....", "", "R tetto: floor", "= strada: road", ", rovi: brush, difficult", "^ lucernario marcio: pit, hidden", "```"];
        await ok("write", "Tetto", "--type", "place", "--text", text.join("\n"));
        await ok("move", "Kira", "--to", "Tetto", "--at", "A1");
        const map = JSON.parse(await ok("view", "--json")).place.map;
        expect(map.lines).toEqual([".RRR.", ".RRR.", ".RRR.", "===,,", "....."]);
        expect(JSON.stringify(map)).not.toContain("lucernario");
    });

    it("tells the master which kinds of a map just written the dashboard draws neutral, and what of it does not read (GRD-2)", async () => {
        const output = await ok("write", "Torre", "--type", "place", "--text", "```map\n#c.\n\nc catapulta: siege-engine, blocks\n```");
        expect(output).toContain("The map draws c siege-engine neutral: write each with one of its kinds after its name and a colon, in English: wall, rock, floor");
    });

    it("tells what of a place's map does not read at every write of the place while it does not, as a legend written outside the block (GRD-2)", async () => {
        await ok("write", "Torre", "--type", "place", "--text", "```map\n#T.\n```");
        const again = await ok("write", "Torre", "--text", "```map\n#T.\n```\n\nT quercia: tree, blocks");
        expect(again).toContain("Torre's map: The map has T, which its legend does not name: add a line for it inside the block, under the rows after a blank line");
        // Mended, it says nothing more.
        expect(await ok("write", "Torre", "--text", "```map\n#T.\n\nT quercia: tree, blocks\n```")).not.toContain("Torre's map:");
    });

    it("tells the master, on the map just drawn at the scene's place, who of the scene stands on no square, and who is drawn as part of the place (D-606)", async () => {
        await ok("write", "Radura", "--type", "place");
        await ok("move", "Kira", "--to", "Radura");
        await ok("scene", "open", "--title", "Radura", "--type", "exploration");
        const output = await ok("write", "Radura", "--text", "```map\n.O.\n...\n\nO Oste: guard\n```");
        // Who goes off the map is not told a kind as well.
        expect(output).not.toContain("neutral");
        expect(output).toContain("The map draws O Oste as part of the place: take them out of its rows and legend, and put each on their square with move --at.");
        expect(output).toContain("Radura has a map: put Kira on it");
    });

    it("puts no item on a square: one that matters is drawn on the map (GRD-3, T-358)", async () => {
        await ok("write", "Carretto", "--type", "item");
        await ok("move", "Carretto", "--to", "Locanda");
        expect(await refused("move", "Carretto", "--at", "D3")).toContain("Carretto is an item, and items stand on no square: where it matters, as a cart or a crate, draw it on the place's map");
        expect(innPage()).not.toContain("[[Carretto]] D3");
    });

    it("reminds who acts on the map to move there as the story moves them, at each turn (T-333)", async () => {
        await ok("move", "Kira", "Bran", "--to", "Locanda");
        await ok("scene", "open", "--title", "Rissa", "--type", "combat");
        expect(await ok("scene", "order", "--order", "Kira", "--order", "Bran")).toContain("Where Kira moves this turn, move them on the map first, with move Kira --at.");
        expect(await ok("scene", "next")).toContain("Where Bran moves this turn, move them on the map first, with move Bran --at.");
        // A roll of who has the turn says it again, as the player tells what their character does after the turn is given; another's says nothing.
        expect(await ok("roll", "1d20", "--who", "Bran", "--why", "jumps behind the table", "--check", "Jump")).toContain("Where Bran moves this turn, move them on the map first, with move Bran --at.");
        expect(await ok("roll", "1d20", "--who", "Kira", "--why", "dodges", "--check", "Dodge")).not.toContain("moves this turn");
    });

    it("gives the turn to one on a floor of a network, a level with no map, while the scene is in a room with one (GRD-3, LVL-6)", async () => {
        await ok("move", "Kira", "--to", "Locanda", "--at", "D3");
        await ok("write", "Rete", "--type", "place");
        await ok("write", "Piano 2", "--type", "place", "--set", "level=-2", "--in", "Rete");
        await ok("write", "Pece", "--type", "character", "--set", "role=npc");
        await ok("move", "Pece", "--to", "Piano 2");
        // Opening the scene in the room asks no square of the room for who is on the floor.
        expect(await ok("scene", "open", "--title", "Netrun", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Pece")).not.toContain("Pece on it");
        await ok("scene", "order", "--order", "Kira", "--order", "Pece");
        const next = await ok("scene", "next");
        expect(next).toContain("now Pece");
        expect(next).not.toContain("move Pece");
    });

    it("gives the turn to one gone down to another deck on their square of that deck's map, and asks for it there; in a cabin with no map, none (GRD-3, LVL-6)", async () => {
        const deck = "```map\n#####\n#...#\n#...#\n#####\n```";
        await ok("write", "Nave", "--type", "place", "--set", "map=own");
        await ok("write", "Ponte 1", "--type", "place", "--set", "level=1", "--set", "map=under [[Nave]]", "--in", "Nave", "--text", `Il ponte di sopra.\n\n${deck}`);
        await ok("write", "Ponte 2", "--type", "place", "--set", "level=0", "--set", "map=under [[Nave]]", "--in", "Nave", "--text", `Il ponte di sotto.\n\n${deck}`);
        await ok("move", "Kira", "--to", "Ponte 1", "--at", "B2");
        await ok("move", "Bran", "--to", "Ponte 1", "--at", "C2");
        await ok("scene", "open", "--title", "Abbordaggio", "--type", "combat", "--place", "Ponte 1", "--with", "Kira", "--with", "Bran");
        await ok("move", "Bran", "--to", "Ponte 2");
        const order = ["scene", "order", "--order", "Kira", "--order", "Bran"];
        expect(await refused(...order)).toContain("Bran is not on the map of Ponte 2: choose where each stands and put them there with move Bran --at, such as E4");
        expect(await ok("move", "Bran", "--at", "D3")).toContain("Bran: now on D3 in Ponte 2.");
        await ok(...order);
        expect(await ok("scene", "next")).toContain("Where Bran moves this turn, move them on the map first, with move Bran --at.");
        // In a cabin of the lower deck with no map of its own, Bran stands on no square and still takes the turn.
        await ok("write", "Cabina", "--type", "place", "--in", "Ponte 2");
        await ok("move", "Bran", "--to", "Cabina");
        await ok("scene", "next");
        const cabin = await ok("scene", "next");
        expect(cabin).toContain("now Bran");
        expect(cabin).not.toContain("move Bran");
    });

    describe("a copy on another deck of the ship where the scene is (CON-3, GRD-3)", () => {
        const statePage = (): string => readFileSync(join(folder, "state.yaml"), "utf8");
        const deckPage = (name: string): string => readFileSync(join(folder, "world", "places", `${name}.md`), "utf8");

        beforeEach(async () => {
            await ok("write", "Nave", "--type", "place", "--set", "map=own");
            await ok("write", "Coperta", "--type", "place", "--set", "level=1", "--set", "map=under [[Nave]]", "--in", "Nave", "--text", "```map\n#####\n#...#\n#...#\n#####\n\nD2 → [[Stiva]]\n```");
            await ok("write", "Stiva", "--type", "place", "--set", "level=0", "--set", "map=under [[Nave]]", "--in", "Nave", "--text", "```map\n#####\n#...#\n#...#\n#####\n\nB2 → [[Coperta]]\n```");
            await ok("move", "Kira", "--to", "Coperta", "--at", "B2");
            await ok("move", "Bran", "--to", "Coperta", "--at", "C2");
            await ok("scene", "open", "--title", "Abbordaggio", "--type", "combat", "--place", "Nave", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=2");
            await ok("move", "Reed Cutter 1", "--to", "Coperta", "--at", "D2");
            await ok("move", "Reed Cutter 2", "--to", "Coperta", "--at", "C3");
        });

        it("CON-3, GRD-3: the pirate goes down to the hold by the stairs it stands on, and takes its turn on its square there", async () => {
            expect(await ok("move", "Reed Cutter 1", "--to", "Stiva")).toBe("Moved Reed Cutter 1: now in Stiva › Nave.\nThey stand where they came in: Reed Cutter 1 on B2.");
            expect(deckPage("Coperta")).not.toContain("Reed Cutter 1");
            expect(deckPage("Stiva")).toContain("Reed Cutter 1 B2");
            expect(statePage()).toContain('Reed Cutter 1: "[[Stiva]]"');
            expect(await ok("move", "Reed Cutter 1", "--at", "C3")).toContain("Reed Cutter 1: now on C3 in Stiva");
            // ENV-2: what holds where it stands, the hold's.
            await ok("write", "Stiva", "--add", "environment=light: dim");
            expect(await ok("show", "Reed Cutter 1")).toContain("light: dim (Stiva)");
            await ok("scene", "order", "--order", "Kira", "--order", "Reed Cutter 1", "--order", "Reed Cutter 2");
            expect(await ok("scene", "next")).toContain("Where Reed Cutter 1 moves this turn, move them on the map first, with move Reed Cutter 1 --at.");
            // Off its square in the hold, the turn is refused there, not on the deck above.
            await ok("write", "Stiva", "--set", "at=[[Bran]] Z9");
            expect(await refused("scene", "order", "--order", "Kira", "--order", "Reed Cutter 1")).toContain("Reed Cutter 1 is not on the map of Stiva");
            // Back up with a square in one call; up to the ship itself, which has no map, it stands on none.
            expect(await ok("move", "Reed Cutter 1", "--to", "Coperta", "--at", "B3")).toContain("Reed Cutter 1: now on B3 in Coperta");
            expect(statePage()).toContain('Reed Cutter 1: "[[Coperta]]"');
            await ok("move", "Reed Cutter 2", "--to", "Nave");
            expect(deckPage("Coperta")).not.toContain("Reed Cutter 2");
            expect(statePage()).not.toContain('Reed Cutter 2: "[[');
        });

        it("CON-3: refuses a copy anywhere but the ship and what is inside it, and copies with pages, moving nothing", async () => {
            const before = [statePage(), deckPage("Coperta")];
            expect(await refused("move", "Reed Cutter 1", "--to", "Guado")).toContain(
                "Reed Cutter 1 is a copy in the open scene, at Nave: it goes only into Nave or a place inside it, and Guado is not inside it. One that leaves the fight for good leaves the scene: scene leave, who Reed Cutter 1. When the fight is there, as aboard the ship the party boards, open the scene there instead: close this one, then scene open --place Guado. Nothing moved.",
            );
            expect(await refused("move", "Reed Cutter 1", "--to", "Locanda", "--at", "H3")).toContain("Locanda is not inside it");
            expect(await refused("move", "Reed Cutter 1", "Kira", "--to", "Stiva")).toContain("Kira is no copy of the open scene: move the copies apart from the pages");
            expect([statePage(), deckPage("Coperta")]).toEqual(before);
        });

        it("CON-3, GRD-3: one leaving takes its square in the hold with it, and closing the scene clears every deck; validate finds nothing wrong", async () => {
            await ok("move", "Reed Cutter 1", "--to", "Stiva", "--at", "C3");
            expect((await runCommandLine(["validate"], context)).output).not.toMatch(/Reed Cutter|within/);
            await ok("scene", "leave", "--who", "Reed Cutter 1");
            expect(deckPage("Stiva")).not.toContain("Reed Cutter 1");
            expect(statePage()).not.toContain('Reed Cutter 1: "[[');
            await ok("move", "Reed Cutter 2", "--to", "Stiva", "--at", "C3");
            await ok("scene", "close", "--summary", "I pirati fuggono.");
            expect(deckPage("Stiva")).not.toContain("Reed Cutter");
            expect(deckPage("Coperta")).not.toContain("Reed Cutter");
        });

        it("CON-3, GRD-3: validate says when the hold is not where the scene keeps the copy, or holds a copy that is elsewhere", async () => {
            await ok("move", "Reed Cutter 1", "--to", "Stiva", "--at", "C3");
            await ok("write", "Stiva", "--add", "at=Reed Cutter 2 B3");
            await ok("move", "Stiva", "--to", "Guado");
            const output = (await runCommandLine(["validate"], context)).output;
            expect(output).toContain("The open scene keeps Reed Cutter 1 within [[Stiva]], which is not a place inside Nave, where the scene is.");
            expect(output).toContain("Reed Cutter 2 stands on B3 in Stiva, but is not in it.");
        });

        it("GRD-6, LVL-4: the deck above sees who stands on it, the deck below its pirate; the strip says who of the scene is on each deck", async () => {
            await ok("reveal", "Nave", "--map");
            await ok("move", "Reed Cutter 1", "--to", "Stiva", "--at", "C3");
            await ok("scene", "hostile", "--who", "Reed Cutter 1");
            const above = JSON.parse(await ok("view", "--json")).place;
            expect(above.map.at.map((one: { name: string; square: string; }) => `${one.name} ${one.square}`)).toEqual(["Kira B2", "Bran C2", "creature 2 C3"]);
            expect(above.levels.levels).toEqual([
                { name: "Coperta", number: 1, here: true, party: ["Kira", "Bran"], copies: [{ name: "creature 2" }] },
                { name: "Stiva", number: 0, copies: [{ name: "creature 1", hostile: true }] },
            ]);
            await ok("move", "Kira", "--to", "Stiva", "--at", "C2");
            const below = JSON.parse(await ok("view", "--json")).place.map.at;
            expect(below).toHaveLength(2);
            expect(below).toContainEqual({ name: "Kira", role: "pc", square: "C2" });
            expect(below).toContainEqual({ name: "creature 1", role: "other", stranger: true, hostile: true, square: "C3", distance: "2 m" });
        });

        it("D-606: a fight in the ship asks no map of the ship, whose decks have theirs, at the opening, at the first turns or as it breaks out", async () => {
            await ok("scene", "close", "--summary", "Fine.");
            expect(await ok("scene", "open", "--title", "Arrembaggio", "--type", "combat", "--place", "Nave", "--with", "Kira")).not.toContain("Nave has no map");
            expect(await ok("scene", "order", "--order", "Kira")).not.toContain("Nave has no map");
            await ok("scene", "close", "--summary", "Fine.");
            await ok("scene", "open", "--title", "Trattativa", "--type", "social", "--place", "Nave", "--with", "Kira", "--with", "Oste");
            expect(await ok("scene", "hostile", "--who", "Oste")).not.toContain("Nave has no map");
        });

        it("GRD-3: the words on a map just drawn and on a fight breaking out ask a square only of who acts on that map", async () => {
            await ok("write", "Cambusa", "--type", "place", "--in", "Stiva");
            await ok("move", "Reed Cutter 1", "--to", "Cambusa");
            expect(await ok("write", "Cambusa", "--text", "```map\n...\n```")).toContain("Cambusa has a map: put Reed Cutter 1 on it");
            await ok("scene", "close", "--summary", "Fine.");
            await ok("scene", "open", "--title", "Ponte", "--type", "social", "--place", "Coperta", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=2");
            await ok("move", "Reed Cutter 1", "--at", "C3");
            await ok("write", "Dispensa", "--type", "place", "--in", "Coperta");
            await ok("move", "Reed Cutter 2", "--to", "Dispensa");
            expect(await ok("scene", "hostile", "--who", "Reed Cutter 1")).not.toContain("Reed Cutter 2");
        });

        it("CON-6: the scene that follows the party off the ship takes its copies along, off the decks' squares", async () => {
            await ok("move", "Reed Cutter 1", "--to", "Stiva", "--at", "C3");
            const output = await ok("move", "Kira", "Bran", "--to", "Guado");
            expect(output).toContain("The open scene, Abbordaggio, goes with them: now at Guado, with Reed Cutter 1, Reed Cutter 2.");
            expect(statePage()).not.toContain("within");
            expect(deckPage("Stiva")).not.toContain("Reed Cutter");
            expect(deckPage("Coperta")).not.toContain("Reed Cutter");
        });

        describe("a fight opened on the upper deck (D-649)", () => {
            beforeEach(async () => {
                await ok("scene", "close", "--summary", "Fine.");
                await ok("scene", "open", "--title", "Ponte", "--type", "combat", "--place", "Coperta", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=2");
                await ok("move", "Reed Cutter 1", "--at", "C3");
                await ok("move", "Reed Cutter 2", "--at", "D3");
            });

            it("CON-3: a copy goes down to the other deck of the ship and back; off the ship it is refused, told where it may go", async () => {
                expect(await ok("move", "Reed Cutter 1", "--to", "Stiva", "--at", "C3")).toContain("Reed Cutter 1: now on C3 in Stiva");
                expect(statePage()).toContain('Reed Cutter 1: "[[Stiva]]"');
                expect(deckPage("Coperta")).not.toContain("Reed Cutter 1");
                expect((await runCommandLine(["validate"], context)).output).not.toMatch(/Reed Cutter|within/);
                await ok("scene", "order", "--order", "Kira", "--order", "Reed Cutter 1");
                expect(await ok("scene", "next")).toContain("Reed Cutter 1");
                expect(await refused("move", "Reed Cutter 1", "--to", "Guado")).toBe(
                    "Reed Cutter 1 is a copy in the open scene, at Coperta: it goes only into Coperta, a place inside it, or another level of Nave, as a deck or a floor, and Guado is none of them. One that leaves the fight for good leaves the scene: scene leave, who Reed Cutter 1. When the fight is there, as aboard the ship the party boards, open the scene there instead: close this one, then scene open --place Guado. Nothing moved.",
                );
                expect(await ok("move", "Reed Cutter 1", "--to", "Coperta")).toBe("Moved Reed Cutter 1: now in Coperta › Nave.\nThey stand where they came in: Reed Cutter 1 on D2.");
                expect(statePage()).not.toContain("within");
            });

            it("CON-6: the whole party going down to the hold leaves the scene on the deck, its copies on their squares, and says no one left it", async () => {
                const output = await ok("move", "Kira", "Bran", "--to", "Stiva");
                expect(output).not.toMatch(/open scene|scene leave/);
                expect(statePage()).toContain('place: "[[Coperta]]"');
                expect(deckPage("Coperta")).toContain("Reed Cutter 1 C3");
                // Off the ship, the scene follows them as before.
                expect(await ok("move", "Kira", "Bran", "--to", "Guado")).toContain("The open scene, Ponte, goes with them: now at Guado");
            });

            it("LVL-4, VIEW-4: the strip gives who of the scene with a page stands on each deck, by the scene's words, and who is out of the fight; the dead not, as on the map", async () => {
                await ok("reveal", "Nave", "--map");
                await ok("move", "Oste", "--to", "Stiva");
                await ok("scene", "add", "--with", "Oste", "--seen", "Oste=uomo col cappuccio");
                await ok("scene", "hostile", "--who", "Oste");
                await ok("change", "Reed Cutter 2", "grit", "--to", "0");
                const levels = async (): Promise<unknown> => JSON.parse(await ok("view", "--json")).place.levels.levels;
                expect(await levels()).toEqual([
                    { name: "Coperta", number: 1, here: true, party: ["Kira", "Bran"], copies: [{ name: "creature 1" }, { name: "creature 2", out: true }] },
                    { name: "Stiva", number: 0, others: [{ name: "uomo col cappuccio", stranger: true, hostile: true }] },
                ]);
                await ok("reveal", "Oste");
                await ok("effect", "add", "Oste", "Asleep");
                expect(await levels()).toContainEqual({ name: "Stiva", number: 0, others: [{ name: "Oste", hostile: true, out: true }] });
                await ok("write", "Oste", "--set", "status=dead");
                expect(await levels()).toContainEqual({ name: "Stiva", number: 0 });
            });
        });

        it("CON-6, D-649: a fight opened on the deck leaves who of the party is on the other deck there, opened or added; one off the ship is brought", async () => {
            await ok("scene", "close", "--summary", "Fine.");
            await ok("move", "Bran", "--to", "Stiva", "--at", "C3");
            await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--in", "Guado");
            await ok("scene", "open", "--title", "Ponte", "--type", "combat", "--place", "Coperta", "--with", "Kira");
            await ok("scene", "add", "--with", "Bran");
            expect(deckPage("Stiva")).toContain("[[Bran]] C3");
            expect(deckPage("Coperta")).not.toContain("[[Bran]]");
            expect(await ok("status")).not.toContain("in the files");
            await ok("scene", "add", "--with", "Lena");
            expect(deckPage("Coperta")).toContain("[[Lena]]");
        });

        it("CON-6: the scene that goes up to the ship from a deck keeps each copy where it stood, square and all", async () => {
            await ok("scene", "close", "--summary", "Fine.");
            await ok("scene", "open", "--title", "Ponte", "--type", "combat", "--place", "Coperta", "--with", "Kira", "--with", "Bran", "--creatures", "Reed Cutter=1");
            await ok("move", "Reed Cutter 1", "--at", "C3");
            await ok("write", "Cambusa", "--type", "place", "--in", "Coperta");
            await ok("move", "Kira", "Bran", "--to", "Nave");
            expect(statePage()).toContain('place: "[[Nave]]"');
            expect(statePage()).toContain('within:\n    Reed Cutter 1: "[[Coperta]]"');
            expect(deckPage("Coperta")).toContain("Reed Cutter 1 C3");
        });
    });

    it("still refuses the turn to one in the scene's place on no square, to a copy off its map and to one in no place, saying how to put each there (GRD-3)", async () => {
        await ok("move", "Kira", "--to", "Locanda");
        await ok("move", "Oste", "--to", "Locanda");
        await ok("write", "Vagabondo", "--type", "character", "--set", "role=npc");
        await ok("scene", "open", "--title", "Rissa", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Oste", "--with", "Vagabondo", "--creatures", "Reed Cutter=1");
        expect(await refused("scene", "order", "--order", "Kira", "--order", "Oste", "--order", "Reed Cutter 1")).toContain(
            "Oste, Reed Cutter 1 are not on the map of Locanda: choose where each stands and put them there with move Oste --at, such as E4",
        );
        // One held by no place comes into the scene's place and onto its map in one move.
        expect(await refused("scene", "order", "--order", "Vagabondo")).toContain(
            "Vagabondo is not on the map of Locanda: choose where each stands and put them there with move Vagabondo --to Locanda --at, such as E4",
        );
        await ok("move", "Vagabondo", "--to", "Locanda", "--at", "H3");
        await ok("move", "Oste", "--at", "C3");
        await ok("move", "Reed Cutter 1", "--at", "I2");
        await ok("scene", "order", "--order", "Kira", "--order", "Oste", "--order", "Vagabondo", "--order", "Reed Cutter 1");
    });

    it("GRD-3: says to put one of the scene held by no place on its map with to and at together, as the scene opens, the map is drawn and move --at is refused (T-551)", async () => {
        await ok("write", "Radura", "--type", "place");
        await ok("move", "Kira", "--to", "Radura");
        await ok("write", "Vagabondo", "--type", "character", "--set", "role=npc");
        await ok("write", "Ladro", "--type", "character", "--set", "role=npc");
        await ok("scene", "open", "--title", "Notte", "--type", "exploration", "--place", "Radura", "--with", "Kira", "--with", "Vagabondo", "--with", "Ladro");
        expect(await ok("write", "Radura", "--text", "```map\n.....\n.....\n```")).toContain(
            "Radura has a map: put Kira, Vagabondo, Ladro on it, one at a time, such as page Kira, at A1. Vagabondo, Ladro are in no place yet: each comes in with to Radura as well, such as page Vagabondo, to Radura, at A1.",
        );
        await ok("move", "Kira", "--at", "B1");
        expect(await ok("write", "Radura", "--text", "```map\n......\n......\n```")).toContain(
            "Radura has a map: put Vagabondo, Ladro on it, one at a time, such as page Vagabondo, to Radura, at A1. Vagabondo, Ladro are in no place yet: each comes in with to Radura as well.",
        );
        expect(await refused("move", "Vagabondo", "--at", "C2")).toContain(
            "Vagabondo is in no place, so it has no square to stand on: bring it in and onto the map in one move, with to and at, such as page Vagabondo, to Radura, at C2. Nothing moved.",
        );
        // The way the words give is one that works.
        expect(await ok("move", "Vagabondo", "--to", "Radura", "--at", "C2")).toContain("Vagabondo: now on C2 in Radura.");
    });

    it("GRD-3: says how one inside a place with no map, as a coach in the inn's yard, steps out onto the map of the place round it (T-551)", async () => {
        await ok("move", "Kira", "--to", "Locanda", "--at", "D3");
        await ok("write", "Carrozza", "--type", "place", "--add", "contains=[[Oste]]");
        await ok("write", "Locanda", "--add", "contains=[[Carrozza]]");
        const refusal = await refused("move", "Oste", "--at", "H3");
        expect(refusal).toContain("Carrozza has no map, so Oste has no square to stand on: to have Oste step out onto the map of Locanda, give to and at together, such as page Oste, to Locanda, at H3;");
        expect(refusal).toContain("to stand in Carrozza, draw its map first with write");
        expect(await ok("move", "Oste", "--to", "Locanda", "--at", "H3")).toContain("Oste: now on H3 in Locanda.");
    });

    describe("one held in a cart in the scene's place (GRD-3, T-502)", () => {
        const cartPage = (): string => readFileSync(join(folder, "world", "items", "Carro.md"), "utf8");

        beforeEach(async () => {
            await ok("move", "Kira", "--to", "Locanda", "--at", "D3");
            await ok("move", "Oste", "--to", "Locanda", "--at", "C3");
            await ok("write", "Corvo", "--type", "character", "--set", "role=npc");
            await ok("write", "Carro", "--type", "item", "--add", "contains=[[Corvo]]");
            await ok("move", "Carro", "--to", "Locanda");
        });

        // Where Corvo is, and whether the turn goes to him: with no square of his own while the cart holds him in the place, as before once he or it leaves.
        const cases: { case: string; set: string[][]; refusal?: string; }[] = [
            { case: "in the cart in the place", set: [] },
            { case: "out of the cart into the place", set: [["move", "Corvo", "--to", "Locanda"]], refusal: "Corvo is not on the map of Locanda: choose where each stands and put them there with move Corvo --at," },
            {
                case: "in the cart gone out of every place",
                set: [["write", "Locanda", "--remove", "contains=[[Carro]]"]],
                refusal: "Corvo is not on the map of Locanda: choose where each stands and put them there with move Corvo --to Locanda --at,",
            },
        ];

        it.each(cases)("GRD-3: Corvo $case", async ({ set, refusal }) => {
            const opened = await ok("scene", "open", "--title", "Imboscata", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Oste", "--with", "Corvo");
            expect(opened).not.toContain("Corvo on it");

            for (const command of set) {
                await ok(...command);
            }

            const order = ["scene", "order", "--order", "Kira", "--order", "Corvo", "--order", "Oste"];

            if (refusal !== undefined) {
                expect(await refused(...order)).toContain(refusal);
                return;
            }

            await ok(...order);
            const next = await ok("scene", "next");
            expect(next).toContain("now Corvo");
            expect(next).not.toContain("move Corvo");
            expect(cartPage()).toContain("[[Corvo]]");
            expect(innPage()).not.toContain("[[Corvo]]");
        });

        it("GRD-3: move --at of Corvo in the cart says he has no square of his own, and how he steps out onto the map (T-551)", async () => {
            expect(await refused("move", "Corvo", "--at", "H3")).toContain(
                "Corvo is inside Carro, which is not a place: Corvo has no square of its own and acts from where Carro is. To have Corvo step out onto the map, give to and at together, such as page Corvo, to Locanda, at H3. Nothing moved.",
            );
            expect(cartPage()).toContain("[[Corvo]]");
            expect(await ok("move", "Corvo", "--to", "Locanda", "--at", "H3")).toContain("Corvo: now on H3 in Locanda.");
            expect(cartPage()).not.toContain("[[Corvo]]");
        });

        it("GRD-3: a turn given in the cart is refused at next once he is out of it on no square", async () => {
            await ok("scene", "open", "--title", "Imboscata", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Oste", "--with", "Corvo");
            await ok("scene", "order", "--order", "Kira", "--order", "Corvo", "--order", "Oste");
            await ok("move", "Corvo", "--to", "Locanda");
            expect(await refused("scene", "next")).toContain("Corvo is not on the map of Locanda: choose where each stands and put them there with move Corvo --at,");
            await ok("move", "Corvo", "--at", "H3");
            expect(await ok("scene", "next")).toContain("Where Corvo moves this turn, move them on the map first, with move Corvo --at.");
        });

        it("SCN-12: a turn told at the table that cannot pass shows nothing of its told, which the next call tells once (T-565)", async () => {
            await ok("scene", "open", "--title", "Imboscata", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Oste", "--with", "Corvo");
            await ok("scene", "order", "--order", "Kira", "--order", "Corvo", "--order", "Oste");
            await ok("move", "Corvo", "--to", "Locanda");
            const shown: string[] = [];
            const table: Context = { ...context, chat: { calls: 0, atTable: true }, page: { choose: async () => undefined, turnTold: (told) => () => void shown.push(told) } };
            const told = "Kira slams the door against the brigand's shoulder, and he staggers back into the yard.";
            const result = await runCommandLine(["scene", "next", "--told", told], table);
            expect(result.output).toContain("Corvo is not on the map of Locanda");
            expect(shown).toEqual([]);
            await ok("move", "Corvo", "--at", "H3");
            expect((await runCommandLine(["scene", "next", "--told", told], table)).exitCode).toBe(0);
            expect(shown).toEqual([told]);
        });

        it("GRD-6: the player's view while Corvo has the turn in the cart shows the map, with no square of his", async () => {
            await ok("write", "Kira", "--add", "knows=[[Corvo]]", "--add", "knows=[[Oste]]");
            await ok("scene", "open", "--title", "Imboscata", "--type", "combat", "--place", "Locanda", "--with", "Kira", "--with", "Oste", "--with", "Corvo");
            await ok("scene", "order", "--order", "Kira", "--order", "Corvo", "--order", "Oste");
            await ok("scene", "next");
            const view = JSON.parse(await ok("view", "--json"));
            expect(view.place.name).toBe("Locanda");
            expect(view.place.map.at.map((one: { name: string; }) => one.name)).toEqual(["Kira", "Oste"]);
            expect(view.openScene.fighters).toContainEqual({ name: "Corvo", role: "other", effects: [], acting: true });
        });
    });

    it("asks for the map, or for everyone on it, as a fight breaks out without turns (D-606)", async () => {
        await ok("write", "Radura", "--type", "place");
        await ok("move", "Kira", "--to", "Radura");
        await ok("scene", "open", "--title", "Radura", "--type", "social", "--with", "Kira", "--with", "Oste");
        expect(await ok("scene", "hostile", "--who", "Oste")).toContain(noMapText("Radura"));
        await ok("scene", "calm", "--who", "Oste");
        await ok("write", "Radura", "--text", "```map\n...\n```");
        expect(await ok("scene", "hostile", "--who", "Oste")).toContain("Radura has a map: put Kira, Oste on it");
    });

    it("validate says what is wrong with a map and with who stands where (GRD-2, GRD-3)", async () => {
        await ok("write", "Locanda", "--text", `Una locanda.\n\n${inn.replace("k botte: barrel, blocks", "k botte: barrel, blocks\nE5 → [[Fiume]]")}`);
        await ok("write", "Locanda", "--add", "at=[[Bran]] D3", "--add", "at=[[Kira]] A1");
        const output = (await runCommandLine(["validate"], context)).output;
        expect(output).toContain("Locanda's map leads from E5 to Fiume, which is no page.");
        expect(output).toContain("Bran stands on D3 in Locanda, but is not in it.");
        expect(output).toContain("Kira stands on A1 in Locanda, but is not in it.");
    });

    it("validate says who stands on more than one square of a place (GRD-3)", async () => {
        await ok("move", "Kira", "--to", "Locanda", "--at", "D3");
        await ok("write", "Locanda", "--add", "at=[[kira]] C2");
        expect((await runCommandLine(["validate"], context)).output).toContain("Kira stands on more than one square in Locanda: D3, C2.");
    });
});
