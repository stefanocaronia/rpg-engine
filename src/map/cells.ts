// The cells of sister regions (CIT-8), as for regions (POS-6): where two overlap, a point is the smaller one's; of two alike, the same to the metre, the one whose
// centre is nearer. A cell is its circle cut to its container's and, against a sister alike, to its side of the line between their centres; what no sister covers
// is the container's. A sister changes only the owners of the points in its circle.
import type { Point } from "./geometry.ts";

/** A circle of the map, as a region: its centre and its radius, in metres. */
export interface Circle
{
    centre: Point;
    radius: number;
}

// The sides of the polygon a circle is cut to: enough for a town's edge.
const circleSides = 48;

/**
 * The index of the sister a point belongs to (CIT-8): of those whose circle holds it, the smallest; of those alike, the one whose centre is nearest, then the
 * first. Undefined when none holds it.
 */
export function cellOwner(point: Point, sisters: Circle[]): number | undefined
{
    const holding = sisters.flatMap((sister, index) => (distanceSquared(point, sister.centre) <= sister.radius ** 2 ? [index] : []));
    return holding.reduce<number | undefined>((owner, index) => (owner === undefined || comesFirst(point, sisters[index], sisters[owner]) ? index : owner), undefined);
}

/** Whether the radii of two circles are alike (CIT-8): the same to the metre. */
export function isAlike(first: Circle, second: Circle): boolean
{
    // Never "within a metre": 598, 599 and 600 m would be alike two by two but not all three, and a point would go to a sister whose cell has lost it.
    return Math.round(first.radius) === Math.round(second.radius);
}

/**
 * The cell of one sister, by its index (CIT-8): its circle, drawn with 48 sides, cut by the container's circle and, against each sister alike that it overlaps,
 * to its side of the line halfway between their centres; a convex polygon, its corners counter-clockwise; empty when the sister keeps nothing. A smaller sister
 * inside it does not cut it: its points are the smaller one's all the same.
 */
export function cellOf(index: number, sisters: Circle[], container: Circle): Point[]
{
    const own = sisters[index];
    let polygon = circlePolygon(own);

    for (const [other, sister] of sisters.entries()) {
        if (other === index || !isAlike(own, sister)) {
            continue;
        }

        // Nearer its own centre: 2p·(cj − ci) ≤ |cj|² − |ci|². Two alike with one centre: the first has it all.
        const normal = { east: 2 * (sister.centre.east - own.centre.east), north: 2 * (sister.centre.north - own.centre.north) };
        const limit = squared(sister.centre) - squared(own.centre);
        polygon = normal.east === 0 && normal.north === 0 ? (other > index ? polygon : []) : clip(polygon, normal, limit);
    }

    return cutTo(polygon, circlePolygon(container));
}

/** A circle as the polygon of 48 sides drawn in it, its corners counter-clockwise from east. */
export function circlePolygon(circle: Circle): Point[]
{
    return Array.from({ length: circleSides }, (_, index) => {
        const angle = (2 * Math.PI * index) / circleSides;
        return { east: circle.centre.east + circle.radius * Math.cos(angle), north: circle.centre.north + circle.radius * Math.sin(angle) };
    });
}

/** Whether a point is inside a convex polygon with its corners counter-clockwise, its border included, to the millimetre. */
export function insidePolygon(point: Point, polygon: Point[]): boolean
{
    return polygon.length >= 3 && polygon.every((corner, index) => {
        const next = polygon[(index + 1) % polygon.length];
        const length = Math.hypot(next.east - corner.east, next.north - corner.north);
        return length === 0 || ((next.east - corner.east) * (point.north - corner.north) - (next.north - corner.north) * (point.east - corner.east)) / length >= -0.001;
    });
}

/** The area of a polygon, in square metres. */
export function polygonArea(polygon: Point[]): number
{
    return Math.abs(polygon.reduce((sum, corner, index) => {
        const next = polygon[(index + 1) % polygon.length];
        return sum + corner.east * next.north - next.east * corner.north;
    }, 0)) / 2;
}

/** Whether a sister that holds a point comes before another for it (CIT-8): the smaller; of two alike, the one whose centre is nearer. */
function comesFirst(point: Point, sister: Circle, other: Circle): boolean
{
    return isAlike(sister, other) ? distanceSquared(point, sister.centre) < distanceSquared(point, other.centre) : sister.radius < other.radius;
}

function distanceSquared(first: Point, second: Point): number
{
    return (first.east - second.east) ** 2 + (first.north - second.north) ** 2;
}

function squared(point: Point): number
{
    return point.east ** 2 + point.north ** 2;
}

/** A convex polygon cut to another, its corners counter-clockwise: to the inner side of each of its sides. */
function cutTo(polygon: Point[], container: Point[]): Point[]
{
    return container.reduce((cut, corner, index) => {
        const next = container[(index + 1) % container.length];
        // The left of the side from corner to next: (n.north − c.north)·p.east − (n.east − c.east)·p.north ≤ the same of the corner.
        const normal = { east: next.north - corner.north, north: -(next.east - corner.east) };
        return cut.length === 0 ? cut : clip(cut, normal, normal.east * corner.east + normal.north * corner.north);
    }, polygon);
}

/** A convex polygon cut to the half-plane normal · p ≤ limit (Sutherland–Hodgman). */
function clip(polygon: Point[], normal: Point, limit: number): Point[]
{
    // How far a point is past the line, in metres; within a micrometre it is on it, so that a corner of the circle on a border is not doubled.
    const length = Math.hypot(normal.east, normal.north);

    const side = (point: Point): number => {
        const past = (normal.east * point.east + normal.north * point.north - limit) / length;
        return Math.abs(past) < 1e-6 ? 0 : past;
    };

    return polygon.flatMap((corner, index) => {
        const next = polygon[(index + 1) % polygon.length];
        const [here, there] = [side(corner), side(next)];
        const kept = here <= 0 ? [corner] : [];
        // Where the side between them crosses the line, when one corner is in and the other out; a corner on the line is kept as it is.
        const share = here / (here - there);
        return (here < 0 && there > 0) || (here > 0 && there < 0) ? [...kept, { east: corner.east + (next.east - corner.east) * share, north: corner.north + (next.north - corner.north) * share }] : kept;
    });
}
