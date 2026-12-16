// What a journey is about to do (TRV-4, TRV-7, TRV-12): its legs by road, by the quickest way stop by stop, or off the roads, straight to a place or one way
// through the regions; where it starts and ends.
import { readLength } from "../../core/length.ts";
import { directionHelp, directionName, distanceBetween, pointAlong, pointFrom, readDirection, type Start } from "../../map/index.ts";
import { bracketsHint, locate, mapKey, mapOf, type Page, pageNamed, parsePageReference, type Position, type World } from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { missingSystemHint } from "../shared/campaign/world.ts";
import {
    dayHours,
    durationText,
    gateStarts,
    type Going,
    goingText,
    isVehicleOnly,
    type Journey,
    journeyStart,
    kindOf,
    lengthText,
    type Measures,
    moversMap,
    moversPosition,
    noWayText,
    type OnRoad,
    outsidePlace,
    paceOf,
    pointText,
    positionOf,
    type RoadEnd,
    roadEndOf,
    type Roads,
    sameSpot,
    speedOf,
    stepEnd,
    stepWithin,
    unknownOnRoad,
    wayFor,
    wayText,
} from "../shared/places/index.ts";
import { acrossHint, openLegs } from "./open.ts";

/** Where a stopped journey is: on a road, at a point in the open, or at a place. */
export type Spot = { on: OnRoad; } | { at: Position; } | { place: string; };

/** A leg of a journey (TRV-7, TRV-12): where the movers go first, a road, a region or the open (null), how far and how fast, where they arrive after it, and where they are along it. */
interface Leg
{
    into?: Page | null;
    length: number;
    metresAMinute: number;
    then?: Page;
    /** The stop said as passed when they reach `then` before the end. */
    passes?: string;
    at(covered: number): Spot;
}

/** What a travel is about to do: its legs, how it is told, where it goes, the hours of its day, and for a journey off the roads where it starts. */
export interface Plan
{
    legs: Leg[];
    goal: { to?: Page; heading?: string; across: boolean; };
    way: string;
    going: string;
    pace?: string;
    hours: number;
    from?: Position;
    /** Off the roads, the map it goes on (POS-8); undefined for the main one. */
    map?: Page;
    /** By road, the passages between maps on the way (ROA-8). */
    passages?: string[];
    /** By road, the stop they stay at on arrival, when the goal holds it, as a town its gate (ROA-5). */
    stays?: Page;
}

/** What both plans read: the hours are those given for the day, if any. */
interface Setting
{
    world: World;
    system: GameSystem | undefined;
    roads: Roads;
    measures: Measures;
    movers: Page[];
    vehicle?: Page;
    journey?: Journey;
    hours?: number;
}

/** A journey by road (TRV-4, TRV-7): from where the journey stopped, or the nearest stop, by the quickest way, stop by stop, and into the destination at last. */
export function roadPlan(setting: Setting, input: { to?: string; pace?: string; }): Plan
{
    const { world, system, roads, measures, movers, vehicle, journey } = setting;

    if (input.to === undefined || input.to.trim() === "") {
        throw new Error("Give where to, a place; or, off the roads, toward with a point of the compass. Nothing changed.");
    }

    const destination = placeNamed(world, input.to);
    const onRoad = journey === undefined ? undefined : journeyStart(world, roads, journey, movers);
    const { starts, arrival, gates } = endsOf(world, roads, movers[0], destination, onRoad);
    const going: Going = { pace: paceOf(system, input.pace ?? (onRoad === undefined ? undefined : journey?.pace), vehicle), vehicle };
    const way = wayFor(world, system, roads, starts, arrival, going, gates);

    if (way === undefined) {
        throw new Error(`${noWayText(world, system, roads, starts, arrival, going, gates)}${acrossHint(world, movers[0], destination, measures)} Nothing changed.`);
    }

    const { start } = way;

    // Who arrives by a stop the goal holds, as a town's gate, stays there; into a place the stop does not hold, as an inn in the town, they go on (ROA-5).
    const stays = way.goal !== destination && locate(world, way.goal).chain.includes(destination) ? way.goal : undefined;
    const speed = speedOf(world, system, roads, going);
    const legs: Leg[] = way.steps.map((step, index) => {
        const road = roads.pages.get(step.stretch.road) as Page;
        const ends = { road: road.name, index: step.stretch.index, from: step.forward ? step.stretch.from : step.stretch.to, toward: stepEnd(step) };
        const begin = step.stretch.length - step.length;
        const last = index === way.steps.length - 1;
        return {
            into: road,
            length: step.length,
            metresAMinute: speed(step.stretch, step.forward) ?? 1,
            then: last ? (stays ?? destination) : (pageNamed(world, ends.toward) as Page),
            passes: last ? undefined : ends.toward,
            at: (done: number): Spot => ({ on: { ...ends, done: begin + done } }),
        };
    });
    const from = "stop" in start ? start.stop : `${start.stretch.road}, ${lengthText(start.done, measures)} past ${start.stretch.from}`;
    const passages = [...new Set(legs.flatMap((leg) => (leg.into !== null && leg.into !== undefined && kindOf(system, leg.into).name === "portal" ? [leg.into.name] : [])))];
    return {
        legs: legs.length > 0 ? legs : [{ length: 0, metresAMinute: 1, then: destination, at: () => ({ place: destination.name }) }],
        goal: { to: destination, across: false },
        way: wayText(way, from, measures),
        going: goingText(world, system, going, measures),
        pace: going.pace?.name ?? input.pace,
        hours: dayHours(system, roads, way, going, setting.hours),
        passages,
        ...(stays === undefined ? {} : { stays }),
    };
}

