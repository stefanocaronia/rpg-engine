// Levels (LVL-1, LVL-2, D-641): the floors of a building, the decks of a ship, the levels of a dungeon or a network, each a place its structure holds in
// contains, with a number. A page is on the level of the nearest place of its chain that has one, as the engine works out where a thing is by climbing.
import type { Problem } from "../core/problem.ts";
import { locate, type Page, type World } from "./world/index.ts";

/** A level and its place in a structure (LVL-1): the place, its number, higher above, and the structure that holds it. */
export interface Level
{
    page: Page;
    number: number;
    structure: Page;
}

/** A place's level as written (LVL-1): a number, such as -1 for a cellar, or text that is one; undefined for anything else. */
export function readLevel(value: unknown): number | undefined
{
    const number = typeof value === "number" ? value : typeof value === "string" && value.trim() !== "" ? Number(value) : Number.NaN;
    return Number.isFinite(number) ? number : undefined;
}

/** The level a page is on (LVL-2): the nearest place of its chain, itself first, with a level and a container, which is its structure; undefined when none has one. */
export function levelOf(world: World, page: Page): Level | undefined
{
    let byPage = known.get(world);

    if (byPage === undefined) {
        byPage = new Map();
        known.set(world, byPage);
    }

    if (!byPage.has(page.path)) {
        const chain = [page, ...locate(world, page).chain];
        const at = chain.findIndex((holder, index) => isLevelPlace(holder) && chain[index + 1] !== undefined);
        byPage.set(page.path, at < 0 ? undefined : { page: chain[at], number: readLevel(chain[at].fields.level) as number, structure: chain[at + 1] });
    }

    return byPage.get(page.path);
}

/** The levels a structure holds (LVL-1), lowest first; those with one number by name. */
export function levelsOf(world: World, structure: Page): Level[]
{
    return world.pages.filter((page) => isLevelPlace(page) && locate(world, page).chain[0] === structure)
        .map((page) => ({ page, number: readLevel(page.fields.level) as number, structure }))
        .sort((first, second) => first.number - second.number || first.page.name.localeCompare(second.page.name));
}

/** Two levels of one structure with the same number (LVL-5); a level that is not a number is the standard fields' to say. */
export function levelProblems(world: World): Problem[]
{
    const structures = [...new Set(world.pages.filter(isLevelPlace).map((page) => locate(world, page).chain[0]).filter((holder) => holder !== undefined))];
    return structures.flatMap((structure) =>
        levelsOf(world, structure).flatMap((level, index, all): Problem[] => {
            const before = all[index - 1];
            return before === undefined || before.number !== level.number ? [] : [{
                path: level.page.path,
                message: `${level.page.name} is level ${level.number} of ${structure.name}, as ${before.page.name} is: each level of a structure has a number of its own.`,
                fix: `write ${level.page.name}, set level to the number of its place among ${structure.name}'s levels, higher above`,
            }];
        })
    );
}

const known = new WeakMap<World, Map<string, Level | undefined>>();

/** Whether a page is a place of the campaign with a level that reads. */
function isLevelPlace(page: Page): boolean
{
    return page.type === "place" && page.system === undefined && readLevel(page.fields.level) !== undefined;
}
