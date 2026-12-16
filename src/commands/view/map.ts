// The world map as the player character knows it, for the dashboard (VIEW-7, D-316, D-318, D-320): the maps it knows; on each, the places it knows with their
// kind and where they are, the regions with their biome and fabric, the roads as far as it knows their stops, the party and its trail. Never a place it does not know,
// neither its name nor its point.
import { formatLength, trueImperialUnits } from "../../core/length.ts";
import { readLog } from "../../core/log.ts";
import { comparableText } from "../../core/text.ts";
import { directionName, directionTo, distanceBetween, type Point } from "../../map/index.ts";
import { environmentAt, levelOf, locate, mapKey, mapOf, type Page, pagesWithName, parsePageReference, readStops, type World } from "../../pages/index.ts";
import { shownImage } from "../shared/campaign/images.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { knowsPage } from "../shared/characters/knowledge.ts";
import {
    type BeenAt,
    chainOnMap,
    kindOf,
    measuredStops,
    type Measures,
    moversMap,
    moversNamed,
    moversPosition,
    paintedOf,
    passesBeside,
    placedPosition,
    positionOf,
    quarterCell,
    readJourney,
    regionsOf,
    type Roads,
    roadsOf,
    travellingParty,
    wayPoint,
} from "../shared/places/index.ts";
import type { PlaceSight } from "./place/index.ts";
import { realCitiesShown, type RealCityShown, realRoadCourses, trailWalks } from "./streets.ts";

/** A point of a map, in km east and north of its centre; with the map it is on, by the place that holds it, none for the main map (POS-8). */
export interface MapPoint
{
    x: number;
    y: number;
    map?: string;
}

/** A point of the trail; in a real city, the points of the walk along its streets from the point before, in km, which the trail follows (CIT-12). */
export interface TrailPoint extends MapPoint
{
    via?: { x: number; y: number; }[];
}

/**
 * A place the character knows: its kind, its point when it is drawn on its map (a position of its own or from its road), the places it knows that hold it,
 * the nearest first; for a region its radius in km, biome, fabric and terrain, the hexes it paints (POS-9), and for a quarter its cell (CIT-8); where it is from the party, on the party's map: the km and the point of the compass,
 * none for the party's own place and those that hold it (CIT-2), which the dashboard writes in its language.
 */
export interface MapPlace
{
    name: string;
    kind?: string;
    x?: number;
    y?: number;
    map?: string;
    within: string[];
    radius?: number;
    biome?: string;
    fabric?: string;
    cell?: { x: number; y: number; }[];
    /** The hexes a region paints on its map (POS-9): column and row of the 6 km grid, as the dashboard's hexCentre takes them. */
    hexes?: { column: number; row: number; }[];
    terrain?: string;
    from?: { km: number; direction?: string; };
    image?: { file: string; version: number; };
}

/**
 * A road the character knows, from its first known stop to its last: each point with its name when the character knows the stop, its map, and the km from the
 * point before; beyond, toward a stop it does not know, a short stretch in its direction. A passage's points are on two maps (ROA-8).
 */
export interface MapRoad
{
    name: string;
    kind: string;
    points: (MapPoint & { name?: string; km: number; })[];
    before?: MapPoint;
    after?: MapPoint;
}

/**
 * A map on the character's world map (POS-8, VIEW-7): one it knows by its name, the main map's being the campaign's; one it does not know, with something it
 * knows on it, by an id alone, "?1", "?2", never its name. The map it lies under or mirrors, sharing its coordinates, by the key the points give it; when it is
 * a level's, as a ship's deck, of a structure it knows, the structure, and the level's number when it knows the level (LVL-4).
 */
export interface KnownMap
{
    name?: string;
    id?: string;
    main?: true;
    under?: string;
    mirror?: string;
    level?: { structure: string; number?: number; };
}

/**
 * The world map as the player character knows it (VIEW-7): the unit of the player and its km, the maps it knows, the places nearest the party first, the roads,
 * the party and its trail.
 */
export interface ShownMap
{
    /** The player's unit and its km; in imperial the game's foot too, in metres, for what is shorter than a mile. */
    unit: { name: "km" | "mi"; km: number; foot?: number; };
    maps: KnownMap[];
    places: MapPlace[];
    roads: MapRoad[];
    party?: MapPoint & { place?: string; };
    trail: TrailPoint[];
    /** The real cities the character knows, each with the version of their streets, which view's streets gives once (CIT-12). */
    real?: RealCityShown[];
    /** The map of a campaign for writing, its author's: every place, with no party (AUT-6). */
    writing?: true;
}

