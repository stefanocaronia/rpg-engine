// What an AI host reads in a campaign besides .mcp.json: AGENTS.md, opening with the start lines (D-97); CLAUDE.md, which imports it; Claude Code's settings,
// with its auto memory off, so that the master keeps nothing outside the campaign (D-242), the rpg server approved with its tools allowed (D-412) and no tasks in
// the background, so that the character agent answers within the master's turn (D-490), and the doorbell of the player's sentences (D-495); Codex's, with
// the rpg server and its memories off (D-362), and its hook that fences the character agent, trusted in Codex's own settings (T-256); the character agent, the
// agent the master calls to voice a character, in each host that has agents (D-490, D-580); Antigravity's and OpenCode's, each with the rpg server and the
// doorbell (D-578). Gemini CLI is no longer set up (D-493): a campaign's .gemini/ stays as it is.
import { createHash } from "node:crypto";
import { existsSync, lstatSync, readFileSync, realpathSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type HostId, hostIds } from "../core/hosts.ts";
import { samePath } from "../core/paths.ts";
import { files } from "../core/store.ts";
import { holdUnfenced, noteTrusted, trustedAt, unfencedChatOpen } from "./codex.ts";
import { refuseCampaignLinks } from "./find-campaign.ts";
import { efforts, readTextSetting } from "./settings.ts";

/** The files of the AI hosts at the top of a campaign, which are not the game's: a save leaves them as they are (SAV-2), Gemini CLI's of an older campaign too. */
export const hostFileNames = ["AGENTS.md", "CLAUDE.md", "CLAUDE.local.md", "GEMINI.md", "opencode.json"];

/** The engine's texts a campaign's host files carry: the start lines, and the character agent's instructions (D-490). */
export interface HostInstructions
{
    start: string;
    character: string;
    /** What Claude Code keeps of the chat as it summarizes it. */
    compact: string;
}

/** A file to write, with its new text; without one, a file that goes, as the character agent's when the master voices every character (D-490). */
interface HostFile
{
    path: string;
    text?: string;
}

/** Writes a host file, or takes it away when it has no text. */
export function writeHostFile(file: HostFile): void
{
    if (file.text === undefined) {
        files().remove(file.path);
    } else {
        files().write(file.path, file.text);
    }
}

// The marks around the start lines in AGENTS.md: rpg rewrites what lies between them, and the player's own text stays around them.
const startMark = "<!-- rpg: rpg keeps the lines up to the end mark up to date; the player's own instructions go after it. -->";
const endMark = "<!-- rpg: end -->";
const markedBlock = /^<!-- rpg: (?!end)[^\n]*\n[\s\S]*?^<!-- rpg: end[^\n]*$/m;

/** How a host starts the rpg server: on Windows through cmd. */
export function rpgServer(platform: string): { command: string; args: string[]; }
{
    return platform === "win32" ? { command: "cmd", args: ["/c", "rpg", "mcp"] } : { command: "rpg", args: ["mcp"] };
}

/**
 * The host files of a campaign that are missing or out of date, with the engine's texts given; a broken settings file of a host stops it with how to fix it.
 * Codex's character agent only with Codex's places given, where Codex trusts the campaign's fence.
 */
export function hostFileChanges(root: string, instructions: HostInstructions, platform: string, codex?: CodexPlaces): HostFile[]
{
    return hostFiles(root, instructions, platform, codex).map((file) => file()).filter((file) => file !== undefined);
}

/**
 * Brings the host files of a campaign up to date, as the MCP server starts: a file that cannot be read or written stays as it is, and none is written while a
 * folder they go in is a link, which the first command refuses with how to fix it. Codex's character agent only with Codex's places given, where Codex
 * trusts the campaign's fence and no chat runs without it, and taken away where not.
 */
export function refreshHostFiles(root: string, instructions: HostInstructions, platform: string, codex?: CodexPlaces): void
{
    try {
        refuseCampaignLinks(root);
    } catch {
        return;
    }

    for (const change of hostFiles(root, instructions, platform, codex)) {
        try {
            const file = change();

            if (file !== undefined) {
                writeHostFile(file);
            }
        } catch {
            // The game goes on with the file as it is.
        }
    }

    withdrawnRole(root, codex);
}

