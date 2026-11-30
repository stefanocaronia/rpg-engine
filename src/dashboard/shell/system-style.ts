// The game's style on the page (D-528, D-574): the theme of the campaign's system, its CSS of custom properties in the layer theme, its icons, and the free
// style sheet of the system's page module over the page's; or a theme installed on this computer, its CSS and icons alone; or the page's own. The player's
// choice for each system, as every preference of the page, is the same on every device (D-605). A theme's own style sheet comes last, in the layer
// theme-style, always with its theme: who takes a theme takes it whole; Settings alone never show it, so that the theme can always be changed from there.
import { readAddress } from "../address.ts";
import type { ShownTheme, ShownVariant } from "../data.ts";
import { type Choice, readChoice } from "./prefs.ts";

/** The event that tells the page the game's style changed: what draws an icon draws it again. */
export const gameStyleChanged = "rpg-engine:game-style";

/** The value of the choice that shows an installed theme, by its id. */
export function installedStyle(id: string): string
{
    return `theme:${id}`;
}

/**
 * Which style the page shows, by system: the game's, while it has one to show; an installed theme, while it is installed; or the page's own. One no longer
 * offered goes back to the first: the game's, else the page's.
 */
export function systemStylePref(system: string): Choice
{
    const shows = gameShows();
    return {
        key: `rpg-engine.game-style.${system}`,
        initial: shows ? "game" : "page",
        values: [...(shows ? ["game"] : []), ...(theme.themes ?? []).map((one) => installedStyle(one.id)), "page"],
    };
}

/**
 * The game's style as last read, for Settings: its system and its theme's name; whether it has anything to show, or its theme was refused; the themes
 * installed; and its variants of colours with the choice among them, when it gives more than one (D-601).
 */
export function gameStyle(): { system?: string; name?: string; shows: boolean; refused: boolean; themes: { id: string; name: string; }[]; variants?: ThemeVariants; }
{
    const variants = shownVariants();
    return {
        system: theme.system,
        name: theme.name,
        shows: gameShows(),
        refused: theme.refused === true,
        themes: (theme.themes ?? []).map(({ id, name }) => ({ id, name })),
        ...(variants === undefined || variants.offered.length < 2 ? {} : { variants }),
    };
}

/** The variants of colours of a theme, and the choice that keeps one of them in this browser, for that theme. */
export interface ThemeVariants
{
    offered: ShownVariant[];
    choice: Choice;
}

/**
 * The mode whose samples tell the variants apart: the one shown, unless they are all alike in it and differ in the other, as variants of the dark page alone
 * seen from the light one.
 */
export function sampleMode(offered: ShownVariant[], shown: "light" | "dark"): "light" | "dark"
{
    const differ = (mode: "light" | "dark"): boolean => new Set(offered.map((one) => JSON.stringify(one.sample[mode]))).size > 1;
    const other = shown === "dark" ? "light" : "dark";
    return !differ(shown) && differ(other) ? other : shown;
}

/** The variant of colours the page shows of the theme shown, by its id: the one the player chose, else the theme's first; undefined when it gives none. */
export function shownVariant(): string | undefined
{
    const variants = shownVariants();
    return variants === undefined ? undefined : readChoice(variants.choice);
}

/** The installed theme the page shows for the campaign's system, by its id; undefined when it shows the game's style or its own. */
export function shownInstalledTheme(): string | undefined
{
    return chosen().installed?.id;
}

/** The lines of an icon the style shown draws anew; undefined for the page's own. */
export function themedIcon(name: string): string | undefined
{
    const style = chosen();
    return style.installed !== undefined ? style.installed.icons[name] : style.game ? theme.icons?.[name] : undefined;
}

/** Takes the theme of the campaign's system as read, with the themes installed, and the free style sheet of its page module; the page shows the one chosen. */
export function takeSystemStyle(read: ShownTheme, pageStyle: string | undefined): void
{
    const same = JSON.stringify(read) === JSON.stringify(theme) && pageStyle === freeStyle;
    theme = read;
    freeStyle = pageStyle;

    if (!same) {
        applyGameStyle();
    }
}

/**
 * The style the page shows now, as its sheets hold it: the values of the theme chosen, the system's free style under its own theme alone, the variant of the
 * theme's colours and the address of its own sheet, which goes with it always. What the page's boot shows before the page's code starts.
 */
export function shownStyle(): { css: string; free: string; variant?: string; own?: string; }
{
    const style = chosen();
    const variant = shownVariant();
    const own = shownOwnStyle();
    return {
        css: style.installed?.css ?? (style.game ? theme.css ?? "" : ""),
        // The free style of the system's page module goes with its own theme alone: never under another's colours.
        free: style.game ? freeStyle ?? "" : "",
        ...(variant === undefined ? {} : { variant }),
        ...(own === undefined ? {} : { own }),
    };
}