// How far a road toward a stop the character does not know is drawn, at most: a beginning, never where the stop is.
const stubMetres = 3000;

// How many places the chat lists.
const mostListed = 20;

/** The world map as the player character knows it (VIEW-7), with the party and its trail. */
export function shownMap(sight: PlaceSight, measures: Measures, campaign: string): ShownMap
{
    const { world, knowledge } = sight;
    const roads = roadsOf(world);
    const known = (page: Page): boolean => page.system === undefined && knowsPage(knowledge, page);
    const journey = readJourney(sight.root);
    const movers = journey === undefined ? travellingParty(world, knowledge.pc, []) : moversNamed(world, journey);
    // Right in a way with no journey, as a street of a town, the party stands on its line (POS-4).
    const inWay = journey === undefined ? wayPoint(sight.root, world, knowledge.pc)?.point : undefined;
    const partyAt = inWay ?? moversPosition(world, roads, journey, movers) ?? positionOf(world, knowledge.pc);
    const partyMap = moversMap(world, journey, movers);
    const partyPlace = locate(world, knowledge.pc).chain.find((holder) => isDrawn(world, roads, holder) && known(holder));
    // Here is the party's place and what holds it, never a neighbour, however near (CIT-2).
    const here = new Set(locate(world, knowledge.pc).chain);
    const party = partyAt === undefined ? undefined : { at: partyAt, map: partyMap?.path ?? "", here };
    const names = mapNames(world, known);
    const partyShown = partyMap === undefined ? undefined : names.of(partyMap);
    const shownParty = partyAt === undefined ? {} : { party: { ...mapPoint(partyAt, partyShown), ...(partyPlace === undefined ? {} : { place: partyPlace.name }) } };
    const trail = shownTrail(sight, roads, names);
    return { ...drawnWorld(sight, measures, campaign, roads, names, party, partyShown), ...shownParty, trail };
}

/** The world map of a campaign for writing (AUT-6): every place, road and real city its author knows, with no party, no trail and no here. */
export function authorMap(sight: PlaceSight, measures: Measures, campaign: string): ShownMap
{
    const known = (page: Page): boolean => page.system === undefined && knowsPage(sight.knowledge, page);
    return { ...drawnWorld(sight, measures, campaign, roadsOf(sight.world), mapNames(sight.world, known), undefined, undefined), trail: [], writing: true };
}

/**
 * What the map draws of the world the sight knows: the unit, the maps, the places, those on the party's map nearest it first, the roads and the real cities.
 * The maps last, when the rest has named those it does not know.
 */
function drawnWorld(
    sight: PlaceSight,
    measures: Measures,
    campaign: string,
    roads: Roads,
    names: MapNames,
    party: PartyOnMap | undefined,
    partyMap: string | undefined,
): Omit<ShownMap, "party" | "trail">
{
    const { world, knowledge } = sight;
    const known = (page: Page): boolean => page.system === undefined && knowsPage(knowledge, page);
    const places = world.pages.filter((page) => page.type === "place" && known(page) && !roads.pages.has(page.name)).flatMap((page) => {
        const shown = mapPlace(sight, roads, page, known, names, party);
        return shown === undefined ? [] : [shown];
    });
    const system = campaignSystem(sight.root, sight.context);
    const real = realCitiesShown(sight);
    const shownRoads = [...roads.pages.values()].filter(known).flatMap((road) =>
        (realRoadCourses(sight, road, names.of) ?? roadCourse(world, road, known, names, knowledge.waysBeside?.get(road) ?? [])).map((course) => ({ name: road.name, kind: kindOf(system, road).name, ...course }))
    );
    return {
        unit: measures.units === "imperial" ? { name: "mi", km: measures.imperial.mile / 1000, foot: measures.imperial.foot } : { name: "km", km: 1 },
        maps: knownMaps(world, places, known, names, campaign),
        places: nearestFirst(places, party?.at, partyMap),
        roads: shownRoads,
        ...(real.length === 0 ? {} : { real }),
    };
}

/** Where the party is on the map: its point, its map's key, and the places it is in, which are here. */
interface PartyOnMap
{
    at: Point;
    map: string;
    here: Set<Page>;
}

