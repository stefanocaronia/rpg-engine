// The sections (D-276, D-309, D-654): out of a phone a bar at the window's side, the game's sections at its top with the chat's while it has its tab and
// the packages' pages that are tabs after them, the other pages at its foot with the packages' others (D-512), narrowed to their icons by the handle on its edge, never by itself; at the start of the way the
// page is written or, as the player chooses in Settings, at its end, drawn as in a mirror. On a phone the sections in a bar at the window's foot,
// the other pages in the top's menu.
import type { ComponentChildren } from "preact";
import { chatPage, decksPage, type menuPages, packagePages, type Section, sectionAddress, sectionLabel, type SectionTab, sectionTabs, shownMenuPages } from "../address.ts";
import { writing } from "../kind.ts";
import { type NavPage, ownKey } from "../packages/page-code.tsx";
import { Drawn } from "../packages/widgets.tsx";
import { useMedia } from "../parts/card.tsx";
import { Icon } from "../parts/icons.tsx";
import { pageDirection, t } from "../text.ts";
import { tableSection } from "./table.tsx";

/** What the sections show: the one shown, the marks of a fight, of choices and of the chat, the packages' pages, and how the side bar stands. */
export interface SidebarOf
{
    /** The section the page shows. */
    current: Section;
    /** The open scene goes by turns: the Scene's name in gold (D-444). */
    fight?: boolean | undefined;
    /** It is the player's character's turn (D-315). */
    yourTurn?: boolean | undefined;
    /** With more than one player character, whose turn it is, named in place of "you" (D-480 (7)). */
    turnName?: string | undefined;
    /** The packages' own pages (D-512), and the one shown, as package/name. */
    ownPages: NavPage[];
    ownShown?: string | undefined;
    /** What is new in the Journal, in words, as pages of the companions' diaries not opened yet (T-491): a dot on it. */
    journal?: string | undefined;
    /** The updates of what is installed, in words, as RPG Engine and the packages' cards count them: a dot on Packages. */
    packages?: string | undefined;
    /** Choices wait for the player (D-556): a dot on the Party. */
    choices?: boolean | undefined;
    /** The chat in its tab: its section after the party's, with a dot while the master said something the player has not seen (D-582). */
    chat?: "there" | "new" | undefined;
    /** On a phone the table is a section of its own, after the Scene. */
    table?: boolean | undefined;
    /** There are decks of cards for the player to see (D-670), or the master asks for a card of one. */
    decks?: "there" | "asked" | undefined;
    /** Narrowed to its icons, as the player keeps it. */
    rail: boolean;
    /** The player opens or narrows it. */
    onOpen(open: boolean): void;
    /** Out of a phone, at its top: the robot, which leads home (top.tsx). */
    home?: ComponentChildren;
    /** At the end of the way the page is written, as the player keeps it (Settings). */
    end?: boolean | undefined;
}

export function Sidebar(side: SidebarOf)
{
    const phone = useMedia(tableSection);
    const narrow = !phone && side.rail;
    const fold = (): void => side.onOpen(side.rail);

    // While the scene goes by turns the Scene's name is in gold; on the player's turn, from another section, it pulses (D-315, D-349, D-351, D-444).
    const turns = side.fight === true && side.current !== "scene";
    const turn = side.yourTurn === true && side.current !== "scene";
    const { tabs, pages } = sideLinks(side.ownPages, phone, side.chat !== undefined, side.table === true, side.decks !== undefined);
    const tip = narrow ? "tip-end" : undefined;
    const name = narrow ? t("Expand the sidebar") : t("Collapse the sidebar");
    // At the end it is drawn as in a mirror, its icons and robot at the window's edge, its names toward the page: written the other way round.
    const direction = pageDirection();
    const mirrored = !phone && side.end === true;
    const written = mirrored ? (direction === "ltr" ? "rtl" : "ltr") : undefined;
    const bar = (
        <nav id="side-nav" class={narrow ? "side-nav rail" : "side-nav"} dir={written} aria-label={t("Sections")}>
            {!phone && <div class="side-top">{side.home}</div>}
            <div class="sections main-nav">
                {tabs.map((tab) => {
                    if (typeof tab !== "string") {
                        return <OwnLink key={ownKey(tab)} page={tab} shown={side.ownShown} tip={tip} />;
                    }

                    const kinds = [tab === "scene" && turns ? (turn ? "your-turn" : "in-turns") : "", tip ?? ""].filter((kind) => kind !== "").join(" ");
                    // The scene's whole name for a screen reader in a turn: Scene, your turn.
                    const named = tab === "scene" && turn
                        ? `${sectionLabel(tab)}, ${side.turnName === undefined ? t("your turn") : t("It's {name}'s turn", { name: side.turnName })}`
                        : tab === "party" && side.choices === true
                        ? t("Party, choices waiting")
                        : tab === chatPage && side.chat === "new"
                        ? writing() ? t("Chat, new words from the co-author") : t("Chat, new words from the master")
                        : tab === "journal" && side.journal !== undefined
                        ? `${sectionLabel(tab)}, ${side.journal}`
                        : tab === decksPage && side.decks === "asked"
                        ? t("Decks, the master asks for a card")
                        : undefined;
                    const dot = (tab === "party" && side.choices === true) || (tab === chatPage && side.chat === "new") || (tab === "journal" && side.journal !== undefined)
                        || (tab === decksPage && side.decks === "asked");
                    return (
                        <SectionLink
                            key={tab}
                            section={tab}
                            current={side.current}
                            kinds={kinds}
                            pulsing={tab === "scene" && turns && turn}
                            label={named}
                            tip={narrow ? named ?? sectionLabel(tab) : undefined}
                        >
                            {dot && <span class="news-dot" aria-hidden="true" />}
                        </SectionLink>
                    );
                })}
            </div>
            {pages.length > 0 && (
                <div class="sections side-pages">
                    {pages.map((page) =>
                        typeof page === "string"
                            ? <PageLink key={page} page={page} current={side.current} tip={tip} narrow={narrow} updates={side.packages} />
                            : <OwnLink key={ownKey(page)} page={page} shown={side.ownShown} tip={tip} />
                    )}
                </div>
            )}
            {/* The dice's button, the last, a little apart; its tray opens beside the bar (dice/tray.tsx). */}
            {/* The dice in the page's own way, never in the mirror: their buttons read as everywhere else. */}
            {!phone && <div class="side-dice" id="side-dice" dir={mirrored ? direction : undefined} />}
        </nav>
    );
    // Its handle beside it and not in it, as the bar scrolls and would cut it: the column's own, mirrored (table.tsx).
    return (
        <>
            {bar}
            {!phone && (
                <button type="button" class="side-handle tip-end" dir={written} aria-expanded={!narrow} aria-controls="side-nav" aria-label={name} data-tip={name} onClick={fold}>
                    <Icon name="fold" />
                </button>
            )}
        </>
    );
}

