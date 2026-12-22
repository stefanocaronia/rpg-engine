// A town open on the world map (CIT-7, CIT-8, D-619, D-622): fog over it; the quarters the character knows as tiles in the tone and the hatching of their
// fabric; around the places and the ways it knows the ground lit, and on it, nearer, the blocks in the same tone and hatching, edged in ink; the edge fading,
// as a town with no walls in its data has none on the map. Drawing, never data: no names, no clicks, no houses.
import type { MapPoint } from "../../data.ts";
import type { MapView } from "../map/view.ts";
import { type Block, blocksOf, fabricLook, fabrics, placeReach, townLevel, type TownScene, wayReach, wayWidths } from "./blocks.ts";
import { area, centroid, circle, distance } from "./polygons.ts";
import { type RealCity, sightOf } from "./real/city.ts";
import { RealGround } from "./real/drawing.tsx";

/**
 * The hatching of each fabric, once in the map's defs, alone for the quarters' tiles and on the fabric's tone for the blocks, which so take one path: the
 * fabrics tell apart by shape too, never by colour alone.
 */
export function TownPatterns({ prefix = "map" }: { prefix?: string; })
{
    return (
        <>
            {fabrics.flatMap((fabric) =>
                [false, true].map((ground) => (
                    <pattern
                        key={`${fabric} ${ground}`}
                        id={`${prefix}-${ground ? "block" : "hatch"}-${fabric}`}
                        class={`hatch fabric-${fabric}`}
                        width={patternSizes[fabric]}
                        height={patternSizes[fabric]}
                        patternUnits="userSpaceOnUse"
                    >
                        {ground && <rect class="hatch-ground" width={patternSizes[fabric]} height={patternSizes[fabric]} />}
                        {hatchOf(fabric)}
                    </pattern>
                ))
            )}
        </>
    );
}

/** What a town's drawing weighed: the blocks and the cells it looked at, and how many it had to make anew. */
export interface TownWeight
{
    blocks: number;
    cells: number;
    made: number;
}

