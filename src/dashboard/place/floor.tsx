// What lies on a place's paper under who stands there: its patterns and masks, the walls, the floor with its grounds and things, and how far the character can go.
import { Fragment } from "preact";
import type { ShownGrid } from "../data.ts";
import { GlassDefs } from "../parts/glass.tsx";
import { t } from "../text.ts";
import { Drawn } from "./drawn.tsx";
import { featureName } from "./key.tsx";
import type { LaidPlace } from "./laying.ts";
import { footprintTiles, groundBeside, groundKinds, groundRun, isBetween, isSolid, kindAt, type Piece, piecesOf, reachEdge, type Square, squareName, standsAs, type Tile } from "./map.ts";
import { Corner, Ground, Patterns, size } from "./paper.tsx";
import { LampLight } from "./things.tsx";

interface Laid
{
    map: ShownGrid;
    laid: LaidPlace;
}

/** The paper's patterns, glows, masks and clips, one clip a token. */
export function PaperDefs({ map, laid: { X, Y, width, height, floor, fades, standing, middle } }: Laid)
{
    return (
        <defs>
            <Patterns />
            <GlassDefs prefix="lm" />
            {/* A foe's glow (D-415): red, close round the token's edge. */}
            <radialGradient id="lm-hostile-glow">
                <stop class="lm-hostile-stop" offset="0.75" stop-opacity="0.3" />
                <stop class="lm-hostile-stop" offset="1" stop-opacity="0" />
            </radialGradient>
            <clipPath id="lm-open">
                <path d={floor} clip-rule="evenodd" />
            </clipPath>
            {/* An area's dots, four to a square's side; the key's swatch of an area reads them too. */}
            <pattern id="lm-area-dots" width={size / 4} height={size / 4} patternUnits="userSpaceOnUse">
                <circle class="lm-area-dot" cx={size / 8} cy={size / 8} r={1.6} />
            </pattern>
            {fades && (
                // An open map has no outline: its ground fades into the paper at its edges, as the world goes on.
                <mask id="lm-fade" maskUnits="userSpaceOnUse" x={0} y={0} width={width} height={height}>
                    <rect x={X(0) + size * 0.35} y={Y(0) + size * 0.35} width={map.columns * size - size * 0.7} height={map.rows * size - size * 0.7} fill="#fff" filter="url(#lm-soft)" />
                </mask>
            )}
            {standing.map((one, index) => (
                <clipPath key={index} id={`lm-token-${index}`}>
                    <circle cx={middle(one)[0]} cy={middle(one)[1]} r={size * (one.side ?? 1) * 0.43} />
                </clipPath>
            ))}
        </defs>
    );
}

/** The walls and the rock, hatched only next to the rooms: farther they are left as paper. */
export function Walls({ map, laid: { X, Y, squares } }: Laid)
{
    const nearRoom = (square: Square): boolean => [-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => !isSolid(map, { column: square.column + dc, row: square.row + dr })));
    return (
        <g class="lm-walls">
            {squares.filter((square) => ["wall", "rock", "window"].includes(kindAt(map, square)) && nearRoom(square)).map((square) => (
                <Fragment key={squareName(square)}>
                    <rect class="lm-wall-under" x={X(square.column)} y={Y(square.row)} width={size} height={size} />
                    <rect class={`lm-wall ${kindAt(map, square)}`} x={X(square.column)} y={Y(square.row)} width={size} height={size} />
                </Fragment>
            ))}
        </g>
    );
}

