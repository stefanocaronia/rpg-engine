// The pictures asked from the page (T-328): the table remembers each page asked and the picture it showed then, and as the campaign changes it says in the
// chat that the new one is ready, or why its making failed; one not heard of within a few minutes is forgotten without a word.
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

/** The campaign changed: each picture asked that came is said ready, each whose making failed since it was asked is said refused, with why; old ones go. */
export function picturesChanged(state: ChatState): void
{
    let said = false;

    for (const [page, asked] of state.pictures) {
        if (state.now() - asked.at > pictureWait) {
            state.pictures.delete(page);
            continue;
        }

        const now = state.options.picture?.(page);

        if (now !== undefined && now !== asked.before) {
            state.pictures.delete(page);
            tableLine(state, { text: `The picture of ${page} is ready.`, mark: { code: "picture-ready", values: { page } } });
            said = true;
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
