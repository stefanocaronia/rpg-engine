// The page's theme (D-300): the system's, until the player picks light or dark at the top of the page, which every device of theirs then shows (D-605); the
// dice follow it. The page always says on <html> which one it shows, so that a game's style can give each its own pictures (D-528).
import { announcePref, readKept, writeKept } from "./prefs.ts";

/** The page's light or dark look. */
export type Theme = "light" | "dark";

// Where the page keeps the theme the player picked.
const themeKey = "rpg-engine.theme";
// The theme of the system, which the page shows while the player picks none.
const systemDark = typeof matchMedia === "undefined" ? undefined : matchMedia("(prefers-color-scheme: dark)");

/** The theme the page shows: the one the player picked, or the system's. */
export function shownTheme(): Theme
{
    const shown = typeof document === "undefined" ? undefined : document.documentElement.dataset.theme;
    return shown === "light" || shown === "dark" ? shown : systemDark?.matches === true ? "dark" : "light";
}

/** Shows the theme the player picked, and keeps it for every device; every part of the page that shows it hears of it. */
export function pickTheme(theme: Theme): void
{
    document.documentElement.dataset.theme = theme;
    writeKept(themeKey, theme);
}

/** Shows the theme the player picked, as kept now, as after a pick on another device; else the system's. */
export function showPickedTheme(): void
{
    document.documentElement.dataset.theme = picked() ?? (systemDark?.matches === true ? "dark" : "light");
}

/** At the page's start, the theme the player picked before, else the system's, followed as it changes while the player picks none. */
export function restoreTheme(): void
{
    showPickedTheme();
    systemDark?.addEventListener("change", () => {
        if (picked() === undefined) {
            document.documentElement.dataset.theme = systemDark.matches ? "dark" : "light";
            announcePref();
        }
    });
}

function picked(): Theme | undefined
{
    const kept = readKept(themeKey);
    return kept === "light" || kept === "dark" ? kept : undefined;
}
