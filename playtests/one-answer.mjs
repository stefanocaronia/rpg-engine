// What the player has read of the master's turn, kept in the session's folder, so that no paragraph reaches the player twice: a question shows the words of
// the turn so far, and the end of the turn only the rest.
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

/** A master's turn begins: nothing of it has been read yet. */
export function turnBegins(folder)
{
    mkdirSync(join(folder, "answers"), { recursive: true });
    writeFileSync(join(folder, "answers", "read.json"), "[]");
}

/**
 * What the player has not yet read of the master's words in this turn, which from now on they have: a question shows the words so far, and the end of the turn
 * only the rest, so that no paragraph reaches the player twice. By paragraphs, as the chat's messages split them.
 */
export function notYetRead(folder, text)
{
    const file = join(folder, "answers", "read.json");
    const read = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];
    const left = [...read];
    const unread = paragraphs(text).filter((paragraph) => {
        const index = left.indexOf(paragraph);

        if (index === -1) {
            return true;
        }

        left.splice(index, 1);
        return false;
    });
    mkdirSync(join(folder, "answers"), { recursive: true });
    writeFileSync(file, JSON.stringify([...read, ...unread]));
    return unread.join("\n\n");
}

function paragraphs(text)
{
    return text.split(/\n\s*\n/).map((paragraph) => paragraph.trim()).filter(Boolean);
}
