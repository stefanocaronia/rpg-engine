import { dirname } from "node:path";
import type { HostId } from "../../../core/hosts.ts";
import { samePath } from "../../../core/paths.ts";
import { files } from "../../../core/store.ts";
import { holdUnfenced, trustedAt } from "../../codex.ts";
import { characterAgentPath } from "../character-agents.ts";
import type { CodexPlaces } from "./places.ts";
import { codexFenceAt, codexFenceTrusted, fenceKey, onDisk, rootForms, trustedByTable, writeCodexTrust } from "./trust.ts";

/**
 * Whether a chat of Codex that starts now runs the campaign's fence, as far as the server can tell as it starts: trusted under every form of the folder it
 * knows (T-256). Where it does not, its process is noted as serving a chat without the fence, which keeps Codex's character agent away while it lives.
 */
export function codexChatStarts(root: string, platform: string, codex: CodexPlaces, host: HostId | undefined): boolean
{
    if (host !== "codex" || codexFenceTrusted(root, platform, codex.codexHome)) {
        return true;
    }

    holdUnfenced(codex.home, root, characterAgentPath(root, "codex"));
    return false;
}

/**
 * Whether Codex runs the campaign's fence in a chat started at `born` in the folder `given`, as Codex keeps it and keys its trust by (T-256): trusted under
 * that form before the chat started, as Codex reads its trust only then. Where it does not, as in a folder written with other capitals or the first chat after
 * an update, the process is noted as serving a chat without the fence, Codex's character agent goes, which then fails to start in it, and the trust is written
 * for the chats after; in a campaign to play, whose table gives its Codex the trust, under the campaign's folder in any form (T-532).
 */
export function codexChatFenced(root: string, platform: string, codex: CodexPlaces, given: string, born: number): boolean
{
    const form = givenRoot(root, given);
    const at = form === undefined ? undefined : codexFenceAt(root);
    // The table's Codex had the trust from its start: no time to compare.
    const trustedSince = (key: string): boolean => trustedByTable(root) || (trustedAt(codex.home, key) ?? 0) < born;

    if (form !== undefined && at !== undefined && trustedSince(fenceKey(form, at)) && codexFenceTrusted(root, platform, codex.codexHome, [form])) {
        return true;
    }

    // A folder that is the campaign's by no form rpg can tell, as one the chat started elsewhere, is taken as unfenced: its trust is not known.
    const role = characterAgentPath(root, "codex");
    const trust = (): void => (form === undefined ? undefined : writeCodexTrust(root, codex, platform, [...rootForms(root, platform), form]));

    for (const change of [() => holdUnfenced(codex.home, root, role), () => files().remove(role), trust]) {
        try {
            change();
        } catch {
            // The role goes all the same; the next start of the server says what the trust lacks.
        }
    }

    return false;
}

// The campaign's folder as `given` writes it, `given` being the folder or one inside it, by its name or as it is on disk, through a junction or a short name;
// undefined where it is neither.
function givenRoot(root: string, given: string): string | undefined
{
    const real = onDisk(root);

    for (let folder = given;; folder = dirname(folder)) {
        if (samePath(folder, root) || samePath(onDisk(folder), real)) {
            return folder;
        }

        if (dirname(folder) === folder) {
            return undefined;
        }
    }
}
