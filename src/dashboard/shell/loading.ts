// The loading screen the served page shows before its code (server/page/loading.ts): taken away once the page has something to show, as it fades, else at once.
import { useEffect } from "preact/hooks";

/** Takes the loading screen away once `shown` is true: the page is no longer busy. */
export function useLoadingGone(shown: boolean): void
{
    useEffect(() => {
        if (shown) {
            loadingGone();
        }
    }, [shown]);
}

function loadingGone(): void
{
    const screen = document.getElementById("loading");
    document.getElementById("app")?.removeAttribute("aria-busy");

    if (screen === null || screen.classList.contains("gone")) {
        return;
    }

    screen.classList.add("gone");
    const fading = screen.getAnimations();

    if (fading.length === 0) {
        screen.remove();
        return;
    }

    void Promise.allSettled(fading.map((animation) => animation.finished)).then(() => screen.remove());
}
