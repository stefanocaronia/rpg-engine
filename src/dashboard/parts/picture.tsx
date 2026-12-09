// A picture of the player's own for a page they see (D-572 (3)): a file of their computer, sent to the game, which makes it the page's picture in place of the
// one it has. Over the corner of a page's pictures, a small square on the veil, seen under the pointer and with the keyboard, always on touch (PictureSpot for a
// coin, a .picture-host for a picture that fills its box); as words in the open page of the World. Its look is this file's and picture.css's alone. A picture
// pasted with Ctrl+V goes to the control with the focus, else to the one of the picture under the pointer (T-235). Beside it, where the page has the chat, the
// one that asks the master to make the picture again (T-328), and over each picture of that page the master's die drawing until the new one comes.
import type { ComponentChildren } from "preact";
import { useContext, useEffect, useRef, useState } from "preact/hooks";
import { givePicture } from "../api.ts";
import { type AskMaster, AskMasterContext } from "../chat/ask-master.ts";
import { MasterDie } from "../chat/die/die.tsx";
import { t } from "../text.ts";
import { Icon } from "./icons.tsx";

// What the game takes, as image takes it: the browser's chooser shows these first.
const pictureTypes = "image/png,image/jpeg,image/webp,image/svg+xml";

// How long a picture stays darkened, at most, waiting for the new one to reach the page.
const longestWait = 8000;

// The event a pasted picture reaches its control with, from the page's one listener of paste.
const pastedEvent = "picture-pasted";
let listening = false;

/** A page's picture as a coin, with the control that gives it one of the player's own on its rim, across from the pip of its side. */
export function PictureSpot({ page, has = true, children, class: extra }: { page: string; has?: boolean; children: ComponentChildren; class?: string; })
{
    return (
        <span class={extra === undefined ? "picture-spot" : `picture-spot ${extra}`}>
            {children}
            <PictureButton page={page} has={has} icon rim />
        </span>
    );
}

/**
 * The control that gives `page` a picture of the player's own: "Change the picture…", or "Add a picture…" while it shows none; as words, or as an icon over a
 * picture's corner, its tip towards the picture's start, or on a coin's rim, its tip over it. In a list's row it is on its thumb's rim, no stop of Tab, and no
 * button on touch, as the page it opens has one.
 */
export function PictureButton({ page, has, icon = false, rim = false, row = false }: { page: string; has: boolean; icon?: boolean; rim?: boolean; row?: boolean; })
{
    const own = useRef<HTMLSpanElement>(null);
    const input = useRef<HTMLInputElement>(null);
    const [sending, setSending] = useState(false);
    const [problem, setProblem] = useState<string>();
    const [said, setSaid] = useState("");
    const ask = useContext(AskMasterContext);
    // With a keyboard at hand, the words say a picture can be pasted too.
    const paste = typeof matchMedia === "function" && matchMedia("(any-pointer: fine)").matches ? t("Or paste one with Ctrl+V (⌘V on a Mac).") : undefined;
    const words = has ? t("Change the picture…") : t("Add a picture…");
    const named = has ? t("Change the picture: {page}", { page }) : t("Add a picture: {page}", { page });

    const send = async (file: File | undefined): Promise<void> => {
        if (file === undefined) {
            return;
        }

        const host = own.current?.parentElement ?? null;
        const before = shownPicture(host);
        setSending(true);
        setProblem(undefined);
        setSaid("");
        const refused = await givePicture(page, file);

        if (input.current !== null) {
            input.current.value = "";
        }

        if (refused !== undefined) {
            setSending(false);
            setProblem(refused);
            return;
        }

        setSaid(t("{page} has your picture now.", { page }));

        // Over a picture, it stays darkened until the new one is on the page, and clears into it.
        if (icon && host !== null) {
            await newPicture(host, before);
        }

        setSending(false);
    };

    useEffect(() => {
        const control = own.current;

        if (!listening) {
            listening = true;
            document.addEventListener("paste", (event) => pastePicture(event, document));
        }

        const pasted = (event: Event): void => {
            if (!sending) {
                void send((event as CustomEvent<File>).detail);
            }
        };

        control?.addEventListener(pastedEvent, pasted);
        return () => control?.removeEventListener(pastedEvent, pasted);
    });

    const choose = (event: MouseEvent): void => {
        // Over a picture that opens something, the click is the control's alone.
        event.preventDefault();
        event.stopPropagation();

        if (!sending) {
            input.current?.click();
        }
    };

    // Over a picture the master's control stands before the player's, which keeps the corner; in words it follows it.
    const redraw = <RedrawButton page={page} has={has} icon={icon} tip={icon && !rim && !row} row={row} ask={ask} onAsked={() => setSaid(t("Asked for a picture of {page}.", { page }))} />;
    const drawing = ask?.drawing.get(page);
    const classes = ["picture-give", icon ? "icon" : "", sending ? "sending" : "", problem === undefined ? "" : "refused"].filter((name) => name !== "");
    return (
        <>
            {icon && drawing !== undefined && ask !== undefined && <Drawing page={page} before={drawing} small={rim || row} ask={ask} />}
            <span ref={own} class={classes.join(" ")} data-page={page}>
                <input ref={input} type="file" accept={pictureTypes} hidden tabIndex={-1} onChange={(event) => void send(event.currentTarget.files?.[0])} />
                {icon && redraw}
                <button
                    type="button"
                    class={icon ? (rim || row ? "icon-button" : "icon-button tip-left") : "button package-button"}
                    aria-label={named}
                    aria-description={paste}
                    data-tip={icon ? (sending ? t("Sending…") : paste === undefined ? words : `${words} ${paste}`) : undefined}
                    aria-busy={sending}
                    aria-disabled={sending ? "true" : undefined}
                    tabIndex={row ? -1 : undefined}
                    onClick={choose}
                >
                    {icon ? <span class="picture-plate">{sending ? <Waiting /> : <Icon name="picture" />}</span> : sending ? <Waiting /> : <Icon name="picture" />}
                    {!icon && (sending ? t("Sending…") : words)}
                </button>
                {!icon && redraw}
                {problem !== undefined && <span class="picture-problem" role="alert">{problem}</span>}
                <span class="visually-hidden" role="status">{said}</span>
            </span>
        </>
    );
}