/**
 * The map in the chat (VIEW-7): the places drawn on the party's map, nearest it first, with their kind and where they are; the regions with their biome; then
 * the places of the other maps the character knows, by map.
 */
export function mapText(map: ShownMap): string
{
    const partyMap = map.party?.map;
    const drawn = map.places.filter((place) => place.x !== undefined && place.radius === undefined && place.hexes === undefined);
    const points = drawn.filter((place) => place.map === partyMap);
    const shown = points.slice(0, mostListed);
    const regions = map.places.filter((place) => (place.radius !== undefined || place.hexes !== undefined) && place.map === partyMap);
    const where = map.party === undefined ? "" : `, nearest first, from where the party is${map.party.place === undefined ? "" : ` (${map.party.place})`}`;
    const line = (place: MapPlace): string => `- ${place.name}${place.kind === undefined ? "" : ` (${place.kind})`}${place.from === undefined ? "" : `: ${fromText(place.from, map.unit)}`}`;
    const keyOf = (known: KnownMap): string | undefined => known.main ? undefined : known.name ?? known.id;
    const others = map.maps.filter((known) => keyOf(known) !== partyMap).flatMap((known) => {
        const there = drawn.filter((place) => place.map === keyOf(known)).map((place) => place.name).join(", ");
        // A map the character does not know is never named: what it knows there is elsewhere (VIEW-7).
        const on = known.main ? "On the main map" : known.name === undefined ? "Elsewhere, on a map the character does not know" : `On the map of ${known.name}`;
        return there === "" ? [] : [`${on}: ${there}.`];
    });
    return [
        points.length === 0
            ? map.writing === true ? "No place is drawn on the main map yet." : "The character knows no place on this map yet."
            : `Places on the map${where}:\n${shown.map(line).join("\n")}`,
        points.length > shown.length ? `…and ${points.length - shown.length} more, on the dashboard's map.` : "",
        regions.length === 0 ? "" : `Regions: ${regions.map((region) => `${region.name}${region.biome === undefined ? "" : ` (${region.biome})`}`).join(", ")}.`,
        ...others,
    ].filter((block) => block !== "").join("\n");
}

/** A place's kind as the page writes it (POS-7), such as village; undefined when it has none, or an empty one (D-107). */
export function placeKind(page: Page): string | undefined
{
    return typeof page.fields.kind === "string" && page.fields.kind.trim() !== "" ? page.fields.kind.trim() : undefined;
}

/** A place as the map shows it; none for one neither drawn nor held by a place that is. Its distance from the party only on the party's map. */
function mapPlace(sight: PlaceSight, roads: Roads, page: Page, known: (page: Page) => boolean, names: MapNames, party: PartyOnMap | undefined): MapPlace | undefined
{
    const { world } = sight;
    const at = placedPosition(world, page);
    const holders = locate(world, page).chain.filter((holder) => holder.type === "place" && known(holder));

    const hexes = paintedOf(page);

    if (at === undefined && hexes === undefined && !holders.some((holder) => isDrawn(world, roads, holder))) {
        return undefined;
    }

    const region = regionsOf(world).find((candidate) => candidate.page === page);
    // A region by its circle or by the hexes it paints (POS-6, POS-9): the land it lies in.
    const area = region !== undefined || hexes !== undefined;
    const kind = placeKind(page);
    const voice = (name: string): string | undefined => environmentAt(world, page).find(({ entry }) => comparableText(entry.name) === name)?.entry.value;
    const image = shownImage(sight.root, sight.context, world, page, (base) => knowsPage(sight.knowledge, base));
    const map = names.of(page);
    const near = at !== undefined && party !== undefined && mapKey(world, page) === party.map;
    // Worked out with every sister, known or not, but only its own corners are given: never another's name, centre or radius (CIT-8).
    const cell = region === undefined ? undefined : quarterCell(world, region);
    return {
        name: page.name,
        ...(kind === undefined ? {} : { kind }),
        ...(at === undefined ? {} : mapPoint(at, map)),
        ...(at !== undefined || map === undefined ? {} : { map }),
        within: holders.map((holder) => holder.name),
        ...(region === undefined ? {} : { radius: km(region.radius) }),
        ...(!area || voice("biome") === undefined ? {} : { biome: voice("biome") }),
        ...(region === undefined || voice("fabric") === undefined ? {} : { fabric: voice("fabric") }),
        ...(!area || voice("terrain") === undefined ? {} : { terrain: voice("terrain") }),
        ...(hexes === undefined ? {} : { hexes }),
        ...(cell === undefined ? {} : { cell: cell.map((corner) => ({ x: km(corner.east), y: km(corner.north) })) }),
        ...(near ? { from: party.here.has(page) ? { km: 0 } : relationFrom(party.at, at) } : {}),
        ...(image === undefined ? {} : { image }),
    };
}

