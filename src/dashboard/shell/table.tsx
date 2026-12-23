// The table, beside the page out of a phone: what changes while the game goes on, in a pane of its own that scrolls by itself (D-654). The order of the turns
// while a fight is open, the quests the player follows, and the rolls, up to twelve before their list scrolls inside; each card closes to its header. A
// handle on its edge hides it, or shows it again, as the browser remembers; the edge itself, dragged, makes it wider or narrower; where it has no room, it
// stands under the page by itself. On a phone it is a section, with the dice.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { Icon } from "../parts/icons.tsx";
import { pageDirection, t } from "../text.ts";
import { columnAfterKey, columnAtPointer } from "./frame.ts";
import type { Layout } from "./layout.ts";
import { PageHead } from "./pages.tsx";

// How many rolls the list shows before it scrolls inside. Where the browser remembers that the player hid the table, as when it went under the page.
const mostRolls = 12;

const hiddenKey = "rpg-engine.rolls-away";
// What stops the column's closing, while it closes.
let stopFolding: (() => void) | undefined;

/** Where the table is a section of its own, its tab in the bar at the window's foot: a phone's width, as in the style sheet; the dice's button stays in it. */
export const tableSection = "(max-width: 600px)";

/** The column with its handle, which hides it or shows it again; the handle stays at the window's edge while it is hidden. */
export function TableColumn({ column, children }: { column: NonNullable<Layout["column"]>; children: ComponentChildren; })
{
    // Whether the player has just put the table beside the page, which slides it in; at the first reading it is simply there.
    const [entering, setEntering] = useState(false);
    // The column closing: its handle says it hidden at once, and pressed again opens it back.
    const [closing, setClosing] = useState(false);

    const show = (shown: boolean): void => {
        setEntering(shown);
        setClosing(!shown);

        if (shown) {
            unfoldTable();
            column.setHidden(false);
        } else {
            foldTable(() => {
                setClosing(false);
                column.setHidden(true);
            });
        }
    };

    return (
        <div class="column-frame">
            <ColumnHandle shown={!column.hidden && !closing} onShow={show} />
            {!column.hidden && <PlayTable entering={entering}>{children}</PlayTable>}
            {!column.hidden && !closing && <ColumnEdge width={column.width} limits={column.limits} onWidth={column.setWidth} />}
        </div>
    );
}

/** The table as a section of its own, on a phone: its head, then its cards one under the other, the dice's button over their foot. */
export function TableSection({ children }: { children: ComponentChildren; })
{
    return (
        <section class="page-stack table-section" aria-labelledby="table-title">
            <PageHead section="table" id="table-title" />
            {children}
        </section>
    );
}

/** Whether the player hid the column by its handle, as this browser remembers it, and how to change it. */
export function useColumnHidden(): [boolean, (hidden: boolean) => void]
{
    const [hidden, setHidden] = useState(readHidden);
    return [
        hidden,
        (now) => {
            setHidden(now);
            writeHidden(now);
        },
    ];
}

/** The table; `entering` when the player opened it, which opens from its edge (frame.css). */
function PlayTable({ children, entering = false }: { children: ComponentChildren; entering?: boolean; })
{
    const [track, setTrack] = useState<HTMLElement | null>(null);
    useListRoom(track);
    return (
        <aside class={entering ? "table-pane opening" : "table-pane"} id="play-table" ref={setTrack} aria-label={t("Column beside the page")}>
            <div class="table-cards">{children}</div>
        </aside>
    );
}

/**
 * The column's handle (D-654): on its inner edge, over the room the section keeps at its side, so that it takes none; at the section's edge while the column
 * is hidden. Pressed while it is shown.
 */
function ColumnHandle({ shown, onShow }: { shown: boolean; onShow(show: boolean): void; })
{
    const name = t("Turns, quests and rolls");
    return (
        <button type="button" class="column-handle tip-left" aria-pressed={shown} aria-controls={shown ? "play-table" : undefined} aria-label={name} data-tip={name} onClick={() => onShow(!shown)}>
            <Icon name="fold" />
        </button>
    );
}

/**
 * The column's inner edge, as the chat's panel's (chat/panel.tsx): dragged, or moved by the arrows, Home and End, it makes the column wider or narrower within
 * its limits, the page drawing only the column's width until the pointer lets go; under the handle, which keeps its own clicks.
 */
