import { join } from "node:path";
import { codexChatFenced, codexPlaces, findCampaign } from "../../campaign/index.ts";
import { codexThreadBirth, codexThreadFolder } from "../../chats/index.ts";
import type { Context } from "../../core/context.ts";
import { FileStore, withFiles } from "../../core/store.ts";

/**
 * Codex's character agent in this chat only where Codex runs its fence here, looked at under the folder Codex keeps of the chat's thread, from the files as
 * they are now: where it does not, the master voices everyone and the agent's role goes, so that it fails to start, while the chat's process lives (T-256).
 * Whether it was looked at: not while Codex has not yet written the thread's folder, which the next calls look for again.
 */
export function lookAtCodexFence(context: Context, chat: NonNullable<Context["chat"]>, thread: string): boolean
{
    try {
        const codex = codexPlaces(context);
        const root = findCampaign(context.folder);

        if (codex === undefined || root === undefined) {
            return true;
        }

        const born = codexThreadBirth(thread) ?? context.now().getTime();
        const given = codexThreadFolder(join(codex.codexHome, "sessions"), thread, new Date(born));

        if (given === undefined) {
            return false;
        }

        if (!withFiles(new FileStore(), () => codexChatFenced(root, context.platform, codex, given, born))) {
            chat.unfenced = true;
            context.characterAgents = { ...context.characterAgents, codex: false };
        }

        return true;
    } catch {
        // A folder that cannot be read leaves the chat as its start found it.
        return true;
    }
}

// The calls of a chat of Codex that look for its thread's folder: Codex writes it within a moment of the first turn, before the master's first call (T-256).
export const fenceTries = 5;
