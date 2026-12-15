// The pictures said in the chat. Those asked from the page (T-328): the table remembers each page asked and the picture it showed then, and as the campaign
// changes it says in the chat that the new one is ready, or why its making failed; one not heard of within a few minutes is forgotten without a word. Those
// the master makes in a turn, however the player asked them (T-243): the log tells them, from the turn's start until a few minutes after its end.
import { tableLine } from "./record.ts";
import type { ChatState } from "./state.ts";

/** How long the table waits for a picture asked: a maker that never answers is forgotten. */
export const pictureWait = 3 * 60_000;

/** A picture of `page` was asked from the page: remembered with the one it shows now. */
export function pictureAsked(state: ChatState, page: string): void
{
    const before = state.options.picture?.(page);
    state.pictures.set(page, { ...(before === undefined ? {} : { before }), at: state.now() });
}

/** A turn of the master's begins: the pictures they make from now on are said ready, until `pictureWait` after the turn's end. */
export function turnPicturesBegin(state: ChatState): void
{
    if (state.options.picturesSet !== undefined) {
        state.made = { from: state.made?.from ?? state.now() };
    }
}

/** The master's turn ended: what it began may still come, as a maker gives a picture later. */
export function turnPicturesEnd(state: ChatState): void
{
    if (state.made !== undefined) {
        state.made.until = state.now() + pictureWait;
    }
}

/** Whether a picture is awaited, asked from the page or of a turn's; the campaign changed, the files read anew: one that came, or failed, is said in the chat. */
export function awaitsPictures(state: ChatState): boolean
{
    return state.pictures.size > 0 || (state.made !== undefined && (state.made.until === undefined || state.now() <= state.made.until));
}

/** The campaign changed: each picture the master made in a turn, or asked that came, is said ready, each whose making failed since it was asked is said refused, with why; old ones go. */
export function picturesChanged(state: ChatState): void
{
    let said = madeReady(state);

    for (const [page, asked] of state.pictures) {
        if (state.now() - asked.at > pictureWait) {
            state.pictures.delete(page);
            continue;
        }

        const now = state.options.picture?.(page);

        if (now !== undefined && now !== asked.before) {
            said = ready(state, page, now) || said;
            continue;
        }

        const why = state.options.pictureRefused?.(page, asked.at);

        if (why !== undefined) {
            state.pictures.delete(page);
            tableLine(state, { text: `The picture of ${page} could not be made: ${why}`, mark: { code: "picture-refused", values: { page, why } } });
            said = true;
        }
    }

    if (said) {
        state.options.changed();
    }
}

// The pictures the master set since the turn began, as the log tells them, each said ready once; the turn's watch ends a while after the turn.
function madeReady(state: ChatState): boolean
{
    const made = state.made;
    const set = state.options.picturesSet;

    if (made === undefined || set === undefined) {
        return false;
    }

    let said = false;

    for (const { page, at } of set(made.from)) {
        made.from = Math.max(made.from, at + 1);
        const now = state.options.picture?.(page);

        if (now !== undefined && (made.until === undefined || at <= made.until)) {
            said = ready(state, page, now) || said;
        }
    }

    if (made.until !== undefined && state.now() > made.until) {
        state.made = undefined;
    }

    return said;
}

// The picture `now` of `page` is said ready, once, and no longer awaited: whether it was said now. As the player sees the page: by what they saw of it,
// where they know it by sight alone, with where the page shows it; never where they do not see it, whose picture waits for when they will.
function ready(state: ChatState, page: string, now: string): boolean
{
    state.pictures.delete(page);
    const seen = state.options.pictureSeen === undefined ? { name: page } : state.options.pictureSeen(page);

    if (seen === undefined || state.picturesSaid.get(page) === now) {
        return false;
    }

    state.picturesSaid.set(page, now);
    const { name, ...where } = seen;
    tableLine(state, { text: `The picture of ${name} is ready.`, mark: { code: "picture-ready", values: { page: name, ...where } } });
    return true;
}
