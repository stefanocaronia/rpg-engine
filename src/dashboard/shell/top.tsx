// The page's top (D-276, D-333, D-654). Out of a phone a bar in two lines beside the side bar, which holds the robot (MasterHome): the campaign's name in
// the book's face with its system; where the party is, the game's time and day and the extensions' chips (PlaceStrip). On a phone the robot and the
// name larger, the game's time under it and the menu (D-309), drawn together down the page (D-295); the sections in a bar at the window's foot (sidebar.tsx).
// The robot shows the master's mood, a moment's face, and sleeps while the chat is away (D-305).
import { type ComponentChildren, Fragment, type RefObject } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import { homeSection, type menuPages, packagePages, type Section, sectionAddress, sectionLabel, shownMenuPages } from "../address.ts";
import type { CalendarDay, Moment, Mood } from "../data.ts";
import { writing } from "../kind.ts";
import { type NavPage, ownKey } from "../packages/page-code.tsx";
import { Drawn, WidgetChips } from "../packages/widgets.tsx";
import { useMedia } from "../parts/card.tsx";
import { calendarDayLabel, gameDateLabel, hourLabel, realDay } from "../parts/game-words.ts";
import { Icon } from "../parts/icons.tsx";
import { PhoneSheet } from "../parts/phone-sheet.tsx";
import { listText, t } from "../text.ts";
import { sectionScroller } from "./frame.ts";
import { Master } from "./master.tsx";
import { tableSection } from "./table.tsx";
import { useTheme } from "./theme-switch.tsx";

/** What the top says: the campaign, the product, the system's name, the game's time, and whether the game is live; the master's mood and moment. */
interface TopOf
{
    campaign?: string;
    product: string;
    system?: string;
    now?: string;
    /** The day of the game's calendar, when the campaign has one (TIM-8). */
    calendar?: CalendarDay;
    /** The game runs in real time: the player's own clock is shown, which goes on by itself (TIM-9). */
    real?: true | undefined;
    mood?: Mood;
    moment?: Moment;
    /** The chat is away: the robot sleeps. */
    asleep?: boolean;
    /** The section the page shows. */
    section: Section;
    /** The packages' pages that are no tabs, in the phone's menu (D-512), and the one shown, as package/name. */
    ownPages?: NavPage[];
    ownShown?: string | undefined;
    /** The updates of what is installed, in words: a dot on the phone's menu and on its Packages. */
    packages?: string | undefined;
    /** Where the party is, from the largest place that holds it to its own (D-333), out of a phone. */
    path?: string[] | undefined;
    /** The robot's face when it or the campaign's name leads back home, and what leads there (useHome). */
    poke?: Moment | undefined;
    onHome(): void;
}

