// The world map's key: the ways, the trail and the party, the land's biomes and the fog, the kinds of place; and the names of the kinds of way.
import type { WorldMap } from "../../data.ts";
import { writing } from "../../kind.ts";
import { biomeLabel, biomes, fabricLabel, placeKindLabel, placeKinds } from "../../parts/map-symbols.ts";
import { t } from "../../text.ts";
import { fabricLook, fabrics } from "../town/blocks.ts";
import { TownPatterns } from "../town/drawing.tsx";
import { isWaterKind, type RealCity } from "../town/real/city.ts";
import type { MapLayout } from "./layout.ts";
import { biomeLook, PlaceSymbol } from "./symbols.tsx";
import { wayLook, wayRank } from "./ways.tsx";

/**
 * The key under the map: the ways, the trail and the party; the land's biomes, difficult terrain and the fog; the towns' fabrics and what is not explored
 * yet; the kinds of place on this map.
 */
export function Key({ map, layout, narrow, trail, passages, real }: { map: WorldMap; layout: MapLayout; narrow: boolean; trail: boolean; passages: boolean; real: RealCity[]; })
{
    // A passage is no line on the map: its ring says it (ROA-8). A real city on the map adds its kinds of way, its railways, water and parks (CIT-12).
    const realLines = real.flatMap((city) => [...city.lines.keys()]);
    const realAreas = new Set(real.flatMap((city) => [...city.areas.keys()]));
    const roadLooks = map.roads.filter((road) => road.kind !== "portal").map((road) => wayLook(road.kind));
    const ways = [...new Set([...roadLooks, ...realLines.filter((kind) => kind !== "rail").map(wayLook)])].sort((first, second) => wayRank(first) - wayRank(second));
    const rail = realLines.includes("rail");
    const water = realAreas.has("water") || realLines.some(isWaterKind) ? ["water"] : [];
    const lands = [...new Set([...layout.regions.map((region) => biomeLook(region.biome)), ...water])].filter((look) => look !== "open");
    // A town without a kind of its own is drawn as a town.
    const kindOf = (spot: MapLayout["spots"][number]): string | undefined => spot.kind ?? (layout.towns.some((town) => town.name === spot.name) ? "town" : undefined);
    const kinds = [...new Set(layout.spots.map((spot) => kindOf(spot)).map((kind) => (kind !== undefined && placeKinds[kind] !== undefined ? kind : "other")))];
    // The fabrics of the towns' quarters, in the hatching the map draws them with (CIT-8).
    const fabricsShown = fabrics.filter((fabric) => [...layout.towns, ...layout.quarters].some((area) => fabricLook(area.fabric) === fabric) || (fabric === "park" && realAreas.has("park")));
    return (
        <details class="map-key" open={!narrow}>
            <summary>{t("Key")}</summary>
            <div class={layout.towns.length > 0 ? "key-groups with-towns" : "key-groups"}>
                <div class="key-group">
                    <h4 class="eyebrow key-title">{t("Ways")}</h4>
                    <ul>
                        {ways.map((look) => (
                            <li key={look}>
                                <svg class="key-way" viewBox="0 0 30 16" aria-hidden="true">
                                    {look === "river" && <path class="river-water" d="M2 9.6Q8 5.8 15 8.2T28 6.6L28 9.6Q22 12 15 10.4T2 10.8Z" />}
                                    {look === "road" && (
                                        <>
                                            <path class="road-ink" d="M2 9q7-4 13-1t13-1" stroke-width={3.8} />
                                            <path class="road-paper" d="M2 9q7-4 13-1t13-1" stroke-width={1.5} />
                                        </>
                                    )}
                                    {(look === "path" || look === "other") && <path class={`${look}-ink`} d="M2 9q7-4 13-1t13-1" stroke-width={1.4} />}
                                    {look === "canal" && <path class="canal-water" d="M2 8h26" stroke-width={3} />}
                                    {["avenue", "street", "alley", "stairs"].includes(look) && <path class={`${look}-ink`} d="M2 8h26" stroke-width={{ avenue: 3.4, street: 2.2, alley: 1.3, stairs: 4 }[look]} />}
                                </svg>
                                {wayLabel(look)}
                            </li>
                        ))}
                        {rail && (
                            <li>
                                <svg class="key-way" viewBox="0 0 30 16" aria-hidden="true">
                                    <path class="rail-bed" d="M2 8h26" stroke-width={2.6} />
                                    <path class="rail-ties" d="M2 8h26" stroke-width={1.2} />
                                </svg>
                                {t("Railway")}
                            </li>
                        )}
                        {trail && (
                            <li>
                                <svg class="key-way" viewBox="0 0 30 16" aria-hidden="true">
                                    <path class="trail" d="M4 8h22" />
                                </svg>
                                {t("Your trail")}
                            </li>
                        )}
                        {/* A campaign for writing has no party on its map (AUT-6). */}
                        {!writing() && (
                            <li>
                                <svg class="key-symbol" viewBox="-9 -9 18 18" aria-hidden="true">
                                    <circle class="party-ring" r={7.5} />
                                    <circle class="party-disc" r={5.5} />
                                </svg>
                                {t("Your party")}
                            </li>
                        )}
                        {passages && (
                            <li>
                                <svg class="key-symbol" viewBox="-12 -12 24 24" aria-hidden="true">
                                    <circle class="passage-ring" r={9} />
                                </svg>
                                {t("Passage to another map")}
                            </li>
                        )}
                    </ul>
                </div>
                <div class="key-group">
                    <h4 class="eyebrow key-title">{t("Land")}</h4>
                    <ul>
                        {lands.map((look) => (
                            <li key={look}>
                                <BiomeSwatch look={look} />
                                {biomeLabel(look) ?? t("Other land")}
                            </li>
                        ))}
                        <li>
                            <svg class="key-swatch" viewBox="0 0 22 16" aria-hidden="true">
                                <rect class="hex fogged" x={1} y={1} width={20} height={14} rx={3} />
                            </svg>
                            {/* For the author the fog is the land not written yet, never land to find (AUT-6). */}
                            {writing() ? t("Not written yet") : t("Not found yet")}
                        </li>
                    </ul>
                </div>
                {layout.towns.length > 0 && (
                    <div class="key-group">
                        <h4 class="eyebrow key-title">{t("Towns")}</h4>
                        <svg class="key-defs" width={0} height={0} aria-hidden="true">
                            <defs>
                                <TownPatterns prefix="key" />
                            </defs>
                        </svg>
                        <ul>
                            {fabricsShown.map((fabric) => (
                                <li key={fabric}>
                                    <svg class={`key-swatch fabric-${fabric}`} viewBox="0 0 22 16" aria-hidden="true">
                                        <rect class="key-block" x={1} y={1} width={20} height={14} rx={2} fill={`url(#key-block-${fabric})`} />
                                    </svg>
                                    {fabricLabel(fabric)}
                                </li>
                            ))}
                            <li>
                                <svg class="key-swatch fabric-neutral" viewBox="0 0 22 16" aria-hidden="true">
                                    <rect class="town-fog" x={1} y={1} width={20} height={14} rx={2} />
                                    <rect class="key-unexplored" x={1} y={1} width={20} height={14} rx={2} fill="url(#key-hatch-dense)" />
                                </svg>
                                {writing() ? t("Not written yet") : t("Not explored yet")}
                            </li>
                        </ul>
                    </div>
                )}
                <div class="key-group">
                    <h4 class="eyebrow key-title">{t("Places")}</h4>
                    <ul>
                        {kinds.map((kind) => (
                            <li key={kind}>
                                <svg class="key-symbol" viewBox="-17 -17 34 34" aria-hidden="true">
                                    <PlaceSymbol spot={{ name: kind, x: 0, y: 0, within: [], ...(kind === "other" ? {} : { kind }) }} x={0} y={0} chosen={false} />
                                </svg>
                                {placeKindLabel(kind) ?? t("Other place")}
                            </li>
                        ))}
                    </ul>
                </div>
            </div>
        </details>
    );
}

/** A biome's own picture, as the map draws its land: a tile in its colour with its mark, or the bare land for one the page does not know. */
export function BiomeSwatch({ look }: { look: string; })
{
    return (
        <svg class="key-swatch" viewBox="0 0 22 16" aria-hidden="true">
            <rect class={`hex lit ${look}`} x={1} y={1} width={20} height={14} rx={3} />
            {biomes[look] !== undefined && <path class={`tuft ${look}`} transform="translate(11 9)" d={biomes[look].mark} />}
        </svg>
    );
}

/** A kind of way by its name in the page's language: River, Road, Path. */
export function wayLabel(kind: string): string
{
    const labels: Record<string, string> = {
        river: t("River"),
        road: t("Road"),
        path: t("Path"),
        portal: t("Portal"),
        avenue: t("Avenue"),
        street: t("Street"),
        alley: t("Alley"),
        canal: t("Canal"),
        stairs: t("Stairs"),
        other: t("Other way"),
    };
    return labels[kind] ?? `${kind[0]?.toUpperCase() ?? ""}${kind.slice(1)}`;
}
