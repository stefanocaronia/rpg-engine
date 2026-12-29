// What of a place's map is not found yet, as the player sees it (GRD-6): what lies under it, a wall for a door, for anything else the ground round it.
import { type Feature, featureAt, type Grid, type Square } from "../../../grid/index.ts";
import { groundKinds } from "../../../map/index.ts";

const doorKinds = ["door", "open-door", "secret-door", "opening", "window"];
const structures = [...doorKinds, "wall", "rock"];

/** The rows of a map with `hidden`, some of its legend, as what lies under it. */
export function linesWithout(grid: Grid, hidden: Feature[]): string[]
{
    const under = (feature: Feature, square: Square): string => (doorKinds.includes(feature.kind) ? "#" : groundRound(grid, square, hidden));
    return grid.lines.map((line, row) =>
        [...line].map((symbol, column) => {
            const feature = hidden.find((one) => one.symbol === symbol);
            return feature === undefined ? symbol : under(feature, { column, row });
        }).join("")
    );
}

/** The symbol of the ground nearest a square, the commonest at that distance, as the roof a rotten skylight is in; the floor every map has where there is none. */
function groundRound(grid: Grid, { column, row }: Square, hidden: Feature[]): string
{
    for (let far = 1; far < grid.columns + grid.rows; far++) {
        const counts = new Map<string, number>();

        for (let across = -far; across <= far; across++) {
            const down = far - Math.abs(across);

            for (const dr of down === 0 ? [0] : [-down, down]) {
                const near = featureAt(grid, { column: column + across, row: row + dr });

                if (near !== undefined && !hidden.includes(near) && groundKinds.includes(near.kind) && !structures.includes(near.kind)) {
                    counts.set(near.symbol, (counts.get(near.symbol) ?? 0) + 1);
                }
            }
        }

        if (counts.size > 0) {
            return [...counts].sort(([, first], [, second]) => second - first)[0][0];
        }
    }

    return ".";
}
