// The travel command (TRV-4, TRV-7, TRV-12): who goes, the plan they follow, and the walk along its legs, stopping at an event or at the end of the day.
import { z } from "zod";
import { requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { defineCommand } from "../../core/registry.ts";
import { allOrNothing } from "../../core/store.ts";
import { locate, type Page, pageNamed, parsePageReference, type World } from "../../pages/index.ts";
import { addDuration, formatGameDate, type GameDate, minutesBetween } from "../../time/index.ts";
import { campaignSystem, campaignWorld } from "../shared/campaign/world.ts";
import { textList, textsOf } from "../shared/inputs.ts";
import { movePages } from "../shared/moves.ts";
import { timePassedLines } from "../shared/packages/code/index.ts";
import {
    hoursText,
    isVehicleOnly,
    type Journey,
    journeyPoint,
    journeyStart,
    measuresOf,
    moversNamed,
    moversOf,
    partyLead,
    readJourney,
    regionAt,
    ridersOf,
    type Roads,
    roadsOf,
    sameMovers,
    saveJourney,
    travelledSinceRest,
    travellingParty,
} from "../shared/places/index.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { aroundLead, passedLines, passTime, type TimePassed } from "../shared/time/advance.ts";
import { presentDate } from "../shared/time/time.ts";
import { openPlan, type Plan, roadPlan, type Spot } from "./plan.ts";
import { aroundLines, type Ending, endingText, leftText, namesText, spotText, stayingNote, type TravelResult } from "./result.ts";

export const travel = defineCommand({
    name: "travel",
    description: "Make a journey: whenever the party goes somewhere, use it instead of advance and move; between places of one town, move is enough, and the time passes with the scene. "
        + "Before anyone says how long a journey takes, ask route, which tells it without moving anyone. "
        + "By road it takes the quickest way, in the vehicle the party is in if any; off the roads, across and toward go through the regions and their terrain. "
        + "It moves the travellers and lets the time pass, stopping on arrival, at an event that comes due and at the end of the day's travel; travel again goes on from there. "
        + "When others go with the party, name in who everyone who goes, the party too: companions, hirelings, mounts; a vehicle goes with those in it. "
        + "Example: to Rocca; or to Torre, across; or toward west, distance 12 km.",
    group: "game",
    playOnly: true,
    positionals: ["to"],
    input: z.object({
        to: z.string().optional().describe("where to: a place; by road, or straight across country with across"),
        across: z.boolean().optional().describe("go to the place straight across country, off the roads; both need a position"),
        toward: z.string().optional().describe("off the roads, one way to go instead of a place: a point of the compass, such as west or NNE"),
        distance: z.string().optional().describe("with toward, how far, such as 12 km; if left out, until the day's travel ends"),
        who: textList.optional().describe("who travels; if left out, the party where the player character is, with the vehicle they are in; given, when the player characters are apart"),
        pace: z.string().optional().describe("one of the game's paces, such as fast or slow, or a speed, such as 4.5 km; if left out, the game's usual pace, or the one the journey had"),
        hours: z.union([z.number(), z.string()]).optional().describe(
            "the hours of travel today, when they differ from the game's: more for a forced march, 24 for a ship with its crew, 8 for a boat the party rows",
        ),
    }),

    async run(input, context): Promise<TravelResult>
    {
        const root = requireCampaign(context.folder);
        let world = campaignWorld(root, context);
        const system = campaignSystem(root, context);
        const now = presentDate(root);

        if (now === undefined) {
            throw new Error('The game has no date yet: set it with advance, such as to "day 1, 08:00". Nothing changed.');
        }

        const { scene } = readOpenScene(root);

        if (scene !== undefined && scene.type !== "travel") {
            throw new Error(`A ${scene.type} scene is open, ${scene.title}: close it before the journey, or open a travel scene. Nothing changed.`);
        }

        const roads = roadsOf(world);
        const measures = measuresOf(root, system);
        const journey = readJourney(root);
        const travellers = travellersOf(world, input.who, journey);
        const staying = input.who === undefined ? "" : stayingNote(world, travellers);
        const { movers, vehicle } = moversOf(world, system, travellers);
        const riders = ridersOf(world, movers);
        const ownJourney = journey !== undefined && sameMovers(world, journey, movers) ? journey : undefined;
        checkOtherJourney(world, roads, journey, movers);
        const before = travelledSinceRest(ownJourney, now);
        // Hours given hold until the next rest (TRV-8).
        const given = readHours(input.hours) ?? (before > 0 ? ownJourney?.hours : undefined);
        const setting = { world, system, roads, measures, movers, vehicle, journey: ownJourney, hours: given };
        const plan = input.toward !== undefined || input.across === true ? openPlan(setting, input) : roadPlan(setting, input);
        const goal = plan.goal.to === undefined ? `${plan.goal.heading}` : `to ${plan.goal.to.name}${plan.goal.across ? ", across" : ""}`;
        const call = plan.goal.to === undefined ? `travel toward ${plan.goal.heading}` : `travel to ${plan.goal.to.name}${plan.goal.across ? ", across" : ""}`;
        // A forced march is the walkers' rule, past the game's hours: a vehicle that goes only by water has none.
        const marching = (vehicle === undefined || !isVehicleOnly(world, system, vehicle)) && plan.hours >= (system?.travel?.hours ?? 8);
        const told = { who: namesText(travellers), alone: travellers.length === 1, goal, call, way: plan.way, going: plan.going, hours: plan.hours, beyond: marching ? system?.travel?.beyond : undefined };

        if (before >= dayMinutes(plan.hours)) {
            return { ...told, reached: [], date: formatGameDate(now), travelled: before, hoursLeft: 0, ending: { kind: "spent" }, around: [], notes: [] };
        }

        const why = plan.goal.to === undefined ? `travel ${plan.goal.heading}` : `travel to ${plan.goal.to.name}`;
        const walked = allOrNothing(() => walk(root, context, world, movers, plan, now, dayMinutes(plan.hours) - before, why));
        world = walked.world;
        const { stop, here, covered, date } = walked;
        const travelled = before + minutesBetween(now, date);
        const kept: Journey = { movers: movers.map((page) => page.name), riders, pace: plan.pace, last: date, travelled, hours: given };
        const point = stop === undefined ? (here !== undefined && "at" in here ? here.at : undefined) : "at" in stop.spot ? stop.spot.at : undefined;
        const total = { metres: plan.legs.reduce((sum, leg) => sum + leg.length, 0), minutes: plan.legs.reduce((sum, leg) => sum + leg.length / leg.metresAMinute, 0) };
        const headingLeft = plan.goal.heading !== undefined && input.distance !== undefined ? total.metres - covered.metres : undefined;
        const onRoad = stop !== undefined && "on" in stop.spot ? stop.spot.on : undefined;
        // Where it stopped in the open, on which map (POS-8), and the place the walk left them in: the movers' pages are found again in the world after it.
        const holder = point === undefined ? undefined : locate(world, world.pages.find((page) => page.path === movers[0].path) ?? movers[0]).chain[0];
        const open = { at: point, map: point === undefined ? undefined : plan.map?.name, in: holder?.name };
        saveJourney(root, stop === undefined ? { ...kept, ...open } : { ...kept, to: plan.goal.to?.name, heading: plan.goal.heading, left: headingLeft, on: onRoad, ...open });
        const ending: Ending = stop === undefined
            ? plan.goal.to === undefined ? { kind: "reached" } : { kind: "arrived", chain: [plan.stays ?? plan.goal.to, ...locate(world, plan.stays ?? plan.goal.to).chain].map((page) => page.name) }
            : { kind: stop.kind, where: spotText(world, stop.spot, date, measures, holder, plan.map?.path), left: leftText(plan, total, covered, headingLeft, measures) };
        const around = point === undefined || plan.from === undefined ? [] : aroundLines(world, roads, plan.from, point, measures, holder, plan.map?.path);
        const merged = mergedTimes(walked.times);
        // What holds around the player character where the journey ended, not where the last hour passed (ENV-5).
        const extensionLines = merged === undefined ? [] : await timePassedLines(root, context, now, addDuration(now, merged.passed));
        const time = merged === undefined ? undefined : { ...merged, around: merged.passed >= 60 ? aroundLead(world) : undefined, extensionLines };
        // A passage's conditions are its page's text, the master's to judge (ROA-8).
        const passages = (plan.passages ?? []).map((name) => `The way goes through ${name}, a passage to another map: read its page for when and how it opens.`);
        return {
            ...told,
            reached: walked.reached,
            date: formatGameDate(date),
            travelled,
            hoursLeft: Math.max(0, dayMinutes(plan.hours) - travelled),
            ending,
            around,
            time,
            notes: [...passages, ...walked.notes, ...(staying === "" ? [] : [staying])],
        };
    },

    format(result)
    {
        const head = `${result.who} ${result.ending.kind === "spent" ? "would travel" : result.alone ? "travels" : "travel"} ${result.goal}, ${result.going}: ${result.way}.`;
        const passed = result.reached.length === 0 ? "" : `Passed ${result.reached.join(", ")}.`;
        const then = ` Then go on: ${result.call}.`;
        const done = result.ending.kind === "arrived" || result.ending.kind === "reached";
        return [head, passed, endingText(result), ...result.around, ...result.notes, ...(result.time === undefined ? [] : passedLines(result.time, done ? "" : then))]
            .filter((line) => line !== "")
            .join("\n");
    },
});

/** What walking a plan's legs did (TRV-7): where it stopped and why, if before the end, where the movers are, how far and how long, the times passed. */
interface Walked
{
    stop?: { kind: "event" | "day"; spot: Spot; };
    here?: Spot;
    reached: string[];
    covered: { metres: number; minutes: number; };
    times: TimePassed[];
    notes: string[];
    world: World;
    date: GameDate;
}

/**
 * Walks a plan's legs (TRV-7): the movers go into each leg's road or region, the time passes, and they go into where it leads. It stops at an event a move or the
 * time made due, also one due right as a leg ends, and when the day's minutes `left` end. Minutes are counted on the whole way, so that rounding never adds up.
 */
function walk(root: string, context: Context, start: World, movers: Page[], plan: Plan, now: GameDate, left: number, why: string): Walked
{
    let world = start;
    let date = now;
    let minutesLeft = left;
    let exactSoFar = 0;
    let wholeSoFar = 0;
    let covered = { metres: 0, minutes: 0 };
    let here: Spot | undefined;
    const times: TimePassed[] = [];
    const notes: string[] = [];
    const reached: string[] = [];
    // Each move and passing of time writes pages anew: pages are found again by their file in the world as it is now.
    const current = (page: Page): Page => world.pages.find((other) => other.path === page.path) ?? page;

    const goInto = (place: Page | null): string[] => {
        const fresh = movers.map(current);

        if (fresh.every((mover) => locate(world, mover).chain[0]?.path === place?.path)) {
            return [];
        }

        const done = movePages(root, context, world, fresh, place === null ? undefined : current(place));
        world = done.world;
        notes.push(...done.notes);
        return done.due;
    };

    // Stopped at a point, they go into the smallest region that covers it (TRV-12): the leg's region is a sample's, which near an edge is another's.
    const settle = (spot: Spot): void => {
        if ("at" in spot) {
            goInto(regionAt(world, spot.at, plan.map?.path)?.page ?? null);
        }
    };

    const walked = (stop?: Walked["stop"]): Walked => ({ stop, here, reached, covered, times, notes, world, date });

    for (const [index, leg] of plan.legs.entries()) {
        const last = index === plan.legs.length - 1;

        if (minutesLeft <= 0) {
            return walked({ kind: "day", spot: here ?? leg.at(0) });
        }

        if (leg.into !== undefined && goInto(leg.into).length > 0) {
            return walked({ kind: "event", spot: leg.at(0) });
        }

        const exact = leg.length / leg.metresAMinute;
        const planned = Math.max(0, Math.round(exactSoFar + exact) - wholeSoFar);
        const wanted = Math.min(planned, minutesLeft);
        const passed = wanted > 0 ? passTime(root, context, world, date, wanted, why, hoursText(wanted)) : undefined;
        const minutes = passed?.passed ?? 0;

        if (passed !== undefined) {
            times.push(passed);
            date = addDuration(date, minutes);
            minutesLeft -= minutes;
            world = campaignWorld(root, context);
        }

        if (minutes < planned) {
            covered = { metres: covered.metres + leg.length * (minutes / planned), minutes: covered.minutes + exact * (minutes / planned) };
            const spot = leg.at(leg.length * (minutes / planned));
            settle(spot);
            return walked({ kind: minutes < wanted ? "event" : "day", spot });
        }

        exactSoFar += exact;
        wholeSoFar += planned;
        covered = { metres: covered.metres + leg.length, minutes: covered.minutes + exact };
        here = leg.then === undefined ? leg.at(leg.length) : { place: leg.then.name };
        const due = leg.then === undefined ? [] : goInto(leg.then);

        if (!last && (due.length > 0 || (passed?.due.length ?? 0) > 0)) {
            return walked({ kind: "event", spot: here });
        }

        if (!last && leg.passes !== undefined) {
            reached.push(`${leg.passes} (${formatGameDate(date)})`);
        }
    }

    if (here !== undefined) {
        settle(here);
    }

    return walked();
}

/**
 * One journey at a time (TRV-9): another group stopped between places, on a road or in the open, would lose where it is; refused, with what to do instead.
 */
function checkOtherJourney(world: World, roads: Roads, journey: Journey | undefined, movers: Page[]): void
{
    if (journey === undefined || sameMovers(world, journey, movers)) {
        return;
    }

    const others = moversNamed(world, journey);
    const stopped = journeyStart(world, roads, journey, others) !== undefined || journeyPoint(world, journey, others) !== undefined;

    if (stopped && (journey.to !== undefined || journey.heading !== undefined || journey.at !== undefined)) {
        throw new Error(
            `${others.map((page) => page.name).join(", ")} stopped on a journey between places, and rpg keeps one journey at a time: move ${
                movers.map((page) => page.name).join(", ")
            } with move, or bring that journey to a place first. Nothing changed.`,
        );
    }
}

/** The travellers (TRV-6): the characters named, or the party where the player character is; in the open, those of its journey. */
function travellersOf(world: World, who: string | string[] | undefined, journey: Journey | undefined): Page[]
{
    const names = textsOf(who);

    if (names.length === 0) {
        const party = travellingParty(world, partyLead(world, journey?.movers ?? [], "Give who, the characters who travel."), journey?.movers ?? []);

        if (party.length === 0) {
            throw new Error("There is no player character to travel: give who, the characters who travel. Nothing changed.");
        }

        return party;
    }

    return names.map((name) => {
        const page = pageNamed(world, parsePageReference(name).name);

        if (page?.type !== "character") {
            throw new Error(`${page === undefined ? `There is no page named ${name}` : `${page.name} is not a character`}: who travels are characters; a vehicle goes with those in it. Nothing changed.`);
        }

        return page;
    }).filter((page, index, all) => all.indexOf(page) === index);
}

function readHours(value: number | string | undefined): number | undefined
{
    if (value === undefined || (typeof value === "string" && value.trim() === "")) {
        return undefined;
    }

    const hours = Number(typeof value === "string" ? value.trim().replace(/\s*h$/i, "") : value);

    if (!Number.isFinite(hours) || hours <= 0 || hours > 24) {
        throw new Error(`"${value}" is not a number of hours up to 24, such as hours 10. Nothing changed.`);
    }

    return hours;
}

// The minutes of a day's travel, whole: hours such as 0.0534 move the clock by whole minutes, never 3.204 of them, and by one at least.
function dayMinutes(hours: number): number
{
    return Math.max(1, Math.round(hours * 60));
}

/** The times of a travel's legs as one passing of time: from the first to the last, with every event due, every effect ended and every clock of the new days. */
function mergedTimes(times: TimePassed[]): TimePassed | undefined
{
    const [first, last] = [times[0], times.at(-1)];

    if (first === undefined || last === undefined) {
        return undefined;
    }

    return {
        ...last,
        from: first.from,
        passed: times.reduce((sum, time) => sum + time.passed, 0),
        wanted: times.reduce((sum, time) => sum + time.wanted, 0),
        due: [...new Set(times.flatMap((time) => time.due))],
        stillDue: first.stillDue,
        ended: times.flatMap((time) => time.ended),
        newDays: times.reduce((sum, time) => sum + time.newDays, 0),
        clocks: [...new Set(times.flatMap((time) => time.clocks))],
        newDayPart: times.map((time) => time.newDayPart).find((part) => part !== "") ?? "",
        // What the party used up at every midnight of every leg (UPK-1).
        upkeep: times.flatMap((time) => time.upkeep ?? []),
        // The last dawn of the journey, as an advance through more than one says it (RST-2).
        dawn: times.map((time) => time.dawn ?? []).findLast((lines) => lines.length > 0) ?? [],
    };
}
