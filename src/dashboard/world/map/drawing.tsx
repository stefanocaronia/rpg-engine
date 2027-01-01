// The world map drawn: the paper, the hexes lit and fogged, the regions' ink, the towns as they open (CIT-7), the ways by hand, the trail, the places, the party,
// the labels, compass and scale.
import type { MapPoint, Member, WorldMap } from "../../data.ts";
import { Glass, GlassDefs } from "../../parts/glass.tsx";
import { biomes } from "../../parts/map-symbols.ts";
import { numberText, t } from "../../text.ts";
import type { TownScene } from "../town/blocks.ts";
import { TownDrawing, TownPatterns } from "../town/drawing.tsx";
import { type RealCity, sightOf } from "../town/real/city.ts";
import { realTransform, realWayParts } from "../town/real/drawing.tsx";
import type { WayShape } from "./courses.ts";
import { type Hex, hexesOf, type Lifted, marksOf, regionEdges } from "./fog.ts";
import { geographyOf, ownCircle } from "./geography.ts";
import { type Area, type MapLayout, type Spot, townOpen } from "./layout.ts";
import { type Marks, marksAt } from "./marks.ts";
import { type MapNames, namesAt } from "./names.ts";
import { hexPoints, type MapScreen, onScreen, pathOf, screenAt } from "./screen.ts";
import { biomeLook, kindOf, PlaceSymbol, radiusOf } from "./symbols.tsx";
import { hexStrength, type MapView, scaleBar } from "./view.ts";
import { circledWater, PaintedWater, ShoreMasks, shoreOn, WaterCircles } from "./water.tsx";
import { riverWidth, WayDrawing, wayLook, wayRank, WaysJoined } from "./ways.tsx";

/**
 * The drawing, from the view: the paper, the hexes lit and fogged with the marks of their biome and the ink round each region, fading as the map comes near a
 * town; the towns open, with their quarters; the ways drawn by hand with their tails into the fog, the trail, the places, the party, the labels, the compass
 * and the scale.
 */
