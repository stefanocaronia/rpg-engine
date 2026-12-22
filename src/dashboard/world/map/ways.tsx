// The ways drawn on the world map: each by its kind, in the order they are drawn, the rivers under the roads and a town's streets over them, joined where
// they meet; a river's width as it nears.
import type { VNode } from "preact";
import type { MapPoint } from "../../data.ts";
import { blocksFrom, streetLeast, streetWeights, wayWidths } from "../town/blocks.ts";
import type { RealWayParts } from "../town/real/drawing.tsx";
import { cutLine, waterWidths, type WayShape } from "./courses.ts";
import { fading, pathOf, riverOutline } from "./screen.ts";
import { worldNearest } from "./view.ts";

// The ways in the order they are drawn, the rivers under the roads and a town's streets over them.
const wayOrder = ["river", "canal", "road", "path", "avenue", "street", "stairs", "alley"];

export function wayLook(kind: string): string
{
    return wayOrder.includes(kind) ? kind : "other";
}

export function wayRank(kind: string): number
{
    const rank = wayOrder.indexOf(wayLook(kind));
    return rank < 0 ? wayOrder.length : rank;
}

/**
 * A way drawn by hand, in the map's ink: a road as two lines, a path dashed, a river in water widening toward its mouth, outlined in ink; a town's street as a
 * line by its kind, a canal in water; its tails fade into the fog, as long on the screen near as from far.
 */
export function WayDrawing({ way, look, screen, weight, s }: { way: WayShape; look: string; screen: (points: MapPoint[]) => MapPoint[]; weight: number; s: number; })
{
    const { under, over } = wayParts(way, look, screen, weight, s);
    return (
        <g class={`way-drawing ${look}`}>
            {under}
            {over}
        </g>
    );
}

/**
 * With a town open, the ways as a road map draws them: the water first, then the land, each in two passes, every edge and then every paving, so that where
 * two meet their pavings join and only their outer sides keep an edge; a street crossing a canal passes over it as a bridge.
 */
export function WaysJoined(
    { ways, screen, weight, s, real }: {
        ways: WayShape[];
        screen: (points: MapPoint[]) => MapPoint[];
        weight: number;
        s: number;
        /** The real cities' ways (CIT-12), each under the fading edge of its town, joined with the page's. */
        real: ({ mask: string; } & RealWayParts)[];
    },
)
{
    const parts = ways.map((way) => ({ water: ["river", "canal"].includes(wayLook(way.kind)), ...wayParts(way, wayLook(way.kind), screen, weight, s) }));
    const ofReal = (water: boolean, pass: "under" | "over") =>
        real.map((city, index) => {
            const some = city[water ? "water" : "land"][pass];
            return some.length === 0 ? null : <g key={`real ${index}`} mask={city.mask}>{some}</g>;
        });
    return (
        <g class="ways-joined">
            {[true, false].map((water) => {
                const some = parts.filter((part) => part.water === water);
                return (
                    <g key={water ? "water" : "land"}>
                        {ofReal(water, "under")}
                        {some.map((part) => part.under)}
                        {ofReal(water, "over")}
                        {some.map((part) => part.over)}
                    </g>
                );
            })}
        </g>
    );
}

/** A way's drawing in two parts: what goes under every way met, its tails and its edges, and what goes over, its paving or its water. */
function wayParts(way: WayShape, look: string, screen: (points: MapPoint[]) => MapPoint[], weight: number, s: number): { under: VNode[]; over: VNode[]; }
{
    const course = screen(way.course);
    const d = pathOf(course);
    const river = riverWidth(s, weight);
    const canal = Math.max(2.5 * weight, waterWidths.canal / 1000 * s);
    const street = ["avenue", "street", "alley", "stairs"].includes(look);
    const wide = Math.max(streetLeast[look] ?? 0, (wayWidths[look] ?? 0.01) * s);
    const tails = way.tails.flatMap((tail) =>
        fading(screen(s <= worldNearest ? tail.course : cutLine(tail.course, lengthOfRun(tail.course) * worldNearest / s))).map((piece, index) => (
            <path
                key={`${tail.from} ${index}`}
                class={`tail ${look}`}
                d={pathOf(piece.points)}
                stroke-opacity={piece.opacity.toFixed(2)}
                stroke-width={look === "river" ? (tail.from === "before" ? river.from : Math.max(4.4 * weight, river.from)) : look === "canal" ? canal : (look === "road" ? 2.2 : 1.3) * weight}
            />
        ))
    );
    const under = [
        ...tails,
        ...(look === "canal" ? [<path key="edge" class="canal-edge" d={d} stroke-width={canal + 2} />] : []),
        ...(look === "road" ? [<path key="edge" class="road-ink" d={d} stroke-width={3.8 * weight} filter="url(#map-ink)" />] : []),
        // A street near, among the blocks: paved between edges of ink, never as thin as the blocks' lanes, which have no ink and no name.
        ...(street && s >= blocksFrom ? [<path key="edge" class="street-edge" d={d} stroke-width={wide + Math.max(2, wide * 0.16)} />] : []),
    ];
    const over = [
        ...(look === "river" ? [<path key="water" class="river-water" d={riverOutline(course, river.from, river.to)} filter="url(#map-ink)" />] : []),
        ...(look === "canal" ? [<path key="water" class="canal-water" d={d} stroke-width={canal} />] : []),
        ...(look === "road" ? [<path key="paper" class="road-paper" d={d} stroke-width={1.5 * weight} />] : []),
        ...(look === "path" || look === "other" ? [<path key="ink" class={`${look}-ink`} d={d} stroke-width={1.4 * weight} filter="url(#map-ink)" />] : []),
        ...(street && s < blocksFrom ? [<path key="ink" class={`${look}-ink`} d={d} stroke-width={streetWeights[look] * weight} />] : []),
        ...(street && s >= blocksFrom ? [<path key="paving" class={`street-paving ${look}`} d={d} stroke-width={wide} />] : []),
        ...(look === "stairs" && s >= blocksFrom ? [<path key="steps" class="street-steps" d={d} stroke-width={wide} />] : []),
    ];
    return { under, over };
}

/** How wide a river is drawn at its source and at its mouth, in pixels: by hand from far, its width in metres near (waterWidths). */
export function riverWidth(s: number, weight: number): { from: number; to: number; }
{
    const metres = waterWidths.river / 1000 * s;
    return { from: Math.max(1.6 * weight, metres), to: Math.max(4.6 * weight, metres) };
}

/** How long a line is, in the units of its points. */
export function lengthOfRun(points: MapPoint[]): number
{
    return points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
}
