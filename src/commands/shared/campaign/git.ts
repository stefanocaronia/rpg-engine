// The campaign in its git repository (D-576): a commit at the start of a session, at each save and at each end of a scene (for an adventure written, after
// each answer of the co-author's, which the table asks for: T-456), then a push, as the settings say,
// with the changes of the copy online brought in first; and those changes at the player's asking (T-355).
import { join, resolve } from "node:path";
import { hostFileNames, inboxFolderName, portFileName, readSettings, sessionsFolderName } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { logFileName } from "../../../core/log.ts";
import { files } from "../../../core/store.ts";
import { commitFolder, GitError, type GitFailureKind, isRepository, pull, push, repositoryRoot, withEngineBlock } from "../../../git/index.ts";
import { importsFolderName } from "../../../importer/index.ts";
import { trialsFolderName } from "../../../trial/index.ts";
import { installMarkName } from "../books/adventures.ts";
import { copyChats } from "./chats.ts";
import { exportsFolderName, savesFolderName } from "./saves.ts";

/** What went wrong the last time git ran for a campaign, which the dashboard tells the player until a commit and a push go right (D-576). */
export interface GitProblem
{
    act: "commit" | "pull" | "push";
    why: string;
    /** The network, a sign-in the remote no longer takes, a remote that refused the push, or changes that clash, where git's words say which (D-598). */
    kind?: GitFailureKind;
}

/** Whether the campaign's folder is in a git repository: only then the settings of git count, and the dashboard shows them. */
export function isCampaignRepository(root: string): boolean
{
    return isRepository(root);
}

/** Whether the campaign's repository holds more than the campaign, its .git in a folder above: a push sends the player's other commits too. */
export function isInLargerRepository(root: string): boolean
{
    const found = repositoryRoot(root);
    return found !== undefined && found !== resolve(root);
}

/**
 * Commits the campaign's changes with `message`, then pushes them, as its settings of git say (D-576); nothing where they are off or the folder is no
 * repository. It never throws: what fails is kept for the dashboard. The commits of a campaign run one after the other.
 */
export function commitCampaign(root: string, message: string): Promise<void>
{
    return queued(root, () => commitNow(root, message, false));
}

/**
 * The player's Get the changes (T-355): in the same queue, a commit of the campaign, then the changes of its copy online brought in, then a push where its
 * settings push; where they only pull, the changes alone. It never throws: what fails is kept for the dashboard, as for a commit.
 */
export function pullCampaign(root: string): Promise<void>
{
    return queued(root, () => commitNow(root, "rpg: before getting the changes", true));
}

/** The commits still running, by campaign, and whether each pushes: what the command line waits for before it ends, saying so (D-576). */
export function gitUnderWay(): { root: string; pushes: boolean; done: Promise<void>; }[]
{
    return [...running].map(([root, done]) => ({ root, pushes: pushesTo(root), done }));
}

/** The commit at the start of a session: what the last one left, with its chats copied first when they go into the repository. */
export function commitSessionStart(root: string, context: Context): Promise<void>
{
    try {
        const settings = readSettings(root);

        if (settings["git-sessions"] === "in" && (settings.git === "commit" || settings.git === "push")) {
            copyChats(root, context);
        }
    } catch {
        // The commit goes on with the chats already copied.
    }

    return commitCampaign(root, `rpg: start of a session, ${context.now().toISOString().slice(0, 16).replace("T", " ")} UTC`);
}

/** What went wrong the last time git ran for the campaign; undefined when it went right, or has not run. */
export function gitProblem(root: string): GitProblem | undefined
{
    return problems.get(root);
}

// The commits under way, by campaign, and what went wrong with the last.
const running = new Map<string, Promise<void>>();
const problems = new Map<string, GitProblem>();

/** What the engine writes again whenever it likes, or the player keeps on this computer alone: never in the repository. */
function alwaysIgnored(): string[]
{
    // .gemini/ of the campaigns made before D-493, which it leaves on the disk.
    return [
        ".agents/",
        ".claude/",
        ".codex/",
        ".gemini/",
        ".opencode/",
        ".mcp.json",
        ...hostFileNames,
        `${inboxFolderName}/`,
        `${exportsFolderName}/`,
        `${importsFolderName}/`,
        `${trialsFolderName}/`,
        installMarkName,
        `${savesFolderName}/*.txt`,
        portFileName,
    ];
}

/** Runs `work` once what git does already for the campaign has ended. */
function queued(root: string, work: () => Promise<void>): Promise<void>
{
    const next = (running.get(root) ?? Promise.resolve()).then(work).finally(() => {
        if (running.get(root) === next) {
            running.delete(root);
        }
    });
    running.set(root, next);
    return next;
}

function pushesTo(root: string): boolean
{
    try {
        return readSettings(root).git === "push";
    } catch {
        return false;
    }
}

/** A commit, then, where the player asked or the settings push, the changes of the copy online brought in before the push, which they would refuse (T-355). */
async function commitNow(root: string, message: string, asked: boolean): Promise<void>
{
    let settings: ReturnType<typeof readSettings>;

    try {
        settings = readSettings(root);
    } catch {
        return;
    }

    if ((settings.git ?? "off") === "off" || !isRepository(root)) {
        return;
    }

    // A copy kept to look at: never a commit, nor the engine's .gitignore; the changes of the copy online only when the player gets them.
    if (settings.git === "pull") {
        if (asked) {
            await pullOnly(root);
        }

        return;
    }

    const saves = settings["git-saves"] === "in" ? [] : [`${savesFolderName}/`];
    const chats = settings["git-sessions"] === "in" ? [] : [`${sessionsFolderName}/`];
    const left = [...alwaysIgnored(), ...saves];
    let act: GitProblem["act"] = "commit";

    try {
        writeIgnore(root, [...left, ...chats].map((path) => `/${path}`));
        // What the .gitignore leaves out goes out of the repository too, had the player committed it before; but the chats already there stay as they are,
        // nothing new of them going in (T-482): the repository's copy of a chat may be the only one left.
        await commitFolder(root, message, left.map((path) => path.replace(/\/$/, "")), chats.map((path) => path.replace(/\/$/, "")));

        if (asked || settings.git === "push") {
            act = "pull";
            await pull(root, [logFileName]);
        }

        if (settings.git === "push") {
            act = "push";
            await push(root);
        }

        problems.delete(root);
    } catch (error) {
        keepProblem(root, act, error);
    }
}

/** The changes of the copy online brought in, with no commit before: what was not committed here comes back on top, or stays as it was where it clashes. */
async function pullOnly(root: string): Promise<void>
{
    try {
        await pull(root, [logFileName]);
        problems.delete(root);
    } catch (error) {
        keepProblem(root, "pull", error);
    }
}

/** What failed, kept for the dashboard. */
function keepProblem(root: string, act: GitProblem["act"], error: unknown): void
{
    const kind = error instanceof GitError ? error.kind : undefined;
    problems.set(root, { act, why: error instanceof Error ? error.message : String(error), ...(kind === undefined ? {} : { kind }) });
}

/** Writes the engine's block of the campaign's .gitignore, when it changes. */
function writeIgnore(root: string, lines: string[]): void
{
    const file = join(root, ".gitignore");
    const text = files().text(file);
    const written = withEngineBlock(text, lines);

    if (written !== text) {
        files().write(file, written);
    }
}
