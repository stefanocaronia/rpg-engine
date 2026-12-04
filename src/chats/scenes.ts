// The last scenes of a chat handed back to the master right after its host summarized the chat (D-618 (4)): the player's words and the master's, word for
// word, the newest that fit in what a Claude Code hook may add, with the words that tell the master what they are.
import type { ChatMessage } from "./chat.ts";

/** Where the scenes come from: the table's own file of its chat, or the host's record of a chat the player opened by hand. */
export type ScenesSource = "table" | "transcript";

/** The most characters a Claude Code hook adds to the chat: past them, the model reads only a file's path and a preview. */
export const mostScenesLength = 10_000;

const said: Record<ScenesSource, string> = { table: "as the table saved them", transcript: "as this chat recorded them" };

/**
 * The text that gives the master back the last scenes of `messages`, at most `most` characters, frame included: whole messages, the newest kept and the
 * oldest dropped first; of the first that does not fit, its last part, where the room left holds enough of it. Empty where there is no message.
 */
export function lastScenes(messages: ChatMessage[], source: ScenesSource, most = mostScenesLength): string
{
    const head = `[${source === "table" ? "Table" : "RPG Engine"}, not the player: the chat was just summarized. Below, word for word, are its last scenes `
        + `${said[source]}: the player's words and yours, without tools. They already happened: keep them as your memory of the scene; do not answer, retell `
        + `or mention them.]\n\n<last-scenes>\n`;
    const tail = "\n</last-scenes>";
    const room = most - head.length - tail.length;
    const lines = messages.map((message) => `[${message.who}] ${message.text}`);
    const kept = newestThatFit(lines, room);
    return kept.length === 0 ? "" : `${head}${kept.join(separator)}${tail}`;
}

const separator = "\n\n";
const cut = "…";
// The fewest characters of a message's last part worth handing back: less is a fragment.
const leastPart = 200;

/**
 * The newest lines whose total, with a separator between each two, fits in `room`; then, of the first that does not fit, its last part, marked as cut, so
 * that a long message leaves no room unused.
 */
function newestThatFit(lines: string[], room: number): string[]
{
    const kept: string[] = [];
    let used = 0;

    for (const line of [...lines].reverse()) {
        const gap = kept.length === 0 ? 0 : separator.length;

        if (used + gap + line.length > room) {
            const part = lastPart(line, room - used - gap);

            if (part !== undefined) {
                kept.unshift(part);
            }

            break;
        }

        kept.unshift(line);
        used += gap + line.length;
    }

    return kept;
}

/** The last part of a line that fits in `left` characters, its speaker kept and its start marked as cut; none where too little of it would fit. */
function lastPart(line: string, left: number): string | undefined
{
    const speaker = line.slice(0, line.indexOf("] ") + 2);
    const length = left - speaker.length - cut.length;
    return length < leastPart ? undefined : `${speaker}${cut}${line.slice(line.length - length)}`;
}
