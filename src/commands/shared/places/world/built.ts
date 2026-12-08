// Built regions (CIT-1): a region whose environment has a fabric is built, a town, and so are its quarters within it. No other field says a place is a town.
// How a road stands to a town (CIT-5): a way of the town, every stop inside it; a road that leaves it, some inside and some out; its gates, where they leave.
// A region's `real`, the place of the world it stands for (CIT-9), read here so that the world's files never reach the real city's.
import { type Page, pagesWithName, type World } from "../../../../pages/index.ts";
import { chainOnMap, isBuilt, isInside, measuredStops, type Region, regionsOf } from "./placed.ts";

/**
 * The built region a page is in (CIT-1): the outermost region of its chain on its map, itself first, whose environment has a fabric, its own or from a place
 * around it (ENV-2): the town, whichever of its quarters the page is in. Undefined outside any.
 */
export function builtRegionOf(world: World, page: Page): Region | undefined
{
    const regions = regionsOf(world);
    return chainOnMap(world, page).map((holder) => regions.find((region) => region.page === holder)).filter((region) => region !== undefined).findLast((region) => isBuilt(world, region.page));
}

/** The town two pages are both in (CIT-6), as the region the first is in; undefined when either is in none, or they are in different ones. */
export function sharedTown(world: World, page: Page, other: Page): Region | undefined
{
    const town = builtRegionOf(world, page);
    return town !== undefined && builtRegionOf(world, other)?.page === town.page ? town : undefined;
}

/**
 * How a road stands to a place (CIT-5, CIT-7, REV-4), as a town: a way of it when every stop that is a page is inside it, on its map; one that leaves it when
 * some are inside and some outside; undefined when none is inside.
 */
export function roadToTown(world: World, road: Page, town: Page): "way" | "leaves" | undefined
{
    const stops = (measuredStops(world, road)?.stops ?? []).flatMap((name) => pagesWithName(world, name).slice(0, 1));
    const inside = stops.filter((stop) => isInside(world, stop, town)).length;
    return inside === 0 ? undefined : inside === stops.length ? "way" : "leaves";
}

/** The gates of a town (CIT-5, ROA-5): the stops inside it of the roads that leave it, each once, in the order of the roads and of their stops. */
export function gatesOf(world: World, roads: Iterable<Page>, town: Page): Page[]
{
    const gates = [...roads].filter((road) => roadToTown(world, road, town) === "leaves").flatMap((road) =>
        (measuredStops(world, road)?.stops ?? []).flatMap((name) => pagesWithName(world, name).slice(0, 1)).filter((stop) => isInside(world, stop, town))
    );
    return gates.filter((gate, index) => gates.indexOf(gate) === index);
}

/** The `real` of a region, the place it is in the world, in plain text; undefined without one. */
export function realOf(page: Page): string | undefined
{
    const real = page.fields.real;
    return typeof real === "string" && real.trim() !== "" ? real.trim() : undefined;
}
