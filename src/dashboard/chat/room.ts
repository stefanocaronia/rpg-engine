// How tall the open chat is in its place: what the window, the bar of the sections and a phone's keyboard leave it.
import { useLayoutEffect } from "preact/hooks";
import { sectionScroller } from "../shell/frame.ts";
import { tableSection } from "../shell/table.tsx";
import type { ChatPlace } from "./chat.ts";

// The least room the open chat takes, however little the window leaves it, and while the player writes in it over a phone's keyboard; the room it leaves
// under itself.
const leastRoom = 320;

const leastTyping = 120;

const footRoom = 16;

/**
 * The open chat as tall as the window leaves it, from where it starts to the window's foot, or to the bar of the sections on a phone: its messages scroll
 * inside it, and the player's words stay in sight. Under the setup's questions, far down the page, as tall as the window with its title, for the player
 * who scrolls to it. Measured when the window or what stands over it changes, never as the page scrolls. On a phone, while the player writes in it, the bar
 * steps aside and the chat takes the whole window over the keyboard, the page scrolled up to its top; then the page goes back where it was.
 */
export function useRoom(root: { current: HTMLElement | null; }, open: boolean, place: ChatPlace): void
{
    useLayoutEffect(() => {
        const box = root.current?.querySelector<HTMLElement>(".chat-box") ?? null;

        if (box === null || !open) {
            return;
        }

        let asked = 0;
        // Where the page stood before the player started writing, to go back there, and whether the chat took the window for it.
        let before: number | undefined;
        let typed = false;
        // In its section on a phone the chat is the window's own, down to the bar or the keyboard.
        const flush = (): boolean => place === "section" && matchMedia(tableSection).matches;

        const measure = (): void => {
            asked = 0;
            // The bar of the sections, where it stands at the window's foot; stepped aside, on a phone, for the keyboard of a field the player writes in.
            const bar = document.querySelector<HTMLElement>(".main-nav");
            const barShown = bar !== null && bar.getClientRects().length > 0 && getComputedStyle(bar).position === "fixed";
            const typing = place === "section" && bar !== null && !barShown && box.contains(document.activeElement);
            const foot = Math.min(barShown ? bar.getBoundingClientRect().top : window.innerHeight, keyboardTop());
            // Where the box starts in the page, how far under its own title, and what the page keeps clear at its foot for a field that takes the focus.
            const top = box.getBoundingClientRect().top + sectionScroller().scrollTop;
            const title = box.getBoundingClientRect().top - (root.current?.getBoundingClientRect().top ?? 0);
            const clear = Number.parseFloat(getComputedStyle(document.documentElement).scrollPaddingBottom) || 0;
            // Writing, the chat starts right under the page's top, which stays over the page.
            const under = document.querySelector(".top")?.getBoundingClientRect().bottom ?? 0;
            box.style.setProperty("--live-chat-room", `${chatRoom(place, { foot, top: typing ? under : top, title, clear, typing, flush: flush() })}px`);

            if (typing) {
                typed = true;
                sectionScroller().scrollTo({ top: top - under, behavior: "instant" });
            } else {
                if (typed && before !== undefined) {
                    sectionScroller().scrollTo({ top: before, behavior: "instant" });
                }

                typed = false;
                before = undefined;
            }
        };

        const update = (): void => {
            asked ||= requestAnimationFrame(measure);
        };

        // What stands over the chat comes and goes: the master's question, a notice, the top as it is measured.
        const sizes = new ResizeObserver(update);
        sizes.observe(document.body);

        // In its section on a phone the page is as tall as the window whatever it holds, and the body keeps its size: there each part of the page is
        // watched, as it comes, goes and changes size.
        const page = root.current?.closest(".page") ?? null;

        const phoneUpdate = (): void => {
            if (flush()) {
                update();
            }
        };

        const parts = new ResizeObserver(phoneUpdate);

        const coming = new MutationObserver(() => {
            [...(page?.children ?? [])].forEach((part) => parts.observe(part));
            phoneUpdate();
        });

        if (page !== null) {
            [...page.children].forEach((part) => parts.observe(part));
            coming.observe(page, { childList: true });
        }

        window.addEventListener("resize", update);
        window.visualViewport?.addEventListener("resize", update);

        // A field that takes or leaves the focus moves the bar aside or back; where the page stood is taken as the focus comes, before anything scrolls.
        const focused = (event: FocusEvent): void => {
            if (before === undefined && event.target instanceof Node && box.contains(event.target)) {
                before = sectionScroller().scrollTop;
            }

            update();
        };

        document.addEventListener("focusin", focused);
        document.addEventListener("focusout", update);
        measure();

        return () => {
            cancelAnimationFrame(asked);
            sizes.disconnect();
            parts.disconnect();
            coming.disconnect();
            window.removeEventListener("resize", update);
            window.visualViewport?.removeEventListener("resize", update);
            document.removeEventListener("focusin", focused);
            document.removeEventListener("focusout", update);
            box.style.removeProperty("--live-chat-room");
        };
    }, [open, place]);
}

/**
 * Where a phone's keyboard starts, in the window: the foot of what the window shows, which a keyboard laid over the page shortens, as Safari's does; past the
 * window's foot where nothing covers it, or the page is zoomed in, which shortens it too.
 */
function keyboardTop(): number
{
    const seen = window.visualViewport;
    return seen === null || seen.scale > 1.01 ? window.innerHeight : seen.height;
}

/**
 * How tall the open chat is, in pixels: from where it starts in the page to the window's foot, or to the bar of the sections where one stands there, less
 * the room under it. Under the setup's questions it starts wherever they end: the window's height, less its own title and what the page keeps clear at
 * its foot on a phone, where a field that takes the focus is scrolled over the dice's button, so that the chat stands whole over it and stays put. While the
 * player writes in it on a phone (`typing`), the whole window over the keyboard from under the page's top (`top` then), the page scrolled to the chat's top.
 * In its section on a phone it is the window's own (`flush`): down to the bar of the sections, or to the keyboard, with no room under it.
 * Never less than the least, however little the window leaves.
 */
export function chatRoom(place: ChatPlace, measures: { foot: number; top: number; title: number; clear: number; typing?: boolean; flush?: boolean; }): number
{
    const under = measures.flush === true ? 0 : footRoom;

    if (measures.typing === true) {
        return Math.max(leastTyping, Math.floor(measures.foot - measures.top - under));
    }

    const top = place === "under" ? measures.title + footRoom + measures.clear : measures.top;
    return Math.max(leastRoom, Math.floor(measures.foot - top - under));
}