/** Whether the master is drawing `page`'s picture, asked from the page: a page with none shows its picture's place meanwhile (PicturePlace). */
export function useDrawn(page: string): boolean
{
    return useContext(AskMasterContext)?.drawing.has(page) ?? false;
}

/** The place of a picture still to come, as big as the picture `class` makes, for the veil of its drawing to stand in. */
export function PicturePlace({ class: kind }: { class: string; })
{
    return <span class={`${kind} picture-place`} aria-hidden="true" />;
}

/**
 * A picture of `page` the master is making: over it, or over its place, a veil with their die drawing and the words, only the die on a small one, the words
 * then for a screen reader and as a tip. It goes once the host shows a picture other than those `before`, decoded, or when the page's drawings let it go.
 */
function Drawing({ page, before, small = false, ask }: { page: string; before: readonly string[]; small?: boolean; ask: AskMaster; })
{
    const own = useRef<HTMLSpanElement>(null);
    const words = ask.asker === "author" ? t("The co-author is drawing…") : t("The master is drawing…");

    useEffect(() => {
        const host = own.current?.parentElement ?? null;

        if (host === null) {
            return undefined;
        }

        const look = (): boolean => {
            const image = host.querySelector("img");
            const shown = shownPicture(host);

            if (image === null || shown === "" || before.includes(shown)) {
                return false;
            }

            void image.decode().catch(() => undefined).then(() => ask.drawn(page));
            return true;
        };

        if (look()) {
            return undefined;
        }

        const watch = new MutationObserver(() => {
            if (look()) {
                watch.disconnect();
            }
        });
        watch.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
        return () => watch.disconnect();
    }, [page, before]);

    return (
        <span ref={own} class={small ? "picture-drawing small" : "picture-drawing"} data-tip={small ? words : undefined}>
            <MasterDie motion="draw" />
            <span class={small ? "visually-hidden" : "picture-drawing-words"}>{words}</span>
        </span>
    );
}

/**
 * The control that asks the master of the chat for a picture of `page`, made as the campaign makes its pictures: "Ask for a new picture", or "Ask for a
 * picture" while it shows none. The player stays where they are: the picture changes when the master sets it, and the master answers in the chat. Dimmed,
 * saying why, while the chat is closed or answering; none without a chat on the page.
 */
