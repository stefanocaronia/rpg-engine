// The focus kept in the chat as its parts go: when what had it goes with its view, it goes to the view that comes, never to the page.
import type { RefObject } from "preact";
import { useEffect, useRef } from "preact/hooks";
import type { ChatView } from "./chat.ts";
import { touchPhone } from "./words.tsx";

/** What the chat listens to, to know what had the focus in it last. */
export function useHeldFocus(root: RefObject<HTMLElement | null>, view: ChatView | undefined)
{
    const held = useRef<Element | null>(null);

    // What had the focus went away, as the button that opened the chat, Stop at the turn's end, or Open as the table said to sign in first: the focus goes
    // to the words, or to what opens a chat or sets its app up, or while neither is there, as an app is being updated, to the app chosen. Looked at after every change, as an app's state changes neither the view nor the chat's.
    // On a phone it goes to the messages in place of the words, which would call the keyboard over them.
    useEffect(() => {
        const gone = held.current !== null && !held.current.isConnected;

        if (gone && (document.activeElement === null || document.activeElement === document.body)) {
            const next = view !== "open" ? ".chat-start .button.gold" : matchMedia(touchPhone).matches ? ".chat-log" : "#chat-words";
            const other = view !== "open" ? '.chat-start [role="radio"][aria-checked="true"]' : ".chat-log";
            const taking = root.current?.querySelector<HTMLElement>(next) ?? root.current?.querySelector<HTMLElement>(other);
            // Into sight by the shortest way, clear of the dice's button: the browser's own way would put it in the window's middle, and why the chat ended out of it.
            taking?.focus({ preventScroll: true });
            taking?.scrollIntoView({ block: "nearest" });
        }
    });

    return {
        onFocusIn: (event: FocusEvent): void => {
            held.current = event.target instanceof Element ? event.target : null;
        },
        onFocusOut: (event: FocusEvent): void => {
            // The focus left for something else of the page; with nothing named it may be that its control is going away.
            if (event.relatedTarget instanceof Node && root.current?.contains(event.relatedTarget) !== true) {
                held.current = null;
            }
        },
    };
}
