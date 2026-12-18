// The marks a widget gives on the map of the open scene's place (API 21): its squares as the map names them, those off it left out, and each area as the
// squares within its reach, counted as a move on the map is, walls aside, or round them where it is screened. The page draws them and counts nothing.
import type { Context } from "../../../core/context.ts";
import type { WidgetMap, WidgetText } from "../../../core/packages/api.ts";
import { type Grid, reachable, readSquare, type Square, squareName, squaresApart, symbolAt } from "../../../grid/index.ts";
import type { GridRules } from "../../../systems/index.ts";
import { campaignSystem, campaignWorld } from "../campaign/world.ts";
import { placeGrid } from "../places/index.ts";
import { readOpenScene, scenePlace } from "../scene/scene.ts";

/** The map marks stand on: the open scene's place by name, its grid, and how the game counts on it, when it does. */
export interface MarksMap
{
    place: string;
    grid: Grid;
    rules?: GridRules;
}

/** A widget's marks as the page draws them: the place whose map they are on, each square named as the map names it, each area as its squares. */
export interface ShownMap
{
    place: string;
    marks?: WidgetMap["marks"];
    areas?: { around: string; label: WidgetText; squares: string[]; }[];
}

/** The map of the open scene's place; none without a scene, a place, or a map in it. */
export function sceneMap(root: string, context: Context): MarksMap | undefined
{
    const place = scenePlace(campaignWorld(root, context), readOpenScene(root).scene);
    const grid = place === undefined ? undefined : placeGrid(place)?.grid;
    const rules = campaignSystem(root, context)?.grid;
    return place === undefined || grid === undefined ? undefined : { place: place.name, grid, ...(rules === undefined ? {} : { rules }) };
}

/** A widget's marks on the map, its labels already in the campaign's language; none when the map is none or nothing of them stands on it. */
export function shownMap(given: WidgetMap, map: MarksMap | undefined): ShownMap | undefined
{
    if (map === undefined) {
        return undefined;
    }

    const marks = (given.marks ?? []).flatMap((mark) => {
        const square = onMap(map.grid, mark.square);
        return square === undefined ? [] : [{ ...mark, square: squareName(square) }];
    });
    // A game that does not count on maps has no metres to measure an area by.
    const rules = map.rules;
    const areas = rules === undefined ? [] : (given.areas ?? []).flatMap((area) => {
        const around = onMap(map.grid, area.around);
        return around === undefined ? [] : [{ around: squareName(around), label: area.label, squares: within(map.grid, rules, around, area.reach, area.screened === true) }];
    });
    return marks.length === 0 && areas.length === 0 ? undefined : { place: map.place, ...(marks.length === 0 ? {} : { marks }), ...(areas.length === 0 ? {} : { areas }) };
}

/** The square a name says, when it is one of the map's: neither past its rows and columns nor a space outside its walls, which read alike. */
function onMap(grid: Grid, name: string): Square | undefined
{
    const square = readSquare(name);
    return square === undefined || symbolAt(grid, square) === " " ? undefined : square;
}

/**
 * The squares of the map within `reach` metres of a square, row by row, as far apart as the game counts a move; `screened`, only those a move reaches round
 * walls and what blocks, as a signal the walls stop (API 23), difficult ground no farther.
 */
function within(grid: Grid, rules: GridRules, around: Square, reach: number, screened: boolean): string[]
{
    if (screened) {
        // A hair over, as 1.5 m steps add up, still within.
        const reached = reachable(grid, around, reach / rules.square + 1e-9, { diagonal: rules.diagonal, difficult: 1 }).map((one) => one.square);
        return reached.sort((first, second) => first.row - second.row || first.column - second.column).map(squareName);
    }

    const squares: string[] = [];

    for (let row = 0; row < grid.rows; row++) {
        for (let column = 0; column < grid.columns; column++) {
            const square = { column, row };
            const apart = squaresApart({ square: around, side: 1 }, { square, side: 1 }, rules) * rules.square;

            // A hair over, as 1.5 m steps add up, still within.
            if (symbolAt(grid, square) !== " " && apart <= reach + 1e-9) {
                squares.push(squareName(square));
            }
        }
    }

    return squares;
}
