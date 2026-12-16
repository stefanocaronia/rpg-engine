// The position a write gives a place in a town (CIT-3): with no hint, the first free point of a spiral from the centre of the region that holds it; by a
// hint, a name or an address of a real city; for the places that come into a town held by another. Worked out from the world before the write, fixed from then on.
import type { Context } from "../../../core/context.ts";
import { readLength } from "../../../core/length.ts";
import { appendLogEntry } from "../../../core/log.ts";
import { comparableText } from "../../../core/text.ts";
import { firstFree, type Point, spiralCandidates } from "../../../map/index.ts";
import { type FieldChange, formatPosition, isEmptyField, locate, type Page, pagesWithName, parsePageReference, readPosition, withPage, type World, writePage } from "../../../pages/index.ts";
import { builtRegionOf, foundInTown, groundOf, heldQuarters, measuredStops, type Measures, placedPosition, realCityProblem, realSpot, realStreetOf, realTownOf, regionsOf, roadsOf, whereText } from "../../shared/places/index.ts";
import { newDatedLogEntry } from "../../shared/time/time.ts";
import { hintedSpot, hintHelpIn, type Placing, readHint, toMetre, withNewPlace, withoutPosition } from "./hint.ts";
import { quarterGround, quarterToWrite } from "./quarter.ts";

/**
 * The position a write gives a place in a town (CIT-3), in place of a hint, or chosen when a new place comes into a region of a town without one; with what
 * write says. The change as it was for any other place. Refused with the fix when a hint cannot be followed.
 */
export function spotToWrite(world: World, measures: Measures, placing: Placing, change: FieldChange): { change: FieldChange; notes: string[]; }
{
    const value = change.set?.position;
    const holding = typeof value === "string" ? /^\s*in\s+(\[\[[^\]]+\]\])\s*$/i.exec(value) : null;

    // What holds a place is a parameter of its own, never its position.
    if (holding !== null) {
        throw new Error(
            `"${value}" is not a position: what holds a place is the parameter in, such as write ${placing.name}, type place, in ${holding[1]}, with no position; in a town the engine chooses its point. Nothing changed.`,
        );
    }

    const hint = value === undefined ? undefined : readHint(world, value, (name) => realStreetOf(world, placing.holder, name).length > 0, hintHelpIn(world, placing.holder));

    // at finds a place where OpenStreetMap has it: outside a real city there is nothing to find it in.
    if (hint?.at !== undefined && (placing.holder === undefined || realTownOf(world, placing.holder) === undefined)) {
        // A city with real that is not one yet says why, and what to write on it (CIT-9).
        const city = placing.holder === undefined ? undefined : [placing.holder, ...locate(world, placing.holder).chain].find((page) => realCityProblem(world, page) !== undefined);
        const problem = city === undefined ? undefined : realCityProblem(world, city);
        throw new Error(
            problem === undefined
                ? `"${
                    String(value)
                }" is a position only in a real city, a town with real, where OpenStreetMap finds the place: ${placing.name} is not in one. Give it a hint, such as near [[<a place>]], or no position, and the engine chooses its point. Nothing changed.`
                : `"${String(value)}" is a position only in a real city, where OpenStreetMap finds the place, and ${problem.text} Then write ${placing.name} again. Nothing changed.`,
        );
    }

    const radius = change.set?.radius ?? placing.page?.fields.radius;
    const stops = change.set?.stops ?? placing.page?.fields.stops;
    const quarter = isEmptyField(radius) || !isEmptyField(stops) ? undefined : quarterGround(world, placing, change, readLength(radius));

    if (quarter !== undefined) {
        return quarterToWrite(world, measures, placing, change, quarter, hint);
    }

    if (hint?.at !== undefined) {
        return atToWrite(world, measures, placing, change, hint.at);
    }

    if (hint !== undefined) {
        const spot = hintedSpot(world, measures, placing, hint);
        return { change: { ...change, set: { ...change.set, position: formatPosition(spot.point) } }, notes: spot.notes };
    }

    if (placing.page !== undefined || value !== undefined || !isEmptyField(stops) || !isEmptyField(radius)) {
        // A position given by hand in a real city stands where it is written, though the map knows better (CIT-11): said, never refused.
        const byHand = value !== undefined && isEmptyField(stops) && placing.holder !== undefined && realTownOf(world, placing.holder) !== undefined;
        return { change, notes: byHand ? ['In a real city the engine finds the point: leave position out, or set position="at <its name or address>".'] : [] };
    }

    // In a real city, where OpenStreetMap has it, when it does (CIT-11).
    const real = realSpot(world, measures, placing, placing.name);

    if (real?.point !== undefined) {
        return { change: { ...change, set: { ...change.set, position: formatPosition(real.point) } }, notes: real.notes };
    }

    const chosen = freeSpot(world, measures, placing, placedByRoads(world, placing, change));

    if (chosen.refusal !== undefined) {
        throw new Error(`${chosen.refusal.text}, such as write ${placing.name}, type place, in [[${chosen.refusal.quarters[0]}]]. Nothing changed.`);
    }

    const notes = [...(real?.notes ?? []), ...chosen.notes];
    return chosen.point === undefined ? { change, notes } : { change: { ...change, set: { ...change.set, position: formatPosition(chosen.point) } }, notes };
}

