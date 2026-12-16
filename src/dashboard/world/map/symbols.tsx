// The places' symbols on the world map: a disc with the picture of its kind, in four sizes, a dot in a town still small; how much a place's name weighs;
// the look of a biome.
import type { MapPlace } from "../../data.ts";
import { Glass } from "../../parts/glass.tsx";
import { biomes, placeKinds, symbolRadius } from "../../parts/map-symbols.ts";
import type { Area, MapLayout, Spot } from "./layout.ts";

/** A place's symbol by its kind: a disc with its picture, in four sizes; a kind the page does not know, a plain dot; `tiny`, a dot in a town still small. */
export function PlaceSymbol({ spot, x, y, chosen, tiny = false }: { spot: Spot; x: number; y: number; chosen: boolean; tiny?: boolean; })
{
    const kind = spot.kind === undefined ? undefined : placeKinds[spot.kind];
    const { r } = symbolOf(spot);
    const scale = r * 1.62 / 24;
    return (
        <g class={`spot size-${tiny ? "tiny" : kind?.size ?? "dot"}${chosen ? " selected" : ""}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} data-place={spot.name}>
            {tiny ? <circle class="spot-dot" r={2.5} /> : kind === undefined ? <circle class="spot-dot" r={4} /> : (
                // A place's symbol is a token under glass, its shadow on the paper.
                <g filter="url(#map-drop)">
                    <circle class="spot-disc" r={r} />
                    <path class="spot-glyph" transform={`translate(${-12 * scale} ${-12 * scale}) scale(${scale})`} d={kind.glyph} />
                    <Glass r={r} prefix="map" />
                </g>
            )}
            <circle class="spot-hit" r={tiny ? 8 : Math.max(r, 16)} />
        </g>
    );
}

/** The look of a biome: its own when the page draws it, the bare land for none, another for one it does not know. */
export function biomeLook(biome: string | undefined): string
{
    return biome === undefined ? "open" : biomes[biome] !== undefined ? biome : "unknown-biome";
}

/** The kind a place is drawn with: its own; a town without one, a town's. */
export function kindOf(spot: MapPlace, layout: MapLayout): string | undefined
{
    return spot.kind ?? (layout.towns.includes(spot as Area) ? "town" : undefined);
}

function symbolOf(spot: MapPlace): { r: number; }
{
    const kind = spot.kind === undefined ? undefined : placeKinds[spot.kind];
    return { r: kind === undefined ? 5 : symbolRadius[kind.size] };
}

export function radiusOf(spot: Spot, tiny: boolean): number
{
    return tiny ? 3 : symbolOf(spot.kind === undefined && spot.radius !== undefined ? { ...spot, kind: "town" } : spot).r;
}

/** How much a place's name weighs for its room: the party's place, then the larger kinds, then those holding more. */
export function weightOf(spot: Spot, layout: MapLayout, isParty: boolean): number
{
    return (isParty ? 100 : 0) + (placeKinds[kindOf(spot, layout) ?? ""]?.size ?? -1) * 20 + layout.inside(spot.name).length * 5;
}