export function Drawing(
    { map, layout, ways, trails, lifted, ghost, passages, lead, view, size, narrow, printed = false, chosen, real }: {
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
        /** On paper, with no tools over it. */
        printed?: boolean;
        chosen?: string;
        /** The real cities' streets come so far, by the city's name (CIT-12). */
        real?: Map<string, RealCity>;
    },
)
{
    const { width, height } = size;
    const screen = screenAt(view, size);
    const { X, Y, line } = screen;

    // The towns open; in a real one its own streets and water, once come, in place of the blocks (CIT-12).
    const openTowns = layout.towns.filter((town) => townOpen(town, view.s) && onScreen(town, screen));
    const towns = openTowns.map((town) => ({ town, ...realState(map, real, town.name) }));
    const transform = realTransform(view, size);

    const waters = circledWater(layout, screen);
    const hexRegions = layout.regions.filter((region) => region.painted !== undefined || !waters.some((water) => water.name === region.name));
    const { across, hexes } = hexesOf(view, width, height, lifted, hexRegions, layout.towns);
    const strength = hexStrength(view.s);
    const shore = shoreOn(geographyOf(hexRegions, layout.towns), across, hexes, layout.regions.find((region) => region.name === chosen), screen);

    // Ink a little bolder near, finer far.
    const weight = Math.min(1.5, Math.max(0.7, view.s / 8));
    const drawn = [...ways].sort((first, second) => wayRank(first.kind) - wayRank(second.kind));
    const drawWay = (way: WayShape, index: number) => <WayDrawing key={`${way.name} ${index}`} way={way} look={wayLook(way.kind)} screen={screen.points} weight={weight} s={view.s} />;
    // Where the party has been: a band under the ways, as a highlighter would mark it; and the way chosen, as from the Lore's Show on the map, a band of gold.
    const bands = [
        trails.map((run, index) => <path key={index} class="trail" d={line(run)} />),
        ways.filter((way) => way.name === chosen).map((way, index) => <path key={index} class="chosen-way" d={line(way.course)} />),
    ];

    const marks = marksAt(map, layout, openTowns, chosen, screen);
    const cities = towns.flatMap(({ city }, index) => city === undefined ? [] : [{ city, index }]);
    const names = namesAt({ map, layout, marks, hexes, openTowns, ways: drawn, cities: cities.map(({ city }) => city), narrow, printed }, screen);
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
                <ShoreMasks shore={shore} circled={waters.length > 0} towns={towns} transform={transform} screen={screen} />
                <radialGradient id="map-age" cx="50%" cy="50%" r="72%">
                    <stop class="map-age-stop" offset="0.62" stop-opacity="0" />
                    <stop class="map-age-stop" offset="1" stop-opacity="0.3" />
                </radialGradient>
                <clipPath id="map-token">
                    <circle r={13} />
                </clipPath>
                {names.ways.map((run, index) => run === undefined ? null : <path key={index} id={`world-way-name-${index}`} d={pathOf(run)} />)}
                {names.streets.map((one, index) => <path key={`real ${index}`} id={`world-street-name-${index}`} d={pathOf(one.run)} />)}
                {towns.length > 0 && <TownPatterns />}
            </defs>
            <rect class="map-fog" width={width} height={height} />
            {hexes.map((hex, index) => (
                <polygon
                    key={index}
                    class={hex.lit ? `hex lit ${hex.biome === "water" ? "open" : biomeLook(hex.biome)}` : "hex fogged"}
                    fill-opacity={hex.lit ? (0.8 + hex.tone * 0.2).toFixed(2) : undefined}
                    stroke-opacity={strength < 1 ? strength.toFixed(2) : undefined}
                    points={hexPoints(hex, across, screen)}
                />
            ))}
            {shore !== undefined && <PaintedWater shore={shore} towns={towns} strength={strength} transform={transform} screen={screen} />}
            <Tufts hexes={hexes} hexPixels={across * view.s} openTowns={openTowns} screen={screen} />
            {strength > 0 && <RegionEdges hexes={hexes} across={across} layout={layout} chosen={chosen} strength={strength} screen={screen} />}
            {towns.map(({ town, city, waits }, index) => <TownDrawing key={town.name} scene={townScene(town, layout, ways)} index={index} screen={screen} chosen={chosen} real={waits ? "waiting" : city} transform={transform} />)}
            {waters.length > 0 && <WaterCircles waters={waters} dry={shore === undefined} chosen={chosen} />}
            <rect class="map-grain" width={width} height={height} filter="url(#map-grain)" />
            {towns.length === 0 && bands}
            {/* The map this one lies under or mirrors, as a ghost under its ways: it shares its coordinates (D-320). */}
            {ghost !== undefined && (
                <g class="ghost">
                    {ghost.ways.map(drawWay)}
                    {ghost.spots.map((spot) => <PlaceSymbol key={spot.name} spot={spot} x={X(spot.x)} y={Y(spot.y)} chosen={false} />)}
                </g>
            )}
            {towns.length === 0 ? drawn.map(drawWay) : (
                <WaysJoined
                    ways={drawn}
                    screen={screen.points}
                    weight={weight}
                    s={view.s}
                    real={cities.map(({ index, city }) => ({ mask: `url(#map-town-edge-${index})`, ...realWayParts(city, view, sightOf(view, size), weight, transform) }))}
                />
            )}
            {/* In an open town the way chosen and the trail follow the streets (CIT-12), whose paper would hide them: over them, under their names. */}
            {towns.length > 0 && bands.toReversed()}
            <WayNames ways={drawn} names={names} river={-Math.max(16, riverWidth(view.s, weight).to / 2 + 6)} />
            <rect class="map-age" width={width} height={height} fill="url(#map-age)" />
            <PlaceMarks marks={marks} layout={layout} passages={passages} chosen={chosen} screen={screen} />
            <PartyMark marks={marks} lead={lead} chosen={chosen} screen={screen} />
            <g class="labels">
                {names.areas.map((area) => (
                    <g key={area.text}>
                        <text class={area.className} x={area.x} y={area.y} text-anchor="middle">{area.text}</text>
                        {area.note !== undefined && <text class="map-label region-note" x={area.x} y={area.y + 15} text-anchor="middle">{area.note}</text>}
                    </g>
                ))}
                {names.places.map((label) => <text key={label.text} class={`map-label place-label${label.big ? " big" : ""}`} x={label.x} y={label.y} text-anchor={label.anchor}>{label.text}</text>)}
            </g>
            <Compass narrow={narrow} />
            <ScaleBar s={view.s} unit={map.unit} height={height} />
        </svg>
    );
}

