// The place map's key: what packages mark on it, the veil of the player's turn, the things of the legend drawn small with their names, where the squares lead.
import type { ShownGrid } from "../data.ts";
import { pageDirection, t } from "../text.ts";
import { Drawn } from "./drawn.tsx";
import { groundOf, standsAs } from "./map.ts";
import { MarksKey, type PlaceArea, type PlaceMark } from "./marks.tsx";
import { Corner, Ground, OpenGround } from "./paper.tsx";
import { LampLight } from "./things.tsx";

export type Feature = ShownGrid["legend"][number];

/** The map's key: what packages mark on it, first, as what changes; the veil of the player's turn, named with more than one player character, the things of the legend, where the squares lead. */
export function MapKey({ map, reach, self, marks = [], areas = [] }: { map: ShownGrid; reach: boolean; self?: string | undefined; marks?: PlaceMark[]; areas?: PlaceArea[]; })
{
    return (
        <ul class="lm-key" aria-label={t("Legend")}>
            <MarksKey marks={marks} areas={areas} ground={map.ground} />
            {/* What the veil on the player's turn is (D-335, D-340). */}
            {reach && (
                <li>
                    <svg class={`lm-swatch lm-look-${map.ground}`} viewBox="0 0 40 40" aria-hidden="true">
                        <rect class="lm-floor-fill" width={40} height={40} />
                        <g class="lm-out">
                            <rect width={40} height={40} />
                        </g>
                        {/* Where the move ends, drawn on a dark map alone. */}
                        <path class="lm-reach-edge" d="M2 0V40" />
                    </svg>
                    <span class="lm-key-name">{self === undefined ? t("out of your move this turn") : t("out of {name}'s move this turn", { name: self })}</span>
                </li>
            )}
            {map.legend.filter(isInKey).map((feature) => (
                <li key={feature.symbol}>
                    <Swatch feature={feature} map={map} />
                    <span class="lm-key-name">{featureName(feature)}</span>
                    {feature.blocks && !["wall", "rock"].includes(feature.kind) && <span class="lm-key-note">{t("blocks")}</span>}
                    {feature.difficult && <span class="lm-key-note">{t("difficult")}</span>}
                    {feature.hidden && <span class="lm-key-note">{t("hidden")}</span>}
                </li>
            ))}
            {map.exits.map((exit) => (
                <li key={exit.square} class="lm-key-exit">
                    <span class="lm-key-square">{exit.square}</span>
                    <span>{`${pageDirection() === "rtl" ? "←" : "→"} ${exit.to ?? t("somewhere")}`}</span>
                </li>
            ))}
        </ul>
    );
}

/** Whether the key gives a symbol: not a floor or a ground called just that, which every map has; one with a name of its own, as a roof, yes (GRD-2). */
export function isInKey(feature: { name: string; kind: string; }): boolean
{
    return !["floor", "ground"].includes(feature.kind) || ![feature.kind, featureName({ name: feature.kind, kind: feature.kind })].some((plain) => plain.toLowerCase() === feature.name.toLowerCase());
}

/** A symbol of the map by its name: those every map has (GRD-1), a wall, the floor, a door, in the page's language; the others as the master named them. */
export function featureName(feature: { name: string; kind: string; }): string
{
    const builtIn: Record<string, string> = { wall: t("wall"), floor: t("floor"), door: t("door") };
    return feature.name === feature.kind ? builtIn[feature.kind] ?? feature.name : feature.name;
}

/** A thing of the legend drawn small, as on the map and with its drawing, for the key: one with a footprint lying across it, as a car, at least 18 of its 40 tall. */
function Swatch({ feature, map }: { feature: Feature; map: ShownGrid; })
{
    const ground = groundOf(map, feature);
    const across = feature.footprint === undefined ? 40 : Math.max(18, (40 * Math.min(...feature.footprint)) / Math.max(...feature.footprint));
    return (
        <svg class={`lm-swatch lm-look-${map.ground}`} viewBox="0 0 40 40" aria-hidden="true">
            <rect class="lm-paper" width={40} height={40} />
            {["wall", "rock", "window"].includes(feature.kind)
                ? <rect class={`lm-wall ${feature.kind}`} width={40} height={40} />
                : (
                    <>
                        <rect class="lm-floor-fill" width={40} height={40} />
                        {ground === "ground" && map.openGround !== undefined && <OpenGround look={map.openGround} d="M0 0h40v40h-40z" />}
                        {["door", "open-door", "secret-door", "opening"].includes(feature.kind)
                            ? (
                                <>
                                    <path class="lm-outline" d="M0 0V40M40 0V40" />
                                    {feature.kind !== "opening" && <rect class={feature.kind === "secret-door" ? "lm-door-leaf secret" : "lm-door-leaf"} x={14} y={2} width={12} height={36} />}
                                </>
                            )
                            : ground !== undefined
                            ? ground !== "floor" && <Ground kind={ground} x={0} y={0} side={40} seed={{ column: 0, row: 0 }} />
                            : (
                                <>
                                    {standsAs(feature) === "lamp" && <LampLight x={0} y={0} />}
                                    <Drawn feature={feature} x={0} y={(40 - across) / 2} w={40} h={across} cells={[[0, 0]]} />
                                </>
                            )}
                        {feature.difficult && <Corner x={0} y={0} side={40} />}
                    </>
                )}
        </svg>
    );
}