/** The way back home of the robot and of the campaign's name, and the face the robot makes as either is clicked. */
export function useHome(): [Moment | undefined, () => void]
{
    const [poke, setPoke] = useState<Moment>();
    return [
        poke,
        () => {
            sectionScroller().scrollTo({ top: 0, behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
            setPoke({ id: String(Date.now()), mood: pokedMoods[Date.now() % pokedMoods.length] ?? "happy" });
        },
    ];
}

export function Top(top: TopOf)
{
    const phone = useMedia(tableSection);
    const poke = top.poke;
    const home = top.onHome;
    const title = top.campaign ?? top.product;
    const name = (
        // The way of the name on the link, which cuts it, so that a Latin name in Arabic loses its end, not its start; on the title, for its side.
        <h1 dir="auto">
            <a class="title-home" dir="auto" href={sectionAddress(homeSection())} title={title} onClick={home}>{title}</a>
        </h1>
    );
    return phone ? <PhoneTop top={top} poke={poke} onHome={home} name={name} /> : (
        <header class={top.path === undefined && top.now === undefined ? "top top-bar bare" : "top top-bar"}>
            <div class="top-line">
                <div class="titles">{name}</div>
                {top.campaign !== undefined && top.system !== undefined && (
                    <span class="top-system">
                        <Icon name="dice" />
                        {top.system}
                    </span>
                )}
            </div>
            <div class="place-strip">
                {top.path !== undefined && <PlacePath path={top.path} />}
                <div class="top-world">
                    {top.now !== undefined && (top.real === true && top.calendar !== undefined
                        ? <RealTime calendar={top.calendar} />
                        : <GameTime time={gameDateLabel(top.now)} day={top.calendar} />)}
                    <StatusChips />
                </div>
            </div>
        </header>
    );
}

/** The game's time, and its day of the calendar when it has one. */
function GameTime({ time, day }: { time: string; day?: CalendarDay | undefined; })
{
    return (
        <>
            <span class="top-time">
                <Icon name="clock" />
                {time}
            </span>
            {day !== undefined && (
                <span class="top-time top-day">
                    <Icon name="calendar" />
                    {calendarDayLabel(day)}
                </span>
            )}
        </>
    );
}

/** The player's own clock, in a game that runs in real time (TIM-9): the hour and the day alone, never how many days the game has lasted, moving with no reading of the game. */
function RealTime({ calendar }: { calendar: CalendarDay; })
{
    const [now, setNow] = useState(() => new Date());

    useEffect(() => {
        const ticking = window.setInterval(() => setNow((shown) => (hourLabel(shown) === hourLabel(new Date()) ? shown : new Date())), 1000);
        return () => window.clearInterval(ticking);
    }, []);

    return <GameTime time={hourLabel(now)} day={realDay(now, calendar)} />;
}

/** On a phone: the robot and the campaign's name, the menu beside them, small and the same all down the page. */
function PhoneTop({ top, poke, onHome, name }: { top: TopOf; poke?: Moment | undefined; onHome(): void; name: ComponentChildren; })
{
    const room = useRef<HTMLDivElement>(null);
    const header = useRef<HTMLElement>(null);
    useTopRoom(room, header);
    return (
        <>
            <div ref={room} class="top-room" />
            <header ref={header} class="top compact">
                <MasterHome top={top} poke={poke} onHome={onHome} />
                <div class="titles">
                    {name}
                </div>
                <Menu current={top.section} ownMenu={(top.ownPages ?? []).filter((page) => page.nav === "menu")} ownShown={top.ownShown} updates={top.packages} />
            </header>
        </>
    );
}

/**
 * Where the party is (D-333), in the bar's second line, the game's time and weather after it: from the largest place that holds it, each leading to its page
 * in the World, to its own, which leads to the Scene (D-309); where the line is short the places between give way first, cut short, their names in their
 * tips, the first and the last staying.
 */
function PlacePath({ path }: { path: string[]; })
{
    return (
        <nav class="top-path" aria-label={t("Where the party is")}>
            <Icon name="place" />
            <ol>
                {path.map((name, index) => (
                    <li key={index} dir="auto" data-tip={index > 0 && index < path.length - 1 ? name : undefined}>
                        <a href={index === path.length - 1 ? sectionAddress("scene") : sectionAddress("world", "lore", name)}>{name}</a>
                    </li>
                ))}
            </ol>
        </nav>
    );
}

/** The packages' pages as links of a menu, each its icon and title. */
function OwnPageLinks({ pages, ownShown, onPick }: { pages: NavPage[]; ownShown?: string | undefined; onPick(): void; })
{
    return (
        <>
            {pages.map((page) => (
                <a key={ownKey(page)} href={sectionAddress(packagePages, page.package, page.name)} aria-current={ownKey(page) === ownShown ? "page" : undefined} dir="auto" onClick={onPick}>
                    {page.icon === undefined ? <Icon name="packages" /> : <Drawn path={page.icon} kind="icon" />}
                    {page.title}
                </a>
            ))}
        </>
    );
}

/** The top's room in the page's flow as tall as the top, which stays on top out of it. */
function useTopRoom(room: RefObject<HTMLDivElement | null>, header: RefObject<HTMLElement | null>): void
{
    useEffect(() => {
        const holder = room.current;
        const element = header.current;

        if (holder === null || element === null) {
            return;
        }

        const sizes = new ResizeObserver(() => {
            holder.style.height = `${element.offsetHeight}px`;
        });
        sizes.observe(element);
        return () => sizes.disconnect();
    }, []);
}

/**
 * The phone's menu (D-309, D-333): the pages that are no sections, the packages' pages that are no tabs after Packages (D-512), and the theme, which has no
 * switch of its own there; a sheet from the window's foot, in the thumb's reach. A dot on it and on Packages while something installed has an update.
 */
function Menu({ current, ownMenu, ownShown, updates }: { current: Section; ownMenu: NavPage[]; ownShown?: string | undefined; updates?: string | undefined; })
{
    const [open, setOpen] = useState(false);
    const [theme, flip] = useTheme();
    const pages: readonly (typeof menuPages)[number][] = shownMenuPages();
    const names = listText(pages.map(sectionLabel));
    const updating = updates !== undefined && pages.includes("packages");
    const menuName = updating ? `${t("Menu: {pages}", { pages: names })}, ${updates}` : t("Menu: {pages}", { pages: names });
    return (
        <div class="menu">
            <button
                type="button"
                class="icon-button tonal menu-button tip-left"
                aria-label={menuName}
                data-tip={menuName}
                aria-expanded={open}
                onClick={() => setOpen(!open)}
            >
                <span class="section-mark">
                    <Icon name="menu" />
                    {updating && <span class="news-dot" aria-hidden="true" />}
                </span>
            </button>
            {open && (
                <PhoneSheet title={t("Menu")} kind="menu-sheet" onClose={() => setOpen(false)}>
                    <div class="menu-pop">
                        {pages.map((page) => (
                            <Fragment key={page}>
                                <a
                                    href={sectionAddress(page)}
                                    aria-current={page === current ? "page" : undefined}
                                    aria-label={page === "packages" && updating ? `${sectionLabel(page)}, ${updates}` : undefined}
                                    onClick={() => setOpen(false)}
                                >
                                    <span class="section-mark">
                                        <Icon name={page} />
                                        {page === "packages" && updating && <span class="news-dot" aria-hidden="true" />}
                                    </span>
                                    {sectionLabel(page)}
                                </a>
                                {page === "packages" && ownMenu.length > 0 && (
                                    <div class="menu-sub">
                                        <OwnPageLinks pages={ownMenu} ownShown={ownShown} onPick={() => setOpen(false)} />
                                    </div>
                                )}
                            </Fragment>
                        ))}
                        <button type="button" class="menu-theme" onClick={flip}>
                            <Icon name={theme.next === "dark" ? "moon" : "sun"} />
                            {theme.name}
                        </button>
                    </div>
                </PhoneSheet>
            )}
        </div>
    );
}

/** In the setup, which has no sections (D-379): every extension's chip and the switch of the theme, small at the top right; `live` waits for the plug's chip. */
export function SetupCorner()
{
    const [theme, flip] = useTheme();
    return (
        <div class="setup-corner">
            <StatusChips />
            <button type="button" class="icon-button tonal tip-left" aria-label={theme.name} data-tip={theme.name} onClick={flip}>
                <Icon name={theme.next === "dark" ? "moon" : "sun"} />
            </button>
        </div>
    );
}

// The faces the robot makes when it is clicked.
const pokedMoods: Mood[] = ["happy", "surprised", "mischievous", "delighted"];

/** The robot, which leads back to the party at the top of the page, or to the adventure where the campaign is for writing, as the campaign's name does, and makes a face as it does. */
export function MasterHome({ top, poke, onHome }: { top: Pick<TopOf, "mood" | "moment" | "asleep">; poke?: Moment | undefined; onHome(): void; })
{
    return (
        <a class="master-home" href={sectionAddress(homeSection())} aria-label={writing() ? t("Back to the adventure") : t("Back to the party")} onClick={onHome}>
            <Master mood={top.mood} moment={top.moment} poke={poke} asleep={top.asleep} />
        </a>
    );
}

/**
 * The extensions' chips (D-502), those of the row of the world and those of the top, both in the bar and in the setup's corner; where the line is short
 * the first ones go.
 */
function StatusChips()
{
    const row = useRef<HTMLDivElement>(null);
    useWrapped(row);
    // Whether the game is live, a plug in its socket or out of it, is not drawn: at the table the page and the chat run in one process, and a table that is
    // missing is told by the notice «Not connected… Reopen the campaign» (app.tsx). Kept here, to take back if it is needed (Stefano Caronia, 26 Nov).
    // const said = live ? t("live") : t("waiting for the game");
    // <span class={live ? "status-chip live on tip-below" : "status-chip live tip-below"} role="img" aria-label={said} data-tip={said}>
    //     <Icon name={live ? "plugged" : "unplugged"} />
    // </span>
    return (
        <div ref={row} class="status-chips">
            <WidgetChips where="top" />
            <WidgetChips where="row" />
        </div>
    );
}

/**
 * The chips a short row puts on its second line, or past its start, which are never seen, marked so: unseen, still read by a screen reader. The row does not clip, so that a chip's
 * tooltip shows under it (D-502).
 */
function useWrapped(row: RefObject<HTMLElement | null>): void
{
    useLayoutEffect(() => {
        const element = row.current;

        if (element === null) {
            return;
        }

        const mark = (): void => {
            const chips = [...element.children] as HTMLElement[];
            const first = chips[0]?.offsetTop ?? 0;
            // One alone wider than the row stays on its first line, past the row's start: it is out too.
            const row = element.getBoundingClientRect();

            const out = (chip: HTMLElement): boolean => {
                const box = chip.getBoundingClientRect();
                return chip.offsetTop > first || box.left < row.left - 1 || box.right > row.right + 1;
            };

            chips.forEach((chip) => chip.classList.toggle("wrapped", out(chip)));
        };

        const sizes = new ResizeObserver(mark);
        const added = new MutationObserver(() => {
            [...element.children].forEach((chip) => sizes.observe(chip));
            mark();
        });
        sizes.observe(element);
        [...element.children].forEach((chip) => sizes.observe(chip));
        added.observe(element, { childList: true, subtree: true, characterData: true });

        return () => {
            sizes.disconnect();
            added.disconnect();
        };
    }, []);
}
