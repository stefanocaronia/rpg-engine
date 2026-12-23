// The marks the master writes in the story at the table's own chat (D-585, D-586): the page draws there what the engine knows, so the master never writes
// its numbers. A clock is on the table when its event names it for the player with clock-name; the event's own title, often the master's plan, never shows.
import { readLog } from "../../../core/log.ts";
import { comparableText } from "../../../core/text.ts";
import { readCounter } from "../../../counters/index.ts";
import type { Page, World } from "../../../pages/index.ts";
import { formatDuration, formatGameDate, minutesBetween, readGameDate } from "../../../time/index.ts";
import { presentDate } from "../time/time.ts";

/** An event's clock as the player may see it: its value, its maximum and the name written for them; none for a clock behind the screen, or one that does not read. */
export function clockOnTable(page: Page): { value: number; max: number; name: string; } | undefined
{
    const clock = readCounter(page.fields.clock);
    const name = page.fields["clock-name"];

    if (page.type !== "event" || clock?.max === undefined || clock.max < 1 || typeof name !== "string" || name.trim() === "") {
        return undefined;
    }

    return { value: clock.value, max: clock.max, name: name.trim() };
}

/** Whether a field's name is an event's clock or the name written for it. */
export function isClockField(field: string): boolean
{
    return ["clock", "clock-name"].includes(comparableText(field.trim()));
}

/** At the table, what the master writes for a clock on the table: its mark, where the page draws it. */
export function clockMarkNote(page: string): string
{
    return `In the story write [clock ${page}] wherever you show this clock: the page draws it there by its name, so never write its numbers yourself.`;
}

/** At the table, of a clock that moved behind the screen: the player sees nothing of it, and how it comes onto the table when they should (D-586). */
export function clockUnseenNote(page: string): string
{
    return `The clock of ${page} is behind the screen: the player sees nothing of it. If they should watch it move, give it a clock-name with write, the name the character knows it by.`;
}

/** When an event's clock last moved before now, for whoever moves it again by the hour or the day (T-426); nothing for its first step, or within the same minute. */
export function clockLastMoved(root: string, page: string): string | undefined
{
    const now = presentDate(root);
    const last = readLog(root).findLast((entry) => entry.type === "counter-changed" && entry.data.page === page && comparableText(String(entry.data.field)) === "clock");
    const moved = readGameDate(last?.date);

    if (now === undefined || moved === undefined) {
        return undefined;
    }

    const passed = minutesBetween(moved, now);
    return passed > 0 ? `Its step before this one was at ${formatGameDate(moved)}, ${formatDuration(passed)} ago.` : undefined;
}

/** What a challenge opened still wants (T-426), as its instructions say: its goal and its pressure on the table, with the clocks already there named, as they may be another matter's. */
export function challengeClocksNote(world: World): string
{
    const shown = world.pages.filter((page) => ["planned", undefined].includes(page.fields.status as string | undefined) && clockOnTable(page) !== undefined).map((page) => page.name);
    const wanted = "before the first round write this challenge's goal and its pressure, each a planned event with a clock and a clock-name, the pressure one that every round can move.";
    return shown.length === 0 ? `No clock is on the table: ${wanted}` : `On the table already: ${shown.join(", ")}. Unless they are this challenge's own, ${wanted}`;
}

/** At the table, how the turns show: the page writes whose turn it was above each told (SCN-12), so the master never writes it, nor the order. */
export function turnsMarkNote(): string
{
    return "The page writes whose turn it was above each told: never write the order or whose turn it is yourself.";
}
