// Git in a folder, through the git of this computer: whether the folder is in a repository, a commit of its changes, a pull, a push, its remotes, and a sign-in given
// to git's own credential helper (D-598). It never asks anything: a git that would ask for a password or a passphrase fails instead, and says why.
import { spawn } from "node:child_process";
import { randomUUID } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { stopTree } from "../core/process.ts";
import { Refusal } from "../core/refusal.ts";
import { withEngineBlock } from "./block.ts";

/** Whether `folder` is inside a git repository: it, or a folder above it, holds a .git. Git itself need not be installed. */
export function isRepository(folder: string): boolean
{
    return repositoryRoot(folder) !== undefined;
}

/** The folder of the repository `folder` is in, the one that holds the .git: it or one above it; undefined outside any. */
export function repositoryRoot(folder: string): string | undefined
{
    for (let current = resolve(folder);; current = dirname(current)) {
        // A folder, or a file in a worktree or a submodule.
        if (existsSync(join(current, ".git"))) {
            return current;
        }

        if (dirname(current) === current) {
            return undefined;
        }
    }
}

/**
 * Commits every change under `folder`, and only there, with `message`, `left` (paths in it) taken out of the repository but left on the disk, and `frozen`
 * (paths in it) left in the repository as they are, nothing of them added, changed or taken out: true when there was a change, false when there was none. The commit is made on an index of its own, so that what the player staged elsewhere stays staged and out of it;
 * then the repository's index follows it under `folder`. It throws with git's words.
 */
export async function commitFolder(folder: string, message: string, left: string[] = [], frozen: string[] = []): Promise<boolean>
{
    const own = { GIT_INDEX_FILE: join(tmpdir(), `rpg-git-index-${randomUUID()}`) };

    try {
        const before = await hasCommits(folder);

        if (before) {
            await git(folder, ["read-tree", "HEAD"], own);
        }

        await stageFolder(folder, left, before ? frozen : [], own);
        // The changes to HEAD, or in a repository with no commit yet whatever is staged.
        const changes = await git(folder, before ? ["diff", "--cached", "--name-only"] : ["ls-files"], own);

        if (changes.trim() === "") {
            return false;
        }

        await git(folder, ["commit", "--quiet", "--message", message], own);
    } finally {
        rmSync(own.GIT_INDEX_FILE, { force: true });
    }

    await stageFolder(folder, left, frozen);
    return true;
}

/** Pushes the branch of the repository of `folder` to where it is pushed. It throws with git's words. */
export async function push(folder: string): Promise<void>
{
    // A branch with no upstream yet gets the one of its name, as the player's first git push -u would.
    await git(folder, ["-c", "push.autoSetupRemote=true", "push", "--quiet"], await sshVariables(folder));
}

/**
 * Brings in the commits of the branch's upstream, made from another computer, the branch's own put after them (T-355): nothing where it has none yet, as
 * before its first push, or where the remote no longer has it. Where both changed the same lines, everything goes back as it was and it throws a conflict;
 * in `grown`, files of the folder that are only added to, as a log is, the lines of both stay, the upstream's first (T-646), unless one side took some out,
 * as a save given back does: then the two are different games, and clash.
 */
export async function pull(folder: string, grown: string[] = []): Promise<void>
{
    if (!await succeeds(folder, ["rev-parse", "--verify", "--quiet", "@{upstream}"])) {
        return;
    }

    try {
        await git(folder, ["fetch", "--quiet"], await sshVariables(folder));
    } catch (error) {
        if (error instanceof Error && /no such ref was fetched|couldn't find remote ref/i.test(error.message)) {
            return;
        }

        throw error;
    }

    if ((await git(folder, ["rev-list", "--count", "HEAD..@{upstream}"])).trim() === "0") {
        return;
    }

    const before = (await git(folder, ["rev-parse", "HEAD"])).trim();
    await keepLinesOfBoth(folder, await onlyAddedTo(folder, grown));

    try {
        await git(folder, ["rebase", "--fork-point", "--autostash", "--quiet", "@{upstream}"]);
    } catch (error) {
        // Stopped on a commit of this computer's: the rebase undone gives back the branch, and what was not committed, as they were.
        if (await isRebasing(folder)) {
            await git(folder, ["rebase", "--abort"]);
            throw conflict();
        }

        throw error;
    }

    // What was not committed, as a change elsewhere in a larger repository, clashing with what came: git leaves it in its stash, and it comes back.
    if ((await git(folder, ["diff", "--name-only", "--diff-filter=U"])).trim() !== "") {
        await git(folder, ["reset", "--quiet", "--hard", before]);
        await git(folder, ["stash", "pop", "--quiet", "--index"]).catch(() => {
            throw new GitError("git could not put back what was not committed: it is in git's stash; run git stash pop in the campaign's folder.");
        });
        throw conflict();
    }
}

