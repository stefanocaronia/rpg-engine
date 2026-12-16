// The world map's twin: the places the character knows, nearest the party first, a town's together, then the regions and the ways.
import type { VNode } from "preact";
import type { MapPlace, WorldMap } from "../data.ts";
import { writing } from "../kind.ts";
import { fromLabel, terrainLabel } from "../parts/game-words.ts";
import { biomeLabel, biomes, fabricLabel, placeKindLabel } from "../parts/map-symbols.ts";
import { t } from "../text.ts";
import { BiomeSwatch, wayLabel } from "./map/key.tsx";
import { type Area, type MapLayout, type Spot, townOfName } from "./map/layout.ts";
import { lengthText } from "./map/view.ts";

/**
 * The map's twin: every place the character knows, nearest the party first, with how far and which way; then the regions and the ways. With towns, each
 * town's places, quarters and streets together under its name. A row brings the map there.
 */
export function PlacesList({ map, full, layout, onChoose }: { map: WorldMap; full: WorldMap; layout: MapLayout; onChoose: (name: string) => void; })
{
    const choose = (name: string): void => {
        onChoose(name);
        document.querySelector(".map")?.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
    };

    const ways = waysListed(map.roads, full.roads).map((way) => ({ ...way, town: townOfName(layout, map.roads, way.name) }));
    const rows = (spots: Spot[], areas: Area[], listed: typeof ways): VNode[] => [
        ...spots.map((spot) => <PlaceRow key={spot.name} spot={spot} map={map} layout={layout} onChoose={choose} />),
        ...areas.map((area) => <AreaRow key={area.name} area={area} unit={map.unit} quarter={layout.quarters.includes(area)} onChoose={choose} />),
        ...listed.map((way) => <WayRow key={way.name} way={way} unit={map.unit} onChoose={choose} />),
    ];
    const outside = layout.spots.filter((spot) => !layout.towns.includes(spot as Area) && layout.townOf(spot) === undefined);
    // Each town with what it holds, in the order of the nearest of them; the places outside every town where their nearest falls among them.
    const groups = [
        ...layout.towns.map((town) => ({ town, spots: [town, ...layout.spots.filter((spot) => layout.townOf(spot) === town)] })),
        ...(outside.length > 0 ? [{ town: undefined, spots: outside }] : []),
    ].sort((first, second) => layout.spots.indexOf(first.spots[0]) - layout.spots.indexOf(second.spots[0]));
    const loose = ways.filter((way) => way.town === undefined);
    return (
        <section class="card map-list" aria-labelledby="places-title">
            <header class="map-head">
                <h3 id="places-title">{writing() ? t("Places") : t("Places you know")}</h3>
                <span class="map-sub">{map.party === undefined ? t("on the map") : t("from your party, as the crow flies")}</span>
            </header>
            {layout.towns.length === 0 ? <ol class="places">{rows(layout.spots, [], [])}</ol> : groups.map((group) => (
                <section key={group.town?.name ?? ""} class="places-group" aria-label={group.town?.name ?? t("Outside the towns")}>
                    <h4 class="eyebrow pc-sub">{group.town?.name ?? t("Outside the towns")}</h4>
                    <ol class="places">
                        {group.town === undefined
                            ? rows(group.spots, [], [])
                            : rows(group.spots, layout.quarters.filter((quarter) => layout.townOf(quarter) === group.town), ways.filter((way) => way.town === group.town))}
                    </ol>
                </section>
            ))}
            {(layout.regions.length > 0 || loose.length > 0 || (layout.towns.length === 0 && layout.quarters.length > 0)) && <h4 class="eyebrow pc-sub">{t("Regions and ways")}</h4>}
            <ul class="places">{rows([], [...layout.regions, ...layout.quarters.filter((quarter) => layout.townOf(quarter) === undefined)], loose)}</ul>
        </section>
    );
}

/** What an area is, as the list and the lore say it: a region with its biome and terrain; a town's quarter with its fabric (CIT-1). */
export function areaWords(area: MapPlace, quarter: boolean): string
{
    const words = quarter
        ? [t("Quarter"), fabricLabel(area.fabric)]
        : [t("Region"), biomeLabel(area.biome), area.terrain === undefined ? undefined : terrainLabel(area.terrain)];
    return words.filter((part) => part !== undefined).join(" · ");
}

function PlaceRow({ spot, map, layout, onChoose }: { spot: Spot; map: WorldMap; layout: MapLayout; onChoose: (name: string) => void; })
{
    // A town counts the places it holds, wherever they are in it; another place, those right inside it.
    const held = layout.towns.includes(spot as Area) ? layout.spots.filter((one) => layout.townOf(one) === spot).length : layout.inside(spot.name).length;
    return (
        <li>
            <button type="button" class="place-row" onClick={() => onChoose(spot.name)}>
                <span class="pr-name">{spot.name}</span>
                <span class="pr-kind">{[placeKindLabel(spot.kind) ?? t("Place"), ...(held === 0 ? [] : [held === 1 ? t("1 place") : t("{count} places", { count: held })])].join(" · ")}</span>
                <span class="pr-far num" dir="auto">{spot.from === undefined ? "" : fromLabel(spot.from, (km) => lengthText(km, map.unit))}</span>
            </button>
        </li>
    );
}

function AreaRow({ area, unit, quarter, onChoose }: { area: Area; unit: WorldMap["unit"]; quarter: boolean; onChoose: (name: string) => void; })
{
    return (
        <li>
            <button type="button" class="place-row" onClick={() => onChoose(area.name)}>
                <span class="pr-name">{area.name}</span>
                <span class="pr-kind">
                    {!quarter && area.biome !== undefined && biomes[area.biome] !== undefined && <BiomeSwatch look={area.biome} />}
                    {areaWords(area, quarter)}
                </span>
                <span class="pr-far num" dir="auto">{t("{length} wide", { length: lengthText(area.radius * 2, unit) })}</span>
            </button>
        </li>
    );
}

function WayRow({ way, unit, onChoose }: { way: { name: string; kind: string; km: number; }; unit: WorldMap["unit"]; onChoose: (name: string) => void; })
{
    return (
        <li>
            <button type="button" class="place-row" onClick={() => onChoose(way.name)}>
                <span class="pr-name">{way.name}</span>
                <span class="pr-kind">{wayLabel(way.kind)}</span>
                <span class="pr-far num" dir="auto">{lengthText(way.km, unit)}</span>
            </button>
        </li>
    );
}

/**
 * The ways of a map as its list names them: each once, with its whole length, on this map and the others it leads to, its pieces together; a portal, which
 * has none, left out.
 */
function waysListed(roads: WorldMap["roads"], whole: WorldMap["roads"]): { name: string; kind: string; km: number; }[]
{
    const names = [...new Set(roads.filter((road) => road.kind !== "portal").map((road) => road.name))];
    return names.map((name) => {
        const pieces = whole.filter((road) => road.name === name);
        const km = pieces.reduce((sum, road) => sum + road.points.slice(1).reduce((length, point) => length + point.km, 0), 0);
        return { name, kind: pieces[0]?.kind ?? "other", km };
    });
}
