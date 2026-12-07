// The world map drawn: the paper, the hexes lit and fogged, the regions' ink, the towns as they open (CIT-7), the ways by hand, the trail, the places, the party,
// the labels, compass and scale.
import type { VNode } from "preact";
import type { MapPlace, MapPoint, Member, WorldMap } from "../data.ts";
import { terrainLabel } from "../parts/game-words.ts";
import { Glass, GlassDefs } from "../parts/glass.tsx";
import { biomes, placeKinds, symbolRadius } from "../parts/map-symbols.ts";
import { numberText, t } from "../text.ts";
import { geographyOf, hexKey, hexNeighbours, hexOfPoint, ownCircle, type Region } from "./geography.ts";
import {
    type Area,
    type Box,
    coveredMarks,
    cutLine,
    fading,
    freeWayNames,
    type Hex,
    hexCorners,
    hexesOf,
    hexStrength,
    type Lifted,
    type MapLayout,
    type MapView,
    marksOf,
    namedInTowns,
    nameRun,
    nameShares,
    partyTown,
    pathOf,
    placeAreaLabels,
    placedBox,
    placeLabels,
    regionEdges,
    riverOutline,
    scaleBar,
    seeded,
    shownSpots,
    type Spot,
    spreadMarks,
    streetKinds,
    townOpen,
    townRoomy,
    visiblePart,
    waterAsCircles,
    waterWidths,
    type WayShape,
    worldNearest,
} from "./map.ts";
import { blocksFrom, streetLeast, streetWeights, type TownScene, wayWidths } from "./town/blocks.ts";
import { TownDrawing, TownPatterns, type TownWeight } from "./town/drawing.tsx";
import { circle, distance, inside } from "./town/polygons.ts";
import { realTransform, type RealWayParts, realWayParts } from "./town/real-drawing.tsx";
import { boxesAlong, placeRealNames, type RealCity, sightOf } from "./town/real.ts";

// The ways in the order they are drawn, the rivers under the roads and a town's streets over them.
const wayOrder = ["river", "canal", "road", "path", "avenue", "street", "stairs", "alley"];
// How far off the screen a place is still drawn, for its name, and how far a crowded symbol may be set from its place, in pixels.
const markMargin = 60;
const markReach = 30;
// From how wide a town on the screen, in pixels of radius, the water by it is drawn by its shore; how much that shore swells past its circle at most.
const shoreFrom = 20;
const shoreSwell = 0.05;

/**
 * The drawing, from the view: the paper, the hexes lit and fogged with the marks of their biome and the ink round each region, fading as the map comes near a
 * town; the towns open, with their quarters; the ways drawn by hand with their tails into the fog, the trail, the places, the party, the labels, the compass
 * and the scale.
 */
