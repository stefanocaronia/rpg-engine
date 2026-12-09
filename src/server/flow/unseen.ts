// The words the page sends the master unseen, as a click asking for a picture: the table marks them for the master alone, so that a host's copy of the chat,
// which keeps them as the player's, can be shown as the chat showed it, the table's line in their place and never their text. The mark is a short comment
// at their end, a few tokens the master reads, where the copies' readers keep the message as it is (they drop one that begins with a tag).
import type { LineMark } from "../dashboard/index.ts";

/** The words with the mark of unseen words at their end: the code of the table's line that stood in their place where there was one, and its page. */
export function markedUnseen(text: string, mark?: LineMark): string
{
    const page = mark?.values?.page;
    return `${text}\n<!-- unseen${mark?.code === undefined ? "" : ` ${mark.code}`}${page === undefined ? "" : `: ${page}`} -->`;
}

/**
 * What a player's message of a host's copy was, if the page sent it unseen: `false` where the player wrote it; else the table's line that stood in its place,
 * or null where none did. Before the mark, by the page's own sentences in English and the doorbell's.
 */
export function unseenWords(text: string): LineMark | null | false
{
    const marked = /<!-- unseen(?: ([a-z-]+)(?:: (.+?))?)? -->\s*$/.exec(text);

    if (marked !== null) {
        return marked[1] === undefined ? null : { code: marked[1], ...(marked[2] === undefined ? {} : { values: { page: marked[2] } }) };
    }

    const picture = /^The (?:player|author) asks you, from their dashboard, for a new picture of (.+?)\. Make it as this campaign makes its pictures/.exec(text);

    if (picture?.[1] !== undefined) {
        return { code: "picture-asked", values: { page: picture[1] } };
    }

    const checked = /^The author wrote the page (.+?) by hand on the adventure's document and asks you to check it\./.exec(text);

    if (checked?.[1] !== undefined) {
        return { code: "check-asked", values: { page: checked[1] } };
    }

    if (text.startsWith("The author asks you, from the adventure's document, for what it says is still missing:")) {
        return { code: "lack-asked" };
    }

    return olderUnseen.some((pattern) => pattern.test(text.trim())) ? null : false;
}

// Unseen words without a line of the table's, before the mark: a trial's end told to the co-author, and the doorbell, which OpenCode's plugin says as the
// player and a host's hook may head with a line of its own.
const olderUnseen = [
    /^The trial \d+, ".*", ended \(.*\)\. Read it with trial, action report, then report to the author as its instructions say\.$/s,
    /^(?:[^\n]*\n)?The player acted on the dashboard: call status to read what they did\.$/,
];