/**
 * A position `at` a name or an address in a real city (CIT-11): where OpenStreetMap has it; else a point chosen as in any town, with a line, never a refusal; a
 * place that already has a point keeps it.
 */
function atToWrite(world: World, measures: Measures, placing: Placing, change: FieldChange, text: string): { change: FieldChange; notes: string[]; }
{
    const without = withoutPosition(change);
    const placed = (point: Point): FieldChange => ({ ...without, set: { ...without.set, position: formatPosition(point) } });
    const street = streetWithoutNumber(world, placing, text);

    // An address whose street OpenStreetMap knows, not its number: along that street, as on it (CIT-3), and said so.
    if (street !== undefined) {
        const spot = hintedSpot(world, measures, placing, { on: [street.name], found: street.at });
        const known = `OpenStreetMap knows ${street.name}, not the number ${street.number} on it: ${placing.name} is put along it, as on [[${street.name}]].`;
        const fix = `If its door is elsewhere on it, write ${placing.name}, set position="on [[${street.name}]], near [[<a place by it>]]".`;
        return { change: placed(spot.point), notes: [known, ...spot.notes, fix] };
    }

    const real = realSpot(world, measures, placing, text);

    if (real?.point !== undefined) {
        return { change: placed(real.point), notes: real.notes };
    }

    const notes = real?.notes ?? [];

    if (placing.page !== undefined && placedPosition(world, placing.page) !== undefined) {
        return { change: without, notes: [...notes, `${placing.name} keeps its point.`] };
    }

    const chosen = freeSpot(world, measures, placing, false);
    const refusal = chosen.refusal === undefined ? [] : [`${chosen.refusal.text}, such as write ${placing.name}, set position="near [[<a place of ${chosen.refusal.quarters[0]}>]]".`];
    return chosen.point === undefined
        ? { change: without, notes: [...notes, ...chosen.notes, ...refusal] }
        : { change: placed(chosen.point), notes: [...notes, ...chosen.notes] };
}

/**
 * The street of an address with a number, as "Via Fioravanti 18" or "18 Pratt Street", when what OpenStreetMap found for it is that street alone, with no
 * number, and the city has it (CIT-11), with where it found it; undefined for any other.
 */
function streetWithoutNumber(world: World, placing: Placing, text: string): { name: string; number: string; at: Point; } | undefined
{
    const number = /^(\d+[a-z]?)\s|\s(\d+[a-z]?)$/i.exec(text.trim());
    const found = number === null || placing.holder === undefined ? undefined : foundInTown(world, placing.holder, text)?.found;
    const name = found?.place.street ?? found?.place.name;

    if (number === null || found === undefined || name === undefined || found.place.number !== undefined || realStreetOf(world, placing.holder, name).length === 0) {
        return undefined;
    }

    return { name, number: number[1] ?? number[2], at: found.point };
}

/**
 * After a place is written with places added to what it holds: each of them that has no position, comes into it from elsewhere and is not a stop, a gate or a
 * region gets a point as a new place would (CIT-3), written with its line in the log. Returns the world after it and what write says. With `realLater`, a place
 * that comes into a town with real waits, but a quarter: it is searched once the town has its centre and streets (CIT-11).
 */
