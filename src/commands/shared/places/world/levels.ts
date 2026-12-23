// Levels on the map (LVL-3, LVL-6, D-641): the stairs between the levels of one structure are roads like any other, never a passage between maps, and a
// change of level is a step, never a journey; the way to a place inside a structure goes to the structure's point on the map outside it.
import type { Problem } from "../../../../core/problem.ts";
import { type Level, levelOf, locate, mapKey, type Page, pagesWithName, readMapField, type World } from "../../../../pages/index.ts";
import { placedPosition } from "./placed.ts";
import type { Roads } from "./roads.ts";

/** The structure two pages are both in among their levels (LVL-3), the innermost, with the level each stands on in it; undefined when they share none. */
export function sharedStructure(world: World, first: Page, second: Page): { structure: Page; levels: [Page, Page]; } | undefined
{
    const theirs = levelsUp(world, second);

    for (const level of levelsUp(world, first)) {
        const other = theirs.find((candidate) => candidate.structure === level.structure);

        if (other !== undefined) {
            return { structure: level.structure, levels: [level.page, other.page] };
        }
    }

    return undefined;
}

/**
 * The structure where going from one page to another is a step, never a journey nor a way across country (LVL-3, LVL-6): the one whose different levels they
 * stand on, or the one the second is inside, on a level with a map of its own, while the first is in it too. Undefined for any other two.
 */
export function stepWithin(world: World, from: Page, to: Page): Page | undefined
{
    const shared = sharedStructure(world, from, to);

    if (shared !== undefined && shared.levels[0] !== shared.levels[1]) {
        return shared.structure;
    }

    const [start, goal] = [outsidePlace(world, from), outsidePlace(world, to)];
    return goal !== to && (start === goal || locate(world, start).chain.includes(goal)) ? goal : undefined;
}

/**
 * The one road between the levels two places stand on, of one structure (LVL-3, VIEW-2): the one whose stretch joins a stop on each, as the stairs one goes
 * down; undefined when none does or more than one, or the two are not on two levels of one structure.
 */
export function passageBetween(world: World, roads: Roads, first: Page, second: Page): Page | undefined
{
    const shared = sharedStructure(world, first, second);

    if (shared === undefined || shared.levels[0] === shared.levels[1]) {
        return undefined;
    }

    const [one, other] = shared.levels;
    const on = (name: string, level: Page): boolean => standsOn(world, pagesWithName(world, name)[0], level);
    const joining = roads.stretches.filter((stretch) => (on(stretch.from, one) && on(stretch.to, other)) || (on(stretch.from, other) && on(stretch.to, one)));
    const found = [...new Set(joining.map((stretch) => stretch.road))];
    return found.length === 1 ? roads.pages.get(found[0]) : undefined;
}

/**
 * The levels a passage joins (LVL-3): for a road whose every stretch joins two levels of one structure, as stairs or a trapdoor, that structure and the stops
 * of each stretch; undefined for any other page, as a road in the open.
 */
export function passageOf(world: World, roads: Roads, page: Page): { structure: Page; stops: [Page, Page][]; } | undefined
{
    const stretches = roads.pages.get(page.name) === page ? roads.stretches.filter((stretch) => stretch.road === page.name) : [];
    const joined = stretches.map((stretch) => {
        const [from, to] = [pagesWithName(world, stretch.from)[0], pagesWithName(world, stretch.to)[0]];
        const shared = from === undefined || to === undefined ? undefined : sharedStructure(world, from, to);
        return shared === undefined || shared.levels[0] === shared.levels[1] ? undefined : { structure: shared.structure, stops: [from, to] as [Page, Page] };
    });
    const all = joined.flatMap((one) => one ?? []);
    return all.length === 0 || all.length < joined.length ? undefined : { structure: all[0].structure, stops: all.map((one) => one.stops) };
}

/**
 * The place that stands for a page on the map outside its levels (LVL-6): the page itself, or, while it is on a level whose map is not its structure's, as a deck
 * under its ship's, that structure. A straight line across country goes there; entering and changing level is a step of its own.
 */
export function outsidePlace(world: World, page: Page): Page
{
    let place = page;

    for (let level = levelOf(world, place); level !== undefined && mapKey(world, place) !== mapKey(world, level.structure); level = levelOf(world, place)) {
        place = level.structure;
    }

    return place;
}

/**
 * What write says when a place with a position of its own comes onto a level without a map (LVL-6, POS-8): a level whose places stand on its map holds one
 * under its structure, so that its places do not mix with those of the floor below. Once, when it comes.
 */
export function levelMapNotes(before: World, after: World, page: Page): string[]
{
    const unmapped = (world: World, candidate: Page | undefined): Page | undefined => {
        const level = candidate === undefined ? undefined : levelOf(world, candidate);
        const placed = candidate !== undefined && level !== undefined && level.page !== candidate && placedPosition(world, candidate) !== undefined;
        return placed && readMapField(level.page.fields.map) === undefined ? level.page : undefined;
    };

    // The page written, and what it holds when it is the level.
    const candidates = [page, ...(levelOf(after, page)?.page === page ? after.pages.filter((other) => locate(after, other).chain[0] === page) : [])];
    const levels = candidates.flatMap((candidate) => {
        const level = unmapped(after, candidate);
        return level === undefined || unmapped(before, before.pages.find((other) => other.path === candidate.path)) !== undefined ? [] : [{ level, place: candidate }];
    }).filter((found, index, all) => all.findIndex((other) => other.level === found.level) === index);

    return levels.map(({ level, place }) => {
        const structure = levelOf(after, level)?.structure.name ?? "";
        return `${place.name} has a position on ${level.name}, a level of ${structure}: a level whose places stand on a map holds one under its structure, apart from the other levels' places: write ${level.name}, set map="under [[${structure}]]".`;
    });
}

/** A level with places on its map that has a map of its own (LVL-6, POS-8): it holds one under its structure, as a deck under its ship's; a level with none is no problem. */
export function levelMapProblems(world: World): Problem[]
{
    return world.pages.flatMap((level): Problem[] => {
        const own = levelOf(world, level);
        const structure = own?.page === level ? own.structure : undefined;

        if (structure === undefined || readMapField(level.fields.map)?.how !== "own") {
            return [];
        }

        const placed = world.pages.filter((page) => page !== level && levelOf(world, page)?.page === level && placedPosition(world, page) !== undefined).map((page) => page.name);
        return placed.length === 0 ? [] : [{
            path: level.path,
            message: `${level.name}, a level of ${structure.name} with places on its map (${placed.join(", ")}), has a map of its own: a level whose places stand on a map holds one under its structure, as a deck under its ship's.`,
            fix: `write ${level.name}, set map="under [[${structure.name}]]"`,
        }];
    });
}

/** Whether a page stands on a level, or in another place: the place itself, or anything its chain climbs to it. */
export function standsOn(world: World, page: Page | undefined, level: Page): boolean
{
    return page !== undefined && (page === level || locate(world, page).chain.includes(level));
}

/** The levels a page stands on, nearest first, each in its structure, up to the outermost. */
function levelsUp(world: World, page: Page): Level[]
{
    const levels: Level[] = [];

    for (let level = levelOf(world, page); level !== undefined; level = levelOf(world, level.structure)) {
        levels.push(level);
    }

    return levels;
}