/**
 * The maps the character knows (POS-8): the main one, the campaign's, when it knows a place drawn there; each held by a place it knows, or where it knows a
 * place drawn; with the map each lies under or mirrors.
 */
function knownMaps(world: World, places: MapPlace[], known: (page: Page) => boolean, names: MapNames, campaign: string): KnownMap[]
{
    const roots = world.pages.filter((page) => page.type === "place" && page.system === undefined && mapOf(world, page).root === page && known(page));
    const drawnOn = new Set(places.filter((place) => place.x !== undefined || place.hexes !== undefined).map((place) => place.map ?? ""));

    const shown = (root: Page, key: { name: string; } | { id: string; }): KnownMap => {
        const aligned = mapOf(world, root).aligned;
        const above = aligned === undefined ? undefined : names.above(aligned.of, campaign);
        // A level of a structure it knows; the number only of a level it knows (LVL-4).
        const level = levelOf(world, root);
        const leveled = level?.page === root && known(level.structure) ? { level: { structure: level.structure.name, ...(known(root) ? { number: level.number } : {}) } } : {};
        return { ...key, ...(aligned === undefined || above === undefined ? {} : aligned.how === "under" ? { under: above } : { mirror: above }), ...leveled };
    };

    return [
        ...(drawnOn.has("") ? [{ name: campaign, main: true as const }] : []),
        ...roots.map((root) => shown(root, { name: root.name })),
        ...[...names.unnamed].map(([root, id]) => shown(root, { id })),
    ];
}

/** Whether a page is drawn on the map as a point or an area: a place of the campaign, not a road, with a position of its own or from its road. */
function isDrawn(world: World, roads: Roads, page: Page): boolean
{
    return page.type === "place" && !roads.pages.has(page.name) && placedPosition(world, page) !== undefined;
}

/** The places drawn on the party's map, nearest it first; then those of the other maps and those held by them; as they come without a party on a map. */
function nearestFirst(places: MapPlace[], partyAt: Point | undefined, partyMap: string | undefined): MapPlace[]
{
    const distance = (place: MapPlace): number =>
        place.x === undefined || place.y === undefined || place.map !== partyMap
            ? Number.MAX_SAFE_INTEGER
            : partyAt === undefined
            ? 0
            : distanceBetween(partyAt, { east: place.x * 1000, north: place.y * 1000 });
    return [...places].sort((first, second) => distance(first) - distance(second));
}

/**
 * A known road's course (VIEW-7): from its first known stop with a point to its last, an unknown stop as a point alone, and the beginnings toward unknown ones
 * beyond; in a town, also the stretches between two stops that pass beside where the character has been (CIT-7). A piece for each run of stretches.
 */
function roadCourse(world: World, road: Page, known: (page: Page) => boolean, names: MapNames, beside: BeenAt[]): Omit<MapRoad, "name" | "kind">[]
{
    const read = measuredStops(world, road);

    if (read === undefined) {
        return [];
    }

    const stops = pointedStops(world, read);
    const first = stops.findIndex((stop) => known(stop.page));
    const last = stops.findLastIndex((stop) => known(stop.page));

    // The stretch that ends at a stop: between the known ones, or beside a place it has been at on the same map.
    const shown = (index: number): boolean => {
        const [from, to] = [stops[index - 1], stops[index]];
        return from !== undefined && to !== undefined
            && ((first >= 0 && index > first && index <= last) || beside.some((been) => been.map === to.map && been.map === from.map && passesBeside(road, [from.at, to.at], been.point)));
    };

    const pieces: Omit<MapRoad, "name" | "kind">[] = [];

    for (let start = 0; start < stops.length; start++) {
        if (shown(start) || (!known(stops[start].page) && !shown(start + 1))) {
            continue;
        }

        let end = start;

        while (shown(end + 1)) {
            end++;
        }

        const run = stops.slice(start, end + 1);
        const points = run.map((stop, index) => ({ ...(known(stop.page) ? { name: stop.page.name } : {}), ...mapPoint(stop.at, names.of(stop.page)), km: index === 0 ? 0 : km(stop.metres) }));

        // From a known end toward the next stop beyond it on the same map, a beginning only.
        const beyond = (stop: PointedStop, others: PointedStop[]): MapPoint | undefined => {
            const next = others.find((other) => other.map === stop.map)?.at;
            return !known(stop.page) || next === undefined ? undefined : stub(stop.at, next, names.of(stop.page));
        };

        const before = beyond(stops[start], stops.slice(0, start).reverse());
        const after = beyond(stops[end], stops.slice(end + 1));
        pieces.push({ points, ...(before === undefined ? {} : { before }), ...(after === undefined ? {} : { after }) });
        start = end;
    }

    return pieces;
}