export function placeHeld(root: string, context: Context, before: World, world: World, measures: Measures, holder: Page, added: string[], realLater = false): { world: World; notes: string[]; }
{
    let now = world;
    const notes: string[] = [];

    for (const came of cameInto(before, world, holder, added)) {
        // As it is now: one named twice took its point already.
        const page = now.pages.find((one) => one.path === came.path) ?? came;
        const placing = { name: page.name, page, holder: locate(now, page).chain[0], kind: page.fields.kind };

        if (!isEmptyField(page.fields.position) || (realLater && isEmptyField(page.fields.radius) && realTownOf(now, placing.holder) !== undefined)) {
            continue;
        }

        // A quarter as a quarter written in it (CIT-3), any other region as before: it waits for a position.
        const quarter = isEmptyField(page.fields.radius) ? undefined : quarterGround(now, placing, {}, readLength(page.fields.radius));
        const spot = quarter === undefined ? undefined : quarterToWrite(now, measures, placing, {}, quarter, undefined);
        const chosen = !isEmptyField(page.fields.radius)
            ? { point: readPosition(spot?.change.set?.position), notes: spot?.notes ?? [], refusal: undefined }
            : freeSpot(now, measures, placing, placedPosition(now, page) !== undefined);
        notes.push(...chosen.notes, ...(chosen.refusal === undefined ? [] : [`${chosen.refusal.text}, and move it there, such as move, page "${page.name}", to ${chosen.refusal.quarters[0]}.`]));

        if (chosen.point !== undefined) {
            const position = formatPosition(chosen.point);
            now = withPage(now, page, writePage(now, page.name, undefined, { set: { position } }).page);
            appendLogEntry(root, newDatedLogEntry(root, context, "page-updated", "hidden", { page: page.name, set: { position }, why: `a point in ${holder.name}` }));
        }
    }

    return { world: now, notes };
}

/** The places added to what a place holds that came into it from elsewhere, with no position and no stops, as the world is after the write (CIT-3). */
export function cameInto(before: World, now: World, holder: Page, added: string[]): Page[]
{
    return added.flatMap((name) => {
        const page = pagesWithName(now, parsePageReference(name).name)[0];
        const was = page === undefined ? undefined : before.pages.find((other) => other.path === page.path);
        const came = page !== undefined && locate(now, page).chain[0]?.path === holder.path && (was === undefined || locate(before, was).chain[0]?.path !== holder.path);
        return page === undefined || !came || page.type !== "place" || page.system !== undefined || !isEmptyField(page.fields.position) || !isEmptyField(page.fields.stops) ? [] : [page];
    });
}

/**
 * The point chosen for a place with no hint (CIT-3): none for one its roads already place (POS-4), for a gate, which waits for its road, nor outside a region
 * of a town; a refusal, with the quarters to choose from, when the region holds quarters and has no free point outside them.
 */
function freeSpot(world: World, measures: Measures, placing: Placing, fromRoads: boolean): { point?: Point; notes: string[]; refusal?: { text: string; quarters: string[]; }; }
{
    const { name, holder } = placing;
    const region = holder === undefined ? undefined : regionsOf(world).find((one) => one.page === holder);
    const town = region === undefined ? undefined : builtRegionOf(world, region.page);

    if (region === undefined || town === undefined || fromRoads) {
        return { notes: [] };
    }

    if (typeof placing.kind === "string" && comparableText(placing.kind) === "gate") {
        return {
            notes: [
                `${name} is a gate: it stands on the edge of ${town.page.name} once a road of the world has it as a stop, toward the stop outside. To put it there now, write ${name}, set position="on [[<that road>]]".`,
            ],
        };
    }

    const ground = groundOf(world, region, placing.page === undefined ? [] : [placing.page], false);
    const point = firstFree(toMetre(spiralCandidates(ground)), ground);
    const quarters = heldQuarters(world, region).map((quarter) => quarter.page.name);

    if (point === undefined && quarters.length > 0) {
        return { notes: [], refusal: { text: `${region.page.name} has no free point for ${name} outside its quarters (${quarters.join(", ")}): say which quarter it is in`, quarters } };
    }

    if (point === undefined) {
        return { notes: [`${region.page.name} has no free point left for ${name}: it stands where ${region.page.name} is until it has one, such as position="near [[<a place of ${region.page.name}>]]".`] };
    }

    return { point, notes: [`${name} stands ${whereText(world, point, region, measures, placing.page === undefined ? [] : [placing.page])}.`] };
}

/**
 * Whether a new place would have a point from its roads once written in its holder (POS-4): a stop between two with points, or on its town's edge. Worked out
 * on the world with the page in it.
 */
function placedByRoads(world: World, placing: Placing, change: FieldChange): boolean
{
    const isStop = [...roadsOf(world).pages.values()].some((road) => (measuredStops(world, road)?.stops ?? []).some((other) => comparableText(other) === comparableText(placing.name)));

    if (!isStop) {
        return false;
    }

    const placed = withNewPlace(world, placing, { ...change.set });
    return placedPosition(placed.world, placed.page) !== undefined;
}
