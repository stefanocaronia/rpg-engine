// Where the engine puts a place in a town (CIT-3): the world as points, ways and circles; the candidates in order, from the data alone, without chance; and
// whether one is free.
import { type Circle, insidePolygon } from "./cells.ts";
import { directionTo, distanceBetween, type Point, pointFrom } from "./geometry.ts";
import { crossesLine, crossingOfLines, distanceToLine, lineLength, nearestOnLine, pointAtLength } from "./lines.ts";
import { insideArea } from "./real/queries.ts";

/** The widths of the kinds of way that are water, in metres (CIT-3): a place stays on their bank. A route by sea is no bank. */
export const waterWidths: Record<string, number> = { river: 30, canal: 14 };

/** A way of the town: its line through the points of its stops, and its width when it is water, 0 on land. */
export interface TownWay
{
    line: Point[];
    water: number;
}

/**
 * Where a place may go: the region it goes in and its cell among its sisters; the circles of its smaller sisters, whose points are theirs (CIT-8); the cells of
 * the regions it holds, which the place is not in; the other places with a point, the ways, the waters (a bay, a lake); the least distance from another place.
 */
export interface Ground
{
    area: Circle;
    cell?: Point[];
    smaller?: Circle[];
    held: Point[][];
    points: Point[];
    ways: TownWay[];
    waters: Circle[];
    spacing: number;
    real?: RealGround;
}

/** A real city's ways and areas of water (CIT-12), which a place keeps clear of as of the town's: its ways near a point, found by a grid, and its water areas. */
export interface RealGround
{
    near(point: Point, reach: number): TownWay[];
    waters: Point[][];
    /** The holes of the water areas: an island in a lake is ground. */
    islands: Point[][];
    /** Its rivers and canals, kept clear of on either bank: a real city has its bridges. */
    rivers: TownWay[];
}

// How far a place stays from the line of a way, and how far from it one put on the way stands; from the bank on water.
const clearance = 8;
const roadside = 12;

// The candidates of a spiral, at most: enough for a place every half spacing.
const mostSpiral = 2000;

/** The least distance between two places in a region (CIT-3): a tenth of its radius, at least 10 m. */
export function spacingOf(radius: number): number
{
    return Math.max(10, radius / 10);
}

/** How far from the line of a way a place on it stands (CIT-3): 12 m, from the bank on water. */
export function roadsideOf(way: TownWay): number
{
    return way.water / 2 + roadside;
}

/**
 * Whether a point is free (CIT-3): in the region's circle and cell, in none of its smaller sisters' circles nor of the cells of the regions it holds, at the spacing from every other place, clear
 * of every way but those it is on, a real city's too, out of the water, and on the bank of the region's centre: the line from the centre crosses no water.
 */
export function isFree(point: Point, ground: Ground, on: TownWay[] = []): boolean
{
    return distanceBetween(point, ground.area.centre) <= ground.area.radius
        && (ground.cell === undefined || insidePolygon(point, ground.cell))
        && (ground.smaller ?? []).every((sister) => distanceBetween(point, sister.centre) > sister.radius)
        && ground.held.every((cell) => !insidePolygon(point, cell))
        && ground.points.every((other) => distanceBetween(point, other) >= ground.spacing - 1e-6)
        && ground.ways.every((way) => on.includes(way) || distanceToLine(point, way.line) >= way.water / 2 + clearance)
        && ground.ways.every((way) => way.water === 0 || !crossesLine(ground.area.centre, point, way.line))
        && ground.waters.every((water) => distanceToLine(water.centre, [ground.area.centre, point]) > water.radius)
        && (ground.real === undefined || clearOfReal(point, ground.real, on));
}

/** Whether a point keeps clear of a real city's ways, but those it is on, and out of its water areas (CIT-12). */
function clearOfReal(point: Point, real: RealGround, on: TownWay[]): boolean
{
    return [...real.near(point, clearance + waterWidths.river / 2), ...real.rivers].every((way) => on.includes(way) || distanceToLine(point, way.line) >= way.water / 2 + clearance)
        && (real.waters.every((area) => !insideArea(point, area)) || real.islands.some((island) => insideArea(point, island)));
}