/** A town open, at the level its zoom asks for. `weigh` is told what it drew. */
export function TownDrawing(
    { scene, index, view, size, line, X, Y, chosen, weigh, real, transform }: {
        scene: TownScene;
        index: number;
        view: MapView;
        size: { width: number; height: number; };
        line: (points: MapPoint[]) => string;
        X: (x: number) => number;
        Y: (y: number) => number;
        chosen?: string | undefined;
        weigh?: ((weight: TownWeight) => void) | undefined;
        /** A real city (CIT-12): its ground in place of the blocks; "waiting" while its streets come, with no blocks meanwhile. */
        real?: RealCity | "waiting" | undefined;
        /** The transform of the real city's lines, from km to the screen. */
        transform: string;
    },
)
{
    const { town } = scene;
    const level = townLevel(view.s);
    const invented = real === undefined;
    const ring = `${line(circle(town, town.radius, 160))}Z`;
    // Where two quarters' tiles overlap the ground is the smaller's (CIT-8): the larger drawn first, and none of it under a smaller one that overlaps it.
    const tiles = [...scene.quarters].sort((first, second) => second.radius - first.radius).map((quarter) => ({ quarter, d: `${line(quarter.cell ?? circle(quarter, quarter.radius, 72))}Z` }));
    const over = tiles.map(({ quarter }, at) => tiles.slice(at + 1).filter((other) => other.quarter.radius < quarter.radius && distance(other.quarter, quarter) < other.quarter.radius + quarter.radius));
    const under = (at: number): { mask?: string; } => over[at].length === 0 ? {} : { mask: `url(#map-quarter-${index}-${at})` };
    const box = { left: view.x - size.width / 2 / view.s, right: view.x + size.width / 2 / view.s, low: view.y - size.height / 2 / view.s, high: view.y + size.height / 2 / view.s };
    const made = level === "scheme" || !invented ? { blocks: [], cells: 0, made: 0 } : blocksOf(scene, box, view.s);
    weigh?.({ blocks: made.blocks.length, cells: made.cells, made: made.made });
    // How far the ground is lit, on the screen: as the blocks are, never less than a few pixels.
    const reach = Math.max(8, placeReach * view.s);
    const [centre, edge] = [{ x: X(town.x), y: Y(town.y) }, town.radius * view.s];
    const lit = `url(#map-town-lit-${index})`;
    const polygonPath = (polygon: MapPoint[]): string => `${line(polygon)}Z`;
    return (
        <g class={`town level-${level}`}>
            <defs>
                <clipPath id={`map-town-${index}`}>
                    <path d={ring} />
                </clipPath>
                {/* The edge fades: more fog toward it, the blocks thinning (blocks.ts). */}
                <radialGradient id={`map-town-fade-${index}`} gradientUnits="userSpaceOnUse" cx={centre.x} cy={centre.y} r={edge}>
                    <stop offset="0.8" stop-color="#fff" />
                    <stop offset="1" stop-color="#fff" stop-opacity="0" />
                </radialGradient>
                <mask id={`map-town-edge-${index}`} maskUnits="userSpaceOnUse" x={0} y={0} width={size.width} height={size.height}>
                    <circle cx={centre.x} cy={centre.y} r={edge} fill={`url(#map-town-fade-${index})`} />
                </mask>
                <filter id={`map-town-soft-${index}`} x="-20%" y="-20%" width="140%" height="140%">
                    <feGaussianBlur stdDeviation={Math.max(2, reach * 0.3).toFixed(1)} />
                </filter>
                {tiles.map(({ quarter }, at) =>
                    over[at].length === 0 ? null : (
                        <mask key={quarter.name} id={`map-quarter-${index}-${at}`} maskUnits="userSpaceOnUse" x={0} y={0} width={size.width} height={size.height}>
                            <rect width={size.width} height={size.height} fill="#fff" />
                            {over[at].map((other) => <path key={other.quarter.name} d={other.d} fill="#000" />)}
                        </mask>
                    )
                )}
                <mask id={`map-town-lit-${index}`} maskUnits="userSpaceOnUse" x={0} y={0} width={size.width} height={size.height}>
                    <g filter={`url(#map-town-soft-${index})`}>
                        {scene.places.map((place, at) => <circle key={at} cx={X(place.x)} cy={Y(place.y)} r={reach} fill="#fff" />)}
                        {scene.ways.map((way, at) => (
                            <path
                                key={at}
                                d={line(way.course)}
                                fill="none"
                                stroke="#fff"
                                stroke-width={Math.max(10, ((wayWidths[way.kind] ?? 0.01) + wayReach * 2) * view.s)}
                                stroke-linecap="round"
                                stroke-linejoin="round"
                            />
                        ))}
                    </g>
                </mask>
            </defs>
            <g clip-path={`url(#map-town-${index})`} mask={`url(#map-town-edge-${index})`}>
                <path class="town-fog" d={ring} />
                {/* A quarter known is known ground: its tile, far in its tone and hatching, nearer only a breath of them where nothing is lit. */}
                {tiles.map(({ quarter, d }, at) => (
                    <g key={quarter.name} class={`fabric-${fabricLook(quarter.fabric)}`} {...under(at)}>
                        <path class="quarter" d={d} />
                        <path class="quarter-hatch" d={d} fill={`url(#map-hatch-${fabricLook(quarter.fabric)})`} />
                    </g>
                ))}
                <g mask={lit}>
                    <path class={`town-ground fabric-${fabricLook(town.fabric)}`} d={ring} />
                    {tiles.map(({ quarter, d }, at) => <path key={quarter.name} class={`town-ground fabric-${fabricLook(quarter.fabric)}`} d={d} {...under(at)} />)}
                </g>
                {tiles.map(({ quarter, d }, at) => (
                    <g key={quarter.name} {...under(at)}>
                        <path class="quarter-edge" d={d} filter="url(#map-ink)" />
                    </g>
                ))}
                {level !== "scheme" && invented && <TownBlocks blocks={made.blocks} s={view.s} polygonPath={polygonPath} />}
                {real !== undefined && real !== "waiting" && <RealGround city={real} index={index} view={view} sight={sightOf(view, size)} transform={transform} />}
                {tiles.filter(({ quarter }) => quarter.name === chosen).map(({ d }) => <path key="chosen" class="quarter-edge selected" d={d} />)}
            </g>
            {town.name === chosen && <path class="town-limit selected" d={ring} />}
        </g>
    );
}

