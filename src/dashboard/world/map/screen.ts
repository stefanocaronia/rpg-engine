// The map on the screen, in pixels: where the names go so that they leave the others free, the symbols set apart in a crowd, the lines as SVG paths.
import type { MapPoint } from "../../data.ts";
import { lengthOf } from "../town/polygons.ts";
import { hexCorners } from "./geography.ts";
import type { Area } from "./layout.ts";
import type { MapView } from "./view.ts";

/** The drawing at a view, on a map of this size in pixels: where a point in km falls, and a line of them, as points or as an SVG path. */
export interface MapScreen
{
    view: MapView;
    width: number;
    height: number;
    X(x: number): number;
    Y(y: number): number;
    points(line: MapPoint[]): MapPoint[];
    line(points: MapPoint[]): string;
}

/** A rectangle on the screen, in pixels. */
export interface Box
{
    x: number;
    y: number;
    width: number;
    height: number;
}

/** A label to place by its mark: its text, the mark's centre and radius in pixels, its font size, and how much it weighs against the others. */
export interface LabelWish
{
    text: string;
    x: number;
    y: number;
    r: number;
    size: number;
    weight: number;
}

/** A label placed: where, anchored how; hidden when it found no room, to come back as the map comes nearer. */
export interface PlacedLabel
{
    text: string;
    x: number;
    y: number;
    anchor: "start" | "middle" | "end";
    hidden: boolean;
}

// How much of its size a Latin letter takes of a name across, as an average.
const letterShare = 0.56;
// Letters of one width, about, in every script: the accents written apart and the marks of Arabic, Hebrew or Hindi take none.
const plainLetters = /^[\u0020-\u02ff\u0370-\u0482\u048a-\u058f\u1e00-\u1fff\u2010-\u2027]*$/;
const noWidth = /[\p{M}\p{Cf}]/u;
// How wide the other scripts' letters are, for a Latin letter, as Chrome draws them: an ideograph as wide as it is tall, Arabic's joined and narrow.
const scriptWidths: [RegExp, number][] = [
    [/\p{Script=Arabic}/u, 0.8],
    [/[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}\p{Script=Hangul}\p{Script=Bopomofo}\p{Extended_Pictographic}\u3000-\u30ff\uff01-\uff60]/u, 1.8],
    [/[\p{Script=Bengali}\p{Script=Telugu}\p{Script=Tamil}\p{Script=Kannada}\p{Script=Malayalam}\p{Script=Sinhala}\p{Script=Myanmar}]/u, 2],
    [/[\p{Script=Devanagari}\p{Script=Gujarati}\p{Script=Gurmukhi}\p{Script=Thai}\p{Script=Lao}\p{Script=Khmer}\p{Script=Ethiopic}]/u, 1.4],
];

/** About how wide a name is on the screen, in any script, in pixels: `letter`, a Latin letter's width there, and `spacing`, what the style adds after each. */
export function nameWidth(text: string, letter: number, spacing = 0): number
{
    if (plainLetters.test(text)) {
        return text.length * (letter + spacing);
    }

    const letters = [...text].filter((character) => !noWidth.test(character));
    return letters.reduce((width, character) => width + (scriptWidths.find(([script]) => script.test(character))?.[1] ?? 1) * letter + spacing, 0);
}

/** About how wide a name of this size, in pixels, is. */
export function nameWidthAt(text: string, size: number): number
{
    return nameWidth(text, size * letterShare);
}

/** The drawing of a map of this size at this view. */
export function screenAt(view: MapView, { width, height }: { width: number; height: number; }): MapScreen
{
    const X = (x: number): number => width / 2 + (x - view.x) * view.s;
    const Y = (y: number): number => height / 2 - (y - view.y) * view.s;
    const points = (line: MapPoint[]): MapPoint[] => line.map((point) => ({ x: X(point.x), y: Y(point.y) }));
    return { view, width, height, X, Y, points, line: (line) => pathOf(points(line)) };
}