/** The first free candidate; undefined when none is. */
export function firstFree(candidates: Point[], ground: Ground, on: TownWay[] = []): Point | undefined
{
    return candidates.find((candidate) => isFree(candidate, ground, on));
}

/** Without a hint: Vogel's spiral from the region's centre, scaled to its radius, a point every half spacing or so. */
export function spiralCandidates(ground: Ground): Point[]
{
    const { centre, radius } = ground.area;
    const count = Math.min(mostSpiral, Math.ceil(4 * Math.PI * (radius / ground.spacing) ** 2));
    const golden = Math.PI * (3 - Math.sqrt(5));
    return Array.from({ length: count }, (_, index) => {
        const [distance, angle] = [radius * Math.sqrt((index + 0.5) / count), index * golden];
        return { east: centre.east + distance * Math.cos(angle), north: centre.north + distance * Math.sin(angle) };
    });
}

/**
 * On a way: beside its line, at the roadside, by steps of the spacing alternately ahead and behind from the point of the line nearest to `from`, each step on
 * both sides, the left first.
 */
export function alongCandidates(ground: Ground, way: TownWay, from: Point): Point[]
{
    const start = nearestOnLine(from, way.line)?.along ?? 0;
    const [length, offset] = [lineLength(way.line), roadsideOf(way)];
    const steps = Math.ceil(length / ground.spacing);
    const lengths = [start, ...Array.from({ length: steps }, (_, index) => index + 1).flatMap((step) => [start + step * ground.spacing, start - step * ground.spacing])];
    return lengths.filter((metres) => metres >= 0 && metres <= length).flatMap((metres) => {
        const at = pointAtLength(way.line, metres);
        return at === undefined ? [] : [1, -1].map((side) => ({ east: at.point.east + side * offset * at.left.east, north: at.point.north + side * offset * at.left.north }));
    });
}

/**
 * At the corner of two ways: where their lines cross, the four points at the roadside of both, the nearest to the region's centre first; undefined when they
 * do not cross, or meet almost side by side.
 */
export function cornerCandidates(ground: Ground, first: TownWay, second: TownWay): Point[] | undefined
{
    const corner = crossingOfLines(first.line, second.line);
    const [one, other] = [first, second].map((way) => (corner === undefined ? undefined : pointAtLength(way.line, nearestOnLine(corner, way.line)?.along ?? 0)));

    if (corner === undefined || one === undefined || other === undefined) {
        return undefined;
    }

    // Each way's direction is its left turned back; along the first by the other's roadside over the sine, and the other way round.
    const [ahead, across] = [{ east: one.left.north, north: -one.left.east }, { east: other.left.north, north: -other.left.east }];
    const sine = Math.abs(ahead.east * across.north - ahead.north * across.east);

    if (sine < 0.1) {
        return undefined;
    }

    const candidates = [[1, 1], [1, -1], [-1, 1], [-1, -1]].map(([a, b]) => {
        const [along, beside] = [(a * roadsideOf(second)) / sine, (b * roadsideOf(first)) / sine];
        return { east: corner.east + along * ahead.east + beside * across.east, north: corner.north + along * ahead.north + beside * across.north };
    });
    // A way that bends at the corner may come nearer than its roadside: such a point is left out.
    return candidates
        .filter((candidate) => distanceToLine(candidate, first.line) >= roadsideOf(first) - 0.5 && distanceToLine(candidate, second.line) >= roadsideOf(second) - 0.5)
        .sort((a, b) => distanceBetween(a, ground.area.centre) - distanceBetween(b, ground.area.centre));
}

/**
 * Near a place: three rings around its point, at one, two and three spacings and a metre more, so that a point written to the metre is still at the spacing;
 * six points more on each ring, starting toward the region's centre. Near a region, as a bay, the rings start from its edge, `beyond` its centre.
 */
export function nearCandidates(ground: Ground, around: Point, beyond = 0): Point[]
{
    const toward = distanceBetween(around, ground.area.centre) === 0 ? 0 : directionTo(around, ground.area.centre);
    return [1, 2, 3].flatMap((ring) => Array.from({ length: 6 * ring }, (_, index) => pointFrom(around, toward + (360 * index) / (6 * ring), beyond + ring * ground.spacing + 1)));
}