/**
 * The blocks, one path a fabric so that a big town stays light: in the tone of their fabric, edged in ink, and its hatching over them, so that the fabrics
 * tell apart by shape too; near, a big block keeps a yard open in its middle.
 */
function TownBlocks({ blocks, s, polygonPath }: { blocks: Block[]; s: number; polygonPath: (polygon: MapPoint[]) => string; })
{
    const edge = Math.min(1.2, Math.max(0.5, s / 1200));
    const byFabric = new Map<string, Block[]>();

    for (const block of blocks) {
        byFabric.set(block.fabric, [...byFabric.get(block.fabric) ?? [], block]);
    }

    return (
        <g class="blocks">
            {[...byFabric].map(([fabric, some]) => {
                const d = some.map((block) => polygonPath(block.polygon) + (s >= yardsFrom ? yardOf(block, polygonPath) : "")).join("");
                return (
                    <g key={fabric} class={`fabric-${fabric}`}>
                        <path class={fabric === "neutral" ? "block plain" : "block"} d={d} stroke-width={edge} {...(fabric === "neutral" ? {} : { fill: `url(#map-block-${fabric})` })} />
                    </g>
                );
            })}
        </g>
    );
}

// From how near, in pixels a km, the yards show, smaller they would read as houses; from how big a block, in km², it keeps one, and how much of it the
// yard takes across.
const yardsFrom = 1000;
const yardFrom = 0.0016;
const yardShare = 0.45;

/** A big block's yard: its outline shrunk round its middle and turned the other way, so that the block's path leaves it open; none for a small one or a park. */
function yardOf(block: Block, polygonPath: (polygon: MapPoint[]) => string): string
{
    if (block.fabric === "park" || block.fabric === "market" || Math.abs(area(block.polygon)) < yardFrom) {
        return "";
    }

    const middle = centroid(block.polygon);
    return polygonPath(block.polygon.map((point) => ({ x: middle.x + (point.x - middle.x) * yardShare, y: middle.y + (point.y - middle.y) * yardShare })).reverse());
}

const patternSizes: Record<string, number> = { dense: 6, sparse: 9, market: 10, docks: 12, industrial: 8, park: 12, ruins: 10, slum: 5 };

/** A fabric's hatching, in the map's ink, or its trees for a park. */
function hatchOf(fabric: string)
{
    switch (fabric) {
        case "dense":
            return <path class="hatch-ink" d="M0 6L6 0" stroke-width={0.8} />;
        case "sparse":
            return <circle class="hatch-dot" cx={4.5} cy={4.5} r={0.9} />;
        case "market":
            return <rect class="hatch-ink" x={3} y={3} width={4} height={4} stroke-width={0.7} />;
        case "docks":
            return <path class="hatch-ink" d="M1 4h9 M4 10h7" stroke-width={1} />;
        case "industrial":
            return <path class="hatch-ink" d="M0 8L8 0 M-2 2L2 -2 M6 10L10 6" stroke-width={1.6} />;
        case "park":
            return (
                <>
                    <circle class="hatch-tree" cx={3} cy={3} r={1.8} />
                    <circle class="hatch-tree" cx={9} cy={9} r={1.5} />
                </>
            );
        case "ruins":
            return <path class="hatch-ink" d="M1 2h3 M6 2v3 M2 7h2 M7 8h2" stroke-width={0.9} />;
        default:
            return (
                <>
                    <circle class="hatch-dot" cx={1.5} cy={1.5} r={0.7} />
                    <circle class="hatch-dot" cx={4} cy={3.6} r={0.6} />
                </>
            );
    }
}
