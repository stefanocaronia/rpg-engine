// The kinds of square a game adds to a place's map, or whose drawing it changes (GRD-7): only things, each standing as one of the engine's, its drawing in
// strokes of the map's materials; checked against the engine's lists, and what the page draws them with.
import { drawMaterials, groundKinds, thingKinds, thingSizes } from "./looks.ts";
import { pathReads } from "./path.ts";

/** A kind of square as a game declares it, read (GRD-7): the engine's thing it stands as, its strokes, its size in metres. */
export interface DeclaredKind
{
    like?: string;
    draw?: { d: string; material: string; }[];
    size?: { width: number; length: number; };
}

/** What the page draws a kind of a map's legend with beyond its name (GRD-7): what a game gives it, and how many squares its size takes. */
export interface KindLook
{
    /** The squares one takes, across and along, from its size and the system's square; only for a thing with a size. */
    footprint?: [number, number];
    /** For a game's own kind, the engine's thing it stands as and is drawn as where its drawing fails. */
    like?: string;
    /** The strokes a game draws it with, the engine's thing included. */
    draw?: { d: string; material: string; }[];
    /** The box a kind the game declares is drawn in, by its strokes or its package's page code: 20 to a metre, front at the top. */
    box?: [number, number];
}

/** The most kinds one package, or the campaign, declares. */
export const mostSquareKinds = 30;

// The box of a thing without a size: a square, 40 by 40; 20 units to a metre of a size.
const squareBox = 40;
const unitsPerMetre = 20;

/** What is wrong with a package's or the campaign's square-kinds as written (GRD-7), each as a sentence that says how to fix it; only what the engine's lists decide. */
export function squareKindsIssues(declared: unknown): string[]
{
    if (!isMap(declared)) {
        return [];
    }

    const many = Object.keys(declared).length > mostSquareKinds ? [`square-kinds: give at most ${mostSquareKinds} kinds, each a thing of the game's own`] : [];
    return [...many, ...Object.entries(declared).flatMap(([name, entry]) => squareKindIssues(name, entry))];
}

/** What is wrong with one kind as written (GRD-7): ground or a structure, an engine's thing given more than its drawing, a like that is no thing, a stroke that does not read, a material the map lacks. */
export function squareKindIssues(name: string, entry: unknown): string[]
{
    const where = `square-kinds.${name}`;

    if (!isMap(entry)) {
        return [];
    }

    if (groundKinds.includes(name)) {
        return [`${where}: ${name} is ground or a structure, which the page draws by its neighbours, and a game adds or redraws only things: take it away`];
    }

    const engine = thingKinds.includes(name);
    const strokes = Array.isArray(entry.draw)
        ? entry.draw.flatMap((stroke, index) => {
            const { d, material } = isMap(stroke) ? stroke : {};
            return [
                ...(typeof d !== "string" || pathReads(d)
                    ? []
                    : [`${where}.draw.${index}.d: it does not read as the d of an SVG path, and the page would draw the engine's thing in its place: begin with a move, and give each command all its numbers, such as M4 4h32v32h-32Z`]),
                ...(typeof material !== "string" || (drawMaterials as readonly string[]).includes(material)
                    ? []
                    : [`${where}.draw.${index}.material: ${material} is not one of the map's materials, and a drawing names no colour: give one of ${drawMaterials.join(", ")}`]),
            ];
        })
        : [];

    if (engine) {
        const more = ["like", "size"].filter((key) => entry[key] !== undefined);
        return [
            ...(more.length === 0 ? [] : [`${where}: ${name} is one of the engine's things, and a game changes only its drawing: take away ${more.join(" and ")}`]),
            ...(entry.draw === undefined ? [`${where}: give draw, the strokes that take the place of the engine's drawing of ${name}, or take the entry away`] : []),
            ...strokes,
        ];
    }

    const like = entry.like;
    const unlike = like === undefined
        ? [`${where}: give like, one of the engine's things, which it stands on the squares as and is drawn as where its own drawing fails, such as like: pillar`]
        : typeof like === "string" && !thingKinds.includes(like)
        ? [`${where}.like: ${like} is not one of the engine's things: give one of ${thingKinds.join(", ")}`]
        : [];
    return [...unlike, ...strokes];
}

/** The kinds the map draws as the game gives them (GRD-7), without one it refuses, as one of a game system's own written wrongly. */
export function playedKinds(declared: Record<string, DeclaredKind>): Record<string, DeclaredKind>
{
    return Object.fromEntries(Object.entries(declared).filter(([name, kind]) => squareKindIssues(name, kind).length === 0));
}

/** What the page draws a kind with beyond its name (GRD-7), on a map whose square is so many metres; nothing for ground, or for a kind neither the engine nor the game has. */
export function kindLook(kind: string, played: Record<string, DeclaredKind>, square: number): KindLook
{
    const own = Object.hasOwn(played, kind) ? played[kind] : undefined;
    const size = own?.size ?? sizeOf(own?.like ?? kind);
    return {
        ...(size === undefined ? {} : { footprint: [squaresOf(size.width, square), squaresOf(size.length, square)] }),
        ...(own?.like === undefined ? {} : { like: own.like }),
        ...(own?.draw === undefined ? {} : { draw: own.draw }),
        ...(own === undefined ? {} : { box: size === undefined ? [squareBox, squareBox] : [Math.round(size.width * unitsPerMetre), Math.round(size.length * unitsPerMetre)] }),
    };
}

/** The size of one of the engine's things, when it has one. */
function sizeOf(kind: string): { width: number; length: number; } | undefined
{
    return Object.hasOwn(thingSizes, kind) ? thingSizes[kind] : undefined;
}

/** How many squares a length takes (GRD-7): the nearest whole number, never less than one. */
function squaresOf(metres: number, square: number): number
{
    return Math.max(1, Math.round(metres / square));
}

function isMap(value: unknown): value is Record<string, unknown>
{
    return value !== null && typeof value === "object" && !Array.isArray(value);
}
