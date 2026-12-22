// A real city drawn (CIT-12): in place of the blocks its water, its shore inked, and parks, with no edge where their tiles cut them, and its railways; with the ways, its
// streets as the town's own are drawn, ink lines far and paved between edges near, so that real and invented ways join as on a road map. Its lines stay in km
// under one transform, made once for each version of them: moving the map changes the transform, and which squares of lines are in sight, alone.
import type { VNode } from "preact";
import { waterWidths } from "../../map/courses.ts";
import type { MapView } from "../../map/view.ts";
import { streetLeast, streetWeights, wayWidths } from "../blocks.ts";
import { isWaterKind, type KmBox, piecesIn, type RealCity, realShown, realWayOrder, shoresIn } from "./city.ts";

// How heavy a real city's ways are far, against an invented town's: a real city has many more of them; from how near, in pixels a km, they are paved, later
// than an invented town's, as a real city's streets would make a paving of the whole town.
const farShare = 0.6;
export const pavedFrom = 180;
// From how near a railway is drawn as tracks, with their ties: a yard's tracks are a few metres apart.
const railTiesFrom = 500;

/** The transform that turns km of the map, north up, into pixels of the screen. */
export function realTransform(view: MapView, size: { width: number; height: number; }): string
{
    const { x, y, s } = view;
    return `matrix(${s} 0 0 ${-s} ${size.width / 2 - x * s} ${size.height / 2 + y * s})`;
}

/** A real city's ground, where an invented town has its blocks: its water and parks, and its railways over them. */
export function RealGround({ city, index, view, sight, transform }: { city: RealCity; index: number; view: MapView; sight: KmBox; transform: string; })
{
    // One pattern for each town open, as two real cities may be on the screen together.
    const parkId = `map-real-park-${index}`;
    const water = city.areas.get("water");
    const park = city.areas.get("park");
    const railNear = view.s >= railTiesFrom;
    const rails = piecesIn(city, "rail", sight);
    const shores = shoresIn(city, sight);
    // The park's trees as the blocks' pattern draws them, kept their size on the screen under the transform in km.
    const trees = `scale(${1 / view.s} ${-1 / view.s})`;
    return (
        <g class="real-ground">
            <defs>
                <pattern id={parkId} class="hatch fabric-park" width={12} height={12} patternUnits="userSpaceOnUse" patternTransform={trees}>
                    <rect class="hatch-ground" width={12} height={12} />
                    <circle class="hatch-tree" cx={3} cy={3} r={1.8} />
                    <circle class="hatch-tree" cx={9} cy={9} r={1.5} />
                </pattern>
            </defs>
            <g transform={transform}>
                {park !== undefined && <path class="real-park" d={park} fill={`url(#${parkId})`} />}
                {/* The shores the engine works out, under the water: where one runs inside other water, as where two extracts overlap, the water covers it. */}
                {shores.map((piece) => <path key={piece.square} class="real-water-edge" d={piece.d} vector-effect="non-scaling-stroke" />)}
                {water !== undefined && <path class="real-water" d={water} />}
                {railNear
                    ? rails.map((piece) => (
                        <g key={piece.square}>
                            <path class="rail-bed" d={piece.d} stroke-width={2.6} vector-effect="non-scaling-stroke" />
                            <path class="rail-ties" d={piece.d} stroke-width={1.2} vector-effect="non-scaling-stroke" />
                        </g>
                    ))
                    // Far, a pale band with a soft edge, every edge under every band: a yard's tracks side by side join into one band, as the ties would make
                    // them a dark mass.
                    : (["rail-edge", "rail-band"] as const).map((className) => (
                        <g key={className}>
                            {rails.map((piece) => <path key={piece.square} class={className} d={piece.d} stroke-width={className === "rail-edge" ? 3.4 : 2} vector-effect="non-scaling-stroke" />)}
                        </g>
                    ))}
            </g>
        </g>
    );
}

/** What a real city's ways draw in each pass, as WaysJoined draws a town's. */
export interface RealWayParts
{
    water: { under: VNode[]; over: VNode[]; };
    land: { under: VNode[]; over: VNode[]; };
}

/**
 * A real city's ways in two passes for each of water and land, as WaysJoined draws a town's: what goes under every way met, the edges, and what goes over, the
 * paving and the water; a square's ground with the streets', so that they open on it with no edge between; far, the ways as ink lines by kind. Only the kinds the zoom shows (realShown), and only their squares in sight.
 */
export function realWayParts(city: RealCity, view: MapView, sight: KmBox, weight: number, transform: string): RealWayParts
{
    const { s } = view;
    const near = s >= pavedFrom;
    const pass = (key: string, kinds: { kind: string; className: string; width: number; }[]): VNode[] =>
        kinds.length === 0 ? [] : [
            <g key={key} transform={transform}>
                {kinds.flatMap(({ kind, className, width }) =>
                    piecesIn(city, kind, sight).map((piece) => <path key={`${className} ${kind} ${piece.square}`} class={className} d={piece.d} stroke-width={width.toFixed(2)} vector-effect="non-scaling-stroke" />)
                )}
            </g>,
        ];
    const water = [...city.lines.keys()].filter(isWaterKind).map((kind) => ({ kind, className: "real-water-line", width: Math.max(2, (waterWidths[kind] ?? 14) / 1000 * s) }));
    const ways = realWayOrder().filter((kind) => city.lines.has(kind) && realShown(kind, s)).map((kind) => ({ kind, wide: Math.max(streetLeast[kind] ?? 0, (wayWidths[kind] ?? 0.01) * s) }));
    // A square is there as soon as its streets are paved: its edge under every way, its ground over their edges and under their pavings.
    const square = near ? city.areas.get("square") : undefined;
    const ground = (className: string): VNode[] =>
        square === undefined ? [] : [
            <g key={className} transform={transform}>
                <path class={className} d={square} vector-effect="non-scaling-stroke" />
            </g>,
        ];
    const over = near
        ? ways.flatMap(({ kind, wide }) => [{ kind, className: `street-paving ${kind}`, width: wide }, ...(kind === "stairs" ? [{ kind, className: "street-steps", width: wide }] : [])])
        : ways.map(({ kind }) => ({ kind, className: `${kind}-ink`, width: (streetWeights[kind] ?? 1.3) * weight * farShare }));
    return {
        water: { under: [], over: pass("water", water) },
        land: {
            under: near ? [...ground("real-square-edge"), ...pass("edges", ways.map(({ kind, wide }) => ({ kind, className: "street-edge", width: wide + Math.max(2, wide * 0.16) })))] : [],
            over: [...ground("real-square"), ...pass("pavings", over)],
        },
    };
}
