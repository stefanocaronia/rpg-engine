// The map of the place where the party is (GRD-6, D-323, D-325): what the page works out to draw it, from the squares view gives.
import type { ShownGrid } from "../data.ts";

/** A square of the grid, from the top left. */
export interface Square
{
    column: number;
    row: number;
}

/** A thing of the legend's squares joined where they touch, with the box around them. */
export interface Piece
{
    squares: Square[];
    left: number;
    top: number;
    right: number;
    bottom: number;
}

/** A side of a square of the floor that faces a wall or the outside, in pixels: whether it is a door's side toward the outside, and whether rock lies past it. */
export interface Edge
{
    x1: number;
    y1: number;
    x2: number;
    y2: number;
    gap: boolean;
    rock: boolean;
}

/** Every kind the map draws its own way (D-325): the engine's list of squareKinds, which a test holds to it. */
export const drawnKinds = [
    "wall",
    "rock",
    "floor",
    "ground",
    "road",
    "sidewalk",
    "asphalt",
    "crossing",
    "door",
    "open-door",
    "secret-door",
    "opening",
    "window",
    "low-wall",
    "hedge",
    "fence",
    "stairs",
    "ladder",
    "trapdoor",
    "pit",
    "cliff",
    "bridge",
    "shallow-water",
    "deep-water",
    "mud",
    "rubble",
    "brush",
    "tree",
    "rocks",
    "pillar",
    "statue",
    "fire",
    "hearth",
    "well",
    "fountain",
    "table",
    "seat",
    "counter",
    "bed",
    "shelf",
    "barrel",
    "crate",
    "altar",
    "machine",
    "vehicle",
    "car",
    "tent",
    "stall",
    "lamp",
    "post",
    "grate",
    "building",
    "hazard",
    "mark",
];

/** The kinds drawn on their own squares under the things, as ground: water, rubble, mud, brush, open ground, a road, a street's sidewalk, asphalt and crossing. */
export const groundKinds = ["shallow-water", "deep-water", "rubble", "mud", "brush", "ground", "road", "sidewalk", "asphalt", "crossing"];

/** A floor the legend names where the place's ground is another, as a roof over a street or a deck on the grass (GRD-2): a ground drawn of its own. */
export const laidFloor = "laid-floor";

/** The kinds drawn one a square, as a row of trees is trees and not a blob (D-325); the others as one thing over the squares that touch. */
const squareDrawnKinds = ["tree", "rocks", "pillar", "seat", "barrel", "crate", "hazard", "ladder", "trapdoor", "lamp", "post", "grate"];

/** The kinds one cannot see past nor stand on, which the floor's outline goes round. */
const solidKinds = ["wall", "rock", "outside", "window"];

/** The ways through a wall or a fence. */
const doorKinds = ["door", "open-door", "secret-door", "opening"];

/** The kinds drawn as a line along their squares, which a gate lies along and no kerb faces. */
const lineKinds = ["fence", "hedge", "low-wall"];

/** A drawing of a thing with a footprint, in squares from the map's top left: its box, which may fall between squares. */
export interface Tile
{
    left: number;
    top: number;
    width: number;
    height: number;
}

/** The square a name such as C4 says, from A1 at the top left, AA after Z; none for anything else. */
export function squareOf(name: string): Square | undefined
{
    const match = /^([A-Z]+)(\d+)$/.exec(name.trim().toUpperCase());
    return match === null ? undefined : { column: [...match[1]].reduce((total, letter) => total * 26 + letter.charCodeAt(0) - 64, 0) - 1, row: Number(match[2]) - 1 };
}

/** A column's letters, as the map's edge writes them: A, B… Z, AA. */
export function columnName(column: number): string
{
    let letters = "";

    for (let number = column + 1; number > 0; number = Math.floor((number - 1) / 26)) {
        letters = String.fromCharCode(65 + ((number - 1) % 26)) + letters;
    }

    return letters;
}