export function Drawing(
    { map, layout, ways, trails, lifted, ghost, passages, lead, view, size, narrow, chosen, weigh, real }: {
        map: WorldMap;
        layout: MapLayout;
        ways: WayShape[];
        trails: MapPoint[][];
        lifted: Lifted;
        ghost?: { ways: WayShape[]; spots: Spot[]; };
        passages: string[];
        lead?: Member;
        view: MapView;
        size: { width: number; height: number; };
        narrow: boolean;
        chosen?: string;
        /** Told what each open town drew, for the page's weight (test/demo/look.ts). */
        weigh?: (weight: TownWeight) => void;
        /** The real cities' streets come so far, by the city's name (CIT-12). */
        real?: Map<string, RealCity>;
    },
)
{
    const { width, height } = size;
    const X = (x: number): number => width / 2 + (x - view.x) * view.s;
    const Y = (y: number): number => height / 2 - (y - view.y) * view.s;
    const screen = (points: MapPoint[]): MapPoint[] => points.map((point) => ({ x: X(point.x), y: Y(point.y) }));
    const line = (points: MapPoint[]): string => pathOf(screen(points));
    const openTowns = layout.towns.filter((town) => townOpen(town, view.s) && onScreen(town, X, Y, width, height));
    const trail = trails.map((run, index) => <path key={index} class="trail" d={line(run)} />);
    // Near, the lakes and the seas are drawn by their circle, and their hexes are the land's around them; so is the water touching a town on the screen, as a
    // bay would otherwise fill a whole hex and the town with it, and its shore by the town is drawn by hand. Water the master paints keeps its hexes, and
    // its own circle, where it has one, is its shore by a town (CIT-3, D-637).
    const seenTowns = layout.towns.filter((town) => town.radius * view.s >= shoreFrom && onScreen(town, X, Y, width, height));
    const byTown = (circle: Area): boolean => seenTowns.some((town) => Math.hypot(circle.x - town.x, circle.y - town.y) < circle.radius + town.radius);
    const circled = layout.regions.flatMap((region) => {
        const circle = region.biome === "water" ? ownCircle(region) : undefined;
        return circle !== undefined && (byTown(circle) || (region.painted === undefined && waterAsCircles(view.s))) ? [circle] : [];
    });
    const hexRegions = layout.regions.filter((region) => region.painted !== undefined || !circled.some((circle) => circle.name === region.name));
    const { across, hexes } = hexesOf(view, width, height, lifted, hexRegions, layout.towns);
    // The water on the hexes as one body, its shore by hand (D-637), in km under a transform to the screen; the grid goes on over it, and the fog over what
    // the character does not know.
    const geography = geographyOf(hexRegions, layout.towns);
    const shore = geography.shore(across);
    const wet = geography.water(across);
    const toScreen = `matrix(${view.s} 0 0 ${-view.s} ${width / 2 - view.x * view.s} ${height / 2 + view.y * view.s})`;

    const byWater = (hex: { x: number; y: number; }): boolean => {
        const at = hexOfPoint(hex, across);
        return [at, ...hexNeighbours(at)].some((one) => wet.has(hexKey(one.column, one.row)));
    };

    const shoreHexes = shore === "" ? [] : hexes.filter(byWater);
    // The painting stops at a town's circle: no waves on its ground.
    const inOpenTown = (x: number, y: number): boolean => openTowns.some((town) => Math.hypot(x - X(town.x), y - Y(town.y)) <= town.radius * view.s + 6);

    // In a real city the sea is the real one, to its edge: no shore and no paper where its water meets the painted (CIT-12).
    const realWater = (town: Area): string | undefined => {
        const city = realState(map, real, town.name);
        return city === undefined || city === "waiting" ? undefined : city.areas.get("water");
    };

    const chosenRegion = layout.regions.find((region) => region.name === chosen);
    const chosenShore = chosenRegion?.biome === "water" && chosenRegion.painted !== undefined ? geography.shore(across, chosenRegion.name) : "";
    const hexPixels = across * view.s;
    const strength = hexStrength(view.s);
    const edges = regionEdges(hexes, across);
    const scale = scaleBar(view.s, map.unit);
    const corners = (hex: { x: number; y: number; }): string => hexCorners(hex, across).map((corner) => `${X(corner.x).toFixed(1)},${Y(corner.y).toFixed(1)}`).join(" ");
    const image = lead?.image === undefined ? undefined : `/images/${encodeURIComponent(lead.image.file)}?v=${lead.image.version}`;
    const party = map.party;
    // Ink a little bolder near, finer far.
    const weight = Math.min(1.5, Math.max(0.7, view.s / 8));
    const drawn = [...ways].sort((first, second) => wayRank(first.kind) - wayRank(second.kind));
    // The places drawn at this zoom; a town's own, while it has no room for their names, as dots (CIT-7).
    const spots = shownSpots(layout, view.s);

    // The party in a town still closed is drawn at the town's symbol, which it stands for, and its name is the town's.
    const closedTown = party === undefined ? undefined : partyTown(layout, party, view.s);
    const partySpot: Spot | undefined = closedTown ?? (layout.partySpot !== undefined && spots.includes(layout.partySpot) ? layout.partySpot : undefined);
    const partyAt = closedTown ?? party;
    // The places on the screen, or near enough for their names; the party's token apart.
    const marked = spots.filter((spot) => spot !== partySpot && X(spot.x) > -markMargin && X(spot.x) < width + markMargin && Y(spot.y) > -markMargin && Y(spot.y) < height + markMargin);
    // In a town its places are dots while it has no room for their names (CIT-7); then the heaviest take their symbol and name first, a gate, a stop of a
    // street or the place chosen before the others, as many as the town has room for; symbols that overlap are set apart, and one a heavier one still
    // hides is a dot until the map comes nearer.
    const stops = new Set(map.roads.flatMap((road) => road.points.flatMap((point) => point.name === undefined ? [] : [point.name])));
    const inTowns = marked.filter((spot) => layout.townOf(spot) !== undefined);
    const rank = (spot: Spot): number => weightOf(spot, layout, false) + (stops.has(spot.name) ? 10 : 0) + (kindOf(spot, layout) === "gate" ? 15 : 0) + (spot.name === chosen ? 1000 : 0);
    const townPixels = Math.min(width * height, openTowns.reduce((sum, town) => sum + Math.PI * (town.radius * view.s) ** 2, 0));
    const roomy = namedInTowns(inTowns.map((spot) => ({ name: spot.name, weight: rank(spot) })), townPixels);

    const quiet = (spot: Spot): boolean => {
        const town = layout.townOf(spot);
        return town !== undefined && (town.radius * view.s < townRoomy || !roomy.has(spot.name));
    };

    const loud = inTowns.filter((spot) => !quiet(spot));
    const spread = spreadMarks([
        ...(partyAt === undefined ? [] : [{ x: X(partyAt.x), y: Y(partyAt.y), r: 17, fixed: true }]),
        ...loud.map((spot) => ({ x: X(spot.x), y: Y(spot.y), r: radiusOf(spot, false) })),
    ], markReach).slice(partyAt === undefined ? 0 : 1);
    const coveredBy = coveredMarks([
        ...(partyAt === undefined ? [] : [{ x: X(partyAt.x), y: Y(partyAt.y), r: 17, weight: Infinity }]),
        ...loud.map((spot, index) => ({ ...spread[index], r: radiusOf(spot, false), weight: rank(spot) })),
    ]).slice(partyAt === undefined ? 0 : 1);
    const covered = new Set(loud.filter((_, index) => coveredBy[index]));
    const tiny = (spot: Spot): boolean => quiet(spot) || covered.has(spot);
    // Where a symbol is drawn: set apart from the others when it is one of a crowd, else at its place.
    const shift = new Map(loud.flatMap((spot, index) => covered.has(spot) || Math.hypot(spread[index].x - X(spot.x), spread[index].y - Y(spot.y)) < 1 ? [] : [[spot, spread[index]] as const]));
    const at = (spot: Spot): MapPoint => shift.get(spot) ?? { x: X(spot.x), y: Y(spot.y) };

    // What the labels must leave free: the tools, the compass, the scale, the places' symbols and the party's token; the regions' names go first, below their
    // middle, above, across it.
    const reserved: Box[] = [
        { x: width - 64, y: 0, width: 64, height: 220 },
        { x: 0, y: 0, width: 80, height: 86 },
        { x: 0, y: height - 50, width: 210, height: 50 },
        // The credit of a real city's map, at the top beside the tools, on a phone maybe on two lines (map-card.tsx).
        ...((map.real ?? []).some((one) => layout.towns.some((town) => town.name === one.town)) ? [{ x: Math.max(80, width - 64 - 240), y: 0, width: Math.min(240, width - 144), height: narrow ? 52 : 36 }] : []),
    ];
    const markBoxes = [
        ...marked.map((spot) => ({ x: at(spot).x - radiusOf(spot, tiny(spot)), y: at(spot).y - radiusOf(spot, tiny(spot)), width: radiusOf(spot, tiny(spot)) * 2, height: radiusOf(spot, tiny(spot)) * 2 })),
        ...(partyAt === undefined ? [] : [{ x: X(partyAt.x) - 19, y: Y(partyAt.y) - 19, width: 38, height: 38 }]),
    ];
    const areaWishes = [
        ...layout.regions.map((region) => ({
            className: "label region-label",
            text: region.name,
            note: region.terrain === undefined ? undefined : terrainLabel(region.terrain),
            points: region.painted === undefined
                ? nameShares(region, hexes).map((share) => ({ x: X(region.x), y: Y(region.y + region.radius * share) }))
                : paintedNameSpots(region, hexes).map((hex) => ({ x: X(hex.x), y: Y(hex.y) + 5 })),
            width: region.name.length * 14,
            height: region.terrain === undefined ? 20 : 34,
        })),
        // A town open but small: its name over it; roomy, its quarters' names in their cells.
        ...openTowns.filter((town) => town.radius * view.s < townRoomy).map((town) => ({
            className: "label region-label town-label",
            text: town.name,
            note: undefined,
            points: [{ x: X(town.x), y: Y(town.y + town.radius) - 10 }, { x: X(town.x), y: Y(town.y - town.radius) + 26 }],
            width: town.name.length * 16,
            height: 22,
        })),
        ...layout.quarters.filter((quarter) => {
            const town = layout.townOf(quarter);
            return town !== undefined && openTowns.includes(town) && town.radius * view.s >= townRoomy;
        }).map((quarter) => {
            const middle = nameSpot(quarter, layout.quarters);
            const points = [0, -0.5, 0.5, -0.25, 0.25].map((share) => ({ x: X(middle.x), y: Y(middle.y + quarter.radius * share) + 5 }));
            return { className: "label region-label quarter-label", text: quarter.name, note: undefined, points, width: quarter.name.length * 12, height: 18 };
        }),
    ];
    // In a town the names keep off its ways where they can.
    const townLines = openTowns.length === 0 ? [] : drawn.filter((way) => openTowns.some((town) => way.course.some((point) => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius))).map((way) => screen(way.course));
    const areaLabels = placeAreaLabels(areaWishes, markBoxes, reserved, width, height, townLines);
    const areaBoxes = areaLabels.flatMap((placed, index) => placed === undefined ? [] : [{ x: placed.x - areaWishes[index].width / 2 - 3, y: placed.y - 15, width: areaWishes[index].width + 6, height: areaWishes[index].height }]);
    // A way's name along its longest run between two stops on the screen, following its bends, when the run holds it and leaves the other names free.
    const wayRuns = drawn.map((way) => {
        const minimum = way.name.length * 7.5 + 60;
        const whole = nameRun(screen(way.course), way.nameStops, minimum);
        // Near a town, a street runs off the screen: its name goes on the part in sight.
        const seen = whole === undefined || view.s <= worldNearest ? whole : visiblePart(whole, width, height);
        const run = seen === undefined || seen.length < 2 || lengthOfRun(seen) < minimum ? undefined : seen;
        // The bends of a river or a path would scatter its name: it goes along their way instead, beside them.
        return run === undefined || ["road", ...streetKinds].includes(wayLook(way.kind)) ? run : [run[0], run.at(-1) as MapPoint];
    });
    const named = [...marked.filter((spot) => !tiny(spot)), ...(partySpot === undefined ? [] : [partySpot])];
    // The party's place and the larger kinds are named bigger; the party's name a little past its token's box, as rounding would make the two touch.
    const big = (spot: Spot): boolean => spot === partySpot || (placeKinds[kindOf(spot, layout) ?? ""]?.size ?? 0) >= 2;
    const labels = placeLabels(
        named.map((spot) => {
            const isParty = spot === partySpot;
            const point = isParty ? { x: X(spot.x), y: Y(spot.y) } : at(spot);
            return { text: spot.name, x: point.x, y: point.y, r: isParty ? 20.5 : radiusOf(spot, false) + 1, size: big(spot) ? 16 : 13.5, weight: weightOf(spot, layout, isParty) };
        }),
        markBoxes,
        [...reserved, ...areaBoxes],
        width,
        height,
        townLines,
    );
    const nameBoxes = [...areaBoxes, ...labels.flatMap((label, index) => label.hidden ? [] : [placedBox(label, big(named[index]) ? 16 : 13.5)])];
    const wayNames = freeWayNames(wayRuns, drawn.map((way) => way.name.length * 7.5), nameBoxes);
    // The real cities open (CIT-12): their streets in place of the blocks, once come; their names where they fit, after every other name, and never one a
    // way of the page writes already, as a street page that is a real street.
    const transform = realTransform(view, size);
    const sight = sightOf(view, size);
    const realTowns = openTowns.flatMap((town, index) => {
        const city = realState(map, real, town.name);
        return city === undefined || city === "waiting" ? [] : [{ town, index, city }];
    });
    const written = new Set(drawn.map((way) => way.name.toLocaleLowerCase()));
    const taken = [...reserved, ...markBoxes, ...nameBoxes, ...wayNames.flatMap((run) => run === undefined ? [] : boxesAlong(run, 12))];
    const streetNames = realTowns.flatMap(({ city }) => {
        const placed = placeRealNames(city, view.s, screen, size, taken, written, sight);
        taken.push(...placed.flatMap((one) => boxesAlong(one.run, 12)));
        return placed;
    });
    return (
        <svg class="map-svg" viewBox={`0 0 ${width} ${height}`} aria-hidden="true">
            <defs>
                <GlassDefs prefix="map" />
                <filter id="map-grain" x="0" y="0" width="100%" height="100%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={3} seed={2} />
                    <feColorMatrix values="0 0 0 0 0.35  0 0 0 0 0.25  0 0 0 0 0.12  0 0 0 0.09 0" />
                    <feComposite in2="SourceGraphic" operator="in" />
                </filter>
                <filter id="map-ink" x="-5%" y="-5%" width="110%" height="110%">
                    <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves={2} seed={4} />
                    <feDisplacementMap in="SourceGraphic" scale={2.2} />
                </filter>
                {/* The same ink for the painted water, over the screen alone: its body runs far past it, as a sea does. */}
                <filter id="map-shore-ink" filterUnits="userSpaceOnUse" x={-20} y={-20} width={width + 40} height={height + 40}>
                    <feTurbulence type="fractalNoise" baseFrequency="0.05" numOctaves={2} seed={4} />
                    <feDisplacementMap in="SourceGraphic" scale={2.2} />
                </filter>
                {/* Where the painted water is, out of the towns; the painting stops at a town's circle, inside which its own drawing holds. */}
                {shore !== "" && circled.length > 0 && (
                    <mask id="map-dry" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                        <rect width={width} height={height} fill="white" />
                        <g filter="url(#map-shore-ink)">
                            <path class="dry-mask" d={shore} transform={toScreen} />
                        </g>
                        {openTowns.map((town) => <circle key={town.name} cx={X(town.x)} cy={Y(town.y)} r={town.radius * view.s} fill="white" />)}
                    </mask>
                )}
                {shore !== "" && openTowns.length > 0 && (
                    <mask id="map-towns-cut" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                        <rect width={width} height={height} fill="white" />
                        {openTowns.map((town) => <circle key={town.name} cx={X(town.x)} cy={Y(town.y)} r={Math.max(0, town.radius * view.s - 1.5)} fill="black" />)}
                    </mask>
                )}
                {shore !== "" && openTowns.length > 0 && (
                    <mask id="map-wet" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                        <g filter="url(#map-shore-ink)">
                            <path class="wet-mask" d={shore} transform={toScreen} />
                        </g>
                        {openTowns.map((town) => realWater(town) === undefined ? null : <path key={town.name} class="real-water-cut" d={realWater(town)} transform={transform} />)}
                    </mask>
                )}
                <radialGradient id="map-age" cx="50%" cy="50%" r="72%">
                    <stop class="map-age-stop" offset="0.62" stop-opacity="0" />
                    <stop class="map-age-stop" offset="1" stop-opacity="0.3" />
                </radialGradient>
                <clipPath id="map-token">
                    <circle r={13} />
                </clipPath>
                {wayNames.map((run, index) => run === undefined ? null : <path key={index} id={`world-way-name-${index}`} d={pathOf(run)} />)}
                {streetNames.map((one, index) => <path key={`real ${index}`} id={`world-street-name-${index}`} d={pathOf(one.run)} />)}
                {openTowns.length > 0 && <TownPatterns />}
            </defs>
            <rect class="map-fog" width={width} height={height} />
            {hexes.map((hex, index) => (
                <polygon
                    key={index}
                    class={hex.lit ? `hex lit ${hex.biome === "water" ? "open" : biomeLook(hex.biome)}` : "hex fogged"}
                    fill-opacity={hex.lit ? (0.8 + hex.tone * 0.2).toFixed(2) : undefined}
                    stroke-opacity={strength < 1 ? strength.toFixed(2) : undefined}
                    points={corners(hex)}
                />
            ))}
            {shore !== "" && (
                <g class="painted-water" mask={openTowns.length === 0 ? undefined : "url(#map-towns-cut)"}>
                    <g filter="url(#map-shore-ink)">
                        <path class="shore-line" d={shore} transform={toScreen} />
                        <path class="shore-water" d={shore} transform={toScreen} />
                    </g>
                    {chosenShore !== "" && <path class="shore-chosen" d={chosenShore} transform={toScreen} filter="url(#map-shore-ink)" />}
                    {/* Over the water and its gold, the fog of what the character does not know: no shore shows through it. */}
                    {shoreHexes.map((hex, index) => <polygon key={index} class={hex.lit ? "hex-grid" : "hex fogged"} stroke-opacity={hex.lit && strength < 1 ? strength.toFixed(2) : undefined} points={corners(hex)} />)}
                </g>
            )}
            {/* A real city's water to its edge, under the town's fading rim, so that its sea and the painted one are one. */}
            {shore !== "" && openTowns.map((town, index) =>
                realWater(town) === undefined ? null : (
                    <g key={town.name} class="real-sea" clip-path={`url(#map-town-${index})`}>
                        <path class="real-water" d={realWater(town)} transform={transform} />
                    </g>
                )
            )}
            {/* Where the painting stops at a town by the water, the town's edge is the shore; never where the real city's own water meets it. */}
            {shore !== "" && openTowns.length > 0 && (
                <g class="town-shores" mask="url(#map-wet)">
                    {openTowns.map((town) => <circle key={town.name} class="town-shore" cx={X(town.x)} cy={Y(town.y)} r={town.radius * view.s} filter="url(#map-shore-ink)" />)}
                </g>
            )}
            {hexPixels >= 24 && (
                <g class="tufts">
                    {hexes.filter((hex) => hex.lit && hex.biome !== undefined && biomes[hex.biome] !== undefined).flatMap((hex, index) =>
                        marksOf(hex, hexPixels).map((mark, at) =>
                            hex.biome === "water" && inOpenTown(X(hex.x) + mark.x, Y(hex.y) + mark.y) ? null : (
                                <path
                                    key={`${index} ${at}`}
                                    class={`tuft ${hex.biome}`}
                                    transform={`translate(${(X(hex.x) + mark.x).toFixed(1)} ${(Y(hex.y) + mark.y).toFixed(1)}) scale(${mark.scale.toFixed(2)})`}
                                    d={biomes[hex.biome ?? ""].mark}
                                />
                            )
                        )
                    )}
                </g>
            )}
            {strength > 0 && [...edges].map(([region, segments]) => (
                <path
                    key={region}
                    class={`region-edge ${biomeLook(layout.regions.find((one) => one.name === region)?.biome)}${region === chosen ? " selected" : ""}`}
                    d={segments.map(([from, to]) => `M${X(from.x).toFixed(1)} ${Y(from.y).toFixed(1)}L${X(to.x).toFixed(1)} ${Y(to.y).toFixed(1)}`).join("")}
                    opacity={strength < 1 && region !== chosen ? strength.toFixed(2) : undefined}
                    filter="url(#map-ink)"
                />
            ))}
            {openTowns.map((town, index) => (
                <TownDrawing
                    key={town.name}
                    scene={townScene(town, layout, ways)}
                    index={index}
                    view={view}
                    size={size}
                    line={line}
                    X={X}
                    Y={Y}
                    chosen={chosen}
                    weigh={weigh}
                    real={realState(map, real, town.name)}
                    transform={transform}
                />
            ))}
            {/* Their edges under their water, so that where two meet, or one meets the painted water, they read as one shore. */}
            {circled.length > 0 && (
                <g class="water-circles" mask={shore === "" ? undefined : "url(#map-dry)"}>
                    {circled.map((water) => <path key={water.name} class="water-edge" d={`${line(byTown(water) ? shoreOf(water) : circleOf(water, 96))}Z`} filter="url(#map-ink)" />)}
                    {circled.map((water) => <path key={water.name} class={`water-body${water.name === chosen ? " selected" : ""}`} d={`${line(byTown(water) ? shoreOf(water) : circleOf(water, 96))}Z`} filter="url(#map-ink)" />)}
                </g>
            )}
            <rect class="map-grain" width={width} height={height} filter="url(#map-grain)" />
            {/* Where the party has been: a band under the ways, as a highlighter would mark it. */}
            {openTowns.length === 0 && trail}
            {/* A way chosen, as from the Lore's Show on the map: a band of gold under it. */}
            {drawn.filter((way) => way.name === chosen).map((way, index) => <path key={index} class="chosen-way" d={line(way.course)} />)}
            {/* The map this one lies under or mirrors, as a ghost under its ways: it shares its coordinates (D-320). */}
            {ghost !== undefined && (
                <g class="ghost">
                    {ghost.ways.map((way, index) => <WayDrawing key={`${way.name} ${index}`} way={way} look={wayLook(way.kind)} screen={screen} weight={weight} s={view.s} />)}
                    {ghost.spots.map((spot) => <PlaceSymbol key={spot.name} spot={spot} x={X(spot.x)} y={Y(spot.y)} chosen={false} />)}
                </g>
            )}
            {openTowns.length > 0
                ? (
                    <WaysJoined
                        ways={drawn}
                        screen={screen}
                        weight={weight}
                        s={view.s}
                        real={realTowns.map(({ index, city }) => ({ mask: `url(#map-town-edge-${index})`, ...realWayParts(city, view, sight, weight, transform) }))}
                    />
                )
                : drawn.map((way, index) => <WayDrawing key={`${way.name} ${index}`} way={way} look={wayLook(way.kind)} screen={screen} weight={weight} s={view.s} />)}
            {/* In an open town the trail follows the streets (CIT-12), whose paper would hide it: over them, under their names. */}
            {openTowns.length > 0 && trail}
            {streetNames.map((one, index) => (
                <text key={`${one.name} ${index}`} class={`way-label street-name ${one.kind}`} dy="0.35em">
                    <textPath href={`#world-street-name-${index}`} startOffset="50%" text-anchor="middle">{one.name}</textPath>
                </text>
            ))}
            {drawn.map((way, index) =>
                wayNames[index] === undefined ? null : (
                    <text key={`${way.name} ${index}`} class={`way-label ${wayLook(way.kind)}`} dy={wayLook(way.kind) === "river" ? -Math.max(16, riverWidth(view.s, weight).to / 2 + 6) : -6}>
                        <textPath href={`#world-way-name-${index}`} startOffset="50%" text-anchor="middle">{way.name}</textPath>
                    </text>
                )
            )}
            <rect class="map-age" width={width} height={height} fill="url(#map-age)" />
            {/* A passage to another map: a ring round its place (ROA-8). */}
            {marked.filter((spot) => passages.includes(spot.name)).map((spot) => <circle key={spot.name} class="passage-ring" cx={at(spot).x} cy={at(spot).y} r={radiusOf(spot, false) + 5} />)}
            {/* A symbol set apart from a crowd keeps a thread to its place. */}
            {[...shift].map(([spot, point]) => (
                <g key={spot.name} class="spot-leader">
                    <line x1={X(spot.x)} y1={Y(spot.y)} x2={point.x} y2={point.y} />
                    <circle cx={X(spot.x)} cy={Y(spot.y)} r={1.8} />
                </g>
            ))}
            {marked.map((spot) => (
                <PlaceSymbol
                    key={spot.name}
                    spot={{ ...spot, ...(kindOf(spot, layout) === undefined ? {} : { kind: kindOf(spot, layout) }) }}
                    x={at(spot).x}
                    y={at(spot).y}
                    chosen={spot.name === chosen}
                    tiny={tiny(spot)}
                />
            ))}
            {partyAt !== undefined && (
                <g class={partySpot !== undefined && partySpot.name === chosen ? "party-mark selected" : "party-mark"} transform={`translate(${X(partyAt.x).toFixed(1)} ${Y(partyAt.y).toFixed(1)})`} data-place={partySpot?.name}>
                    <circle class="party-pulse" r={17} />
                    {/* The party's token under glass, as the places' symbols, its shadow on the paper. */}
                    <g filter="url(#map-drop)">
                        <circle class="party-ring" r={17} />
                        <circle class="party-disc" r={14.5} />
                        {image !== undefined && <image href={image} x={-13} y={-13} width={26} height={26} clip-path="url(#map-token)" />}
                        <Glass r={14.5} prefix="map" />
                    </g>
                </g>
            )}
            <g class="labels">
                {areaWishes.map((wish, index) => {
                    const placed = areaLabels[index];
                    return placed === undefined ? null : (
                        <g key={wish.text}>
                            <text class={wish.className} x={placed.x} y={placed.y} text-anchor="middle">{wish.text}</text>
                            {wish.note !== undefined && <text class="label region-note" x={placed.x} y={placed.y + 15} text-anchor="middle">{wish.note}</text>}
                        </g>
                    );
                })}
                {named.map((spot, index) => {
                    const label = labels[index];
                    return label.hidden ? null : <text key={spot.name} class={`label place-label${big(spot) ? " big" : ""}`} x={label.x} y={label.y} text-anchor={label.anchor}>{label.text}</text>;
                })}
            </g>
            <g class="compass" transform={`translate(${narrow ? 34 : 40} ${narrow ? 42 : 46}) scale(${narrow ? 0.85 : 1})`}>
                <circle class="compass-ring" r={15} />
                <path class="compass-diagonals" d="M-12-12 12 12 M-12 12 12-12" />
                <path class="compass-point" d="M0-26 5-5 26 0 5 5 0 26-5 5-26 0-5-5Z" />
                <path class="compass-shade" d="M0-26 5-5 0 0Z M26 0 5 5 0 0Z M0 26-5 5 0 0Z M-26 0-5-5 0 0Z" />
                <text class="compass-n" y={-30} text-anchor="middle">N</text>
            </g>
            <g class="scale" transform={`translate(16 ${height - 22})`}>
                <rect class="scale-back" x={-8} y={-20} width={scale.width + 64} height={34} rx={6} />
                <rect class="scale-a" width={scale.width / 2} height={5} />
                <rect class="scale-b" x={scale.width / 2} width={scale.width / 2} height={5} />
                <text class="scale-text" x={0} y={-8}>0</text>
                <text class="scale-text" x={scale.width} y={-8} text-anchor="middle">{numberText(scale.value)}</text>
                <text class="scale-text" x={scale.width + 8} y={5}>{scaleUnit(map.unit, scale.small === true)}</text>
            </g>
        </svg>
    );
}

