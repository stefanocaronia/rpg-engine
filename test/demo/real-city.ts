// A real city for the demo (CIT-9–CIT-12), with no web: Altamarea, its file of streets made here as OpenStreetMap's would be, of invented lines and names
// around an anchor in the open sea, so that the page draws a real city's streets, squares, water, parks and railways. Never a real place, nor a real street.
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { osmFolderName } from "../../src/campaign/index.ts";
import { boundsAround, type LatLon, osmCredit, type Point, realFileText, type RealLine } from "../../src/map/index.ts";

/** The demo's real city: its page's name, what its `real` names, its radius in metres. */
export const demoRealCity = { name: "Altamarea", real: "Altamarea, Mare Finto", radius: 800 };

const anchor: LatLon = { lat: 10.5, lon: -140.25 };
const date = "2026-12-05";

/** Writes the city's file of streets into a campaign, before its page takes `real`: the engine finds its centre and its streets there, and asks the web nothing. */
export function writeDemoRealCity(folder: string): void
{
    const { radius } = demoRealCity;
    const around = { east: 0, north: 0 };
    const extract = {
        ...osmCredit,
        source: "demo",
        build: "demo",
        schema: "",
        built: date,
        date,
        anchor,
        around,
        radius,
        detail: "all" as const,
        bounds: boundsAround(anchor, around, radius),
        zoom: 15,
        lines: demoRealLines(),
    };
    mkdirSync(join(folder, osmFolderName), { recursive: true });
    writeFileSync(join(folder, osmFolderName, `${demoRealCity.name}.json`), realFileText({ real: demoRealCity.real, anchor, searches: {}, extract }));
}

/**
 * The city's lines, in metres from its centre: a grid of streets bent a little, cut at every crossing as OpenStreetMap cuts them; two avenues, one across
 * the grid; a square in two pieces, cut where a tile would, with a fountain in it, off the Corso; lanes into the blocks; a flight of stairs; a river with its water in two pieces, cut where a tile would; a park with a pond and an island in it; a railway with a
 * siding.
 */
