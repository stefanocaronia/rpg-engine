// What the page asks the master of its chat from a control of its own (T-328), as a new picture: a sentence sent to the master alone, never in the chat's field;
// and the pictures they are making, asked so, which the page shows being drawn until the new one comes.
import { createContext } from "preact";
import { useCallback, useEffect, useMemo, useRef, useState } from "preact/hooks";
import type { SayNote } from "../api.ts";
import type { MasterShown } from "../data.ts";
import { worded } from "./chat.ts";

/** How the page asks the master, where it has a chat of its own: `send` the sentence, never shown in the chat; `waits`, why not now, as the chat is closed. */
export interface AskMaster extends Drawings
{
    /** The sentence to the master alone, with the note of what it asks, which the chat shows as the table's line; whether the table took it. */
    send(prompt: string, note?: SayNote): Promise<boolean>;
    waits?: string | undefined;
    /** Who asks, as the sentence names them: the author while an adventure is written. */
    asker: "player" | "author";
}

/** The pictures the master is making, asked from the page, by the page's name: kept above the views, so that one left and found again still shows it. */
export interface Drawings
{
    /** Each page drawn, with the addresses of the pictures it showed when asked: a picture there other than those is the new one. */
    drawing: ReadonlyMap<string, readonly string[]>;
    /** The picture of `page` asked, as it showed `pictures`. */
    draw(page: string, pictures: readonly string[]): void;
    /** The new picture of `page` shows, or it will not come. */
    drawn(page: string): void;
    /** Whether the master's turn that answers a request has not ended yet: what they do in it is drawing, whatever their tool. */
    answering: boolean;
}

/** The page's way to the master: none on a page with no chat of its own, and its controls that ask are not there. */
export const AskMasterContext = createContext<AskMaster | undefined>(undefined);

/** How long a picture shows being drawn at most: a maker that never answers never leaves it so. */
export const longestDrawing = 3 * 60_000;

/**
 * Where the master's turn that answers a picture asked for `page` stands, the request sent after message `from`: not begun or still running; ended without a
 * word, as they were told to make it; or over, as they wrote why it could not be made, the turn failed or the chat ended.
 */
export function drawingTurn(shown: Pick<MasterShown, "chat" | "messages"> | undefined, page: string, from: number): "running" | "silent" | "over"
{
    if (shown?.chat === undefined || shown.chat.state === "ended") {
        return "over";
    }

    const messages = shown.messages;

    // The table said the picture came, or why it failed.
    if (messages.some((message) => message.id > from && message.from === "table" && pictureNews(message) && message.values?.page === page)) {
        return "over";
    }

    const noted = messages.findIndex((message) => message.id > from && asked(message, page));

    if (noted < 0) {
        return "running";
    }

    // The turn's messages: those after the note, until the player's next words or the page's next request.
    const after = messages.slice(noted + 1);
    const next = after.findIndex((message) => message.from === "player" || asked(message) || (message.from === "table" && (message.code === "lack-asked" || message.code === "check-asked")));
    const turn = next < 0 ? after : after.slice(0, next);

    if (next < 0 && shown.chat.state === "turn") {
        return "running";
    }

    return turn.some((message) => (message.from === "table" && !pictureNews(message)) || (message.from === "master" && worded(message.text))) ? "over" : "silent";
}

/** The pictures being drawn, until each shows, the master says it will not, or `longestDrawing` passes; `shown`, the chat as the page reads it. */
export function useDrawings(shown: Pick<MasterShown, "chat" | "messages"> | undefined, now: () => number = Date.now): Drawings
{
    const [drawings, setDrawings] = useState<ReadonlyMap<string, Drawing>>(new Map());
    const latest = useRef(shown);
    latest.current = shown;

    const drawn = useCallback((page: string) => setDrawings((before) => without(before, (one) => one === page)), []);
    const draw = useCallback((page: string, pictures: readonly string[]) => {
        const from = Math.max(0, ...(latest.current?.messages ?? []).map((message) => message.id));
        setDrawings((before) => new Map(before).set(page, { pictures, from, until: now() + longestDrawing, silent: false }));
    }, [now]);

    // Each request's turn: ended in words, the picture will not come; ended silent, it comes, and the turns after say nothing of it.
    useEffect(() => {
        const next = new Map(drawings);

        for (const [page, one] of drawings) {
            const turn = drawingTurn(shown, page, one.from);

            if (turn === "over") {
                next.delete(page);
            } else if (turn === "silent" && !one.silent) {
                next.set(page, { ...one, silent: true });
            }
        }

        if (next.size !== drawings.size || [...next].some(([page, one]) => drawings.get(page) !== one)) {
            setDrawings(next);
        }
    }, [shown, drawings]);

    // Never for ever.
    useEffect(() => {
        if (drawings.size === 0) {
            return undefined;
        }

        const soonest = Math.min(...[...drawings.values()].map((one) => one.until));
        const timer = setTimeout(() => setDrawings((before) => without(before, (_page, one) => one.until <= now())), Math.max(0, soonest - now()) + 50);
        return () => clearTimeout(timer);
    }, [drawings, now]);

    const drawing = useMemo(() => new Map([...drawings].map(([page, one]) => [page, one.pictures])), [drawings]);
    return { drawing, draw, drawn, answering: [...drawings.values()].some((one) => !one.silent) };
}

interface Drawing
{
    pictures: readonly string[];
    from: number;
    until: number;
    silent: boolean;
}

// A line of the table's of how a picture asked from the page went, as it came or failed: of no turn's.
function pictureNews(message: MasterShown["messages"][number]): boolean
{
    return message.from === "table" && (message.code === "picture-ready" || message.code === "picture-refused");
}

// A note of the page's asking for a picture, of `page` or of any.
function asked(message: MasterShown["messages"][number], page?: string): boolean
{
    return message.from === "table" && message.code === "picture-asked" && (page === undefined || message.values?.page === page);
}

// The same drawings without those `gone` says, the same map where none is.
function without(drawings: ReadonlyMap<string, Drawing>, gone: (page: string, one: Drawing) => boolean): ReadonlyMap<string, Drawing>
{
    const kept = [...drawings].filter(([page, one]) => !gone(page, one));
    return kept.length === drawings.size ? drawings : new Map(kept);
}
