// The way between two places of one town (CIT-6): the distance and direction in a straight line, the time on foot as a fact, the quarters and ways it goes
// through, and where it crosses water, the nearest passage. It moves no one and lets no time pass: the master moves the party, and the time, by scenes.
import { comparableText } from "../../core/text.ts";
import { cellOwner, crossingsAlong, distanceBetween, distanceToLine, type Point, pointAlong } from "../../map/index.ts";
import { locate, mapKey, type Page, type World } from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { builtRegionOf } from "../shared/places/built.ts";
import { chainOnMap, measuredStops, placedPosition, type Region, regionsOf } from "../shared/places/placed.ts";
import { pointOf, relationText } from "../shared/places/positions.ts";
import { lengthText, type Measures, sameSpot } from "../shared/places/roads.ts";
import { type LaidWay, minutesText, townPoints, townWays, walkingMinutes } from "../shared/places/town.ts";
import { realLaid, streetOrder } from "../shared/real/lines.ts";
import { realWalk, walkLegs, walkText } from "../shared/real/walk.ts";

// How finely the line is judged for the quarters it goes through, in metres, and at most how many times.
const sampleMetres = 5;
const mostSamples = 400;

// How many streets of a real city a way names, at most (CIT-12).
const mostRealCrossed = 5;

/**
 * The way from a place, or a character's place, to another of the same town (CIT-6), in lines, and the line that closes it; undefined when they are not in one
 * town, or one holds the other, which is no way at all.
 */
export function townRoute(world: World, system: GameSystem | undefined, measures: Measures, origin: Page, destination: Page): { lines: string[]; close: string; } | undefined
{
    const from = origin.type === "place" ? origin : locate(world, origin).chain.find((holder) => holder.type === "place");
    const town = from === undefined ? undefined : builtRegionOf(world, from);

    if (from === undefined || town === undefined || builtRegionOf(world, destination)?.page !== town.page || sameSpot(world, from, destination) !== undefined) {
        return undefined;
    }

    const [start, end] = [endOf(world, from), endOf(world, destination)];

    if (start === undefined || end === undefined) {
        return undefined;
    }

    // In a real city, the walk along its ways (CIT-12); where none joins the two, the straight line as in any town.
    const along = realWalk(world, town.page, start.point, end.point);
    const minutes = minutesText(Math.max(1, walkingMinutes(system, along?.metres ?? distanceBetween(start.point, end.point))));
    const quarters = quartersThrough(world, town, from, destination, start.point, end.point);
    const crossed = waysCrossed(world, start.point, end.point, measures, mapKey(world, town.page), along === undefined);
    const straight = `${relationText(start.point, end.point, measures)} in a straight line`;
    const legs = along === undefined ? [] : walkLegs(along);
    const lines = [
        along === undefined
            ? `${start.name} to ${end.name}, in ${town.page.name}: ${straight}, about ${minutes} on foot.`
            : `${start.name} to ${end.name}, in ${town.page.name}: ${lengthText(along.metres, measures)} along the streets, about ${minutes} on foot; ${straight}.`,
        legs.length === 0 ? "" : `On foot: ${walkText(legs, (metres) => lengthText(metres, measures))}.`,
        quarters.length < 2 ? "" : `Through ${quarters.join(", ")}.`,
        crossed.length === 0 ? "" : `Across ${crossed.join("; ")}.`,
        along === undefined ? "" : "Tell it as the character walks it, or as a local gives it: a landmark and a street or two that matter, not every turning.",
    ];
    return { lines: lines.filter((line) => line !== ""), close: `It moves no one and lets no time pass: move to ${destination.name}, and advance by the time it took when it matters.` };
}

/** Where a way in town starts or ends: the place's point, or the middle of the region that gives it its place when it has none of its own. */
function endOf(world: World, page: Page): { name: string; point: Point; } | undefined
{
    const point = pointOf(world, page);
    const holder = chainOnMap(world, page).find((one) => placedPosition(world, one) !== undefined);
    const middle = holder === undefined ? undefined : placedPosition(world, holder);

    if (point !== undefined) {
        return { name: page.name, point };
    }

    return holder === undefined || middle === undefined ? undefined : { name: `the middle of ${holder.name}`, point: middle };
}

