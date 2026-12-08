import { z } from "zod";
import { requireCampaign } from "../../campaign/index.ts";
import { defineCommand } from "../../core/registry.ts";
import type { Start } from "../../map/index.ts";
import { distanceBetween } from "../../map/index.ts";
import { bracketsHint, locate, mapKey, type Page, pageNamed, parsePageReference, type Position, type World } from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { campaignSystem, campaignWorld, missingSystemHint } from "../shared/campaign/world.ts";
import {
    dayHours,
    durationText,
    gateStarts,
    type Going,
    goingText,
    journeyStart,
    lengthText,
    type Measures,
    measuresOf,
    moversMap,
    moversOf,
    moversPosition,
    noWayText,
    outsidePlace,
    paceOf,
    partyLead,
    pointText,
    positionOf,
    readJourney,
    roadEndOf,
    roadsOf,
    sameSpot,
    stepWithin,
    travellingParty,
    unknownOnRoad,
    wayFor,
    wayText,
} from "../shared/places/index.ts";
import { townRoute } from "./in-town.ts";
import { acrossHint, openLegs } from "./open.ts";

/** What route found, as its output tells it (TRV-5). */
type RouteResult =
    | { kind: "way"; way: string; going: string; time: string; then?: string; }
    | { kind: "there"; text: string; }
    | { kind: "town"; text: string; }
    | { kind: "none"; text: string; };

export const route = defineCommand({
    name: "route",
    description: "How far a place is by road, and how long the journey takes: the stops and roads of the quickest way, the distance and the days, at the party's pace or another. "
        + "With across, straight across country, through the regions and their terrain. Between two places of one town, the straight line, the time on foot, the quarters and ways it crosses. "
        + "It moves no one and lets no time pass: to make the journey, use travel; in a town, move. "
        + "Example: to Rocca, from Guadoscuro, pace fast; or to Torre, across.",
    group: "game",
    readOnly: true,
    positionals: ["to"],
    input: z.object({
        to: z.string().describe("where to: a place"),
        from: z.string().optional().describe("where from: a place, or a character; if left out, where the party is, or where its journey stopped; given, when the player characters are apart"),
        pace: z.string().optional().describe("one of the game's paces, such as fast, or a speed, such as 4.5 km; if left out, the game's usual pace"),
        across: z.boolean().optional().describe("straight across country, off the roads, when both places have a position"),
    }),

    run(input, context): RouteResult
    {
        const root = requireCampaign(context.folder);
        const world = campaignWorld(root, context);
        const system = campaignSystem(root, context);
        const roads = roadsOf(world);
        const measures = measuresOf(root, system);
        const destination = placeNamed(world, input.to, "where to");
        // From where the party is, the journey under way counts; from a place given, none does.
        const journey = input.from === undefined ? readJourney(root) : undefined;
        const travellers = input.from === undefined ? travellingParty(world, partyLead(world, journey?.movers ?? [], "Give from, the place to start from."), journey?.movers ?? []) : [];
        const origin = input.from === undefined ? travellers[0] : placeNamed(world, input.from, "where from", true);

        if (origin === undefined) {
            throw new Error("There is no player character to start from: give from, a place.");
        }

        const { movers, vehicle } = travellers.length === 0 ? { movers: [origin], vehicle: undefined } : moversOf(world, system, travellers);
        const onRoad = journey === undefined ? undefined : journeyStart(world, roads, journey, movers);
        const departure = roadEndOf(world, roads, origin);
        const arrival = roadEndOf(world, roads, destination);

        if (input.across === true) {
            // Under way, the map is the movers' as travel judges it, which in the open is the one their journey stopped on (POS-8).
            const map = journey === undefined ? mapKey(world, outsidePlace(world, origin)) : (moversMap(world, journey, movers)?.path ?? "");
            const from = journey === undefined ? positionOf(world, origin) : moversPosition(world, roads, journey, movers);
            return acrossRoute(world, system, measures, from, map, origin, destination, input.pace);
        }

        // Between two places of one town: as the crow flies, the time on foot as a fact, no time passing; and by its ways, when they join them (CIT-6).
        const inTown = onRoad === undefined ? townRoute(world, system, measures, origin, destination) : undefined;
        const finish = (result: RouteResult): RouteResult =>
            inTown === undefined
                ? result
                : { kind: "town", text: [...inTown.lines, ...(result.kind === "way" ? [`By its ways: ${result.way}. ${result.going[0].toUpperCase()}${result.going.slice(1)}: ${result.time}.`] : []), inTown.close].join("\n") };
        const paced = input.pace !== undefined || vehicle !== undefined || (system?.travel?.pace !== undefined && system.travel.paces[system.travel.pace] !== undefined);
        const lost = onRoad === undefined ? unknownOnRoad(world, roads, origin) : undefined;

        if (lost !== undefined) {
            return finish({ kind: "none", text: lost });
        }

        if (arrival === undefined) {
            return finish({ kind: "none", text: `${offRoadText(world, destination, "to")}${acrossHint(world, origin, destination, measures)}` });
        }

        if (onRoad === undefined && departure === undefined) {
            return finish({ kind: "none", text: `${offRoadText(world, origin, "from")}${acrossHint(world, origin, destination, measures)}` });
        }

        const spot = onRoad === undefined && departure !== undefined ? sameSpot(world, departure.spot, arrival.spot) : undefined;

        if (spot !== undefined || (inTown !== undefined && !paced)) {
            return finish({ kind: "there", text: `${origin.name} and ${destination.name} are one spot for a journey, in ${spot?.name}: no road to travel, move is enough.` });
        }

        const going: Going = { pace: paceOf(system, input.pace, vehicle), vehicle };
        const starts: Start[] = onRoad === undefined ? (departure?.stops ?? []).map((stop) => ({ stop: stop.name })) : [onRoad];
        const gates = onRoad === undefined ? gateStarts(departure) : [];
        const way = wayFor(world, system, roads, starts, arrival, going, gates);

        if (way === undefined) {
            return finish({ kind: "none", text: `${noWayText(world, system, roads, starts, arrival, going, gates)}${acrossHint(world, origin, destination, measures)}` });
        }

        const { start } = way;
        const from = "stop" in start ? start.stop : `${start.stretch.road}, ${lengthText(start.done, measures)} past ${start.stretch.from}`;
        // Into the destination only when the stop is not one it holds, where the party stays (ROA-5).
        const down = way.goal === destination || locate(world, way.goal).chain.includes(destination) ? "" : `, then into ${destination.name}`;
        return finish({ kind: "way", way: `${wayText(way, from, measures)}${down}`, going: goingText(world, system, going, measures), time: durationText(way.minutes, dayHours(system, roads, way, going, undefined)) });
    },

    format(result)
    {
        return result.kind === "way" ? [`${result.way}.`, `${result.going[0].toUpperCase()}${result.going.slice(1)}: ${result.time}.`, result.then ?? ""].filter((line) => line !== "").join("\n") : result.text;
    },
});

