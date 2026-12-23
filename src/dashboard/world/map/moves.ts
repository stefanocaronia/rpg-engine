// How the player moves the world map: the view at first and at a place chosen, the wheel, one pointer that drags it and two that pinch it, the keys, a town
// opened by a second click.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { MapPoint, WorldMap } from "../../data.ts";
import { middleOf } from "../town/polygons.ts";
import { type Lifted, paintedFocus } from "./fog.ts";
import { type Area, type MapLayout, partyDrawnAt, townAt, townOfName, townRoomy } from "./layout.ts";
import { clampScale, fitView, heldView, type MapView, pinchedView, toolsWidth, townView, zoomedView } from "./view.ts";

// How wide the map shows around the party at first on a phone, in km; how much a step of the zoom and of the keys moves.
const phoneSpan = 46;
const zoomStep = 1.5;
const keyStep = 60;
// How far a pointer moves before a press is a drag, not a click, in pixels; how soon a second click on a town opens it, in milliseconds.
const dragFrom = 4;
const doubleWithin = 400;

/** The size of a map on the page, in pixels. */
interface Size
{
    width: number;
    height: number;
}

/** The map as the player moves it. */
export interface MapMoves
{
    /** Its size and where it looks: none until it is on the page. */
    size: Size | undefined;
    view: MapView | undefined;
    zoomIn(): void;
    zoomOut(): void;
    /** All the character knows in sight. */
    showAll(): void;
    /** The party back in sight; only where the map has it. */
    showParty(): void;
    openTown(town: Area): void;
    /** What the map's element listens to. */
    handlers: {
        onPointerDown(event: PointerEvent): void;
        onPointerMove(event: PointerEvent): void;
        onPointerUp(event: PointerEvent): void;
        onPointerCancel(event: PointerEvent): void;
        onKeyDown(event: KeyboardEvent): void;
    };
}

/** Moves the map in `box`: `focus` is the name the page brings in sight, each time its count goes up; `chosen` the place whose card is open. */
export function useMapMoves({ box, map, layout, lifted, focus, chosen, onChoose }: {
    box: RefObject<HTMLDivElement | null>;
    map: WorldMap;
    layout: MapLayout;
    lifted: Lifted;
    focus: { name: string; count: number; };
    chosen: string | undefined;
    onChoose: (name: string | undefined) => void;
}): MapMoves
{
    const [size, setSize] = useState<Size>();
    const [view, setView] = useState<MapView>();
    const pointers = useRef(new Map<number, { x: number; y: number; }>());
    const drag = useRef<{ view: MapView; x: number; y: number; spread: number; moved: boolean; } | undefined>(undefined);
    const lastClick = useRef<{ name: string; at: number; x: number; y: number; } | undefined>(undefined);
    // When a town was last opened whole: the card its first click asked for no longer moves the map after it.
    const townOpened = useRef(-Infinity);
    const narrow = size !== undefined && size.width < 600;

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

    return {
        size,
        view,
        zoomIn: () => zoom(zoomStep),
        zoomOut: () => zoom(1 / zoomStep),
        showAll: () => size !== undefined && setView(fitView(lifted, size.width, size.height)),
        showParty: () => map.party !== undefined && view !== undefined && size !== undefined && setView(partyView(map.party, layout, view, size)),
        openTown,
        handlers: { onPointerDown, onPointerMove, onPointerUp, onPointerCancel: onPointerUp, onKeyDown },
    };
}

/** The view at first: the party's town whole, where it is in one; else all the character knows, and on a phone the land around the party. */
function startView(map: WorldMap, layout: MapLayout, lifted: Lifted, size: Size): MapView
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
function partyView(party: MapPoint, layout: MapLayout, view: MapView, size: Size): MapView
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
function roomFor(spot: MapPoint, view: MapView, size: Size, narrow: boolean, card: boolean): MapView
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

function spreadOf(points: { x: number; y: number; }[]): number
{
    return points.length > 1 ? Math.hypot(points[0].x - points[1].x, points[0].y - points[1].y) : 0;
}
