// The frame of the page out of a phone (D-654), as an app's: a bar on top, the sections in a bar at the side, which the player narrows to icons, the
// section in its pane and the column of the table in its own, each scrolling by itself, the window never. Here what the frame measures, with no drawing:
// how wide the column is beside the section and the side bar, where the player drags its edge, and what scrolls the section shown.
import { type Pref, useKeptText, usePref } from "./prefs.ts";

// The frame's widths, in pixels, here only (frameStyle gives them to the page's style): the side bar open at most, as wide as its longest name up to a long
// language's, and narrowed to its icons; the column's at 1280 pixels and at its widest until the player drags it, growing an eighth of the window past 1280;
// the least and most the player may drag it to, and a key's step; the least the section keeps beside them.
const frameWidths = { side: 220, rail: 59, column: 320, widestColumn: 400, leastColumn: 320, mostColumn: 480, columnStep: 24, section: 400 } as const;

// Whether the side bar is open, as the player left it on this screen.
const sideOpenPref: Pref = { key: "rpg-engine.side-open", on: true };

// Whether the side bar stands at the end of the way the page is written, past the column, rather than at its start: a left-handed player's choice.
const sideEndPref: Pref = { key: "rpg-engine.side-end", on: false };

// The column's width as the player dragged it, kept with the page's other preferences (D-605).
const columnWidthKey = "rpg-engine.column-width";

/** The frame's widths as the page's style reads them: the side bar's, open at most and narrowed, and the column's where it stands beside the section. */
export function frameStyle(column: number | undefined): Record<string, string>
{
    return {
        "--live-side-width": `${frameWidths.side}px`,
        "--live-rail-width": `${frameWidths.rail}px`,
        ...(column === undefined ? {} : { "--live-column-width": `${column}px` }),
    };
}

/** The column's width in a window this wide, until the player drags it. */
export function columnWidth(windowWidth: number): number
{
    return Math.round(Math.min(Math.max(frameWidths.column + (windowWidth - 1280) / 8, frameWidths.column), frameWidths.widestColumn));
}

/**
 * The least and most the column may be in a window, less the chat's panel and the side bar as the player keeps it, which never narrows by itself: its most
 * leaves the section its least; none where even the column's least does not fit, and then the section has the room.
 */
export function columnLimits(windowWidth: number, chat: number, sideOpen: boolean): { least: number; most: number; } | undefined
{
    const room = windowWidth - chat - (sideOpen ? frameWidths.side : frameWidths.rail) - frameWidths.section;
    return room < frameWidths.leastColumn ? undefined : { least: frameWidths.leastColumn, most: Math.min(frameWidths.mostColumn, room) };
}

/** The column's width beside the section: the width the player dragged it to, or the window's own, within its limits; none where it does not fit. */
export function columnShown(windowWidth: number, chat: number, sideOpen: boolean, wanted?: number): number | undefined
{
    const limits = columnLimits(windowWidth, chat, sideOpen);
    return limits === undefined ? undefined : Math.round(Math.min(Math.max(wanted ?? columnWidth(windowWidth), limits.least), limits.most));
}

/**
 * The width wanted as a pointer drags the column's inner edge to `x`: the column stands at the end of the way the page is written, on the window's right
 * from left to right, and its edge is its start.
 */
export function columnAtPointer(x: number, column: { left: number; right: number; }, direction: "ltr" | "rtl"): number
{
    return direction === "ltr" ? column.right - x : x - column.left;
}

/** The width wanted after a key on the column's edge: the arrows move the edge a step the way they point; Home is its least, End its most. */
export function columnAfterKey(key: string, width: number, direction: "ltr" | "rtl", limits: { least: number; most: number; }): number | undefined
{
    const grows = direction === "ltr" ? "ArrowLeft" : "ArrowRight";
    const shrinks = direction === "ltr" ? "ArrowRight" : "ArrowLeft";
    const wanted = key === grows ? width + frameWidths.columnStep : key === shrinks ? width - frameWidths.columnStep : key === "Home" ? limits.least : key === "End" ? limits.most : undefined;
    return wanted === undefined ? undefined : Math.min(Math.max(wanted, limits.least), limits.most);
}

/** The width the player dragged the column to, as the page keeps it, and what keeps another. */
export function useColumnWidth(): [number | undefined, (width: number) => void]
{
    const [kept, keep] = useKeptText(columnWidthKey);
    const width = Number(kept);
    return [kept === undefined || kept.trim() === "" || !Number.isFinite(width) ? undefined : width, (next) => keep(String(Math.round(next)))];
}

/** Whether the player keeps the side bar open, and what opens or narrows it. */
export function useSideOpen(): [boolean, (open: boolean) => void]
{
    return usePref(sideOpenPref);
}

/** Whether the player keeps the side bar at the window's end side, and what moves it. */
export function useSideEnd(): [boolean, (end: boolean) => void]
{
    return usePref(sideEndPref);
}

/** What scrolls the section shown: its pane in the frame, where the window never scrolls; the window itself on a phone and in the setup. */
export function sectionScroller(): HTMLElement
{
    return document.querySelector<HTMLElement>(".page.framed > .main-pane") ?? (document.scrollingElement as HTMLElement | null) ?? document.documentElement;
}

/** Where an element starts down the section's scroller: the scroll that brings it to the scroller's top. */
export function scrolledTo(element: Element): number
{
    const scroller = sectionScroller();
    const top = scroller === document.scrollingElement ? 0 : scroller.getBoundingClientRect().top;
    return element.getBoundingClientRect().top - top + scroller.scrollTop;
}
