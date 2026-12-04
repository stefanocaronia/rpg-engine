// The point the engine chooses in a town (MECCANICHE, CIT-3, CIT-6, CIT-7, CIT-8): the cases of the table through the commands, and laws on towns made at
// random: the point is free, in its quarter's circle and cell, on its centre's bank, the same each time, and moves no other place.
import fc from "fast-check";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { runCommandLine } from "../src/cli/command-line.ts";
import { placedPosition, type Region, regionsOf } from "../src/commands/shared/places/placed.ts";
import { minutesText } from "../src/commands/shared/places/town.ts";
import { route } from "../src/commands/travel/route.ts";
import { travel } from "../src/commands/travel/travel.ts";
import { spotToWrite } from "../src/commands/write/spot.ts";
import type { Context } from "../src/core/context.ts";
import { readLog } from "../src/core/log.ts";
import { cellOf, crossesLine, distanceBetween, distanceToLine, insidePolygon, type Point, pointFrom, spacingOf } from "../src/map/index.ts";
import { formatPosition, loadWorld, type Page } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
});

afterEach(() => removeFolder(folder));

async function run(...args: string[]): Promise<{ exitCode: number; output: string; }>
{
    return runCommandLine(args, context);
}

async function ok(...args: string[]): Promise<string>
{
    const result = await run(...args);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

/**
 * Vellmar, a town 1 km across at the map's centre, built dense; the Porto, its quarter of docks, 400 m west, and the Alto 400 m east, which split it in halves.
 * The Molo 500 m west of the centre, the Locanda 85 m north of it, the Mercato 300 m east; Via del Porto from the Molo to the Mercato. The Fiume runs north to
 * south 200 m west of the centre, with the Ponte on it 100 m south of the line of the street. Ettore at the Locanda.
 */
async function town(): Promise<void>
{
    await ok("init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
    await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--set", 'environment=["fabric: dense", "biome: plains"]');
    await ok("write", "Porto", "--type", "place", "--set", "position=400 m W of [[Vellmar]]", "--set", "radius=400 m", "--add", "environment=fabric: docks", "--in", "Vellmar");
    await ok("write", "Alto", "--type", "place", "--set", "position=400 m E of [[Vellmar]]", "--set", "radius=400 m", "--in", "Vellmar");
    await ok("write", "Molo", "--type", "place", "--set", "position=500 m W of [[Vellmar]]", "--in", "Porto");
    await ok("write", "Locanda", "--type", "place", "--set", "position=85 m N of [[Molo]]", "--in", "Porto");
    await ok("write", "Mercato", "--type", "place", "--set", "position=300 m E of [[Vellmar]]", "--in", "Alto");
    await ok("write", "Via del Porto", "--type", "place", "--set", "kind=street", "--set", "stops=[[Molo]], [[Mercato]]");
    await ok("write", "Sorgente", "--type", "place", "--set", "position=0.2 km W, 3 km N");
    await ok("write", "Foce", "--type", "place", "--set", "position=0.2 km W, 3 km S");
    await ok("write", "Fiume", "--type", "place", "--set", "kind=river", "--set", "stops=[[Sorgente]], [[Foce]]");
    await ok("write", "Ponte", "--type", "place", "--set", "kind=bridge", "--set", "position=0.2 km W, 0.1 km S", "--in", "Vellmar");
    await ok("move", "Ettore", "--to", "Locanda");
}

async function refused(...args: string[]): Promise<string>
{
    const result = await run(...args);
    expect(result.exitCode, result.output).toBe(1);
    return result.output;
}

/** The position a page has, as show writes it. */
async function positionOf(name: string): Promise<string | undefined>
{
    return /position: (.+)/.exec(await ok("show", name))?.[1];
}

describe("the point the engine chooses (CIT-3)", () => {
    beforeEach(town);

    it("CIT-3: a place written in a quarter gets a free point there, said in words that the master repeats, places and ways first, never coordinates", async () => {
        const said = await ok("write", "Bottega", "--type", "place", "--in", "Porto");
        expect(said).toContain("Bottega stands on the north side of Via del Porto, near Molo (90 m east).");
        expect(said).not.toMatch(/km [EW],/);
        expect(await positionOf("Bottega")).toBe("0.41 km W, 0.009 km N");
    });

    it("POS-7: a place in a town is told a town's kinds first; out of one, the kinds of the world as before", async () => {
        expect(await ok("write", "Bottega", "--type", "place", "--in", "Porto")).toContain("give Bottega a kind, as set kind=shop: gate, square, shop, hall, station, house, city, town, village,");
        const outside = await ok("write", "Capanna", "--type", "place", "--set", "position=3 km N of [[Vellmar]]");
        expect(outside).toContain("give Capanna a kind, as set kind=village: city, town, village,");
        expect(outside).not.toContain("gate, square");
    });

    it("CIT-3: on a way, 12 m from its line from the point nearest the quarter's centre; on a river, on the centre's bank, its half width and 12 m from its line", async () => {
        expect(await ok("write", "Forno", "--type", "place", "--set", "position=on [[Via del Porto]]", "--in", "Porto")).toContain("Forno stands on the north side of Via del Porto, near Molo (101 m east).");
        expect(await positionOf("Forno")).toBe("0.4 km W, 0.012 km N");
        expect(await ok("write", "Mulino", "--type", "place", "--set", "position=on [[Fiume]]", "--in", "Porto")).toContain("Mulino stands on the west bank of Fiume");
        expect(await positionOf("Mulino")).toBe("0.227 km W, 0.01 km S");
        // A route by sea is no bank: beside it as beside a street.
        await ok("write", "Rotta", "--type", "place", "--set", "kind=sea", "--set", "stops=[[Molo]], [[Foce]]");
        expect(await ok("write", "Approdo", "--type", "place", "--set", "position=on [[Rotta]]", "--in", "Porto")).toMatch(/Approdo stands on the [a-z-]+ side of Rotta/);
    });

    it("CIT-3: on two ways, at their corner, the side nearest the quarter's centre; near a place, on the first free ring around it", async () => {
        await ok("write", "Fontana", "--type", "place", "--set", "position=0.3 km W, 0.3 km N", "--in", "Porto");
        await ok("write", "Pozzo", "--type", "place", "--set", "position=0.3 km W, 0.3 km S", "--in", "Porto");
        await ok("write", "Calle", "--type", "place", "--set", "kind=alley", "--set", "stops=[[Fontana]], [[Pozzo]]");
        expect(await ok("write", "Sarto", "--type", "place", "--set", "position=on [[Via del Porto]], [[Calle]]", "--in", "Porto")).toContain("Sarto stands at the corner of Via del Porto and Calle, near Ponte (142 m north-west).");
        expect(await positionOf("Sarto")).toBe("0.312 km W, 0.012 km S");
        expect(await refused("write", "Tintore", "--type", "place", "--set", "position=on [[Calle]], [[Fiume]]", "--in", "Porto")).toContain("Calle and Fiume meet at no corner on the map: they do not cross, or cross almost side by side.");
        expect(await ok("write", "Barbiere", "--type", "place", "--set", "position=near [[Locanda]]", "--in", "Porto")).toContain("Barbiere stands near Locanda (11 m south-east).");
        // On a way and near a place: along the way, from the point nearest the place.
        expect(await ok("write", "Cartaio", "--type", "place", "--set", "position=on [[Via del Porto]], near [[Mercato]]", "--in", "Alto")).toContain(
            "Cartaio stands on the north side of Via del Porto, near Mercato (12 m north).",
        );
        expect(await positionOf("Cartaio")).toBe("0.3 km E, 0.012 km N");
    });

    it.each([
        { name: "near a place of another quarter", args: ["Fabbro", "--set", "position=near [[Mercato]]", "--in", "Porto"], says: "No free point near Mercato in Porto: Mercato is in Alto." },
        { name: "on a place that is no way", args: ["Fabbro", "--set", "position=on [[Molo]]", "--in", "Porto"], says: "Molo is not a way: on takes a road, a place with stops" },
        {
            name: "at a corner in another quarter",
            args: ["Fabbro", "--set", "position=on [[Via del Porto]], [[Fiume]]", "--in", "Alto"],
            says: "Via del Porto and Fiume cross outside Alto, 200 m past its edge: write Fabbro in the place that holds that corner",
        },
        { name: "with nothing to hold it", args: ["Fabbro", "--set", "position=near [[Molo]]"], says: "Fabbro is in no place: on and near put a place inside a town." },
        {
            name: "in a room, which has no radius",
            args: ["Fabbro", "--set", "position=near [[Molo]]", "--in", "Locanda"],
            says: 'Fabbro is inside Locanda, which has no radius: it stands where Locanda is. A position "on" or "near" places a place held by the town or one of its quarters.',
        },
        { name: "a hint that does not read", args: ["Fabbro", "--set", "position=on Via del Porto", "--in", "Porto"], says: "is not a position. Write a hint: on [[a way]], beside it" },
        { name: "too many ways", args: ["Fabbro", "--set", "position=on [[Via del Porto]], [[Fiume]], [[Calle]]", "--in", "Porto"], says: "asks too much" },
    ])("CIT-3: refused with the fix, $name", async ({ args, says }) => {
        const output = await refused("write", args[0], "--type", "place", ...args.slice(1));
        expect(output).toContain(says);
        expect(output).toContain("Nothing changed.");
    });

    it("CIT-3: a way that does not pass through the quarter is refused, with the ways that do", async () => {
        await ok("write", "Belvedere", "--type", "place", "--set", "position=0.3 km E, 0.3 km N", "--in", "Alto");
        await ok("write", "Via Alta", "--type", "place", "--set", "kind=street", "--set", "stops=[[Mercato]], [[Belvedere]]");
        expect(await refused("write", "Fabbro", "--type", "place", "--set", "position=on [[Via Alta]]", "--in", "Porto")).toBe(
            "Via Alta does not pass through Porto: put Fabbro on a way that does, such as Fiume, Via del Porto, or near a place of Porto. Nothing changed.",
        );
    });

    it("CIT-3: outside a town, on and near are refused with a relation instead; a place written there gets no point", async () => {
        await ok("write", "Brughiera", "--type", "place", "--set", "position=6 km S of [[Vellmar]]", "--set", "radius=2 km", "--add", "environment=biome: moor");
        expect(await refused("write", "Capanna", "--type", "place", "--set", "position=near [[Vellmar]]", "--in", "Brughiera")).toContain(
            'Brughiera is not in a town, a region with a fabric: a position "on" or "near" places a place inside one. Give a relation instead, such as 12 km NE of',
        );
        expect(await ok("write", "Capanna", "--type", "place", "--in", "Brughiera")).not.toContain("stands");
        expect(await positionOf("Capanna")).toBeUndefined();
    });

    it("CIT-3, POS-4: a stop, a room and a gate get no point from the engine, and a gate is told how to get one; a quarter gets one, where it covers no sister", async () => {
        await ok("write", "Strada del faro", "--type", "place", "--set", "stops=[[Faro]], 2 km, [[Foce]]");
        expect(await ok("write", "Faro", "--type", "place", "--in", "Porto")).not.toContain("Faro stands");
        expect(await positionOf("Faro")).toBeUndefined();
        expect(await ok("write", "Sala", "--type", "place", "--in", "Locanda")).not.toContain("Sala stands");
        expect(await positionOf("Sala")).toBeUndefined();
        expect(await ok("write", "Porta Nord", "--type", "place", "--set", "kind=gate", "--in", "Vellmar")).toContain(
            'Porta Nord is a gate: it stands on the edge of Vellmar once a road of the world has it as a stop, toward the stop outside. To put it there now, write Porta Nord, set position="on [[<that road>]]".',
        );
        expect(await positionOf("Porta Nord")).toBeUndefined();
        // Porto and Alto split Vellmar in halves: the first ring that leaves both whole is 400 m out, the first point on it north.
        expect(await ok("write", "Darsena", "--type", "place", "--set", "radius=150 m", "--in", "Vellmar")).toContain("Darsena lies in the north of Vellmar (400 m from its middle), beside Alto.");
        expect(await positionOf("Darsena")).toBe("0 km E, 0.4 km N");
    });

    it("CIT-3, CIT-5: a gate put on a road of the world that leaves the town stands on its edge, toward the stop outside, and write says how journeys arrive there", async () => {
        await ok("write", "Monte", "--type", "place", "--set", "position=10 km N of [[Vellmar]]");
        await ok("write", "Strada del nord", "--type", "place", "--set", "stops=[[Vellmar]], 9 km, [[Monte]]");
        const said = await ok("write", "Porta Nord", "--type", "place", "--set", "kind=gate", "--set", "position=on [[Strada del nord]]", "--in", "Vellmar");
        expect(said).toContain("Porta Nord stands on the edge of Vellmar, toward Monte.");
        expect(said).toContain("For journeys to Vellmar to arrive at Porta Nord, put it in place of Vellmar among the stops: write Strada del nord, set stops=[[Porta Nord]], 9 km, [[Monte]].");
        expect(await positionOf("Porta Nord")).toBe("0 km E, 1 km N");
    });

    it("CIT-3: a place put into a quarter with add contains gets its point as a new one would, with its line in the log", async () => {
        await ok("write", "Ufficio", "--type", "place");
        expect(await ok("write", "Porto", "--add", "contains=[[Ufficio]]")).toContain("Ufficio stands on the north side of Via del Porto, near Molo (90 m east).");
        expect(await positionOf("Ufficio")).toBe("0.41 km W, 0.009 km N");
        expect(readLog(folder).some((entry) => entry.type === "page-updated" && entry.data.page === "Ufficio" && (entry.data.set as Record<string, unknown>)?.position === "0.41 km W, 0.009 km N")).toBe(true);
        // Its own position, once written, stays (POS-3): written again, nothing chooses it anew.
        await ok("write", "Ufficio", "--set", "kind=shop");
        expect(await positionOf("Ufficio")).toBe("0.41 km W, 0.009 km N");
    });

    it("CIT-3: with a hint the spacing is 10 m: at the corner of two ways that meet at a stop, the point beside it is free", async () => {
        await ok("write", "Scoglio", "--type", "place", "--set", "position=0.5 km W, 0.3 km S", "--in", "Porto");
        await ok("write", "Calata", "--type", "place", "--set", "kind=street", "--set", "stops=[[Molo]], [[Scoglio]]");
        expect(await ok("write", "Bottega", "--type", "place", "--set", "position=on [[Via del Porto]], [[Calata]]", "--in", "Porto")).toContain(
            "Bottega stands at the corner of Via del Porto and Calata, near Molo (17 m south-east).",
        );
        expect(await positionOf("Bottega")).toBe("0.488 km W, 0.012 km S");
    });

    it("CIT-3: a region of water, a bay or a lake, is no place's ground, nor crossed from the quarter's centre", async () => {
        await ok("write", "Laghetto", "--type", "place", "--set", "position=0.6 km W, 0.25 km S", "--set", "radius=80 m", "--add", "environment=biome: water");
        await ok("write", "Isola", "--type", "place", "--set", "position=0.6 km W, 0.25 km S", "--in", "Porto");
        expect(await refused("write", "Pescatore", "--type", "place", "--set", "position=near [[Isola]]", "--in", "Porto")).toBe(
            "No free point near Isola in Porto: every point within 31 m of Isola is taken, by other places, ways or water. Put Pescatore near another place of Porto, or leave position out and the engine chooses one. Nothing changed.",
        );
    });

    it("CIT-3: a place put in the town itself stands outside its quarters' cells; where they leave no free point, it is refused with the quarters", async () => {
        expect(await ok("write", "Statua", "--type", "place", "--in", "Vellmar")).toContain("Statua stands");
        const [east, north] = ((await positionOf("Statua")) ?? "").split(",").map((part) => Number.parseFloat(part) * (/[WS]/.test(part) ? -1000 : 1000));
        expect(Math.min(Math.hypot(east + 400, north), Math.hypot(east - 400, north))).toBeGreaterThan(400);
        await ok("write", "Banchina", "--type", "place", "--set", "position=400 m W of [[Vellmar]]", "--set", "radius=400 m", "--in", "Porto");
        expect(await refused("write", "Gru", "--type", "place", "--in", "Porto")).toBe(
            "Porto has no free point for Gru outside its quarters (Banchina): say which quarter it is in, such as write Gru, type place, in [[Banchina]]. Nothing changed.",
        );
    });

    it("CIT-3, POS-4: a stop its roads give no point to gets one like any place; one between two stops with a point keeps the one they give", async () => {
        await ok("write", "Via del Faro", "--type", "place", "--set", "kind=street", "--set", "stops=[[Molo]], 200 m, [[Lanterna]]");
        expect(await ok("write", "Lanterna", "--type", "place", "--in", "Porto")).toContain("Lanterna stands");
        expect(await positionOf("Lanterna")).toBeDefined();
        await ok("write", "Via Lunga", "--type", "place", "--set", "kind=street", "--set", "stops=[[Molo]], 400 m, [[Cantiere]], 400 m, [[Mercato]]");
        expect(await ok("write", "Cantiere", "--type", "place", "--in", "Porto")).not.toContain("Cantiere stands");
        expect(await positionOf("Cantiere")).toBeUndefined();
    });
});

describe("moving in a town (CIT-6, CIT-7, CIT-8)", () => {
    beforeEach(town);

    it("CIT-6: route between two places of the town says the straight line, the time on foot, the quarters and ways it crosses, the passage over water, and by its ways", async () => {
        expect(await ok("route", "Mercato")).toBe([
            "Locanda to Mercato, in Vellmar: 805 m east in a straight line, about 11 minutes on foot.",
            "Through Porto, Alto.",
            "Across Fiume, by Ponte (153 m south of where the line crosses).",
            "It moves no one and lets no time pass: move to Mercato, and advance by the time it took when it matters.",
        ].join("\n"));
        // Between two stops of a way of the town, by its ways too; the Locanda is no stop, and the town has no gate (ROA-5).
        expect(await ok("route", "Mercato", "--from", "Molo")).toContain("By its ways: Molo → Mercato, 800 m by Via del Porto. At a steady pace (4.5 km an hour): 11m of travel.");
        // To a quarter, an area: its middle.
        expect(await ok("route", "Alto")).toContain("Locanda to the middle of Alto, in Vellmar: 904 m east");
        // Out of the town, route is as it was.
        expect(await ok("route", "Foce")).not.toContain("in a straight line");
    });

    it("TRV-13, CIT-2: a journey across the town that stops in the open says the street it crossed, even a few metres before the stop", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        expect(await ok("travel", "Ponte", "--across", "--hours", "0.045")).toContain("Crossed: Via del Porto, 162 m out.");
    });

    it("TRV-13: out of a town, a road crossed within 50 m of the stop is not said, as before", async () => {
        await ok("write", "Campo", "--type", "place", "--set", "position=0.4 km W, 2 km N");
        await ok("write", "Bosco", "--type", "place", "--set", "position=0 km E, 2 km N");
        await ok("move", "Ettore", "--to", "Campo");
        await ok("advance", "--to", "day 1, 08:00");
        // Three minutes take Ettore 240 m: the Fiume is crossed 200 m out, 40 m before the stop.
        expect(await ok("travel", "Bosco", "--across", "--hours", "0.05")).not.toContain("Crossed");
    });

    it("CIT-6: who arrives at a place of the town hears its quarter, the ways beside it and the places near it", async () => {
        await ok("write", "Banco", "--type", "place", "--set", "position=40 m E of [[Mercato]]", "--in", "Alto");
        const moved = await ok("move", "Ettore", "--to", "Mercato");
        expect(moved).toContain("Mercato is 805 m east of Locanda (about 11 minutes on foot), in Alto, by Via del Porto; near it Banco (40 m east).");
        expect(moved.match(/fabric/g)).toHaveLength(1);
    });

    it("CIT-8, VIEW-7: the map gives a known quarter its cell, cut to the town, and never a word of a quarter the character does not know", async () => {
        await ok("write", "Ettore", "--add", "knows=[[Porto]]", "--add", "knows=[[Vellmar]]");
        const map = JSON.parse(await ok("view", "--map", "--json"));
        const porto = map.places.find((place: { name: string; }) => place.name === "Porto");
        // Its own circle, which the Alto only touches: the rest of the town is the town's.
        expect(porto.cell.every((corner: { x: number; y: number; }) => Math.hypot(corner.x + 0.4, corner.y) <= 0.4005)).toBe(true);
        expect(porto.cell).toContainEqual({ x: 0, y: 0 });
        expect(porto.cell).toContainEqual({ x: -0.8, y: 0 });
        expect(map.places.find((place: { name: string; }) => place.name === "Vellmar").cell).toBeUndefined();
        expect(JSON.stringify(map)).not.toContain("Alto");
    });
});

describe("the time on foot in a town, in words (CIT-6)", () => {
    it.each([
        { minutes: 0, text: "0 minutes" },
        { minutes: 1, text: "1 minute" },
        { minutes: 11, text: "11 minutes" },
        { minutes: 60, text: "1 hour" },
        { minutes: 80, text: "1 hour 20 minutes" },
        { minutes: 121, text: "2 hours 1 minute" },
    ])("CIT-6: $minutes minutes read $text, never as metres", ({ minutes, text }) => {
        expect(minutesText(minutes)).toBe(text);
    });

    it("CIT-6: arriving a few metres away says no time; arriving farther says it beside the metres", async () => {
        await town();
        await ok("write", "Barbiere", "--type", "place", "--set", "position=near [[Locanda]]", "--in", "Porto");
        const near = await ok("move", "Ettore", "--to", "Barbiere");
        expect(near).toContain("Barbiere is 11 m south-east of Locanda, in Porto");
        expect(near).not.toContain("on foot");
        expect(await ok("move", "Ettore", "--to", "Mercato")).toContain("Mercato is 796 m east of Barbiere (about 11 minutes on foot), in Alto");
    });

    it("CIT-6: a system with no paces walks a town at a person's 4.5 km an hour, in route, on arrival and for what comes on the way", async () => {
        await ok("init", "--name", "Valle", "--language", "it", "--system", "free");
        inPlay(folder);
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
        await ok("write", "Vellmar", "--type", "place", "--set", "position=0 km E, 0 km N", "--set", "radius=1 km", "--add", "environment=fabric: dense");
        await ok("write", "Locanda", "--type", "place", "--set", "position=300 m W of [[Vellmar]]", "--in", "Vellmar");
        await ok("write", "Mercato", "--type", "place", "--set", "position=300 m E of [[Vellmar]]", "--in", "Vellmar");
        await ok("move", "Ettore", "--to", "Locanda");
        await ok("advance", "--to", "day 1, 18:00");
        await ok("write", "Incontro", "--type", "event", "--set", "status=planned", "--set", "date=day 1, 18:05");
        expect(await ok("route", "Mercato")).toContain("Locanda to Mercato, in Vellmar: 600 m east in a straight line, about 8 minutes on foot.");
        const moved = await ok("move", "Ettore", "--to", "Mercato");
        expect(moved).toContain("Mercato is 600 m east of Locanda (about 8 minutes on foot), in Vellmar");
        expect(moved).toContain("Within those 8 minutes: Incontro is due at day 1, 18:05. Advance if the way matters.");
    });

    it("CIT-6: travel tells the master that between places of one town move is enough, and route says so too", () => {
        expect(travel.description).toContain("between places of one town, move is enough, and the time passes with the scene");
        expect(route.description).toContain("to make the journey, use travel; in a town, move");
    });
});

describe("a settlement without a radius (CIT-3)", () => {
    beforeEach(town);

    const groundless = "has no radius, so nothing in it gets a point of its own. If the party will walk inside it, give it a radius and a fabric";

    it("CIT-3: a city, town or village that takes a position without a radius is told once how to make it walkable, with the command", async () => {
        expect(await ok("write", "Borgo", "--type", "place", "--set", "kind=village", "--set", "position=5 km N of [[Vellmar]]")).toContain(
            'Borgo has no radius, so nothing in it gets a point of its own. If the party will walk inside it, give it a radius and a fabric, as write Borgo, set radius=1 km, add environment="fabric: dense".',
        );
        expect(await ok("write", "Borgo", "--set", "kind=town")).not.toContain(groundless);
        expect(await ok("write", "Borgo", "--set", "description=Case basse.")).not.toContain(groundless);
    });

    it.each([
        { name: "a place of another kind", args: ["Fattoria", "--type", "place", "--set", "kind=house", "--set", "position=5 km N of [[Vellmar]]"] },
        { name: "a town with its radius", args: ["Rocca", "--type", "place", "--set", "kind=town", "--set", "position=5 km N of [[Vellmar]]", "--set", "radius=500 m"] },
        { name: "a village with no position", args: ["Pieve", "--type", "place", "--set", "kind=village"] },
    ])("CIT-3: no word of a radius for $name", async ({ args }) => {
        expect(await ok("write", ...args)).not.toContain(groundless);
    });

    it("CIT-3: a placed place that becomes a city is told when it takes the kind", async () => {
        await ok("write", "Campo", "--type", "place", "--set", "position=5 km N of [[Vellmar]]");
        expect(await ok("write", "Campo", "--set", "kind=city")).toContain(`Campo ${groundless}`);
    });
});

describe("towns at random (CIT-3, CIT-5, CIT-8)", () => {
    const coordinate = fc.integer({ min: -900, max: 900 });
    // Vellmar, 1 km across at the centre, built; two or three quarters; places with a position in them; a street between two of its places; maybe a river
    // across it from north to south, maybe a lake; Vicolo, whose middle stop is the first place written, between two stops with a point or after one; the
    // quarters new places are written in.
    const towns = fc.record({
        quarters: fc.array(fc.record({ east: fc.integer({ min: -500, max: 500 }), north: fc.integer({ min: -500, max: 500 }), radius: fc.integer({ min: 150, max: 500 }) }), {
            minLength: 2,
            maxLength: 3,
        }),
        places: fc.array(fc.record({ quarter: fc.nat(2), east: coordinate, north: coordinate }), { maxLength: 8 }),
        street: fc.tuple(coordinate, coordinate, coordinate, coordinate),
        river: fc.option(fc.integer({ min: -600, max: 600 }), { nil: undefined }),
        lake: fc.option(fc.record({ east: coordinate, north: coordinate, radius: fc.integer({ min: 30, max: 200 }) }), { nil: undefined }),
        alley: fc.record({ from: fc.tuple(coordinate, coordinate), to: fc.tuple(coordinate, coordinate), between: fc.boolean() }),
        added: fc.array(fc.nat(2), { minLength: 1, maxLength: 3 }),
    });

    type Town = typeof towns extends fc.Arbitrary<infer T> ? T : never;

    const pagesOf = (drawn: Town): Record<string, Record<string, unknown>> => {
        const at = (east: number, north: number): string => formatPosition({ east, north });
        const quarters = drawn.quarters.map((_, index) => `Q${index}`);
        const pages: Record<string, Record<string, unknown>> = {
            Vellmar: { position: at(0, 0), radius: "1 km", environment: ["fabric: dense"], contains: [...quarters.map((name) => `[[${name}]]`), "[[Via A]]", "[[Via B]]", "[[V0]]", "[[V1]]"] },
            V0: { position: at(...drawn.alley.from) },
            V1: drawn.alley.between ? { position: at(...drawn.alley.to) } : {},
            Vicolo: { kind: "alley", stops: ["[[V0]]", "120 m", "[[N0]]", "150 m", "[[V1]]"] },
            "Via A": { position: at(drawn.street[0], drawn.street[1]) },
            "Via B": { position: at(drawn.street[2], drawn.street[3]) },
            Via: { kind: "street", stops: ["[[Via A]]", "[[Via B]]"] },
        };
        drawn.quarters.forEach(({ east, north, radius }, index) => {
            const held = drawn.places.flatMap((place, at) => (place.quarter % drawn.quarters.length === index ? [`[[P${at}]]`] : []));
            pages[`Q${index}`] = { position: at(east, north), radius: `${radius} m`, contains: held };
        });
        drawn.places.forEach(({ east, north }, index) => {
            pages[`P${index}`] = { position: at(east, north) };
        });

        if (drawn.lake !== undefined) {
            pages.Lago = { position: at(drawn.lake.east, drawn.lake.north), radius: `${drawn.lake.radius} m`, environment: ["biome: water"] };
        }

        if (drawn.river !== undefined) {
            pages.Monte = { position: at(drawn.river, 3000) };
            pages.Mare = { position: at(drawn.river + 300, -3000) };
            pages.Fiume = { kind: "river", stops: ["[[Monte]]", "[[Mare]]"] };
        }

        return pages;
    };

    it("CIT-3, CIT-8, POS-4: the point chosen is free, in its quarter's circle and cell, on its centre's bank, out of the lake, the one the same world gives again; a stop its roads place keeps that point; no place that had a point moves", async () => {
        await fc.assert(
            fc.asyncProperty(towns, fc.boolean(), async (drawn, onStreet) => {
                const root = makeTempFolder();
                const play = testContext(root);
                await runCommandLine(["init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], play);
                inPlay(root);
                writeWorld(root, pagesOf(drawn));

                for (const [index, quarter] of drawn.added.entries()) {
                    const name = `N${index}`;
                    const holder = `Q${quarter % drawn.quarters.length}`;
                    const before = loadWorld(root);
                    const region = regionsOf(before).find((one) => one.page.name === holder) as Region;
                    const hint = onStreet && index === 0 ? ["--set", "position=on [[Via]]"] : [];
                    const again = hint.length > 0 ? undefined : spotToWrite(before, metric, { name, holder: region.page }, {}).change.set?.position;
                    const written = await runCommandLine(["write", name, "--type", "place", ...hint, "--in", holder], play);
                    const after = loadWorld(root);
                    const page = after.pages.find((one) => one.name === name);
                    const point = page === undefined ? undefined : placedPosition(after, page);

                    if (point === undefined) {
                        // No free point, or a street that does not pass through the quarter: said, and nothing chosen.
                        expect(written.output).toMatch(/no free point|does not pass through/);
                        continue;
                    }

                    // Moved: no place that had a point before.
                    for (const other of before.pages) {
                        const was = placedPosition(before, other);

                        if (was !== undefined) {
                            expect(placedPosition(after, after.pages.find((one) => one.path === other.path) as Page)).toEqual(was);
                        }
                    }

                    // A stop between two with a point keeps the one its road gives it (POS-4): nothing chosen, nothing written.
                    if (name === "N0" && drawn.alley.between && hint.length === 0) {
                        expect(page?.fields.position).toBeUndefined();
                        continue;
                    }

                    const sisters = regionsOf(after).filter((one) => /^Q\d$/.test(one.page.name));
                    const town = { centre: { east: 0, north: 0 }, radius: 1000 };
                    const others = after.pages.filter((one) => one.name !== name && !/^(Q\d|Vellmar|Via|Vicolo|Fiume|Lago)$/.test(one.name)).flatMap((one) => placedPosition(after, one) ?? []);
                    expect(distanceBetween(point, region.centre)).toBeLessThanOrEqual(region.radius + 1e-6);
                    expect(insidePolygon(point, cellOf(sisters.findIndex((one) => one.page.name === holder), sisters, town))).toBe(true);
                    // With a hint 10 m, else a tenth of the radius (CIT-3).
                    expect(others.every((other) => distanceBetween(other, point) >= (hint.length > 0 ? 10 : spacingOf(region.radius)) - 1e-6)).toBe(true);
                    const street = [{ east: drawn.street[0], north: drawn.street[1] }, { east: drawn.street[2], north: drawn.street[3] }];
                    expect(distanceToLine(point, street)).toBeGreaterThanOrEqual(hint.length > 0 ? 11.25 : 8 - 1e-6);

                    if (hint.length > 0) {
                        expect(distanceToLine(point, street)).toBeLessThanOrEqual(12.75);
                    }

                    if (drawn.river !== undefined) {
                        const river = [{ east: drawn.river, north: 3000 }, { east: drawn.river + 300, north: -3000 }];
                        expect(distanceToLine(point, river)).toBeGreaterThanOrEqual(23 - 1e-6);
                        expect(crossesLine(region.centre, point, river)).toBe(false);
                    }

                    if (drawn.lake !== undefined) {
                        expect(distanceToLine({ east: drawn.lake.east, north: drawn.lake.north }, [region.centre, point])).toBeGreaterThan(drawn.lake.radius);
                    }

                    if (again !== undefined) {
                        expect(again).toBe(formatPosition(point));
                    }
                }

                removeFolder(root);
            }),
            { numRuns: 12 },
        );
    });

    it("CIT-3, CIT-5: a gate put on a road of the world that has the town as a stop stands on its edge, the radius from its centre, toward the stop outside", async () => {
        await fc.assert(
            fc.asyncProperty(fc.integer({ min: 200, max: 3000 }), fc.integer({ min: 0, max: 359 }), fc.integer({ min: 500, max: 20000 }), async (radius, degrees, out) => {
                const root = makeTempFolder();
                const play = testContext(root);
                await runCommandLine(["init", "--name", "Valle", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], play);
                inPlay(root);
                const village = pointFrom({ east: 0, north: 0 }, degrees, radius + out);
                writeWorld(root, {
                    Citta: { position: "0 km E, 0 km N", radius: `${radius} m`, environment: ["fabric: dense"] },
                    Borgo: { position: formatPosition(village) },
                    Strada: { stops: ["[[Citta]]", `${radius + out + 100} m`, "[[Borgo]]"] },
                });
                const written = await runCommandLine(["write", "Porta", "--type", "place", "--set", "kind=gate", "--set", "position=on [[Strada]]", "--in", "Citta"], play);
                expect(written.exitCode, written.output).toBe(0);
                const world = loadWorld(root);
                const point = placedPosition(world, world.pages.find((page) => page.name === "Porta") as Page) as Point;
                // To the metre, as written (CIT-2).
                expect(Math.abs(distanceBetween({ east: 0, north: 0 }, point) - radius)).toBeLessThanOrEqual(1);
                expect(distanceBetween(point, village) + distanceBetween({ east: 0, north: 0 }, point)).toBeCloseTo(radius + out, -1);
                removeFolder(root);
            }),
            { numRuns: 10 },
        );
    });
});

const metric = { units: "metric" as const, imperial: { mile: 1609.344, foot: 0.3048 } };

function writeWorld(root: string, pages: Record<string, Record<string, unknown>>): void
{
    mkdirSync(join(root, "world", "places"), { recursive: true });

    for (const [name, fields] of Object.entries(pages)) {
        writeFileSync(join(root, "world", "places", `${name}.md`), `---\n${stringify(fields)}---\n`);
    }
}
