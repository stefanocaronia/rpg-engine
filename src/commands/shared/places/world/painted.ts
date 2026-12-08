// The hexes a region paints on its map (POS-9, D-637): its lines as the engine writes them, each turned into hexes of the grid the dashboard draws.
import { type Hex, paintedHexes } from "../../../../map/index.ts";
import { mapKey, type Page, readHexLine, type World } from "../../../../pages/index.ts";

/** A place that paints hexes (POS-9): its map, by its key (POS-8), and its hexes, as "column row". */
export interface PaintedRegion
{
    page: Page;
    map: string;
    hexes: Set<string>;
}

const known = new WeakMap<World, PaintedRegion[]>();

/** The places of a world that paint hexes (POS-9), worked out once for each world, as a journey asks at every few hundred metres. */
export function paintedRegions(world: World): PaintedRegion[]
{
    let found = known.get(world);

    if (found === undefined) {
        found = world.pages.flatMap((page) => {
            const hexes = paintedOf(page);
            return hexes === undefined ? [] : [{ page, map: mapKey(world, page), hexes: new Set(hexes.map(hexKey)) }];
        });
        known.set(world, found);
    }

    return found;
}

/** A hex as the key of a set: "column row". */
export function hexKey(hex: Hex): string
{
    return `${hex.column} ${hex.row}`;
}

/** The hexes a place of the campaign paints, in order, each once; undefined when it paints none. A line that does not read paints nothing: validate says it. */
export function paintedOf(page: Page): Hex[] | undefined
{
    const value = page.fields.hexes;

    if (page.type !== "place" || page.system !== undefined || value === undefined || value === null) {
        return undefined;
    }

    // Each line is a shape of its own: two lines are never one outline.
    const lines = (Array.isArray(value) ? value : [value]).map(readHexLine).filter((line) => line !== undefined);
    const unique = new Map(lines.flatMap(paintedHexes).map((hex) => [hexKey(hex), hex]));
    return unique.size === 0 ? undefined : [...unique.values()].sort((first, second) => first.column - second.column || first.row - second.row);
}