/**
 * At the page's start, before its first drawing, the game's style as the server last gave it to this browser, with the player's choices: the theme's icons
 * and names too, which the page's boot does not know. The server's answer, when it comes, takes its place only where it differs.
 */
export function restoreSystemStyle(): void
{
    try {
        const kept = JSON.parse(localStorage.getItem(readKey) ?? "null") as { theme?: ShownTheme; free?: string; } | null;

        if (kept?.theme === undefined || typeof kept.theme !== "object") {
            return;
        }

        theme = kept.theme;
        freeStyle = typeof kept.free === "string" ? kept.free : undefined;
        applyGameStyle();
    } catch {
        // Nothing kept that reads: the page's own look, until the server answers.
    }
}

/** Shows the style the player keeps for the campaign's system: after a change of that choice, or of what the system and this computer give. */
export function applyGameStyle(): void
{
    const shown = shownStyle();
    keepStyle(shown);

    if (typeof document === "undefined") {
        return;
    }

    themeSheet ??= new CSSStyleSheet();
    freeSheet ??= new CSSStyleSheet();
    themeSheet.replaceSync(shown.css);
    freeSheet.replaceSync(shown.free);
    adopt();
    // The variant of the theme's colours, which the theme's CSS reads on the page's root; none for a theme without, and for the page's own style.
    const variant = shownVariant();

    if (variant === undefined) {
        delete document.documentElement.dataset.themeVariant;
    } else {
        document.documentElement.dataset.themeVariant = variant;
    }

    watchAddress();
    showOwnStyle();
    document.querySelectorAll(".title-too-wide").forEach((title) => title.classList.remove("title-too-wide"));
    watchTitles();
    fitTitles();
    window.dispatchEvent(new Event(gameStyleChanged));
}

type InstalledTheme = NonNullable<ShownTheme["themes"]>[number];

let theme: ShownTheme = {};
let freeStyle: string | undefined;
let themeSheet: CSSStyleSheet | undefined;
let freeSheet: CSSStyleSheet | undefined;
// The link to the own style sheet of the theme shown, and its address.
let ownLink: HTMLLinkElement | undefined;
let ownAddress: string | undefined;

declare global
{
    /** What the page's boot leaves for the page's code to take over: the style sheets it adopted, and the link of the theme's own sheet. */
    interface Window
    {
        rpgEngineBoot?: { sheets: CSSStyleSheet[]; own?: HTMLLinkElement; };
    }
}

// Where the browser keeps the style last shown, for the page's boot (boot.ts, which names the first too), and what the server last gave, for the page's start.
const shownKey = "rpg-engine.style-shown";
const readKey = "rpg-engine.style-read";

/** Keeps the style shown and what the server gave, for the next time the page is read: a browser that keeps nothing shows the page's own look first. */
function keepStyle(shown: ReturnType<typeof shownStyle>): void
{
    try {
        localStorage.setItem(shownKey, JSON.stringify(shown));
        localStorage.setItem(readKey, JSON.stringify({ theme, ...(freeStyle === undefined ? {} : { free: freeStyle }) }));
    } catch {
        // No room, or no storage: the next reading starts in the page's own look.
    }
}

/** The page's sheets of the game's style, after the page's own: the theme's custom properties, the system's free style; those of the page's boot go. */
function adopt(): void
{
    const ours = [themeSheet, freeSheet].filter((sheet): sheet is CSSStyleSheet => sheet !== undefined);
    const boot = window.rpgEngineBoot?.sheets ?? [];
    document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((sheet) => !ours.includes(sheet) && !boot.includes(sheet)), ...ours];
}

/** The address of the own style sheet of the theme shown, when it has one: it goes with its theme always, whatever a browser kept of a choice there once was. */
function shownOwnStyle(): string | undefined
{
    const style = chosen();
    return style.installed?.style ?? (style.game ? theme.style : undefined);
}

/** The variants of colours of the theme shown, the game's or an installed one, and the choice among them, kept by the theme: its first until the player chooses. */
function shownVariants(): ThemeVariants | undefined
{
    const style = chosen();
    const offered = style.installed !== undefined ? style.installed.variants ?? [] : style.game ? theme.variants ?? [] : [];
    return offered.length === 0 ? undefined : { offered, choice: { key: `rpg-engine.theme-variant.${themeKey(style)}`, initial: offered[0].id, values: offered.map((one) => one.id) } };
}