/** A road's stop with a point, its map's key, and the metres from the stop with a point before it. */
interface PointedStop
{
    page: Page;
    at: Point;
    map: string;
    metres: number;
}

/** A road's stops that have a point, in order, the lengths of those between them summed. */
function pointedStops(world: World, read: { stops: string[]; lengths: (number | undefined)[]; }): PointedStop[]
{
    const stops: PointedStop[] = [];
    let metres = 0;

    for (const [index, name] of read.stops.entries()) {
        metres += index === 0 ? 0 : read.lengths[index - 1] ?? 0;
        const page = pagesWithName(world, name)[0];
        const at = page === undefined ? undefined : placedPosition(world, page);

        if (page !== undefined && at !== undefined) {
            stops.push({ page, at, map: mapKey(world, page), metres: stops.length === 0 ? 0 : metres });
            metres = 0;
        }
    }

    return stops;
}

/** The beginning of a road from a point toward another: at most stubMetres, at most half the way. */
function stub(from: Point, toward: Point, map: string | undefined): MapPoint | undefined
{
    const distance = distanceBetween(from, toward);

    if (distance === 0) {
        return undefined;
    }

    const share = Math.min(stubMetres, distance / 2) / distance;
    return mapPoint({ east: from.east + (toward.east - from.east) * share, north: from.north + (toward.north - from.north) * share }, map);
}

/** The trail on the map: each point with its map; in a real city, with the walk along its streets from the point before (CIT-12). */
function shownTrail(sight: PlaceSight, roads: Roads, names: MapNames): TrailPoint[]
{
    const walked = trailWalks(sight);
    return trailOf(sight, roads).map((step, index, steps) => {
        const via = index === 0 ? undefined : walked(steps[index - 1], step);
        return { ...mapPoint(step.at, names.of(step.page)), ...(via === undefined ? {} : { via }) };
    });
}

/**
 * Where the party has been (VIEW-7): the places the player character moved from and to, as the public lines of the log keep them, in order; along a road
 * between the places it joined it at and left it at, by its stops; else in a straight line. A region is an area, not a point of the trail. Each point with the
 * place that gives it, for its map.
 */
function trailOf(sight: PlaceSight, roads: Roads): { at: Point; page: Page; }[]
{
    const { world, knowledge } = sight;
    const pc = comparableText(knowledge.pc.name);
    const regions = new Set(regionsOf(world).map((region) => region.page));
    const names = readLog(sight.root).filter((entry) => entry.type === "moved" && entry.visibility === "public").flatMap((entry) => {
        const pages = Array.isArray(entry.data.pages) ? entry.data.pages.map(String) : [];

        if (!pages.some((name) => comparableText(name) === pc)) {
            return [];
        }

        const from = Object.entries((entry.data.from ?? {}) as Record<string, unknown>).find(([name]) => comparableText(name) === pc)?.[1];
        return [typeof from === "string" ? from : undefined, typeof entry.data.to === "string" ? entry.data.to : undefined];
    });
    const points: { at: Point; page: Page; }[] = [];
    let road: Page | undefined;
    let last: Page | undefined;

    for (const name of names) {
        const page = name === undefined ? undefined : pagesWithName(world, parsePageReference(name).name)[0];

        if (page === undefined || regions.has(page)) {
            continue;
        }

        if (roads.pages.has(page.name)) {
            road = page;
            continue;
        }

        const at = trailPoint(world, page, regions);

        if (at === undefined) {
            continue;
        }

        if (road !== undefined && last !== undefined) {
            points.push(...stopsBetween(world, road, last, page));
        }

        points.push({ at, page });
        [road, last] = [undefined, page];
    }

    return points.filter((point, index) => index === 0 || distanceBetween(point.at, points[index - 1].at) > 0 || mapKey(world, point.page) !== mapKey(world, points[index - 1].page));
}

