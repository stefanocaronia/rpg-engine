// The master's die in the chat: a d20 seen in 3D, its faces lit, turned by a motion for each thing the master does (T-403). Pure: the page draws it.
import type { TurnMotion } from "../chat.ts";

/** A 3×3 rotation, rows first. */
export type Turn = number[][];

/** How the die moves, a step between two of its shows: a motion of the master's, or the roll settling before the next. */
export type DieMotion = TurnMotion | "landed";

/** The die as it rests before it ever moves: tilted, so that it shows three faces. */
export const restingTurn: Turn = multiply(about([1, 0, 0], 0.35), multiply(about([0, 1, 0], 0.4), about([0, 0, 1], 0.2)));

/** How long a motion stands at least before the next, as the line of words does; the roll settles for `landingTime` after it. */
export const motionHold = 1500;
export const landingTime = 600;

/** The rotation the die turns by in `motion` from `from` to `to` milliseconds of its own time. */
export function turnBy(motion: DieMotion, from: number, to: number): Turn
{
    return motions[motion].reduce((turn, [axis, angle]) => multiply(about(axis, angle(to) - angle(from)), turn), identity);
}

/** The motion the die shows next: the one wanted once the shown has stood its time; a roll settles first. */
export function nextMotion(shown: DieMotion, wanted: TurnMotion, since: number): DieMotion
{
    // Waiting, the die moves on as soon as the player answers.
    if (shown === wanted || shown === "wait") {
        return wanted;
    }

    if (shown === "roll") {
        return since >= motionHold ? "landed" : shown;
    }

    return since >= (shown === "landed" ? landingTime : motionHold) ? wanted : shown;
}

/**
 * How high the waiting die is at `time` of its waiting, in its own units: three hops, then one now and then, each a high bounce and a low one; none before
 * its time starts or between hops. A die is rigid: it rises and falls, never squashed.
 */
export function hopAt(time: number): number | undefined
{
    const phase = hopPhase(time);

    if (phase === undefined) {
        return undefined;
    }

    // About a fifth and a fifteenth of its height: a few pixels in the chat's line.
    return rise(phase.part, 0.04, 0.26, 4.5) + rise(phase.part, 0.26, 0.37, 1.5);
}

/** Whether the waiting die is on the ground at `time`, where it may stop. */
export function grounded(time: number): boolean
{
    const phase = hopPhase(time);
    return phase === undefined || phase.part >= backDown;
}

/** A face of the die in sight: its corners as an SVG polygon's points, in a box from -12 to 12, and how much light it takes, as an opacity. */
export interface Face
{
    points: string;
    lit: string;
}

/** The faces in sight of the die turned by `turn`, lit from above on the left. */
export function facesInSight(turn: Turn): Face[]
{
    const seen = corners.map((corner) => [dot(turn[0]!, corner), dot(turn[1]!, corner), dot(turn[2]!, corner)]);
    return triangles.flatMap((face) => {
        const points = face.map((index) => seen[index]!);
        const normal = normalized(cross(minus(points[1]!, points[0]!), minus(points[2]!, points[0]!)));
        return normal[2]! <= 0 ? [] : [{
            points: points.map((point) => `${(point[0]! * scale).toFixed(2)},${(-point[1]! * scale).toFixed(2)}`).join(" "),
            lit: (0.3 + 0.7 * Math.max(0, dot(normal, light))).toFixed(3),
        }];
    });
}

/**
 * The die spinning as it thinks, drawn before any script runs (the page's loading screen): `count` frames of a fifth of a turn about its top corner, after
 * which the die looks as it began, one under the other in boxes of 24.
 */
export function spinFrames(count: number): string
{
    const axis = normalized(corners[0]!);
    const shown = about(cross(axis, tiltedUp), Math.acos(dot(axis, normalized(tiltedUp))));
    let drawn = "";

    for (let frame = 0; frame < count; frame++) {
        drawn += `<g transform="translate(0 ${String(frame * 24)})">${drawnFaces(multiply(shown, about(axis, (frame / count) * step)))}</g>\n`;
    }

    return drawn;
}

// Each face twice, as the page draws it (die.tsx).
function drawnFaces(turn: Turn): string
{
    return facesInSight(turn).map(({ points, lit }) => `<polygon class="shade" points="${points}"/><polygon class="face" points="${points}" fill-opacity="${lit}"/>`).join("");
}

/** The product of two rotations: `first` after `second`. */
export function multiply(first: Turn, second: Turn): Turn
{
    return first.map((row) => [0, 1, 2].map((column) => row[0]! * second[0]![column]! + row[1]! * second[1]![column]! + row[2]! * second[2]![column]!));
}

const golden = (1 + Math.sqrt(5)) / 2;
const corners = [
    [0, 1, golden],
    [0, 1, -golden],
    [0, -1, golden],
    [0, -1, -golden],
    [1, golden, 0],
    [1, -golden, 0],
    [-1, golden, 0],
    [-1, -golden, 0],
    [golden, 0, 1],
    [golden, 0, -1],
    [-golden, 0, 1],
    [-golden, 0, -1],
];
const scale = 9.8 / Math.hypot(...corners[0]!);
const light = normalized([-0.45, 0.8, 0.55]);
const identity: Turn = [[1, 0, 0], [0, 1, 0], [0, 0, 1]];
const triangles = icosahedronFaces();