/** A square's name, as the player says it: C4. */
export function squareName(square: Square): string
{
    return `${columnName(square.column)}${square.row + 1}`;
}

/** The symbol at a square; a space outside the grid. */
export function symbolAt(map: ShownGrid, square: Square): string
{
    return map.lines[square.row]?.[square.column] ?? " ";
}

/** What a square stands as: its symbol's kind in the legend, a game's own as the engine's thing it is like (GRD-7), outside for a space, thing for a symbol the legend does not give. */
export function kindAt(map: ShownGrid, square: Square): string
{
    const symbol = symbolAt(map, square);
    const feature = map.legend.find((one) => one.symbol === symbol);
    return symbol === " " ? "outside" : feature === undefined ? "thing" : standsAs(feature);
}

/** The engine's kind a thing of the legend stands on the squares as, and is drawn as where a game's drawing of it fails: its like, for a game's own (GRD-7). */
export function standsAs(feature: { kind: string; like?: string; }): string
{
    return feature.like ?? feature.kind;
}

/**
 * What a symbol of the legend lays on its squares as ground: its kind, and for a floor "floor" where the map's own ground is one or is what `.` stands for,
 * which needs no drawing, else a laid floor (GRD-2); none for what is no ground.
 */
export function groundOf(map: ShownGrid, feature: { symbol: string; kind: string; like?: string; }): string | undefined
{
    const kind = standsAs(feature);

    if (kind === "floor") {
        return map.ground === "floor" || feature.symbol === "." ? "floor" : laidFloor;
    }

    return groundKinds.includes(kind) ? kind : undefined;
}

/** The ground a square is, as groundOf tells it; none where a thing, a wall or a door stands. */
export function groundAt(map: ShownGrid, square: Square): string | undefined
{
    const feature = map.legend.find((one) => one.symbol === symbolAt(map, square));
    return feature === undefined ? undefined : groundOf(map, feature);
}

/** Whether a square is a wall, rock, a window or outside: what the floor's outline goes round. */
export function isSolid(map: ShownGrid, square: Square): boolean
{
    return solidKinds.includes(kindAt(map, square));
}

/** Whether one can stand on a square (GRD-3): inside the map, on what the legend names, neither a wall nor what blocks. */
export function isStandable(map: ShownGrid, square: Square): boolean
{
    const symbol = symbolAt(map, square);
    const feature = map.legend.find((one) => one.symbol === symbol);
    return symbol !== " " && feature !== undefined && feature.blocks !== true;
}

/** Whether the map has walls or rock: a building or a cave, which ends at its walls; without, an open map, which fades into the paper. */
export function isWalled(map: ShownGrid): boolean
{
    return map.lines.some((line) => [...line].some((symbol) => ["wall", "rock"].includes(map.legend.find((feature) => feature.symbol === symbol)?.kind ?? "")));
}

/** Whether ground other than a door reaches the outside, as open land round a hut: the map does not end at walls there, and fades into the paper. */
export function isOpenAtEdge(map: ShownGrid): boolean
{
    const rockLike = map.legend.find((feature) => feature.symbol === "#")?.kind === "rock";
    const squares = Array.from({ length: map.rows }, (_, row) => Array.from({ length: map.columns }, (_, column) => ({ column, row }))).flat();
    const sides = [[0, -1], [1, 0], [0, 1], [-1, 0]];
    return !rockLike && squares.some((square) => !isSolid(map, square) && !isDoor(map, square) && sides.some(([dc, dr]) => kindAt(map, { column: square.column + dc, row: square.row + dr }) === "outside"));
}