export function RedrawButton({ page, has, icon, tip, row, ask, onAsked }: { page: string; has: boolean; icon: boolean; tip: boolean; row: boolean; ask: AskMaster | undefined; onAsked(): void; })
{
    if (ask === undefined) {
        return null;
    }

    const words = has ? t("Ask for a new picture") : t("Ask for a picture");
    const named = has ? t("Ask for a new picture: {page}", { page }) : t("Ask for a picture: {page}", { page });
    // One asked is being drawn: no other until it comes.
    const waits = ask.drawing.has(page) ? t("The picture is being drawn: it shows here as soon as it is ready.") : ask.waits;

    const press = (event: MouseEvent): void => {
        // Over a picture that opens something, the click is the control's alone.
        event.preventDefault();
        event.stopPropagation();

        if (waits === undefined) {
            ask.draw(page, pagePictures(page));
            void ask.send(redrawPrompt(page, ask.asker), { code: "picture-asked", page }).then((sent) => {
                if (!sent) {
                    ask.drawn(page);
                }
            });
            onAsked();
        }
    };

    return (
        <button
            type="button"
            class={icon ? (tip ? "picture-redraw icon-button tip-left" : "picture-redraw icon-button") : "picture-redraw button package-button"}
            aria-label={named}
            aria-description={waits}
            data-tip={icon ? waits ?? words : waits}
            aria-disabled={waits === undefined ? undefined : "true"}
            tabIndex={row ? -1 : undefined}
            onClick={press}
        >
            {icon
                ? (
                    <span class="picture-plate">
                        <Icon name="redraw" />
                    </span>
                )
                : <Icon name="redraw" />}
            {!icon && words}
        </button>
    );
}

/**
 * What the control that asks for a picture sends the master, never shown in the chat: make it as the campaign makes its pictures and set it, saying nothing,
 * as the page says it was asked and shows it coming; why in a line where it cannot be made. In English, as the master's instructions are.
 */
export function redrawPrompt(page: string, asker: "player" | "author" = "player"): string
{
    return `The ${asker} asks you, from their dashboard, for a new picture of ${page}. Make it as this campaign makes its pictures (pictures-by in config) and set it `
        + "with image. Write nothing in the chat when it is set or being made: the dashboard says it. If image fails with an error, say why in one line, in the campaign's "
        + "language. It is no turn of the story: tell nothing of it, let no time pass, and do not open or change a scene for it.";
}

/** The addresses of the pictures of `page` the dashboard shows now, wherever it has its control. */
function pagePictures(page: string): string[]
{
    if (typeof document === "undefined") {
        return [];
    }

    const hosts = Array.from(document.querySelectorAll<HTMLElement>(".picture-give")).filter((control) => control.dataset.page === page).map((control) => control.parentElement);
    return [...new Set(hosts.map(shownPicture).filter((address) => address !== ""))];
}

/**
 * Gives a pasted picture, of the types the game takes, to the control with the focus, else to the one of the picture under the pointer; a text field keeps its
 * paste, and a paste with no picture or no control is left to the browser.
 */
export function pastePicture(event: ClipboardEvent, root: Pick<Document, "activeElement" | "querySelectorAll">): void
{
    const focused = deepestFocus(root.activeElement);

    if (focused !== null && typesText(focused)) {
        return;
    }

    const taken = pictureTypes.split(",");
    const file = Array.from(event.clipboardData?.files ?? []).find((one) => taken.includes(one.type));
    const hovered = Array.from(root.querySelectorAll(".picture-host:hover, .picture-spot:hover")).at(-1);
    const control = focused?.closest(".picture-give") ?? hovered?.querySelector(":scope > .picture-give") ?? null;

    if (file === undefined || control === null) {
        return;
    }

    event.preventDefault();
    control.dispatchEvent(new CustomEvent(pastedEvent, { detail: file }));
}

/** The element with the focus, inside the shadow roots it is in. */
function deepestFocus(active: Element | null): Element | null
{
    let focused = active;

    while (focused?.shadowRoot?.activeElement != null) {
        focused = focused.shadowRoot.activeElement;
    }

    return focused;
}

/** Whether a paste there is text for the field. */
function typesText(element: Element): boolean
{
    return ["INPUT", "TEXTAREA", "SELECT"].includes(element.tagName) || (element as HTMLElement).isContentEditable === true;
}

/** The ring that turns while the picture is sent, in place of the icon. */
function Waiting()
{
    return <span class="picture-wait" aria-hidden="true" />;
}

/** The address of the picture a host shows now, or "" for none. */
function shownPicture(host: Element | null): string
{
    return host?.querySelector("img")?.src ?? "";
}

/** Settles once the host shows a picture other than `before`, loaded, or after the longest wait, if the page does not change. */
function newPicture(host: Element, before: string): Promise<void>
{
    return new Promise((resolve) => {
        const done = (): void => {
            watch.disconnect();
            clearTimeout(timer);
            resolve();
        };

        const watch = new MutationObserver(() => {
            const image = host.querySelector("img");

            if (image !== null && image.src !== before) {
                watch.disconnect();
                void image.decode().catch(() => undefined).then(done);
            }
        });
        const timer = setTimeout(done, longestWait);
        watch.observe(host, { subtree: true, childList: true, attributes: true, attributeFilter: ["src"] });
    });
}