// Codex's role taken away again where a chat without the fence began while it was written, as another process's chat may (T-256).
function withdrawnRole(root: string, codex: CodexPlaces | undefined): void
{
    try {
        if (codex !== undefined && unfencedChatOpen(codex.home, root)) {
            files().remove(characterAgentPath(root, "codex"));
        }
    } catch {
        // The chat's own server took it away as it began.
    }
}

/**
 * Writes the master's effort the player chose where each host reads it, as config sets it (D-462); with `cleared`, takes it away, and each app keeps its own.
 * What could not be written, by file.
 */
export function writeEffortFiles(root: string, platform: string, cleared = false): string[]
{
    const effort: Effort | undefined = cleared ? "app" : chosenEffort(root);
    return [() => claudeSettingsFile(root, effort), () => codexConfigFile(root, platform, effort)].flatMap((change) => {
        try {
            const file = change();

            if (file !== undefined) {
                writeHostFile(file);
            }

            return [];
        } catch (error) {
            return [error instanceof Error ? error.message : String(error)];
        }
    });
}

/**
 * Whether the campaign has the character agent in each host that has agents (D-490, D-580): looked at as the MCP server starts, before it writes its host
 * files, it says whether the chat found the agent, as the hosts read their agents only when a chat starts. Codex's counts only with its fence trusted in
 * Codex's home as the chat started (T-256): without it, as in the first chat after an update, the agent would have every tool of the chat.
 */
export function hasCharacterAgent(root: string, platform: string, codexHome?: string): Record<HostId, boolean>
{
    const found = (host: HostId): boolean => files().fresh(characterAgentPath(root, host)) !== undefined && (host !== "codex" || codexFenceTrusted(root, platform, codexHome));
    return Object.fromEntries(hostIds.map((host) => [host, found(host)])) as Record<HostId, boolean>;
}

function hostFiles(root: string, instructions: HostInstructions, platform: string, codex: CodexPlaces | undefined): (() => HostFile | undefined)[]
{
    return [
        () => agentsFile(root, instructions.start),
        () => claudeServerFile(root, platform),
        () => claudeFile(root, instructions.compact),
        () => claudeSettingsFile(root),
        ...hostIds.map((host) => () => (host === "codex" ? codexRoleFile(root, platform, codex, instructions.character) : characterAgentFile(root, host, instructions.character))),
        () => codexConfigFile(root, platform),
        () => codexHooksFile(root, platform),
        () => antigravityServerFile(root, platform),
        () => antigravityHooksFile(root),
        () => openCodeConfigFile(root, platform),
        () => openCodePluginFile(root),
    ];
}

/**
 * Whether a host's rpg server, as a file of the campaign gives it, cannot start: its command or an argument names by a path a file that is not there, as the
 * folder of an engine moved or removed (D-596). The engine's own, rpg by name, never does.
 */
export function brokenServer(root: string, server: unknown): boolean
{
    if (!isObject(server)) {
        return false;
    }

    const command = Array.isArray(server.command) ? server.command : [server.command];
    const args = Array.isArray(server.args) ? server.args : [];
    return [...command, ...args].some((value) => typeof value === "string" && missingPath(root, value));
}

/** .mcp.json, where Claude Code finds the rpg server: added when missing, written again where it cannot start (D-596); the player's other servers stay. */
function claudeServerFile(root: string, platform: string): HostFile | undefined
{
    return serverFile(join(root, ".mcp.json"), root, platform, "Claude Code cannot be set up for the game in it");
}

/** Antigravity's servers for the campaign, in the format of .mcp.json, as Claude Code's. */
function antigravityServerFile(root: string, platform: string): HostFile | undefined
{
    return serverFile(join(root, ".agents", "mcp_config.json"), root, platform, "Antigravity cannot be set up for the game in it");
}

/**
 * A file of servers in the format of .mcp.json: the rpg server added when missing, and written again where it cannot start (D-596), keeping what else the
 * player set on it, as its environment; the player's own servers, and an rpg that starts, stay.
 */
function serverFile(path: string, root: string, platform: string, cannot: string): HostFile | undefined
{
    const text = files().fresh(path);
    const config = text === undefined ? {} : jsonObject(path, text, cannot);
    const servers = isObject(config.mcpServers) ? config.mcpServers : {};

    if (servers.rpg !== undefined && !brokenServer(root, servers.rpg)) {
        return undefined;
    }

    const rpg = { ...(isObject(servers.rpg) ? servers.rpg : {}), ...rpgServer(platform) };
    return { path, text: settingsText({ ...config, mcpServers: { ...servers, rpg } }) };
}

