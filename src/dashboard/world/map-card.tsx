// The world map's card: the maps the character knows as tabs, the view that moves and zooms with the mouse, the wheel, touch and the keys, its tools.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { MapPoint, Member, WorldMap } from "../data.ts";
import { writing } from "../kind.ts";
import { Icon, type IconName } from "../parts/icons.tsx";
import { OutLink } from "../parts/out-link.tsx";
import { pageDirection, t } from "../text.ts";
import { Drawing } from "./drawing.tsx";
import { Key } from "./key.tsx";
import { MapTabs } from "./map-tabs.tsx";
import {
    type Area,
    clampScale,
    fitView,
    heldView,
    type Lifted,
    liftedOf,
    mapKey,
    type MapLayout,
    mapNameOf,
    type MapPart,
    mapTitle,
    type MapView,
    paintedFocus,
    partyDrawnAt,
    pinchedView,
    placesKnown,
    type Spot,
    toolsWidth,
    townAt,
    townOfName,
    townRoomy,
    townView,
    trailCourse,
    waterOf,
    wayShapes,
    zoomedView,
} from "./map.ts";
import { PlaceCard } from "./place-card.tsx";
import { useRealCities } from "./town/real-streets.ts";

// How wide the map shows around the party at first on a phone, in km; how much a step of the zoom and of the keys moves.
const phoneSpan = 46;
const zoomStep = 1.5;
const keyStep = 60;
// How far a pointer moves before a press is a drag, not a click, in pixels; how soon a second click on a town opens it, in milliseconds.
const dragFrom = 4;
const doubleWithin = 400;

/**
 * The map's card: its head, with the maps the character knows as tabs; the map with its tools and the card of the chosen place; the key under it. `map` is what
 * the current map draws, `full` the whole world map, for the ways that lead to other maps.
 */
