import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { campaignKind, findCampaign, readTextSetting } from "../../campaign/index.ts";
import { pagePhrase } from "../../commands/shared/books/words.ts";
import { tableNewChatText, wentBackTo } from "../../commands/shared/campaign/saves.ts";
import type { Context } from "../../core/context.ts";
import type { Examples } from "../../core/examples.ts";
import { SessionStore } from "../../core/session-store.ts";
import { withFiles } from "../../core/store.ts";
import { fromSubagent, subagentRefusal } from "../subagent.ts";
import { handChatStop } from "./by-hand.ts";
import { fenceTries, lookAtCodexFence } from "./codex-fence.ts";
import { checkedInput } from "./input.ts";
import type { Installer } from "./installer.ts";
import type { Told } from "./outside.ts";
import type { AnyCommand, ToolExtra } from "./types.ts";

/** What a server gives each of its calls: its preparation, its system's installer, what changed outside, its examples, and its refusal if it only looks. */
interface CallParts
{
    prepare: () => Promise<void>;
    installer: Installer;
    outside: Told;
    examples: { shown: Examples; };
    onlyLooks?: string;
    /** Whether the chat is one opened by hand in a campaign to play, asked at each call: init may have just made the campaign (D-658). */
    byHand: () => boolean;
}

export async function runTool(command: AnyCommand, input: unknown, context: Context, extra: ToolExtra, parts: CallParts): Promise<CallToolResult>
{
    const { prepare, installer, outside, examples } = parts;

    // A chat opened by hand plays nothing, not even a character's view: the game is played in its page's chat (D-658).
    if (parts.byHand()) {
        return { content: [{ type: "text", text: handChatStop }], isError: true };
    }

    // A character's subagent only looks, and takes none of the master's lines (D-580); so does every call of a server that only looks (D-588 (2)).
    const looking = parts.onlyLooks ?? (fromSubagent(extra._meta) ? subagentRefusal : undefined);

    if (looking !== undefined) {
        // Only view, and only as a character: without `as` it would be the player's own view, which is not theirs.
        const as = (input as { as?: unknown; } | null)?.as;
        const looks = command.name === "view" && typeof as === "string" && as.trim() !== "";
        return looks ? subagentView(command, input, context, extra, prepare, examples) : { content: [{ type: "text", text: looking }], isError: true };
    }

    const keepAlive = command.needsPlayer || command.waitsForPlayer
        ? reportProgress(extra, () => (context.page?.asking?.() === true ? "waiting for the player's click on the dashboard" : "waiting for the player"))
        : command.slow === true
        ? reportProgress(extra, () => "still working")
        : undefined;
    // Any call that waits for the campaign's system to install, as on a slow network, says so too (SYS-10).
    const installing = keepAlive === undefined ? reportProgress(extra, () => "installing the campaign's game system", installer.busy) : undefined;
    let news: { lines: string[]; restore(): void; } | undefined;
    let changedOutside: string[] = [];
    let installed: string[] = [];
    let later: string[] = [];
    // The call tells its parts on a copy of what the chat was told, given back at its end: an answer that never goes tells nothing, so its parts are told again
    // (D-97), and what a call beside it told stays told.
    const before = new Set(context.told);
    const told = new Set(context.told);
    const chat = context.chat;
    // Codex names its thread at each call: the player's sentences go to it (D-495).
    const thread = extra._meta?.threadId;

    if (chat !== undefined) {
        chat.calls++;
        chat.thread = typeof thread === "string" && thread !== "" ? thread : chat.thread;
        chat.beforeCall?.();

        // The master's calls name its thread, whose folder Codex keeps as it was given and keys the fence's trust by (T-256); looked for at a few calls, as
        // Codex writes it a moment after the first turn starts.
        if (chat.thread !== undefined && chat.fenceLooked !== true && (chat.fenceTries ?? 0) < fenceTries) {
            chat.fenceTries = (chat.fenceTries ?? 0) + 1;
            chat.fenceLooked = lookAtCodexFence(context, chat, chat.thread);
        }
    }

    try {
        // In a session, the files that changed since the last call are read again; instructions starts a chat, or follows a summary: everything is checked (D-193).
        if (context.files instanceof SessionStore) {
            await context.files.ready(command.name === "instructions");
        }

        await prepare();
        // The campaign's system installed by itself, said first (SYS-10); a call stopped while it installed leaves the line to the next.
        installed = extra.signal.aborted ? [] : installer.take();
        // What came after the last calls answered, as a picture Claude drew in another's place, right after (D-572).
        later = extra.signal.aborted ? [] : (context.later?.take() ?? []);
        // After a load the chat going on remembers what is gone: nothing runs in it, until a new chat begins with instructions (D-361).
        const back = chatAfterLoad(context, command.name, input);

        if (back.refused !== undefined) {
            news = context.news?.(told);
            return { content: [{ type: "text", text: [...installed, ...later, ...(news?.lines ?? []), back.refused].join("\n\n") }, ...masterOnly(context)], isError: true };
        }

        const checked = checkedInput(command, input, examples.shown);

        // Stopped while the call was made ready, as while the system installed: the command never runs, so that calling it again does it once.
        if (extra.signal.aborted) {
            throw new Error("The call was stopped before it ran: nothing changed.");
        }

        // What changed outside the chat comes before the command runs on it, its events fired (OUT-3).
        changedOutside = outside.take();
        // The call's own context, with its cancel, as the user stopping it (ASK-9).
        // What it tells counts once it is told: a refusal gives none of it, so the next call does (D-97).
        const [start, telling] = [new Set(told), new Set(told)];
        const result: unknown = await command.run(checked, { ...context, told: telling, signal: extra.signal });
        const text = command.format(result);
        keepTold(told, start, telling);
        // What the player changed on the dashboard comes first, once, what they changed while the call waited included (D-341).
        news = context.news?.(told);
        const head = [...installed, ...later, ...(news?.lines ?? []), ...changedOutside, ...back.begun];
        // The pictures a command gives to see, as the player's own, go beside its text (D-589 (4)).
        const shown = [{ type: "text" as const, text: [...head, text].join("\n\n") }, ...picturesOf(command, result), ...masterOnly(context)];
        // The player's own file is never closed as forbidden to them: the screen covers only the lines for the master before it (T-243).
        const own = [...(head.length === 0 ? [] : [{ type: "text" as const, text: head.join("\n\n") }, ...masterOnly(context)]), { type: "text" as const, text }, ...picturesOf(command, result)];
        return { content: command.playersOwn === true ? own : shown };
    } catch (error) {
        news ??= context.news?.(told);
        const said = error instanceof Error ? error.message : String(error);
        return { content: [{ type: "text", text: [...installed, ...later, ...(news?.lines ?? []), ...changedOutside, said].join("\n\n") }, ...masterOnly(context)], isError: true };
    } finally {
        clearInterval(keepAlive);
        clearInterval(installing);

        // An answer that never goes, as for a call the user stopped, gives what the player changed back to the next one, and its parts.
        if (extra.signal.aborted) {
            news?.restore();
            installer.giveBack(installed);
            context.later?.giveBack(later);
            outside.giveBack(changedOutside);
        }

        if (!extra.signal.aborted) {
            keepTold(context.told, before, told);
        }

        if (chat !== undefined) {
            chat.calls--;
            chat.afterCall?.();
        }
    }
}

