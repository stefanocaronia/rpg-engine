// `rpg --scenes`, Claude Code's hook as it ends summarizing a chat (D-618 (4)): it gives the master back the chat's last scenes word for word. In a chat the
// table opened, from the table's file of it; in one the player opened by hand, from Claude Code's record of it. It never fails a chat: on any error it says nothing.
import { findCampaign } from "../campaign/index.ts";
import { type ChatMessage, claudeCodeMessages, lastScenes } from "../chats/index.ts";
import { userDataFolder } from "../core/context.ts";
import { voicedText } from "./flow/index.ts";
import { readFlow, readLastChat } from "./table/index.ts";

/** Reads the hook's input and prints the scenes for Claude Code to add to the chat; nothing where there are none, or anything fails. */
export async function scenesHere(environment: Record<string, string | undefined> = process.env, home = userDataFolder()): Promise<void>
{
    try {
        let input = "";

        for await (const chunk of process.stdin) {
            input += String(chunk);
        }

        const text = scenesAfterSummary(input, environment, home);

        if (text !== "") {
            process.stdout.write(JSON.stringify({ hookSpecificOutput: { hookEventName: "SessionStart", additionalContext: text } }));
        }
    } catch {
        // A hook that fails would show the player an error for nothing they can mend: the chat goes on without its scenes.
    }

    process.exitCode = 0;
}

/**
 * The scenes for the hook's `input`, Claude Code's JSON: from the table's file of the chat where the table opened it (`RPG_TABLE_MASTER` in `environment`),
 * else from the chat's transcript; empty for a start that is no summary's, or where there is nothing to give.
 */
export function scenesAfterSummary(input: string, environment: Record<string, string | undefined>, home: string): string
{
    const hook = JSON.parse(input) as { source?: unknown; cwd?: unknown; transcript_path?: unknown; };

    if (hook.source !== undefined && hook.source !== "compact") {
        return "";
    }

    const table = environment.RPG_TABLE_MASTER !== undefined && typeof hook.cwd === "string" ? tableMessages(hook.cwd, home) : [];

    if (table.length > 0) {
        return lastScenes(table, "table");
    }

    return typeof hook.transcript_path === "string" ? lastScenes(claudeCodeMessages(hook.transcript_path), "transcript") : "";
}

/** The player's and the master's messages of the table's chat in the campaign at `folder`, as its file keeps them; none where it has none. */
function tableMessages(folder: string, home: string): ChatMessage[]
{
    const root = findCampaign(folder);
    const flow = root === undefined ? undefined : readLastChat(home, root)?.flow;

    if (root === undefined || flow === undefined) {
        return [];
    }

    // The file keeps no time a message read back carries, which the scenes do not need.
    return readFlow(root, flow, Number.MAX_SAFE_INTEGER).messages.flatMap((message) => (message.from === "player" || message.from === "master" ? [{ who: message.from, at: "", text: voicedText(message) }] : []));
}