export function MapCard(
    { map, full, part, layout, lead, chosen, focus, onChoose, onGo, readMore }: {
        map: WorldMap;
        full: WorldMap;
        part: MapPart;
        layout: MapLayout;
        lead?: Member;
        chosen?: string;
        focus: { name: string; count: number; };
        onChoose: (name: string | undefined) => void;
        onGo: (map: string, place?: string) => void;
        readMore: (place: string) => string | undefined;
    },
)
{
    const box = useRef<HTMLDivElement>(null);
    const [size, setSize] = useState<{ width: number; height: number; }>();
    const [view, setView] = useState<MapView>();
    // The ways drawn by hand and the trail along them, once for each map: the same at every drawing.
    const ways = useMemo(() => wayShapes(map), [map]);
    const trails = useMemo(() => part.trails.map((run) => trailCourse(run, ways, waterOf(map))), [part, ways, map]);
    const lifted = useMemo(() => liftedOf(map, layout, ways, trails), [map, layout, ways, trails]);
    // Under a map aligned with another, the other one as a ghost: its ways and its places, faint (D-320).
    const ghost = useMemo(() => {
        if (part.ghost === undefined) {
            return undefined;
        }

        const { places, roads } = part.ghost;
        return { ways: wayShapes({ ...full, places, roads }), spots: places.filter((place): place is Spot => place.x !== undefined && place.y !== undefined && place.radius === undefined) };
    }, [part, full]);
    const pointers = useRef(new Map<number, { x: number; y: number; }>());
    const drag = useRef<{ view: MapView; x: number; y: number; spread: number; moved: boolean; } | undefined>(undefined);
    const lastClick = useRef<{ name: string; at: number; x: number; y: number; } | undefined>(undefined);
    // When a town was last opened whole: the card its first click asked for no longer moves the map after it.
    const townOpened = useRef(-Infinity);
    const narrow = size !== undefined && size.width < 600;
    // The real cities' streets, asked once for each version (CIT-12); their credit whenever one of them is on this map.
    const real = useRealCities(map.real);
    const realHere = (map.real ?? []).filter((one) => layout.towns.some((town) => town.name === one.town));
    const credits = [...new Set(realHere.map((one) => one.credit))];
    const realCities = realHere.flatMap((one) => real.get(one.town) ?? []);

    // The map's size, as the window changes it.
    useEffect(() => {
        const element = box.current;

        if (element === null) {
            return;
        }

        const observer = new ResizeObserver(() => setSize({ width: element.clientWidth, height: element.clientHeight }));
        observer.observe(element);
        return () => observer.disconnect();
    }, []);

    // The first view: the party's town whole, where it is in one; else all the character knows, on a phone the land around the party; with a place already chosen, as from the Lore's Show on the map, that place.
    useEffect(() => {
        if (size !== undefined && view === undefined) {
            const spot = shownPoint(map, layout, lifted, focus.name);
            const start = startView(map, layout, lifted, size);
            setView(spot === undefined ? start : roomFor(spot, near(map, layout, focus.name, start), size, size.width < 600, hasCard(layout, focus.name)));
        }
    }, [size]);

    // A place chosen: the map brings it where the card leaves room, right of it on a wide screen, above it on a phone.
    useEffect(() => {
        const spot = shownPoint(map, layout, lifted, focus.name);

        if (spot !== undefined && size !== undefined && view !== undefined && performance.now() - townOpened.current > doubleWithin) {
            setView(roomFor(spot, near(map, layout, focus.name, view), size, narrow, hasCard(layout, focus.name)));
        }
    }, [focus.count]);

    // The wheel zooms around the pointer; the page does not scroll under it. Over a place's card it scrolls the card, as any text.
    useEffect(() => {
        const element = box.current;

        if (element === null || size === undefined) {
            return;
        }

        const wheel = (event: WheelEvent): void => {
            if (event.target instanceof Element && event.target.closest(".place-card") !== null) {
                return;
            }

            event.preventDefault();
            const bounds = element.getBoundingClientRect();
            const factor = event.deltaY < 0 ? 1.2 : 1 / 1.2;
            // Over the party's token the token stays under the pointer, even as its town opens and it goes from the town's symbol to its place.
            const party = map.party !== undefined && event.target instanceof Element && event.target.closest(".party-mark") !== null ? map.party : undefined;
            setView((before) => {
                if (before === undefined) {
                    return before;
                }

                if (party !== undefined) {
                    const s = clampScale(before.s * factor);
                    return heldView(before, s, partyDrawnAt(layout, party, before.s), partyDrawnAt(layout, party, s), size.width, size.height);
                }

                return zoomedView(before, factor, { x: event.clientX - bounds.left, y: event.clientY - bounds.top }, size.width, size.height);
            });
        };

        element.addEventListener("wheel", wheel, { passive: false });
        return () => element.removeEventListener("wheel", wheel);
    }, [size, layout, map]);

    const zoom = (factor: number): void => {
        if (size !== undefined) {
            setView((before) => before === undefined ? before : zoomedView(before, factor, { x: size.width / 2, y: size.height / 2 }, size.width, size.height));
        }
    };

    // One pointer moves the map, two pinch it: mouse, pen and touch alike. A press that hardly moves is a click.
    const begin = (moved: boolean): void => {
        const points = [...pointers.current.values()];
        const centre = middleOf(points);
        drag.current = view === undefined ? undefined : { view, ...centre, spread: spreadOf(points), moved };
    };

    // A point of the window in the map's own pixels.
    const inBox = (point: { x: number; y: number; }): { x: number; y: number; } => {
        const bounds = box.current?.getBoundingClientRect();
        return bounds === undefined ? point : { x: point.x - bounds.left, y: point.y - bounds.top };
    };

    const onPointerDown = (event: PointerEvent): void => {
        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        begin(false);
    };

    const onPointerMove = (event: PointerEvent): void => {
        const start = drag.current;

        if (start === undefined || !pointers.current.has(event.pointerId)) {
            return;
        }

        pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const points = [...pointers.current.values()];
        const centre = middleOf(points);
        const spread = spreadOf(points);

        if (!start.moved && Math.hypot(centre.x - start.x, centre.y - start.y) < dragFrom && points.length === 1) {
            return;
        }

        if (!start.moved) {
            (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId);
            start.moved = true;
        }

        // What was between the fingers stays between them, at every zoom; one finger drags the map.
        const s = start.spread > 0 && spread > 0 ? start.view.s * spread / start.spread : start.view.s;

        if (size !== undefined) {
            setView(pinchedView(start.view, inBox(start), inBox(centre), s, size.width, size.height));
        }
    };

    const onPointerUp = (event: PointerEvent): void => {
        pointers.current.delete(event.pointerId);
        const moved = drag.current?.moved === true;

        if (pointers.current.size > 0) {
            begin(moved);
        } else if (!moved) {
            // A click on a place opens its card; on the land, it closes it. A second click on the same point soon after, where the map has moved the town
            // away for its card, opens the town.
            const name = (event.target as Element).closest<SVGElement>("[data-place]")?.dataset.place;
            const before = lastClick.current;
            const twice = before !== undefined && event.timeStamp - before.at < doubleWithin && Math.hypot(event.clientX - before.x, event.clientY - before.y) < dragFrom * 2;
            const town = layout.towns.find((one) => one.name === (twice ? before.name : name));
            lastClick.current = name === undefined || twice ? undefined : { name, at: event.timeStamp, x: event.clientX, y: event.clientY };

            if (twice && town !== undefined) {
                openTown(town);
            } else {
                onChoose(name);
            }

            drag.current = undefined;
        } else {
            drag.current = undefined;
        }
    };

    // A town opened whole, from its card or a second click on its symbol: the card closes, as the town takes the map.
    const openTown = (town: Area): void => {
        townOpened.current = performance.now();

        if (size !== undefined) {
            setView(townView(town, size.width, size.height));
        }

        onChoose(undefined);
    };

    const onKeyDown = (event: KeyboardEvent): void => {
        // Escape closes the card from anywhere in the map, and the map takes the keys again.
        if (event.key === "Escape" && chosen !== undefined) {
            onChoose(undefined);
            box.current?.focus();
            return;
        }

        if (event.target !== box.current || view === undefined) {
            return;
        }

        const step = keyStep / view.s;
        const moves: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, step], ArrowDown: [0, -step] };
        const move = moves[event.key];

        if (move !== undefined) {
            event.preventDefault();
            setView({ ...view, x: view.x + move[0], y: view.y + move[1] });
        } else if (event.key === "+" || event.key === "=") {
            zoom(zoomStep);
        } else if (event.key === "-") {
            zoom(1 / zoomStep);
        }
    };

    const spot = layout.spots.find((one) => one.name === chosen);
    const known = placesKnown(map);
    const label = layout.partySpot === undefined ? t("World map") : t("World map, your party at {place}", { place: layout.partySpot.name });
    const here = full.maps.find((known) => mapKey(known) === part.name);
    const partyMap = full.party === undefined ? undefined : mapNameOf(full, full.party);

    // A map the character does not know is never named, nor its id said (VIEW-7).
    const titled = (key: string, named: (map: string) => string, unnamed: string): string => {
        const title = mapTitle(full, key);
        return title === undefined ? unnamed : named(title);
    };

    return (
        <section class="card map-card" aria-labelledby="map-title">
            <header class="map-head">
                <h3 id="map-title">{t("Map")}</h3>
                <span class="map-sub">
                    {[
                        // The author knows them all: a count of places, never of what someone knows (AUT-6).
                        writing() ? (known === 1 ? t("1 place") : t("{count} places", { count: known })) : known === 1 ? t("1 place you know") : t("{count} places you know", { count: known }),
                        here?.under === undefined ? undefined : titled(here.under, (map) => t("under {map}", { map }), t("under a map you do not know")),
                        here?.mirror === undefined ? undefined : titled(here.mirror, (map) => t("the mirror of {map}", { map }), t("the mirror of a map you do not know")),
                        partyMap === undefined || partyMap === part.name ? undefined : titled(partyMap, (map) => t("your party is on {map}", { map }), t("your party is on a map you do not know")),
                    ].filter((text) => text !== undefined).join(" · ")}
                </span>
                <button type="button" class="map-to-list" onClick={() => document.getElementById("places-title")?.scrollIntoView({ block: "start", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" })}>
                    <Icon name="list" />
                    <span>{t("List")}</span>
                </button>
            </header>
            {full.maps.length > 1 && <MapTabs map={full} current={part.name} partyMap={partyMap} onGo={onGo} />}
            <div
                ref={box}
                class="map"
                tabIndex={0}
                role="region"
                aria-roledescription="map"
                aria-label={label}
                aria-describedby="map-help"
                onPointerDown={onPointerDown}
                onPointerMove={onPointerMove}
                onPointerUp={onPointerUp}
                onPointerCancel={onPointerUp}
                onKeyDown={onKeyDown}
            >
                {size !== undefined && view !== undefined && (
                    <Drawing
                        map={map}
                        layout={layout}
                        ways={ways}
                        trails={trails}
                        lifted={lifted}
                        ghost={ghost}
                        passages={part.passages.map((passage) => passage.place)}
                        lead={lead}
                        view={view}
                        size={size}
                        narrow={narrow}
                        chosen={chosen}
                        real={real}
                    />
                )}
                <div class="map-tools" role="toolbar" aria-label={t("Map")}>
                    <Tool name="plus" label={t("Zoom in")} onClick={() => zoom(zoomStep)} />
                    <Tool name="minus" label={t("Zoom out")} onClick={() => zoom(1 / zoomStep)} />
                    {/* No party to find where nothing is played (AUT-6). */}
                    {!writing() && (
                        <Tool
                            name="locate"
                            label={t("Your party")}
                            onClick={() => (map.party !== undefined && view !== undefined && size !== undefined ? setView(partyView(map.party, layout, view, size)) : partyMap !== undefined && onGo(partyMap))}
                        />
                    )}
                    <Tool name="fit" label={writing() ? t("The whole map") : t("All you know")} onClick={() => size !== undefined && setView(fitView(lifted, size.width, size.height))} />
                </div>
                <p id="map-help" class="visually-hidden">{t("Arrows move the map, plus and minus zoom, Escape closes a place's card. The list of places below says the same.")}</p>
                {credits.length > 0 && <MapCredit credits={credits} />}
                {spot !== undefined && (
                    <PlaceCard
                        place={spot}
                        map={full}
                        layout={layout}
                        narrow={narrow}
                        onClose={() => onChoose(undefined)}
                        onGo={onGo}
                        onOpenTown={openTown}
                        readMore={readMore(spot.name)}
                    />
                )}
            </div>
            <Key map={map} layout={layout} narrow={narrow} trail={trails.length > 0} passages={part.passages.length > 0} real={realCities} />
        </section>
    );
}

/**
 * The credit of a real city's map (CIT-12), at its top beside the tools, where neither a card, the scale nor the dice button cover it, always in sight while one
 * is on the map: OpenStreetMap's, in the player's language, with the link to its terms; another, as its data gives it. Clicking it never moves the map.
 */
function MapCredit({ credits }: { credits: string[]; })
{
    const stop = (event: Event): void => event.stopPropagation();
    // On the map, but written in the page's language, which the map, drawn left to right, does not follow.
    return (
        <p class="map-credit" dir={pageDirection()} onPointerDown={stop} onPointerUp={stop}>
            {credits.map((credit) =>
                credit === osmCredit
                    ? <OutLink key={credit} href="https://www.openstreetmap.org/copyright">{t("© {name} contributors", { name: "OpenStreetMap" })}</OutLink>
                    : <span key={credit}>{credit}</span>
            )}
        </p>
    );
}

// The credit OpenStreetMap asks for, as the engine gives it.
const osmCredit = "© OpenStreetMap contributors";

function Tool({ name, label, onClick }: { name: IconName; label: string; onClick: () => void; })
{
    return (
        <button type="button" class="map-tool" aria-label={label} data-tip={label} onClick={onClick} onPointerDown={(event) => event.stopPropagation()} onPointerUp={(event) => event.stopPropagation()}>
            <Icon name={name} />
        </button>
    );
}

/** The view at first: the party's town whole, where it is in one; else all the character knows, and on a phone the land around the party. */
function startView(map: WorldMap, layout: MapLayout, lifted: Lifted, size: { width: number; height: number; }): MapView
{
    const town = map.party === undefined ? undefined : townAt(layout, map.party);

    if (town !== undefined) {
        return townView(town, size.width, size.height);
    }

    return size.width < 600 && map.party !== undefined ? { x: map.party.x, y: map.party.y, s: clampScale(size.width / phoneSpan) } : fitView(lifted, size.width, size.height);
}

/**
 * The view that brings the party back: in a town (CIT-7), the town whole, and once it is, or nearer, the party at the zoom of now; elsewhere the party at the
 * zoom of now.
 */
function partyView(party: MapPoint, layout: MapLayout, view: MapView, size: { width: number; height: number; }): MapView
{
    const town = townAt(layout, party);
    const whole = town === undefined ? undefined : townView(town, size.width, size.height);
    const framed = whole !== undefined && Math.abs(view.s / whole.s - 1) < 0.01 && Math.hypot(view.x - whole.x, view.y - whole.y) * view.s < 2;
    return whole === undefined || framed || view.s > whole.s * 1.01 ? { ...view, x: party.x, y: party.y } : whole;
}

/** The view near enough for a name chosen in a town, a place, a quarter or a street, with room in the town for its name (CIT-7); another, the view as it is. */
function near(map: WorldMap, layout: MapLayout, name: string, view: MapView): MapView
{
    const town = townOfName(layout, map.roads, name);
    return town === undefined || town.radius * view.s >= townRoomy ? view : { ...view, s: clampScale(townRoomy * 1.25 / town.radius) };
}

/**
 * The view that brings a point where the card leaves room: right of it on a wide screen, in the upper part on a phone; with no card, as for a quarter or a
 * way, in the middle of what the tools leave free.
 */
function roomFor(spot: MapPoint, view: MapView, size: { width: number; height: number; }, narrow: boolean, card: boolean): MapView
{
    const freeX = !card ? (size.width - toolsWidth) / 2 : narrow ? size.width / 2 : (340 + size.width - toolsWidth) / 2;
    const freeY = card && narrow ? size.height * 0.2 : size.height / 2;
    return { ...view, x: spot.x - (freeX - size.width / 2) / view.s, y: spot.y - (size.height / 2 - freeY) / view.s };
}

/**
 * Where the map brings a name chosen: a place, the middle of a region, of what the character sees of one it paints (D-637), or the middle of a way; none for
 * a name it does not draw.
 */
function shownPoint(map: WorldMap, layout: MapLayout, lifted: Lifted, name: string | undefined): MapPoint | undefined
{
    const points = map.roads.find((road) => road.name === name)?.points;
    const region = layout.regions.find((one) => one.name === name);
    return layout.spots.find((one) => one.name === name) ?? (region === undefined ? undefined : paintedFocus(region, lifted)) ?? layout.quarters.find((one) => one.name === name)
        ?? points?.[Math.floor((points?.length ?? 0) / 2)];
}

/** Whether a name chosen opens a card: a place's does, a quarter's or a way's is only marked. */
function hasCard(layout: MapLayout, name: string): boolean
{
    return layout.spots.some((one) => one.name === name);
}

function middleOf(points: { x: number; y: number; }[]): { x: number; y: number; }
{
    return { x: points.reduce((sum, point) => sum + point.x, 0) / points.length, y: points.reduce((sum, point) => sum + point.y, 0) / points.length };
}

function spreadOf(points: { x: number; y: number; }[]): number
{
    return points.length > 1 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
}
