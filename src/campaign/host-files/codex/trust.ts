import { existsSync, lstatSync, realpathSync } from "node:fs";
import { join } from "node:path";
import { files } from "../../../core/store.ts";
import { noteTrusted } from "../../codex.ts";
import { campaignKind } from "../../settings/index.ts";
import { codexFence, codexFenceFound, codexHookHash, codexHooksPath } from "./fence.ts";
import type { CodexPlaces } from "./places.ts";

/**
 * Codex's trust in the campaign's fence for a chat the table opens with Codex (T-532), given to its process alone and never written in Codex's settings:
 * the fence's hash under the key of each form of the folder Codex may be given; none where the campaign lacks the engine's fence.
 */
export function codexFenceTrust(root: string, platform: string): Record<string, string> | undefined
{
    const at = codexFenceAt(root);
    const hash = codexHookHash(codexFence(platform));
    return at === undefined ? undefined : Object.fromEntries(rootForms(root, platform).map((form) => [fenceKey(form, at), hash]));
}

/**
 * Codex's trust in the campaign's hook (T-256), without which Codex skips it without a word: its hash in Codex's own settings, under the keys of `forms`, as
 * its /hooks screen writes it, and when rpg wrote each, noted; only where Codex keeps its home, so that a player without Codex gets no file of it, and only
 * for an adventure being written, whose author opens Codex by hand: a campaign to play is played at its table alone, which trusts it for its own Codex.
 */
export function writeCodexTrust(root: string, codex: CodexPlaces, platform: string, forms = rootForms(root, platform)): void
{
    const at = existsSync(codex.codexHome) && !trustedByTable(root) ? codexFenceFound(root)?.at : undefined;

    if (at === undefined) {
        return;
    }

    const path = join(codex.codexHome, "config.toml");
    const stats = lstatSync(path, { throwIfNoEntry: false });

    // A link, as of the player's dotfiles, stays theirs: a copy of its own in its place would part it from them.
    if (stats !== undefined && (stats.isSymbolicLink() || stats.nlink > 1)) {
        throw new Error(`${path} is a link to a file somewhere else, which rpg does not write, so the game's hook in Codex is not trusted: trust it in Codex's /hooks screen.`);
    }

    const before = files().fresh(path) ?? "";
    const hash = codexHookHash(codexFence(platform));
    const written: string[] = [];
    const after = [...new Set(forms)].map((form) => fenceKey(form, at)).reduce((text, key) => {
        const next = withHookTrust(path, text, key, hash);

        if (next !== text) {
            written.push(key);
        }

        return next;
    }, before);

    if (after !== before) {
        files().write(path, after);
        noteTrusted(codex.home, written, Date.now());
    }
}

// Whether Codex has its trust in the campaign's fence from the table alone: a campaign to play is played at its table (D-658), whose Codex the table starts
// with that trust for its process (T-532); a chat opened by hand in it plays nothing.
export function trustedByTable(root: string): boolean
{
    return campaignKind(root) === "game";
}

// Codex's key of its trust in the fence of the campaign opened as `form`: the folder as Codex was given it, its capitals as they were.
export function fenceKey(form: string, at: number): string
{
    return `${codexHooksPath(form)}:pre_tool_use:${at}:0`;
}

export function codexFenceAt(root: string): number | undefined
{
    try {
        return codexFenceFound(root)?.at;
    } catch {
        return undefined;
    }
}

// The forms of a campaign's folder Codex may be opened with: as found, as it is on disk, and on Windows each with its drive's letter in either case.
export function rootForms(root: string, platform: string): string[]
{
    const forms = [root, onDisk(root)];
    const drive = (form: string): string[] => (/^[a-z]:/i.test(form) ? [form[0].toUpperCase() + form.slice(1), form[0].toLowerCase() + form.slice(1)] : [form]);
    return platform === "win32" ? forms.flatMap(drive) : forms;
}

export function onDisk(path: string): string
{
    try {
        return realpathSync.native(path);
    } catch {
        return path;
    }
}