/** Where a quarter may go (CIT-3): the circle of the region that holds it, its sister quarters' circles, the waters (a bay, a lake), the ways of water. */
export interface QuarterGround
{
    town: Circle;
    sisters: Circle[];
    waters: Circle[];
    ways: TownWay[];
}

/**
 * A quarter without a hint: its town's centre, then rings around it every tenth of the town's radius, out to where the quarter's circle still fits, each by the
 * 16 points of the compass from north; each a distance and a direction from the centre, as a position is written.
 */
export function quarterRings(town: Circle, radius: number): Point[]
{
    const step = spacingOf(town.radius);
    const rings = Math.floor(Math.max(0, town.radius - radius) / step + 1e-9);
    return [town.centre, ...Array.from({ length: rings }, (_, ring) => compass(town.centre, 0, (ring + 1) * step)).flat()];
}

/** A quarter beside a place or a region: its circle just touching it, by the 16 points of the compass from the one toward the town's centre, alternately. */
export function besideCandidates(town: Circle, around: Circle, radius: number): Point[]
{
    const toward = distanceBetween(around.centre, town.centre) === 0 ? 0 : directionTo(around.centre, town.centre);
    return compass(around.centre, toward, around.radius + radius + 1);
}

/** A quarter a way crosses: its centre on the way's line, by steps of a tenth of the town's radius, from the point nearest `from`, alternately ahead and behind. */
export function acrossCandidates(town: Circle, line: Point[], from: Point): Point[]
{
    const [start, length, step] = [nearestOnLine(from, line)?.along ?? 0, lineLength(line), spacingOf(town.radius)];
    const lengths = [start, ...Array.from({ length: Math.ceil(length / step) }, (_, index) => index + 1).flatMap((ring) => [start + ring * step, start - ring * step])];
    return lengths.filter((metres) => metres >= 0 && metres <= length).flatMap((metres) => pointAtLength(line, metres)?.point ?? []);
}

/**
 * The quarter's point among the candidates (CIT-3): of those whose circle stays in the town and whose centre is out of the water, the first that covers least of
 * its sisters, so the first free one, at the sum of the radii from each; undefined when none stays in the town out of the water.
 */
export function quarterPoint(candidates: Point[], radius: number, ground: QuarterGround): Point | undefined
{
    const room = Math.max(0, ground.town.radius - radius) + 1;
    const fits = (point: Point): boolean =>
        distanceBetween(point, ground.town.centre) <= room
        && ground.waters.every((water) => distanceBetween(point, water.centre) > water.radius)
        && ground.ways.every((way) => way.water === 0 || distanceToLine(point, way.line) > way.water / 2);
    let best: { point: Point; covered: number; } | undefined;

    for (const point of candidates.filter(fits)) {
        const covered = ground.sisters.reduce((sum, sister) => sum + overlapArea({ centre: point, radius }, sister), 0);

        if (best === undefined || covered < best.covered - 1e-6) {
            best = { point, covered };
        }
    }

    return best?.point;
}

/** The area two circles share, in square metres. */
export function overlapArea(first: Circle, second: Circle): number
{
    const [distance, one, other] = [distanceBetween(first.centre, second.centre), first.radius, second.radius];

    if (distance >= one + other) {
        return 0;
    }

    if (distance <= Math.abs(one - other)) {
        return Math.PI * Math.min(one, other) ** 2;
    }

    // Two circular segments, each by its half angle at its own centre.
    const [alpha, beta] = [Math.acos((distance ** 2 + one ** 2 - other ** 2) / (2 * distance * one)), Math.acos((distance ** 2 + other ** 2 - one ** 2) / (2 * distance * other))];
    return one ** 2 * (alpha - Math.sin(2 * alpha) / 2) + other ** 2 * (beta - Math.sin(2 * beta) / 2);
}

/** The 16 points of the compass at a distance from a point, from a direction, alternately clockwise and back. */
function compass(centre: Point, from: number, metres: number): Point[]
{
    const turns = [0, ...Array.from({ length: 7 }, (_, index) => index + 1).flatMap((turn) => [turn, -turn]), 8];
    return turns.map((turn) => pointFrom(centre, from + turn * 22.5, metres));
}