function ColumnEdge({ width, limits, onWidth }: { width: number; limits: { least: number; most: number; }; onWidth(width: number): void; })
{
    const edge = useRef<HTMLDivElement>(null);
    const [dragging, setDragging] = useState(false);

    const drag = (event: PointerEvent): number | undefined => {
        const box = document.getElementById("play-table")?.getBoundingClientRect();

        if (box === undefined) {
            return undefined;
        }

        const next = Math.round(Math.min(Math.max(columnAtPointer(event.clientX, box, pageDirection()), limits.least), limits.most));
        edge.current?.closest<HTMLElement>(".page")?.style.setProperty("--live-column-width", `${next}px`);
        return next;
    };

    return (
        <div
            ref={edge}
            class={dragging ? "column-edge dragging" : "column-edge"}
            role="separator"
            aria-orientation="vertical"
            aria-label={t("Width of the column")}
            aria-valuenow={width}
            aria-valuemin={limits.least}
            aria-valuemax={limits.most}
            tabIndex={0}
            onKeyDown={(event) => {
                const next = columnAfterKey(event.key, width, pageDirection(), limits);

                if (next !== undefined) {
                    event.preventDefault();
                    onWidth(next);
                }
            }}
            onPointerDown={(event) => {
                event.preventDefault();
                event.currentTarget.setPointerCapture(event.pointerId);
                setDragging(true);
            }}
            onPointerMove={(event) => dragging && drag(event)}
            onPointerUp={(event) => {
                if (dragging) {
                    setDragging(false);
                    onWidth(drag(event) ?? width);
                }
            }}
            onPointerCancel={() => {
                setDragging(false);
                edge.current?.closest<HTMLElement>(".page")?.style.setProperty("--live-column-width", `${width}px`);
            }}
        />
    );
}

/** The table closes toward its edge, its handle with it, then `folded` takes it away; at once where it is not there, or with reduced motion. */
function foldTable(folded: () => void): void
{
    const track = document.querySelector<HTMLElement>("#play-table");

    if (track === null || !matchMedia("(prefers-reduced-motion: no-preference)").matches) {
        folded();
        return;
    }

    const listening = new AbortController();

    const end = (): void => {
        clearTimeout(timer);
        listening.abort();
        stopFolding = undefined;
        folded();
    };

    track.addEventListener("transitionend", (event) => event.target === track && end(), { signal: listening.signal });
    // A transition the browser skips never ends: the longest it may take.
    const timer = setTimeout(end, 600);

    // Opened again before it closed, it stays: nothing waits for its end.
    stopFolding = () => {
        clearTimeout(timer);
        listening.abort();
        stopFolding = undefined;
        delete track.dataset.closing;
    };

    // An attribute, not a class: the page draws the class again at each render, which would take it away before the column closed.
    track.dataset.closing = "";
}

/** The table opened again while it closes: it goes back to its width from where it is. */
function unfoldTable(): void
{
    stopFolding?.();
}

/**
 * The rolls' list grows with its rolls up to twelve, as tall as the first one that has opened draws, then scrolls inside: measured only when the table or
 * the window changes size, never as it scrolls.
 */
function useListRoom(track: HTMLElement | null): void
{
    useEffect(() => {
        if (track === null) {
            return;
        }

        let asked = 0;

        const measure = (): void => {
            asked = 0;
            // A new roll opens its place from nothing: measured then, a pixel high, it would leave the list room for one (playtest 19). The first row that has
            // opened gives the measure; while none has, the list keeps the room it had.
            const rows = track.querySelector<HTMLElement>(".roll-list");
            const first = [...(rows?.children ?? [])].find((row) => row.getAnimations().every((animation) => animation.playState !== "running"));

            if (rows !== null && first instanceof HTMLElement) {
                const gap = Number.parseFloat(getComputedStyle(rows).rowGap) || 0;
                track.style.setProperty("--live-list-room", `${Math.ceil(mostRolls * first.offsetHeight + (mostRolls - 1) * gap)}px`);
            }
        };

        const update = (): void => {
            asked ||= requestAnimationFrame(measure);
        };

        // The cards change height as they open and close, fighters come and go and rolls come in; the window changes size.
        const sizes = new ResizeObserver(update);
        const cards = track.querySelector(".table-cards");

        if (cards !== null) {
            sizes.observe(cards);
        }

        window.addEventListener("resize", update);
        track.addEventListener("animationend", update);
        update();

        return () => {
            cancelAnimationFrame(asked);
            sizes.disconnect();
            window.removeEventListener("resize", update);
            track.removeEventListener("animationend", update);
            track.style.removeProperty("--live-list-room");
        };
    }, [track]);
}

// The word kept, "away", is the one of when a switch hid the table: a browser that hid it finds it hidden.
function readHidden(): boolean
{
    try {
        return localStorage.getItem(hiddenKey) === "away";
    } catch {
        return false;
    }
}

function writeHidden(hidden: boolean): void
{
    try {
        localStorage.setItem(hiddenKey, hidden ? "away" : "beside");
    } catch {
        // The page forgets it at the next reload.
    }
}
