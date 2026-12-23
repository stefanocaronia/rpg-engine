// The plane geometry of a town's drawing (CIT-8): polygons in km, counter-clockwise, each corner carrying the alley of the edge that starts at it, `e`, in km.
import type { MapPoint } from "../../data.ts";

/** A corner of a polygon, with the alley along the edge that starts at it: 0 where two blocks join, -1 along a way's corridor, which is no alley. */
export type Corner = MapPoint & { e?: number; };

export type Polygon = Corner[];

/** The signed area of a polygon: above 0 counter-clockwise. */
export function area(polygon: MapPoint[]): number
{
    let sum = 0;

    for (let index = 0; index < polygon.length; index++) {
        const [a, b] = [polygon[index], polygon[(index + 1) % polygon.length]];
        sum += a.x * b.y - b.x * a.y;
    }

    return sum / 2;
}

/** The mean of a polygon's corners. */
export function centroid(polygon: MapPoint[]): MapPoint
{
    const sum = polygon.reduce((total, point) => ({ x: total.x + point.x, y: total.y + point.y }), { x: 0, y: 0 });
    return { x: sum.x / polygon.length, y: sum.y / polygon.length };
}

/** A convex polygon clipped to the half-plane n·p ≤ c; the new edge gets the alley `tag`. */
export function clip(polygon: Polygon, n: MapPoint, c: number, tag: number): Polygon
{
    const out: Polygon = [];

    for (let index = 0; index < polygon.length; index++) {
        const [p, q] = [polygon[index], polygon[(index + 1) % polygon.length]];
        const [dp, dq] = [n.x * p.x + n.y * p.y - c, n.x * q.x + n.y * q.y - c];
        const cross = (): MapPoint => ({ x: p.x + (q.x - p.x) * dp / (dp - dq), y: p.y + (q.y - p.y) * dp / (dp - dq) });

        if (dp <= 0) {
            out.push(p);

            if (dq > 0) {
                out.push({ ...cross(), e: tag });
            }
        } else if (dq <= 0) {
            out.push({ ...cross(), e: p.e });
        }
    }

    return out.length >= 3 ? out : [];
}

/** A convex polygon clipped to another convex one, counter-clockwise; the new edges get `tag`. */
export function clipTo(polygon: Polygon, frame: MapPoint[], tag: number): Polygon
{
    let result = polygon;

    for (let index = 0; index < frame.length && result.length > 0; index++) {
        const [a, b] = [frame[index], frame[(index + 1) % frame.length]];
        const n = { x: b.y - a.y, y: -(b.x - a.x) };
        result = clip(result, n, n.x * a.x + n.y * a.y, tag);
    }

    return result;
}

/** A convex polygon with each edge moved inward by its alley, at most `cap` km; none when it folds or is too small to keep. */
export function inset(polygon: Polygon, cap: number): MapPoint[]
{
    const clean = polygon.filter((point, index) => distance(point, polygon[(index + 1) % polygon.length]) > 1e-6);

    if (clean.length < 3) {
        return [];
    }

    const lines = clean.map((p, index) => {
        const q = clean[(index + 1) % clean.length];
        const length = distance(p, q);
        const n = { x: -(q.y - p.y) / length, y: (q.x - p.x) / length };
        return { n, c: n.x * p.x + n.y * p.y + Math.min(cap, Math.max(0, p.e ?? 0)), along: { x: (q.x - p.x) / length, y: (q.y - p.y) / length } };
    });
    const out = lines.map((line, index) => {
        const before = lines[(index - 1 + lines.length) % lines.length];
        const det = before.n.x * line.n.y - before.n.y * line.n.x;
        const moved = Math.min(cap, Math.max(0, clean[index].e ?? 0));
        return Math.abs(det) < 1e-9
            ? { x: clean[index].x + line.n.x * moved, y: clean[index].y + line.n.y * moved }
            : { x: (before.c * line.n.y - line.c * before.n.y) / det, y: (line.c * before.n.x - before.c * line.n.x) / det };
    });

    // An edge that turned round means the polygon folded: too small for its alleys.
    for (let index = 0; index < out.length; index++) {
        const [p, q] = [out[index], out[(index + 1) % out.length]];

        if ((q.x - p.x) * lines[index].along.x + (q.y - p.y) * lines[index].along.y <= 0) {
            return [];
        }
    }

    return area(out) > 0.00002 ? out : [];
}

/** Whether two convex polygons overlap, by their separating axes. */
export function overlaps(first: MapPoint[], second: MapPoint[]): boolean
{
    for (const polygon of [first, second]) {
        for (let index = 0; index < polygon.length; index++) {
            const [a, b] = [polygon[index], polygon[(index + 1) % polygon.length]];
            const n = { x: b.y - a.y, y: -(b.x - a.x) };
            const range = (shape: MapPoint[]): [number, number] => shape.reduce<[number, number]>(([low, high], point) => [Math.min(low, n.x * point.x + n.y * point.y), Math.max(high, n.x * point.x + n.y * point.y)], [Infinity, -Infinity]);
            const [one, two] = [range(first), range(second)];

            if (one[1] < two[0] || two[1] < one[0]) {
                return false;
            }
        }
    }

    return true;
}

/** Whether a point is inside a polygon, convex or not. */
export function inside(point: MapPoint, polygon: MapPoint[]): boolean
{
    let within = false;

    for (let index = 0, before = polygon.length - 1; index < polygon.length; before = index++) {
        const [a, b] = [polygon[index], polygon[before]];

        if (a.y > point.y !== b.y > point.y && point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) {
            within = !within;
        }
    }

    return within;
}

/** How far a point is from a segment. */
export function toSegment(point: MapPoint, from: MapPoint, to: MapPoint): number
{
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    const share = Math.max(0, Math.min(1, ((point.x - from.x) * dx + (point.y - from.y) * dy) / (dx * dx + dy * dy || 1)));
    return Math.hypot(point.x - from.x - share * dx, point.y - from.y - share * dy);
}

/** A circle as a polygon of `steps` corners, counter-clockwise. */
export function circle(centre: MapPoint, radius: number, steps: number): MapPoint[]
{
    return Array.from({ length: steps }, (_, index) => ({ x: centre.x + radius * Math.cos(index / steps * Math.PI * 2), y: centre.y + radius * Math.sin(index / steps * Math.PI * 2) }));
}

export function distance(first: MapPoint, second: MapPoint): number
{
    return Math.hypot(first.x - second.x, first.y - second.y);
}

/** How long a line is, along its points. */
export function lengthOf(line: MapPoint[]): number
{
    return line.reduce((sum, point, index) => (index === 0 ? 0 : sum + distance(point, line[index - 1])), 0);
}

/** The middle of some points: the mean of them. */
export function middleOf(points: MapPoint[]): MapPoint
{
    return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
}