/** The way straight across country (TRV-12): the regions it goes through, the distance and the time at the pace; or why there is none, with how to give a position. */
function acrossRoute(world: World, system: GameSystem | undefined, measures: Measures, from: Position | undefined, map: string, origin: Page, destination: Page, pace: string | undefined): RouteResult
{
    // Into a structure, as far as its point on the map outside it; entering and changing level is a step (LVL-6).
    const [goal, within] = [outsidePlace(world, destination), stepWithin(world, origin, destination)];

    if (within !== undefined) {
        return { kind: "there", text: `${origin.name} and ${destination.name} are both in ${within.name}: going in and changing level is a step, move is enough.` };
    }

    const to = positionOf(world, goal);
    const missing = from === undefined ? origin : to === undefined ? goal : undefined;

    if (from === undefined || to === undefined) {
        return { kind: "none", text: `${missing?.name} has no position on the map: give it one, such as write ${missing?.name}, set position="12 km NE of [[<a place with one>]]".` };
    }

    // Across country one stays on one map (POS-8): to another, a passage leads.
    if (mapKey(world, goal) !== map) {
        return { kind: "none", text: `${destination.name} is on another map than ${origin.name}: across country one stays on one map. A passage, a road of kind portal, leads from one to the other.` };
    }

    const going: Going = { pace: paceOf(system, pace, undefined) };
    const legs = openLegs(world, system, from, to, going.pace?.speed ?? 0, map);
    const through = legs.map((leg) => `${leg.region?.name ?? "the open"} (${lengthText(leg.length, measures)})`).join(", ");
    const minutes = legs.reduce((sum, leg) => sum + leg.length / leg.metresAMinute, 0);
    const into = goal === destination ? "" : `, then into ${destination.name}`;
    const way = `Straight from ${pointText(world, from, measures, map)} to ${goal.name}, ${lengthText(distanceBetween(from, to), measures)} through ${through || "nothing"}${into}`;
    return { kind: "way", way, going: goingText(world, system, going, measures), time: durationText(minutes, system?.travel?.hours ?? 8), then: `To go: travel to ${destination.name}, across.` };
}

/** A place by name or alias, for where a journey goes or starts; a character too, where it starts, for the place it is in. */
function placeNamed(world: World, name: string, role: string, characterToo = false): Page
{
    const reference = parsePageReference(name);
    const page = pageNamed(world, reference.name);

    if (page === undefined) {
        throw new Error(`There is no page named ${reference.name}, ${role}.${bracketsHint(reference.name) || " Look for it with find."}${missingSystemHint(world)}`);
    }

    if (page.type !== "place" && !(characterToo && page.type === "character")) {
        throw new Error(`${page.name} is not a place: give a place ${role}${characterToo ? ", or a character" : ""}.`);
    }

    return page;
}

/** Why a journey has no road at one end (ROA-5): no place of its chain is a stop; where it starts, said of where the one who leaves is. */
function offRoadText(world: World, page: Page, end: "from" | "to"): string
{
    const chain = [page, ...locate(world, page).chain].filter((holder) => holder.type === "place").map((holder) => holder.name);
    const head = end === "to" ? `No road reaches ${page.name}` : page.type === "place" ? `No road leaves from ${page.name}` : `No road leaves from where ${page.name} is`;
    return `${head}: none of ${chain.join(" › ")} is a stop of a road. Write one, a place with stops, such as write "Strada del passo", type place, set stops=[[A]], 8 km, [[${chain.at(-1) ?? page.name}]].`;
}
