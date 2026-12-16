// Where the map looks and how near: the view that frames what the character knows or a town, zoomed by the wheel or a pinch; the lengths of the
// drawing at a zoom, and the scale bar.
import type { MapPoint, WorldMap } from "../../data.ts";
import { numberText, t } from "../../text.ts";
import type { Lifted } from "./fog.ts";
import type { Area } from "./layout.ts";

/** Where the map looks and how near: its centre in km, and pixels a km. */
export interface MapView
{
    x: number;
    y: number;
    s: number;
}

// The nearest and the farthest the map goes, in pixels a km: near, two pixels a metre, a town's street (CIT-7).
export const nearest = 2000;

export const farthest = 0.05;

// The nearest the map went before towns: up to it the drawing's lengths in km hold as they are; nearer, they shrink with the zoom, to keep their size on the
// screen, so that the fog, the tails and the beginnings of the ways measure metres in a town.
export const worldNearest = 60;

// How wide the column of the map's tools is on its right edge, in pixels: what a view framed for the player leaves free.
export const toolsWidth = 64;

/** The view that shows a town whole, in the part of the map the tools on its right edge leave free. */
export function townView(town: Area, width: number, height: number): MapView
{
    const s = clampScale(Math.min(width - toolsWidth, height) / (town.radius * 2) * 0.9);
    return { x: town.x + toolsWidth / 2 / s, y: town.y, s };
}

/** A length in km of the world's drawing at a zoom: as it is up to worldNearest, nearer the same on the screen as there. */
export function nearReach(km: number, s: number): number
{
    return s <= worldNearest ? km : km * worldNearest / s;
}

/** How strong the hexes' lines are at a zoom: whole up to worldNearest, gone by four times nearer, where a town's streets are drawn. */
export function hexStrength(s: number): number
{
    return s <= worldNearest ? 1 : Math.max(0, 1 - Math.log(s / worldNearest) / Math.log(4));
}

/** Whether a lake or a sea is drawn by its circle at a zoom: near, a hex of 6 km would cut its shore by kilometres. */
export function waterAsCircles(s: number): boolean
{
    return s > worldNearest * 2;
}

/** The view that shows all the character knows; a view around the origin when it knows nothing. */
export function fitView(lifted: Lifted, width: number, height: number): MapView
{
    const painted = [...(lifted.hexes?.values() ?? [])];
    const xs = [...lifted.circles.flatMap((circle) => [circle.x - circle.r, circle.x + circle.r]), ...lifted.lines.flat().map((point) => point.x), ...painted.map((point) => point.x)];
    const ys = [...lifted.circles.flatMap((circle) => [circle.y - circle.r, circle.y + circle.r]), ...lifted.lines.flat().map((point) => point.y), ...painted.map((point) => point.y)];

    if (xs.length === 0) {
        return { x: 0, y: 0, s: clampScale(width / 60) };
    }

    const [left, right, low, high] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const s = Math.min(width / Math.max(right - left, 10), height / Math.max(high - low, 10)) * 0.92;
    return { x: (left + right) / 2, y: (low + high) / 2, s: clampScale(s) };
}

/** The view zoomed by a factor around a point of the screen, which stays where it is. */
export function zoomedView(view: MapView, factor: number, at: { x: number; y: number; }, width: number, height: number): MapView
{
    const s = clampScale(view.s * factor);
    const x = view.x + (at.x - width / 2) / view.s - (at.x - width / 2) / s;
    const y = view.y - (at.y - height / 2) / view.s + (at.y - height / 2) / s;
    return { x, y, s };
}

/**
 * The view at a new zoom that keeps a point of the world where the screen shows it now; `then`, where the same thing is drawn at the new zoom when it moves,
 * as the party from its town's symbol to its place.
 */
export function heldView(view: MapView, s: number, point: MapPoint, then: MapPoint, width: number, height: number): MapView
{
    const at = { x: width / 2 + (point.x - view.x) * view.s, y: height / 2 - (point.y - view.y) * view.s };
    const scale = clampScale(s);
    return { x: then.x - (at.x - width / 2) / scale, y: then.y + (at.y - height / 2) / scale, s: scale };
}

/** The view of a pinch: the point of the world between the fingers at the start stays between them, at the zoom their spread gives. */
export function pinchedView(start: MapView, from: { x: number; y: number; }, to: { x: number; y: number; }, s: number, width: number, height: number): MapView
{
    const point = { x: start.x + (from.x - width / 2) / start.s, y: start.y - (from.y - height / 2) / start.s };
    const scale = clampScale(s);
    return { x: point.x - (to.x - width / 2) / scale, y: point.y + (to.y - height / 2) / scale, s: scale };
}

export function clampScale(s: number): number
{
    return Math.min(nearest, Math.max(farthest, s));
}

/** A length in km as the player measures it, as the chat writes it: km or m, or the game's miles or feet below a mile. */
export function lengthText(km: number, unit: WorldMap["unit"]): string
{
    const value = Math.round(km / unit.km * 10) / 10;

    if (unit.name === "km") {
        return km >= 0.9995 ? t("{count} km", { count: numberText(value) }) : t("{count} m", { count: numberText(Math.round(km * 1000)) });
    }

    return value >= 1 ? value === 1 ? t("1 mile") : t("{count} miles", { count: numberText(value) }) : t("{count} feet", { count: numberText(Math.round(km * 1000 / (unit.foot ?? 0.3048))) });
}

/**
 * The scale bar: a round number of the player's units about as wide as `about` pixels, and its width in pixels; where a whole unit is far wider, a round
 * number of metres, or of feet for miles, `small`.
 */
export function scaleBar(s: number, unit: WorldMap["unit"], about = 96): { value: number; width: number; small?: true; }
{
    const rounds = [0.5, 1, 2, 5, 10, 20, 50, 100, 200, 500, 1000, 2000, 5000];
    const perUnit = s * unit.km;

    if (perUnit > about * 1.4) {
        const perSmall = s * (unit.name === "km" ? 0.001 : (unit.foot ?? 0.3048) / 1000);
        const value = rounds.slice(1).find((candidate) => candidate * perSmall >= about * 0.7) ?? 5000;
        return { value, width: value * perSmall, small: true };
    }

    const value = rounds.find((candidate) => candidate * perUnit >= about * 0.7) ?? 5000;
    return { value, width: value * perUnit };
}
