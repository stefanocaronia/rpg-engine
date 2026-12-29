// The maps of the print, drawn by the dashboard's own drawings: a place's for the game master, with its key and who stands where, the world's round what the
// adventure places on it, a town's in its place's entry, and each as a sheet for the players, with nothing given away.
import type { ShownGrid, WorldMap } from "../data.ts";
import { mapRatio, PlacePlan } from "../place/plan.tsx";
import { PlaceMap } from "../place/view.tsx";
import { t } from "../text.ts";
import { wayShapes } from "../world/map/courses.ts";
import { Drawing } from "../world/map/drawing.tsx";
import { liftedOf } from "../world/map/fog.ts";
import { type Area, mapKey, mapLayout, mapPart, type Spot, townAt, townOpen } from "../world/map/layout.ts";
import type { MapView } from "../world/map/view.ts";
import type { RealCity } from "../world/town/real/city.ts";
import { osmCredit } from "../world/town/real/credit.ts";
import { PageNumber } from "./names.tsx";

/** The world map with its real cities' streets, as the book draws from them. */
export interface World
{
    map: WorldMap;
    real: Map<string, RealCity>;
}

/** A place's map for the game master, with the players' sheet of it. */
export function MasterMap({ map, place, sheet }: { map: ShownGrid; place: string; sheet?: { mark: string; id: string; } | undefined; })
{
    return (
        <PlacePlan map={map} place={place}>
            {sheet !== undefined && (
                <p>
                    {t("The players' map: sheet {mark}", { mark: sheet.mark })} <PageNumber to={sheet.id} />
                </p>
            )}
        </PlacePlan>
    );
}

/** A place's map as large as its sheet, with no name on it. */
export function PlayersMap({ map, mark }: { map: ShownGrid; mark: string; })
{
    return (
        <div class="print-sheet-map" style={{ "--print-ratio": String(mapRatio(map)) }}>
            <PlaceMap map={map} place={mark} bare />
        </div>
    );
}

/** Whether a map lies on its side on its sheet. */
export function liesAcross(map: ShownGrid): boolean
{
    return map.columns > map.rows * 1.15;
}

/** Each map of the world round what the adventure places on it, once it places two things at least. */
export function WorldMaps({ world }: { world: World; })
{
    return (
        <>
            {world.map.maps.map((known) => {
                const drawn = drawnMap(world.map, mapKey(known));
                const layout = mapLayout(drawn);
                // What a town holds, or stands within it, is on the town's own map.
                const placed = layout.spots.filter((spot) => layout.townOf(spot) === undefined && [undefined, spot.name].includes(townAt(layout, spot)?.name));

                if (placed.length < 2) {
                    return null;
                }

                const size = placed.length <= 8 ? { width: 350, height: 290 } : { width: 640, height: 480 };
                return (
                    <figure key={mapKey(known)} class="print-world">
                        <DrawnWorld world={world} map={drawn} view={viewOf(placed, size)} size={size} />
                        {world.map.maps.length > 1 && known.name !== undefined && <figcaption dir="auto">{known.name}</figcaption>}
                    </figure>
                );
            })}
        </>
    );
}

/** The town a place of the adventure is on the world map, with the map it is on: none for a place with no quarters nor streets. */
export function townOf(world: World, place: string): { map: WorldMap; town: Area; } | undefined
{
    for (const known of world.map.maps) {
        const map = drawnMap(world.map, mapKey(known));
        const layout = mapLayout(map);
        const town = layout.towns.find((one) => one.name === place);

        if (town !== undefined && (world.real.has(town.name) || layout.quarters.some((quarter) => layout.townOf(quarter) === town) || layout.spots.some((spot) => layout.townOf(spot) === town))) {
            return { map, town };
        }
    }

    return undefined;
}

/** A town's own map in its place's entry: its quarters, its ways and its places. */
export function TownMap({ world, place }: { world: World; place: string; })
{
    const found = townOf(world, place);
    return found === undefined ? null : (
        <figure class="print-world">
            <DrawnTown world={world} map={found.map} town={found.town} size={{ width: 480, height: 440 }} />
        </figure>
    );
}

/** A real city for the players: its streets, with nothing the adventure places there. */
export function CitySheet({ world, place }: { world: World; place: string; })
{
    const found = townOf(world, place);
    return found === undefined ? null : (
        <div class="print-sheet-city">
            <DrawnTown world={world} map={{ ...found.map, places: found.map.places.filter((one) => one.name === place), roads: [] }} town={found.town} size={{ width: 640, height: 800 }} />
        </div>
    );
}

function DrawnTown({ world, map, town, size }: { world: World; map: WorldMap; town: Area; size: { width: number; height: number; }; })
{
    const view = { x: town.x, y: town.y, s: (Math.min(size.width, size.height) / (town.radius * 2)) * 0.95 };
    return <DrawnWorld world={world} map={map} view={view} size={size} />;
}

function DrawnWorld({ world, map, view, size }: { world: World; map: WorldMap; view: MapView; size: { width: number; height: number; }; })
{
    const layout = mapLayout(map);
    const ways = wayShapes(map);
    // Under each map that draws a real city's streets, the credit they ask for.
    const streets = layout.towns.some((town) => world.real.has(town.name) && townOpen(town, view.s));
    return (
        <>
            <div class="map">
                <Drawing map={map} layout={layout} ways={ways} trails={[]} lifted={liftedOf(map, layout, ways, [])} passages={[]} view={view} size={size} narrow={size.width < 400} printed real={world.real} />
            </div>
            {streets && <p class="print-credit">{`${osmCredit} · openstreetmap.org/copyright`}</p>}
        </>
    );
}

/** One map of the world as its drawing reads it, with no party on it: nobody plays yet. */
function drawnMap(map: WorldMap, name: string): WorldMap
{
    const { party: _party, ...rest } = map;
    const { places, roads } = mapPart(map, name);
    return { ...rest, places, roads, trail: [] };
}

// What the drawing keeps on its edges, in its own pixels: a name over the highest place, the scale under the lowest, half a name on the sides.
const edges = { top: 55, bottom: 80, side: 75 };

/** The view that holds the places given, with room round them for their names and the scale. */
function viewOf(placed: Spot[], size: { width: number; height: number; }): MapView
{
    const [xs, ys] = [placed.map((one) => one.x), placed.map((one) => one.y)];
    const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min((size.width - edges.side * 2) / Math.max(right - left, 0.2), (size.height - edges.top - edges.bottom) / Math.max(high - low, 0.2));
    return { x: (left + right) / 2, y: (low + high) / 2 - (edges.bottom - edges.top) / 2 / s, s };
}
