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

// Past this, in ms, a page says it is drawn whatever a picture of its is waiting for: the window that opens it waits for no more than a few seconds.
const drawnAtMost = 1500;

/**
 * Titles a page once it is drawn, its faces and pictures too: what a window held out of the screens until then is waiting for (desktop/window), so that it
 * comes with its page in it. The loading screen of such a page goes at once, as nobody sees it.
 */
export function useDrawnTitle(shown: boolean, title: string): void
{
    useEffect(() => {
        if (!shown) {
            return;
        }

        document.getElementById("loading")?.remove();
        const pictures = [...document.images].filter((image) => !image.complete).map((image) => new Promise((done) => (image.onload = image.onerror = done)));
        const wait = (milliseconds: number): Promise<unknown> => new Promise((done) => setTimeout(done, milliseconds));
        // Two frames: one that lays it out, one that paints it; a window nobody sees may be given none.
        const painted = (): Promise<unknown> => Promise.race([new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))), wait(200)]);
        void Promise.race([Promise.all([document.fonts.ready, ...pictures]), wait(drawnAtMost)]).then(painted).then(() => {
            document.title = title;
        });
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
