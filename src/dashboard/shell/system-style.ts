// The theme the page wears (D-574, D-639): one installed on this computer, its CSS of custom properties in the layer theme and its icons, or the page's own
// look, Lantern. The player's choice for each campaign, as every preference of the page, is the same on every device (D-605); until they choose, the system's
// default theme where it is installed. A theme's own style sheet comes last, in the layer theme-style, always with its theme: who takes a theme takes it
// whole; Settings alone never show it, so that the theme can always be changed from there.
import { readAddress } from "../address.ts";
import type { OfferedTheme, PreviewByMode, ShownTheme, ShownVariant, VariantSample } from "../data.ts";
import { type Choice, prefCampaign, readChoice } from "./prefs.ts";

/** The event that tells the page the theme it wears changed: what draws an icon draws it again. */
export const gameStyleChanged = "rpg-engine:game-style";

/** The value of the choice that shows an installed theme, by its id. */
export function installedStyle(id: string): string
{
    return `theme:${id}`;
}

/**
 * Which style the page shows, by campaign: the page's own, "page", or an installed theme, while it is installed. Until the player chooses, and for a choice no
 * longer offered, the system's default theme where it is installed, else the page's own.
 */
export function campaignStylePref(campaign: string): Choice
{
    const installed = (theme.themes ?? []).map((one) => installedStyle(one.id));
    const chosen = theme.default === undefined ? undefined : installedStyle(theme.default);
    return {
        key: `rpg-engine.campaign-theme.${campaign}`,
        initial: chosen !== undefined && installed.includes(chosen) ? chosen : "page",
        values: ["page", ...installed],
    };
}

/**
 * The themes as last read, for Settings: the campaign and its system, the themes installed, each with its preview or its sample's colours, the system's
 * default, Lantern's preview; and the variants of colours of the theme shown with the choice among them, when it gives more than one (D-601).
 */
export function gameStyle(): {
    campaign?: string;
    system?: string;
    themes: { id: string; name: string; preview?: PreviewByMode; sample: Record<"light" | "dark", VariantSample>; }[];
    default?: string;
    lantern?: PreviewByMode;
    variants?: ThemeVariants;
}
{
    const variants = shownVariants();
    const campaign = styleOwner();
    return {
        ...(campaign === undefined ? {} : { campaign }),
        system: theme.system,
        themes: (theme.themes ?? []).map(({ id, name, preview, sample }) => ({ id, name, ...(preview === undefined ? {} : { preview }), sample })),
        ...(theme.default === undefined ? {} : { default: theme.default }),
        ...(theme.lantern === undefined ? {} : { lantern: theme.lantern.preview }),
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

/** The installed theme the page shows for the campaign's system, by its id; undefined when it shows its own look. */
export function shownInstalledTheme(): string | undefined
{
    return chosen()?.id;
}

/** The lines of an icon the theme shown draws anew; undefined for the page's own look. */
export function themedIcon(name: string): string | undefined
{
    return chosen()?.icons[name];
}

/** Takes the themes as read, with the campaign's system and its default; the page shows the one chosen. */
export function takeSystemStyle(read: ShownTheme): void
{
    const same = JSON.stringify(read) === JSON.stringify(theme);
    theme = read;

    if (!same) {
        applyGameStyle();
    }
}

/**
 * The style the page shows now, as its sheets hold it: the values of the theme chosen, the variant of its colours and the address of its own sheet, which
 * goes with it always. What the page's boot shows before the page's code starts.
 */
export function shownStyle(): { css: string; variant?: string; own?: string; }
{
    const variant = shownVariant();
    const own = shownOwnStyle();
    return {
        css: chosen()?.css ?? "",
        ...(variant === undefined ? {} : { variant }),
        ...(own === undefined ? {} : { own }),
    };
}

/**
 * At the page's start, before its first drawing, the theme as the server last gave it to this browser, with the player's choices: the theme's icons
 * and names too, which the page's boot does not know. The server's answer, when it comes, takes its place only where it differs.
 */
export function restoreSystemStyle(): void
{
    try {
        const kept = JSON.parse(localStorage.getItem(readKey) ?? "null") as { campaign?: string; theme?: ShownTheme; } | null;

        if (kept?.theme === undefined || typeof kept.theme !== "object") {
            return;
        }

        const current = prefCampaign();

        if (current !== undefined && kept.campaign !== current) {
            return;
        }

        theme = kept.theme;
        applyGameStyle();
    } catch {
        // Nothing kept that reads: the page's own look, until the server answers.
    }
}

/** Shows the style the player keeps for this campaign: after a change of that choice, or of what the system and this computer give. */
export function applyGameStyle(): void
{
    const shown = shownStyle();
    keepStyle(shown);

    if (typeof document === "undefined") {
        return;
    }

    themeSheet ??= new CSSStyleSheet();
    themeSheet.replaceSync(shown.css);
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

let theme: ShownTheme = {};
let themeSheet: CSSStyleSheet | undefined;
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
        const campaign = styleOwner();
        localStorage.setItem(shownKey, JSON.stringify({ ...shown, ...(campaign === undefined ? {} : { campaign }) }));
        localStorage.setItem(readKey, JSON.stringify({ ...(campaign === undefined ? {} : { campaign }), theme }));
    } catch {
        // No room, or no storage: the next reading starts in the page's own look.
    }
}

/** The page's sheet of the theme shown, after the page's own: the theme's custom properties; those of the page's boot go. */
function adopt(): void
{
    const ours = [themeSheet].filter((sheet): sheet is CSSStyleSheet => sheet !== undefined);
    const boot = window.rpgEngineBoot?.sheets ?? [];
    document.adoptedStyleSheets = [...document.adoptedStyleSheets.filter((sheet) => !ours.includes(sheet) && !boot.includes(sheet)), ...ours];
}

/** The address of the own style sheet of the theme shown, when it has one: it goes with its theme always, whatever a browser kept of a choice there once was. */
function shownOwnStyle(): string | undefined
{
    return chosen()?.style;
}

/** The variants of colours of the theme shown, and the choice among them, kept per campaign and theme id: its first until the player chooses. */
function shownVariants(): ThemeVariants | undefined
{
    const shown = chosen();
    const owner = styleOwner();
    const offered = shown?.variants ?? [];
    return shown === undefined || owner === undefined || offered.length === 0
        ? undefined
        : { offered, choice: { key: `rpg-engine.campaign-variant.${owner}.${shown.id}`, initial: offered[0].id, values: offered.map((one) => one.id) } };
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

/** The installed theme the player keeps for this campaign; undefined for the page's own look. */
function chosen(): OfferedTheme | undefined
{
    const owner = styleOwner();

    if (owner === undefined) {
        return undefined;
    }

    const value = readChoice(campaignStylePref(owner));
    return theme.themes?.find((one) => installedStyle(one.id) === value);
}

/** The campaign id that owns the theme and colour variant choices. */
function styleOwner(): string | undefined
{
    return theme.campaign ?? prefCampaign();
}

/** Whether a theme is on, whose faces may make a title too wide. */
function styleOn(): boolean
{
    return chosen() !== undefined;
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