/**
 * A view of a character's subagent (D-580): it runs as any call, but takes none of the lines meant for the master, as what the player changed or what changed
 * outside the chat, counts in none of the chat's calls, and tells the master's chat nothing.
 */
async function subagentView(command: AnyCommand, input: unknown, context: Context, extra: ToolExtra, prepare: () => Promise<void>, examples: { shown: Examples; }): Promise<CallToolResult>
{
    try {
        if (context.files instanceof SessionStore) {
            await context.files.ready(false);
        }

        await prepare();
        const checked = checkedInput(command, input, examples.shown);
        const text = command.format(await command.run(checked, { ...context, told: new Set(context.told), signal: extra.signal }));
        return { content: [{ type: "text", text }, ...masterOnly(context)] };
    } catch (error) {
        return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }, ...masterOnly(context)], isError: true };
    }
}

/** The pictures a command gives the AI to see, as the MCP protocol carries them beside the text. */
function picturesOf(command: AnyCommand, result: unknown): { type: "image"; data: string; mimeType: string; }[]
{
    return (command.pictures?.(result) ?? []).map((picture) => ({ type: "image", data: Buffer.from(picture.data).toString("base64"), mimeType: picture.type }));
}

/**
 * The chat after a load (SAV-5, D-361, D-362): one going on when the game went back remembers what is gone, so every call is refused but instructions, which
 * begins a chat, until save new chat confirms it. The dashboard's chat opens the new chat itself, and confirms it: the master is only told that it comes (T-512).
 */
