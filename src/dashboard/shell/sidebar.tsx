// The sections (D-276, D-309, D-654): out of a phone a bar at the window's side, the game's sections at its top with the chat's while it has its tab, the
// other pages at its foot with the packages' own (D-512), narrowed to their icons by the button at its top, or by itself where the section has no room beside
// it; then that button opens it over the section for a moment. On a phone the sections in a bar at the window's foot, the other pages in the top's menu.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import { chatPage, type menuPages, packagePages, type Section, sectionAddress, sectionLabel, type SectionTab, sectionTabs, shownMenuPages } from "../address.ts";
import { writing } from "../kind.ts";
import { type NavPage, ownKey } from "../packages/page-code.tsx";
import { Drawn } from "../packages/widgets.tsx";
import { useMedia } from "../parts/card.tsx";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";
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
    /** Choices wait for the player (D-556): a dot on the Party. */
    choices?: boolean | undefined;
    /** The chat in its tab: its section after the party's, with a dot while the master said something the player has not seen (D-582). */
    chat?: "there" | "new" | undefined;
    /** On a phone the table is a section of its own, after the Scene. */
    table?: boolean | undefined;
    /** Narrowed to its icons, as the player keeps it or as the room asks; `forced` when the room does, and the button opens it over the section. */
    rail: boolean;
    forced: boolean;
    /** The player opens or narrows it. */
    onOpen(open: boolean): void;
}

export function Sidebar(side: SidebarOf)
{
    const phone = useMedia(tableSection);
    const holder = useRef<HTMLElement>(null);
    // Opened over the section, where the room keeps it narrow, until a link is chosen, a touch falls outside it, or Escape.
    const [over, setOver] = useState(false);
    const narrow = !phone && side.rail && !over;
    useOver(holder, over && side.forced, setOver);

    useEffect(() => {
        if (!side.forced) {
            setOver(false);
        }
    }, [side.forced]);

    const fold = (): void => {
        if (side.forced) {
            setOver(!over);
        } else {
            side.onOpen(side.rail);
        }
    };

    // While the scene goes by turns the Scene's name is in gold; on the player's turn, from another section, it pulses (D-315, D-349, D-351, D-444).
    const turns = side.fight === true && side.current !== "scene";
    const turn = side.yourTurn === true && side.current !== "scene";
    // A package's page that asked to be a tab stands with the sections on a phone, as it did in the row; else with the other pages.
    const tabs = [...sectionTabs(side.chat !== undefined, phone && side.table === true), ...(phone ? side.ownPages.filter((page) => page.nav === "tab") : [])];
    const pages = phone ? [] : [...shownMenuPages(), ...side.ownPages];
    const tip = narrow ? "tip-end" : undefined;
    const name = narrow ? t("Expand the sidebar") : t("Collapse the sidebar");
    return (
        <nav ref={holder} class={["side-nav", narrow && "rail", over && "over"].filter(Boolean).join(" ")} aria-label={t("Sections")}>
            {!phone && (
                <button type="button" class="side-fold tip-end" aria-expanded={!narrow} aria-label={name} data-tip={name} onClick={fold}>
                    <Icon name={narrow ? "sideOpen" : "sideShut"} />
                </button>
            )}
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
                        : undefined;
                    const dot = (tab === "party" && side.choices === true) || (tab === chatPage && side.chat === "new") || (tab === "journal" && side.journal !== undefined);
                    return (
                        <SectionLink
                            key={tab}
                            section={tab}
                            current={side.current}
                            kinds={kinds}
                            label={named}
                            tip={narrow ? named ?? sectionLabel(tab) : undefined}
                            onPick={() => setOver(false)}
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
                            ? <SectionLink key={page} section={page} current={side.current} kinds={tip} tip={narrow ? sectionLabel(page) : undefined} onPick={() => setOver(false)} />
                            : <OwnLink key={ownKey(page)} page={page} shown={side.ownShown} tip={tip} onPick={() => setOver(false)} />
                    )}
                </div>
            )}
            {/* The dice's button, the last, a little apart; its tray opens beside the bar (dice/tray.tsx). */}
            {!phone && <div class="side-dice" id="side-dice" />}
        </nav>
    );
}

/** A section's link: its icon, its marks, its name; lit while it is shown; its name in a tooltip where the bar shows the icons alone. */
function SectionLink({ section, current, kinds, label, tip, onPick, children }: {
    section: SectionTab | (typeof menuPages)[number];
    current: Section;
    kinds?: string | undefined;
    label?: string | undefined;
    tip?: string | undefined;
    onPick(): void;
    children?: ComponentChildren;
})
{
    return (
        <a href={sectionAddress(section)} class={kinds === "" ? undefined : kinds} aria-label={label} data-tip={tip} aria-current={section === current ? "page" : undefined} onClick={onPick}>
            <span class="section-mark">
                <Icon name={section} />
                {children}
            </span>
            <span class="section-name" dir="auto">{sectionLabel(section)}</span>
        </a>
    );
}

/** A package's own page (D-512): its icon, or the packages' one, and its title, cut short where it is long. */
function OwnLink({ page, shown, tip, onPick }: { page: NavPage; shown?: string | undefined; tip?: string | undefined; onPick?: () => void; })
{
    const key = ownKey(page);
    return (
        <a
            href={sectionAddress(packagePages, page.package, page.name)}
            class={["own-tab", tip].filter(Boolean).join(" ")}
            data-tip={tip === undefined ? undefined : page.title}
            aria-current={key === shown ? "page" : undefined}
            onClick={onPick}
        >
            <span class="section-mark">{page.icon === undefined ? <Icon name="packages" /> : <Drawn path={page.icon} kind="icon" />}</span>
            <span class="section-name" dir="auto">{page.title}</span>
        </a>
    );
}

/** Opened over the section, a touch outside closes the bar again, as Escape does, which gives the focus back to its button. */
function useOver(holder: { current: HTMLElement | null; }, open: boolean, setOpen: (open: boolean) => void): void
{
    useEffect(() => {
        if (!open) {
            return;
        }

        const away = (event: PointerEvent): void => {
            if (!(event.target instanceof Node && holder.current?.contains(event.target) === true)) {
                setOpen(false);
            }
        };

        const escape = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
                setOpen(false);
                holder.current?.querySelector<HTMLElement>(".side-fold")?.focus();
            }
        };

        document.addEventListener("pointerdown", away);
        document.addEventListener("keydown", escape);

        return () => {
            document.removeEventListener("pointerdown", away);
            document.removeEventListener("keydown", escape);
        };
    }, [open]);
}