/**
 * A journey off the roads (TRV-12): from where the movers are on the map, straight to a place with a position, or one way for a distance or until the day's
 * travel ends, through the regions with their terrain, at the pace, never in a vehicle that goes only by water.
 */
export function openPlan(setting: Setting, input: { to?: string; across?: boolean; toward?: string; distance?: string; pace?: string; }): Plan
{
    const { world, system, roads, measures, movers, vehicle, journey } = setting;

    if (input.toward !== undefined && input.to !== undefined) {
        throw new Error("Give to, a place, or toward, a way to go, not both: to Torre with across goes straight there, toward west goes that way. Nothing changed.");
    }

    if (input.toward === undefined && (input.to === undefined || input.to.trim() === "")) {
        throw new Error("across goes straight to a place: give to, such as to Torre, across. Nothing changed.");
    }

    if (vehicle !== undefined && isVehicleOnly(world, system, vehicle)) {
        throw new Error(`${vehicle.name} goes only on the kinds of road made for it: off the roads they go on foot, out of it. Nothing changed.`);
    }

    const from = moversPosition(world, roads, journey, movers);

    if (from === undefined && locate(world, movers[0]).chain.length === 0) {
        throw new Error(`${movers[0].name} is in no place, and no journey says where: move them to a place first, such as the one they last left. Nothing changed.`);
    }

    if (from === undefined) {
        const place = locate(world, movers[0]).chain.find((holder) => holder.type === "place");
        const root = mapOf(world, movers[0]).root;
        const reference = root === undefined ? "a place with one" : `a place of the map of ${root.name}`;
        throw new Error(`${movers[0].name} is where the map has no position: give one to the place they are in, such as write ${place?.name ?? "<place>"}, set position="12 km NE of [[<${reference}>]]". Nothing changed.`);
    }

    const pace = paceOf(system, input.pace ?? journey?.pace, undefined) as NonNullable<Going["pace"]>;
    const hours = setting.hours ?? system?.travel?.hours ?? 8;
    const destination = input.to === undefined ? undefined : placeNamed(world, input.to);
    // Into a structure, as far as its point on the map outside it (LVL-6); within it, going in and changing level is a step.
    const goal = destination === undefined ? undefined : outsidePlace(world, destination);
    const within = destination === undefined || movers[0] === undefined ? undefined : stepWithin(world, movers[0], destination);

    if (within !== undefined) {
        throw new Error(`${movers[0].name} is already in ${within.name}: going in and changing level is a step, no journey: use move. Nothing changed.`);
    }

    // Off the roads one stays on the map one is on: to another, a passage leads (POS-8, ROA-8).
    const map = moversMap(world, journey, movers);

    if (goal !== undefined && mapKey(world, goal) !== (map?.path ?? "")) {
        const where = (root: Page | undefined): string => (root === undefined ? "the main map" : `the map of ${root.name}`);
        throw new Error(
            `${goal.name} is on ${where(mapOf(world, goal).root)}, ${movers[0].name} on ${where(map)}: across country one stays on one map. Go through a passage, a road of kind portal, or move them. Nothing changed.`,
        );
    }

    // Already there only inside the destination: a region holds places kilometres apart, so being in the region is not being at them.
    if (goal !== undefined && movers[0] !== undefined && [movers[0], ...locate(world, movers[0]).chain].includes(goal)) {
        throw new Error(`${movers[0].name} is already in ${goal.name}: no journey, use move for a place inside it. Nothing changed.`);
    }

    const { target, bounded } = goal === undefined ? headingTarget(from, input.toward ?? "", input.distance, journey, pace.speed) : { target: destinationPosition(world, goal), bounded: true };
    const length = distanceBetween(from, target);
    const legs = openLegs(world, system, from, target, pace.speed, map?.path);
    let start = 0;
    const steps: Leg[] = legs.map((leg, index) => {
        const offset = start;
        start += leg.length;
        return {
            into: leg.region ?? null,
            length: leg.length,
            metresAMinute: leg.metresAMinute,
            then: index === legs.length - 1 ? destination : undefined,
            at: (done: number): Spot => ({ at: pointAlong(from, target, length === 0 ? 1 : (offset + done) / length) }),
        };
    });
    const through = legs.map((leg) => `${leg.region?.name ?? "the open"} (${lengthText(leg.length, measures)})`).join(", ") || "nothing";
    const time = durationText(legs.reduce((sum, leg) => sum + leg.length / leg.metresAMinute, 0), hours);
    const heading = input.toward === undefined ? undefined : directionName(readDirection(input.toward) ?? 0);
    const way = destination === undefined
        ? `${heading} from ${pointText(world, from, measures, map?.path)}, ${bounded ? `${lengthText(length, measures)} through ${through}; ${time}` : "until the day's travel ends"}`
        : `straight from ${pointText(world, from, measures, map?.path)} to ${goal?.name}, ${lengthText(length, measures)} through ${through}${goal === destination ? "" : `, then into ${destination.name}`}; ${time}`;
    return {
        legs: steps.length > 0 ? steps : [{ length: 0, metresAMinute: 1, then: destination, at: () => ({ at: target }) }],
        goal: { to: destination, heading, across: true },
        way,
        going: goingText(world, system, { pace }, measures),
        pace: pace.name ?? input.pace,
        hours,
        from,
        ...(map === undefined ? {} : { map }),
    };
}