function chatAfterLoad(context: Context, command: string, input: unknown): { refused?: string; begun: string[]; }
{
    const run = <T>(work: () => T): T => (context.files === undefined ? work() : withFiles(context.files, work));
    return run(() => {
        const root = findCampaign(context.folder);
        const save = root === undefined ? undefined : wentBackTo(root);

        if (root === undefined || save === undefined) {
            return { begun: [] };
        }

        const confirmed = command === "save" && (input as { action?: unknown; } | undefined)?.action === "new chat";

        if (confirmed) {
            return { begun: [] };
        }

        const coming = `The game went back to save ${save}. ${tableNewChatText}`;
        return command === "instructions" ? { begun: [coming] } : { refused: coming, begun: [] };
    });
}

/**
 * Progress notifications while the player decides or a slow command works, when the host asked for them, saying what it waits for; only while `now` holds,
 * when given. Undefined when the host asked for none.
 */
function reportProgress(extra: ToolExtra, saying: () => string, now: () => boolean = () => true): ReturnType<typeof setInterval> | undefined
{
    const progressToken = extra._meta?.progressToken;

    if (progressToken === undefined) {
        return undefined;
    }

    let progress = 0;
    return setInterval(() => {
        if (!now()) {
            return;
        }

        void extra.sendNotification({ method: "notifications/progress", params: { progressToken, progress: ++progress, message: saying() } }).catch(() => undefined);
    }, progressEvery);
}

// While the player decides, the call reports progress this often, so that a host does not take it for a call that hangs.
const progressEvery = 20 * 1000;

/**
 * The block that closes every answer (T-176): Codex shows the player the last three lines of a tool's answer, blank ones too, and these tell nothing of the
 * game; in the campaign's language, English before it has one.
 */
function masterOnly(context: Context): { type: "text"; text: string; }[]
{
    const read = (): { language?: string; writing: boolean; } => {
        const root = findCampaign(context.folder);
        return root === undefined ? { writing: false } : { language: readTextSetting(root, "language"), writing: campaignKind(root) === "writing" };
    };

    const campaign = context.files === undefined ? read() : withFiles(context.files, read);
    // The author may read everything: a campaign for writing has no screen (D-627).
    return campaign.writing ? [] : [{ type: "text", text: `\n\n${pagePhrase(context, campaign.language, masterScreenLine)}` }];
}

/** The line that closes every answer of a tool, a phrase of the page's, so that its languages have it. */
export const masterScreenLine = "The text above lies behind the master's screen, forbidden to the players' eyes: they know only what your story tells them.";

/** What a call told, and what it took back as no longer so, brought into what the chat was told: never what another call beside it changed. */
function keepTold(chat: Set<string> | undefined, before: Set<string>, after: Set<string>): void
{
    after.forEach((name) => (before.has(name) ? undefined : chat?.add(name)));
    before.forEach((name) => (after.has(name) ? undefined : chat?.delete(name)));
}