/** A place's symbol by its kind: a disc with its picture, in four sizes; a kind the page does not know, a plain dot; `tiny`, a dot in a town still small. */
export function PlaceSymbol({ spot, x, y, chosen, tiny = false }: { spot: Spot; x: number; y: number; chosen: boolean; tiny?: boolean; })
{
    const kind = spot.kind === undefined ? undefined : placeKinds[spot.kind];
    const { r } = symbolOf(spot);
    const scale = r * 1.62 / 24;
    return (
        <g class={`spot size-${tiny ? "tiny" : kind?.size ?? "dot"}${chosen ? " selected" : ""}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)})`} data-place={spot.name}>
            {tiny ? <circle class="spot-dot" r={2.5} /> : kind === undefined ? <circle class="spot-dot" r={4} /> : (
                // A place's symbol is a token under glass, its shadow on the paper.
                <g filter="url(#map-drop)">
                    <circle class="spot-disc" r={r} />
                    <path class="spot-glyph" transform={`translate(${-12 * scale} ${-12 * scale}) scale(${scale})`} d={kind.glyph} />
                    <Glass r={r} prefix="map" />
                </g>
            )}
            <circle class="spot-hit" r={tiny ? 8 : Math.max(r, 16)} />
        </g>
    );
}

/** The look of a biome: its own when the page draws it, the bare land for none, another for one it does not know. */
export function biomeLook(biome: string | undefined): string
{
    return biome === undefined ? "open" : biomes[biome] !== undefined ? biome : "unknown-biome";
}