/** What names the theme shown where this browser keeps a choice about it: an installed one's id, else the game's system. */
function themeKey(style: { installed?: InstalledTheme; }): string
{
    return style.installed?.id ?? `game.${theme.system ?? ""}`;
}

/**
 * Shows a theme's own style sheet, from its address, or none: a link to the server's sheet of one line that imports it into the layer theme-style, so that
 * no brace of it closes that layer and its url() come from its folder. The new one shows before the old goes; one that fails is asked again at the next change.
 */
function takeOwnStyle(address: string | undefined): void
{
    // The link the page's boot made, once: this one's to keep or to take away.
    const boot = window.rpgEngineBoot;

    if (boot?.own !== undefined) {
        ownLink = boot.own;
        ownAddress = boot.own.getAttribute("href") ?? undefined;
        delete boot.own;
    }

    if (address === ownAddress) {
        return;
    }

    ownAddress = address;
    const gone = ownLink;
    ownLink = undefined;

    if (address === undefined) {
        gone?.remove();
        return;
    }

    const link = document.createElement("link");
    link.rel = "stylesheet";
    link.href = address;
    link.addEventListener("load", () => {
        gone?.remove();
        fitTitles();
    });
    link.addEventListener("error", () => {
        gone?.remove();

        if (ownLink === link) {
            link.remove();
            ownLink = undefined;
            ownAddress = undefined;
        }
    });
    ownLink = link;
    document.head.append(link);
}

/** Whether the page shows Settings, which never take a theme's own style sheet: whatever it does, the switch that turns it off stays in reach. */
function inSettings(): boolean
{
    return readAddress(window.location.hash).section === "settings";
}

/** Takes the own style sheet off on the way into Settings, and back on the way out. */
function watchAddress(): void
{
    if (watchingAddress) {
        return;
    }

    watchingAddress = true;
    window.addEventListener("hashchange", showOwnStyle);
}

/** Shows the own style sheet of the theme shown, out of Settings, which never take it: whatever it does to the page, the theme can be changed from there. */
function showOwnStyle(): void
{
    takeOwnStyle(inSettings() ? undefined : shownOwnStyle());
}

let watchingAddress = false;
let watching = false;
let fitting = false;
// The card titles the theme's face may make too wide, and the campaign's name.
const titles = ":is(summary, .card-head) :is(h2, h3, .rolls-title), .titles h1";

/** Whether the game's own style has anything to show: its theme, or the free style of its page module. */
function gameShows(): boolean
{
    return theme.css !== undefined || freeStyle !== undefined;
}

/** The style the player keeps for the campaign's system: the game's, an installed theme, or neither, the page's own. */
function chosen(): { game: boolean; installed?: InstalledTheme; }
{
    if (theme.system === undefined) {
        return { game: false };
    }

    const value = readChoice(systemStylePref(theme.system));
    const installed = theme.themes?.find((one) => installedStyle(one.id) === value);
    return installed === undefined ? { game: value === "game" } : { game: false, installed };
}

/** Whether a style other than the page's own is on, whose faces may make a title too wide. */
function styleOn(): boolean
{
    const style = chosen();
    return style.game || style.installed !== undefined;
}

/**
 * Each title the theme's face makes wider than its card goes back to the text's face, that title alone (D-528 (4)): measured as the page changes, as its
 * faces come, and anew when the window's width changes.
 */
function watchTitles(): void
{
    if (watching) {
        return;
    }

    watching = true;
    new MutationObserver(fitTitles).observe(document.body, { subtree: true, childList: true });
    document.fonts.addEventListener("loadingdone", fitTitles);
    window.addEventListener("resize", fitTitles);
}

/** Measures the titles at the next frame, once however often it is asked meanwhile. */
function fitTitles(): void
{
    if (fitting || !styleOn()) {
        return;
    }

    fitting = true;
    requestAnimationFrame(() => {
        fitting = false;

        // Each in the theme's face, all at once: a title cut while a face was still on its way fits again once the face has come.
        const all = [...document.querySelectorAll<HTMLElement>(titles)];
        all.forEach((title) => title.classList.remove("title-too-wide"));
        all.filter(tooWide).forEach((title) => title.classList.add("title-too-wide"));
    });
}

/** Whether a title is wider than its card, or its head. */
function tooWide(title: HTMLElement): boolean
{
    const head = title.closest<HTMLElement>("summary, .card-head") ?? title;
    // The campaign's name is cut by its link, not by its title.
    const cut = title.querySelector<HTMLElement>(":scope > .title-home") ?? title;
    return cut.scrollWidth > cut.clientWidth + 1 || head.scrollWidth > head.clientWidth + 1;
}
