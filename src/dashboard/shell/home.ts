// The way from a campaign's page back to its campaign once the page has lost its table for good (D-582): the launcher's address that opens it again, asked
// after while the table answers. The launcher itself is reached from RPG Engine's icon, never from the page, whose window could neither close nor come
// behind the launcher's on every system (T-488).
import { useEffect, useRef, useState } from "preact/hooks";

/** What the page knows of the way back: the launcher's link while it answers, and the campaign's own folder, which the launcher opens it by. */
export interface Home
{
    url?: string;
    root?: string;
    /** The page is the phone's (T-317): the campaigns open on the computer. */
    phone?: boolean;
}

// How often the page asks after the launcher while its table answers: less than the launcher waits before it ends by itself with no page and no request,
// so that it is still there when the table goes. And how long the page is without its table before it offers to open the campaign again: a table that
// starts anew is back sooner.
const askEvery = 4 * 60_000;
const lostAfter = 10_000;

/** The launcher's link where it answers, and the campaign's folder; nothing where the page cannot ask. */
export async function readHome(): Promise<Home>
{
    const home = await readJson<{ url?: unknown; root?: unknown; phone?: unknown; }>("/api/home");
    const url = typeof home.url === "string" ? home.url : undefined;
    const root = typeof home.root === "string" && home.root !== "" ? home.root : undefined;
    return { ...(url === undefined ? {} : { url }), ...(root === undefined ? {} : { root }), ...(home.phone === true ? { phone: true } : {}) };
}

/** The launcher's address that opens a campaign at once, by its folder: where a page that lost its table sends its window. */
export function reopenAddress(url: string, root: string): string
{
    const address = new URL(url);
    address.searchParams.set("open", root);
    return address.href;
}

/**
 * At a campaign's table alone (`table`), the launcher's address that opens this campaign again, once the page has lost its table (`live` false for a
 * while) and knows the launcher: asked after as the page opens, each time the game comes back and now and then. None on the phone.
 */
export function useReopen(table: boolean, live: boolean): string | undefined
{
    const [home, setHome] = useState<Home>({});
    const [lost, setLost] = useState(false);
    const asked = useRef(0);

    useEffect(() => {
        if (!table || !live) {
            return;
        }

        const ask = (): void => {
            const number = ++asked.current;
            void readHome().then((read) => {
                if (number === asked.current) {
                    // The folder never changes while the page is open: one reading that missed it keeps the one known.
                    setHome((before) => ({ ...read, ...(read.root === undefined && before.root !== undefined ? { root: before.root } : {}) }));
                }
            });
        };

        ask();
        const timer = window.setInterval(ask, askEvery);
        return () => window.clearInterval(timer);
    }, [table, live]);

    useEffect(() => {
        setLost(false);

        if (!table || live) {
            return;
        }

        const timer = window.setTimeout(() => setLost(true), lostAfter);
        return () => window.clearTimeout(timer);
    }, [table, live]);

    if (!table || home.phone === true || !lost || home.url === undefined || home.root === undefined) {
        return undefined;
    }

    return reopenAddress(home.url, home.root);
}

/** What the page's own server answers at an address, as JSON; nothing where it does not answer. */
async function readJson<Answer extends object>(address: string): Promise<Partial<Answer>>
{
    try {
        const response = await fetch(address);
        return response.ok ? await response.json() as Partial<Answer> : {};
    } catch {
        return {};
    }
}
