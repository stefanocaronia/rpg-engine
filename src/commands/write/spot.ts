// The point the engine chooses for a place in a town (CIT-3): with no hint, the first free point of a spiral from the centre of the region that holds it; on a
// way, at the corner of two, near a place; a gate on the town's edge. Worked out from the world before the write, written as a position, fixed from then on.
import type { Context } from "../../core/context.ts";
import { readLength } from "../../core/length.ts";
import { appendLogEntry } from "../../core/log.ts";
import { comparableText } from "../../core/text.ts";
import {
    acrossCandidates,
    alongCandidates,
    besideCandidates,
    type Circle,
    cornerCandidates,
    crossingOfLines,
    directionName,
    directionTo,
    distanceBetween,
    distanceToLine,
    firstFree,
    type Found,
    type Ground,
    insidePolygon,
    isStreetKind,
    kindText,
    nearCandidates,
    type Point,
    type QuarterGround,
    quarterPoint,
    quarterRings,
    readDirection,
    spacingOf,
    spiralCandidates,
    type TownWay,
} from "../../map/index.ts";
import { type FieldChange, formatPosition, isEmptyField, locate, mapKey, type Page, pageNamed, pagesWithName, parsePageReference, readPosition, withPage, type World, writePage } from "../../pages/index.ts";
import { builtRegionOf, roadToTown } from "../shared/places/built.ts";
import { edgeOfTown, measuredStops, placedPosition, type Region, regionsOf } from "../shared/places/placed.ts";
import { pointOf } from "../shared/places/positions.ts";
import { lengthText, type Measures, roadsOf } from "../shared/places/roads.ts";
import { groundOf, heldQuarters, type LaidWay, type NamedWay, quarterCell, quarterOf, sistersOf, whereText } from "../shared/places/town.ts";
import { realCityProblem, realLaid, realTownOf, realWaysNamed, streetOrder } from "../shared/real/lines.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { foundInTown } from "./real.ts";

/** A place being written, for its point: its name, its page when it exists, the place that will hold it, its kind. */
export interface Placing
{
    name: string;
    page?: Page;
    holder?: Page;
    kind?: unknown;
}

/** A hint for a position (CIT-3, CIT-11): the ways it is on, one or two, and the place it is near; or, in a real city, the name or address to look for. */
interface Hint
{
    on: string[];
    near?: string;
    at?: string;
    /** Where OpenStreetMap has the street of an address: the place goes by it when the street has no free point (CIT-11). */
    found?: Point;
}

const hintHelp = "on [[a way]], beside it; on [[a way]], [[another]], at their corner; near [[a place]]; or on [[a way]], near [[a place]], such as on [[Via Larga]], near [[Molo]]";

/** A spot of a real city (CIT-11): the point OpenStreetMap gives, when it found one, and what write says. */
interface RealSpot
{
    point?: Point;
    notes: string[];
}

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
 * Where OpenStreetMap has a place of a real city, by the search saved before the write (CIT-11): its point, and what it found, said for a namesake to be
 * seen, with how to refuse it; when it found nothing, a line, and the point is chosen as in any town. Undefined outside a real city, for a place not held by
 * a region of it, or one never searched.
 */
