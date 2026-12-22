// A thing of the map's legend as it is drawn (GRD-7): a package's page code where it draws the kind, else a game's strokes where it gives them, else the
// engine's drawing of what it stands as; each drawing fenced, so that one that fails gives way to the next, down to a neutral box, while the map lives.
import { Component, type ComponentChildren } from "preact";
import type { ShownGrid } from "../data.ts";
import { type SquareCode, squareCodeFor, SquareCodes } from "../packages/page-code.tsx";
import { standsAs } from "./map.ts";
import { size } from "./paper.tsx";
import { Lying, Neutral, Thing } from "./things.tsx";

type Feature = ShownGrid["legend"][number];

/** Where a thing is drawn, in the map's units: its box, the top left of each of its squares and their names, the look of one of a row from the next. */
export interface DrawnAt
{
    x: number;
    y: number;
    w: number;
    h: number;
    cells: number[][];
    /** The name of each square of `cells`, as A1; none in the key. */
    squares?: string[];
    tone?: number;
}

/** The map's materials a drawing names, as the engine's drawMaterials: bodywork is the paint of a car's body, one of four by its tone. */
export const mapMaterials = ["wood", "dark-wood", "stone", "metal", "cloth", "glass", "paint", "leaf", "water", "fire", "paper", "ink", "line", "bodywork"] as const;

export type MapMaterial = (typeof mapMaterials)[number];

/**
 * A thing of the legend in its box: a package's page code where it draws a kind the game declares, else the strokes a game draws it with, one a footprint for
 * a thing with a size, else one a square, never stretched; where they fail, or the game gives none, the engine's drawing of what it stands as.
 */
export function Drawn({ feature, ...at }: { feature: Feature; } & DrawnAt)
{
    const engine = <EngineThing feature={feature} {...at} />;
    const { draw, box } = feature;
    const boxes = feature.footprint === undefined
        ? at.cells.map(([x, y], index) => ({ x, y, w: size, h: size, squares: at.squares?.[index] === undefined ? [] : [at.squares[index]] }))
        : [{ x: at.x, y: at.y, w: at.w, h: at.h, squares: (at.squares ?? []).filter((_, index) => within(at.cells[index], at)) }];
    // A drawing changed while the page is open draws anew, as a fixed one may work where the last failed.
    const strokes = draw === undefined || box === undefined ? engine : (
        <FallsBack key={draw.map((stroke) => stroke.d).join("|")} what={feature.kind} instead={`the engine's ${standsAs(feature)}`} to={engine}>
            <Strokes draw={draw} box={box} boxes={boxes} tone={at.tone ?? 0} />
        </FallsBack>
    );

    // Only a kind the game declares has a box, and only such a kind is drawn by page code: the data stay the source, the code is the more.
    if (box === undefined) {
        return strokes;
    }

    return (
        <SquareCodes.Consumer>
            {(codes: ReadonlyMap<string, SquareCode[]> | undefined) => {
                const code = squareCodeFor(codes, feature);
                return code === undefined ? strokes : (
                    <FallsBack
                        key={`${code.package} ${code.version}`}
                        what={`${feature.kind} (${code.package} ${code.version}'s page code)`}
                        instead={draw === undefined ? `the engine's ${standsAs(feature)}` : "the game's strokes"}
                        to={strokes}
                    >
                        <CodeDrawing code={code} kind={feature.kind} box={box} boxes={boxes} tone={at.tone ?? 0} />
                    </FallsBack>
                );
            }}
        </SquareCodes.Consumer>
    );
}

/** The classes that draw an element of a drawing in a material of the map, its outline as thick as the map's ink; the body's paint by `tone`, one of four. */
export function materialClass(name: string, tone: number): string
{
    if (!(mapMaterials as readonly string[]).includes(name)) {
        throw new Error(`${name} is not one of the map's materials, and a drawing names no colour: give one of ${mapMaterials.join(", ")}.`);
    }

    return name === "bodywork" ? `lm-draw bodywork tone-${tone % 4}` : `lm-draw ${name}`;
}

/** The engine's drawing of what a thing stands as, its like for a game's own; a box with its symbol where that fails too. */
export function EngineThing({ feature, x, y, w, h, cells, tone = 0 }: { feature: Feature; } & DrawnAt)
{
    const kind = standsAs(feature);
    return (
        <FallsBack what={kind} instead="a box" to={<Neutral symbol={feature.symbol} x={x} y={y} w={w} h={h} />}>
            <Thing kind={kind} symbol={feature.symbol} x={x} y={y} w={w} h={h} cells={cells} tone={tone} />
        </FallsBack>
    );
}

/**
 * A fence round a drawing (GRD-7): what it throws, as a stroke that does not read, draws `to` in its place, said once in the console for whoever fixes it;
 * the rest of the map is drawn as ever.
 */
export class FallsBack extends Component<{ what: string; instead: string; to: ComponentChildren; children: ComponentChildren; }, { broken?: true; }>
{
    static getDerivedStateFromError(): { broken: true; }
    {
        return { broken: true };
    }