/** Whether an area's circle comes onto the screen. */
export function onScreen(area: Area, { view, width, height, X, Y }: MapScreen): boolean
{
    const r = area.radius * view.s;
    return X(area.x) + r > 0 && X(area.x) - r < width && Y(area.y) + r > 0 && Y(area.y) - r < height;
}

/** A hex of a grid `across` km wide as the points of an SVG polygon. */
export function hexPoints(hex: MapPoint, across: number, { X, Y }: MapScreen): string
{
    return hexCorners(hex, across).map((corner) => `${X(corner.x).toFixed(1)},${Y(corner.y).toFixed(1)}`).join(" ");
}

// How many square pixels of a town a place's symbol and name take, so that a big town far is not a wall of names.
const labelRoom = 14000;

/**
 * The labels where they fit, heaviest first: right of the mark, left, above, below, then at its corners; a label that finds no room on the screen, or that
 * would cover another label, a mark or a reserved box, is hidden. Where it can, a label keeps off the `lines` too, the ways in a town, which a name across
 * would hide. Widths are estimated from the text (nameWidth).
 */
export function placeLabels(wishes: LabelWish[], marks: Box[], reserved: Box[], width: number, height: number, lines: MapPoint[][] = []): PlacedLabel[]
{
    const taken = [...reserved, ...marks];
    const placed = new Map<LabelWish, PlacedLabel>();

    for (const wish of [...wishes].sort((first, second) => second.weight - first.weight)) {
        const textWidth = nameWidthAt(wish.text, wish.size);
        const [up, down] = [wish.y - wish.r * 0.7 - 2, wish.y + wish.r * 0.7 + wish.size];
        const tries: [number, number, PlacedLabel["anchor"]][] = [
            [wish.x + wish.r + 4, wish.y + wish.size * 0.35, "start"],
            [wish.x - wish.r - 4, wish.y + wish.size * 0.35, "end"],
            [wish.x, wish.y - wish.r - 5, "middle"],
            [wish.x, wish.y + wish.r + wish.size, "middle"],
            [wish.x + wish.r * 0.7 + 2, up, "start"],
            [wish.x + wish.r * 0.7 + 2, down, "start"],
            [wish.x - wish.r * 0.7 - 2, up, "end"],
            [wish.x - wish.r * 0.7 - 2, down, "end"],
        ];
        const free = (box: Box): boolean => box.x > 4 && box.y > 4 && box.x + box.width < width - 4 && box.y + box.height < height - 4 && !taken.some((other) => overlaps(box, other));
        const clear = (box: Box): boolean => !lines.some((line) => crosses(box, line));
        const boxOf = ([x, y, anchor]: [number, number, PlacedLabel["anchor"]]): Box => labelBox(x, y, anchor, textWidth, wish.size);
        // The corners only where there are lines to keep off, and with none clear, the place covering the least of them: elsewhere the names stay where they
        // always went.
        const fit = tries.slice(0, 4).find((tried) => free(boxOf(tried)) && clear(boxOf(tried)))
            ?? (lines.length > 0 ? tries.find((tried) => free(boxOf(tried)) && clear(boxOf(tried))) : undefined)
            ?? (lines.length > 0 ? leastCrossed(tries.filter((tried) => free(boxOf(tried))), (tried) => crossing(boxOf(tried), lines)) : undefined)
            ?? tries.slice(0, 4).find((tried) => free(boxOf(tried)));

        if (fit !== undefined) {
            taken.push(labelBox(fit[0], fit[1], fit[2], textWidth, wish.size));
        }

        placed.set(wish, { text: wish.text, x: fit?.[0] ?? wish.x, y: fit?.[1] ?? wish.y, anchor: fit?.[2] ?? "start", hidden: fit === undefined });
    }

    return wishes.map((wish) => placed.get(wish) as PlacedLabel);
}

/** An area's name to place: its text's box, and the points to try its middle at, in order. */
export interface AreaLabelWish
{
    points: MapPoint[];
    width: number;
    height: number;
}

/**
 * The areas' names where they fit, at the first point that leaves the marks free and stays on the screen, and keeps off the `lines` where one does; none
 * where none does.
 */