// The axes are the eye's: x to the right, y up, z towards the player.
const tiltedUp = [Math.sin(0.38), Math.cos(0.42), Math.sin(0.42)];
const step = (2 * Math.PI) / 5;
const motions: Record<DieMotion, [number[], (time: number) => number][]> = {
    think: [[tiltedUp, smooth(4800)]],
    read: [[tiltedUp, steps(850, step, 0.5, easeInOut)]],
    note: [[[1, 0, 0], (time) => 0.22 * Math.sin((time / 1100) * 2 * Math.PI)], [[0, 1, 0], smooth(9000)]],
    story: [[[1, 0.35, 0.2], steps(1100, (2 * Math.PI) / 3, 0.55, easeOut)]],
    roll: [[[1, 0, 0], smooth(1300)], [[0, 0.3, 1], smooth(2100)]],
    landed: [[[1, 0.35, 0.2], (time) => ((2 * Math.PI) / 3) * easeOut(Math.min(time / landingTime, 1))]],
    write: [[[0, 1, 0], smooth(3000)]],
    // As a pencil: the die leans on a corner whose tip traces small circles, two sways out of phase, while it slowly turns.
    draw: [[[1, 0, 0], (time) => 0.2 * Math.sin((time / 900) * 2 * Math.PI)], [[0, 0, 1], (time) => 0.2 * (Math.cos((time / 900) * 2 * Math.PI) - 1)], [[0, 1, 0], smooth(7000)]],
    wait: [[tiltedUp, hopTurn]],
};

// The waiting die's hops: three every `hopTime`, then one every `restTime`.
const hopTime = 2600;
const restTime = 8000;
const quickHops = 3;

function hopPhase(time: number): { hop: number; part: number; } | undefined
{
    if (time < 0) {
        return undefined;
    }

    if (time < quickHops * hopTime) {
        return { hop: Math.floor(time / hopTime), part: (time % hopTime) / hopTime };
    }

    const later = time - quickHops * hopTime;
    const into = later % restTime;
    return into < hopTime ? { hop: quickHops + Math.floor(later / restTime), part: into / hopTime } : undefined;
}

// A fifth of a turn as the die leaves the ground on each hop.
function hopTurn(time: number): number
{
    if (time < 0) {
        return 0;
    }

    const phase = hopPhase(time);
    const done = time < quickHops * hopTime ? Math.floor(time / hopTime) : quickHops + Math.floor((time - quickHops * hopTime) / restTime);

    if (phase === undefined) {
        return (done + 1) * step;
    }

    return (phase.hop + easeInOut(Math.min(Math.max((phase.part - 0.04) / 0.22, 0), 1))) * step;
}

// Where the second bounce ends and the die is on the ground again, as a part of a hop's time.
const backDown = 0.37;

// A bounce from `from` to `to` of a hop's time: up and down as a thrown thing falls, a parabola.
function rise(part: number, from: number, to: number, height: number): number
{
    const along = (part - from) / (to - from);
    return part >= from && part < to ? height * 4 * along * (1 - along) : 0;
}

function smooth(period: number): (time: number) => number
{
    return (time) => (time / period) * 2 * Math.PI;
}

// Turns of `size` that move for the `moving` part of each period, then rest.
function steps(period: number, size: number, moving: number, ease: (part: number) => number): (time: number) => number
{
    return (time) => (Math.floor(time / period) + ease(Math.min(((time / period) % 1) / moving, 1))) * size;
}

function easeInOut(part: number): number
{
    return part < 0.5 ? 4 * part ** 3 : 1 - (-2 * part + 2) ** 3 / 2;
}

function easeOut(part: number): number
{
    return 1 - (1 - part) ** 3;
}

function about(axis: number[], angle: number): Turn
{
    const [x, y, z] = normalized(axis) as [number, number, number];
    const cos = Math.cos(angle);
    const sin = Math.sin(angle);
    const rest = 1 - cos;
    return [
        [rest * x * x + cos, rest * x * y - sin * z, rest * x * z + sin * y],
        [rest * x * y + sin * z, rest * y * y + cos, rest * y * z - sin * x],
        [rest * x * z - sin * y, rest * y * z + sin * x, rest * z * z + cos],
    ];
}

// The twenty faces: the triangles of corners two apart, each wound to face outwards.
function icosahedronFaces(): number[][]
{
    const found: number[][] = [];
    const near = (one: number, other: number): boolean => Math.abs(Math.hypot(...minus(corners[one]!, corners[other]!)) - 2) < 1e-6;

    for (let i = 0; i < corners.length; i++) {
        for (let j = i + 1; j < corners.length; j++) {
            for (let k = j + 1; k < corners.length; k++) {
                if (near(i, j) && near(j, k) && near(i, k)) {
                    const middle = [0, 1, 2].map((axis) => corners[i]![axis]! + corners[j]![axis]! + corners[k]![axis]!);
                    found.push(dot(cross(minus(corners[j]!, corners[i]!), minus(corners[k]!, corners[i]!)), middle) > 0 ? [i, j, k] : [i, k, j]);
                }
            }
        }
    }

    return found;
}

function minus(one: number[], other: number[]): number[]
{
    return one.map((value, index) => value - other[index]!);
}

function dot(one: number[], other: number[]): number
{
    return one[0]! * other[0]! + one[1]! * other[1]! + one[2]! * other[2]!;
}

function cross(one: number[], other: number[]): number[]
{
    return [one[1]! * other[2]! - one[2]! * other[1]!, one[2]! * other[0]! - one[0]! * other[2]!, one[0]! * other[1]! - one[1]! * other[0]!];
}

function normalized(vector: number[]): number[]
{
    const length = Math.hypot(...vector);
    return vector.map((value) => value / length);
}
