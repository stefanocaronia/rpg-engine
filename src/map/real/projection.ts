// Latitude and longitude as metres east and north of an anchor, and back (CIT-9): equirectangular at the anchor's latitude, north up. Good to a metre or so
// across a city, which is all a town's map needs.
import type { Point } from "../geometry.ts";

/** A point of the Earth, in degrees: latitude north, longitude east. */
export interface LatLon
{
    lat: number;
    lon: number;
}

/** A box of the Earth, in degrees: south, west, north, east. */
export interface Bounds
{
    south: number;
    west: number;
    north: number;
    east: number;
}

// The Earth's mean radius, in metres.
const earthRadius = 6371008.8;

/** The point of a place of the Earth, in metres east and north of the anchor. */
export function toMetres(anchor: LatLon, place: LatLon): Point
{
    const scale = (earthRadius * Math.PI) / 180;
    return { east: (place.lon - anchor.lon) * scale * Math.cos((anchor.lat * Math.PI) / 180), north: (place.lat - anchor.lat) * scale };
}

/** The place of the Earth at a point, in metres east and north of the anchor. */
export function toLatLon(anchor: LatLon, point: Point): LatLon
{
    const scale = (earthRadius * Math.PI) / 180;
    return { lat: anchor.lat + point.north / scale, lon: anchor.lon + point.east / (scale * Math.cos((anchor.lat * Math.PI) / 180)) };
}

/** The box around a circle, its centre in metres from the anchor. */
export function boundsAround(anchor: LatLon, centre: Point, radius: number): Bounds
{
    const [southWest, northEast] = [toLatLon(anchor, { east: centre.east - radius, north: centre.north - radius }), toLatLon(anchor, { east: centre.east + radius, north: centre.north + radius })];
    return { south: southWest.lat, west: southWest.lon, north: northEast.lat, east: northEast.lon };
}
