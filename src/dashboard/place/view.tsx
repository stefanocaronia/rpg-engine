// The map of the place where the party is (GRD-6, D-323, D-325), in ink and washes on light paper in both themes: walls hatched in bundles with a
// shade along them, the floor's outline rounded where it meets rock, the ground by the place's look and its kinds, the things of the legend drawn by kind, by
// square or by piece, doors and where squares lead, the squares' names; who stands where as coins, the one acting raised off the paper, a foe the master marked glowing (D-415); then the key, and who
// is where in words, the map's twin; what packages mark on it, rings and areas (place/marks.tsx), named in its key.
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useId, useMemo, useRef, useState } from "preact/hooks";
import { someoneStart, usePlayerActs } from "../acts/names.tsx";
import { useSideShades } from "../chat/shades.ts";
import type { ShownGrid } from "../data.ts";
import { WidgetsContext } from "../packages/widgets.tsx";
import { CardHead } from "../parts/card.tsx";
import { iconPath } from "../parts/icons.tsx";
import { strangerLabel } from "../parts/labels.ts";
import { personState } from "../parts/status.tsx";
import { t } from "../text.ts";
import { Floor, PaperDefs, Reach, Walls } from "./floor.tsx";
import { featureName, MapKey } from "./key.tsx";
import { layPlace } from "./laying.ts";
import { columnName, isStandable, kindAt, squareName, squareOf } from "./map.ts";
import { MarkAreas, MarkRings, usePlaceMarks } from "./marks.tsx";
import { Door, Exit, size } from "./paper.tsx";
import { standingOf, Token } from "./tokens.tsx";
import { WhoIsWhere } from "./where.tsx";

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
    const id = useId();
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
    const laid = useMemo(() => layPlace(map, selfName), [map, selfName]);
    const { X, Y, width, height, top, left, squares, standing, self, middle } = laid;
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
                <PaperDefs map={map} laid={laid} id={id} />
                <rect class="lm-paper" width={width} height={height} />
                <Walls map={map} laid={laid} />
                {laid.fades
                    ? (
                        <g mask={`url(#lm-fade-${id})`}>
                            <Floor map={map} laid={laid} id={id} />
                        </g>
                    )
                    : <Floor map={map} laid={laid} id={id} />}
                {areas.length > 0 && <MarkAreas areas={areas} map={map} X={X} Y={Y} id={id} />}
                {laid.reach.length > 0 && <Reach map={map} laid={laid} id={id} />}
                <path class="lm-outline" d={laid.outline} filter="url(#lm-ink)" />
                {squares.filter((square) => ["door", "open-door", "secret-door"].includes(kindAt(map, square))).map((square) => (
                    <Door key={squareName(square)} kind={kindAt(map, square)} name={featureName(laid.featureAt(square) ?? { name: "door", kind: "door" })} square={square} map={map} x={X(square.column)} y={Y(square.row)} />
                ))}
                {map.exits.map((exit, index) => {
                    const square = squareOf(exit.square);
                    return square === undefined ? null : <Exit key={exit.square} side={laid.sides[index]} to={exit.to} x={X(square.column) + size / 2} y={Y(square.row) + size / 2} letters={Math.max(13, 12 / scale)} />;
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
                                clip={`${id}-${index}`}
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
            {!bare && <MapKey map={map} reach={laid.reach.length > 0} self={selfName} marks={marks} areas={areas} />}
            {!bare && standing.length > 0 && <WhoIsWhere list={where} standing={standing} self={self} several={selfName !== undefined} />}
        </section>
    );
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