export function placeAreaLabels(wishes: AreaLabelWish[], marks: Box[], reserved: Box[], width: number, height: number, lines: MapPoint[][] = []): (MapPoint | undefined)[]
{
    const taken = [...reserved, ...marks];
    return wishes.map((wish) => {
        const boxAt = (candidate: MapPoint): Box => ({ x: candidate.x - wish.width / 2 - 3, y: candidate.y - 15, width: wish.width + 6, height: wish.height });

        const free = (candidate: MapPoint): boolean => {
            const box = boxAt(candidate);
            return box.x > 4 && box.y > 4 && box.x + box.width < width - 4 && box.y + box.height < height - 4 && !taken.some((other) => overlaps(box, other));
        };

        const point = wish.points.find((candidate) => free(candidate) && !lines.some((line) => crosses(boxAt(candidate), line))) ?? wish.points.find(free);

        if (point === undefined) {
            return undefined;
        }

        taken.push(boxAt(point));
        return { x: point.x, y: point.y };
    });
}

/**
 * Where a way's name goes on the screen: the longest run of its course between two of its stops, from left to right so that the name reads upright, when it is
 * at least `minimum` pixels long; none otherwise.
 */
export function nameRun(points: MapPoint[], stops: number[], minimum: number): MapPoint[] | undefined
{
    const runs = stops.slice(1).map((stop, index) => points.slice(stops[index], stop + 1));
    const longest = runs.sort((first, second) => lengthOf(second) - lengthOf(first))[0];

    if (longest === undefined || lengthOf(longest) < minimum) {
        return undefined;
    }

    return (longest[0]?.x ?? 0) <= (longest.at(-1)?.x ?? 0) ? longest : [...longest].reverse();
}

/** The longest part of a line on the screen that the screen shows, cut at its edges less a margin: where a way's name goes once the map is near. */
export function visiblePart(points: MapPoint[], width: number, height: number, margin = 24): MapPoint[]
{
    const runs: MapPoint[][] = [];

    for (let index = 1; index < points.length; index++) {
        const piece = clipSegment(points[index - 1], points[index], margin, margin, width - margin, height - margin);

        if (piece === undefined) {
            continue;
        }

        const last = runs.at(-1);
        const joined = last !== undefined && Math.hypot((last.at(-1)?.x ?? 0) - piece[0].x, (last.at(-1)?.y ?? 0) - piece[0].y) < 1e-6;
        joined ? last.push(piece[1]) : runs.push(piece);
    }

    return runs.sort((first, second) => lengthOf(second) - lengthOf(first))[0] ?? [];
}

/** The box a placed name takes on the screen, as placeLabels measured it. */
export function placedBox(label: PlacedLabel, size: number): Box
{
    return labelBox(label.x, label.y, label.anchor, nameWidthAt(label.text, size), size);
}

/**
 * The ways' names that leave the other names free: a way's name, centred on its run, that would cover a place's or an area's is dropped, to come back as the
 * map comes nearer (T-353).
 */
export function freeWayNames(runs: (MapPoint[] | undefined)[], widths: number[], names: Box[]): (MapPoint[] | undefined)[]
{
    return runs.map((run, index) => (run === undefined || names.some((box) => overlaps(wayNameBox(run, widths[index]), box)) ? undefined : run));
}

/** A line on the screen as an SVG path. */
export function pathOf(points: MapPoint[]): string
{
    return points.map((point, index) => `${index === 0 ? "M" : "L"}${point.x.toFixed(1)} ${point.y.toFixed(1)}`).join("");
}

/** A river on the screen as water: a shape around its course, `from` pixels wide at its source and `to` at its mouth. */
export function riverOutline(points: MapPoint[], from: number, to: number): string
{
    if (points.length < 2) {
        return "";
    }

    const sides = points.map((point, index) => {
        const [before, after] = [points[Math.max(0, index - 1)], points[Math.min(points.length - 1, index + 1)]];
        const length = Math.hypot(after.x - before.x, after.y - before.y) || 1;
        const half = (from + (to - from) * index / (points.length - 1)) / 2;
        const [nx, ny] = [-(after.y - before.y) / length * half, (after.x - before.x) / length * half];
        return { left: { x: point.x + nx, y: point.y + ny }, right: { x: point.x - nx, y: point.y - ny } };
    });
    return `${pathOf(sides.map((side) => side.left))}L${pathOf([...sides].reverse().map((side) => side.right)).slice(1)}Z`;
}

