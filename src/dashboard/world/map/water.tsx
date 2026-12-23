// The water of the world map: the painted one on the hexes, as one body with its shore by hand (D-637); the lakes and the seas drawn by their circle; the
// town's edge where the painting stops at it (CIT-3), and a real city's own water up to there (CIT-12).
import type { MapPoint } from "../../data.ts";
import type { RealCity } from "../town/real/city.ts";
import { seeded } from "./courses.ts";
import type { Hex } from "./fog.ts";
import { type Geography, hexKey, hexNeighbours, hexOfPoint, ownCircle, type Region } from "./geography.ts";
import type { Area, MapLayout } from "./layout.ts";
import { hexPoints, type MapScreen, onScreen } from "./screen.ts";
import { waterAsCircles } from "./view.ts";

// From how wide a town on the screen, in pixels of radius, the water by it is drawn by its shore; how much that shore swells past its circle at most.
const shoreFrom = 20;
const shoreSwell = 0.05;

/** The painted water on the hexes of a grid. */
export interface Shore
{
    across: number;
    /** Its edge as an SVG path, in km, and that of the region chosen alone, empty when none is. */
    path: string;
    chosen: string;
    /** The transform of those paths, from km to the screen. */
    toScreen: string;
    /** The hexes it lies on or touches: the grid goes on over it, and the fog over what the character does not know. */
    hexes: Hex[];
}

/** A lake or a sea drawn by its circle: its edge on the screen, as an SVG path. */
export interface CircledWater
{
    name: string;
    path: string;
}

/** A town open on the screen, with its real city where it is one and its streets have come. */
export interface OpenTown
{
    town: Area;
    city?: RealCity | undefined;
}

/**
 * The lakes and the seas drawn by their circle: near, as their hexes are the land's around them; so is the water touching a town on the screen, as a bay would
 * otherwise fill a whole hex and the town with it, and its shore by the town is drawn by hand. Water the master paints keeps its hexes, and its own circle,
 * where it has one, is its shore by a town (CIT-3, D-637).
 */
export function circledWater(layout: MapLayout, screen: MapScreen): CircledWater[]
{
    const { view } = screen;
    const seenTowns = layout.towns.filter((town) => town.radius * view.s >= shoreFrom && onScreen(town, screen));
    const byTown = (circle: Area): boolean => seenTowns.some((town) => Math.hypot(circle.x - town.x, circle.y - town.y) < circle.radius + town.radius);
    return layout.regions.flatMap((region) => {
        const circle = region.biome === "water" ? ownCircle(region) : undefined;

        if (circle === undefined || !(byTown(circle) || (region.painted === undefined && waterAsCircles(view.s)))) {
            return [];
        }

        return [{ name: circle.name, path: `${screen.line(byTown(circle) ? shoreOf(circle) : circleOf(circle, 96))}Z` }];
    });
}

/** The painted water of the hexes drawn; none where the master painted none. */
export function shoreOn(geography: Geography, across: number, hexes: Hex[], chosen: Region | undefined, { view, width, height }: MapScreen): Shore | undefined
{
    const path = geography.shore(across);

    if (path === "") {
        return undefined;
    }

    const wet = geography.water(across);

    const byWater = (hex: Hex): boolean => {
        const at = hexOfPoint(hex, across);
        return [at, ...hexNeighbours(at)].some((one) => wet.has(hexKey(one.column, one.row)));
    };

    return {
        across,
        path,
        chosen: chosen?.biome === "water" && chosen.painted !== undefined ? geography.shore(across, chosen.name) : "",
        toScreen: `matrix(${view.s} 0 0 ${-view.s} ${width / 2 - view.x * view.s} ${height / 2 + view.y * view.s})`,
        hexes: hexes.filter(byWater),
    };
}

/** What the water's drawing refers to: the ink of its shore, and where it is and is not, so that it meets the circles and the towns. */
export function ShoreMasks({ shore, circled, towns, transform, screen }: { shore: Shore | undefined; circled: boolean; towns: OpenTown[]; transform: string; screen: MapScreen; })
{
    const { X, Y, view, width, height } = screen;
    const area = { maskUnits: "userSpaceOnUse", x: 0, y: 0, width, height } as const;
    return (
        <>
            {/* The same ink for the painted water, over the screen alone: its body runs far past it, as a sea does. */}
            <filter id="map-shore-ink" filterUnits="userSpaceOnUse" x={-20} y={-20} width={width + 40} height={height + 40}>
                <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves={2} seed={4} />
                <feDisplacementMap in="SourceGraphic" scale={2.2} />
            </filter>
            {/* Where the painted water is, out of the towns; the painting stops at a town's circle, inside which its own drawing holds. */}
            {shore !== undefined && circled && (
                <mask id="map-dry" {...area}>
                    <rect width={width} height={height} fill="white" />
                    <g filter="url(#map-shore-ink)">
                        <path class="dry-mask" d={shore.path} transform={shore.toScreen} />
                    </g>
                    {towns.map(({ town }) => <circle key={town.name} cx={X(town.x)} cy={Y(town.y)} r={town.radius * view.s} fill="white" />)}
                </mask>
            )}
            {shore !== undefined && towns.length > 0 && (
                <mask id="map-towns-cut" {...area}>
                    <rect width={width} height={height} fill="white" />
                    {towns.map(({ town }) => <circle key={town.name} cx={X(town.x)} cy={Y(town.y)} r={Math.max(0, town.radius * view.s - 1.5)} fill="black" />)}
                </mask>
            )}
            {shore !== undefined && towns.length > 0 && (
                <mask id="map-wet" {...area}>
                    <g filter="url(#map-shore-ink)">
                        <path class="wet-mask" d={shore.path} transform={shore.toScreen} />
                    </g>
                    {towns.map(({ town, city }) => city?.areas.has("water") === true && <path key={town.name} class="real-water-cut" d={city.areas.get("water")} transform={transform} />)}
                </mask>
            )}
        </>
    );
}

