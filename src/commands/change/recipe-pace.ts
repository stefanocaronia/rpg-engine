// How often a recipe gives anything (D-449, RST-1): a long rest at most once in 24 hours, counted from the last one its page had, applied once its hours have passed (D-500), not at 0 hit points;
// several in one advance count each.
import type { Context } from "../../core/context.ts";
import { appendLogEntry, readLog } from "../../core/log.ts";
import type { Recipe } from "../../systems/index.ts";
import { addDuration, formatDuration, formatGameDate, type GameDate, minutesBetween, readDuration, readGameDate } from "../../time/index.ts";
import { lastApplied, recipeAppliedType } from "../shared/time/dawn.ts";
import { newDatedLogEntry, readPresent } from "../shared/time/time.ts";

/** Why a page gains nothing from a recipe it had too recently (RST-1), as "Ettore had a long rest at day 2, 08:00: …"; undefined when it may have it. */
export function tooSoonNote(root: string, recipe: Recipe, page: string): string | undefined
{
    const every = recipe.oncePer === undefined ? undefined : readDuration(recipe.oncePer);
    const now = readPresent(root).date;

    if (every === undefined || now === undefined) {
        return undefined;
    }

    const then = lastApplied(root, recipe, page);

    if (then === undefined || minutesBetween(then, now) >= every) {
        return undefined;
    }

    return `${page} had a ${recipe.name} at ${formatGameDate(then)}, and gains nothing from another before ${formatGameDate(addDuration(then, every))}: one in ${recipe.oncePer}.`;
}

/**
 * How many times a recipe counts now (RST-1): once for each whole stretch of its once-per that the last advance covered, when it ended now, as five days of rest
 * passed at once, of the time after the last one the page had; at least once.
 */
export function restsPassed(root: string, recipe: Recipe, page: string): number
{
    const every = recipe.oncePer === undefined ? undefined : readDuration(recipe.oncePer);
    const last = lastAdvance(root);

    if (every === undefined || every <= 0 || last === undefined) {
        return 1;
    }

    const then = lastApplied(root, recipe, page);
    const free = then === undefined ? last.covered : Math.min(last.covered, minutesBetween(then, last.to));
    return Math.max(1, Math.floor(free / every));
}

/** "Counted 5 times for Ettore, one in 24h of the last advance (day 1, 18:00 → day 6, 18:00): …": the rests counted, for a master whose characters rested fewer. */
export function restsNote(root: string, recipe: Recipe, page: string, rests: number): string
{
    const last = lastAdvance(root);
    return last === undefined || rests <= 1
        ? ""
        : `Counted ${rests} times for ${page}, one in ${recipe.oncePer ?? ""} of the last advance (${formatGameDate(last.from)} → ${formatGameDate(last.to)}): if they rested fewer, take back with change what is too much.`;
}

/**
 * When the last advance ended now and was shorter than the rest, as a night of 6h10 for a long rest of 8h (D-500): "The last advance covered 6h 10m (day 1,
 * 23:50 → day 2, 06:00) …"; undefined otherwise. A watch split into advances may trip it, hence the "if".
 */
export function shortRestNote(root: string, recipe: Recipe): string | undefined
{
    const lasts = recipe.lasts === undefined ? undefined : readDuration(recipe.lasts);
    const last = lastAdvance(root);

    if (lasts === undefined || last === undefined || last.covered <= 0 || last.covered >= lasts) {
        return undefined;
    }

    const { from, to, covered } = last;
    return `The last advance covered ${formatDuration(covered)} (${formatGameDate(from)} → ${formatGameDate(to)}) of the ${recipe.name}'s ${recipe.lasts}: if it began at ${formatGameDate(from)}, it ends at ${
        formatGameDate(addDuration(from, lasts))
    }; advance the other ${formatDuration(lasts - covered)} before anyone acts.`;
}

/** Writes in the log that a recipe gave a page something, when the system counts how often it may (RST-1). */
export function logRecipeApplied(root: string, context: Context, recipe: Recipe, page: string, visibility: "public" | "hidden"): void
{
    if (recipe.oncePer !== undefined) {
        appendLogEntry(root, newDatedLogEntry(root, context, recipeAppliedType, visibility, { page, recipe: recipe.name }));
    }
}

/** The last advance, with the minutes it covered, when it ended now; undefined otherwise. */
function lastAdvance(root: string): { from: GameDate; to: GameDate; covered: number; } | undefined
{
    const now = readPresent(root).date;
    const last = readLog(root).filter((entry) => entry.type === "time-advanced").at(-1);
    const from = last === undefined ? undefined : readGameDate(String(last.data.from));
    const to = last === undefined ? undefined : readGameDate(String(last.data.to));
    return now === undefined || from === undefined || to === undefined || minutesBetween(to, now) !== 0 ? undefined : { from, to, covered: minutesBetween(from, to) };
}
