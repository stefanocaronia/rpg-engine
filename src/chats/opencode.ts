// OpenCode's chats (T-482): all in one SQLite file, each session with the folder it was started in, its messages in order, and the parts of a message in a
// table of their own where the message does not hold them.
import { join } from "node:path";
import { type Chat, type ChatMessage, type ChatSource, joinedMessages } from "./chat.ts";
import { type ChatDatabase, readDatabase, samePlace } from "./read.ts";

/** OpenCode's database, where its data goes: XDG_DATA_HOME, or .local/share in the player's home, on every system. */
export function openCodeDatabase(environment: Record<string, string | undefined>, home: string): string
{
    return join(environment.XDG_DATA_HOME || join(home, ".local", "share"), "opencode", "opencode.db");
}

/** The chats OpenCode keeps of the campaign in `root`, in its database: those started in the campaign's folder, its subagents' left out. */
export function openCodeChats(database: string, root: string, platform: string): ChatSource[]
{
    const sessions = readDatabase(database, (opened) =>
        opened.rows(
            "select id, directory, max(time_updated, coalesce((select max(time_updated) from session_message where session_id = session_v2.id), 0)) as changed "
                + "from session_v2 where parent_id is null",
        )) ?? [];
    return sessions.flatMap((row): ChatSource[] => {
        const id = String(row.id);
        return samePlace(String(row.directory), root, platform)
            ? [{ host: "opencode", id, modified: () => Number(row.changed), read: () => readDatabase(database, (opened) => openCodeChat(opened, id)) }]
            : [];
    });
}

function openCodeChat(database: ChatDatabase, id: string): Chat
{
    const parts = new Map<string, string[]>();

    for (const part of database.rows("select message_id, data from session_part where session_id = ? and type = 'text' order by message_id, ordinal", id)) {
        const text = (JSON.parse(String(part.data)) as { text?: unknown; }).text;

        if (typeof text === "string") {
            parts.set(String(part.message_id), [...parts.get(String(part.message_id)) ?? [], text]);
        }
    }

    const rows = database.rows("select id, type, time_created, data from session_message where session_id = ? and type in ('user', 'assistant') order by seq", id);
    return { host: "opencode", id, messages: joinedMessages(rows.flatMap((row) => message(row, parts))) };
}

/** The player's words or the master's of a message, its own or in its parts; none for a tool or the master's reasoning. */
function message(row: Record<string, unknown>, parts: Map<string, string[]>): ChatMessage[]
{
    const data = JSON.parse(String(row.data)) as { text?: unknown; content?: unknown; };
    const at = new Date(Number(row.time_created)).toISOString();

    if (row.type === "user") {
        const text = typeof data.text === "string" ? data.text.trim() : "";
        return text === "" ? [] : [{ who: "player", at, text }];
    }

    const content = Array.isArray(data.content) ? data.content as { type?: unknown; text?: unknown; }[] : [];
    const own = content.flatMap((block) => (block.type === "text" && typeof block.text === "string" ? [block.text] : []));
    const texts = content.length === 0 ? parts.get(String(row.id)) ?? [] : own;
    return texts.map((text) => text.trim()).filter((text) => text !== "").map((text) => ({ who: "master", at, text }));
}
