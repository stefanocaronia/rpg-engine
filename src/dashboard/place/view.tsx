// The map of the place where the party is (GRD-6, D-323, D-325), in ink and washes on light paper in both themes: walls hatched in bundles with a
// shade along them, the floor's outline rounded where it meets rock, the ground by the place's look and its kinds, the things of the legend drawn by kind, by
// square or by piece, doors and where squares lead, the squares' names; who stands where as coins, the one acting raised off the paper, a foe the master marked glowing (D-415); then the key, and who
// is where in words, the map's twin; what packages mark on it, rings and areas (place/marks.tsx), named in its key.
import { type ComponentChildren, Fragment } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { SomeoneName, someoneStart, usePlayerActs } from "../acts/names.tsx";
import { useSideShades } from "../chat/shades.ts";
import type { ShownGrid } from "../data.ts";
import { WidgetsContext } from "../packages/widgets.tsx";
import { CardHead } from "../parts/card.tsx";
import { GlassDefs } from "../parts/glass.tsx";
import { iconPath } from "../parts/icons.tsx";
import { shownText, strangerLabel } from "../parts/labels.ts";
import { personState } from "../parts/status.tsx";
import { t } from "../text.ts";
import { Drawn } from "./drawn.tsx";
import { type Feature, featureName, MapKey } from "./key.tsx";
import {
    columnName,
    exitSide,
    floorLoops,
    footprintTiles,
    groundBeside,
    groundKinds,
    groundRun,
    groundUnder,
    isBetween,
    isOpenAtEdge,
    isSolid,
    isStandable,
    isWalled,
    kerbEdge,
    kindAt,
    nextTo,
    type Piece,
    piecesOf,
    reachEdge,
    type Square,
    squareName,
    squareOf,
    standsAs,
    symbolAt,
    type Tile,
    tracedLoop,
} from "./map.ts";
import { MarkAreas, MarkRings, usePlaceMarks } from "./marks.tsx";
import { Corner, Door, Exit, Ground, Patterns, size } from "./paper.tsx";
import { LampLight } from "./things.tsx";
import { standingOf, Token } from "./tokens.tsx";

// The order of who is where under the map.
const roles = ["pc", "companion", "other"];

/** Where the player's character goes, when the master asks (ASK-11): the square chosen so far, and what a touch on a square does. */
export interface Picking
{
    selected?: string;
    onSelect(square: string): void;
}

/** Whom the player chooses for an action (D-495): the one chosen so far, by the name the page shows, and what a touch on a token does; undefined for their own. */
export interface Choosing
{
    selected?: string | undefined;
    onChoose(name: string | undefined): void;
}

