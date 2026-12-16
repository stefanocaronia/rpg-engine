// What travel did, as its output tells it (TRV-10, TRV-13): where the journey stopped, what is left, what is around, and how to go on.
import { environmentAt, locate, type Page, playerCharacters, type Position, type World } from "../../pages/index.ts";
import { formatGameDate, type GameDate } from "../../time/index.ts";
import { durationText, hoursText, lengthText, type Measures, nearPlaces, pointText, type Roads } from "../shared/places/index.ts";
import type { TimePassed } from "../shared/time/advance.ts";
import { crossedRoads } from "./open.ts";
import type { Plan, Spot } from "./plan.ts";

/** How a travel ended (TRV-7, TRV-12): at a place, at the end of a distance in the open, at an event, at the end of the day's travel, or before it began. */
export type Ending =
    | { kind: "arrived"; chain: string[]; }
    | { kind: "reached"; }
    | { kind: "event" | "day"; where: string; left: string; }
    | { kind: "spent"; };

/** What travel did, as its output tells it (TRV-10, TRV-13). */
export interface TravelResult
{
    who: string;
    /** Whether one goes alone, for the verb. */
    alone: boolean;
    goal: string;
    call: string;
    way: string;
    going: string;
    /** The stops passed on the way, with the date. */
    reached: string[];
    date: string;
    travelled: number;
    hours: number;
    /** What is left of the day's hours, in minutes. */
    hoursLeft: number;
    /** The rule that says what travelling beyond the day's hours does. */
    beyond?: string;
    ending: Ending;
    /** Off the roads, what is around where they stopped (TRV-13). */
    around: string[];
    time?: TimePassed;
    notes: string[];
}

/**
 * What is around a point in the open of a map (TRV-13, POS-8): the region that holds the movers and its terrain, the places near, the roads crossed on the way, and how to make the
 * spot a place.
 */
export function aroundLines(world: World, roads: Roads, from: Position, point: Position, measures: Measures, region: Page | undefined, map = ""): string[]
{
    const terrain = region === undefined ? undefined : environmentAt(world, region).find(({ entry }) => entry.name.toLowerCase() === "terrain")?.entry.value;
    const crossed = crossedRoads(world, roads, from, point, measures, map);
    return [
        region === undefined ? "In the open, in no region." : `In ${region.name}${terrain === undefined ? "" : `, terrain ${terrain}`}.`,
        `Near: ${nearPlaces(world, point, measures, map).join(" · ") || "no place with a position"}.`,
        crossed.length === 0 ? "" : `Crossed: ${crossed.join(" · ")}.`,
        "No place is written here: to make it one, such as a camp, write <name>, type place, here.",
    ].filter((line) => line !== "");
}

/** "Corrado stays in Roccalba: …": who travels leaves out the player character where they start, which who may not have meant (playtest 05). */
export function stayingNote(world: World, travellers: Page[]): string
{
    const placeOf = (page: Page): Page | undefined => locate(world, page).chain.find((holder) => holder.type === "place");
    const start = travellers[0] === undefined ? undefined : placeOf(travellers[0]);
    // Every player character left behind where they start (VIEW-12).
    const players = playerCharacters(world);
    const living = players.filter((pc) => pc.fields.status !== "dead");
    const staying = (living.length > 0 ? living : players.slice(0, 1)).filter((pc) => !travellers.includes(pc) && start !== undefined && placeOf(pc)?.path === start.path);

    if (start === undefined || staying.length === 0) {
        return "";
    }

    return `${staying.map((pc) => pc.name).join(" and ")} ${staying.length === 1 ? "stays" : "stay"} in ${start.name}: who replaces the party; to go together, leave who out, or name the party too.`;
}

/** "on Sentiero dei colli, 8 km past Bivio, toward Ponte, at day 3, 13:00"; "at Bivio at day 3, 10:30"; "in Brughiera Nera, 3 km west of Torre, at day 5, 16:00". */
export function spotText(world: World, spot: Spot, date: GameDate, measures: Measures, holder: Page | undefined, map = ""): string
{
    if ("on" in spot) {
        return `on ${spot.on.road}, ${lengthText(spot.on.done, measures)} past ${spot.on.from}, toward ${spot.on.toward}, at ${formatGameDate(date)}`;
    }

    if ("place" in spot) {
        return `at ${spot.place} at ${formatGameDate(date)}`;
    }

    const point = pointText(world, spot.at, measures, map);
    return `${holder === undefined ? "in the open" : `in ${holder.name}`}, ${point.includes(" of ") ? point : `at ${point}`}, at ${formatGameDate(date)}`;
}

/** "16 km left to Rocca, 3h 20m of travel"; "4 km left west"; nothing for a way with no end. */
export function leftText(plan: Plan, total: { metres: number; minutes: number; }, covered: { metres: number; minutes: number; }, headingLeft: number | undefined, measures: Measures): string
{
    const metres = Math.max(0, total.metres - covered.metres);

    if (plan.goal.to === undefined) {
        return headingLeft === undefined ? "" : `${lengthText(Math.max(0, headingLeft), measures)} left ${plan.goal.heading}`;
    }

    return `${lengthText(metres, measures)} left to ${plan.goal.to.name}, ${durationText(Math.max(0, total.minutes - covered.minutes), plan.hours)}`;
}

/** How the travel ended (TRV-10), with what is left and how to go on. */
export function endingText(result: TravelResult): string
{
    const goOn = `To go on: ${result.call}.`;
    const beyond = result.beyond === undefined ? "" : ` (beyond ${result.hours} h: rules ${result.beyond})`;
    const camp = `camp for the night, or go on with hours, such as hours ${Math.min(24, result.hours + 2)}${beyond}`;
    const left = (text: string): string => (text === "" ? "" : ` ${text}.`);

    switch (result.ending.kind) {
        case "arrived":
            return `Arrived at ${result.date}: now in ${result.ending.chain.join(" › ")}.`;
        case "reached":
            return `Went as far as asked, at ${result.date}.`;
        case "spent":
            return `They already travelled ${hoursText(result.travelled)} today, the day's ${result.hours} h: ${camp}. Nothing changed.`;
        case "day":
            return `Stopped ${result.ending.where}, after ${hoursText(result.travelled)} of travel today: ${camp}.${left(result.ending.left)} ${goOn}`;
        case "event":
            return `Stopped ${result.ending.where}: an event came due, below.${left(result.ending.left)} ${hoursText(result.hoursLeft)} of travel left today. ${goOn}`;
    }
}

export function namesText(pages: Page[]): string
{
    const names = pages.map((page) => page.name);
    return names.length === 1 ? names[0] : `${names.slice(0, -1).join(", ")} and ${names.at(-1)}`;
}
