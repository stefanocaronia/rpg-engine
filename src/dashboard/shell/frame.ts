// The frame of the page out of a phone (D-654), as an app's: a bar on top, the sections in a bar at the side, which the player narrows to icons, the
// section in its pane and the column of the table in its own, each scrolling by itself, the window never. Here what the frame measures, with no drawing:
// whether the column and the open side bar fit beside the section, and what scrolls the section shown.
import { usePref } from "./prefs.ts";

// The frame's widths, in pixels, here only (frameStyle gives them to the page's style): the side bar open at most, as wide as its longest name up to a long
// language's, and narrowed to its icons; the column's at 1280 pixels and at its widest, growing an eighth of the window past 1280; the least the section
// keeps beside them.
const frameWidths = { side: 220, rail: 64, column: 320, widestColumn: 400, section: 400 } as const;

// Whether the side bar is open, as the player left it on this screen.
const sideOpenPref = { key: "rpg-engine.side-open", on: true };

/** The frame's widths as the page's style reads them: the side bar's, open at most and narrowed, and the column's where it stands beside the section. */
export function frameStyle(windowWidth: number, column: boolean): Record<string, string>
{
    return {
        "--live-side-width": `${frameWidths.side}px`,
        "--live-rail-width": `${frameWidths.rail}px`,
        ...(column ? { "--live-column-width": `${columnWidth(windowWidth)}px` } : {}),
    };
}

/** The column's width in a window this wide. */
export function columnWidth(windowWidth: number): number
{
    return Math.round(Math.min(Math.max(frameWidths.column + (windowWidth - 1280) / 8, frameWidths.column), frameWidths.widestColumn));
}

/**
 * What fits beside the section in a window, less the chat's panel: the column, where the player wants it there, while the section keeps its least beside it
 * and the side bar's icons; the side bar open, while the section keeps its least beside it and the column when it stands there. The column stays as long
 * as it fits: the side bar narrows first.
 */
export function frameFit(windowWidth: number, chat: number, column = true): { column: boolean; sideOpen: boolean; }
{
    const room = windowWidth - chat;
    const beside = column && room - frameWidths.rail - columnWidth(windowWidth) >= frameWidths.section;
    const sideOpen = room - frameWidths.side - (beside ? columnWidth(windowWidth) : 0) >= frameWidths.section;
    return { column: beside, sideOpen };
}

/** Whether the player keeps the side bar open, and what opens or narrows it. */
export function useSideOpen(): [boolean, (open: boolean) => void]
{
    return usePref(sideOpenPref);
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
