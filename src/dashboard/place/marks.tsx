// What packages mark on the map of a place (API 21), drawn in the map's own ink: a ring on a square, solid or dashed, in the tone of good or bad; an area,
// the squares the server found within its reach, dotted, with a dotted edge where it ends on the floor. Each has its line in the map's legend, the map's
// twin in words; with more than one name, a number on the ring and in its line ties them, so that no mark is told by its colour alone.
import { useContext } from "preact/hooks";
import type { ShownGrid, ShownWidget, Tone } from "../data.ts";
import { textOf, WidgetsContext } from "../packages/widgets.tsx";
import { isSolid, reachEdge, type Square, squareOf } from "./map.ts";
import { size } from "./paper.tsx";

/** A name the marks share, its squares, its line and tone, and its number on the map when the legend has more than one. */
export interface PlaceMark
{
    name: string;
    squares: { name: string; at: Square; }[];
    line: "solid" | "dashed";
    tone?: Tone;
    number?: number;
}

/** An area, by its name, its squares of the floor. */
export interface PlaceArea
{
    name: string;
    squares: Square[];
}

export interface PlaceMarks
{
    marks: PlaceMark[];
    areas: PlaceArea[];
}

/** The marks the widgets give on this place's map. */
export function usePlaceMarks(place: string, map: ShownGrid): PlaceMarks
{
    return placeMarks(useContext(WidgetsContext), place, map);
}

/**
 * The marks the widgets give on a place's map, the one named as the map is: none on any other, nor from a widget turned off. Those of one name, line and tone
 * share a line of the key, numbered when the key has more than one; an area keeps its squares of the floor.
 */
export function placeMarks(widgets: ShownWidget[], place: string, map: ShownGrid): PlaceMarks
{
    // A widget in place person marks the map for each of the party it shows something on (D-514), as one in a card does for all.
    const given = widgets.filter((widget) => widget.place !== "off")
        .flatMap((widget) => [widget.shows?.map, ...Object.values(widget.people ?? {}).map((shows) => shows.map)])
        .filter((map) => map?.place === place);
    const marks: PlaceMark[] = [];

    for (const mark of given.flatMap((one) => one?.marks ?? [])) {
        const at = squareOf(mark.square);
        const name = textOf(mark.label);
        const line = mark.line ?? "solid";
        const same = marks.find((one) => one.name === name && one.line === line && one.tone === mark.tone);

        if (at === undefined || at.column >= map.columns || at.row >= map.rows) {
            continue;
        }

        if (same === undefined) {
            marks.push({ name, squares: [{ name: mark.square, at }], line, ...(mark.tone === undefined ? {} : { tone: mark.tone }) });
        } else if (!same.squares.some((square) => square.name === mark.square)) {
            same.squares.push({ name: mark.square, at });
        }
    }

    const areas = given.flatMap((one) => one?.areas ?? []).map((area) => ({
        name: textOf(area.label),
        squares: area.squares.flatMap((name) => {
            const at = squareOf(name);
            return at === undefined || isSolid(map, at) ? [] : [at];
        }),
    })).filter((area) => area.squares.length > 0);
    return { marks: marks.length > 1 ? marks.map((mark, index) => ({ ...mark, number: index + 1 })) : marks, areas };
}

/** The areas on the floor, under everything that stands on it: dots on their squares, a dotted edge where they end. */
export function MarkAreas({ areas, map, X, Y, id }: { areas: PlaceArea[]; map: ShownGrid; id: string; X: (column: number) => number; Y: (row: number) => number; })
{
    return (
        <g class="lm-areas" aria-hidden="true" clip-path={`url(#lm-open-${id})`}>
            {areas.map((area, index) => (
                <g key={index} class="lm-area">
                    <path class="lm-area-fill" d={area.squares.map((square) => `M${X(square.column)} ${Y(square.row)}h${size}v${size}h${-size}z`).join("")} />
                    <path class="lm-area-edge" d={reachEdge(map, area.squares, X, Y)} />
                </g>
            ))}
        </g>
    );
}

/** A ring on each square marked, with its number when the legend has more than one name, its name and square as its tip. */
export function MarkRings({ marks, X, Y }: { marks: PlaceMark[]; X: (column: number) => number; Y: (row: number) => number; })
{
    return (
        <g class="lm-marks">
            {marks.flatMap((mark) =>
                mark.squares.map((square) => (
                    <g key={`${mark.name} ${square.name}`} class={markClass(mark)}>
                        <title>{`${mark.name} · ${square.name}`}</title>
                        <Ring x={X(square.at.column)} y={Y(square.at.row)} side={size} number={mark.number} />
                    </g>
                ))
            )}
        </g>
    );
}

/** The legend's lines of the marks: the ring drawn small, its name, its squares; then each area, its dots and its name. */
export function MarksKey({ marks, areas, ground }: { marks: PlaceMark[]; areas: PlaceArea[]; ground: string; })
{
    return (
        <>
            {marks.map((mark) => (
                <li key={`${mark.name} ${mark.line} ${mark.tone ?? ""}`} class="lm-key-mark">
                    <svg class={`lm-swatch lm-look-${ground}`} viewBox="0 0 40 40" aria-hidden="true">
                        <rect class="lm-floor-fill" width={40} height={40} />
                        <g class={markClass(mark)}>
                            <Ring x={0} y={0} side={40} number={mark.number} small />
                        </g>
                    </svg>
                    <span class="lm-key-name">{mark.name}</span>
                    {mark.squares.map((square) => <span key={square.name} class="lm-key-square">{square.name}</span>)}
                </li>
            ))}
            {areas.map((area, index) => (
                <li key={`area ${index}`} class="lm-key-mark">
                    <svg class={`lm-swatch lm-look-${ground}`} viewBox="0 0 40 40" aria-hidden="true">
                        <rect class="lm-floor-fill" width={40} height={40} />
                        <g class="lm-area">
                            <rect class="lm-area-fill" x={0} y={0} width={40} height={40} />
                            <path class="lm-area-edge" d="M30 0V40" />
                        </g>
                    </svg>
                    <span class="lm-key-name">{area.name}</span>
                </li>
            ))}
        </>
    );
}

function markClass(mark: PlaceMark): string
{
    return ["lm-marked", mark.line, mark.tone ?? ""].filter((name) => name !== "").join(" ");
}

/**
 * A ring just outside a square, round what stands on it, as a piece of the legend drawn there, on a halo of paper that keeps it read over any ground, and
 * its number on the corner. Small, in the key: inside the swatch, its number in the middle.
 */
function Ring({ x, y, side, number, small = false }: { x: number; y: number; side: number; number?: number | undefined; small?: boolean; })
{
    const inset = small ? side * 0.14 : -side * 0.07;
    const box = { x: x + inset, y: y + inset, width: side - inset * 2, height: side - inset * 2, rx: side * 0.2 };
    const [cx, cy] = small ? [x + side / 2, y + side / 2] : [box.x + 2, box.y + 2];
    return (
        <>
            <rect class="lm-marked-halo" {...box} />
            <rect class="lm-marked-ring" {...box} />
            {number !== undefined && (
                <>
                    {!small && <circle class="lm-marked-badge" cx={cx} cy={cy} r={side * 0.2} />}
                    <text class={small ? "lm-marked-number in-key" : "lm-marked-number"} x={cx} y={cy} font-size={side * (small ? 0.42 : 0.26)} text-anchor="middle" dominant-baseline="central">{number}</text>
                </>
            )}
        </>
    );
}