// Whether a command's word is a path to a file that is not there: a path has a separator past its first character, which "/c" or "rpg" has not.
function missingPath(root: string, value: string): boolean
{
    return /[\\/]/.test(value.slice(1)) && !existsSync(resolve(root, value));
}

/**
 * Antigravity's hooks for the campaign, under the key rpg, which is the engine's and is written again whenever it differs: before each tool, rpg --approve
 * lets the rpg server's tools run without asking, as Claude Code's and Codex's settings do (D-412), and asks for every other; at the end of each turn, the
 * doorbell (D-578). The player's own hooks stay beside them.
 */
function antigravityHooksFile(root: string): HostFile | undefined
{
    const path = join(root, ".agents", "hooks.json");
    const text = files().fresh(path);
    const hooks = text === undefined ? {} : jsonObject(path, text, "Antigravity cannot be set up for the game in it");
    const rpg = { PreToolUse: [{ matcher: ".*", hooks: [approveHook] }], Stop: [antigravityBellHook] };
    return JSON.stringify(hooks.rpg) === JSON.stringify(rpg) ? undefined : { path, text: settingsText({ ...hooks, rpg }) };
}

// Antigravity's hook that approves the rpg server's tools: it answers in about a second, as the hooks of a chat must.
const approveHook = { type: "command", command: "rpg --approve", timeout: 10 };

// Antigravity's Stop hook for the doorbell: it holds the turn's end until the player acts on the dashboard, writes in the chat or stops it; a day at most.
const antigravityBellHook = { type: "command", command: "rpg --listen antigravity", timeout: 86_400 };

/**
 * OpenCode's settings for the campaign: the rpg server beside the player's own, in OpenCode's format, keeping what the player set on it, as its environment.
 * Its tools need no permission: OpenCode's agent allows every tool unless told otherwise. The agent's own writing and editing of files is denied, and its
 * shell asks, so that the master writes the campaign only through the rpg tools, as for Gemini CLI (D-362); a permission the player set stays theirs.
 */
function openCodeConfigFile(root: string, platform: string): HostFile | undefined
{
    const path = join(root, "opencode.json");
    const text = files().fresh(path);
    const config = text === undefined ? {} : jsonObject(path, text, "OpenCode cannot be set up for the game in it");
    const mcp = isObject(config.mcp) ? config.mcp : {};
    const servers = isObject(mcp.servers) ? mcp.servers : {};
    const before = isObject(servers.rpg) ? servers.rpg : {};
    const { command, args } = rpgServer(platform);
    const rpg = { ...before, type: "local", command: [command, ...args] };
    // OpenCode's tools that write or edit a file, a patch too, all ask for edit; its shell writes files as well, and asks the player each time.
    const permission = config.permission === undefined ? openCodePermission : isObject(config.permission) ? { ...openCodePermission, ...config.permission } : config.permission;
    const wanted = { ...config, permission, mcp: { ...mcp, servers: { ...servers, rpg } } };
    return text !== undefined && JSON.stringify(wanted) === JSON.stringify(config) ? undefined : { path, text: settingsText(wanted) };
}

// What OpenCode's agent may do by itself in a campaign, where the player set nothing: no writing of files, and the shell only on the player's yes.
const openCodePermission = { edit: "deny", shell: "ask" };

/**
 * The engine's plugin for OpenCode, which runs no hooks of its own: on OpenCode's events it runs the doorbell after each turn, and sends its line to the
 * chat (D-578). Its source is in the package, under a name no host reads there; written again whenever it differs.
 */
function openCodePluginFile(root: string): HostFile | undefined
{
    const path = join(root, ".opencode", "plugins", "rpg.js");
    openCodePlugin ??= readFileSync(new URL("../../plugins/opencode.js", import.meta.url), "utf8");
    return files().fresh(path) === openCodePlugin ? undefined : { path, text: openCodePlugin };
}

let openCodePlugin: string | undefined;

/**
 * Codex's hooks for the campaign: before each tool that is not the rpg server's, rpg --approve codex refuses the character agent, which Codex starts with
 * every tool of the chat (T-256); the rpg server's own tools the server lets it only look with (D-580). Written again whenever it differs; the player's own
 * hooks stay beside it, and a PreToolUse of theirs that is no list stays theirs.
 */
function codexHooksFile(root: string, platform: string): HostFile | undefined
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

function codexHooksPath(root: string): string
{
    return join(root, ".codex", "hooks.json");
}