    componentDidCatch(error: unknown): void
    {
        const said = `${this.props.what}: its drawing on the map failed, and the map draws ${this.props.instead} in its place. ${error instanceof Error ? error.message : String(error)}`;

        if (!warned.has(said)) {
            warned.add(said);
            console.warn(said);
        }
    }

    render()
    {
        return this.state.broken === true ? this.props.to : this.props.children;
    }
}

/** Whether a path's d reads whole, as SVG reads it: a move first, then each command with whole groups of its numbers, an arc's two flags a 0 or a 1. */
export function pathReads(d: string): boolean
{
    let at = 0;

    const take = (pattern: RegExp): string | undefined => {
        pattern.lastIndex = at;
        const found = pattern.exec(d)?.[0];
        at = found === undefined ? at : pattern.lastIndex;
        return found;
    };

    // One group of a command's numbers, each after its separators, if any.
    const group = (letter: string, count: number): boolean =>
        Array.from({ length: count }).every((_, index) => {
            take(separators);
            return take(letter === "a" && (index === 3 || index === 4) ? arcFlag : number) !== undefined;
        });

    take(separators);

    if (at === d.length || take(commandLetter)?.toLowerCase() !== "m") {
        return false;
    }

    for (let letter = "m";;) {
        const count = commandNumbers[letter];

        // At least one group of its numbers, then more while a number comes before the next command.
        if (count > 0 && !group(letter, count)) {
            return false;
        }

        for (;;) {
            take(separators);

            if (count === 0 || at === d.length || /[A-Za-z]/.test(d[at])) {
                break;
            }

            if (!group(letter, count)) {
                return false;
            }
        }

        if (at === d.length) {
            return true;
        }

        const next = take(commandLetter);

        if (next === undefined) {
            return false;
        }

        letter = next.toLowerCase();
    }
}

// Each message said once in the console, however often the map draws.
const warned = new Set<string>();

// The numbers each command of a path takes, in a group that may repeat.
const commandNumbers: Record<string, number> = { m: 2, l: 2, h: 1, v: 1, c: 6, s: 4, q: 4, t: 2, a: 7, z: 0 };
const separators = /[\s,]*/y;
const commandLetter = /[MmLlHhVvCcSsQqTtAaZz]/y;
const number = /[+-]?(?:\d+\.?\d*|\.\d+)/y;
const arcFlag = /[01]/y;

/** A box a thing is drawn in, and the squares in it. */
interface DrawBox
{
    x: number;
    y: number;
    w: number;
    h: number;
    squares: string[];
}

/** Whether a square, by its top left, lies in a box. */
function within(cell: number[] | undefined, box: { x: number; y: number; w: number; h: number; }): boolean
{
    return cell !== undefined && cell[0] >= box.x && cell[0] < box.x + box.w && cell[1] >= box.y && cell[1] < box.y + box.h;
}

/**
 * A package's drawing of a kind in each box, on the kind's box fitted to it as a game's strokes are, inside the map's own SVG: given the page's props, the
 * squares it takes, its tone, the next for the next of a row of things of no size, and its materials.
 */
function CodeDrawing({ code, kind, box, boxes, tone }: { code: SquareCode; kind: string; box: [number, number]; boxes: DrawBox[]; tone: number; })
{
    const page = code.page();
    const Draw = code.draw;
    return (
        <>
            {boxes.map(({ x, y, w, h, squares }, index) => {
                const own = (tone + index) % 4;
                return (
                    <Lying key={`${x} ${y}`} x={x} y={y} w={w} h={h}>
                        {(width, length) => (
                            <svg width={width} height={length} viewBox={`0 0 ${box[0]} ${box[1]}`} overflow="visible">
                                <Draw {...page} kind={kind} box={box} squares={squares} tone={own} material={(name) => materialClass(name, own)} />
                            </svg>
                        )}
                    </Lying>
                );
            })}
        </>
    );
}

/**
 * A game's strokes, each in a material of the map, on their box fitted to each box given, turned a quarter where it lies wider than tall, the tone the next
 * for the next of a row of things of no size; a stroke that does not read, or names no material, throws.
 */
function Strokes({ draw, box, boxes, tone }: { draw: { d: string; material: string; }[]; box: [number, number]; boxes: { x: number; y: number; w: number; h: number; }[]; tone: number; })
{
    const unread = draw.find((stroke) => !pathReads(stroke.d));

    if (unread !== undefined) {
        throw new Error(`The stroke ${unread.d.slice(0, 40)} is not the d of an SVG path.`);
    }

    return (
        <>
            {boxes.map(({ x, y, w, h }, at) => (
                <Lying key={`${x} ${y}`} x={x} y={y} w={w} h={h}>
                    {(width, length) => (
                        <svg width={width} height={length} viewBox={`0 0 ${box[0]} ${box[1]}`} overflow="visible">
                            {draw.map((stroke, index) => <path key={index} d={stroke.d} class={materialClass(stroke.material, tone + at)} />)}
                        </svg>
                    )}
                </Lying>
            ))}
        </>
    );
}