/** The pieces of a thing of the legend: its squares joined where they touch, each with the box around them; one a square for the kinds drawn so. */
export function piecesOf(map: ShownGrid, symbol: string, kind: string): Piece[]
{
    const seen = new Set<string>();
    const pieces: Piece[] = [];
    const single = squareDrawnKinds.includes(kind);

    for (let row = 0; row < map.rows; row++) {
        for (let column = 0; column < map.columns; column++) {
            if (symbolAt(map, { column, row }) !== symbol || seen.has(`${column},${row}`)) {
                continue;
            }

            const squares: Square[] = [];
            const open: Square[] = [{ column, row }];
            seen.add(`${column},${row}`);

            while (open.length > 0) {
                const next = open.pop() as Square;
                squares.push(next);

                for (const [dc, dr] of single ? [] : [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const near = { column: next.column + dc, row: next.row + dr };

                    if (symbolAt(map, near) === symbol && !seen.has(`${near.column},${near.row}`)) {
                        seen.add(`${near.column},${near.row}`);
                        open.push(near);
                    }
                }
            }

            const columns = squares.map((square) => square.column);
            const rows = squares.map((square) => square.row);
            pieces.push({ squares, left: Math.min(...columns), top: Math.min(...rows), right: Math.max(...columns) + 1, bottom: Math.max(...rows) + 1 });
        }
    }

    return pieces;
}

/** The floor's outline as loops of the sides that face a wall, rock or the outside, each side going round the floor the same way. */
export function floorLoops(map: ShownGrid, X: (column: number) => number, Y: (row: number) => number): Edge[][]
{
    const rockLike = map.legend.find((feature) => feature.symbol === "#")?.kind === "rock";
    const edges: Edge[] = [];

    for (let row = 0; row < map.rows; row++) {
        for (let column = 0; column < map.columns; column++) {
            if (isSolid(map, { column, row })) {
                continue;
            }

            for (const [dc, dr, x1, y1, x2, y2] of [[0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 1, 1, 0, 1], [-1, 0, 0, 1, 0, 0]] as const) {
                const near = { column: column + dc, row: row + dr };

                if (isSolid(map, near)) {
                    const beyond = kindAt(map, near);
                    const rock = beyond === "rock" || (beyond === "outside" && rockLike);
                    edges.push({
                        x1: X(column + x1),
                        y1: Y(row + y1),
                        x2: X(column + x2),
                        y2: Y(row + y2),
                        // A door's sides along the wall are the wall's ends, drawn; its side toward the outside is left open, as the way goes on there; and so is
                        // ground that reaches the outside, as a clearing round a hut: the map ends there, with no wall (T-390).
                        gap: beyond === "outside" && (isDoor(map, { column, row }) || !rock),
                        rock,
                    });
                }
            }
        }
    }

    const loops: Edge[][] = [];
    const unused = new Set(edges);

    while (unused.size > 0) {
        const first = unused.values().next().value as Edge;
        const loop = [first];
        unused.delete(first);
        let last = first;

        for (;;) {
            const next = [...unused].find((edge) => edge.x1 === last.x2 && edge.y1 === last.y2);

            if (next === undefined) {
                break;
            }

            loop.push(next);
            unused.delete(next);
            last = next;
        }

        loops.push(loop);
    }

    return loops;
}

/**
 * A loop of the floor's outline as a path: rounded at the corners where rock lies on both sides, as a cave's, at most half a square; with gaps, the doors'
 * sides toward the outside left out and the loop left open, as the ink draws it; without, closed, as the floor's fill.
 */
export function tracedLoop(loop: Edge[], withGaps: boolean, rounding: number): string
{
    const turns = (first: Edge, second: Edge): boolean => Math.sign(first.x2 - first.x1) !== Math.sign(second.x2 - second.x1) || Math.sign(first.y2 - first.y1) !== Math.sign(second.y2 - second.y1);
    const radius = (first: Edge, second: Edge): number => (first.rock && second.rock && turns(first, second) ? rounding : 0);
    let path = "";

    loop.forEach((edge, index) => {
        const before = loop[(index - 1 + loop.length) % loop.length];
        const after = loop[(index + 1) % loop.length];
        const [ux, uy] = [Math.sign(edge.x2 - edge.x1), Math.sign(edge.y2 - edge.y1)];
        const [r1, r2] = [radius(before, edge), radius(edge, after)];

        if (withGaps && edge.gap) {
            return;
        }

        const start = path === "" || (withGaps && before.gap) ? `M${edge.x1 + ux * r1} ${edge.y1 + uy * r1}` : "";
        path += `${start}L${edge.x2 - ux * r2} ${edge.y2 - uy * r2}`;

        if (r2 > 0 && !(withGaps && after.gap)) {
            path += `Q${edge.x2} ${edge.y2} ${after.x1 + Math.sign(after.x2 - after.x1) * r2} ${after.y1 + Math.sign(after.y2 - after.y1) * r2}`;
        }
    });

    return withGaps ? path : `${path}Z`;
}

/** The sides between the squares reached and the floor not reached, as a path: where a move ends; none along a wall, which the outline draws. */
export function reachEdge(map: ShownGrid, reached: Square[], X: (column: number) => number, Y: (row: number) => number): string
{
    const inside = new Set(reached.map(squareName));
    return reached.flatMap((square) =>
        ([[0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1]] as const).flatMap(([dc, dr, x1, y1, x2, y2]) => {
            const near = { column: square.column + dc, row: square.row + dr };
            return isSolid(map, near) || inside.has(squareName(near)) ? [] : [`M${X(square.column + x1)} ${Y(square.row + y1)}L${X(square.column + x2)} ${Y(square.row + y2)}`];
        })
    ).join("");
}

/** The side of the map a square that leads elsewhere is on, for its arrow; inside for a door in the map, into a building that is a place of its own. */
export function exitSide(map: ShownGrid, square: Square): "top" | "bottom" | "left" | "right" | "inside"
{
    return square.row === map.rows - 1 ? "bottom" : square.row === 0 ? "top" : square.column === 0 ? "left" : square.column === map.columns - 1 ? "right" : "inside";
}

/** Whether two squares touch, sides or corners. */
export function nextTo(first: Square, second: Square): boolean
{
    return Math.max(Math.abs(first.column - second.column), Math.abs(first.row - second.row)) === 1;
}

/**
 * Whether a door's leaf lies across, left to right: along what closes its sides, a wall, a building, a fence or a hedge, and a door beside it, as a double
 * door or a shutter; with closed sides both ways or none, across only when both its left and its right are closed.
 */
export function doorAcross(map: ShownGrid, square: Square): boolean
{
    const closed = (column: number, row: number): boolean => {
        const kind = kindAt(map, { column, row });
        return isSolid(map, { column, row }) || kind === "building" || lineKinds.includes(kind) || doorKinds.includes(kind);
    };

    const sideways = Number(closed(square.column - 1, square.row)) + Number(closed(square.column + 1, square.row));
    const upright = Number(closed(square.column, square.row - 1)) + Number(closed(square.column, square.row + 1));
    return sideways === 2 || sideways > upright;
}

/**
 * The ground under the things, by square name, lines and doors aside: for each piece the ground round it the most, then past its ends, as a car stands on the asphalt
 * and a lamp on the sidewalk; for a row, the ground past its ends first, as a bench is in the yard and planters on the sidewalk they are a row of, whatever runs
 * along them; "floor" where that is the map's floor, which needs no drawing.
 */
export function groundUnder(map: ShownGrid): Map<string, string>
{
    const under = new Map<string, string>();
    // Between two grounds round a piece as much, and as much past its ends, the wider on the map: the road rather than its sidewalk.
    const area = new Map<string, number>();

    for (let row = 0; row < map.rows; row++) {
        for (let column = 0; column < map.columns; column++) {
            const ground = groundAt(map, { column, row }) ?? "";
            area.set(ground, (area.get(ground) ?? 0) + 1);
        }
    }

    // A line or a door stands between two grounds, each half of its own (groundBeside).
    const covered = map.legend.filter((feature) => !["wall", "rock", "floor", "window", ...groundKinds, ...lineKinds, ...doorKinds].includes(standsAs(feature)));

    for (const feature of covered) {
        for (const piece of piecesOf(map, feature.symbol, standsAs(feature))) {
            // Each ground round the piece, and how much of it lies past its ends, along its longer side: a bench in a yard's row is in the yard.
            const counts = new Map<string, { round: number; ends: number; }>();
            const lying = piece.right - piece.left >= piece.bottom - piece.top;
            const row = piece.right - piece.left !== piece.bottom - piece.top;

            for (const square of piece.squares) {
                for (const [dc, dr] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) {
                    const near = { column: square.column + dc, row: square.row + dr };
                    const ground = groundAt(map, near);

                    if (ground !== undefined) {
                        const count = counts.get(ground) ?? { round: 0, ends: 0 };
                        counts.set(ground, { round: count.round + 1, ends: count.ends + Number(lying ? dr === 0 : dc === 0) });
                    }
                }
            }

            const most = [...counts].sort(([firstGround, first], [secondGround, second]) => {
                const [round, ends] = [second.round - first.round, second.ends - first.ends];
                return (row ? ends || round : round || ends) || (area.get(secondGround) ?? 0) - (area.get(firstGround) ?? 0);
            })[0]?.[0];

            if (most !== undefined) {
                piece.squares.forEach((square) => under.set(squareName(square), most));
            }
        }
    }

    return under;
}

/**
 * The edge of a ground, as a path, a sidewalk's kerb or a laid floor's rim: the sides of its squares, and of what stands on it as a lamp, toward another
 * ground or the floor, or toward a thing standing on one, as a car on the asphalt; none toward a wall, a building, a door or a line such as a fence, which
 * stand on the edge's line themselves.
 */
export function groundEdge(map: ShownGrid, ground: string, under: Map<string, string>, X: (column: number) => number, Y: (row: number) => number): string
{
    const lying = (square: Square): string | undefined => {
        const kind = kindAt(map, square);
        const standsOn = isSolid(map, square) || kind === "building" || lineKinds.includes(kind) || doorKinds.includes(kind);
        return groundAt(map, square) ?? (standsOn ? undefined : under.get(squareName(square)));
    };

    const squares = Array.from({ length: map.rows }, (_, row) => Array.from({ length: map.columns }, (_, column) => ({ column, row }))).flat();
    return squares.filter((square) => lying(square) === ground).flatMap((square) =>
        ([[0, -1, 0, 0, 1, 0], [1, 0, 1, 0, 1, 1], [0, 1, 0, 1, 1, 1], [-1, 0, 0, 0, 0, 1]] as const).flatMap(([dc, dr, x1, y1, x2, y2]) => {
            const beyond = lying({ column: square.column + dc, row: square.row + dr });
            return beyond === undefined || beyond === ground ? [] : [`M${X(square.column + x1)} ${Y(square.row + y1)}L${X(square.column + x2)} ${Y(square.row + y2)}`];
        })
    ).join("");
}

/**
 * The grounds on the two sides of a line, as a fence, or of a door: whether it runs across, left to right, and the ground before it, above or to its left,
 * and after it; none where that side is the floor, a wall or the outside. A fence between the sidewalk and a car park stands half on each.
 */
export function groundBeside(map: ShownGrid, under: Map<string, string>, square: Square): { across: boolean; before?: string; after?: string; }
{
    const symbol = symbolAt(map, square);
    const along = (dc: number, dr: number): boolean => symbolAt(map, { column: square.column + dc, row: square.row + dr }) === symbol;
    const across = doorKinds.includes(kindAt(map, square)) ? doorAcross(map, square) : along(1, 0) || along(-1, 0) || !(along(0, 1) || along(0, -1));

    const beside = (dc: number, dr: number): string | undefined => {
        const near = { column: square.column + dc, row: square.row + dr };
        const ground = groundAt(map, near) ?? under.get(squareName(near));
        return ground === "floor" ? undefined : ground;
    };

    const [before, after] = across ? [beside(0, -1), beside(0, 1)] : [beside(-1, 0), beside(1, 0)];
    return { across, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) };
}

