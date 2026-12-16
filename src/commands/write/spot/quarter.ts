// The position of a quarter in its town (CIT-3): where its circle stays in the town and covers least of its sisters, by a hint or without, and where it lies,
// in words.
import { acrossCandidates, besideCandidates, type Circle, directionName, directionTo, distanceBetween, distanceToLine, type Point, type QuarterGround, quarterPoint, quarterRings, spacingOf } from "../../../map/index.ts";
import { type FieldChange, formatPosition, isEmptyField, type World } from "../../../pages/index.ts";
import { builtRegionOf, groundOf, heldQuarters, type LaidWay, lengthText, type Measures, placedPosition, realSpot, type Region, regionsOf } from "../../shared/places/index.ts";
import { type Hint, namedWay, nearPoint, type Placing, toMetre, withoutPosition } from "./hint.ts";

/** A quarter written in a region of a town (CIT-3): the region that holds it, its radius, its sisters, the town's ways, and where its circle may go. */
interface Quarter
{
    container: Region;
    radius: number;
    sisters: Region[];
    laid: LaidWay[];
    ground: QuarterGround;
}

/** The quarter a place with a radius is, held by a region of a town on the town's map; undefined for any other place. */
export function quarterGround(world: World, placing: Placing, change: FieldChange, radius: number | undefined): Quarter | undefined
{
    const container = placing.holder === undefined ? undefined : regionsOf(world).find((one) => one.page === placing.holder);
    const ownMap = !isEmptyField(change.set?.map ?? placing.page?.fields.map);

    if (radius === undefined || radius <= 0 || ownMap || container === undefined || builtRegionOf(world, container.page) === undefined) {
        return undefined;
    }

    const sisters = heldQuarters(world, container).filter((sister) => sister.page !== placing.page);
    const ground = groundOf(world, container, placing.page === undefined ? [] : [placing.page], false);
    const circle = (region: Region): Circle => ({ centre: region.centre, radius: region.radius });
    return {
        container,
        radius,
        sisters,
        laid: ground.laid,
        ground: { town: circle(container), sisters: sisters.map(circle), waters: ground.waters, ways: ground.ways.filter((way) => way.water > 0) },
    };
}

/**
 * The position of a quarter (CIT-3): where its circle stays in the town and covers least of its sisters, by a hint or without; for one that keeps its position
 * (POS-3) and now covers a sister's middle or is covered, where to move it. A position written as it is stays.
 */
export function quarterToWrite(world: World, measures: Measures, placing: Placing, given: FieldChange, quarter: Quarter, asked: Hint | undefined): { change: FieldChange; notes: string[]; }
{
    const { name, page } = placing;
    // In a real city, a new quarter's middle where OpenStreetMap has its name, or the name `at` gives (CIT-11); when it found none, as in any town.
    const searched = asked?.at ?? (asked === undefined && given.set?.position === undefined && page === undefined ? name : undefined);
    const real = searched === undefined ? undefined : realSpot(world, measures, placing, searched, true);
    const hint = asked?.at === undefined ? asked : undefined;
    const change = asked?.at === undefined ? given : withoutPosition(given);
    const before = real?.notes ?? [];

    if (real?.point !== undefined) {
        return { change: { ...change, set: { ...change.set, position: formatPosition(real.point) } }, notes: real.notes };
    }

    if (asked?.at !== undefined && page !== undefined && placedPosition(world, page) !== undefined) {
        return { change, notes: [...before, `${name} keeps its point.`] };
    }

    if (hint === undefined && (change.set?.position !== undefined || (page !== undefined && placedPosition(world, page) !== undefined))) {
        // Only when this write gives the radius: said once, not at every write of the quarter.
        const own = page === undefined || change.set?.position !== undefined || isEmptyField(change.set?.radius) || isEmptyField(page.fields.position) ? undefined : placedPosition(world, page);
        return { change, notes: own === undefined ? [] : coveringNotes(quarter, name, own) };
    }

    const point = hint === undefined ? quarterPoint(toMetre(quarterRings(quarter.ground.town, quarter.radius)), quarter.radius, quarter.ground) : hintedQuarter(world, measures, quarter, name, hint);

    if (point === undefined) {
        const example = `${lengthText(quarter.container.radius / 2, measures)} NE of [[${quarter.container.page.name}]]`;
        return { change, notes: [...before, `${name} found no point in ${quarter.container.page.name} out of the water: give it a position, such as position="${example}".`] };
    }

    return { change: { ...change, set: { ...change.set, position: formatPosition(point) } }, notes: [...before, quarterWhere(quarter, name, point, measures)] };
}

