// Positions in play (D-259, POS-1–POS-8): where a place is, its own position or one worked out; relations turned into a position; regions; what is near a point;
// each on its map, with the coordinates its map uses (D-320).
import { lengthHelp, readLength } from "../../../../core/length.ts";
import type { Problem } from "../../../../core/problem.ts";
import { comparableText } from "../../../../core/text.ts";
import { biomes, directionHelp, directionName, directionTo, distanceBetween, fabrics, hexOf, hexWidth, meanPoint, placeKinds, pointFrom, readDirection, townKinds } from "../../../../map/index.ts";
import {
    environmentAt,
    formatPosition,
    isEmptyField,
    locate,
    mapKey,
    mapOf,
    type Page,
    pageNamed,
    pagesWithName,
    parsePageReference,
    type Position,
    readEnvironment,
    readPosition,
    readStops,
    sameFrame,
    type World,
} from "../../../../pages/index.ts";
import { builtRegionOf, realOf } from "./built.ts";
import { lengthText, type Measures } from "./measures.ts";
import { hexKey, paintedOf, paintedRegions } from "./painted.ts";
import { chainOnMap, isBuilt, measuredStops, placedPosition, regionsOf, unmeasuredWhy } from "./placed.ts";
import { roadsOf } from "./roads.ts";

/** A relation written for a position (POS-2): a distance in metres, a direction in degrees, and the place it starts from. */
interface Relation
{
    metres: number;
    degrees: number;
    place: string;
}

/** How to write a relation, for messages. */
const relationHelp = "a distance, a direction and a place with a position, such as 12 km NE of [[Guadoscuro]]";

// How much shorter than the straight line a road may be (POS-5), the larger: 1%, as a long road of the world always had; 15 m, as positions written before
// CIT-2 are to the ten metres, up to 14 m off between two of them.
const shortRoadSlack = { share: 0.01, metres: 15 };

// The area of a hex of the grid, in square metres: a region that paints measures its hexes (POS-6, POS-9).
const hexArea = (Math.sqrt(3) / 2) * hexWidth ** 2;

/** The kinds of place that name a town, which write reminds of a fabric (CIT-1) and which are wide (VIEW-6). */
const settlementKinds: string[] = ["city", "town", "village"];

// How many places one with no kind written holds before it is wide (VIEW-6): a quarter holds many, an inn a room or two.
const wideHolds = 3;

/**
 * Whether a place is too wide to be in sight of all it holds (VIEW-6), as a town, a quarter, a stretch of land: it holds other places, and it is a region (POS-6)
 * or a town by its kind, or has no kind and holds many. An inn with its rooms, or a square with its shops, is not.
 */
export function isWide(world: World, place: Page): boolean
{
    const inside = world.pages.filter((page) => page.type === "place" && page !== place && locate(world, page).chain[0] === place).length;
    const { kind, radius, hexes } = place.fields;
    const region = !isEmptyField(radius) || !isEmptyField(hexes);
    const named = typeof kind === "string" && !isEmptyField(kind);
    return inside > 0 && (region || (named ? settlementKinds.includes(comparableText(kind.trim())) : inside >= wideHolds));
}

/**
 * Where a page is on the map (POS-4): the first of its chain, itself first, with a position: its own; for a stop, on the line between the nearest stops of its
 * road that have one, by the lengths, or on the edge of the region its road leaves (CIT-5); undefined when none has one. A character or an item is where the place that holds it is. Only holders with the page's
 * coordinates count (POS-8): a place inside a map of its own is not where the places that hold that map are.
 */
export function positionOf(world: World, page: Page): Position | undefined
{
    for (const holder of chainOnMap(world, page)) {
        const position = placedPosition(world, holder);

        if (position !== undefined) {
            return position;
        }
    }

    return undefined;
}

/** A page's point (CIT-6): where it is (POS-4), when that is a place's point and not a region's centre, as a region is an area; undefined otherwise. */
export function pointOf(world: World, page: Page): Position | undefined
{
    const regions = regionsOf(world);

    for (const holder of chainOnMap(world, page)) {
        const position = placedPosition(world, holder);

        if (position !== undefined) {
            return regions.some((region) => region.page === holder) ? undefined : position;
        }
    }

    return undefined;
}

/**
 * The position a write gives a place (POS-2): written as the engine writes it, or as relations, whose points are averaged, with the largest distance between
 * them. When no place with the same coordinates has a position yet, the one a relation starts from becomes the centre of its map: `origin`, to write too. The
 * places it is given from share their coordinates, and those of the place written when something already holds it (POS-8); a place nothing holds yet takes
 * them, and `map` names the map to put it in. Refused with the fix otherwise.
 */