export function demoRealLines(): RealLine[]
{
    const lines: RealLine[] = [];
    const way = (kind: RealLine["kind"], points: Point[], name?: string): void => void lines.push({ kind, points: points.map(rounded), closed: false, ...(name === undefined ? {} : { name }) });
    const area = (kind: RealLine["kind"], points: Point[], name?: string, hole = false): void => void lines.push({ kind, points: points.map(rounded), closed: true, ...(name === undefined ? {} : { name }), ...(hole ? { hole: true } : {}) });
    const steps = Array.from({ length: 15 }, (_, index) => (index - 7) * 100);

    // The grid, its streets bent a little and cut at each crossing; the row through the middle is the Corso.
    for (const [index, at] of steps.entries()) {
        const northward = (north: number): Point => ({ east: at + 9 * Math.sin(north / 170 + index), north });
        const eastward = (east: number): Point => ({ east, north: at + (at === 0 ? 30 * Math.sin(east / 300) : 7 * Math.sin(east / 190 + index)) });

        for (const [from, to] of steps.slice(1).map((step, before) => [steps[before], step])) {
            way("street", [northward(from), northward((from + to) / 2), northward(to)], streetNames[index]);
            way(at === 0 ? "avenue" : "street", [eastward(from), eastward((from + to) / 2), eastward(to)], at === 0 ? "Corso del Faro" : crossNames[index]);
        }
    }

    // An avenue across the grid, in pieces of 120 m.
    for (let east = -600; east < 600; east += 120) {
        way("avenue", [{ east, north: east * 0.8 - 40 }, { east: east + 120, north: (east + 120) * 0.8 - 40 }], "Viale delle Saline");
    }

    // A square by the Corso, its ground in two pieces, a hole for its fountain, its name on the way across it.
    area("square", [{ east: -190, north: 12 }, { east: -140, north: 16 }, { east: -140, north: 84 }, { east: -186, north: 78 }]);
    area("square", [{ east: -140, north: 16 }, { east: -96, north: 20 }, { east: -112, north: 88 }, { east: -140, north: 84 }]);
    area("square", [{ east: -160, north: 46 }, { east: -150, north: 46 }, { east: -150, north: 56 }, { east: -160, north: 56 }], undefined, true);
    way("street", [{ east: -196, north: 34 }, { east: -106, north: 40 }], "Piazza del Faro");

    // A lane into each block from its south side, every third one named; a flight of stairs by the lighthouse.
    for (const east of steps.slice(0, -1)) {
        for (const north of steps.slice(0, -1)) {
            const seed = Math.abs(Math.sin(east * 12.9898 + north * 78.233)) * 43758.5453 % 1;

            if (seed < 0.45) {
                way("alley", [{ east: east + 50, north }, { east: east + 50, north: north + 35 + seed * 30 }], seed < 0.15 ? laneNames[Math.floor(seed * 100) % laneNames.length] : undefined);
            }
        }
    }

    way("stairs", [{ east: 205, north: 112 }, { east: 230, north: 145 }, { east: 245, north: 180 }], "Scalinata del Faro");

    // The river across the north, its line and its water: two pieces, cut where a tile would.
    const river = Array.from({ length: 33 }, (_, index) => ({ east: -800 + index * 50, north: 330 + 60 * Math.sin((-800 + index * 50) / 200) }));
    way("river", river, "Rio Salso");
    const bank = (side: number, points: Point[]): Point[] => points.map((point) => ({ east: point.east, north: point.north + side * 14 }));
    const west = river.filter((point) => point.east <= 0);
    const east = river.filter((point) => point.east >= 0);
    area("water", [...bank(1, west), ...bank(-1, west).reverse()], "Rio Salso");
    area("water", [...bank(1, east), ...bank(-1, east).reverse()], "Rio Salso");

    // The park, with a pond: its ring and the pond's, a hole after it; the pond's water, with an island, its hole, turned the same way as the pond, as the
    // engine may give it; paths through it.
    const pond = [{ east: -390, north: -335 }, { east: -390, north: -285 }, { east: -320, north: -285 }, { east: -320, north: -335 }];
    area("park", [{ east: -460, north: -400 }, { east: -240, north: -400 }, { east: -240, north: -220 }, { east: -460, north: -220 }]);
    area("park", pond, undefined, true);
    area("water", pond);
    area("water", [{ east: -365, north: -318 }, { east: -365, north: -302 }, { east: -345, north: -302 }, { east: -345, north: -318 }], undefined, true);
    way("alley", [{ east: -460, north: -310 }, { east: -400, north: -350 }, { east: -310, north: -350 }, { east: -240, north: -300 }]);
    way("alley", [{ east: -350, north: -400 }, { east: -350, north: -350 }]);

    // The railway along the south, with a siding by its station.
    way("rail", [{ east: -800, north: -650 }, { east: -300, north: -490 }, { east: 300, north: -330 }, { east: 800, north: -200 }], "Ferrovia Costiera");
    way("rail", [{ east: -300, north: -490 }, { east: -200, north: -476 }, { east: 100, north: -396 }, { east: 300, north: -330 }]);
    return lines;
}

const streetNames = [
    "Via del Sale",
    "Via delle Reti",
    "Via dei Gabbiani",
    "Via della Bussola",
    "Via del Vento",
    "Via dei Cordai",
    "Via della Marea",
    "Via del Timone",
    "Via dell'Ancora",
    "Via delle Conchiglie",
    "Via della Lanterna",
    "Via dei Remi",
    "Via delle Vele",
    "Via del Molo",
    "Via della Rena",
];
const crossNames = [
    "Via Bassa",
    "Via del Pozzo",
    "Via dei Fornai",
    "Via della Dogana",
    "Via delle Barche",
    "Via del Corallo",
    "Via degli Scogli",
    "",
    "Via della Salina",
    "Via dei Pescatori",
    "Via del Porto",
    "Via delle Onde",
    "Via Alta",
    "Via del Faro",
    "Via della Brezza",
];
const laneNames = ["Vicolo del Sale", "Vicolo Stretto", "Vicolo dei Nodi", "Vicolo Cieco"];

function rounded(point: Point): Point
{
    return { east: Math.round(point.east) + 0, north: Math.round(point.north) + 0 };
}