function realSpot(world: World, measures: Measures, placing: Placing, text: string): RealSpot | undefined
{
    const { name, holder } = placing;
    const region = holder === undefined ? undefined : regionsOf(world).find((one) => one.page === holder);
    const result = holder === undefined || region === undefined ? undefined : foundInTown(world, holder, text);

    if (region === undefined || result === undefined) {
        return undefined;
    }

    if (result.found === undefined) {
        return {
            notes: [
                `OpenStreetMap has no ${text} in ${result.town.page.name}: ${name} is invented, placed as in any town.`,
                'If it is a real place, write it, set position="at <its name on the map, or its address>".',
            ],
        };
    }

    const { place, point } = result.found;
    const except = placing.page === undefined ? [] : [placing.page];
    const said = `${foundText(place)} ${name} stands ${whereText(world, point, region, measures, except)}.`;
    // A place named as the street it was found as: the street is the map's already, the place a spot on it; a square found as itself is a place of its own.
    const street = place.street ?? place.name;
    const bare = (text: string): string => comparableText(text).replace(/\s+/g, "");
    const square = bare(place.name) === bare(street) && !isStreetKind(place.kind);
    const named = bare(name) === bare(street) && !square && realStreetOf(world, holder, street).length > 0
        ? [`${street} is a street of the map already: this place is a spot on it, named for what is there, such as a shop or a portico.`]
        : [];
    const refuse = `If it is another place, write ${name}, set position="at <its name or address>", or a hint such as near [[<a place>]].`;
    // A real point stands where it is, the ground of another quarter too; what holds the place stays as written (D-318).
    const outside = region.page === result.town.page || onOwnGround(region, groundOf(world, region, except, false), point)
        ? []
        : [`That point is outside ${region.page.name}'s ground on the map: ${name} stays in ${region.page.name}, as written.`];
    return { point, notes: [said, ...named, refuse, ...outside] };
}

/**
 * "Found on OpenStreetMap: The Dublin Castle, a pub, Parkway 94."; "a house, Pratt Street 12." when its name is its number or its street; "Piazza Grande, a
 * pedestrian street or square." when its street is its name.
 */