export function wayLook(kind: string): string
{
    return wayOrder.includes(kind) ? kind : "other";
}

export function wayRank(kind: string): number
{
    const rank = wayOrder.indexOf(wayLook(kind));
    return rank < 0 ? wayOrder.length : rank;
}

/** What a town's drawing needs: the town, its quarters, the places and the ways the character knows in it, the lakes and the seas. */
function townScene(town: Area, layout: MapLayout, ways: WayShape[]): TownScene
{
    const near = (point: MapPoint): boolean => Math.hypot(point.x - town.x, point.y - town.y) <= town.radius + 0.05;
    return {
        town,
        quarters: layout.quarters.filter((quarter) => layout.townOf(quarter) === town),
        places: layout.spots.filter((spot) => layout.townOf(spot) === town),
        ways: ways.filter((way) => way.course.some(near)).map((way) => ({ kind: wayLook(way.kind), course: way.course })),
        waters: layout.regions.flatMap((region) => (region.biome === "water" ? ownCircle(region) ?? [] : [])),
    };
}

/**
 * A way drawn by hand, in the map's ink: a road as two lines, a path dashed, a river in water widening toward its mouth, outlined in ink; a town's street as a
 * line by its kind, a canal in water; its tails fade into the fog, as long on the screen near as from far.
 */