export function PlaceMap({ map, place, acting, picking, choosing, bare = false, self: selfName, beside, head }: {
    map: ShownGrid;
    place: string;
    acting?: string;
    picking?: Picking;
    choosing?: Choosing;
    /** Only the map, without its title, key and who is where, as in a card whose list says it. */
    bare?: boolean;
    /** With more than one player character, the one in the foreground, whom the distances are from (VIEW-12). */
    self?: string | undefined;
    /** What stands beside the map in its card, as the strip of the levels (LVL-4), over it on a phone; and what the card's head adds after the place. */
    beside?: ComponentChildren;
    head?: ComponentChildren;
})
{
    const svg = useRef<SVGSVGElement>(null);
    const where = useRef<HTMLUListElement>(null);
    const acts = usePlayerActs();
    const widgets = useContext(WidgetsContext);
    // On the page, a token touched opens their card, as their name does, the focus coming back to their line of who is where (T-503).
    const opening: Choosing | undefined = acts === undefined || picking !== undefined ? undefined : {
        onChoose: (name) => {
            const line = [...(where.current?.querySelectorAll<HTMLElement>("button.someone") ?? [])].find((button) => button.dataset.name === name);
            const person = map.at.find((one) => (one.stranger === true ? strangerLabel(one.name) : one.name) === name);
            return name !== undefined && person !== undefined && acts.start(someoneStart(name, person), line ?? svg.current ?? document.body);
        },
    };
    const tokens = choosing ?? opening;
    const scale = useScale(svg);
    const sides = map.exits.map((exit) => exitSide(map, squareOf(exit.square) ?? { column: 0, row: 0 }));
    const [left, top] = [30 + (sides.includes("left") ? 30 : 0), 30 + (sides.includes("top") ? 36 : 0)];
    const [right, bottom] = [14 + (sides.includes("right") ? 30 : 0), 14 + (sides.includes("bottom") ? 34 : 0)];
    const X = (column: number): number => left + column * size;
    const Y = (row: number): number => top + row * size;
    const [width, height] = [left + map.columns * size + right, top + map.rows * size + bottom];
    const squares = Array.from({ length: map.rows }, (_, row) => Array.from({ length: map.columns }, (_, column) => ({ column, row }))).flat();
    const open = squares.filter((square) => !isSolid(map, square));
    const loops = floorLoops(map, X, Y);
    const walled = isWalled(map);
    // Where its ground reaches the outside the map goes on, as a clearing round a hut: it fades into the paper there, walls or not (T-390).
    const fades = !walled || isOpenAtEdge(map);
    const floor = loops.map((loop) => tracedLoop(loop, false, size * 0.5)).join("");
    const outline = walled ? loops.map((loop) => tracedLoop(loop, true, size * 0.5)).join("") : "";
    const featureAt = (square: Square): Feature | undefined => map.legend.find((feature) => feature.symbol === symbolAt(map, square));
    // Hatching only next to the rooms: farther the rock or the masonry is left as paper.
    const nearRoom = (square: Square): boolean => [-1, 0, 1].some((dc) => [-1, 0, 1].some((dr) => !isSolid(map, { column: square.column + dc, row: square.row + dr })));
    const things = map.legend.filter((feature) => !["wall", "rock", "floor", "door", "open-door", "secret-door", "opening", ...groundKinds].includes(standsAs(feature)));
    // Under a thing the ground round it, as a car stands on the asphalt; under a fence or a gate half of each side's; where the sidewalk meets another ground, its kerb.
    const under = groundUnder(map);
    const kerb = kerbEdge(map, under, X, Y);
    const standing = map.at.flatMap((one) => {
        const square = squareOf(one.square);
        return square === undefined ? [] : [{ ...one, at: square }];
    });
    const self = standing.find((one) => one.role === "pc" && (selfName === undefined || one.name === selfName));
    // What one fills, in squares a side: a large creature stands on the square at the top left of its own (GRD-4).
    const middle = (one: { at: Square; side?: number; }): [number, number] => [X(one.at.column) + (size * (one.side ?? 1)) / 2, Y(one.at.row) + (size * (one.side ?? 1)) / 2];
    // The squares the character can still reach, and those it stands on, which are never out of its reach (D-328).
    const reach = [
        ...(map.reach ?? []).flatMap((name) => {
            const square = squareOf(name);
            return square === undefined ? [] : [square];
        }),
        ...(map.reach === undefined || self === undefined
            ? []
            : Array.from({ length: (self.side ?? 1) ** 2 }, (_, index) => ({ column: self.at.column + (index % (self.side ?? 1)), row: self.at.row + Math.floor(index / (self.side ?? 1)) }))),
    ];
    const letters = Math.max(11, 11 / scale);
    // What packages mark on this map (API 21), with their lines in its key: none on a bare map, which has no key to name them.
    const marked = usePlaceMarks(place, map);
    const { marks, areas } = bare ? { marks: [], areas: [] } : marked;
    const frame = useRef<HTMLDivElement>(null);
    // Where the map scrolls aside, as on a phone, it draws no bar: it fades at the side where there is more of it.
    const shades = useSideShades(frame, `${map.columns} ${map.rows} ${picking === undefined && choosing === undefined}`);

    // On a phone the map keeps squares a finger can read and scrolls aside (D-547): it opens with the player's character in the middle.
    useEffect(() => {
        const box = frame.current;

        if (box === null || self === undefined || box.scrollWidth <= box.clientWidth) {
            return;
        }

        const [x] = middle(self);
        const shown = box.scrollWidth / width;
        // The frame keeps its squares left to right in every language, so its scroll does too.
        box.scrollLeft = Math.max(0, x * shown - box.clientWidth / 2);
    }, [map.columns, map.rows, self?.at.column, self?.at.row]);
    const drawn = (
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
    const paper = (
        <div ref={frame} class={["lm-frame", picking === undefined && choosing === undefined ? "" : "panned", shades].filter((name) => name !== "").join(" ")} style={{ "--map-width": String(width) }}>
            {/* To choose a square or someone, each at least 44 px wide, the map scrolls rather than shrinks (D-325 (6)). */}
            <svg
                ref={svg}
                class={`lm-svg lm-look-${map.ground}`}
                viewBox={`0 0 ${width} ${height}`}
                {...(picking === undefined && choosing === undefined ? {} : { width: width * 1.2 })}
                role="img"
                aria-label={t("Map of {place}", { place })}
            >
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
                <rect class="lm-paper" width={width} height={height} />
                <g class="lm-walls">
                    {squares.filter((square) => ["wall", "rock", "window"].includes(kindAt(map, square)) && nearRoom(square)).map((square) => (
                        <Fragment key={squareName(square)}>
                            <rect class="lm-wall-under" x={X(square.column)} y={Y(square.row)} width={size} height={size} />
                            <rect class={`lm-wall ${kindAt(map, square)}`} x={X(square.column)} y={Y(square.row)} width={size} height={size} />
                        </Fragment>
                    ))}
                </g>
                {fades ? <g mask="url(#lm-fade)">{drawn}</g> : drawn}
                {areas.length > 0 && <MarkAreas areas={areas} map={map} X={X} Y={Y} />}
                {/* On the player's turn, the squares of the floor their character can no longer reach veiled, the others left as they are (D-328, D-340). */}
                {reach.length > 0 && (
                    <g class="lm-out" aria-hidden="true" clip-path="url(#lm-open)">
                        {open.filter((square) => !reach.some((near) => near.column === square.column && near.row === square.row)).map((square) => (
                            <rect key={squareName(square)} x={X(square.column)} y={Y(square.row)} width={size} height={size} />
                        ))}
                    </g>
                )}
                {reach.length > 0 && <path class="lm-reach-edge" d={reachEdge(map, reach, X, Y)} aria-hidden="true" />}
                <path class="lm-outline" d={outline} filter="url(#lm-ink)" />
                {squares.filter((square) => ["door", "open-door", "secret-door"].includes(kindAt(map, square))).map((square) => (
                    <Door key={squareName(square)} kind={kindAt(map, square)} name={featureName(featureAt(square) ?? { name: "door", kind: "door" })} square={square} map={map} x={X(square.column)} y={Y(square.row)} />
                ))}
                {map.exits.map((exit, index) => {
                    const square = squareOf(exit.square);
                    return square === undefined ? null : <Exit key={exit.square} side={sides[index]} to={exit.to} x={X(square.column) + size / 2} y={Y(square.row) + size / 2} letters={Math.max(13, 12 / scale)} />;
                })}
                <g class="lm-coordinates" font-size={letters}>
                    {Array.from({ length: map.columns }, (_, column) => <text key={`c${column}`} x={X(column) + size / 2} y={top - 10} text-anchor="middle">{columnName(column)}</text>)}
                    {Array.from({ length: map.rows }, (_, row) => <text key={`r${row}`} x={left - 10} y={Y(row) + size / 2} text-anchor="end" dominant-baseline="middle">{row + 1}</text>)}
                </g>
                {marks.length > 0 && <MarkRings marks={marks} X={X} Y={Y} />}
                <g class="lm-tokens">
                    {standing.map((one, index) => {
                        // Talking needs someone else, never one of the player characters; choosing for an action takes the one acting too, as themselves, and
                        // with more than one the others by name.
                        const other = one.role !== "pc" || (choosing !== undefined && selfName !== undefined && one !== self);
                        const shown = !other ? undefined : one.stranger ? strangerLabel(one.name) : one.name;
                        const choice = tokens === undefined || (shown === undefined && choosing === undefined) ? undefined : {
                            chosen: choosing !== undefined && choosing.selected === shown && shown !== undefined,
                            onChoose: () => tokens.onChoose(shown),
                        };
                        return (
                            <Token
                                key={index}
                                one={standingOf(one, one.role === "other" ? undefined : personState(widgets, one.name))}
                                index={index}
                                acting={one.name === acting}
                                hostile={one.hostile === true}
                                x={middle(one)[0]}
                                y={middle(one)[1]}
                                scale={scale}
                                {...(choice === undefined ? {} : { choice })}
                            />
                        );
                    })}
                </g>
                {picking !== undefined && (
                    <g class="lm-picks">
                        {squares.filter((square) => isStandable(map, square)).map((square) => (
                            <rect
                                key={squareName(square)}
                                class={picking.selected === squareName(square) ? "lm-pick selected" : "lm-pick"}
                                x={X(square.column) + 1}
                                y={Y(square.row) + 1}
                                width={size - 2}
                                height={size - 2}
                                rx={4}
                                onClick={() => picking.onSelect(squareName(square))}
                            >
                                <title>{squareName(square)}</title>
                            </rect>
                        ))}
                    </g>
                )}
            </svg>
        </div>
    );
    return (
        <section class={bare ? "lm bare" : "lm"} {...(bare ? { "aria-label": `${t("Map")}: ${place}` } : { "aria-labelledby": "lm-title" })}>
            {!bare && <CardHead icon={iconPath("world")} title={<h3 id="lm-title">{t("Map")}</h3>} note={place}>{head}</CardHead>}
            {beside === undefined ? paper : (
                <div class="lm-split">
                    {beside}
                    {paper}
                </div>
            )}
            {!bare && <MapKey map={map} reach={reach.length > 0} self={selfName} marks={marks} areas={areas} />}
            {!bare && standing.length > 0 && (
                <ul ref={where} class="lm-where" aria-label={t("Who is where")}>
                    {/* The player's character first, the one measured from on top with more (D-480 (7)), then the companions, then the others, as the map lists them. */}
                    {standing.toSorted((first, second) => measuredFirst(first, second, selfName === undefined ? undefined : self) || roles.indexOf(first.role) - roles.indexOf(second.role)).map((one, index) => (
                        <li key={index} class={`lm-where-${one.role}${one.hostile === true ? " hostile" : ""}`}>
                            {one.role === "pc"
                                ? <span class="lm-where-name">{one.name}</span>
                                : (
                                    <SomeoneName name={one.stranger ? strangerLabel(one.name) : one.name} person={one}>
                                        <span class="lm-where-name">{one.stranger ? strangerLabel(one.name) : one.name}</span>
                                    </SomeoneName>
                                )}
                            <span class="lm-key-square">{one.square}</span>
                            {selfName !== undefined && one === self
                                ? <span class="lm-where-far">{t("from here")}</span>
                                : one.distance !== undefined
                                ? <span class="lm-where-far">{shownText(one.distance)}</span>
                                : self !== undefined && one !== self && (nextTo(one.at, self.at) || one.square === self.square) && (
                                    <span class="lm-where-far">{selfName === undefined ? t("next to you") : t("next to {name}", { name: selfName })}</span>
                                )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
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

/** The one the distances are from before anyone else, when named: a negative number puts the first before the second. */
function measuredFirst(first: object, second: object, from: object | undefined): number
{
    return from === undefined ? 0 : first === from ? -1 : second === from ? 1 : 0;
}

/** How much the map is scaled on the screen, from its drawn width to its shown one: the letters around it keep a readable size on a phone. */
function useScale(svg: { current: SVGSVGElement | null; }): number
{
    const [scale, setScale] = useState(1);

    useEffect(() => {
        const element = svg.current;

        if (element === null || typeof ResizeObserver === "undefined") {
            return;
        }

        const measure = (): void => setScale(element.getBoundingClientRect().width / (element.viewBox.baseVal?.width || 1));
        const observer = new ResizeObserver(measure);
        observer.observe(element);
        measure();
        return () => observer.disconnect();
    }, []);

    return scale;
}