/**
 * What the bar holds, in order: at its top the game's sections and after the World a package's page that asked to be a tab, on a phone as out of it (D-512,
 * D-654 (3)); at its foot, out of a phone, the other pages, then the packages' others, which a phone has in the top's menu.
 */
export function sideLinks(ownPages: NavPage[], phone: boolean, chat: boolean, table: boolean, decks = false): { tabs: (SectionTab | NavPage)[]; pages: ((typeof menuPages)[number] | NavPage)[]; }
{
    const tabs = [...sectionTabs(chat, phone && table, decks), ...ownPages.filter((page) => page.nav === "tab")];
    const pages = phone ? [] : [...shownMenuPages(), ...ownPages.filter((page) => page.nav !== "tab")];
    return { tabs, pages };
}

/** A page that is no section, in the bar: Packages with a dot while something installed has an update, its words for a screen reader. */
function PageLink({ page, current, tip, narrow, updates }: { page: (typeof menuPages)[number]; current: Section; tip: string | undefined; narrow: boolean; updates: string | undefined; })
{
    const named = page === "packages" && updates !== undefined ? `${sectionLabel(page)}, ${updates}` : undefined;
    return (
        <SectionLink section={page} current={current} kinds={tip} label={named} tip={narrow ? named ?? sectionLabel(page) : undefined}>
            {named !== undefined && <span class="news-dot" aria-hidden="true" />}
        </SectionLink>
    );
}

/** A section's link: its icon, its marks, its name; lit while it is shown, or `pulsing`; its name in a tooltip where the bar shows the icons alone. */
function SectionLink({ section, current, kinds, pulsing = false, label, tip, children }: {
    section: SectionTab | (typeof menuPages)[number];
    current: Section;
    kinds?: string | undefined;
    pulsing?: boolean;
    label?: string | undefined;
    tip?: string | undefined;
    children?: ComponentChildren;
})
{
    const name = <span class="section-name" dir="auto">{sectionLabel(section)}</span>;
    return (
        <a href={sectionAddress(section)} class={kinds === "" ? undefined : kinds} aria-label={label} data-tip={tip} aria-current={section === current ? "page" : undefined}>
            <span class="section-mark">
                <Icon name={section} />
                {children}
            </span>
            {name}
            {pulsing && (
                <span class="section-lit" aria-hidden="true">
                    <span class="section-mark">
                        <Icon name={section} />
                    </span>
                    {name}
                </span>
            )}
        </a>
    );
}

/** A package's own page (D-512): its icon, or the packages' one, and its title, cut short where it is long. */
function OwnLink({ page, shown, tip }: { page: NavPage; shown?: string | undefined; tip?: string | undefined; })
{
    const key = ownKey(page);
    return (
        <a
            href={sectionAddress(packagePages, page.package, page.name)}
            class={["own-tab", tip].filter(Boolean).join(" ")}
            data-tip={tip === undefined ? undefined : page.title}
            aria-current={key === shown ? "page" : undefined}
        >
            <span class="section-mark">{page.icon === undefined ? <Icon name="packages" /> : <Drawn path={page.icon} kind="icon" />}</span>
            <span class="section-name" dir="auto">{page.title}</span>
        </a>
    );
}