function isCodexFence(group: unknown): boolean
{
    return isObject(group) && Array.isArray(group.hooks) && group.hooks.some((hook) => isObject(hook) && typeof hook.command === "string" && hook.command.endsWith(codexFenceCommand));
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

/** Where Codex keeps its settings, and the engine's data folder, where rpg notes when it trusted Codex's fence and the chats of Codex without it (T-256). */
export interface CodexPlaces
{
    codexHome: string;
    home: string;
}

/** Codex's places as a context has them; none where it lacks either, as in the tests. */
export function codexPlaces(where: { codexHome?: string; home?: string; }): CodexPlaces | undefined
{
    return where.codexHome === undefined || where.home === undefined ? undefined : { codexHome: where.codexHome, home: where.home };
}

/**
 * Codex's trust in the campaign's hook (T-256), without which Codex skips it without a word: its hash in Codex's own settings, under the keys of `forms`, as
 * its /hooks screen writes it, and when rpg wrote each, noted; only where Codex keeps its home, so that a player without Codex gets no file of it.
 */
function writeCodexTrust(root: string, codex: CodexPlaces, platform: string, forms = rootForms(root, platform)): void
{
    const at = existsSync(codex.codexHome) ? codexFenceFound(root)?.at : undefined;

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

/** The campaign's fence in .codex/hooks.json, by its place among the hooks, which Codex's key of its trust names; undefined where it is not there. */
function codexFenceFound(root: string): { at: number; fence: unknown; } | undefined
{
    const hooksPath = codexHooksPath(root);
    const text = files().fresh(hooksPath);
    const hooks = text === undefined ? undefined : jsonObject(hooksPath, text, "Codex cannot be set up for the game in it", "run rpg init in the campaign again").hooks;
    const groups = isObject(hooks) && Array.isArray(hooks.PreToolUse) ? hooks.PreToolUse as unknown[] : [];
    const at = groups.findIndex(isCodexFence);
    return at === -1 ? undefined : { at, fence: groups[at] };
}

// Codex's key of its trust in the fence of the campaign opened as `form`: the folder as Codex was given it, its capitals as they were.
function fenceKey(form: string, at: number): string
{
    return `${codexHooksPath(form)}:pre_tool_use:${at}:0`;
}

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
 * for the chats after.
 */
export function codexChatFenced(root: string, platform: string, codex: CodexPlaces, given: string, born: number): boolean
{
    const form = givenRoot(root, given);
    const at = form === undefined ? undefined : codexFenceAt(root);

    if (form !== undefined && at !== undefined && (trustedAt(codex.home, fenceKey(form, at)) ?? 0) < born && codexFenceTrusted(root, platform, codex.codexHome, [form])) {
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

function codexFenceAt(root: string): number | undefined
{
    try {
        return codexFenceFound(root)?.at;
    } catch {
        return undefined;
    }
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

// The forms of a campaign's folder Codex may be opened with: as found, as it is on disk, and on Windows each with its drive's letter in either case.
function rootForms(root: string, platform: string): string[]
{
    const forms = [root, onDisk(root)];
    const drive = (form: string): string[] => (/^[a-z]:/i.test(form) ? [form[0].toUpperCase() + form.slice(1), form[0].toLowerCase() + form.slice(1)] : [form]);
    return platform === "win32" ? forms.flatMap(drive) : forms;
}

function onDisk(path: string): string
{
    try {
        return realpathSync.native(path);
    } catch {
        return path;
    }
}

/**
 * Whether Codex's home trusts the campaign's fence as it is now: the engine's own fence in .codex/hooks.json, and its hash in Codex's settings under the key of
 * each of `forms`, the folder as Codex may be opened with it.
 */
function codexFenceTrusted(root: string, platform: string, codexHome: string | undefined, forms = rootForms(root, platform)): boolean
{
    try {
        const found = codexHome === undefined ? undefined : codexFenceFound(root);
        const settings = codexHome === undefined ? undefined : files().fresh(join(codexHome, "config.toml"));
        const fence = codexFence(platform);
        return found !== undefined && settings !== undefined && JSON.stringify(found.fence) === JSON.stringify(fence)
            && forms.every((form) => withHookTrust("", settings, fenceKey(form, found.at), codexHookHash(fence)) === settings);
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

/**
 * Brings up to date the engine's files outside any campaign, in the player's home: Antigravity's own servers, which its app reads for every folder (D-578),
 * when Antigravity is installed; and, given a campaign and Codex's home, Codex's trust in the campaign's hook (T-256), then, given the character agent's
 * instructions, Codex's character agent where Codex trusts it: never while a chat of Codex runs, which may have started with the fence skipped and would find the
 * agent. What could not be written, with how to fix it; undefined when all is in order.
 */
export function refreshUserHostFiles(userHome: string, platform: string, campaign?: { root: string; codex?: CodexPlaces; character?: string; }): string | undefined
{
    const changes = [
        () => (antigravityInstalled(userHome, platform) ? antigravityAppFile(userHome, platform) : undefined),
        () => {
            if (campaign?.codex !== undefined) {
                writeCodexTrust(campaign.root, campaign.codex, platform);
            }

            return undefined;
        },
        () => {
            if (campaign?.codex === undefined || campaign.character === undefined) {
                return undefined;
            }

            // Never through a folder of the campaign that is a link, which would write it somewhere else.
            refuseCampaignLinks(campaign.root);
            return codexRoleFile(campaign.root, platform, campaign.codex, campaign.character);
        },
    ];
    const problems = changes.flatMap((change) => {
        try {
            const file = change();

            if (file !== undefined) {
                writeHostFile(file);
            }

            return [];
        } catch (error) {
            return [error instanceof Error ? error.message : String(error)];
        }
    });

    if (campaign?.character !== undefined) {
        withdrawnRole(campaign.root, campaign.codex);
    }

    return problems.length === 0 ? undefined : problems.join("\n");
}

/** Whether Antigravity is installed for the player: its app's folder or its command line's in the home, or its program. */
function antigravityInstalled(userHome: string, platform: string): boolean
{
    const program = platform === "win32" ? join(userHome, "AppData", "Local", "agy", "bin", "agy.exe") : join(userHome, ".local", "bin", "agy");
    return [join(userHome, ".gemini", "antigravity"), join(userHome, ".gemini", "antigravity-cli"), program].some((path) => existsSync(path));
}

/**
 * Antigravity's own servers, which its app starts for every folder: the rpg server beside the player's, keeping what they set on it, as disabled tools or its
 * environment; outside a campaign it routes each conversation to the campaign it plays (D-578). An empty file holds no servers.
 */
function antigravityAppFile(userHome: string, platform: string): HostFile | undefined
{
    const path = join(userHome, ".gemini", "config", "mcp_config.json");

    if (existsSync(path) && !statSync(path).isFile()) {
        throw new Error(`${path} is a folder, not Antigravity's settings, so its app cannot be set up for the game: take it away, then run rpg init in the campaign again.`);
    }

    const text = files().fresh(path);
    const config = text === undefined || text.trim() === "" ? {} : jsonObject(path, text, "Antigravity's app cannot be set up for the game", "run rpg init in the campaign again");
    const servers = isObject(config.mcpServers) ? config.mcpServers : {};
    const before = isObject(servers.rpg) ? servers.rpg : {};
    const wanted = settingsText({ ...config, mcpServers: { ...servers, rpg: { ...before, ...rpgServer(platform) } } });
    return text === wanted ? undefined : { path, text: wanted };
}

/** An effort for the hosts' files (D-462): one the player chose, or app, the player's choice to take it away. */
type Effort = (typeof efforts)[number] | "app";

/** The master's effort the player chose (D-462), for each host's file; undefined when unset, and what the files hold stays. */
function chosenEffort(root: string): (typeof efforts)[number] | undefined
{
    const effort = readTextSetting(root, "effort");
    return efforts.find((one) => one === effort);
}

/** AGENTS.md with the start lines between rpg's marks: rewritten when they changed, put first when the file has none, as in a folder that already had one. */
function agentsFile(root: string, startLines: string): HostFile | undefined
{
    const path = join(root, "AGENTS.md");
    const text = files().fresh(path);
    const block = [startMark, startLines, endMark].join("\n");

    if (text === undefined) {
        return { path, text: `${block}\n` };
    }

    const lines = text.replace(/\r\n/g, "\n");
    const updated = markedBlock.test(lines) ? lines.replace(markedBlock, () => block) : `${block}\n\n${lines}`;
    return updated === lines ? undefined : { path, text: text.includes("\r\n") ? updated.replace(/\n/g, "\r\n") : updated };
}

// What every host's file of the character agent says of itself.
const agentHeader = "# Written by rpg, which writes it again as the game starts: a change made here does not last.";
const agentDescription = "Voices one character of the campaign at a key moment, knowing only what they know. Begin with their name, then the moment, as Voices says.";

/** Each host's file of the character agent: where it goes in a campaign, and its text with the agent's instructions. */
const characterAgents: Record<HostId, { path: string[]; text: (instructions: string) => string; }> = {
    // Claude Code's: it reads only its character's view, and not the campaign's CLAUDE.md, the master's instructions.
    claudeCode: {
        path: [".claude", "agents", "rpg-character.md"],
        text: (instructions) =>
            [
                "---",
                agentHeader,
                "name: rpg-character",
                `description: ${agentDescription}`,
                "tools: mcp__rpg__view",
                "model: inherit",
                "omitClaudeMd: true",
                "---",
                "",
                instructions,
                "",
            ].join("\n"),
    },
    // OpenCode's: every tool denied but execute and the rpg server's view, which OpenCode's subagents reach through execute.
    openCode: {
        path: [".opencode", "agents", "rpg-character.md"],
        text: (instructions) => {
            const rule = (action: string, effect: string): string[] => [`  - action: "${action}"`, '    resource: "*"', `    effect: ${effect}`];
            return [
                "---",
                agentHeader,
                `description: ${agentDescription}`,
                "mode: subagent",
                "permissions:",
                ...rule("*", "deny"),
                ...rule("execute", "allow"),
                ...rule("rpg_view", "allow"),
                "---",
                "",
                instructions,
                "",
                'Your tool: tools.rpg.view, called through execute, as await tools.rpg.view({ as: "your name" }).',
                "",
            ].join("\n");
        },
    },
    // Codex's role, without its shell, apps, plugins and skills; an unknown key drops the whole role, and the server lets it only look (D-580).
    codex: {
        path: [".codex", "agents", "rpg-character.toml"],
        text: (instructions) =>
            [
                agentHeader,
                'name = "rpg-character"',
                `description = "${agentDescription}"`,
                // A literal string, so that a backslash in the instructions stays as written.
                "developer_instructions = '''",
                instructions,
                "'''",
                "",
                "[features]",
                "shell_tool = false",
                "apps = false",
                "plugins = false",
                "",
                "[skills]",
                "include_instructions = false",
                "",
                "[skills.bundled]",
                "enabled = false",
                "",
            ].join("\n"),
    },
    // Antigravity's subagent, which the player cannot pick as the main agent: of its own tools only the message to the master, so no file; MCP tools it keeps,
    // and the server lets it only look (D-580), while rpg --approve refuses it any other (T-256).
    antigravity: {
        path: [".agents", "agents", "rpg-character.md"],
        text: (instructions) =>
            [
                "---",
                agentHeader,
                "name: rpg-character",
                `description: ${agentDescription}`,
                "mainAgent: false",
                "subagent: true",
                "tools: [send_message]",
                "model: inherit",
                "---",
                "",
                instructions,
                "",
            ].join("\n"),
    },
};

function characterAgentPath(root: string, host: HostId): string
{
    return join(root, ...characterAgents[host].path);
}

/** The character agent in a host's format (D-490): the engine's, rewritten when it changed, and taken away when the player wants the master to voice every character. */
function characterAgentFile(root: string, host: HostId, instructions: string): HostFile | undefined
{
    const path = characterAgentPath(root, host);

    if (readTextSetting(root, "voices") === "master") {
        return files().fresh(path) === undefined ? undefined : { path };
    }

    const text = characterAgents[host].text(instructions);
    return files().fresh(path)?.replace(/\r\n/g, "\n") === text ? undefined : { path, text };
}

/**
 * Codex's character agent, only while Codex trusts the campaign's fence and no chat of the campaign runs without it (T-256): Codex starts it with every tool
 * of the chat, and reads its file at each start of it, so that one taken away fails to start in a chat whose fence Codex skips.
 */
function codexRoleFile(root: string, platform: string, codex: CodexPlaces | undefined, instructions: string): HostFile | undefined
{
    const path = characterAgentPath(root, "codex");

    if (codex === undefined || !codexFenceTrusted(root, platform, codex.codexHome) || unfencedChatOpen(codex.home, root)) {
        return files().fresh(path) === undefined ? undefined : { path };
    }

    return characterAgentFile(root, "codex", instructions);
}

/**
 * CLAUDE.md, which Claude Code reads, importing AGENTS.md, added first to one that does not; and what Claude Code keeps of the chat as it summarizes it,
 * between rpg's marks, rewritten when it changed and added last to a file that has none.
 */
function claudeFile(root: string, compact: string): HostFile | undefined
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
 * asks whether to use it, with "continue without" chosen, nor asks for each tool (D-412); a value already written there is the player's, and stays, but the
 * effort the player chose in the campaign (D-462).
 */
function claudeSettingsFile(root: string, effort = chosenEffort(root) as Effort | undefined): HostFile | undefined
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
        ...(effort === undefined || effort === "app" ? {} : { effortLevel: effort }),
    };

    if (effort === "app") {
        delete wanted.effortLevel;
    }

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

/**
 * Codex's settings for the campaign, read when the player trusts the folder: the rpg server, its tools approved and its calls waiting for the player's click
 * as long as the server does (D-412), with Codex's own home, where its queue takes the player's sentences (D-495), its memories and the master's reasoning
 * off; a table already written is the player's, and stays. The effort the player chose (D-462) is a key of the top, before the first table, where Codex
 * reads it; under a table it would belong to that table, and be ignored.
 */
function codexConfigFile(root: string, platform: string, effort = chosenEffort(root) as Effort | undefined): HostFile | undefined
{
    const path = join(root, ".codex", "config.toml");
    const before = files().fresh(path) ?? "";
    // The master's reasoning stays out of the player's sight (T-176); a value of the player's own stays.
    const hidden = /^\s*"?hide_agent_reasoning"?\s*=/m.test(before) ? before : withTopKey(before, "hide_agent_reasoning", "true");
    const text = effort === undefined ? hidden : withTopKey(hidden, "model_reasoning_effort", effort === "app" ? undefined : JSON.stringify(effort));
    const passed = withServerEnvironment(withServerCommand(text, root, platform));
    const server = rpgServer(platform);
    const tables: [string, string][] = [
        [
            "mcp_servers.rpg",
            `command = ${JSON.stringify(server.command)}\nargs = [${server.args.map((arg) => JSON.stringify(arg)).join(", ")}]\ntool_timeout_sec = 1800\ndefault_tools_approval_mode = "approve"\nenv_vars = [${
                serverEnvironment.map((name) => JSON.stringify(name)).join(", ")
            }]`,
        ],
        ["memories", "generate_memories = false\nuse_memories = false"],
    ];
    // A table's header with a comment after it is that table all the same.
    const missing = tables.filter(([name]) => !passed.split(/\r?\n/).some((line) => line.replace(/#.*$/, "").trim() === `[${name}]`));
    const parts = [passed.trimEnd(), ...missing.map(([name, body]) => `[${name}]\n${body}`)].filter((part) => part !== "");
    return missing.length === 0 && passed === before ? undefined : { path, text: `${parts.join("\n\n")}\n` };
}

// The variables Codex passes to the rpg server: its home, the table's mark of its own chat, and what reaching the network needs.
const serverEnvironment = ["CODEX_HOME", "RPG_TABLE_MASTER", "SSH_AUTH_SOCK", "HTTPS_PROXY", "HTTP_PROXY", "NO_PROXY", "https_proxy", "http_proxy", "no_proxy"];

/**
 * The rpg server's table with the engine's command and arguments in place of those that cannot start it (D-596), each on a line of its own; as it is when
 * they start it, or are written over several lines.
 */
function withServerCommand(text: string, root: string, platform: string): string
{
    const lines = text.split("\n");
    const start = lines.findIndex((line) => line.replace(/#.*$/, "").trim() === "[mcp_servers.rpg]");
    const next = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line));
    const end = next === -1 ? lines.length : next;
    const keyAt = (key: string): number => lines.findIndex((line, index) => start !== -1 && index > start && index < end && new RegExp(`^\\s*${key}\\s*=`).test(line));
    const commandAt = keyAt("command");
    const argsAt = keyAt("args");
    const strings = (at: number): string[] => (at === -1 ? [] : [...lines[at]!.matchAll(/"((?:[^"\\]|\\.)*)"|'([^']*)'/g)].map((match) => (match[1] === undefined ? match[2] ?? "" : JSON.parse(`"${match[1]}"`) as string)));
    const oneLine = (at: number): boolean => at === -1 || /^\s*args\s*=\s*\[.*\]\s*(#.*)?\r?$/.test(lines[at]!);

    if (commandAt === -1 || !oneLine(argsAt) || !brokenServer(root, { command: strings(commandAt)[0], args: strings(argsAt) })) {
        return text;
    }

    const server = rpgServer(platform);
    const ending = lines[commandAt]!.endsWith("\r") ? "\r" : "";
    const written = [`command = ${JSON.stringify(server.command)}${ending}`, `args = [${server.args.map((arg) => JSON.stringify(arg)).join(", ")}]${ending}`];
    return lines.flatMap((line, index) => (index === commandAt ? written : index === argsAt ? [] : [line])).join("\n");
}

/**
 * The rpg server's table of a campaign written before some of these variables, with those it lacks added to its env_vars, the player's own kept: without
 * RPG_TABLE_MASTER the chat's server never sits at the table. As it is when the table is missing or lacks nothing.
 */
function withServerEnvironment(text: string): string
{
    const lines = text.split("\n");
    const start = lines.findIndex((line) => line.replace(/#.*$/, "").trim() === "[mcp_servers.rpg]");

    if (start === -1) {
        return text;
    }

    const next = lines.findIndex((line, index) => index > start && /^\s*\[/.test(line));
    const end = next === -1 ? lines.length : next;
    const at = lines.findIndex((line, index) => index > start && index < end && /^\s*env_vars\s*=\s*\[.*\]\s*(#.*)?\r?$/.test(line));
    const given = at === -1 ? [] : [...lines[at]!.matchAll(/"([^"]*)"|'([^']*)'/g)].map((match) => match[1] ?? match[2] ?? "");
    const lacking = serverEnvironment.filter((name) => !given.includes(name));

    if (lacking.length === 0 || (at === -1 && lines.slice(start + 1, end).some((line) => /^\s*env_vars\s*=/.test(line)))) {
        return text;
    }

    const line = `env_vars = [${[...given, ...lacking].map((name) => JSON.stringify(name)).join(", ")}]${at !== -1 && lines[at]!.endsWith("\r") ? "\r" : ""}`;

    if (at !== -1) {
        return [...lines.slice(0, at), line, ...lines.slice(at + 1)].join("\n");
    }

    // After the table's last key, before the blank lines that part it from the next.
    let last = end - 1;

    while (last > start && lines[last]!.trim() === "") {
        last--;
    }

    return [...lines.slice(0, last + 1), line, ...lines.slice(last + 1)].join("\n");
}

/**
 * A TOML text with a key of its top set to a value written as TOML, before the first table, in place of the one there, quoted or not; without a value, the key taken away.
 * As it is when nothing changes.
 */
function withTopKey(text: string, key: string, value: string | undefined): string
{
    const plain = text.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n");
    const lines = plain.split("\n");
    // A table's header, its keys bare or quoted as [profiles."deep think"], not a line of an array that begins with a bracket.
    const firstTable = lines.findIndex((line) => /^\s*\[\[?\s*(?:[\w-]+|"[^"]*"|'[^']*')(?:\s*\.\s*(?:[\w-]+|"[^"]*"|'[^']*'))*\s*\]\]?\s*(#.*)?$/.test(line));
    const keyLine = new RegExp(`^\\s*"?${key}"?\\s*=`);
    const top = (firstTable === -1 ? lines : lines.slice(0, firstTable)).filter((line) => !keyLine.test(line));
    const rest = firstTable === -1 ? [] : lines.slice(firstTable);
    const head = [...(value === undefined ? [] : [`${key} = ${value}`]), ...top].join("\n").trimEnd();
    const joined = [head, rest.join("\n")].filter((part) => part.trim() !== "").join("\n\n");
    return joined.trimEnd() === plain.trimEnd() ? text : joined;
}

/** A host's settings file read as a JSON object; refused, with how to fix it and what to do `then`, when it is not one. */
function jsonObject(path: string, text: string, cannot: string, then = "try again"): Record<string, unknown>
{
    let settings: unknown;

    try {
        settings = JSON.parse(text.replace(/^\uFEFF/, ""));
    } catch {
        settings = undefined;
    }

    if (!isObject(settings)) {
        throw new Error(`${path} is not valid JSON, so ${cannot}. Fix it or remove it by hand, then ${then}.`);
    }

    return settings;
}

function isObject(value: unknown): value is Record<string, unknown>
{
    return value !== null && typeof value === "object" && !Array.isArray(value);
}

function settingsText(settings: object): string
{
    return `${JSON.stringify(settings, null, 2)}\n`;
}