/** What failed in git, as the dashboard tells it (D-598): the network, a sign-in GitHub no longer takes, a remote that refused the push, or changes that clash. */
export type GitFailureKind = "network" | "access" | "refused" | "conflict";

/** A failure of git: its words, with our fix where we know one, and its kind where it is one the dashboard tells apart. */
export class GitError extends Error
{
    readonly kind: GitFailureKind | undefined;

    constructor(message: string, kind?: GitFailureKind)
    {
        super(message);
        this.kind = kind;
    }
}

/** Whether git is on this computer: it answers. */
export async function hasGit(): Promise<boolean>
{
    try {
        await git(tmpdir(), ["--version"]);
        return true;
    } catch {
        return false;
    }
}

/** The remotes of the repository of `folder`, each by its name with the address it pushes to. It throws with git's words. */
export async function remotes(folder: string): Promise<{ name: string; url: string; }[]>
{
    const listed = await git(folder, ["remote", "-v"]);
    return [...listed.matchAll(/^(\S+)\t(.+) \(push\)$/gm)].map(([, name, url]) => ({ name, url }));
}

/** Makes `folder` a repository of its own, its first branch main. */
export async function makeRepository(folder: string): Promise<void>
{
    await git(folder, ["init", "--quiet", "--initial-branch=main"]);
}

/** Sets the remote `name` of the repository of `folder` to `url`: added where it has none of that name, else changed. */
export async function setRemote(folder: string, name: string, url: string): Promise<void>
{
    const known = (await remotes(folder)).some((remote) => remote.name === name);
    await git(folder, known ? ["remote", "set-url", name, url] : ["remote", "add", name, url]);
}

/** Gives the repository of `folder` who commits where git knows no one, in its own settings: the player's global ones, where they are, stay as they are. */
export async function giveIdentity(folder: string, name: string, email: string): Promise<void>
{
    for (const [key, value] of [["user.name", name], ["user.email", email]]) {
        if (await configValue(folder, key) === undefined) {
            await git(folder, ["config", key, value]);
        }
    }
}

/**
 * Whether git keeps passwords on this computer for `url` (D-598): a credential helper it asks there, as Git Credential Manager or the system's keychain;
 * not store, which writes them in clear in a file, nor cache, which forgets them in minutes.
 */
export async function keepsCredentials(folder: string, url: string): Promise<boolean>
{
    const helper = await configValue(folder, "credential.helper", url);
    return helper !== undefined && !/^(store|cache)(\s|$)/.test(helper);
}

/**
 * Gives git's credential helper the sign-in for the site of `url`, `login` with `token`, then asks for it back: it throws where the helper did not keep it.
 * The token goes only through git's input, never on a command line, and the engine keeps nothing of it.
 */
export async function keepCredential(folder: string, url: string, login: string, token: string): Promise<void>
{
    if (!/^[\w-]+$/.test(login) || !/^[\w-]+$/.test(token)) {
        throw new Refusal("The sign-in GitHub gave is not one git can keep: connect GitHub again.", "git-not-kept");
    }

    const site = new URL(url);
    const asked = `protocol=${site.protocol.replace(/:$/, "")}\nhost=${site.host}\nusername=${login}\n`;
    await git(folder, ["credential", "approve"], {}, `${asked}password=${token}\n\n`);
    const given = await git(folder, ["credential", "fill"], {}, `${asked}\n`).catch(() => "");

    if (!given.split(/\r?\n/).includes(`password=${token}`)) {
        throw new Refusal("git's credential helper did not keep the sign-in: install Git Credential Manager, or set credential.helper to your system's keychain, then connect GitHub again.", "git-not-kept");
    }
}

