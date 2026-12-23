// How the page looks and with whose avatar, as the computer keeps it for every device: read again beside the game, never waited for.
import { useEffect, useState } from "preact/hooks";
import { readAvatars, readGameTheme, readPrefs } from "../api.ts";
import { takeAvatars } from "./avatars.ts";
import { takeSharedPrefs } from "./prefs.ts";
import { applyGameStyle, gameStyleChanged, takeSystemStyle } from "./system-style.ts";
import { showPickedTheme } from "./theme.ts";

export function readLook(): void
{
    // The player's preferences, as another device may have changed them (D-605): what shows them at once shows them again.
    void readPrefs().then((given) => {
        if (takeSharedPrefs(given)) {
            showPickedTheme();
            applyGameStyle();
        }
    }, () => undefined);
    // The themes this computer has, and the system's default among them (D-639).
    void readGameTheme().then((theme) => takeSystemStyle(theme), () => undefined);
    // The master's avatars, and the one the system names (D-662).
    void readAvatars().then(takeAvatars, () => undefined);
}

/** Draws the page again as the theme it wears changes: every icon with it (D-528). */
export function useGameStyle(): void
{
    const [, setStyled] = useState(0);

    useEffect(() => {
        const follow = (): void => setStyled((count) => count + 1);
        window.addEventListener(gameStyleChanged, follow);
        return () => window.removeEventListener(gameStyleChanged, follow);
    }, []);
}