/** A tail into the fog in pieces, each fainter than the one before. */
export function fading(points: MapPoint[]): { points: MapPoint[]; opacity: number; }[]
{
    const shades = [0.7, 0.5, 0.32, 0.18, 0.08];
    const size = Math.max(1, Math.ceil((points.length - 1) / shades.length));
    return shades.flatMap((opacity, index) => {
        const piece = points.slice(index * size, (index + 1) * size + 1);
        return piece.length < 2 ? [] : [{ points: piece, opacity }];
    });
}

function labelBox(x: number, y: number, anchor: PlacedLabel["anchor"], width: number, size: number): Box
{
    const left = anchor === "start" ? x : anchor === "end" ? x - width : x - width / 2;
    return { x: left - 3, y: y - size - 1, width: width + 6, height: size + 4 };
}

export function overlaps(first: Box, second: Box): boolean
{
    return first.x < second.x + second.width && second.x < first.x + first.width && first.y < second.y + second.height && second.y < first.y + first.height;
}

/** About the box of a way's name, written along its run from the middle and just above it: the text's width turned as the run turns there. */
function wayNameBox(run: MapPoint[], textWidth: number): Box
{
    let left = lengthOf(run) / 2;
    let index = 1;

    while (index < run.length - 1 && Math.hypot(run[index].x - run[index - 1].x, run[index].y - run[index - 1].y) < left) {
        left -= Math.hypot(run[index].x - run[index - 1].x, run[index].y - run[index - 1].y);
        index++;
    }

    const [from, to] = [run[index - 1], run[index] ?? run[index - 1]];
    const length = Math.hypot(to.x - from.x, to.y - from.y) || 1;
    const [dx, dy] = [(to.x - from.x) / length, (to.y - from.y) / length];
    const middle = { x: from.x + dx * Math.min(left, length), y: from.y + dy * Math.min(left, length) };
    const across = 16;
    const width = Math.abs(dx) * textWidth + Math.abs(dy) * across;
    const height = Math.abs(dy) * textWidth + Math.abs(dx) * across;
    return { x: middle.x - width / 2, y: middle.y - height / 2 - 6, width, height };
}

/** Whether a line on the screen passes through a box. */
function crosses(box: Box, line: MapPoint[]): boolean
{
    return line.slice(1).some((to, index) => clipSegment(line[index], to, box.x, box.y, box.x + box.width, box.y + box.height) !== undefined);
}

/** How much of the lines runs inside a box, in pixels: a name across a street covers less of it than one along it. */
function crossing(box: Box, lines: MapPoint[][]): number
{
    return lines.reduce((sum, line) =>
        sum + line.slice(1).reduce((inside, to, index) => {
            const part = clipSegment(line[index], to, box.x, box.y, box.x + box.width, box.y + box.height);
            return inside + (part === undefined ? 0 : Math.hypot(part[1].x - part[0].x, part[1].y - part[0].y));
        }, 0), 0);
}

/** The first of the tries with the least of a cost. */
function leastCrossed<T>(tries: T[], cost: (tried: T) => number): T | undefined
{
    const costs = tries.map(cost);
    const least = Math.min(...costs);
    return tries[costs.indexOf(least)];
}

/**
 * Which places of the towns open take their symbol and name at a zoom: the heaviest, as many as the towns' part of the screen has room for, one each
 * `labelRoom` square pixels; the others stay dots until the map comes nearer.
 */
export function namedInTowns(weights: { name: string; weight: number; }[], townPixels: number): Set<string>
{
    const room = Math.max(1, Math.floor(townPixels / labelRoom));
    return new Set([...weights].sort((first, second) => second.weight - first.weight || first.name.localeCompare(second.name)).slice(0, room).map((one) => one.name));
}