/** The quarters a line goes through, in order: those of its ends by what holds them, between them by whose each point is (CIT-8), none on the town's own. */
function quartersThrough(world: World, town: Region, from: Page, to: Page, start: Point, end: Point): string[]
{
    const quarters = regionsOf(world).filter((region) => locate(world, region.page).chain[0] === town.page && mapKey(world, region.page) === mapKey(world, town.page));

    if (quarters.length === 0) {
        return [];
    }

    const quarterIn = (page: Page): string | undefined => [page, ...locate(world, page).chain].find((holder) => quarters.some((quarter) => quarter.page === holder))?.name;
    const samples = Math.min(mostSamples, Math.max(2, Math.ceil(distanceBetween(start, end) / sampleMetres)));
    // A point no quarter holds is the town's own ground, which names no quarter.
    const between = Array.from({ length: samples - 1 }, (_, index) => cellOwner(pointAlong(start, end, (index + 1) / samples), quarters)).flatMap((owner) => (owner === undefined ? [] : [quarters[owner].page.name]));
    const names = [quarterIn(from), ...between, quarterIn(to)].filter((name) => name !== undefined);
    return names.filter((name, index) => index === 0 || name !== names[index - 1]);
}

/** The ways a line crosses, in order, its ends left out; water with its nearest passage (CIT-6); a real city's streets only when no walk along them is said. */
function waysCrossed(world: World, start: Point, end: Point, measures: Measures, map: string, withReal: boolean): string[]
{
    const length = distanceBetween(start, end);
    const laid = townWays(world, map);
    const own = laid.flatMap((one) => {
        // A way the line starts or ends on is not crossed.
        const along = crossingsAlong(start, end, one.way.line).filter((share) => share * length >= 1 && share * length <= length - 1)[0];
        return along === undefined ? [] : [{ one, along }];
    }).sort((first, second) => first.along - second.along).map(({ one, along }) => {
        const crossing = pointAlong(start, end, along);
        return one.way.water === 0 ? one.page.name : `${one.page.name}, ${passageText(world, laid, one, crossing, measures, map)}`;
    });
    // A real city's streets crossed (CIT-12), each name once, the most important first, at most five; those a page names already left out.
    const real = (withReal ? realCrossed(world, map, start, end) : []).filter((name) => !own.some((other) => comparableText(other).startsWith(comparableText(name))));
    return [...own, ...real];
}

/** The names of a real city's streets a line crosses, its ends left out: each once, the most important kind first, at most five. */
function realCrossed(world: World, map: string, start: Point, end: Point): string[]
{
    const length = distanceBetween(start, end);
    const crossed = realLaid(world, map).flatMap((laid) => laid.ways).flatMap(({ line }) => {
        const rank = streetOrder.indexOf(line.kind);
        const crosses = line.name !== undefined && rank !== -1 && crossingsAlong(start, end, line.points).some((share) => share * length >= 1 && share * length <= length - 1);
        return crosses && line.name !== undefined ? [{ name: line.name, rank }] : [];
    }).sort((first, second) => first.rank - second.rank);
    const names = crossed.map((one) => one.name).filter((name, index, all) => all.findIndex((other) => comparableText(other) === comparableText(name)) === index);
    return names.slice(0, mostRealCrossed);
}

/** "by Ponte Vecchio (120 m north of where the line crosses)": the nearest passage over water, a stop it shares with a way on land, or a bridge or ford on it. */
function passageText(world: World, laid: LaidWay[], water: LaidWay, crossing: Point, measures: Measures, map: string): string
{
    const dry = laid.filter((one) => one.way.water === 0).map((one) => one.page);
    const stops = (road: Page): string[] => (measuredStops(world, road)?.stops ?? []).map((name) => comparableText(name));
    const shared = new Set(dry.flatMap(stops));
    const ownStops = stops(water.page);
    const passages = townPoints(world, map, []).filter(({ page, point }) => {
        const kind = typeof page.fields.kind === "string" ? comparableText(page.fields.kind) : "";
        const isStop = ownStops.includes(comparableText(page.name));
        return (isStop && shared.has(comparableText(page.name))) || ((kind === "bridge" || kind === "ford") && (isStop || distanceToLine(point, water.way.line) <= water.way.water / 2 + 20));
    }).sort((first, second) => distanceBetween(first.point, crossing) - distanceBetween(second.point, crossing));
    const nearest = passages[0];
    const relation = nearest === undefined ? "" : relationText(crossing, nearest.point, measures);
    return nearest === undefined ? "with no bridge or ford on it that a page says" : `by ${nearest.page.name} (${relation === "here" ? "where the line crosses" : `${relation} of where the line crosses`})`;
}
