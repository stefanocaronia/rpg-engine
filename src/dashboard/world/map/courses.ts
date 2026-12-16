// The ways as drawn by hand (D-318): each road's course wandering through its points, seeded by its name, round the lakes and the seas, with its tails
// into the fog; the trail along them. What looks random is seeded, so the map is the same at every drawing.
import type { MapPoint, WorldMap } from "../../data.ts";
import { geographyOf, hexCentre, hexKm, type PaintedWater, roundWater } from "./geography.ts";
import { type Area, isBuilt, mapLayout } from "./layout.ts";

/**
 * A way as drawn by hand (D-318): its course wandering through every point of the road, in km, the place of each point in the course, and the tails that
 * fade into the fog beyond the known ends, in the direction the road goes on.
 */
export interface WayShape
{
    name: string;
    kind: string;
    course: MapPoint[];
    stops: number[];
    /** Between which stops its name may run: a street's places and ends alone, as a real street's line comes with all its bends (CIT-12). */
    nameStops: number[];
    tails: { from: "before" | "after"; course: MapPoint[]; }[];
}

/** How a kind of way wanders off the straight line: at most a share of the stretch, and so many km; and how long its bends are, in km. */
interface Wander
{
    share: number;
    most: number;
    bend: number;
}

// How each kind of way wanders.
const wander: Record<string, Wander> = {
    river: { share: 0.09, most: 1.6, bend: 7 },
    road: { share: 0.05, most: 0.9, bend: 7 },
    path: { share: 0.1, most: 1.3, bend: 2.6 },
    trail: { share: 0.06, most: 0.8, bend: 4 },
    other: { share: 0.03, most: 0.8, bend: 9 },
};

// How far past a lake's or a sea's hexes a road or a path goes round it, in km.
const shore = 0.8;

// How far at least a river and a way between the same two places keep off the line between them, each on its side, in km.
const bank = 0.3;

// How far a way's tail goes into the fog, in km: a hex and a half.
const tailKm = 9;

// The width of water in a town, in metres, as the engine's (map/placing.ts), which a test checks: a place set on its bank stays out of it on the map too.
export const waterWidths: Record<string, number> = { river: 30, canal: 14 };

// The kinds of a town's ways (CIT-4), the engine's streetKinds: they go straight through their stops.
export const streetKinds = ["avenue", "street", "alley", "canal", "stairs"];

/** A line cut where it has gone `km` along: the tail of a way at a zoom. */
export function cutLine(points: MapPoint[], km: number): MapPoint[]
{
    const out = points.slice(0, 1);
    let left = km;

    for (let index = 1; index < points.length && left > 0; index++) {
        const [from, to] = [points[index - 1], points[index]];
        const length = Math.hypot(to.x - from.x, to.y - from.y);

        // A hair past the end is the end: a tail as long as its cut is drawn as it was.
        if (length <= left + 1e-9) {
            out.push(to);
        } else {
            out.push({ x: from.x + (to.x - from.x) * left / length, y: from.y + (to.y - from.y) * left / length });
        }

        left -= length;
    }

    return out;
}

