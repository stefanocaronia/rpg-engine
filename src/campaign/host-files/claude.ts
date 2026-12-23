import { join } from "node:path";
import { isObject } from "../../core/objects.ts";
import { files } from "../../core/store.ts";
import { endMark, type HostFile, jsonObject, markedBlock, serverFile, settingsText, startMark } from "./file.ts";

/** .mcp.json, where Claude Code finds the rpg server: added when missing, written again where it cannot start (D-596); the player's other servers stay. */
export function claudeServerFile(root: string, platform: string): HostFile | undefined
{
    return serverFile(join(root, ".mcp.json"), root, platform, "Claude Code cannot be set up for the game in it");
}

/**
 * CLAUDE.md, which Claude Code reads, importing AGENTS.md, added first to one that does not; and what Claude Code keeps of the chat as it summarizes it,
 * between rpg's marks, rewritten when it changed and added last to a file that has none.
 */
export function claudeFile(root: string, compact: string): HostFile | undefined
{
    const path = join(root, "CLAUDE.md");
    const text = files().fresh(path);
    const block = [startMark, "## Compact Instructions", "", compact.trim(), endMark].join("\n");

    if (text === undefined) {
        return { path, text: `@AGENTS.md\n\n${block}\n` };
    }

    const lines = text.replace(/\r\n/g, "\n");
    const imported = lines.split("\n").some((line) => line.trim() === "@AGENTS.md") ? lines : `@AGENTS.md\n${lines}`;
    const updated = markedBlock.test(imported) ? imported.replace(markedBlock, () => block) : `${imported.trimEnd()}\n\n${block}\n`;
    return updated === lines ? undefined : { path, text: text.includes("\r\n") ? updated.replace(/\n/g, "\r\n") : updated };
}

/**
 * Claude Code's settings for the campaign: its auto memory off, and the rpg server of .mcp.json approved with its tools allowed, so that the first chat neither
 * asks whether to use it, with "continue without" chosen, nor asks for each tool (D-412); a value already written there is the player's, and stays, an
 * effortLevel too: the master's effort is chosen in the table's chat (D-647).
 */
export function claudeSettingsFile(root: string): HostFile | undefined
{
    const path = join(root, ".claude", "settings.json");
    const text = files().fresh(path);
    const settings = text === undefined ? {} : jsonObject(path, text, "Claude Code cannot be set up for the game in it");
    const permissions = isObject(settings.permissions) ? settings.permissions : {};
    const environment = isObject(settings.env) ? settings.env : {};
    const hooks = isObject(settings.hooks) ? settings.hooks : {};
    const wanted: Record<string, unknown> = {
        ...settings,
        autoMemoryEnabled: settings.autoMemoryEnabled ?? false,
        enabledMcpjsonServers: settings.enabledMcpjsonServers ?? ["rpg"],
        permissions: { ...permissions, allow: permissions.allow ?? ["mcp__rpg"] },
        // The character agent answers within the master's turn, never after it (D-490): no task of the chat runs in the background.
        env: { ...environment, CLAUDE_CODE_DISABLE_BACKGROUND_TASKS: environment.CLAUDE_CODE_DISABLE_BACKGROUND_TASKS ?? "1" },
        // The doorbell of the player's sentences on the dashboard (D-495), and the last scenes given back after a summary (D-618 (4)), each put back beside
        // the player's own hooks whenever it is missing.
        hooks: withHook(withHook(hooks, "Stop", { hooks: [bellHook] }), "SessionStart", { matcher: "compact", hooks: [scenesHook] }),
    };

    return text !== undefined && JSON.stringify(wanted) === JSON.stringify(settings) ? undefined : { path, text: settingsText(wanted) };
}

// Claude Code's Stop hook for the doorbell (D-495): it waits in the background from the end of each turn, and wakes the chat only for a sentence the player
// said on the dashboard; a day at most, until the next turn starts another.
const bellHook = { type: "command", command: "rpg --listen", asyncRewake: true, timeout: 86_400 };

// Claude Code's hook as it ends summarizing the chat: it gives the master back the last scenes word for word (D-618 (4)).
const scenesHook = { type: "command", command: "rpg --scenes", timeout: 30 };

/** Claude Code's hooks with rpg's `group` for `event` beside the player's own, where none of theirs runs its command; an event of theirs that is no list stays theirs. */
function withHook(hooks: Record<string, unknown>, event: string, group: { matcher?: string; hooks: { command: string; }[]; }): Record<string, unknown>
{
    const groups = hooks[event];

    if (groups !== undefined && !Array.isArray(groups)) {
        return hooks;
    }

    const command = group.hooks[0]?.command;
    const there = (groups ?? []).some((entry) => isObject(entry) && Array.isArray(entry.hooks) && entry.hooks.some((hook) => isObject(hook) && hook.command === command));
    return there ? hooks : { ...hooks, [event]: [...(groups ?? []), group] };
}