/**
 * Where a journey one way ends (TRV-12): at the distance given, at what its journey still has to go that way, or, unbounded, past where the day's travel can
 * take it.
 */
function headingTarget(from: Position, toward: string, distance: string | undefined, journey: Journey | undefined, metresAnHour: number): { target: Position; bounded: boolean; }
{
    const degrees = readDirection(toward);

    if (degrees === undefined) {
        throw new Error(`"${toward}" is not a way to go: give ${directionHelp}. Nothing changed.`);
    }

    const given = distance === undefined ? undefined : readLength(distance);

    if (distance !== undefined && given === undefined) {
        throw new Error(`"${distance}" is not a distance: write it in km or m, such as 12 km. Nothing changed.`);
    }

    const sameWay = journey?.heading !== undefined && readDirection(journey.heading) === degrees ? journey.left : undefined;
    const metres = given ?? sameWay;
    // Without a distance, farther than a whole day's travel could go: the day's hours stop it.
    return { target: pointFrom(from, degrees, metres ?? metresAnHour * 24), bounded: metres !== undefined };
}

/** A place's position, for a journey straight to it; refused, with how to give one, when it has none. */
function destinationPosition(world: World, destination: Page): Position
{
    const position = positionOf(world, destination);

    if (position === undefined) {
        throw new Error(`${destination.name} has no position on the map: give it one, such as write ${destination.name}, set position="12 km NE of [[<a place with one>]]". Nothing changed.`);
    }

    return position;
}

/** A place by name or alias, where a journey goes. */
function placeNamed(world: World, name: string): Page
{
    const page = pageNamed(world, parsePageReference(name).name);

    if (page === undefined) {
        const given = parsePageReference(name).name;
        throw new Error(`There is no page named ${given}.${bracketsHint(given) || " Look for it with find."}${missingSystemHint(world)} Nothing changed.`);
    }

    if (page.type !== "place") {
        throw new Error(`${page.name} is not a place: a journey goes to a place. Nothing changed.`);
    }

    return page;
}

/**
 * Where the travel starts and ends (ROA-5, CIT-5, TRV-9): where the journey stopped on its road, else the stops of where the movers are; the stops of the
 * destination. Refused when either has none, or they are already there.
 */
function endsOf(world: World, roads: Roads, mover: Page, destination: Page, onRoad: Start | undefined): { starts: Start[]; arrival: RoadEnd; gates: Start[]; }
{
    const lost = onRoad === undefined ? unknownOnRoad(world, roads, mover) : undefined;

    if (lost !== undefined) {
        throw new Error(`${lost.replace("give from,", "move them to")} Nothing changed.`);
    }

    const departure = onRoad === undefined ? roadEndOf(world, roads, mover) : undefined;
    const arrival = roadEndOf(world, roads, destination);
    const ends: [Page, RoadEnd | undefined][] = onRoad === undefined ? [[mover, departure], [destination, arrival]] : [[destination, arrival]];

    for (const [page, stop] of ends) {
        if (stop === undefined) {
            const chain = [page, ...locate(world, page).chain].filter((holder) => holder.type === "place").map((holder) => holder.name);
            const where = chain.length === 0 ? `${page.name} is in the open` : `none of ${chain.join(" › ")} is a stop of a road`;
            throw new Error(`No road reaches ${page.name}: ${where}. Write one, a place with stops; or go off the roads, with across or toward. Nothing changed.`);
        }
    }

    const spot = departure === undefined || arrival === undefined ? undefined : sameSpot(world, departure.spot, arrival.spot);

    if (spot !== undefined) {
        throw new Error(`${mover.name} and ${destination.name} are one spot for a journey, in ${spot.name}: no road to travel, use move. Nothing changed.`);
    }

    return { starts: onRoad === undefined ? (departure?.stops ?? []).map((stop) => ({ stop: stop.name })) : [onRoad], arrival: arrival as RoadEnd, gates: gateStarts(departure) };
}
