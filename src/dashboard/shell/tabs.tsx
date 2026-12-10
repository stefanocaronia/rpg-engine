// A section's tabs: the chosen one in the accent, in the address, which the arrows, Home and End move along; on a phone the row scrolls sideways. They are
// drawn first, over the notices (#pane-tabs): out of a phone in the head of the section's pane (D-654), which never scrolls; on a phone under the top, where
// they stay down the page. A tab chosen brings the page back to its start.
import { type ComponentChildren, type RefObject, render } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { type Section, sectionAddress } from "../address.ts";
import { useMedia } from "../parts/card.tsx";
import { Icon, type IconName } from "../parts/icons.tsx";
import { arrowStep } from "../text.ts";
import { scrolledTo, sectionScroller } from "./frame.ts";
import { tableSection } from "./table.tsx";

/** A tab: its key in the address, its name and its icon, what a screen reader says when its marks say more, and the marks after its name. */
export interface PageTab
{
    key: string;
    name: string;
    icon?: IconName;
    label?: string;
    marks?: ComponentChildren;
}

/** A section's tabs: their keys in order, the first one's address the section's own, and their names in the page's language; onChoose hears each choice. */
export function PageTabs({ section, tabs, chosen, label, onChoose }: { section: Section; tabs: PageTab[]; chosen: string; label: string; onChoose?: (key: string) => void; })
{
    const bar = useRef<HTMLDivElement>(null);
    const row = useRef<HTMLDivElement>(null);
    const head = usePaneHead();
    // On a phone the tabs but the chosen one show their icons alone, their names in their tips and for a screen reader.
    const phone = useMedia(tableSection);
    useSticking(bar, head);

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

    const tabsBar = (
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
                        data-tip={phone && tab.icon !== undefined && tab.key !== chosen ? tab.name : undefined}
                        onClick={() => choose(tab.key)}
                    >
                        {tab.icon !== undefined && <Icon name={tab.icon} />}
                        <span class={tab.icon === undefined ? "tab-name" : "tab-name iconed"}>{tab.name}</span>
                        {tab.marks}
                    </button>
                ))}
            </div>
        </div>
    );

    // Drawn in the pane's head, a tree of its own there, the section's every time it is drawn; taken out when the section goes. No context of the page
    // reaches that tree: what it draws reads none, and must not.
    useLayoutEffect(() => {
        if (head !== null) {
            render(tabsBar, head);
        }
    });

    useLayoutEffect(() => () => {
        if (head !== null) {
            render(null, head);
        }
    }, [head]);

    return head === null ? tabsBar : null;
}

/** The pane's head, where the frame has one (app.tsx), looked for again at each drawing, as the window goes to a phone's width and back. */
function usePaneHead(): HTMLElement | null
{
    const [head, setHead] = useState<HTMLElement | null>(null);

    useLayoutEffect(() => {
        const found = document.getElementById("pane-tabs");

        if (found !== head) {
            setHead(found);
        }
    });

    return head;
}

/**
 * Another tab of the page shown, or the same again: the page back to where its tabs first stick under the top, the start of what they show, when it is below
 * that, and never down to it; a page with no tabs back to its top.
 */
export function scrollToTabs(): void
{
    const bar = document.querySelector<HTMLElement>(".page-tabs-bar");
    const panel = bar?.nextElementSibling;
    const scroller = sectionScroller();

    // Drawn first, in the pane's head or on a phone under the top, the tabs never leave: the page goes back to its start.
    if (bar === null || bar === undefined || bar.closest("#pane-tabs") !== null) {
        scroller.scrollTo({ top: 0, behavior: "instant" });
        return;
    }

    if (bar.parentElement === null || !(panel instanceof HTMLElement)) {
        return;
    }

    // The panel is never stuck: where it starts, less the tabs where they stick and the room between them, is where they first stuck. A pane sticks them
    // from inside its own room at the top.
    const stuck = Number.parseFloat(getComputedStyle(bar).top) + (scroller === document.scrollingElement ? 0 : Number.parseFloat(getComputedStyle(scroller).paddingTop) || 0);
    const gap = Number.parseFloat(getComputedStyle(bar.parentElement).rowGap) || 0;
    const start = Math.round(scrolledTo(panel) - gap - bar.offsetHeight - stuck);

    if (scroller.scrollTop > start) {
        scroller.scrollTo({ top: start, behavior: "instant" });
    }
}

/**
 * On a phone the tabs stick under the top, as tall as it is drawn now, which they measure; what the page brings into view stops under them, as tall as they
 * are (--live-tabs-space), while they are shown. In the pane's head they cover nothing.
 */
function useSticking(bar: RefObject<HTMLDivElement | null>, head: HTMLElement | null): void
{
    useEffect(() => {
        const element = bar.current;
        const top = document.querySelector<HTMLElement>(".top");
        const root = document.documentElement;

        if (element === null || (head !== null && head.closest(".pane-head") !== null)) {
            return;
        }

        // What sticks: the place drawn first, or the tabs where they are.
        const sticking = head ?? element;

        const measure = (): void => {
            if (top !== null) {
                sticking.style.setProperty("--live-top-height", `${top.offsetHeight}px`);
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
    }, [head]);
}