/** The ways as drawn by hand: each road's course wandering through its points, seeded by its name, and its tails into the fog beyond its known ends. */
export function wayShapes(map: WorldMap): WayShape[]
{
    const water = waterOf(map);
    const banks = sharedStretches(map.roads);
    // A town's ways go straight through their stops, and so do a river and a canal inside a town (CIT-8): a place set on them stays beside them.
    const towns = map.places.filter((place): place is Area => isBuilt(place) && place.x !== undefined && place.y !== undefined);
    const inTown = (point: MapPoint): boolean => towns.some((town) => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius + 0.001);
    return map.roads.map((road) => {
        // A river may run into a lake and out of it; a road or a path goes round it. Between two places a river and a way share, each keeps to its bank.
        const around = road.kind === "river" ? [] : water;
        const side = (from: MapPoint, to: MapPoint): number => banks.has(stretchKey(from, to)) ? (road.kind === "river" ? 1 : -1) * (pointKey(from) < pointKey(to) ? 1 : -1) : 0;
        const straight = (from: MapPoint, to: MapPoint): boolean => streetKinds.includes(road.kind) || (inTown(from) && inTown(to));
        const { course, stops } = meander(road.points, road.kind, road.name, around, side, straight);

        const tail = (end: MapPoint | undefined, toward: MapPoint | undefined, from: "before" | "after"): WayShape["tails"] => {
            const length = end === undefined || toward === undefined ? 0 : Math.hypot(toward.x - end.x, toward.y - end.y);

            if (end === undefined || toward === undefined || length === 0) {
                return [];
            }

            const far = { x: end.x + (toward.x - end.x) / length * tailKm, y: end.y + (toward.y - end.y) / length * tailKm };
            return [{ from, course: meander([end, far], road.kind, `${road.name} ${from}`, around, undefined, straight).course }];
        };

        const last = road.points.length - 1;
        const nameStops = streetKinds.includes(road.kind) ? stops.filter((_, index) => index === 0 || index === last || road.points[index].name !== undefined) : stops;
        return { name: road.name, kind: road.kind, course, stops, nameStops, tails: [...tail(road.points[0], road.before, "before"), ...tail(road.points.at(-1), road.after, "after")] };
    });
}

/**
 * A line drawn by hand through its points, in km: each stretch wanders off the straight line and back, as a kind of way does, the same at every drawing for
 * the same seed; one that would cross a lake or a sea of `around` goes round it, and one that `sideOf` gives a side, 1 or -1, keeps to that side of its line.
 * Returns the course and the place of each point in it.
 */
export function meander(
    points: MapPoint[],
    kind: string,
    seed: string,
    around: (Water | PaintedWater)[] = [],
    sideOf = (from: MapPoint, to: MapPoint): number => 0,
    straight = (from: MapPoint, to: MapPoint): boolean => false,
): {
    course: MapPoint[];
    stops: number[];
}
{
    const random = seeded(seed);
    const style = wander[kind] ?? wander.other;
    const course: MapPoint[] = [];
    const stops: number[] = [];

    for (const [index, point] of points.entries()) {
        const from = points[index - 1];

        if (from !== undefined && !straight(from, point)) {
            course.push(...stretch(from, point, around, style, random, sideOf(from, point)));
        }

        course.push(point);
        stops.push(course.length - 1);
    }

    return { course, stops };
}

/** A lake or a sea of the map, in km: its circle, and how far from its centre a way keeps when it can, past the hexes it is drawn with at the nearest. */
export interface Water
{
    x: number;
    y: number;
    radius: number;
    reach: number;
}

/** The lakes and the seas of a map: its regions whose biome is water, by their circle, and the water they paint, by its hexes (D-637). */
export function waterOf(map: WorldMap): (Water | PaintedWater)[]
{
    const layout = mapLayout(map);
    const wet = geographyOf(layout.regions, layout.towns).paintedWater();
    return [...circleWaters(map), ...(wet.size === 0 ? [] : [{ wet, towns: layout.towns }])];
}

/** The lakes and the seas of a map by their circle. */
function circleWaters(map: WorldMap): Water[]
{
    const hexRadius = hexKm / Math.sqrt(3);
    return map.places.flatMap((place) => {
        if (place.biome !== "water" || place.radius === undefined || place.x === undefined || place.y === undefined) {
            return [];
        }

        // The water as drawn: the hexes whose centre is in its circle, whose corners reach past it.
        const [x, y, radius] = [place.x, place.y, place.radius];
        const [firstColumn, lastColumn] = [Math.floor((x - radius) / (hexRadius * 1.5)), Math.ceil((x + radius) / (hexRadius * 1.5))];
        const [firstRow, lastRow] = [Math.floor((y - radius) / hexKm) - 1, Math.ceil((y + radius) / hexKm)];
        let reach = radius;

        for (let column = firstColumn; column <= lastColumn; column++) {
            for (let row = firstRow; row <= lastRow; row++) {
                const centre = hexCentre(column, row, hexKm);
                const distance = Math.hypot(centre.x - x, centre.y - y);

                if (distance <= radius) {
                    reach = Math.max(reach, distance + hexRadius);
                }
            }
        }

        return [{ x, y, radius, reach: reach + shore }];
    });
}