function foundText(place: Found): string
{
    const address = [place.street, place.number].filter((part) => part !== undefined).join(" ");
    const same = (one: string | undefined, other: string | undefined): boolean => one !== undefined && other !== undefined && comparableText(one) === comparableText(other);
    const nameless = same(place.name, place.number) || (place.number !== undefined && same(place.name, place.street));
    const parts = [...(nameless ? [] : [place.name]), kindText(place.kind), ...(address === "" || same(address, place.name) ? [] : [address])];
    return `Found on OpenStreetMap: ${parts.join(", ")}.`;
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

/** The pieces of a real street of the real city a place goes in, by name (CIT-11); none elsewhere. */
function realStreetOf(world: World, holder: Page | undefined, name: string): TownWay[]
{
    const real = holder === undefined ? undefined : realTownOf(world, holder);
    return real?.anchor === undefined ? [] : realWaysNamed(world, real.town.page, name).map((one) => one.way);
}

/**
 * After a place is written with places added to what it holds: each of them that has no position, comes into it from elsewhere and is not a stop, a gate or a
 * region gets a point as a new place would (CIT-3), written with its line in the log. Returns the world after it and what write says.
 */
export function placeHeld(root: string, context: Context, before: World, world: World, measures: Measures, holder: Page, added: string[]): { world: World; notes: string[]; }
{
    let now = world;
    const notes: string[] = [];

    for (const name of added) {
        const page = pagesWithName(now, parsePageReference(name).name)[0];
        const was = page === undefined ? undefined : before.pages.find((other) => other.path === page.path);
        const came = page !== undefined && locate(now, page).chain[0]?.path === holder.path && (was === undefined || locate(before, was).chain[0]?.path !== holder.path);

        if (page === undefined || !came || page.type !== "place" || page.system !== undefined || !isEmptyField(page.fields.position) || !isEmptyField(page.fields.stops)) {
            continue;
        }

        const placing = { name: page.name, page, holder: locate(now, page).chain[0], kind: page.fields.kind };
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

/** The forms of a hint; in a real city, its streets by name too, with one of them as the example (CIT-11). */
function hintHelpIn(world: World, holder: Page | undefined): string
{
    const real = holder === undefined ? undefined : realTownOf(world, holder);
    const laid = real?.anchor === undefined ? undefined : realLaid(world, mapKey(world, real.town.page)).find((one) => one.town.page === real.town.page);
    const named = (laid?.ways ?? []).map((one) => one.line).filter((line) => line.name !== undefined && streetOrder.includes(line.kind));
    const street = [...named].sort((first, second) => streetOrder.indexOf(first.kind) - streetOrder.indexOf(second.kind))[0]?.name;
    return street === undefined ? hintHelp : `${hintHelp}; or a street of the map by its name, such as on ${street}`;
}

/**
 * A position written as a hint (CIT-3, CIT-11); undefined for anything else, which reads as a position or relations. `at` takes any text; `on` takes a real
 * street by its name alone too. Refused with how to write it when it does not read.
 */
function readHint(world: World, value: unknown, isRealStreet: (name: string) => boolean, help: string): Hint | undefined
{
    const text = (Array.isArray(value) ? value.map(String).join(", ") : typeof value === "string" ? value : "").trim();
    const at = /^at\s+(\S.*)$/is.exec(text);

    if (at !== null) {
        return { on: [], at: at[1].trim() };
    }

    if (!/^(on|near)\s/i.test(text)) {
        return undefined;
    }

    const found: { on: string[]; near: string[]; } = { on: [], near: [] };
    let word: "on" | "near" = "on";

    for (const part of text.split(",").map((piece) => piece.trim()).filter((piece) => piece !== "")) {
        const match = /^(?:(on|near)\s+)?(\[\[[^\]]+\]\]|[^[\]]+)$/i.exec(part);
        word = match?.[1] === undefined ? word : (match[1].toLowerCase() as "on" | "near");
        const linked = match?.[2].startsWith("[[") === true;

        // A name without brackets only for a street of a real city (CIT-11).
        if (match === null || (!linked && (word !== "on" || !isRealStreet(match[2].trim())))) {
            throw new Error(unreadHintText(world, text, help));
        }

        found[word].push(linked ? parsePageReference(match[2]).name : match[2].trim());
    }

    if (found.on.length > 2 || found.near.length > 1 || (found.on.length === 2 && found.near.length > 0)) {
        throw new Error(`"${text}" asks too much: on takes one way or two, at their corner, and near one place, never with a corner. Write ${help}. Nothing changed.`);
    }

    return { on: found.on, ...(found.near[0] === undefined ? {} : { near: found.near[0] }) };
}

/**
 * Why a hint does not read (CIT-3): the forms a position takes; for the edge of a region in a direction of the compass, that edge as a relation from its middle,
 * a tenth of its radius inside.
 */
function unreadHintText(world: World, text: string, help: string): string
{
    const named = /\[\[[^\]]+\]\]/.exec(text);
    const page = named === null ? undefined : pageNamed(world, parsePageReference(named[0]).name);
    const region = page === undefined ? undefined : regionsOf(world).find((one) => one.page === page);
    // A direction is a whole name, as east, or an abbreviation in capitals, as E: never a word of another language that reads as one.
    const words = text.replace(/\[\[[^\]]*\]\]/g, " ").split(/[\s,]+/).filter((one) => one.length > 3 || (one !== "" && one === one.toUpperCase()));
    const direction = /\b(edge|border|outskirts|rim|walls?)\b/i.test(text) ? words.map(readDirection).find((degrees) => degrees !== undefined) : undefined;
    const edge = region === undefined || direction === undefined
        ? ""
        : ` The ${directionName(direction)} edge of ${region.page.name} is position="${Math.round(region.radius - spacingOf(region.radius))} m ${directionName(direction)} of [[${region.page.name}]]".`;
    return `"${text}" is not a position. Write a hint: ${help}; or a relation: a distance, a direction and a place with a position, such as 300 m NE of [[${
        page?.name ?? "Molo"
    }]]; or no position, and the engine chooses a point in the place that holds it.${edge} Nothing changed.`;
}