export function positionFromWrite(world: World, value: unknown, name: string): { position: Position; spread: number; origin?: Page; map?: Page; }
{
    const own = readPosition(value);

    if (own !== undefined) {
        return { position: own, spread: 0 };
    }

    const texts = Array.isArray(value) ? value.map(String) : [String(value)];
    const relations = texts.map((text) => relationOf(text));
    const places = relations.map((relation) => referenceOf(world, relation.place, name));
    const map = sharedMap(world, places, pageNamed(world, name), name);
    const unplaced = places.filter((place) => positionOf(world, place) === undefined);
    const known = world.pages.filter((page) => page.system === undefined && readPosition(page.fields.position) !== undefined && mapOf(world, page).frame === mapOf(world, places[0]).frame);

    if (unplaced.length > 0 && (known.length > 0 || new Set(unplaced).size > 1 || unplaced.length < places.length)) {
        const such = known.length === 0 ? "" : `, such as ${known.slice(0, 3).map((page) => page.name).join(", ")}`;
        throw new Error(`${unplaced[0].name} has no position yet: give it one first, relative to a place that has one${such}, then write ${name}. Nothing changed.`);
    }

    const origin = unplaced[0];
    const points = relations.map((relation, index) => pointFrom(positionOf(world, places[index]) ?? { east: 0, north: 0 }, relation.degrees, relation.metres));
    const spread = Math.max(0, ...points.flatMap((point) => points.map((other) => distanceBetween(point, other))));
    return { position: meanPoint(points), spread, ...(origin === undefined ? {} : { origin }), ...(map === undefined ? {} : { map }) };
}

/**
 * The smallest region of a map, by its key (POS-8), that covers a point (POS-6, D-637): by its circle or by the hexes it paints (POS-9), whichever holds it; a
 * region that paints measures its hexes, one with only a circle its circle. Undefined when none does.
 */
export function regionAt(world: World, point: Position, map = ""): { page: Page; } | undefined
{
    const hex = hexKey(hexOf(point));
    const painted = new Map(paintedRegions(world).filter((region) => region.map === map).map((region) => [region.page, region.hexes]));
    const circles = regionsOf(world).filter((region) => mapKey(world, region.page) === map && distanceBetween(region.centre, point) <= region.radius);
    // Inside a town's circle the town and what it holds, by their circles alone: a hex of 6 km painted over it is never its ground (POS-9).
    const inTown = circles.some((region) => isBuilt(world, region.page));
    const covering = new Set([...circles.map((region) => region.page), ...(inTown ? [] : [...painted].filter(([, hexes]) => hexes.has(hex)).map(([page]) => page))]);

    const size = (page: Page): number => {
        const hexes = inTown ? undefined : painted.get(page);
        const radius = circles.find((region) => region.page === page)?.radius ?? 0;
        return hexes === undefined ? Math.PI * radius ** 2 : hexes.size * hexArea;
    };

    return [...covering].map((page) => ({ page, size: size(page) })).sort((first, second) => first.size - second.size)[0];
}

/**
 * The places near a point (TRV-13): those with a position of their own or from their roads within 3 km, nearest first, at most 5, or else the nearest one; each
 * as "Torre Mozza, 2.1 km north-east". Regions and roads are left out.
 */
export function nearPlaces(world: World, point: Position, measures: Measures, map = "", except: Page[] = []): string[]
{
    const placed = placesByDistance(world, point, map, except);
    const near = placed.filter((place) => place.distance <= 3000).slice(0, 5);
    return (near.length > 0 ? near : placed.slice(0, 1)).map((place) => `${place.page.name}, ${relationText(point, place.position, measures)}`);
}

/** "12 km west of Guadoscuro": a point of a map told from its nearest place with a position, or that place's name at it; its position when there is none. */
export function pointText(world: World, point: Position, measures: Measures, map = ""): string
{
    const nearest = placesByDistance(world, point, map, [])[0];

    if (nearest === undefined) {
        return formatPosition(point);
    }

    const relation = relationText(nearest.position, point, measures);
    return relation === "here" ? nearest.page.name : `${relation} of ${nearest.page.name}`;
}

/** "2.1 km north-east", from a point to another; "here" only at the same point, to the metre (CIT-2), never at a neighbour's. */
export function relationText(from: Position, to: Position, measures: Measures): string
{
    const distance = distanceBetween(from, to);
    return distance < 0.5 ? "here" : `${lengthText(distance, measures)} ${directionName(directionTo(from, to))}`;
}

