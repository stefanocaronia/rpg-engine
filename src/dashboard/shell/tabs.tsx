// A section's tabs under its head: the chosen one in the accent, in the address, which the arrows, Home and End move along; on a phone the row scrolls sideways.
// Down the page they stay under the top, and a tab chosen there brings the page back to where they first stuck.
import type { ComponentChildren, RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { type Section, sectionAddress } from "../address.ts";
import { arrowStep } from "../text.ts";

/** A tab: its key in the address, its name, what a screen reader says when its marks say more, and the marks after its name. */
export interface PageTab
{
    key: string;
    name: string;
    label?: string;
    marks?: ComponentChildren;
}

/** A section's tabs: their keys in order, the first one's address the section's own, and their names in the page's language; onChoose hears each choice. */
export function PageTabs({ section, tabs, chosen, label, onChoose }: { section: Section; tabs: PageTab[]; chosen: string; label: string; onChoose?: (key: string) => void; })
{
    const bar = useRef<HTMLDivElement>(null);
    const row = useRef<HTMLDivElement>(null);
    useSticking(bar);

    // Another tab changes the address, which brings the page back to the tabs (app.tsx); the tab shown, or one the address already says, here.
    const choose = (key: string): void => {
        const address = sectionAddress(section, key === tabs[0]?.key ? undefined : key);

        if (key === chosen || address === location.hash) {
            scrollToTabs();
        }

        onChoose?.(key);
        location.replace(address);
    };

    // The chosen tab brought into the row, the page itself never moved.
    useEffect(() => {
        const box = row.current;
        const tab = box?.querySelector<HTMLElement>(`[aria-selected="true"]`);

        if (box === null || tab === null || tab === undefined) {
            return;
        }

        const rowBox = box.getBoundingClientRect();
        const tabBox = tab.getBoundingClientRect();
        box.scrollLeft += Math.min(0, tabBox.left - rowBox.left) + Math.max(0, tabBox.right - rowBox.right);
    }, [chosen, tabs.length]);

    const move = (event: KeyboardEvent): void => {
        const at = tabs.findIndex((tab) => tab.key === chosen);
        const step = arrowStep(event.key, true);
        const next = event.key === "Home" ? tabs[0] : event.key === "End" ? tabs.at(-1) : step === 0 ? undefined : tabs[(at + step + tabs.length) % tabs.length];

        if (next !== undefined) {
            event.preventDefault();
            choose(next.key);
            row.current?.querySelector<HTMLElement>(`#${section}-tab-${next.key}`)?.focus();
        }
    };

    return (
        <div class="page-tabs-bar" ref={bar}>
            <div class="page-tabs" role="tablist" aria-label={label} ref={row} onKeyDown={move}>
                {tabs.map((tab) => (
                    <button
                        key={tab.key}
                        type="button"
                        role="tab"
                        id={`${section}-tab-${tab.key}`}
                        aria-label={tab.label}
                        aria-selected={tab.key === chosen}
                        aria-controls={tab.key === chosen ? `${section}-panel` : undefined}
                        tabIndex={tab.key === chosen ? 0 : -1}
                        onClick={() => choose(tab.key)}
                    >
                        {tab.name}
                        {tab.marks}
                    </button>
                ))}
            </div>
        </div>
    );
}

/**
 * Another tab of the page shown, or the same again: the page back to where its tabs first stick under the top, the start of what they show, when it is below
 * that, and never down to it; a page with no tabs back to its top.
 */
export function scrollToTabs(): void
{
    const bar = document.querySelector<HTMLElement>(".page-tabs-bar");
    const panel = bar?.nextElementSibling;

    if (bar === null || bar === undefined) {
        window.scrollTo({ top: 0, behavior: "instant" });
        return;
    }

    if (bar.parentElement === null || !(panel instanceof HTMLElement)) {
        return;
    }

    // The panel is never stuck: where it starts, less the tabs where they stick and the room between them, is where they first stuck.
    const stuck = Number.parseFloat(getComputedStyle(bar).top);
    const gap = Number.parseFloat(getComputedStyle(bar.parentElement).rowGap) || 0;
    const start = Math.round(window.scrollY + panel.getBoundingClientRect().top - gap - bar.offsetHeight - stuck);

    if (window.scrollY > start) {
        window.scrollTo({ top: start, behavior: "instant" });
    }
}

/**
 * The tabs stick under the top, as tall as it is drawn now, which they measure; what the page brings into view stops under them, as tall as they are
 * (--live-tabs-space), while they are shown.
 */
function useSticking(bar: RefObject<HTMLDivElement | null>): void
{
    useEffect(() => {
        const element = bar.current;
        const top = document.querySelector<HTMLElement>(".top");
        const root = document.documentElement;

        if (element === null) {
            return;
        }

        const measure = (): void => {
            if (top !== null) {
                element.style.setProperty("--live-top-height", `${top.offsetHeight}px`);
            }

            root.style.setProperty("--live-tabs-space", `${element.offsetHeight}px`);
        };

        const sizes = new ResizeObserver(measure);
        sizes.observe(element);

        if (top !== null) {
            sizes.observe(top);
        }

        return () => {
            sizes.disconnect();
            root.style.removeProperty("--live-tabs-space");
        };
    }, []);
}