function WayDrawing({ way, look, screen, weight, s }: { way: WayShape; look: string; screen: (points: MapPoint[]) => MapPoint[]; weight: number; s: number; })
{
    const { under, over } = wayParts(way, look, screen, weight, s);
    return (
        <g class={`way-drawing ${look}`}>
            {under}
            {over}
        </g>
    );
}

/**
 * With a town open, the ways as a road map draws them: the water first, then the land, each in two passes, every edge and then every paving, so that where
 * two meet their pavings join and only their outer sides keep an edge; a street crossing a canal passes over it as a bridge.
 */
function WaysJoined(
    { ways, screen, weight, s, real }: {
        ways: WayShape[];
        screen: (points: MapPoint[]) => MapPoint[];
        weight: number;
        s: number;
        /** The real cities' ways (CIT-12), each under the fading edge of its town, joined with the page's. */
        real: ({ mask: string; } & RealWayParts)[];
    },
)
{
    const parts = ways.map((way) => ({ water: ["river", "canal"].includes(wayLook(way.kind)), ...wayParts(way, wayLook(way.kind), screen, weight, s) }));
    const ofReal = (water: boolean, pass: "under" | "over") =>
        real.map((city, index) => {
            const some = city[water ? "water" : "land"][pass];
            return some.length === 0 ? null : <g key={`real ${index}`} mask={city.mask}>{some}</g>;
        });
    return (
        <g class="ways-joined">
            {[true, false].map((water) => {
                const some = parts.filter((part) => part.water === water);
                return (
                    <g key={water ? "water" : "land"}>
                        {ofReal(water, "under")}
                        {some.map((part) => part.under)}
                        {ofReal(water, "over")}
                        {some.map((part) => part.over)}
                    </g>
                );
            })}
        </g>
    );
}