/** Whether a square is a line, as a fence, or a door, which stands between two grounds. */
export function isBetween(map: ShownGrid, square: Square): boolean
{
    return [...lineKinds, ...doorKinds].includes(kindAt(map, square));
}

/** Which way the ground of a square runs, as its stripes or ruts follow it: across, left to right, where the same symbol goes on longer that way, else down; both where as long. */
export function groundRun(map: ShownGrid, square: Square): "across" | "down" | "both"
{
    const symbol = symbolAt(map, square);

    const run = (dc: number, dr: number): number => {
        let length = 0;

        while (symbolAt(map, { column: square.column + dc * (length + 1), row: square.row + dr * (length + 1) }) === symbol) {
            length++;
        }

        return length;
    };

    const [across, down] = [run(1, 0) + run(-1, 0), run(0, 1) + run(0, -1)];
    return across > down ? "across" : down > across ? "down" : "both";
}

/**
 * The drawings of a piece of a thing with a footprint (GRD-7), across and along in squares: as many whole ones as its box holds, turned the way that holds
 * more, else along its longer side; spread evenly, the room left between them; one squeezed into the box when none fits whole; only those on its squares.
 */
export function footprintTiles(piece: Piece, footprint: [number, number]): Tile[]
{
    const [across, along] = footprint;
    const [width, height] = [piece.right - piece.left, piece.bottom - piece.top];
    const upright = { columns: Math.floor(width / across), rows: Math.floor(height / along), width: across, height: along };
    const lying = { columns: Math.floor(width / along), rows: Math.floor(height / across), width: along, height: across };
    const count = (way: typeof upright): number => way.columns * way.rows;
    const way = count(lying) > count(upright) || (count(lying) === count(upright) && width > height) ? lying : upright;

    if (count(way) === 0) {
        return [{ left: piece.left, top: piece.top, width, height }];
    }

    const [slotWidth, slotHeight] = [width / way.columns, height / way.rows];
    const tiles = Array.from({ length: count(way) }, (_, index) => ({
        left: piece.left + (index % way.columns) * slotWidth + (slotWidth - way.width) / 2,
        top: piece.top + Math.floor(index / way.columns) * slotHeight + (slotHeight - way.height) / 2,
        width: way.width,
        height: way.height,
    }));
    const inPiece = new Set(piece.squares.map(squareName));
    const onPiece = tiles.filter((tile) => squaresUnder(tile).every((square) => inPiece.has(squareName(square))));
    return onPiece.length > 0 ? onPiece : [{ left: piece.left, top: piece.top, width, height }];
}

/** Whether a square is a way through a wall: a door, open, secret or an opening. */
function isDoor(map: ShownGrid, square: Square): boolean
{
    return doorKinds.includes(kindAt(map, square));
}

/** The squares a tile covers, any part of them. */
function squaresUnder(tile: Tile): Square[]
{
    // A hair inside the box, so that a side that falls on a square's edge by a rounding takes no square past it.
    const [first, last] = [Math.floor(tile.left + 1e-6), Math.ceil(tile.left + tile.width - 1e-6) - 1];
    const [top, bottom] = [Math.floor(tile.top + 1e-6), Math.ceil(tile.top + tile.height - 1e-6) - 1];
    return Array.from({ length: (last - first + 1) * (bottom - top + 1) }, (_, index) => ({ column: first + (index % (last - first + 1)), row: top + Math.floor(index / (last - first + 1)) }));
}