/** The ssh of the player, as GIT_SSH_COMMAND, GIT_SSH or core.sshCommand say, else ssh that never asks for a passphrase. */
async function sshVariables(folder: string): Promise<NodeJS.ProcessEnv>
{
    if (process.env.GIT_SSH_COMMAND !== undefined || process.env.GIT_SSH !== undefined) {
        return {};
    }

    const own = await configValue(folder, "core.sshCommand");

    if (own !== undefined) {
        // Their command kept; BatchMode only where it is OpenSSH's.
        return { GIT_SSH_COMMAND: /(^|[\\/])ssh(\.exe)?"?(\s|$)/i.test(own) ? `${own} -o BatchMode=yes` : own };
    }

    return { GIT_SSH_COMMAND: "ssh -o BatchMode=yes" };
}

/** A setting of git as it holds in `folder`, for the address `url` where given; undefined where it is unset or empty. */
async function configValue(folder: string, key: string, url?: string): Promise<string | undefined>
{
    try {
        const value = (await git(folder, ["config", ...(url === undefined ? ["--get", key] : ["--get-urlmatch", key, url])])).trim();
        return value === "" ? undefined : value;
    } catch {
        // Unset: git says so with a failure.
        return undefined;
    }
}

/** Stages every change under `folder`, `left` taken out and `frozen` back as the last commit has it, on the index `variables` name, or the repository's. */
async function stageFolder(folder: string, left: string[], frozen: string[], variables: NodeJS.ProcessEnv = {}): Promise<void>
{
    await git(folder, ["add", "--all", "--", "."], variables);

    if (left.length > 0) {
        await git(folder, ["rm", "-r", "--cached", "--quiet", "--ignore-unmatch", "--", ...left], variables);
    }

    // An excluding pathspec would name them, which git refuses where the .gitignore leaves them out.
    if (frozen.length > 0) {
        await git(folder, ["reset", "--quiet", "HEAD", "--", ...frozen], variables);
    }
}

/** Those of the files of `folder` that neither the branch nor its upstream took a line out of since they parted. */
async function onlyAddedTo(folder: string, paths: string[]): Promise<string[]>
{
    const kept: string[] = [];

    for (const path of paths) {
        const changes = [await git(folder, ["diff", "--numstat", "@{upstream}...HEAD", "--", path]), await git(folder, ["diff", "--numstat", "HEAD...@{upstream}", "--", path])];

        // Lines added, lines taken out, the file.
        if (changes.every((change) => change.trim() === "" || /^\d+\t0\t/.test(change))) {
            kept.push(path);
        }
    }

    return kept;
}

/**
 * Tells git to keep the lines of both sides in these files of `folder`, in the repository's own info/attributes: it holds whatever the commits brought in
 * have or lack, for a git pull by hand too, and nothing of it goes in the campaign.
 */
async function keepLinesOfBoth(folder: string, paths: string[]): Promise<void>
{
    const [prefix, attributes] = (await git(folder, ["rev-parse", "--show-prefix", "--git-path", "info/attributes"])).split(/\r?\n/);
    const file = resolve(folder, attributes);
    const text = existsSync(file) ? readFileSync(file, "utf8") : undefined;
    // A pattern: what is special in a folder's name is escaped, then the whole quoted, as a space would end it.
    const lines = paths.map((path) => `${JSON.stringify(`/${prefix}${path}`.replace(/[\\*?[]/g, "\\$&"))} merge=union`);
    const written = withEngineBlock(text, lines);

    if (written !== text) {
        mkdirSync(dirname(file), { recursive: true });
        writeFileSync(file, written);
    }
}

function hasCommits(folder: string): Promise<boolean>
{
    return succeeds(folder, ["rev-parse", "--verify", "--quiet", "HEAD"]);
}

/** Whether git ends well. */
async function succeeds(folder: string, args: string[]): Promise<boolean>
{
    try {
        await git(folder, args);
        return true;
    } catch {
        return false;
    }
}

/** Whether a rebase is under way in the repository of `folder`, of either of git's two kinds. */
async function isRebasing(folder: string): Promise<boolean>
{
    const paths = (await git(folder, ["rev-parse", "--git-path", "rebase-merge", "--git-path", "rebase-apply"])).split(/\r?\n/).filter((path) => path !== "");
    return paths.some((path) => existsSync(resolve(folder, path)));
}

/** Changes from another computer that clash with this one's, which the engine never merges by itself. */
function conflict(): GitError
{
    return new GitError(
        "the copy online and this computer changed the same lines of the campaign: nothing was lost, it stays here as it was and goes online no more until they are put together by hand; in the campaign's folder run git pull --rebase, settle each file it names, then git rebase --continue.",
        "conflict",
    );
}

// How long git may take before it is stopped: a push that waits on a network or on a question never answers.
const longest = 120_000;

// What a git that another git holds says: tried once more a moment later.
const heldByAnother = /index\.lock|cannot lock ref/i;

/**
 * What git printed, given `input` where it reads one, or an error with what it said and how to fix it when it failed, could not start or took too long;
 * once again when another git held it.
 */
async function git(folder: string, args: string[], variables: NodeJS.ProcessEnv = {}, input?: string): Promise<string>
{
    try {
        return await gitOnce(folder, args, variables, input);
    } catch (error) {
        if (!(error instanceof Error) || !heldByAnother.test(error.message)) {
            throw error;
        }

        await new Promise((done) => setTimeout(done, 500));
        return gitOnce(folder, args, variables, input);
    }
}

function gitOnce(folder: string, args: string[], variables: NodeJS.ProcessEnv, input: string | undefined): Promise<string>
{
    return new Promise((done, fail) => {
        // core.askPass emptied too: an askpass is a program that asks.
        const child = spawn("git", ["-c", "core.askPass=", ...args], {
            cwd: folder,
            env: { ...quietEnvironment(), ...variables },
            windowsHide: true,
            stdio: ["pipe", "pipe", "pipe"],
        });
        // Its input, empty where it reads none. A git that never reads it, or one that could not start, closes it early: that is said by its end, never by the pipe.
        child.stdin.on("error", () => undefined);
        child.stdin.end(input ?? "");
        let out = "";
        let said = "";
        let settled = false;

        const settle = (work: () => void): void => {
            if (!settled) {
                settled = true;
                clearTimeout(timer);
                work();
            }
        };

        // A git stopped answers at once: its hooks, ssh or the remote's helper may keep its pipes open long after.
        const timer = setTimeout(() => {
            stopTree(child.pid, "SIGKILL");
            child.stdout.destroy();
            child.stderr.destroy();
            settle(() => fail(new Error(`git ${args[0]} took longer than ${longest / 60_000} minutes and was stopped: look at the network, or at a hook of the repository that waits.`)));
        }, longest);
        child.stdout.on("data", (chunk: Buffer) => (out += chunk.toString("utf8")));
        child.stderr.on("data", (chunk: Buffer) => (said += chunk.toString("utf8")));
        child.on("error", (error) => settle(() => fail(new Error(`git could not start (${error.message}): install git, or turn git off in the settings.`))));
        child.on("close", (code) => settle(() => (code === 0 ? done(out) : fail(gitFailure(said || out, args[0])))));
    });
}

/**
 * What git said when it failed, its errors and hints, with our own fix for the failures a player meets most, and the kind the dashboard tells apart (D-598):
 * the network, a sign-in the remote no longer takes, or a remote that refused the push.
 */
function gitFailure(said: string, command: string): GitError
{
    const lines = said.split(/\r?\n/).map((line) => line.trim()).filter((line) => line !== "");
    const told = lines.filter((line) => /^(fatal|error|hint|remote|!):?/i.test(line) && !/^remote: (counting|compressing|enumerating|total)/i.test(line));
    const gitSaid = (told.length > 0 ? told : lines.slice(0, 6)).join(" ") || `git ${command} stopped`;

    if (/please tell me who you are|author identity unknown/i.test(said)) {
        return new GitError('git does not know who commits: run git config user.name "Your Name" and git config user.email "you@example.com" in the campaign\'s folder.');
    }

    if (/could not resolve host|failed to connect|couldn't connect|could not connect to server|connection (timed out|refused|reset)|network is unreachable|operation timed out|recv failure/i.test(said)) {
        return new GitError(`git could not reach the remote (${firstFatal(lines) ?? gitSaid}): the campaign is safe on this computer; the engine pushes again at its next commit, once the network is back.`, "network");
    }

    if (/permission denied \(publickey/i.test(said)) {
        return new GitError("the remote does not accept this computer's SSH key: add the key to your account there; the engine never asks for its passphrase.");
    }

    if (/could not read (username|password)|cannot prompt|terminal prompts disabled|authentication failed|invalid username or (password|token)|returned error: 401/i.test(said)) {
        return new GitError("the remote no longer accepts this computer's sign-in, as when its access was taken away: for GitHub, sign in again from the dashboard's Settings, Campaign, Git.", "access");
    }

    if (/\[rejected\]|non-fast-forward|fetch first|updates were rejected/i.test(said)) {
        return new GitError(
            "the remote has commits this campaign lacks, made from another computer or on its site: the engine never merges or overwrites them; bring them in with git pull in the campaign's folder, and the next push goes.",
            "refused",
        );
    }

    if (/\[remote rejected\]|repository not found|permission to .* denied|returned error: 403|hook declined|protected branch/i.test(said)) {
        return new GitError(`the remote refused the push: ${gitSaid}`, "refused");
    }

    if (/has no upstream branch/i.test(said)) {
        return new GitError("the branch has no upstream yet: run git push -u origin with the branch's name once in the campaign's folder.");
    }

    if (/no configured push destination|does not appear to be a git repository/i.test(said)) {
        return new GitError("the repository has no remote to push to: connect GitHub in the dashboard's Settings, Campaign, Git, or choose commit alone there.");
    }

    return new GitError(gitSaid);
}

/** The first line git began with fatal, without the word. */
function firstFatal(lines: string[]): string | undefined
{
    return lines.find((line) => /^fatal:/i.test(line))?.replace(/^fatal:\s*/i, "");
}

/** The environment of git: the one of this process, with every question it could ask turned into a failure. */
function quietEnvironment(): NodeJS.ProcessEnv
{
    return {
        ...process.env,
        GIT_TERMINAL_PROMPT: "0",
        GCM_INTERACTIVE: "never",
        GIT_ASKPASS: "",
        SSH_ASKPASS: "",
    };
}
