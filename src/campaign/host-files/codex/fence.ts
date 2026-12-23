import { createHash } from "node:crypto";
import { join } from "node:path";
import { isObject } from "../../../core/objects.ts";
import { files } from "../../../core/store.ts";
import { type HostFile, jsonObject, settingsText } from "../file.ts";

/**
 * Codex's hooks for the campaign: before each tool that is not the rpg server's, rpg --approve codex refuses the character agent, which Codex starts with
 * every tool of the chat (T-256); the rpg server's own tools the server lets it only look with (D-580). Written again whenever it differs; the player's own
 * hooks stay beside it, and a PreToolUse of theirs that is no list stays theirs.
 */
export function codexHooksFile(root: string, platform: string): HostFile | undefined
{
    const path = codexHooksPath(root);
    const text = files().fresh(path);
    const config = text === undefined ? {} : jsonObject(path, text, "Codex cannot be set up for the game in it");
    const hooks = isObject(config.hooks) ? config.hooks : {};

    if (hooks.PreToolUse !== undefined && !Array.isArray(hooks.PreToolUse)) {
        return undefined;
    }

    const groups = (hooks.PreToolUse ?? []) as unknown[];
    const at = groups.findIndex(isCodexFence);
    const fence = codexFence(platform);
    const fenced = at === -1 ? [...groups, fence] : groups.map((group, index) => (index === at ? fence : group));
    const wanted = { ...config, hooks: { ...hooks, PreToolUse: fenced } };
    return text !== undefined && JSON.stringify(wanted) === JSON.stringify(config) ? undefined : { path, text: settingsText(wanted) };
}

// The names of Codex's tools that are not the rpg server's, those that do not begin with mcp__rpg__, without the look-ahead Codex's expressions lack: the rpg
// server's own calls of the master pass with no hook, which costs some tenths of a second at each call.
const notRpgTool = "^(?:[^m]|m[^c]|mc[^p]|mcp[^_]|mcp_[^_]|mcp__[^r]|mcp__r[^p]|mcp__rp[^g]|mcp__rpg[^_]|mcp__rpg_[^_]|.{0,9}$)";

/** Codex's hook that refuses the character agent its tools, as Codex reads it in .codex/hooks.json; on Windows through cmd, as Codex runs a hook in PowerShell, which may refuse rpg's own script. */
export function codexFence(platform: string): { matcher: string; hooks: { type: string; command: string; timeout: number; }[]; }
{
    // A hook that fails or times out lets the call through: a minute leaves room for a slow first start, as with an antivirus scanning it.
    return { matcher: notRpgTool, hooks: [{ type: "command", command: `${platform === "win32" ? "cmd /c " : ""}${codexFenceCommand}`, timeout: 60 }] };
}

const codexFenceCommand = "rpg --approve codex";

export function codexHooksPath(root: string): string
{
    return join(root, ".codex", "hooks.json");
}

/**
 * Codex's hash of a PreToolUse hook, by which its settings trust it: SHA-256 of the hook's identity as JSON with its keys sorted, the handler's async false and
 * its other unset fields left out, as Codex works it out (hook_hash in codex-rs/hooks).
 */
export function codexHookHash(group: { matcher: string; hooks: { type: string; command: string; timeout: number; }[]; }): string
{
    const [handler] = group.hooks;
    const identity = { event_name: "pre_tool_use", hooks: [{ async: false, command: handler.command, timeout: handler.timeout, type: handler.type }], matcher: group.matcher };
    return `sha256:${createHash("sha256").update(JSON.stringify(identity)).digest("hex")}`;
}

/** The campaign's fence in .codex/hooks.json, by its place among the hooks, which Codex's key of its trust names; undefined where it is not there. */
export function codexFenceFound(root: string): { at: number; fence: unknown; } | undefined
{
    const hooksPath = codexHooksPath(root);
    const text = files().fresh(hooksPath);
    const hooks = text === undefined ? undefined : jsonObject(hooksPath, text, "Codex cannot be set up for the game in it", "run rpg init in the campaign again").hooks;
    const groups = isObject(hooks) && Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse as unknown[] : [];
    const at = groups.findIndex(isCodexFence);
    return at === -1 ? undefined : { at, fence: groups[at] };
}

function isCodexFence(group: unknown): boolean
{
    return isObject(group) && Array.isArray(group.hooks) && group.hooks.some((hook) => isObject(hook) && typeof hook.command === "string" && hook.command.endsWith(codexFenceCommand));
}
