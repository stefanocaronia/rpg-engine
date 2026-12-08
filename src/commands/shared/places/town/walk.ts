// The way on foot along a real city's ways (CIT-12): its streets, alleys and stairs, and the ways of its pages, as a graph built once for its lines and kept;
// the walk between two points of it, the stretches worth saying, and the words that say them with their turns.
import { directionTo, joinedLegs, type Point, type StreetGraph, streetGraph, turnBetween, type Walk, walkBetween, type WalkLeg, type WalkLine } from "../../../../map/index.ts";
import { mapKey, type Page, type World } from "../../../../pages/index.ts";
import { realLaid, streetOrder } from "../real/lines.ts";
import { townWays } from "./town.ts";

// How many graphs are kept, the last ones asked: one for each city of a campaign played, and its quarters.
const keptGraphs = 4;

// A stretch shorter than this is not said, as the crossing of a street; a passage without a name is said only from this long.
const shortestLeg = 20;
const shortestPassage = 50;

// How many ways a walk names, at most: the longest, in their order (CIT-12).
const mostLegs = 6;

// The eight points of the compass a walk starts toward, clockwise from north.
const headings = ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"];

const graphs = new Map<string, StreetGraph>();

/** The walk between two points of a real city along its ways and those of its pages (CIT-12); undefined in a city that is not real, or where no way joins them. */
export function realWalk(world: World, town: Page, from: Point, to: Point): Walk | undefined
{
    const graph = graphOf(world, town);
    return graph === undefined ? undefined : walkBetween(graph, from, to);
}

/** The stretches of a walk worth saying, in order: none shorter than 20 m, a passage without a name only from 50 m, at most the six longest. */
export function walkLegs(walk: Walk): WalkLeg[]
{
    const said = joinedLegs(walk.legs.filter((leg) => leg.metres >= (leg.name === undefined ? shortestPassage : shortestLeg)));
    const longest = new Set([...said].sort((first, second) => second.metres - first.metres).slice(0, mostLegs));
    return said.filter((leg) => longest.has(leg));
}

/**
 * The stretches said with their turns (CIT-12): "south along Via Bella 1.1 km, then left into Via Corta 200 m"; `length` writes a length in the campaign's
 * units, and leaves it out when given none.
 */
export function walkText(legs: WalkLeg[], length?: (metres: number) => string): string
{
    const sized = (leg: WalkLeg): string => (length === undefined ? legName(leg) : `${legName(leg)} ${length(leg.metres)}`);
    return legs.map((leg, index) => {
        if (index === 0) {
            const points = leg.points;
            const toward = headings[Math.round(directionTo(points[0], points[points.length - 1]) / 45) % 8];
            return `${toward} along ${sized(leg)}`;
        }

        const turn = turnBetween(legs[index - 1], leg);
        return turn === "straight" ? `then straight on into ${sized(leg)}` : `then ${turn} into ${sized(leg)}`;
    }).join(", ");
}

/** The names of a walk's main streets, the one or two longest with a name, in the order walked: what move says of the way (CIT-12). */
export function mainStreets(legs: WalkLeg[]): string[]
{
    const named = legs.filter((leg) => leg.name !== undefined);
    const longest = new Set([...named].sort((first, second) => second.metres - first.metres).slice(0, 2));
    return named.filter((leg) => longest.has(leg)).map(legName);
}

/** "Via Bella", or "a passage" for a stretch without a name. */
function legName(leg: WalkLeg): string
{
    return leg.name ?? "a passage";
}

/** The graph of a real city's ways, its pages' among them: built once for its lines, and again only when they change. */
function graphOf(world: World, town: Page): StreetGraph | undefined
{
    const map = mapKey(world, town);
    const laid = realLaid(world, map).find((one) => one.town.page === town);

    if (laid === undefined) {
        return undefined;
    }

    const own: WalkLine[] = townWays(world, map).filter((one) => one.way.water === 0).map((one) => ({ points: one.way.line, name: one.page.name }));
    const key = `${town.path} ${laid.town.centre.east},${laid.town.centre.north} ${laid.stamp} ${JSON.stringify(own)}`;
    const kept = graphs.get(key);

    if (kept !== undefined) {
        // The last asked last: the oldest goes first when there are too many.
        graphs.delete(key);
        graphs.set(key, kept);
        return kept;
    }

    const real = laid.ways.filter(({ line }) => streetOrder.includes(line.kind) && line.closed !== true).map(({ line }) => ({ points: line.points, ...(line.name === undefined ? {} : { name: line.name }) }));
    const graph = streetGraph([...real, ...own]);
    graphs.set(key, graph);

    for (const old of [...graphs.keys()].slice(0, Math.max(0, graphs.size - keptGraphs))) {
        graphs.delete(old);
    }

    return graph;
}