/** The marks of each biome on the hexes lit, once a hex is large enough for them; the painting stops at a town's circle: no waves on its ground. */
function Tufts({ hexes, hexPixels, openTowns, screen: { view, X, Y } }: { hexes: Hex[]; hexPixels: number; openTowns: Area[]; screen: MapScreen; })
{
    if (hexPixels < 24) {
        return null;
    }

    const inOpenTown = (x: number, y: number): boolean => openTowns.some((town) => Math.hypot(x - X(town.x), y - Y(town.y)) <= town.radius * view.s + 6);
    return (
        <g class="tufts">
            {hexes.filter((hex) => hex.lit && hex.biome !== undefined && biomes[hex.biome] !== undefined).flatMap((hex, index) =>
                marksOf(hex, hexPixels).map((mark, at) => {
                    const [x, y] = [X(hex.x) + mark.x, Y(hex.y) + mark.y];
                    return hex.biome === "water" && inOpenTown(x, y)
                        ? null
                        : <path key={`${index} ${at}`} class={`tuft ${hex.biome}`} transform={`translate(${x.toFixed(1)} ${y.toFixed(1)}) scale(${mark.scale.toFixed(2)})`} d={biomes[hex.biome ?? ""].mark} />;
                })
            )}
        </g>
    );
}

/** The ink round each region, fading with the hexes but for the one chosen. */
function RegionEdges({ hexes, across, layout, chosen, strength, screen: { X, Y } }: { hexes: Hex[]; across: number; layout: MapLayout; chosen: string | undefined; strength: number; screen: MapScreen; })
{
    return (
        <>
            {[...regionEdges(hexes, across)].map(([region, segments]) => (
                <path
                    key={region}
                    class={`region-edge ${biomeLook(layout.regions.find((one) => one.name === region)?.biome)}${region === chosen ? " selected" : ""}`}
                    d={segments.map(([from, to]) => `M${X(from.x).toFixed(1)} ${Y(from.y).toFixed(1)}L${X(to.x).toFixed(1)} ${Y(to.y).toFixed(1)}`).join("")}
                    opacity={strength < 1 && region !== chosen ? strength.toFixed(2) : undefined}
                    filter="url(#map-ink)"
                />
            ))}
        </>
    );
}

/** The real streets' names, then the ways', each along its course; a river's stands off its water, by `river` pixels. */
function WayNames({ ways, names, river }: { ways: WayShape[]; names: MapNames; river: number; })
{
    return (
        <>
            {names.streets.map((one, index) => (
                <text key={`${one.name} ${index}`} class={`way-label street-name ${one.kind}`} dy="0.35em">
                    <textPath href={`#world-street-name-${index}`} startOffset="50%" text-anchor="middle">{one.name}</textPath>
                </text>
            ))}
            {ways.map((way, index) =>
                names.ways[index] === undefined ? null : (
                    <text key={`${way.name} ${index}`} class={`way-label ${wayLook(way.kind)}`} dy={wayLook(way.kind) === "river" ? river : -6}>
                        <textPath href={`#world-way-name-${index}`} startOffset="50%" text-anchor="middle">{way.name}</textPath>
                    </text>
                )
            )}
        </>
    );
}

/** The places' symbols: a ring round a passage to another map (ROA-8), and from one set apart from a crowd a thread to its place. */
function PlaceMarks({ marks, layout, passages, chosen, screen: { X, Y } }: { marks: Marks; layout: MapLayout; passages: string[]; chosen: string | undefined; screen: MapScreen; })
{
    return (
        <>
            {marks.spots.filter((spot) => passages.includes(spot.name)).map((spot) => <circle key={spot.name} class="passage-ring" cx={marks.at(spot).x} cy={marks.at(spot).y} r={radiusOf(spot, false) + 5} />)}
            {[...marks.apart].map(([spot, point]) => (
                <g key={spot.name} class="spot-leader">
                    <line x1={X(spot.x)} y1={Y(spot.y)} x2={point.x} y2={point.y} />
                    <circle cx={X(spot.x)} cy={Y(spot.y)} r={1.8} />
                </g>
            ))}
            {marks.spots.map((spot) => {
                const kind = kindOf(spot, layout);
                return <PlaceSymbol key={spot.name} spot={{ ...spot, ...(kind === undefined ? {} : { kind }) }} x={marks.at(spot).x} y={marks.at(spot).y} chosen={spot.name === chosen} tiny={marks.tiny(spot)} />;
            })}
        </>
    );
}

