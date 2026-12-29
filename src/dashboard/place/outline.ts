// A thing that is not its whole box, as a counter in an L or a hedge round a garden: the outline of its own squares, set in from their sides, and the boxes
// they divide into. So nothing is ever drawn on a square the thing does not take. In the map's units; pure, so the tests read it.
import { size } from "./paper.tsx";

/** A box of a thing, in the map's units. */
export interface OutlineBox
{
    x: number;
    y: number;
    w: number;
    h: number;
}

/** Whether squares, given by their top left corners, fill the whole box `w` by `h`. */
export function fillsBox(cells: number[][], w: number, h: number): boolean
{
    return cells.length * size * size >= w * h;
}

/** The outline of squares set in by `inset`, its corners rounded by `rounding`: a loop for each part and each hole, as a path's d. */
export function squaresOutline(cells: number[][], inset: number, rounding = 0): string
{
    return loopsOf(cells).map((loop) => {
        const corners = loop.map(({ x, y, dx, dy }, index) => {
            const before = loop[(index + loop.length - 1) % loop.length];
            // Each side moves inward, to the right of its way round; a corner moves with both its sides.
            return { x: x + (-dy - before.dy) * inset, y: y + (dx + before.dx) * inset, before, after: { dx, dy } };
        });
        return corners.map((corner, index) => {
            const [last, next] = [corners[(index + corners.length - 1) % corners.length], corners[(index + 1) % corners.length]];
            const away = (other: { x: number; y: number; }): number => Math.abs(other.x - corner.x) + Math.abs(other.y - corner.y);
            const r = Math.min(rounding, away(last) / 2, away(next) / 2);
            const { before, after } = corner;
            const start = `${index === 0 ? "M" : "L"}${corner.x - before.dx * r} ${corner.y - before.dy * r}`;
            return r === 0 ? start : `${start}Q${corner.x} ${corner.y} ${corner.x + after.dx * r} ${corner.y + after.dy * r}`;
        }).join("") + "Z";
    }).join("");
}

/** The squares divided into boxes, the largest first, each square in one box alone. */
export function squareBoxes(cells: number[][]): OutlineBox[]
{
    const boxes: OutlineBox[] = [];
    let left = cells;

    while (left.length > 0) {
        const box = largestBox(left);
        boxes.push(box);
        left = left.filter(([x, y]) => x < box.x || x >= box.x + box.w || y < box.y || y >= box.y + box.h);
    }

    return boxes;
}

/** The largest box of whole squares, the first of equals from the top left. */
function largestBox(cells: number[][]): OutlineBox
{
    const taken = new Set(cells.map(([x, y]) => `${x} ${y}`));
    let best: OutlineBox = { x: cells[0][0], y: cells[0][1], w: size, h: size };

    for (const [x, y] of [...cells].sort((one, other) => one[1] - other[1] || one[0] - other[0])) {
        let wide = Infinity;

        for (let h = size; taken.has(`${x} ${y + h - size}`); h += size) {
            let w = 0;

            while (w < wide && taken.has(`${x + w} ${y + h - size}`)) {
                w += size;
            }

            wide = w;

            if (w * h > best.w * best.h) {
                best = { x, y, w, h };
            }
        }
    }

    return best;
}

/** A side of a loop: where it starts and which way it goes, a unit across or down. */
interface Side
{
    x: number;
    y: number;
    dx: number;
    dy: number;
}

/** The sides between the squares and what is not theirs, joined into loops that keep the squares on their right; sides in a line are one. */
function loopsOf(cells: number[][]): Side[][]
{
    const taken = new Set(cells.map(([x, y]) => `${x} ${y}`));
    const open = new Map<string, Side[]>();

    for (const [x, y] of cells) {
        const sides: [number, number, Side][] = [
            [x, y - size, { x, y, dx: 1, dy: 0 }],
            [x + size, y, { x: x + size, y, dx: 0, dy: 1 }],
            [x, y + size, { x: x + size, y: y + size, dx: -1, dy: 0 }],
            [x - size, y, { x, y: y + size, dx: 0, dy: -1 }],
        ];

        for (const [nearX, nearY, side] of sides) {
            if (!taken.has(`${nearX} ${nearY}`)) {
                const at = `${side.x} ${side.y}`;
                open.set(at, [...open.get(at) ?? [], side]);
            }
        }
    }

    const loops: Side[][] = [];

    for (let first = nextSide(open); first !== undefined; first = nextSide(open)) {
        const loop: Side[] = [];

        for (let side: Side | undefined = first; side !== undefined;) {
            const { dx, dy }: Side = side;
            loop.push(side);
            // Where two squares touch by a corner alone, the turn to the right stays on the same one.
            const ahead: Side[] = open.get(`${side.x + dx * size} ${side.y + dy * size}`) ?? [];
            side = ahead.find((one) => one.dx === -dy && one.dy === dx) ?? ahead[0];
            ahead.splice(ahead.indexOf(side), side === undefined ? 0 : 1);
        }

        loops.push(loop.filter((side, index) => {
            const before = loop[(index + loop.length - 1) % loop.length];
            return before.dx !== side.dx || before.dy !== side.dy;
        }));
    }

    return loops;
}

/** A side not yet in a loop, taken from those left. */
function nextSide(open: Map<string, Side[]>): Side | undefined
{
    return [...open.values()].find((sides) => sides.length > 0)?.shift();
}