/**
 * The trail as drawn: in a real city, along the walk the engine found on its streets (CIT-12); else along a way between two of its points where it went by
 * one, else wandering a little, as one walks in the open, round the water.
 */
export function trailCourse(trail: WorldMap["trail"], ways: WayShape[], around: (Water | PaintedWater)[] = []): MapPoint[]
{
    const same = (first: MapPoint, second: MapPoint): boolean => Math.abs(first.x - second.x) < 0.02 && Math.abs(first.y - second.y) < 0.02;
    return trail.flatMap((point, index) => {
        const before = trail[index - 1];

        if (before === undefined) {
            return [point];
        }

        // The engine's walk already takes the ways written as pages: the map draws the street that route and move tell.
        if (point.via !== undefined) {
            return [...point.via, point];
        }

        for (const way of ways) {
            const [from, to] = [way.stops.find((stop) => same(way.course[stop], before)), way.stops.find((stop) => same(way.course[stop], point))];

            if (from !== undefined && to !== undefined) {
                return from < to ? way.course.slice(from + 1, to + 1) : way.course.slice(to, from).reverse();
            }
        }

        // A stretch walked there and back is one course, the same wandering from either end.
        const [first, second] = [before, point].sort((one, other) => one.x - other.x || one.y - other.y);
        const course = meander([first, second], "trail", `${first.x} ${first.y} ${second.x} ${second.y}`, around).course;
        return (first === before ? course : [...course].reverse()).slice(1);
    });
}

/**
 * The points a stretch is drawn through between its ends, them left out: wandering off the straight line and back, on either side or on the one given, and
 * round the water it would cross.
 */
function stretch(from: MapPoint, to: MapPoint, around: (Water | PaintedWater)[], style: Wander, random: () => number, side: number): MapPoint[]
{
    for (const water of around) {
        if ("wet" in water) {
            const through = roundWater(from, to, water);

            if (through.length > 0) {
                const rest = around.filter((other) => other !== water);
                const stops = [from, ...through, to];
                return stops.slice(1).flatMap((stop, index) => [...stretch(stops[index], stop, rest, style, random, side), ...(index < through.length ? [stop] : [])]);
            }

            continue;
        }

        const arc = shoreArc(from, to, water, style, random);

        if (arc.length > 0) {
            const rest = around.filter((other) => other !== water);
            return [...stretch(from, arc[0], rest, style, random, side), ...arc, ...stretch(arc[arc.length - 1], to, rest, style, random, side)];
        }
    }

    const length = Math.hypot(to.x - from.x, to.y - from.y);

    if (length === 0) {
        return [];
    }

    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const steps = stepsAlong(length);
    const offset = swing(length, style, random, side);
    return Array.from({ length: steps - 1 }, (_, index) => {
        const share = (index + 1) / steps;
        return { x: from.x + dx * share - dy / length * offset(share), y: from.y + dy * share + dx / length * offset(share) };
    });
}

/**
 * The way round a lake or a sea a stretch would cross, the short way: from where the line from its start touches the water's reach, along it, to where the
 * line to its end leaves it, wandering only outward; from a place on the shore it starts at the place and swings out. None when the stretch does not cross
 * it, or starts or ends on the water, as at a port.
 */