/**
 * Which marks a heavier one covers on the screen, the heaviest kept first: those a symbol would hide by more than half, to show as dots until the map comes
 * nearer.
 */
export function coveredMarks(marks: { x: number; y: number; r: number; weight: number; }[]): boolean[]
{
    const kept: { x: number; y: number; r: number; }[] = [];
    const covered = new Set<number>();
    const order = marks.map((_, index) => index).sort((first, second) => marks[second].weight - marks[first].weight);

    for (const index of order) {
        const mark = marks[index];

        if (kept.some((other) => Math.hypot(other.x - mark.x, other.y - mark.y) < (other.r + mark.r) * 0.6)) {
            covered.add(index);
        } else {
            kept.push(mark);
        }
    }

    return marks.map((_, index) => covered.has(index));
}

/**
 * Symbols that overlap on the screen set apart, as a printed map sets crowded marks aside: each at most `reach` pixels from its place, a fixed one, as the
 * party's token, where it is. The same marks are always set the same way.
 */
export function spreadMarks(marks: { x: number; y: number; r: number; fixed?: boolean; }[], reach: number, gap = 2): MapPoint[]
{
    const at = marks.map((mark) => ({ x: mark.x, y: mark.y }));

    for (let round = 0; round < 24; round++) {
        let moved = false;

        for (let first = 0; first < marks.length; first++) {
            for (let second = first + 1; second < marks.length; second++) {
                moved = pushApart(marks, at, first, second, gap) || moved;
            }
        }

        for (const [index, mark] of marks.entries()) {
            const away = Math.hypot(at[index].x - mark.x, at[index].y - mark.y);

            if (away > reach) {
                at[index] = { x: mark.x + (at[index].x - mark.x) * reach / away, y: mark.y + (at[index].y - mark.y) * reach / away };
            }
        }

        if (!moved) {
            break;
        }
    }

    return at;
}

/** Two marks pushed apart where they overlap, the fixed one staying; two on the same point part along an angle of their own. */
function pushApart(marks: { r: number; fixed?: boolean; }[], at: MapPoint[], first: number, second: number, gap: number): boolean
{
    const [one, other] = [at[first], at[second]];
    const apart = Math.hypot(other.x - one.x, other.y - one.y);
    const need = marks[first].r + marks[second].r + gap - apart;

    if (need <= 0.01 || (marks[first].fixed === true && marks[second].fixed === true)) {
        return false;
    }

    const angle = apart > 0.01 ? Math.atan2(other.y - one.y, other.x - one.x) : (first + second) * 2.39996;
    const [shareOne, shareOther] = marks[first].fixed === true ? [0, 1] : marks[second].fixed === true ? [1, 0] : [0.5, 0.5];
    at[first] = { x: one.x - Math.cos(angle) * need * shareOne, y: one.y - Math.sin(angle) * need * shareOne };
    at[second] = { x: other.x + Math.cos(angle) * need * shareOther, y: other.y + Math.sin(angle) * need * shareOther };
    return true;
}

/** A segment cut to a box (Liang and Barsky), none when it lies outside. */
function clipSegment(from: MapPoint, to: MapPoint, left: number, top: number, right: number, bottom: number): [MapPoint, MapPoint] | undefined
{
    const [dx, dy] = [to.x - from.x, to.y - from.y];
    let [enter, leave] = [0, 1];

    for (const [p, q] of [[-dx, from.x - left], [dx, right - from.x], [-dy, from.y - top], [dy, bottom - from.y]]) {
        if (p === 0) {
            if (q < 0) {
                return undefined;
            }

            continue;
        }

        const share = q / p;

        if (p < 0) {
            enter = Math.max(enter, share);
        } else {
            leave = Math.min(leave, share);
        }
    }

    return enter > leave ? undefined : [{ x: from.x + dx * enter, y: from.y + dy * enter }, { x: from.x + dx * leave, y: from.y + dy * leave }];
}
