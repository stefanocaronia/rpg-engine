// A position written as a hint (CIT-3, CIT-11): on a way, at the corner of two, near a place; a gate on the town's edge. How it reads, the point it gives,
// and why it is refused, with the fix.
import { comparableText } from "../../../core/text.ts";
import { alongCandidates, cornerCandidates, crossingOfLines, directionName, distanceBetween, distanceToLine, firstFree, type Ground, insidePolygon, nearCandidates, type Point, readDirection, spacingOf } from "../../../map/index.ts";
import { type FieldChange, isEmptyField, locate, mapKey, type Page, pageNamed, pagesWithName, parsePageReference, withPage, type World } from "../../../pages/index.ts";
import {
    builtRegionOf,
    edgeOfTown,
    groundOf,
    type LaidWay,
    lengthText,
    measuredStops,
    type Measures,
    type NamedWay,
    onOwnGround,
    paintedOf,
    placedPosition,
    pointOf,
    quarterCell,
    quarterOf,
    realLaid,
    realTownOf,
    realWaysNamed,
    type Region,
    regionsOf,
    roadsOf,
    roadToTown,
    shoreHint,
    sistersOf,
    streetOrder,
    whereText,
} from "../../shared/places/index.ts";

/** A place being written, for its point: its name, its page when it exists, the place that will hold it, its kind. */
export interface Placing
{
    name: string;
    page?: Page;
    holder?: Page;
    kind?: unknown;
}

/** A hint for a position (CIT-3, CIT-11): the ways it is on, one or two, and the place it is near; or, in a real city, the name or address to look for. */
export interface Hint
{
    on: string[];
    near?: string;
    at?: string;
    /** Where OpenStreetMap has the street of an address: the place goes by it when the street has no free point (CIT-11). */
    found?: Point;
}

const hintHelp = "on [[a way]], beside it; on [[a way]], [[another]], at their corner; near [[a place]]; or on [[a way]], near [[a place]], such as on [[Via Larga]], near [[Molo]]";

/** The forms of a hint; in a real city, its streets by name too, with one of them as the example (CIT-11). */
export function hintHelpIn(world: World, holder: Page | undefined): string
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
export function readHint(world: World, value: unknown, isRealStreet: (name: string) => boolean, help: string): Hint | undefined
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
export function hintedSpot(world: World, measures: Measures, placing: Placing, hint: Hint): { point: Point; notes: string[]; }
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

/** The world with a new place in its holder, as it will be once written, and its page: for what its roads give it before it is (POS-4, CIT-5). */
export function withNewPlace(world: World, placing: Placing, fields: Page["fields"]): { world: World; page: Page; }
{
    const page: Page = { name: placing.name, type: "place", path: "", fields, body: "" };
    const holder = placing.holder;
    const contains = holder === undefined ? [] : Array.isArray(holder.fields.contains) ? holder.fields.contains : isEmptyField(holder.fields.contains) ? [] : [holder.fields.contains];
    const added = withPage(world, undefined, page);
    return { world: holder === undefined ? added : withPage(added, holder, { ...holder, fields: { ...holder.fields, contains: [...contains, `[[${placing.name}]]`] } }), page };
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
export function namedWay(world: World, laid: LaidWay[], town: Page | undefined, name: string, placed: string): NamedWay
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
export function nearPoint(world: World, region: Region, name: string, placed: string): { page: Page; point: Point; }
{
    const page = pageNamed(world, name);
    // A region, as a bay, by its centre: the rings start from its edge.
    const point = page === undefined || mapKey(world, page) !== mapKey(world, region.page)
        ? undefined
        : (regionsOf(world).find((one) => one.page === page)?.centre ?? pointOf(world, page));

    if (page === undefined) {
        throw new Error(`No page is called ${name}: near takes a place with a point on the map of ${region.page.name}. Put ${placed} near another, or on a way. Nothing changed.`);
    }

    // A sea painted in hexes of 6 km has no point to be near (POS-9): its shore beside the town has.
    if (point === undefined && paintedOf(page) !== undefined && mapKey(world, page) === mapKey(world, region.page)) {
        const town = builtRegionOf(world, region.page) ?? region;
        throw new Error(`${page.name} is painted in hexes of 6 km, with no point beside ${town.page.name}: near takes a place with one. ${shoreHint(world, town, page, placed)} Nothing changed.`);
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

/** A change without the position it was given, as `at` gives none that reads. */
export function withoutPosition(change: FieldChange): FieldChange
{
    const set = Object.fromEntries(Object.entries(change.set ?? {}).filter(([field]) => field !== "position"));
    return { ...change, set };
}

/** The candidates to the metre, as a position is written (CIT-2), so that the point judged free is the one written. */
export function toMetre(points: Point[]): Point[]
{
    return points.map((point) => ({ east: Math.round(point.east) + 0, north: Math.round(point.north) + 0 }));
}