/** The point a hint gives (CIT-3), with what write says; refused with the fix. */
function hintedSpot(world: World, measures: Measures, placing: Placing, hint: Hint): { point: Point; notes: string[]; }
{
    const { name } = placing;
    const region = hintRegion(world, placing, hint);
    const except = placing.page === undefined ? [] : [placing.page];
    const ground = groundOf(world, region, except, true);
    const town = builtRegionOf(world, region.page) as Region;
    // A gate on its road needs no line in the town: only the stop outside, toward which it stands on the edge (CIT-5).
    const road = hint.on.length === 1 && hint.near === undefined ? roadsOf(world).pages.get(pageNamed(world, hint.on[0])?.name ?? "") : undefined;
    const placed = placing.page === undefined ? withNewPlace(world, placing, placing.kind === undefined ? {} : { kind: placing.kind }) : { world, page: placing.page };
    const gate = road === undefined ? undefined : edgeSpot(placed.world, town, road, { ...placing, page: placed.page });

    if (gate !== undefined) {
        return { point: gate.point, notes: [`${name} stands on the edge of ${town.page.name}, toward ${gate.outside}.`, ...gate.notes] };
    }

    const ways = hint.on.map((way) => namedWay(world, ground.laid, town.page, way, name));
    const near = hint.near === undefined ? undefined : nearPoint(world, region, hint.near, name);
    const said = (point: Point): string => `${name} stands ${whereText(world, point, region, measures, except, ways)}.`;

    if (ways.length === 2) {
        // A real street is many pieces: the corners of every two that cross, the nearest the region's middle first; two ways of pages, their corner as it comes.
        const pairs = ways[0].ways.flatMap((first) => ways[1].ways.map((second) => [first, second] as const));
        const found = pairs.flatMap(([first, second]) => cornerCandidates(ground, first, second) ?? []);
        const corners = pairs.length === 1 ? found : found.sort((a, b) => distanceBetween(a, region.centre) - distanceBetween(b, region.centre));

        if (corners.length === 0) {
            throw new Error(
                `${ways[0].name} and ${ways[1].name} meet at no corner on the map: they do not cross, or cross almost side by side. Give ${name} a corner of two ways that cross, or put it on one, such as on [[${
                    ways[0].name
                }]]. Nothing changed.`,
            );
        }

        const point = firstFree(toMetre(corners), ground, [...ways[0].ways, ...ways[1].ways]);

        const crossing = pairs.map(([first, second]) => crossingOfLines(first.line, second.line)).find((one) => one !== undefined);

        if (point === undefined && crossing !== undefined && distanceBetween(crossing, region.centre) > region.radius) {
            throw new Error(
                `${ways[0].name} and ${ways[1].name} cross outside ${region.page.name}, ${
                    lengthText(distanceBetween(crossing, region.centre) - region.radius, measures)
                } past its edge: write ${name} in the place that holds that corner, or put it on one of them, such as on [[${ways[0].name}]]. Nothing changed.`,
            );
        }

        if (point === undefined) {
            throw new Error(`The corner of ${ways[0].name} and ${ways[1].name} has no free point in ${region.page.name}: put ${name} on one of them, such as on [[${ways[0].name}]]. Nothing changed.`);
        }

        return { point, notes: [said(point)] };
    }

    if (ways.length === 1) {
        const edge = ways[0].page === undefined ? undefined : edgeSpot(world, town, ways[0].page, placing);

        if (edge !== undefined) {
            return { point: edge.point, notes: [`${name} stands on the edge of ${town.page.name}, toward ${edge.outside}.`, ...edge.notes] };
        }

        const from = near?.point ?? region.centre;
        const pieces = [...ways[0].ways].sort((first, second) => distanceToLine(from, first.line) - distanceToLine(from, second.line));
        const candidates = pieces.flatMap((piece) => alongCandidates(ground, piece, from));
        const inside = (point: Point): boolean => onOwnGround(region, ground, point);
        const point = candidates.some(inside) ? firstFree(toMetre(candidates), ground, ways[0].ways) : undefined;

        // An address is never refused (CIT-11): with no free point, beside the street where OpenStreetMap has it.
        if (point === undefined && hint.found !== undefined) {
            const found = hint.found;
            const nearest = [...ways[0].ways].sort((first, second) => distanceToLine(found, first.line) - distanceToLine(found, second.line))[0];
            const beside = toMetre(alongCandidates(ground, nearest, found).slice(0, 1))[0] ?? toMetre([found])[0];
            const outside = inside(beside) ? [] : [`That point is outside ${region.page.name}'s ground on the map: ${name} stays in ${region.page.name}, as written.`];
            return { point: beside, notes: [said(beside), ...outside] };
        }

        if (!candidates.some(inside)) {
            const passing = ground.laid.filter((laid) => alongCandidates(ground, laid.way, region.centre).some(inside)).map((laid) => laid.page.name);
            const others = passing.length === 0 ? "" : `, such as ${passing.slice(0, 3).join(", ")}`;
            // Through its circle, but only where another quarter has the ground (CIT-8), or not at all.
            const only = candidates.some((point) => distanceBetween(point, region.centre) <= region.radius) ? " but only on ground other quarters have" : "";
            throw new Error(`${ways[0].name} does not pass through ${region.page.name}${only}: put ${name} on a way that does${others}, or near a place of ${region.page.name}. Nothing changed.`);
        }

        if (point === undefined) {
            throw new Error(`${ways[0].name} has no free point left in ${region.page.name}: put ${name} on another way, or near a place of ${region.page.name}. Nothing changed.`);
        }

        return { point, notes: [said(point)] };
    }

    if (near === undefined) {
        throw new Error(`Give ${name} a way to be on or a place to be near: write ${hintHelpIn(world, placing.holder)}. Nothing changed.`);
    }

    // Near a region, as a bay, the rings start from its edge; near the region it goes in, or one holding it, from its middle.
    const around = regionsOf(world).find((one) => one.page === near.page && one.page !== region.page && !locate(world, region.page).chain.includes(one.page));
    const candidates = toMetre(nearCandidates(ground, near.point, around?.radius ?? 0));
    const point = firstFree(candidates, ground);

    if (point === undefined) {
        throw new Error(`No free point near ${near.page.name} in ${region.page.name}: ${nearRefusal(world, measures, region, ground, near, candidates, name)}. Nothing changed.`);
    }

    return { point, notes: [said(point)] };
}

