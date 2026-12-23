import { readLog } from "../../core/log.ts";
import { comparableText } from "../../core/text.ts";
import { distanceBetween } from "../../map/index.ts";
import { isInParty, nearestPlace, type Page, type World } from "../../pages/index.ts";
import type { Scene } from "../../scene/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { formatGameDate, type GameDate, minutesBetween, readGameDate } from "../../time/index.ts";
import {
    aroundText,
    builtRegionOf,
    lengthText,
    mainStreets,
    measuredStops,
    type Measures,
    minutesText,
    pointOf,
    readJourney,
    realWalk,
    relationText,
    roadEndOf,
    roadsJoin,
    roadsOf,
    sameSpot,
    sharedTown,
    stepWithin,
    walkingMinutes,
    walkLegs,
    wayPoint,
} from "../shared/places/index.ts";
import { effectsOn } from "../shared/scene/effects.ts";
import { isDated, plannedEvents } from "../shared/time/events.ts";
import { readPresent } from "../shared/time/time.ts";

/**
 * A journey made with move (TRV-15): the party taken from one stop of the roads to another, which travel would walk stop by stop, letting the time pass; undefined
 * for any other move. Inside one built region, how far it went instead, when both places have a point; into a place of one, what is around it (CIT-6).
 */
export function journeyNote(root: string, world: World, scene: Scene | undefined, system: GameSystem | undefined, riders: Page[], destination: Page, measures: Measures): string | undefined
{
    const roads = roadsOf(world);
    const member = riders.find(isInParty);
    const place = member === undefined ? undefined : nearestPlace(world, member);
    // Right in a way of a town with no journey, from the point of its line where they stand (POS-4).
    const inWay = member === undefined || readJourney(root) !== undefined ? undefined : wayPoint(root, world, member);
    // The town is that of their place, or outside any, of the stop of the way they stand in.
    const anchor = place === undefined || builtRegionOf(world, place) !== undefined ? place : (inWay?.stop ?? place);
    const town = anchor === undefined ? undefined : sharedTown(world, anchor, destination);

    // Who arrives in a place of a town hears what is around it (CIT-6).
    const around = member === undefined || builtRegionOf(world, destination) === undefined ? undefined : aroundText(world, destination, pointOf(world, destination), measures);

    if (place !== undefined && town !== undefined) {
        const [from, to] = [inWay?.point ?? pointOf(world, place), pointOf(world, destination)];
        const relation = from === undefined || to === undefined ? "here" : relationText(from, to, measures);
        // In a real city the minutes are those of the walk along its ways (CIT-12), the way's main streets said; else of the straight line (CIT-6).
        const along = from === undefined || to === undefined ? undefined : realWalk(world, town.page, from, to);
        const walk = from === undefined || to === undefined ? undefined : walkingMinutes(system, along?.metres ?? distanceBetween(from, to));
        const time = walk === undefined || walk < 1 ? "" : ` (about ${minutesText(walk)} on foot)`;
        const streets = along === undefined ? [] : mainStreets(walkLegs(along));
        const by = streets.length === 0 ? "" : ` along ${streets.join(" and ")}`;
        const lines = [
            along === undefined
                ? `${destination.name} is ${relation} of ${place.name}${time}, ${around ?? `in ${town.page.name}`}.`
                : `${destination.name} is ${lengthText(along.metres, measures)} from ${place.name}${by}${time}, ${relation} in a straight line, ${around ?? `in ${town.page.name}`}.`,
            comingOnTheWay(root, world, scene, riders, walk),
            inWay === undefined ? wayToWrite(root, world, town.page, place, destination) : "",
        ];
        return relation === "here" ? undefined : lines.filter((line) => line !== "").join("\n");
    }

    const arrival = around === undefined ? "" : `${destination.name} is ${around}.`;
    const [from, to] = [member === undefined ? undefined : roadEndOf(world, roads, member), roadEndOf(world, roads, destination)];

    // A journey only where roads lead, and never within a structure: changing level is a step (LVL-3).
    if (member === undefined || from === undefined || to === undefined || sameSpot(world, from.spot, to.spot) !== undefined || !roadsJoin(roads, from, to) || stepWithin(world, member, destination) !== undefined) {
        return arrival === "" ? undefined : arrival;
    }

    const [start, end] = [from.stops.length === 1 ? from.stops[0] : from.spot, to.stops.length === 1 ? to.stops[0] : to.spot];
    const journey =
        `${start.name} and ${end.name} are joined by roads: a journey goes with travel, which lets the time pass and moves them stop by stop (route to ${destination.name} says how long); a short way, as across a town, goes as now with move, then advance by the time it took.`;
    return [arrival, journey].filter((line) => line !== "").join("\n");
}

/**
 * What comes within the minutes of a walk in a town (CIT-6): the planned events due, and the effects on who walks that end; for the master to let the time pass
 * when the way matters. Nothing passes here.
 */
function comingOnTheWay(root: string, world: World, scene: Scene | undefined, riders: Page[], walk: number | undefined): string
{
    const now = readPresent(root).date;

    if (now === undefined || walk === undefined || walk < 1) {
        return "";
    }

    const within = (date: GameDate | undefined): boolean => date !== undefined && minutesBetween(now, date) > 0 && minutesBetween(now, date) <= walk;
    const events = plannedEvents(world).filter(isDated).filter((event) => within(event.date)).map((event) => `${event.page.name} is due at ${formatGameDate(event.date)}`);
    const effects = riders.flatMap((rider) =>
        effectsOn(world, scene, rider.name).flatMap((effect) => {
            const end = effect.end !== undefined && "date" in effect.end ? readGameDate(effect.end.date) : undefined;
            return end !== undefined && within(end) ? [`${effect.name} on ${rider.name} ends at ${formatGameDate(end)}`] : [];
        })
    );
    const coming = [...events, ...effects];
    return coming.length === 0 ? "" : `Within those ${minutesText(walk)}: ${coming.join("; ")}. Advance if the way matters.`;
}

/**
 * The second time the party goes between the same two places of a town, by the log (CIT-6), and once more the fifth: how to write the way that joins them, in
 * the town. Nothing when a road has both as stops.
 */
function wayToWrite(root: string, world: World, town: Page, from: Page, to: Page): string
{
    const same = (first: unknown, second: string): boolean => typeof first === "string" && comparableText(first) === comparableText(second);
    const pair = (one: unknown, other: unknown): boolean => (same(one, from.name) && same(other, to.name)) || (same(one, to.name) && same(other, from.name));
    const party = new Set(world.pages.filter(isInParty).map((page) => comparableText(page.name)));
    const before = readLog(root).filter((entry) => {
        const [pages, left] = [entry.data.pages, entry.data.from];
        const movers = Array.isArray(pages) ? pages.filter((name) => typeof name === "string" && party.has(comparableText(name))) : [];
        return entry.type === "moved" && typeof left === "object" && left !== null && movers.some((name) => pair((left as Record<string, unknown>)[name], entry.data.to));
    }).length;
    const joined = [...roadsOf(world).pages.values()].some((road) => {
        const stops = measuredStops(world, road)?.stops ?? [];
        return stops.some((stop) => same(stop, from.name)) && stops.some((stop) => same(stop, to.name));
    });
    return ![1, 4].includes(before) || joined
        ? ""
        : `The party has walked between ${from.name} and ${to.name} before: if a street joins them in play, write it, such as write "<its name>", type place, in [[${town.name}]], set kind=street, stops=[[${from.name}]], [[${to.name}]].`;
}
