// Which places a drawing of the world map marks, and how: at their place or set apart in a crowd, with their symbol and name or as a dot in a town that has no
// room for them (CIT-7); and where the party stands.
import type { MapPoint, WorldMap } from "../../data.ts";
import { type Area, type MapLayout, partyTown, shownSpots, type Spot, townRoomy } from "./layout.ts";
import { type Box, coveredMarks, type MapScreen, namedInTowns, spreadMarks } from "./screen.ts";
import { kindOf, radiusOf, weightOf } from "./symbols.tsx";

// How far off the screen a place is still drawn, for its name, and how far a crowded symbol may be set from its place, in pixels.
const markMargin = 60;
const markReach = 30;
// The room the party's token takes among the symbols: the radius of its ring.
const partyRadius = 17;

/** The places marked at a view. */
export interface Marks
{
    /** Those on the screen, or near enough for their names; the party's token apart. */
    spots: Spot[];
    /** Where the party stands, and the place or the closed town whose name is its token's. */
    party?: MapPoint | undefined;
    partySpot?: Spot | undefined;
    /** The symbols set apart from a crowd, by their place: where on the screen. */
    apart: Map<Spot, MapPoint>;
    /** Where a symbol is drawn on the screen. */
    at(spot: Spot): MapPoint;
    /** Whether a place is a dot, with no name. */
    tiny(spot: Spot): boolean;
    /** What the symbols and the party's token cover. */
    boxes: Box[];
}

/** The places the map marks at this view, with those of the towns open on the screen; the one chosen before the others. */
export function marksAt(map: WorldMap, layout: MapLayout, openTowns: Area[], chosen: string | undefined, { view, width, height, X, Y }: MapScreen): Marks
{
    const shown = shownSpots(layout, view.s);
    // The party in a town still closed is drawn at the town's symbol, which it stands for, and its name is the town's.
    const closedTown = map.party === undefined ? undefined : partyTown(layout, map.party, view.s);
    const partySpot: Spot | undefined = closedTown ?? (layout.partySpot !== undefined && shown.includes(layout.partySpot) ? layout.partySpot : undefined);
    const party = closedTown ?? map.party;
    const spots = shown.filter((spot) => spot !== partySpot && X(spot.x) > -markMargin && X(spot.x) < width + markMargin && Y(spot.y) > -markMargin && Y(spot.y) < height + markMargin);

    // In a town its places are dots while it has no room for their names (CIT-7); then the heaviest take their symbol and name first, a gate, a stop of a
    // street or the place chosen before the others, as many as the town has room for; symbols that overlap are set apart, and one a heavier one still
    // hides is a dot until the map comes nearer.
    const stops = new Set(map.roads.flatMap((road) => road.points.flatMap((point) => point.name === undefined ? [] : [point.name])));
    const inTowns = spots.filter((spot) => layout.townOf(spot) !== undefined);
    const rank = (spot: Spot): number => weightOf(spot, layout, false) + (stops.has(spot.name) ? 10 : 0) + (kindOf(spot, layout) === "gate" ? 15 : 0) + (spot.name === chosen ? 1000 : 0);
    const townPixels = Math.min(width * height, openTowns.reduce((sum, town) => sum + Math.PI * (town.radius * view.s) ** 2, 0));
    const roomy = namedInTowns(inTowns.map((spot) => ({ name: spot.name, weight: rank(spot) })), townPixels);

    const quiet = (spot: Spot): boolean => {
        const town = layout.townOf(spot);
        return town !== undefined && (town.radius * view.s < townRoomy || !roomy.has(spot.name));
    };

    const loud = inTowns.filter((spot) => !quiet(spot));
    const token = party === undefined ? [] : [{ x: X(party.x), y: Y(party.y), r: partyRadius }];
    const spread = spreadMarks([
        ...token.map((mark) => ({ ...mark, fixed: true })),
        ...loud.map((spot) => ({ x: X(spot.x), y: Y(spot.y), r: radiusOf(spot, false) })),
    ], markReach).slice(token.length);
    const coveredBy = coveredMarks([
        ...token.map((mark) => ({ ...mark, weight: Infinity })),
        ...loud.map((spot, index) => ({ ...spread[index], r: radiusOf(spot, false), weight: rank(spot) })),
    ]).slice(token.length);
    const covered = new Set(loud.filter((_, index) => coveredBy[index]));
    const apart = new Map(loud.flatMap((spot, index) => covered.has(spot) || Math.hypot(spread[index].x - X(spot.x), spread[index].y - Y(spot.y)) < 1 ? [] : [[spot, spread[index]] as const]));
    const tiny = (spot: Spot): boolean => quiet(spot) || covered.has(spot);
    const at = (spot: Spot): MapPoint => apart.get(spot) ?? { x: X(spot.x), y: Y(spot.y) };

    const boxes = [
        ...spots.map((spot) => {
            const [point, r] = [at(spot), radiusOf(spot, tiny(spot))];
            return { x: point.x - r, y: point.y - r, width: r * 2, height: r * 2 };
        }),
        ...token.map((mark) => ({ x: mark.x - 19, y: mark.y - 19, width: 38, height: 38 })),
    ];
    return { spots, party, partySpot, apart, at, tiny, boxes };
}
