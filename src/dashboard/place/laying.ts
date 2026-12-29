// How a place's map is laid on its paper, before it is drawn: its margins, its squares, the floor's outline, the grounds under the things, who stands where and
// how far the player's character can go.
import type { ShownGrid } from "../data.ts";
import type { Feature } from "./key.tsx";
import { exitSide, floorLoops, groundEdge, groundKinds, groundUnder, isOpenAtEdge, isSolid, isWalled, laidFloor, type Square, squareOf, standsAs, symbolAt, tracedLoop } from "./map.ts";
import { size } from "./paper.tsx";

export type LaidPlace = ReturnType<typeof layPlace>;
/** Someone on the map, by the square they stand on. */
export type Standing = LaidPlace["standing"][number];

/** `selfName` is the player's character in the foreground, where there is more than one. */
export function layPlace(map: ShownGrid, selfName: string | undefined)
{
    const sides = map.exits.map((exit) => exitSide(map, squareOf(exit.square) ?? { column: 0, row: 0 }));
    const [left, top] = [30 + (sides.includes("left") ? 30 : 0), 30 + (sides.includes("top") ? 36 : 0)];
    const [right, bottom] = [14 + (sides.includes("right") ? 30 : 0), 14 + (sides.includes("bottom") ? 34 : 0)];
    const X = (column: number): number => left + column * size;
    const Y = (row: number): number => top + row * size;
    const [width, height] = [left + map.columns * size + right, top + map.rows * size + bottom];
    const squares = Array.from({ length: map.rows }, (_, row) => Array.from({ length: map.columns }, (_, column) => ({ column, row }))).flat();
    const open = squares.filter((square) => !isSolid(map, square));
    const loops = floorLoops(map, X, Y);
    const walled = isWalled(map);
    // Where its ground reaches the outside the map goes on, as a clearing round a hut: it fades into the paper there, walls or not (T-390).
    const fades = !walled || isOpenAtEdge(map);
    const floor = loops.map((loop) => tracedLoop(loop, false, size * 0.5)).join("");
    const outline = walled ? loops.map((loop) => tracedLoop(loop, true, size * 0.5)).join("") : "";
    const featureAt = (square: Square): Feature | undefined => map.legend.find((feature) => feature.symbol === symbolAt(map, square));
    const things = map.legend.filter((feature) => !["wall", "rock", "floor", "door", "open-door", "secret-door", "opening", ...groundKinds].includes(standsAs(feature)));
    // Under a thing the ground round it, as a car stands on the asphalt; under a fence or a gate half of each side's; where the sidewalk meets another ground, its
    // kerb, and a line round a laid floor, whose colour alone may be close to the ground's.
    const under = groundUnder(map);
    const kerb = groundEdge(map, "sidewalk", under, X, Y);
    const floorEdge = groundEdge(map, laidFloor, under, X, Y);
    const standing = map.at.flatMap((one) => {
        const square = squareOf(one.square);
        return square === undefined ? [] : [{ ...one, at: square }];
    });
    const self = standing.find((one) => one.role === "pc" && (selfName === undefined || one.name === selfName));
    // What one fills, in squares a side: a large creature stands on the square at the top left of its own (GRD-4).
    const middle = (one: { at: Square; side?: number; }): [number, number] => [X(one.at.column) + (size * (one.side ?? 1)) / 2, Y(one.at.row) + (size * (one.side ?? 1)) / 2];
    // The squares the character can still reach, and those it stands on, which are never out of its reach (D-328).
    const reach = [
        ...(map.reach ?? []).flatMap((name) => {
            const square = squareOf(name);
            return square === undefined ? [] : [square];
        }),
        ...(map.reach === undefined || self === undefined
            ? []
            : Array.from({ length: (self.side ?? 1) ** 2 }, (_, index) => ({ column: self.at.column + (index % (self.side ?? 1)), row: self.at.row + Math.floor(index / (self.side ?? 1)) }))),
    ];

    return { sides, left, top, X, Y, width, height, squares, open, fades, floor, outline, featureAt, things, under, kerb, floorEdge, standing, self, middle, reach };
}