/** A town's real city as the drawing has it: none for an invented town, or a real one whose streets did not come (CIT-10); "waiting" while they come. */
function realState(map: WorldMap, real: Map<string, RealCity> | undefined, town: string): RealCity | "waiting" | undefined
{
    if (!(map.real ?? []).some((one) => one.town === town)) {
        return undefined;
    }

    const city = real?.get(town);
    return city === undefined ? "waiting" : city.lines.size + city.areas.size === 0 ? undefined : city;
}

/** A way's drawing in two parts: what goes under every way met, its tails and its edges, and what goes over, its paving or its water. */
function wayParts(way: WayShape, look: string, screen: (points: MapPoint[]) => MapPoint[], weight: number, s: number): { under: VNode[]; over: VNode[]; }
{
    const course = screen(way.course);
    const d = pathOf(course);
    const river = riverWidth(s, weight);
    const canal = Math.max(2.5 * weight, waterWidths.canal / 1000 * s);
    const street = ["avenue", "street", "alley", "stairs"].includes(look);
    const wide = Math.max(streetLeast[look] ?? 0, (wayWidths[look] ?? 0.01) * s);
    const tails = way.tails.flatMap((tail) =>
        fading(screen(s <= worldNearest ? tail.course : cutLine(tail.course, lengthOfRun(tail.course) * worldNearest / s))).map((piece, index) => (
            <path
                key={`${tail.from} ${index}`}
                class={`tail ${look}`}
                d={pathOf(piece.points)}
                stroke-opacity={piece.opacity.toFixed(2)}
                stroke-width={look === "river" ? (tail.from === "before" ? river.from : Math.max(4.4 * weight, river.from)) : look === "canal" ? canal : (look === "road" ? 2.2 : 1.3) * weight}
            />
        ))
    );
    const under = [
        ...tails,
        ...(look === "canal" ? [<path key="edge" class="canal-edge" d={d} stroke-width={canal + 2} />] : []),
        ...(look === "road" ? [<path key="edge" class="road-ink" d={d} stroke-width={3.8 * weight} filter="url(#map-ink)" />] : []),
        // A street near, among the blocks: paved between edges of ink, never as thin as the blocks' lanes, which have no ink and no name.
        ...(street && s >= blocksFrom ? [<path key="edge" class="street-edge" d={d} stroke-width={wide + Math.max(2, wide * 0.16)} />] : []),
    ];
    const over = [
        ...(look === "river" ? [<path key="water" class="river-water" d={riverOutline(course, river.from, river.to)} filter="url(#map-ink)" />] : []),
        ...(look === "canal" ? [<path key="water" class="canal-water" d={d} stroke-width={canal} />] : []),
        ...(look === "road" ? [<path key="paper" class="road-paper" d={d} stroke-width={1.5 * weight} />] : []),
        ...(look === "path" || look === "other" ? [<path key="ink" class={`${look}-ink`} d={d} stroke-width={1.4 * weight} filter="url(#map-ink)" />] : []),
        ...(street && s < blocksFrom ? [<path key="ink" class={`${look}-ink`} d={d} stroke-width={streetWeights[look] * weight} />] : []),
        ...(street && s >= blocksFrom ? [<path key="paving" class={`street-paving ${look}`} d={d} stroke-width={wide} />] : []),
        ...(look === "stairs" && s >= blocksFrom ? [<path key="steps" class="street-steps" d={d} stroke-width={wide} />] : []),
    ];
    return { under, over };
}

