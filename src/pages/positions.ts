// Where a place is on the world map (D-259, POS-1): a point in km east and north of the map's centre, as the engine writes it, such as 8.5 km E, 3 km S; and
// the lines of points with which a region paints its hexes (POS-9).
import { readLength } from "../core/length.ts";

/** A point in metres east and north of the map's centre; west and south are negative. */
export interface Position
{
    east: number;
    north: number;
}

/** How the engine writes a position, for messages. */
export const positionHelp = "km east or west, then km north or south of the map's centre, such as 8.5 km E, 3 km S";

const partPattern = /^(.+?)\s+([EWNS])$/i;

/** A position as the engine writes it (POS-1), such as 8.5 km E, 3 km S; undefined for anything else, a relation among them. */
export function readPosition(value: unknown): Position | undefined
{
    const parts = typeof value === "string" ? value.split(",").map((part) => partPattern.exec(part.trim())) : [];

    if (parts.length !== 2 || parts[0] === null || parts[1] === null) {
        return undefined;
    }

    const [[, eastText, eastWay], [, northText, northWay]] = [parts[0], parts[1]];
    const [east, north] = [readLength(eastText) ?? (zeroPattern.test(eastText.trim()) ? 0 : undefined), readLength(northText) ?? (zeroPattern.test(northText.trim()) ? 0 : undefined)];

    if (east === undefined || north === undefined || !/^[EW]$/i.test(eastWay) || !/^[NS]$/i.test(northWay)) {
        return undefined;
    }

    return { east: /^W$/i.test(eastWay) ? -east : east, north: /^S$/i.test(northWay) ? -north : north };
}

/** A position as the engine writes it, to the metre (CIT-2): 8.5 km E, 3 km S; 0.31 km E, 0.085 km S; 0 km E, 0 km N at the centre. */
export function formatPosition(position: Position): string
{
    const [east, north] = [Math.round(Math.abs(position.east)), Math.round(Math.abs(position.north))];
    // The way turns only past half a metre, where the metres written are no longer 0.
    return `${east / 1000} km ${position.east < 0 && east > 0 ? "W" : "E"}, ${north / 1000} km ${position.north < 0 && north > 0 ? "S" : "N"}`;
}

/** How a region's hexes are written (POS-9), for messages. */
export const hexLinesHelp = 'one point, which paints its hex of the map\'s 6 km grid; two, as "A to B", the row of hexes from one to the other; three or more, '
    + 'as "A to B to C", the outline they close, with every hex inside';

/** The widest a line of hexes goes, east to west or north to south, in metres: past it a length is surely mistaken, and the map would be flooded. */
export const widestHexLine = 600_000;

/** The points of a line of hexes as written, split at each "to" outside a link, as [[Road to Rome]]. */
export function hexLinePoints(text: string): string[]
{
    return text.split(/\s+to\s+(?![^[]*\]\])/i).map((point) => point.trim());
}

/** A line of a region's hexes as the engine writes it (POS-9), such as 3 km W, 6 km N to 3 km W, 6 km S: its points; undefined for anything else. */
export function readHexLine(value: unknown): Position[] | undefined
{
    const points = typeof value === "string" ? hexLinePoints(value).map(readPosition) : [];
    const read = points.filter((point) => point !== undefined);

    if (read.length === 0 || read.length < points.length) {
        return undefined;
    }

    const [easts, norths] = [read.map((point) => point.east), read.map((point) => point.north)];
    return Math.max(...easts) - Math.min(...easts) > widestHexLine || Math.max(...norths) - Math.min(...norths) > widestHexLine ? undefined : read;
}

/** A line of hexes as the engine writes it: its points, to the metre (CIT-2), joined by "to". */
export function formatHexLine(points: Position[]): string
{
    return points.map(formatPosition).join(" to ");
}

const zeroPattern = /^0+(\.0+)?(\s*k?m)?$/i;