/** The floor: its grounds, its grid, the things on it and the shade along the walls. */
export function Floor({ map, laid: { X, Y, open, floor, outline, featureAt, things, under, kerb } }: Laid)
{
    return (
        <>
            <path class="lm-floor-fill" d={floor} fill-rule="evenodd" />
            <g class="lm-ground" clip-path="url(#lm-open)">
                {open.filter((square) => groundKinds.includes(kindAt(map, square))).map((square) => (
                    <Ground key={squareName(square)} kind={kindAt(map, square)} x={X(square.column)} y={Y(square.row)} side={size} seed={square} run={groundRun(map, square)} />
                ))}
                {open.filter((square) => (under.get(squareName(square)) ?? "floor") !== "floor").map((square) => (
                    <Ground key={`u${squareName(square)}`} kind={under.get(squareName(square)) ?? ""} x={X(square.column)} y={Y(square.row)} side={size} seed={square} />
                ))}
                {open.filter((square) => isBetween(map, square)).map((square) => <HalfGrounds key={`h${squareName(square)}`} map={map} under={under} square={square} x={X(square.column)} y={Y(square.row)} />)}
                {kerb !== "" && <path class="lm-kerb" d={kerb} />}
            </g>
            <path class="lm-grid" d={open.map((square) => `M${X(square.column)} ${Y(square.row)}h${size}v${size}h${-size}z`).join("")} clip-path="url(#lm-open)" />
            {open.filter((square) => featureAt(square)?.difficult).map((square) => <Corner key={squareName(square)} x={X(square.column)} y={Y(square.row)} side={size} />)}
            {open.filter((square) => kindAt(map, square) === "lamp").map((square) => <LampLight key={squareName(square)} x={X(square.column)} y={Y(square.row)} />)}
            {things.map((feature) =>
                piecesOf(map, feature.symbol, standsAs(feature)).map((piece) => (
                    <g key={`${feature.symbol} ${piece.left} ${piece.top}`} class={`lm-thing ${feature.kind}`}>
                        <title>{[featureName(feature), feature.blocks ? t("blocks") : "", feature.difficult ? t("difficult") : ""].filter((part) => part !== "").join(", ")}</title>
                        {/* A kind with a footprint one drawing a footprint, as two cars in a row are two (GRD-7); else one over the piece. */}
                        {drawingsOf(piece, feature.footprint).map((tile, index) => (
                            <Drawn
                                key={index}
                                feature={feature}
                                x={X(tile.left)}
                                y={Y(tile.top)}
                                w={tile.width * size}
                                h={tile.height * size}
                                cells={squaresIn(piece, tile).map((square) => [X(square.column), Y(square.row)])}
                                squares={squaresIn(piece, tile).map(squareName)}
                                tone={toneOf(piece, index)}
                            />
                        ))}
                    </g>
                ))
            )}
            <path class="lm-shade" d={outline} clip-path="url(#lm-open)" filter="url(#lm-blur)" />
        </>
    );
}

/** On the player's turn, the squares of the floor their character can no longer reach veiled, the others left as they are (D-328, D-340). */
export function Reach({ map, laid: { X, Y, open, reach } }: Laid)
{
    return (
        <>
            <g class="lm-out" aria-hidden="true" clip-path="url(#lm-open)">
                {open.filter((square) => !reach.some((near) => near.column === square.column && near.row === square.row)).map((square) => <rect key={squareName(square)} x={X(square.column)} y={Y(square.row)} width={size} height={size} />)}
            </g>
            <path class="lm-reach-edge" d={reachEdge(map, reach, X, Y)} aria-hidden="true" />
        </>
    );
}

/** The grounds on the two sides of a fence or a door, each on its half of the square, cut by a frame of its own. */
function HalfGrounds({ map, under, square, x, y }: { map: ShownGrid; under: Map<string, string>; square: Square; x: number; y: number; })
{
    const { across, before, after } = groundBeside(map, under, square);

    const half = (kind: string, second: boolean) => {
        const [left, top] = across ? [0, second ? size / 2 : 0] : [second ? size / 2 : 0, 0];
        const [width, height] = across ? [size, size / 2] : [size / 2, size];
        return (
            <svg key={String(second)} x={x + left} y={y + top} width={width} height={height} viewBox={`${left} ${top} ${width} ${height}`}>
                <Ground kind={kind} x={0} y={0} side={size} seed={square} />
            </svg>
        );
    };

    return (
        <>
            {before !== undefined && half(before, false)}
            {after !== undefined && half(after, true)}
        </>
    );
}

/** Which of a few looks a drawing of a piece takes, as a car's paint: the next for the next of a piece, scattered from one piece to another. */
function toneOf(piece: Piece, index: number): number
{
    // The high bits, as a product keeps the low ones of its factors.
    return ((Math.imul(piece.left + 1, 2654435761) ^ Math.imul(piece.top + 1, 40503)) >>> 16) % 4 + index;
}

/** The squares of a piece that lie in one of its boxes: each drawing is given its own, as each of two roofs side by side. */
function squaresIn(piece: Piece, tile: Tile): Square[]
{
    return piece.squares.filter((square) => square.column >= tile.left && square.column < tile.left + tile.width && square.row >= tile.top && square.row < tile.top + tile.height);
}

/** The boxes a piece is drawn in: one a footprint where its kind has one, else the piece's own. */
function drawingsOf(piece: Piece, footprint: [number, number] | undefined): Tile[]
{
    return footprint === undefined ? [{ left: piece.left, top: piece.top, width: piece.right - piece.left, height: piece.bottom - piece.top }] : footprintTiles(piece, footprint);
}