/**
 * Where a place is on the trail: its own point, or that of the nearest place holding it that has one; none when a region comes first, an area where the party
 * was somewhere, never at its centre.
 */
function trailPoint(world: World, page: Page, regions: Set<Page>): Point | undefined
{
    for (const holder of chainOnMap(world, page)) {
        if (regions.has(holder)) {
            return undefined;
        }

        const position = placedPosition(world, holder);

        if (position !== undefined) {
            return position;
        }
    }

    return undefined;
}

/** The points of a road's stops strictly between the stops two places are at, or are held by, in the order of the way; none when either is not on it. */
function stopsBetween(world: World, road: Page, from: Page, to: Page): { at: Point; page: Page; }[]
{
    const read = readStops(road.fields.stops);

    if ("problem" in read) {
        return [];
    }

    const indexOf = (page: Page): number => {
        const names = [page, ...locate(world, page).chain].map((holder) => comparableText(holder.name));
        return read.stops.findIndex((stop) => names.includes(comparableText(stop)));
    };

    const [start, end] = [indexOf(from), indexOf(to)];

    if (start < 0 || end < 0) {
        return [];
    }

    const between = start < end ? read.stops.slice(start + 1, end) : read.stops.slice(end + 1, start).reverse();
    return between.flatMap((name) => {
        const page = pagesWithName(world, name)[0];
        const at = page === undefined ? undefined : placedPosition(world, page);
        return at === undefined || page === undefined ? [] : [{ at, page }];
    });
}

/**
 * How one view names the maps (VIEW-7, POS-8): of: the key of the map a page is drawn on, none for the main one, the name of one the character knows, and of one
 * it does not an id, "?1", "?2", in the order the view first draws something on them, so it never tells how many there are; unnamed: those ids. above: the key
 * of the map a page is on as far as the view tells it, climbing past the maps it does not know and draws nothing on, at last the main one, the campaign's name.
 */
interface MapNames
{
    of(page: Page): string | undefined;
    above(page: Page, campaign: string): string | undefined;
    unnamed: Map<Page, string>;
}

function mapNames(world: World, known: (page: Page) => boolean): MapNames
{
    const unnamed = new Map<Page, string>();

    const of = (page: Page): string | undefined => {
        const root = mapOf(world, page).root;

        if (root === undefined || known(root)) {
            return root?.name;
        }

        const id = unnamed.get(root) ?? `?${unnamed.size + 1}`;
        unnamed.set(root, id);
        return id;
    };

    const above = (page: Page, campaign: string): string | undefined => {
        const seen = new Set<Page>();
        let map = mapOf(world, page);

        while (map.root !== undefined && !known(map.root) && !unnamed.has(map.root) && !seen.has(map.root)) {
            seen.add(map.root);

            // Coordinates of its own, and nothing drawn there: no map shown shares them.
            if (map.aligned === undefined) {
                return undefined;
            }

            map = mapOf(world, map.aligned.of);
        }

        return map.root === undefined ? campaign : known(map.root) ? map.root.name : unnamed.get(map.root);
    };

    return { of, above, unnamed };
}

/** A point in km with its map's key, none for the main one. */
function mapPoint(point: Point, map?: string): MapPoint
{
    return { x: km(point.east), y: km(point.north), ...(map === undefined ? {} : { map }) };
}

/** Where a place that is not the party's is from the party (D-318): the km and the point of the compass, however near (CIT-2); at the same point, to the metre, no way. */
function relationFrom(from: Point, to: Point): MapPlace["from"]
{
    const metres = distanceBetween(from, to);
    return metres < 0.5 ? { km: 0 } : { km: km(metres), direction: directionName(directionTo(from, to)) };
}

/** "12 km north-east", "60 m north" or "200 feet south", in the player's units, or "here": where a place is from the party, in the chat's words. */
function fromText(from: NonNullable<MapPlace["from"]>, unit: ShownMap["unit"]): string
{
    const imperial = { mile: unit.km * 1000, foot: unit.foot ?? trueImperialUnits.foot };
    return from.direction === undefined ? "here" : `${formatLength(from.km * 1000, unit.name === "mi" ? "imperial" : "metric", imperial)} ${from.direction}`;
}

/** Metres as km to the metre (CIT-2). */
function km(metres: number): number
{
    return Math.round(metres) / 1000;
}