/**
 * What write says when a place first comes on the map without a kind, a region apart, or becomes a region or paints hexes without a biome (POS-7, POS-9), or without a fabric when it
 * may be a town (CIT-1): the names the map draws. `before` is the world before the write, `existing` the page as it was there.
 */
export function mapLookNotes(before: World, existing: Page | undefined, after: World, page: Page): string[]
{
    const placed = (world: World, candidate: Page | undefined): boolean => candidate !== undefined && placedPosition(world, candidate) !== undefined;
    const region = (world: World, candidate: Page | undefined): boolean => candidate !== undefined && regionsOf(world).some((found) => found.page.path === candidate.path);
    const isRoad = page.fields.stops !== undefined;
    const holds = (name: string): boolean => environmentAt(after, page).some(({ entry }) => comparableText(entry.name) === name);
    const becomesRegion = region(after, page) && !region(before, existing);
    // A place that first paints hexes (POS-9) is a region of the map too, which a biome colours.
    const becomesPainted = paintedOf(page) !== undefined && !region(after, page) && (existing === undefined || paintedOf(existing) === undefined);
    const settlement = (candidate: Page | undefined): boolean => typeof candidate?.fields.kind === "string" && settlementKinds.includes(comparableText(candidate.fields.kind));
    const town = settlement(page);
    // A town without a radius has no ground: nothing written in it gets a point (CIT-3). Said once, when it takes its position or its kind.
    const groundless = town && !isRoad && placed(after, page) && !region(after, page) && !(settlement(existing) && placed(before, existing));
    // Outside a town the kinds of the world, as ever; inside one, a town's own first (POS-7).
    const world = placeKinds.filter((kind) => !townKinds.includes(kind));
    const kinds = builtRegionOf(after, page) === undefined ? world : [...townKinds, ...world];
    return [
        !isRoad && !region(after, page) && paintedOf(page) === undefined && isEmptyField(page.fields.kind) && placed(after, page) && !placed(before, existing)
            ? `For the dashboard's map, give ${page.name} a kind, as set kind=${kinds[2]}: ${kinds.join(", ")}.`
            : "",
        (becomesRegion || becomesPainted) && !holds("biome")
            ? `For the map, give ${page.name}'s environment a biome, the land it lies in, a city's too, as add environment="biome: ${biomes[0]}": ${biomes.join(", ")}; what it holds shares it.`
            : "",
        becomesRegion && !holds("fabric") && (!holds("biome") || town)
            ? `If ${page.name} is built, a town or a quarter of one, give its environment a fabric too, how it is built, as add environment="fabric: ${fabrics[0]}": ${fabrics.join(", ")}; what it holds shares it.`
            : "",
        groundless
            ? `${page.name} has no radius, so nothing in it gets a point of its own. If the party will walk inside it, give it a radius and a fabric, as write ${page.name}, set radius=1 km, add environment="fabric: ${fabrics[0]}".`
            : "",
        biomeNote(existing, page),
        ...fabricNotes(before, existing, after, page),
    ].filter((note) => note !== "");
}

/** What write says, once, of a biome the page has no name, colour or picture for (POS-7), with those it has: written as mountain, the player reads it in English. */
function biomeNote(existing: Page | undefined, page: Page): string
{
    const [was, now] = [existing === undefined ? undefined : ownEntry(existing, "biome"), ownEntry(page, "biome")];
    const unknown = now !== undefined && comparableText(now) !== comparableText(was ?? "") && !(biomes as readonly string[]).includes(comparableText(now));
    return unknown ? `biome: ${now} is not one the page knows: it stays written, and the map draws it plain. It knows ${biomes.join(", ")}.` : "";
}

/**
 * What write says of a town's fabric (CIT-1): once, a fabric the map does not draw, with those it does; once, when a region becomes a town, what its map is
 * made of. Each costs the master words at every town: keep them short.
 */
function fabricNotes(before: World, existing: Page | undefined, after: World, page: Page): string[]
{
    const [was, now] = [existing === undefined ? undefined : ownFabric(existing), ownFabric(page)];
    const unknown = now !== undefined && comparableText(now) !== comparableText(was ?? "") && !(fabrics as readonly string[]).includes(comparableText(now));
    const town = builtRegionOf(after, page)?.page === page && (existing === undefined || builtRegionOf(before, existing)?.page !== existing);
    // A real city's water is in the file it takes from OpenStreetMap, which comes after this write (CIT-3, CIT-9).
    const water = realOf(page) !== undefined ? "" : "Water: a region with biome: water, or a way of kind river or canal. ";
    return [
        unknown ? `fabric: ${now} is not one the map draws: it stays written, and the map draws it plain. It draws ${fabrics.join(", ")}.` : "",
        town
            ? `${page.name} is a town now; its map holds only what you write, as it matters. Quarters: regions in it with a radius and a fabric, written as write's description shows; the engine finds their place. Ways: roads with stops between its places. ${water}Gates: places of kind gate, stops of the roads that leave it.`
            : "",
    ];
}