/** How wide a river is drawn at its source and at its mouth, in pixels: by hand from far, its width in metres near (waterWidths). */
function riverWidth(s: number, weight: number): { from: number; to: number; }
{
    const metres = waterWidths.river / 1000 * s;
    return { from: Math.max(1.6 * weight, metres), to: Math.max(4.6 * weight, metres) };
}

/** The unit of the scale bar: km or miles, metres or feet below them, in the player's language as the lengths of the list write them. */
function scaleUnit(unit: WorldMap["unit"], small: boolean): string
{
    return unit.name === "km" ? (small ? t("{count} m", { count: "" }) : t("{count} km", { count: "" })).trim() : small ? t("feet") : t("miles");
}

/** A circle as a polygon of `steps` corners, in km. */
function circleOf(area: Area, steps: number): MapPoint[]
{
    return Array.from({ length: steps }, (_, index) => ({ x: area.x + area.radius * Math.cos(index / steps * Math.PI * 2), y: area.y + area.radius * Math.sin(index / steps * Math.PI * 2) }));
}

/**
 * The shore of a sea or a lake by a town, as drawn by hand: its circle swelling in slow waves, never inside it, so that the town's blocks still end at the
 * water. Seeded by its name: the same at every drawing.
 */
function shoreOf(area: Area): MapPoint[]
{
    const random = seeded(area.name);
    const waves = [3, 7, 13, 23].map((times) => ({ times, phase: random() * Math.PI * 2, weight: (0.5 + random()) * 3 / times }));
    const total = waves.reduce((sum, wave) => sum + wave.weight, 0);
    return Array.from({ length: 180 }, (_, index) => {
        const angle = index / 180 * Math.PI * 2;
        const swell = waves.reduce((sum, wave) => sum + wave.weight * (1 + Math.sin(angle * wave.times + wave.phase)) / 2, 0) / total;
        const radius = area.radius * (1 + shoreSwell * swell);
        return { x: area.x + radius * Math.cos(angle), y: area.y + radius * Math.sin(angle) };
    });
}