function shoreArc(from: MapPoint, to: MapPoint, water: Water, style: Wander, random: () => number): MapPoint[]
{
    const [fromDistance, toDistance] = [from, to].map((point) => Math.hypot(point.x - water.x, point.y - water.y));
    const [fromAngle, toAngle] = [from, to].map((point) => Math.atan2(point.y - water.y, point.x - water.x));
    // How near the water the way starts and ends its turn round it, and how far round from each end the line touches it there.
    const [fromRadius, toRadius] = [fromDistance, toDistance].map((distance) => Math.min(water.reach, Math.max(water.radius, distance - 0.05)));
    const [fromTouch, toTouch] = [Math.acos(fromRadius / fromDistance), Math.acos(toRadius / toDistance)];
    const total = Math.atan2(Math.sin(toAngle - fromAngle), Math.cos(toAngle - fromAngle));

    if (Math.min(fromDistance, toDistance) <= water.radius || Math.abs(total) <= fromTouch + toTouch) {
        return [];
    }

    const sign = Math.sign(total);
    const sweep = total - sign * (fromTouch + toTouch);
    const length = Math.abs(sweep) * Math.max(fromRadius, toRadius);
    // From a place on the shore the way swings out to the reach, as little as a short way allows.
    const top = Math.min(water.reach, Math.max(fromRadius, toRadius) + length / 4);
    const steps = stepsAlong(length);
    const offset = swing(length, style, random, 1);
    return Array.from({ length: steps + 1 }, (_, index) => {
        const at = index / steps;
        const angle = fromAngle + sign * fromTouch + sweep * at;
        const radius = top - (top - fromRadius) * (1 - at) ** 4 - (top - toRadius) * at ** 4 + offset(at);
        return { x: water.x + radius * Math.cos(angle), y: water.y + radius * Math.sin(angle) };
    });
}

/**
 * How far off its line a stretch of a way wanders at each share of it, in km, to its left: either side, or only on the side given, 1 for the left and -1 for
 * the right, and then at least a bank off it.
 */
function swing(length: number, style: Wander, random: () => number, side = 0): (share: number) => number
{
    const amplitude = Math.min(style.most, length * style.share);
    const bends = Math.max(0.6, length / style.bend);
    const least = Math.min(bank, length * 0.08);
    const [first, second, weight] = [random() * Math.PI * 2, random() * Math.PI * 2, 0.25 + random() * 0.3];

    return (share) => {
        const wave = Math.sin(2 * Math.PI * bends * share + first) * (1 - weight) + Math.sin(2 * Math.PI * bends * 2.3 * share + second) * weight;
        return Math.sin(Math.PI * share) * (side === 0 ? amplitude * wave : side * (least + amplitude * (1 + wave) / 2));
    };
}

/** The stretches between two places that a river shares with a road or a path, by their stretchKey. */
function sharedStretches(roads: WorldMap["roads"]): Set<string>
{
    const keys = (rivers: boolean): string[] => roads.filter((road) => (road.kind === "river") === rivers).flatMap((road) => road.points.slice(1).map((point, index) => stretchKey(road.points[index], point)));
    const river = new Set(keys(true));
    return new Set(keys(false).filter((key) => river.has(key)));
}

/** A stretch between two points, the same both ways. */
function stretchKey(from: MapPoint, to: MapPoint): string
{
    return [pointKey(from), pointKey(to)].sort().join(" ");
}

function pointKey(point: MapPoint): string
{
    return `${point.x.toFixed(3)},${point.y.toFixed(3)}`;
}

/** In how many steps a line of this length is drawn: one each 250 m, from 2 to 160. */
function stepsAlong(length: number): number
{
    return Math.max(2, Math.min(160, Math.ceil(length / 0.25)));
}

/** Numbers that look random, the same for the same seed: mulberry32 over a hash of the seed. */
export function seeded(seed: string): () => number
{
    let state = [...seed].reduce((hash, character) => Math.imul(hash ^ character.charCodeAt(0), 16777619), 2166136261) >>> 0;

    return () => {
        state = (state + 0x6d2b79f5) >>> 0;
        let value = state;
        value = Math.imul(value ^ (value >>> 15), value | 1);
        value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
        return ((value ^ (value >>> 14)) >>> 0) / 4294967296;
    };
}
