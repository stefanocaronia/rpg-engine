import { files } from "../../../core/store.ts";
import { unfencedChatOpen } from "../../codex.ts";
import { characterAgentFile, characterAgentPath } from "../character-agents.ts";
import type { HostFile } from "../file.ts";
import type { CodexPlaces } from "./places.ts";
import { codexFenceTrusted } from "./trust.ts";

/**
 * Codex's character agent, only while Codex trusts the campaign's fence and no chat of the campaign runs without it (T-256): Codex starts it with every tool
 * of the chat, and reads its file at each start of it, so that one taken away fails to start in a chat whose fence Codex skips.
 */
export function codexRoleFile(root: string, platform: string, codex: CodexPlaces | undefined, instructions: string): HostFile | undefined
{
    const path = characterAgentPath(root, "codex");

    if (codex === undefined || !codexFenceTrusted(root, platform, codex.codexHome) || unfencedChatOpen(codex.home, root)) {
        return files().fresh(path) === undefined ? undefined : { path };
    }

    return characterAgentFile(root, "codex", instructions);
}