/** Where a painted region's name may go: over its hexes lit on the screen, from the middle of them out. */
function paintedNameSpots(region: Region, hexes: Hex[]): Hex[]
{
    const own = hexes.filter((hex) => hex.lit && hex.region === region.name);
    const middle = own.length === 0 ? region : middleOf(own);
    return own.sort((first, second) => Math.hypot(first.x - middle.x, first.y - middle.y) - Math.hypot(second.x - middle.x, second.y - middle.y)).slice(0, 12);
}

/** How long a line is, in the units of its points. */
function lengthOfRun(points: MapPoint[]): number
{
    return points.slice(1).reduce((sum, point, index) => sum + Math.hypot(point.x - points[index].x, point.y - points[index].y), 0);
}

/** The middle of a cell's corners, or of a point. */
function middleOf(points: MapPoint[]): MapPoint
{
    return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
}

/**
 * Where a quarter's name goes: the middle of its tile, or, where a smaller quarter lies over that, the nearest point of its own ground outside every smaller
 * one, so that each name reads as its own quarter's (CIT-8).
 */
function nameSpot(quarter: Area, quarters: Area[]): MapPoint
{
    const shape = (one: Area): MapPoint[] => one.cell ?? circle(one, one.radius, 48);
    const over = quarters.filter((other) => other !== quarter && other.radius < quarter.radius && distance(other, quarter) < other.radius + quarter.radius).map(shape);
    const middle = middleOf(quarter.cell ?? [quarter]);
    const tries = [
        middle,
        ...[0.35, 0.6].flatMap((share) => Array.from({ length: 8 }, (_, index) => ({ x: middle.x + Math.cos(index * Math.PI / 4) * quarter.radius * share, y: middle.y + Math.sin(index * Math.PI / 4) * quarter.radius * share }))),
    ];
    return tries.find((point) => inside(point, shape(quarter)) && !over.some((other) => inside(point, other))) ?? middle;
}

/** Whether a town's circle comes onto the screen. */
function onScreen(town: Area, X: (x: number) => number, Y: (y: number) => number, width: number, height: number): boolean
{
    const r = town.radius * (X(1) - X(0));
    return X(town.x) + r > 0 && X(town.x) - r < width && Y(town.y) + r > 0 && Y(town.y) - r < height;
}

/** The kind a place is drawn with: its own; a town without one, a town's. */
function kindOf(spot: MapPlace, layout: MapLayout): string | undefined
{
    return spot.kind ?? (layout.towns.includes(spot as Area) ? "town" : undefined);
}

function symbolOf(spot: MapPlace): { r: number; }
{
    const kind = spot.kind === undefined ? undefined : placeKinds[spot.kind];
    return { r: kind === undefined ? 5 : symbolRadius[kind.size] };
}

function radiusOf(spot: Spot, tiny: boolean): number
{
    return tiny ? 3 : symbolOf(spot.kind === undefined && spot.radius !== undefined ? { ...spot, kind: "town" } : spot).r;
}

/** How much a place's name weighs for its room: the party's place, then the larger kinds, then those holding more. */
function weightOf(spot: Spot, layout: MapLayout, isParty: boolean): number
{
    return (isParty ? 100 : 0) + (placeKinds[kindOf(spot, layout) ?? ""]?.size ?? -1) * 20 + layout.inside(spot.name).length * 5;
}
