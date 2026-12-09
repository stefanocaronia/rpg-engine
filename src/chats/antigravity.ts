// Antigravity's chats (T-482): its list of them, a SQLite file with the folder each was started in, and each one's steps, a JSON line each, in a folder of
// its own; agy and the Antigravity app keep theirs apart, each in its own folder, alike.
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { type Chat, type ChatMessage, type ChatSource, joinedMessages } from "./chat.ts";
import { isFile, jsonLines, modifiedAt, readDatabase, samePlace } from "./read.ts";

/** Antigravity's folders of data in the player's home, agy's and the app's. */
export function antigravityFolders(home: string): string[]
{
    return [join(home, ".gemini", "antigravity-cli"), join(home, ".gemini", "antigravity")];
}

/** The chats Antigravity keeps of the campaign in `root`, in its folders of data: those started in the campaign's folder, its subagents' left out. */
export function antigravityChats(folders: string[], root: string, platform: string): ChatSource[]
{
    const seen = new Set<string>();
    return folders.flatMap((folder) => {
        const listed = readDatabase(join(folder, "conversation_summaries.db"), (database) => database.rows("select conversation_id, workspace_uris from conversation_summaries where step_count > 0 and parent_conversation_id = ''"));
        return (listed ?? []).flatMap((row): ChatSource[] => {
            const id = String(row.conversation_id);
            const path = join(folder, "brain", id, ".system_generated", "logs", "transcript_full.jsonl");

            // The app lists agy's chats too, whose steps only agy's folder keeps.
            if (seen.has(id) || !startedIn(row.workspace_uris, root, platform) || !isFile(path)) {
                return [];
            }

            seen.add(id);
            return [{ host: "antigravity", id, modified: () => modifiedAt(path), read: () => antigravityChat(path, id) }];
        });
    });
}

/** The player's and the master's messages of the Antigravity chat whose steps are in the file at `path`, in order. */
export function antigravityMessages(path: string): ChatMessage[]
{
    return joinedMessages(jsonLines(path).flatMap(message));
}

function antigravityChat(path: string, id: string): Chat
{
    return { host: "antigravity", id, messages: antigravityMessages(path) };
}

/** Whether a chat's folders, a JSON list of file URLs, hold the campaign's. */
function startedIn(uris: unknown, root: string, platform: string): boolean
{
    try {
        const list = JSON.parse(String(uris)) as unknown;
        return Array.isArray(list) && list.some((uri) => typeof uri === "string" && uri.startsWith("file:") && samePlace(fileURLToPath(uri), root, platform));
    } catch {
        return false;
    }
}

/** The player's words, inside the request Antigravity wraps them in, or the master's; none for a tool, its result, or what Antigravity says itself. */
function message(line: unknown): ChatMessage[]
{
    const step = line as { type?: unknown; content?: unknown; created_at?: unknown; };

    if (typeof step.content !== "string" || typeof step.created_at !== "string") {
        return [];
    }

    const at = step.created_at;

    if (step.type === "USER_INPUT") {
        const text = /<USER_REQUEST>([\s\S]*?)<\/USER_REQUEST>/.exec(step.content)?.[1]?.trim() ?? "";
        return text === "" ? [] : [{ who: "player", at, text }];
    }

    const text = step.content.trim();
    return step.type === "PLANNER_RESPONSE" && text !== "" ? [{ who: "master", at, text }] : [];
}