/** The painted water, its shore stopping at the open towns; `strength` is the grid's, `transform` the real cities' lines'. */
export function PaintedWater({ shore, towns, strength, transform, screen }: { shore: Shore; towns: OpenTown[]; strength: number; transform: string; screen: MapScreen; })
{
    const { X, Y, view } = screen;
    return (
        <>
            <g class="painted-water" mask={towns.length === 0 ? undefined : "url(#map-towns-cut)"}>
                <g filter="url(#map-shore-ink)">
                    <path class="shore-line" d={shore.path} transform={shore.toScreen} />
                    <path class="shore-water" d={shore.path} transform={shore.toScreen} />
                </g>
                {shore.chosen !== "" && <path class="shore-chosen" d={shore.chosen} transform={shore.toScreen} filter="url(#map-shore-ink)" />}
                {/* Over the water and its gold, the fog of what the character does not know: no shore shows through it. */}
                {shore.hexes.map((hex, index) => <polygon key={index} class={hex.lit ? "hex-grid" : "hex fogged"} stroke-opacity={hex.lit && strength < 1 ? strength.toFixed(2) : undefined} points={hexPoints(hex, shore.across, screen)} />)}
            </g>
            {/* A real city's water to its edge, under the town's fading rim, so that its sea and the painted one are one. */}
            {towns.map(({ town, city }, index) =>
                city?.areas.has("water") === true && (
                    <g key={town.name} class="real-sea" clip-path={`url(#map-town-${index})`}>
                        <path class="real-water" d={city.areas.get("water")} transform={transform} />
                    </g>
                )
            )}
            {/* Where the painting stops at a town by the water, the town's edge is the shore; never where the real city's own water meets it. */}
            {towns.length > 0 && (
                <g class="town-shores" mask="url(#map-wet)">
                    {towns.map(({ town }) => <circle key={town.name} class="town-shore" cx={X(town.x)} cy={Y(town.y)} r={town.radius * view.s} filter="url(#map-shore-ink)" />)}
                </g>
            )}
        </>
    );
}

/** The lakes and the seas by their circle, all their edges under all their water, so that where two meet, or one meets the painted water, they read as one shore. */
export function WaterCircles({ waters, dry, chosen }: { waters: CircledWater[]; dry: boolean; chosen: string | undefined; })
{
    return (
        <g class="water-circles" mask={dry ? undefined : "url(#map-dry)"}>
            {waters.map((water) => <path key={water.name} class="water-edge" d={water.path} filter="url(#map-ink)" />)}
            {waters.map((water) => <path key={water.name} class={`water-body${water.name === chosen ? " selected" : ""}`} d={water.path} filter="url(#map-ink)" />)}
        </g>
    );
}

/** A circle as a polygon of `steps` corners, in km. */
function circleOf(area: Area, steps: number): MapPoint[]
{
    return Array.from({ length: steps }, (_, index) => ({ x: area.x + area.radius * Math.cos(index / steps * Math.PI * 2), y: area.y + area.radius * Math.sin(index / steps * Math.PI * 2) }));
}

/**
 * The shore of a sea or a lake by a town, as drawn by hand: its circle swelling in slow waves, never inside it, so that the town's blocks still end at the
 * water. Seeded by its name: the same at every drawing.
 */
function shoreOf(area: Area): MapPoint[]
{
    const random = seeded(area.name);
    const waves = [3, 7, 13, 23].map((times) => ({ times, phase: random() * Math.PI * 2, weight: (0.5 + random()) * 3 / times }));
    const total = waves.reduce((sum, wave) => sum + wave.weight, 0);
    return Array.from({ length: 180 }, (_, index) => {
        const angle = index / 180 * Math.PI * 2;
        const swell = waves.reduce((sum, wave) => sum + wave.weight * (1 + Math.sin(angle * wave.times + wave.phase)) / 2, 0) / total;
        const radius = area.radius * (1 + shoreSwell * swell);
        return { x: area.x + radius * Math.cos(angle), y: area.y + radius * Math.sin(angle) };
    });
}
