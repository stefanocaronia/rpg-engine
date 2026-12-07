// A region's hexes written (POS-9, D-637): each line's points turned into coordinates, as a position written as a relation (POS-2), and what write says of them.
import { hexWidth, paintedHexes } from "../../map/index.ts";
import { type FieldChange, formatHexLine, hexLinePoints, hexLinesHelp, type Page, type Position, readHexLine, widestHexLine, type World } from "../../pages/index.ts";
import { paintedOf } from "../shared/places/painted.ts";
import { positionFromWrite } from "../shared/places/positions.ts";

// How a line of hexes is written, for messages.
const example = `${hexLinesHelp}; each point a position, such as 8.5 km E, 3 km S, or given from a place, such as 12 km NE of [[Guadoscuro]]: "30 km W, 6 km N to 30 km W, 40 km S"`;

/** The hexes given to a place, set, added or removed, with each point in coordinates (POS-9); refused with how to write a line that does not read. */
export function hexesToWrite(world: World, name: string, change: FieldChange): FieldChange
{
    const lines = (value: unknown): string[] => (Array.isArray(value) ? value : [value]).map((line) => hexLineToWrite(world, name, line));
    const set = change.set?.hexes;
    const [added, removed] = [change.add?.hexes, change.remove?.hexes];
    return {
        ...change,
        ...(set === undefined ? {} : { set: { ...change.set, hexes: lines(set) } }),
        ...(added === undefined ? {} : { add: { ...change.add, hexes: lines(added) } }),
        ...(removed === undefined ? {} : { remove: { ...change.remove, hexes: lines(removed) } }),
    };
}

/** What write says when a place's hexes are written (POS-9): how many it paints now, all its lines together. */
export function paintedNotes(existing: Page | undefined, page: Page): string[]
{
    const after = paintedOf(page);

    if (JSON.stringify(existing?.fields.hexes) === JSON.stringify(page.fields.hexes)) {
        return [];
    }

    return [after === undefined ? `${page.name} paints no hexes now: the map draws its circle, if it has a radius.` : `${page.name} paints ${after.length} ${after.length === 1 ? "hex" : "hexes"} of the map's ${hexWidth / 1000} km grid.`];
}

/** A line of hexes in coordinates, from positions or relations; refused with how to write it. */
function hexLineToWrite(world: World, name: string, line: unknown): string
{
    if (typeof line !== "string" || line.trim() === "") {
        throw new Error(`hexes takes lines of text: ${String(line)} is not one. A line is ${example}. Nothing changed.`);
    }

    const points = hexLinePoints(line).map((point) => pointToWrite(world, name, line, point));
    const written = formatHexLine(points);

    if (readHexLine(written) === undefined) {
        throw new Error(
            `The hexes line "${line}" is wider than ${widestHexLine / 1000} km: a length is surely wrong. Paint a larger land or sea in several lines, each no wider. Nothing changed.`,
        );
    }

    if (paintedHexes(points).length === 0) {
        throw new Error(`The hexes line "${line}" closes an outline around no hex's centre, smaller than a hex of ${hexWidth / 1000} km: paint its hex with one point. Nothing changed.`);
    }

    return written;
}

/** A point of a line of hexes in coordinates; refused with what is wrong and how a line is written. */
function pointToWrite(world: World, name: string, line: string, point: string): Position
{
    let given: ReturnType<typeof positionFromWrite>;

    try {
        given = positionFromWrite(world, point, name);
    } catch (error) {
        const why = (error as Error).message.replace(/ Nothing changed\.$/, "");
        throw new Error(`In the hexes line "${line}": ${why} A line is ${example}. Nothing changed.`);
    }

    if (given.origin !== undefined) {
        throw new Error(`${given.origin.name} has no position yet, nor any place of its map: give it one first, such as write ${given.origin.name}, set position="0 km E, 0 km N", then paint the hexes. Nothing changed.`);
    }

    if (given.map !== undefined) {
        throw new Error(`${name} is on no map yet, and its hexes are given from the map of ${given.map.name}: put it there first, such as write ${given.map.name}, add contains=[[${name}]]. Nothing changed.`);
    }

    return given.position;
}