/** The party's token under glass, as the places' symbols, its shadow on the paper. */
function PartyMark({ marks: { party, partySpot }, lead, chosen, screen: { X, Y } }: { marks: Marks; lead: Member | undefined; chosen: string | undefined; screen: MapScreen; })
{
    if (party === undefined) {
        return null;
    }

    const image = lead?.image === undefined ? undefined : `/images/${encodeURIComponent(lead.image.file)}?v=${lead.image.version}`;
    return (
        <g class={partySpot !== undefined && partySpot.name === chosen ? "party-mark selected" : "party-mark"} transform={`translate(${X(party.x).toFixed(1)} ${Y(party.y).toFixed(1)})`} data-place={partySpot?.name}>
            <circle class="party-pulse" r={17} />
            <g filter="url(#map-drop)">
                <circle class="party-ring" r={17} />
                <circle class="party-disc" r={14.5} />
                {image !== undefined && <image href={image} x={-13} y={-13} width={26} height={26} preserveAspectRatio="xMidYMid slice" clip-path="url(#map-token)" />}
                <Glass r={14.5} prefix="map" />
            </g>
        </g>
    );
}

function Compass({ narrow }: { narrow: boolean; })
{
    return (
        <g class="compass" transform={`translate(${narrow ? 34 : 40} ${narrow ? 42 : 46}) scale(${narrow ? 0.85 : 1})`}>
            <circle class="compass-ring" r={15} />
            <path class="compass-diagonals" d="M-12-12 12 12 M-12 12 12-12" />
            <path class="compass-point" d="M0-26 5-5 26 0 5 5 0 26-5 5-26 0-5-5Z" />
            <path class="compass-shade" d="M0-26 5-5 0 0Z M26 0 5 5 0 0Z M0 26-5 5 0 0Z M-26 0-5-5 0 0Z" />
            <text class="compass-n" y={-30} text-anchor="middle">N</text>
        </g>
    );
}

function ScaleBar({ s, unit, height }: { s: number; unit: WorldMap["unit"]; height: number; })
{
    const scale = scaleBar(s, unit);
    return (
        <g class="scale" transform={`translate(16 ${height - 22})`}>
            <rect class="scale-back" x={-8} y={-20} width={scale.width + 64} height={34} rx={6} />
            <rect class="scale-a" width={scale.width / 2} height={5} />
            <rect class="scale-b" x={scale.width / 2} width={scale.width / 2} height={5} />
            <text class="scale-text" x={0} y={-8}>0</text>
            <text class="scale-text" x={scale.width} y={-8} text-anchor="middle">{numberText(scale.value)}</text>
            <text class="scale-text" x={scale.width + 8} y={5}>{scaleUnit(unit, scale.small === true)}</text>
        </g>
    );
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

/** A town's real city as the drawing has it: none for an invented town, or a real one whose streets did not come (CIT-10); it waits while they come. */
function realState(map: WorldMap, real: Map<string, RealCity> | undefined, town: string): { city?: RealCity; waits: boolean; }
{
    if (!(map.real ?? []).some((one) => one.town === town)) {
        return { waits: false };
    }

    const city = real?.get(town);
    return city === undefined ? { waits: true } : city.lines.size + city.areas.size === 0 ? { waits: false } : { city, waits: false };
}

/** The unit of the scale bar: km or miles, metres or feet below them, in the player's language as the lengths of the list write them. */
function scaleUnit(unit: WorldMap["unit"], small: boolean): string
{
    return unit.name === "km" ? (small ? t("{count} m", { count: "" }) : t("{count} km", { count: "" })).trim() : small ? t("feet") : t("miles");
}