/** A place's own fabric (CIT-1), as written; undefined without one. */
export function ownFabric(page: Page): string | undefined
{
    return ownEntry(page, "fabric");
}

/** An entry of a place's own environment, as written; undefined without one. */
function ownEntry(page: Page, name: string): string | undefined
{
    const read = readEnvironment(page.fields.environment);
    const value = "entries" in read ? read.entries.find((entry) => comparableText(entry.name) === name)?.value : undefined;
    return value === undefined || isEmptyField(value) ? undefined : String(value).trim();
}

/** The roads shorter than the straight line between two of their stops that have a position of their own (POS-5): a length or a position is wrong. */
export function shortRoadProblems(world: World): Problem[]
{
    return shortRoads(world).map((short) => short.problem);
}

/** The lengths left out of a road that cannot be measured (CIT-4): a stop without a point, or two on different maps. */
export function unmeasuredProblems(world: World): Problem[]
{
    return unmeasured(world).map((stretch) => stretch.problem);
}

/**
 * What write says of the roads a place's position or a road's stops make shorter than the straight line (POS-5), or leave unmeasured (CIT-4): those of the
 * page, or with it as a stop.
 */
export function shortRoadNotes(world: World, page: Page): string[]
{
    const same = (name: string): boolean => comparableText(name) === comparableText(page.name);
    return [...shortRoads(world), ...unmeasured(world)].filter((short) => [short.road, short.from, short.to].some(same)).map(({ problem }) => `${problem.message} Fix: ${problem.fix}.`);
}

/**
 * Refuses the stops written for a road when a length left out cannot be measured (CIT-4), with the fix: the stops must both have a point, on one map. Stops
 * that do not read are refused elsewhere, with why.
 */
export function checkLeftOutLengths(world: World, road: string, value: unknown): void
{
    const read = readStops(value);

    if ("problem" in read) {
        return;
    }

    for (const [index, length] of read.lengths.entries()) {
        const [from, to] = [read.stops[index], read.stops[index + 1]];
        const why = length === undefined ? unmeasuredWhy(world, from, to) : undefined;

        if (why !== undefined) {
            throw new Error(
                `${road} leaves out the length from ${from} to ${to}, but ${why}: a length left out is the distance between two stops with a position. Write it, such as [[${from}]], 300 m, [[${to}]], or give them positions first. Nothing changed.`,
            );
        }
    }
}

/** The roads shorter than the straight line (POS-5): each stop with the next one that has a position, in order; with the road and the stops it is about. */
function shortRoads(world: World): { road: string; from: string; to: string; problem: Problem; }[]
{
    return [...roadsOf(world).pages.values()].flatMap((road) => {
        const measured = measuredStops(world, road);

        if (measured === undefined) {
            return [];
        }

        const placed = measured.stops.flatMap((name, index) => {
            const page = pagesWithName(world, name)[0];
            const position = page?.type === "place" && page.system === undefined ? readPosition(page.fields.position) : undefined;
            return position === undefined || page === undefined ? [] : [{ name, index, position, page }];
        });
        return placed.slice(1).flatMap((stop, index) => {
            const before = placed[index];
            const lengths = measured.lengths.slice(before.index, stop.index);

            // A passage between maps measures nothing in a straight line (POS-8, ROA-8); nor does a length that cannot be measured, said apart.
            if (mapKey(world, before.page) !== mapKey(world, stop.page) || lengths.some((length) => length === undefined)) {
                return [];
            }

            const [length, straight] = [lengths.reduce<number>((sum, part) => sum + (part ?? 0), 0), distanceBetween(before.position, stop.position)];
            return length >= straight - Math.max(shortRoadSlack.metres, straight * shortRoadSlack.share) ? [] : [{
                road: road.name,
                from: before.name,
                to: stop.name,
                problem: {
                    path: road.path,
                    message: `${road.name} is ${metricText(length)} from ${before.name} to ${stop.name}, shorter than the ${metricText(straight)} between them in a straight line: a length or a position is wrong.`,
                    fix: `write ${road.name}, set stops again with the right lengths, or write the position of ${before.name} or ${stop.name} again`,
                },
            }];
        });
    });
}