/**
 * Why no point near a place is free in a region (CIT-3), as it is: the place is in another quarter, stands outside the region, on ground another quarter has,
 * or every point around it is taken; with where to write the place instead.
 */
function nearRefusal(world: World, measures: Measures, region: Region, ground: Ground, near: { page: Page; point: Point; }, candidates: Point[], name: string): string
{
    const inCircle = (point: Point): boolean => distanceBetween(point, region.centre) <= region.radius;
    const inside = (point: Point): boolean => onOwnGround(region, ground, point);
    const elsewhere = quarterOf(world, near.page);
    const town = builtRegionOf(world, region.page) ?? region;

    if (candidates.some(inside)) {
        const reach = lengthText(distanceBetween(near.point, candidates[candidates.length - 1]), measures);
        return `every point within ${reach} of ${near.page.name} is taken, by other places, ways or water. Put ${name} near another place of ${region.page.name}, or leave position out and the engine chooses one`;
    }

    if (elsewhere !== undefined && elsewhere.page !== region.page && !locate(world, region.page).chain.includes(elsewhere.page)) {
        return `${near.page.name} is in ${elsewhere.page.name}. Write ${name} in [[${elsewhere.page.name}]] to put it near ${near.page.name}, or near a place of ${region.page.name}`;
    }

    if (!candidates.some(inCircle)) {
        const beyond = lengthText(Math.max(0, distanceBetween(near.point, region.centre) - region.radius), measures);
        const remedy = town.page !== region.page && distanceBetween(near.point, town.centre) <= town.radius + 1 ? `write ${name} in [[${town.page.name}]] to put it near ${near.page.name}` : `put ${name} near a place inside it`;
        return `${near.page.name} stands outside ${region.page.name}, ${beyond} past its edge. ${remedy[0].toUpperCase()}${remedy.slice(1)}`;
    }

    const owner = sistersOf(world, region).sisters.find((sister) => sister !== region && (quarterCell(world, sister) ?? []).length > 0 && insidePolygon(near.point, quarterCell(world, sister) ?? []));
    return owner === undefined
        ? `the ground around ${near.page.name} is not ${region.page.name}'s, as its quarters share the town. Write ${name} in [[${town.page.name}]] to put it near ${near.page.name}`
        : `the ground around ${near.page.name} is ${owner.page.name}'s, as its quarters share the town. Write ${name} in [[${owner.page.name}]] to put it near ${near.page.name}`;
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

/** The world with a new place in its holder, as it will be once written, and its page: for what its roads give it before it is (POS-4, CIT-5). */
function withNewPlace(world: World, placing: Placing, fields: Page["fields"]): { world: World; page: Page; }
{
    const page: Page = { name: placing.name, type: "place", path: "", fields, body: "" };
    const holder = placing.holder;
    const contains = holder === undefined ? [] : Array.isArray(holder.fields.contains) ? holder.fields.contains : isEmptyField(holder.fields.contains) ? [] : [holder.fields.contains];
    const added = withPage(world, undefined, page);
    return { world: holder === undefined ? added : withPage(added, holder, { ...holder, fields: { ...holder.fields, contains: [...contains, `[[${placing.name}]]`] } }), page };
}

/** Whether a point is on a region's own ground (CIT-8): its circle and cell, out of its smaller sisters' circles and of the quarters it holds. */
function onOwnGround(region: Region, ground: Ground, point: Point): boolean
{
    return distanceBetween(point, region.centre) <= region.radius && (ground.cell === undefined || insidePolygon(point, ground.cell))
        && (ground.smaller ?? []).every((sister) => distanceBetween(point, sister.centre) > sister.radius) && ground.held.every((cell) => !insidePolygon(point, cell));
}

/** The region a hint places in: the one that will hold the place, in a town; refused with the fix outside one, and inside a place without a radius. */
function hintRegion(world: World, placing: Placing, hint: Hint): Region
{
    const { name, holder } = placing;
    // The region of the place it is near, as the quarter to write it in.
    const nearPage = hint.near === undefined ? undefined : pageNamed(world, hint.near);
    const quarter = nearPage === undefined ? undefined : quarterOf(world, nearPage);
    const region = holder === undefined ? undefined : regionsOf(world).find((one) => one.page === holder);

    if (holder === undefined) {
        throw new Error(
            `${name} is in no place: on and near put a place inside a town. Write it in one, such as in [[${quarter?.page.name ?? "<a quarter>"}]], or give a relation, such as 12 km NE of [[<a place with a position>]]. Nothing changed.`,
        );
    }

    if (builtRegionOf(world, holder) === undefined) {
        throw new Error(`${holder.name} is not in a town, a region with a fabric: a position "on" or "near" places a place inside one. Give a relation instead, such as 12 km NE of [[<a place with a position>]]. Nothing changed.`);
    }

    if (region === undefined) {
        throw new Error(`${name} is inside ${holder.name}, which has no radius: it stands where ${holder.name} is. A position "on" or "near" places a place held by the town or one of its quarters. Nothing changed.`);
    }

    return region;
}

/**
 * The way a hint names, as the town lays it out, or a street of a real city by its name, without a page (CIT-11); refused when it is neither, or has no line
 * on the map.
 */
function namedWay(world: World, laid: LaidWay[], town: Page | undefined, name: string, placed: string): NamedWay
{
    const page = pageNamed(world, name);
    const road = page === undefined ? undefined : roadsOf(world).pages.get(page.name);
    const found = road === undefined ? undefined : laid.find((one) => one.page === road);
    const real = found === undefined && town !== undefined ? realWaysNamed(world, town, name) : [];

    if (found !== undefined && road !== undefined) {
        return { name: road.name, page: road, ways: [found.way] };
    }

    if (real.length > 0) {
        return { name: real[0].line.name ?? name, ways: real.map((one) => one.way) };
    }

    if (road === undefined) {
        throw new Error(`${name} is not a way: on takes a road, a place with stops, such as write "${name}", type place, set stops=[[A]], [[B]]. Nothing changed.`);
    }

    throw new Error(`${road.name} has no line on this map: two of its stops need a point there. Give them positions, or put ${placed} near a place. Nothing changed.`);
}

/** The place a hint is near, with its point; refused when it has none on the region's map. */
function nearPoint(world: World, region: Region, name: string, placed: string): { page: Page; point: Point; }
{
    const page = pageNamed(world, name);
    // A region, as a bay, by its centre: the rings start from its edge.
    const point = page === undefined || mapKey(world, page) !== mapKey(world, region.page)
        ? undefined
        : (regionsOf(world).find((one) => one.page === page)?.centre ?? pointOf(world, page));

    if (page === undefined) {
        throw new Error(`No page is called ${name}: near takes a place with a point on the map of ${region.page.name}. Put ${placed} near another, or on a way. Nothing changed.`);
    }

    if (point === undefined) {
        throw new Error(`${page.name} has no point on the map of ${region.page.name}: near takes a place with one. Put ${placed} near another, or on a way. Nothing changed.`);
    }

    return { page, point };
}

/**
 * A gate on the edge of its town (CIT-3, CIT-5): a place of kind gate, or one already a stop of the road, on a road that leaves the town; the point toward the
 * stop outside, and what to write so that journeys arrive there. Undefined for any other place, which stands along the road inside the town.
 */
function edgeSpot(world: World, town: Region, road: Page, placing: Placing): { point: Point; outside: string; notes: string[]; } | undefined
{
    const names = measuredStops(world, road)?.stops ?? [];
    const pages = names.map((stop) => pagesWithName(world, stop)[0]);
    const own = pages.flatMap((page, index) => (page !== undefined && page === placing.page ? [index] : []));
    const gate = typeof placing.kind === "string" && comparableText(placing.kind) === "gate";

    if (roadToTown(world, road, town.page) !== "leaves" || (!gate && own.length === 0)) {
        return undefined;
    }

    const edge = edgeOfTown(world, town, pages, own.length > 0 ? own : pages.map((_, index) => index), (page) => placedPosition(world, page));
    return edge === undefined ? undefined : { point: edge.point, outside: edge.beyond.name, notes: gateNotes(road, placing.name, town, names, edge.index, edge.next) };
}

/** What to write so that journeys arrive at a gate (CIT-5): the gate in place of the town among the road's stops, or between the stops inside and outside. */
function gateNotes(road: Page, name: string, town: Region, stops: string[], index: number, next: Page): string[]
{
    if (stops.some((stop) => comparableText(stop) === comparableText(name))) {
        return [];
    }

    if (comparableText(stops[index]) === comparableText(town.page.name)) {
        const written = Array.isArray(road.fields.stops) ? road.fields.stops.map(String) : [];
        const replaced = written.map((item) => (/^\s*\[\[/.test(item) && comparableText(parsePageReference(item).name) === comparableText(town.page.name) ? `[[${name}]]` : item));
        return [`For journeys to ${town.page.name} to arrive at ${name}, put it in place of ${town.page.name} among the stops: write ${road.name}, set stops=${replaced.join(", ")}.`];
    }

    return [`For journeys to arrive at ${name}, make it a stop of ${road.name} between ${stops[index]} and ${next.name}.`];
}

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
function quarterGround(world: World, placing: Placing, change: FieldChange, radius: number | undefined): Quarter | undefined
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
function quarterToWrite(world: World, measures: Measures, placing: Placing, given: FieldChange, quarter: Quarter, asked: Hint | undefined): { change: FieldChange; notes: string[]; }
{
    const { name, page } = placing;
    // In a real city, a new quarter's middle where OpenStreetMap has its name, or the name `at` gives (CIT-11); when it found none, as in any town.
    const searched = asked?.at ?? (asked === undefined && given.set?.position === undefined && page === undefined ? name : undefined);
    const real = searched === undefined ? undefined : realSpot(world, measures, placing, searched);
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

/** A change without the position it was given, as `at` gives none that reads. */
function withoutPosition(change: FieldChange): FieldChange
{
    const set = Object.fromEntries(Object.entries(change.set ?? {}).filter(([field]) => field !== "position"));
    return { ...change, set };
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

/** The candidates to the metre, as a position is written (CIT-2), so that the point judged free is the one written. */
function toMetre(points: Point[]): Point[]
{
    return points.map((point) => ({ east: Math.round(point.east) + 0, north: Math.round(point.north) + 0 }));
}