/**
 * Whether Codex trusts the campaign's fence as it is now: the engine's own fence in .codex/hooks.json, and, for an adventure being written, its hash in
 * Codex's settings under the key of each of `forms`, the folder as Codex may be opened with it; a campaign to play has it from its table (T-532).
 */
export function codexFenceTrusted(root: string, platform: string, codexHome: string | undefined, forms = rootForms(root, platform)): boolean
{
    try {
        const found = codexHome === undefined ? undefined : codexFenceFound(root);
        const fence = codexFence(platform);

        if (codexHome === undefined || found === undefined || JSON.stringify(found.fence) !== JSON.stringify(fence)) {
            return false;
        }

        if (trustedByTable(root)) {
            return true;
        }

        const settings = files().fresh(join(codexHome, "config.toml"));
        return settings !== undefined && forms.every((form) => withHookTrust("", settings, fenceKey(form, found.at), codexHookHash(fence)) === settings);
    } catch {
        return false;
    }
}

/**
 * A TOML text with Codex's trust of a hook, as Codex writes it, [hooks.state.'<key>'] with trusted_hash, in place of the one there. Refused, with what to do,
 * where the text holds the hooks' state another way, as a second table would break the file.
 */
function withHookTrust(path: string, text: string, key: string, hash: string): string
{
    const headers = [`[hooks.state.'${key}']`, `[hooks.state.${JSON.stringify(key)}]`];
    const lines = text.replace(/\r\n/g, "\n").split("\n");
    const at = lines.findIndex((line) => headers.some((header) => line.trim() === header || line.trim().startsWith(`${header} #`)));
    const trusted = `trusted_hash = ${JSON.stringify(hash)}`;
    const refused = new Error(`${path} holds the state of Codex's hooks in a form rpg does not change, so the game's hook in Codex is not trusted: trust it in Codex's /hooks screen.`);
    let updated: string;

    if (at !== -1) {
        const end = lines.findIndex((line, index) => index > at && line.trim().startsWith("["));
        const block = lines.slice(at + 1, end === -1 ? lines.length : end);

        // A multi-line string may hold a line that looks like a table's header, and the table would seem to end there.
        if (block.some((line) => line.includes('"""') || line.includes("'''"))) {
            throw refused;
        }

        const hashLine = block.findIndex((line) => /^\s*["']?trusted_hash["']?\s*=/.test(line));
        lines.splice(hashLine === -1 ? at + 1 : at + 1 + hashLine, hashLine === -1 ? 0 : 1, trusted);
        updated = lines.join("\n");
    } else if (holdsHookState(lines, key)) {
        throw refused;
    } else {
        updated = [lines.join("\n").trimEnd(), `${key.includes("'") ? headers[1] : headers[0]}\n${trusted}\n`].filter((part) => part !== "").join("\n\n");
    }

    return updated === text.replace(/\r\n/g, "\n") ? text : text.includes("\r\n") ? updated.replace(/\n/g, "\r\n") : updated;
}

// Whether the lines, comments left out, hold the hooks' state or this hook's key in another form than the table of their own: the hooks or their state as
// a value, a state under [hooks], or the key anywhere.
function holdsHookState(lines: string[], key: string): boolean
{
    const live = lines.filter((line) => !line.trim().startsWith("#"));
    const hooksTable = live.findIndex((line) => line.replace(/#.*$/, "").trim() === "[hooks]");
    const hooksEnd = live.findIndex((line, index) => index > hooksTable && line.trim().startsWith("["));
    const underHooks = hooksTable === -1 ? [] : live.slice(hooksTable + 1, hooksEnd === -1 ? live.length : hooksEnd);
    return live.some((line) => /^\s*hooks\s*(?:\.\s*state\s*)?=/.test(line) || line.includes(key) || line.includes(JSON.stringify(key).slice(1, -1)))
        || underHooks.some((line) => /^\s*state\s*=/.test(line));
}