/** The lengths left out that cannot be measured (CIT-4), with the road and the stops each is between. */
function unmeasured(world: World): { road: string; from: string; to: string; problem: Problem; }[]
{
    return [...roadsOf(world).pages.values()].flatMap((road) => {
        const measured = measuredStops(world, road);
        return (measured?.lengths ?? []).flatMap((length, index) => {
            const [from, to] = [measured?.stops[index] ?? "", measured?.stops[index + 1] ?? ""];
            const why = length === undefined ? unmeasuredWhy(world, from, to) : undefined;
            return why === undefined ? [] : [{
                road: road.name,
                from,
                to,
                problem: {
                    path: road.path,
                    message: `${road.name} leaves out the length from ${from} to ${to}, but ${why}: the stretch leads nowhere.`,
                    fix: `write ${road.name}, set stops again with the length between ${from} and ${to}, or give both a position on one map`,
                },
            }];
        });
    });
}

/** A relation as written (POS-2): a length in metric, a direction of the compass, "of" and a link; refused with how to write it. */
function relationOf(text: string): Relation
{
    const match = /^\s*(\d+(?:\.\d+)?\s*k?m)\s+(.+?)\s+of\s+(\[\[[^\]]+\]\])\s*$/i.exec(text);
    const metres = match === null ? undefined : readLength(match[1]);
    const degrees = match === null ? undefined : readDirection(match[2]);

    if (match === null || metres === undefined || degrees === undefined) {
        const why = match === null ? `write ${relationHelp}` : metres === undefined ? `write the distance ${lengthHelp}` : `the direction must be ${directionHelp}`;
        throw new Error(`"${text}" is not a position: ${why}. Nothing changed.`);
    }

    return { metres, degrees, place: parsePageReference(match[3]).name };
}

/**
 * The map whose coordinates the places a position is given from share (POS-8): refused when they do not, or when the place written is held where they are not;
 * the map to put it in when nothing holds it yet and they are on a map a place holds, which write names.
 */
function sharedMap(world: World, places: Page[], written: Page | undefined, name: string): Page | undefined
{
    const first = places[0];
    const other = places.find((place) => !sameFrame(world, place, first));

    if (other !== undefined) {
        throw new Error(`${first.name} and ${other.name} are on maps with other coordinates: give the position of ${name} from places of one map. Nothing changed.`);
    }

    const map = mapOf(world, first);
    const held = written !== undefined && (locate(world, written).chain.length > 0 || written.fields.map !== undefined);

    if (written !== undefined && held && !sameFrame(world, written, first)) {
        const where = mapOf(world, written).root?.name ?? "the main map";
        throw new Error(
            `${name} is on ${where === "the main map" ? where : `the map of ${where}`}, ${first.name} on ${
                map.root === undefined ? "the main map" : `that of ${map.root.name}`
            }: give its position from a place of its map, or of one with the same coordinates. Nothing changed.`,
        );
    }

    return held || written?.fields.map !== undefined ? undefined : map.root;
}

/** The place a relation starts from: a place of the campaign, not the place being written. */
function referenceOf(world: World, name: string, written: string): Page
{
    const page = pageNamed(world, name);

    if (page === undefined || page.type !== "place" || page.system !== undefined) {
        throw new Error(`${name} is ${page === undefined ? "no page" : "not a place of the campaign"}: a position is given from a place that has one. Nothing changed.`);
    }

    if (comparableText(page.name) === comparableText(written)) {
        throw new Error(`${written} cannot be placed from itself: give its position from another place. Nothing changed.`);
    }

    return page;
}

/** The places of a map with a position of their own or from their roads, nearest to a point first; regions and roads left out. */
function placesByDistance(world: World, point: Position, map: string, except: Page[]): { page: Page; position: Position; distance: number; }[]
{
    return world.pages.flatMap((page) => {
        const position = placedPosition(world, page);
        const listed = position !== undefined && isEmptyField(page.fields.radius) && isEmptyField(page.fields.stops) && !except.includes(page) && mapKey(world, page) === map;
        return listed ? [{ page, position, distance: distanceBetween(point, position) }] : [];
    }).sort((first, second) => first.distance - second.distance);
}

/** A length to the metre, as positions are written (CIT-2): 85 m, 20 km, 12.32 km. */
function metricText(metres: number): string
{
    const whole = Math.round(metres);
    return whole < 1000 ? `${whole} m` : `${whole / 1000} km`;
}