/** The point a hint gives a quarter (CIT-3): beside a place or a region, its circle touching it; across a way, its centre on it. Refused with the fix. */
function hintedQuarter(world: World, measures: Measures, quarter: Quarter, name: string, hint: Hint): Point
{
    const { container, radius, ground } = quarter;
    const near = hint.near === undefined ? undefined : nearPoint(world, container, hint.near, name);

    if (hint.on.length === 2) {
        throw new Error(`A quarter lies across one way, not at a corner of two: write ${name}, set position="on [[${hint.on[0]}]]", or near a place. Nothing changed.`);
    }

    if (hint.on.length === 1) {
        const way = namedWay(world, quarter.laid, builtRegionOf(world, container.page)?.page, hint.on[0], name);
        const from = near?.point ?? container.centre;
        const pieces = [...way.ways].sort((first, second) => distanceToLine(from, first.line) - distanceToLine(from, second.line));
        const point = quarterPoint(toMetre(pieces.flatMap((piece) => acrossCandidates(ground.town, piece.line, from))), radius, ground);

        if (point === undefined) {
            throw new Error(
                `${way.name} passes nowhere in ${container.page.name} where ${name}'s circle, ${
                    lengthText(radius, measures)
                } around its middle, stays inside ${container.page.name} out of the water: give ${name} a smaller radius, or put it near a place. Nothing changed.`,
            );
        }

        return point;
    }

    const around = near === undefined ? undefined : regionsOf(world).find((region) => region.page === near.page);
    const point = near === undefined ? undefined : quarterPoint(toMetre(besideCandidates(ground.town, { centre: near.point, radius: around?.radius ?? 0 }, radius)), radius, ground);

    if (point === undefined || near === undefined) {
        const from = near === undefined ? 0 : Math.round(distanceBetween(near.point, container.centre));
        throw new Error(
            `${name}, ${lengthText(radius, measures)} around its middle, cannot touch ${near?.page.name} and stay inside ${container.page.name} out of the water: ${near?.page.name} is ${
                lengthText(from, measures)
            } from the middle of ${container.page.name}, which is ${lengthText(container.radius, measures)} around. Give ${name} a smaller radius, or put it near another place. Nothing changed.`,
        );
    }

    return point;
}

/** "Città Alta lies in the north-east of Marenza (600 m from its middle), beside Porto.": where a quarter lies in its town, in words (CIT-3). */
function quarterWhere(quarter: Quarter, name: string, point: Point, measures: Measures): string
{
    const { container, radius, sisters } = quarter;
    const distance = distanceBetween(container.centre, point);
    const where = distance < spacingOf(container.radius) / 2
        ? `in the middle of ${container.page.name}`
        : `in the ${eighthName(directionTo(container.centre, point))} of ${container.page.name} (${lengthText(distance, measures)} from its middle)`;
    const gaps = sisters.map((sister) => ({ name: sister.page.name, gap: distanceBetween(sister.centre, point) - sister.radius - radius }));
    const over = gaps.filter((one) => one.gap < -0.5).map((one) => one.name);
    const beside = gaps.filter((one) => one.gap >= -0.5 && one.gap <= radius).sort((first, second) => first.gap - second.gap)[0];
    const next = over.length > 0 ? `, over part of ${over.join(", ")}: no point of ${container.page.name} leaves them whole` : beside === undefined ? "" : `, beside ${beside.name}`;
    return `${name} lies ${where}${next}.`;
}

/**
 * For a place that keeps its position and takes a radius (POS-3, CIT-3): when its circle covers a sister's middle or the sister's covers its own, where the
 * engine would put it, as the command to write.
 */
function coveringNotes(quarter: Quarter, name: string, own: Point): string[]
{
    const { container, radius, sisters, ground } = quarter;
    const touched = sisters.filter((sister) => distanceBetween(sister.centre, own) < Math.max(radius, sister.radius)).map((sister) => sister.page.name);
    const best = touched.length === 0 ? undefined : quarterPoint(toMetre(quarterRings(ground.town, radius)), radius, ground);

    if (best === undefined || distanceBetween(best, own) < 1) {
        return [];
    }

    const distance = distanceBetween(container.centre, best);
    const position = distance < 0.5 ? formatPosition(best) : `${Math.round(distance)} m ${directionName(directionTo(container.centre, best))} of [[${container.page.name}]]`;
    return [
        `${name}'s circle and ${touched.join(", ")}'s overlap past their middles. A position stays as written: to move ${name} where it covers the least of the quarters of ${container.page.name}, write ${name}, set position="${position}".`,
    ];
}

/** The nearest of the eight points of the compass: a town has a north-east, not a north-north-east. */
function eighthName(degrees: number): string
{
    return ["north", "north-east", "east", "south-east", "south", "south-west", "west", "north-west"][((Math.round(degrees / 45) % 8) + 8) % 8];
}
