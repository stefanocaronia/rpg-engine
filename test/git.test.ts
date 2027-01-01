// The campaign kept in git (D-576): the engine's block of the .gitignore, then commits and pushes with the git of this computer, on a repository of its own.
import { execFileSync } from "node:child_process";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { gitQuestions, setupQuestions, shownPlayerSettings } from "../src/commands/config/dashboard.ts";
import { commitCampaign, gitProblem, gitUnderWay, pullCampaign } from "../src/commands/shared/campaign/git.ts";
import type { Context } from "../src/core/context.ts";
import { isRepository, withEngineBlock } from "../src/git/index.ts";
import { makeTempFolder, readLogFile, removeMadeFolders, testContext } from "./support.ts";

afterEach(removeMadeFolders);

describe("the engine's block of a .gitignore", () => {
    it("is the whole file where there was none", () => {
        expect(withEngineBlock(undefined, ["/.saves/"])).toBe("# rpg-engine: begin (written by rpg-engine; your own lines go outside this block)\n/.saves/\n# rpg-engine: end\n");
    });

    it("goes after the player's own lines, which stay", () => {
        expect(withEngineBlock("notes.txt\n", ["/.saves/"]).split("\n").slice(0, 3)).toEqual(["notes.txt", "", "# rpg-engine: begin (written by rpg-engine; your own lines go outside this block)"]);
    });

    it("is written again in its place, the lines around it kept, with the file's own line ends", () => {
        const first = withEngineBlock("a\r\nb\r\n", ["/.saves/", "/sessions/"]).concat("c\r\n");
        const again = withEngineBlock(first, ["/.saves/"]);
        expect(again).toBe("a\r\nb\r\n\r\n# rpg-engine: begin (written by rpg-engine; your own lines go outside this block)\r\n/.saves/\r\n# rpg-engine: end\r\nc\r\n");
        expect(withEngineBlock(again, ["/.saves/"])).toBe(again);
    });
});

describe("whether a folder is in a repository", () => {
    it("looks for a .git in it and the folders above it", () => {
        const folder = makeTempFolder();
        mkdirSync(join(folder, "campaign", "world"), { recursive: true });
        expect(isRepository(join(folder, "campaign"))).toBe(false);
        mkdirSync(join(folder, ".git"));
        expect(isRepository(join(folder, "campaign", "world"))).toBe(true);
    });
});

const hasGit = (() => {
    try {
        execFileSync("git", ["--version"], { stdio: "ignore" });
        return true;
    } catch {
        return false;
    }
})();

describe.runIf(hasGit)("the campaign's commits and pushes", () => {
    /** A campaign in a repository of its own, with a remote it pushes to, and its context. */
    async function repository(): Promise<{ root: string; remote: string; context: Context; }>
    {
        const folder = makeTempFolder();
        const root = join(folder, "campaign");
        const remote = join(folder, "remote.git");
        mkdirSync(root);
        git(folder, "init", "--quiet", "--bare", remote);
        git(root, "init", "--quiet");
        git(root, "config", "user.name", "Test");
        git(root, "config", "user.email", "test@example.com");
        git(root, "config", "commit.gpgsign", "false");
        const context = { ...testContext(root), folder: root };
        await runCommandLine(["init", "--language", "it"], context);
        return { root, remote, context };
    }

    function git(folder: string, ...args: string[]): string
    {
        return execFileSync("git", args, { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] });
    }

    function commits(root: string): string[]
    {
        try {
            return git(root, "log", "--format=%s").trim().split("\n").filter((line) => line !== "");
        } catch {
            return [];
        }
    }

    it("commits nothing while git is off, as it is unset", async () => {
        const { root } = await repository();
        await commitCampaign(root, "rpg: test");
        expect(commits(root)).toEqual([]);
        expect(existsSync(join(root, ".gitignore"))).toBe(false);
    });

    it("commits the campaign, its saves and chats left out, with the engine's .gitignore", async () => {
        const { root, context } = await repository();
        await runCommandLine(["config", "git", "commit"], context);
        mkdirSync(join(root, "sessions"), { recursive: true });
        writeFileSync(join(root, "sessions", "chat.md"), "what the player wrote");
        mkdirSync(join(root, ".saves"), { recursive: true });
        writeFileSync(join(root, ".saves", "001 - start.zip"), "zip");
        // This computer's port of the page stays on it (D-577).
        writeFileSync(join(root, ".dashboard-port"), "4751\n");
        await commitCampaign(root, "rpg: test");
        expect(commits(root)).toEqual(["rpg: test"]);
        const kept = git(root, "ls-files").split("\n");
        expect(kept).toContain("campaign.yaml");
        expect(kept).toContain(".gitignore");
        expect(kept.some((path) => path.startsWith("sessions/") || path.startsWith(".saves/") || path === "AGENTS.md" || path === ".dashboard-port")).toBe(false);
        expect(readFileSync(join(root, ".gitignore"), "utf8")).toContain("/sessions/\n");
        // Nothing changed since: no empty commit.
        await commitCampaign(root, "rpg: again");
        expect(commits(root)).toEqual(["rpg: test"]);
    });

    it("puts the chats in when the player asks, and once out again adds nothing of them, leaving those already in the repository as they are (T-482)", async () => {
        const { root, context } = await repository();
        await runCommandLine(["config", "git", "commit"], context);
        await runCommandLine(["config", "git-sessions", "in"], context);
        mkdirSync(join(root, "sessions"), { recursive: true });
        writeFileSync(join(root, "sessions", "chat.md"), "what the player wrote");
        await commitCampaign(root, "rpg: in");
        expect(git(root, "ls-files", "sessions")).toContain("sessions/chat.md");
        await runCommandLine(["config", "git-sessions", "out"], context);
        writeFileSync(join(root, "sessions", "chat.md"), "what the player wrote next");
        writeFileSync(join(root, "sessions", "later.md"), "a later chat");
        writeFileSync(join(root, "notes.md"), "the campaign goes on");
        await commitCampaign(root, "rpg: out");
        expect(git(root, "show", "--name-only", "--format=", "HEAD").split("\n")).toContain("notes.md");
        expect(git(root, "show", "--name-only", "--format=", "HEAD")).not.toContain("sessions/");
        expect(git(root, "ls-files", "sessions").trim()).toBe("sessions/chat.md");
        expect(git(root, "show", "HEAD:sessions/chat.md")).toBe("what the player wrote");
        expect(readFileSync(join(root, "sessions", "chat.md"), "utf8")).toBe("what the player wrote next");
        expect(readFileSync(join(root, ".gitignore"), "utf8")).toContain("/sessions/\n");
    });

    it("pushes after the commit, and keeps for the dashboard a push that failed until one goes right", async () => {
        const { root, remote, context } = await repository();
        await runCommandLine(["config", "git", "push"], context);
        await commitCampaign(root, "rpg: no remote");
        expect(gitProblem(root)?.act).toBe("push");
        expect(shownPlayerSettings(root, context).find((setting) => setting.name === "git")?.note?.text).toBe(
            "The last push failed: the campaign is safe on this computer, only its copy online is behind. ({why})",
        );
        // The master reads it too, where the player sends them.
        expect((await runCommandLine(["config", "git"], context)).output).toContain("The last push failed: ");
        // A remote with no upstream yet: the push sets it.
        git(root, "remote", "add", "origin", remote);
        writeFileSync(join(root, "state.yaml"), "date: day 2, 08:00\n");
        await commitCampaign(root, "rpg: pushed");
        expect(gitProblem(root)).toBeUndefined();
        expect(git(remote, "log", "--format=%s").split("\n")[0]).toBe("rpg: pushed");
    });

    /** A campaign that pushes to its remote, pushed once, and another clone of the remote, as another computer, with who commits there. */
    async function twoComputers(): Promise<{ root: string; remote: string; other: string; context: Context; }>
    {
        const { root, remote, context } = await repository();
        await runCommandLine(["config", "git", "push"], context);
        git(root, "remote", "add", "origin", remote);
        writeFileSync(join(root, "notes.md"), "first line\n");
        await commitCampaign(root, "rpg: first");
        const other = join(remote, "..", "other");
        git(root, "clone", "--quiet", remote, other);
        git(other, "config", "user.name", "Other");
        git(other, "config", "user.email", "other@example.com");
        git(other, "config", "commit.gpgsign", "false");
        return { root, remote, other, context };
    }

    /** A file's text, as git wrote it back on a computer whose git turns line ends into Windows' (core.autocrlf). */
    function lines(file: string): string
    {
        return readFileSync(file, "utf8").replaceAll("\r\n", "\n");
    }

    /** A commit of `file` with `text` on the other computer, sent online. */
    function sendFromOther(other: string, file: string, text: string): void
    {
        writeFileSync(join(other, file), text);
        git(other, "add", "--all");
        git(other, "commit", "--quiet", "--message", `other: ${file}`);
        git(other, "push", "--quiet");
    }

    it("sets the upstream at the first push, with nothing to bring in before it (T-355)", async () => {
        const { root, remote } = await twoComputers();
        expect(gitProblem(root)).toBeUndefined();
        expect(git(root, "rev-parse", "--abbrev-ref", "@{upstream}").trim()).toMatch(/^origin\//);
        expect(git(remote, "log", "--format=%s").trim()).toBe("rpg: first");
    });

    it("brings in before the push what another computer sent online, its own commit after it (T-355)", async () => {
        const { root, remote, other } = await twoComputers();
        sendFromOther(other, "elsewhere.md", "made elsewhere\n");
        writeFileSync(join(root, "notes.md"), "first line\nsecond line\n");
        await commitCampaign(root, "rpg: second");
        expect(gitProblem(root)).toBeUndefined();
        expect(lines(join(root, "elsewhere.md"))).toBe("made elsewhere\n");
        expect(commits(root)).toEqual(["rpg: second", "other: elsewhere.md", "rpg: first"]);
        expect(git(remote, "log", "--format=%s").trim().split("\n")).toEqual(["rpg: second", "other: elsewhere.md", "rpg: first"]);
    });

    it("only gets the changes of the copy online in a copy kept to look at: no commit, no .gitignore, no push, what was not committed kept", async () => {
        const { root, remote, other, context } = await twoComputers();
        await runCommandLine(["config", "git", "pull"], context);
        const ignore = readFileSync(join(root, ".gitignore"), "utf8");
        sendFromOther(other, "elsewhere.md", "made elsewhere\n");
        const online = git(remote, "rev-parse", "HEAD");
        writeFileSync(join(root, "notes.md"), "first line\nplayed here\n");
        await commitCampaign(root, "rpg: never");
        expect(commits(root)).toEqual(["rpg: first"]);
        await pullCampaign(root);
        expect(gitProblem(root)).toBeUndefined();
        expect(commits(root)).toEqual(["other: elsewhere.md", "rpg: first"]);
        expect(lines(join(root, "elsewhere.md"))).toBe("made elsewhere\n");
        expect(lines(join(root, "notes.md"))).toBe("first line\nplayed here\n");
        expect(readFileSync(join(root, ".gitignore"), "utf8")).toBe(ignore);
        expect(git(remote, "rev-parse", "HEAD")).toBe(online);
    });

    it("gives back the campaign as it was where both computers changed the same lines, and pushes nothing (T-355)", async () => {
        const { root, remote, other, context } = await twoComputers();
        sendFromOther(other, "notes.md", "the other's line\n");
        const online = git(remote, "rev-parse", "HEAD");
        writeFileSync(join(root, "notes.md"), "this computer's line\n");
        await commitCampaign(root, "rpg: clash");
        expect(gitProblem(root)).toMatchObject({ act: "pull", kind: "conflict", why: expect.stringContaining("git rebase --continue") as string });
        expect(shownPlayerSettings(root, context).find((setting) => setting.name === "git")?.note?.text).toMatch(/^This computer and the copy online changed the same parts/);
        // The local commit kept on the branch, no rebase left half way, nothing changed online.
        expect(commits(root)).toEqual(["rpg: clash", "rpg: first"]);
        expect(lines(join(root, "notes.md"))).toBe("this computer's line\n");
        expect(git(root, "status", "--porcelain", "--untracked-files=no").trim()).toBe("");
        expect(git(root, "rev-parse", "--abbrev-ref", "HEAD").trim()).not.toBe("HEAD");
        expect(git(remote, "rev-parse", "HEAD")).toBe(online);
    });

    it("keeps the log's lines of two computers that each played on without the other's changes, and gives back the campaign where a page clashes (T-646)", async () => {
        const { root, remote, other, context } = await twoComputers();
        const there = { ...testContext(other), folder: other };
        // The player's own attributes stay; the ids of the two computers differ, as real ones do.
        mkdirSync(join(root, ".git", "info"), { recursive: true });
        writeFileSync(join(root, ".git", "info", "attributes"), "*.zip binary\n");
        await runCommandLine(["write", "Molo", "--type", "place"], { ...there, newId: () => "there" });
        git(other, "add", "--all");
        git(other, "commit", "--quiet", "--message", "other: Molo");
        git(other, "push", "--quiet");
        await runCommandLine(["write", "Osteria", "--type", "place"], { ...context, newId: () => "here" });
        await commitCampaign(root, "rpg: both");
        expect(gitProblem(root)).toBeUndefined();
        expect(readLogFile(root).map((entry) => entry.id).slice(-2)).toEqual(["there", "here"]);
        expect((await runCommandLine(["validate"], context)).output).toBe("No problems.");
        expect(existsSync(join(root, "world", "places", "Molo.md"))).toBe(true);
        expect(git(root, "status", "--porcelain").trim()).toBe("");
        expect(git(remote, "log", "--format=%s").split("\n").slice(0, 2)).toEqual(["rpg: both", "other: Molo"]);
        expect(readFileSync(join(root, ".git", "info", "attributes"), "utf8")).toMatch(/^\*\.zip binary\n\n# rpg-engine: begin .*\n"\/log\.jsonl" merge=union\n# rpg-engine: end\n$/);
        // The same page on both: a clash still, the log here as it was.
        git(other, "pull", "--quiet");
        await runCommandLine(["write", "Molo", "--text", "Di pietra."], there);
        sendFromOther(other, "notes.md", "the other's line\n");
        await runCommandLine(["write", "Molo", "--text", "Di legno."], context);
        const log = readFileSync(join(root, "log.jsonl"), "utf8");
        await commitCampaign(root, "rpg: clash");
        expect(gitProblem(root)).toMatchObject({ act: "pull", kind: "conflict" });
        expect(lines(join(root, "log.jsonl"))).toBe(log.replaceAll("\r\n", "\n"));
        expect(readFileSync(join(root, "world", "places", "Molo.md"), "utf8")).toContain("Di legno.");
    });

    it("never mixes a game that went back to a save with what the other computer played on (T-646)", async () => {
        const { root, remote, other, context } = await twoComputers();
        const there = { ...testContext(other), folder: other };
        await runCommandLine(["config", "saves", "free"], context);
        await runCommandLine(["save", "make"], context);
        await runCommandLine(["write", "Osteria", "--type", "place"], { ...context, newId: () => "after-the-save" });
        await commitCampaign(root, "rpg: played on");
        git(other, "pull", "--quiet");
        await runCommandLine(["write", "Molo", "--type", "place"], { ...there, newId: () => "there" });
        sendFromOther(other, "elsewhere.md", "the other's\n");
        const online = git(remote, "rev-parse", "HEAD");
        await runCommandLine(["save", "load", "1"], context);
        await commitCampaign(root, "rpg: back");
        expect(gitProblem(root)).toMatchObject({ act: "pull", kind: "conflict" });
        expect(readLogFile(root).map((entry) => entry.type).slice(-2)).toEqual(["saved", "save-loaded"]);
        expect(existsSync(join(root, "world", "places", "Molo.md"))).toBe(false);
        expect(git(remote, "rev-parse", "HEAD")).toBe(online);
    });

    it("keeps both computers' lines of the log of a campaign in a larger repository, whatever its folder's name, and of no other log there (T-646)", async () => {
        const folder = makeTempFolder();
        const top = join(folder, "games");
        const root = join(top, "La città [prima] di Lena");
        const remote = join(folder, "remote.git");
        mkdirSync(root, { recursive: true });
        git(folder, "init", "--quiet", "--bare", remote);
        git(top, "init", "--quiet");
        git(top, "config", "user.name", "Test");
        git(top, "config", "user.email", "test@example.com");
        git(top, "config", "commit.gpgsign", "false");
        git(top, "remote", "add", "origin", remote);
        writeFileSync(join(top, "log.jsonl"), "first\n");
        const context = { ...testContext(root), folder: root };
        await runCommandLine(["init", "--language", "it"], context);
        await runCommandLine(["config", "git", "push"], context);
        git(top, "add", "log.jsonl");
        git(top, "commit", "--quiet", "--message", "the player's");
        await commitCampaign(root, "rpg: first");
        const other = join(folder, "other");
        git(folder, "clone", "--quiet", remote, other);
        git(other, "config", "user.name", "Other");
        git(other, "config", "user.email", "other@example.com");
        const log = (at: string): string => join(at, "La città [prima] di Lena", "log.jsonl");
        const played = (id: string): string => `${JSON.stringify({ id, at: "2026-10-02T10:00:00Z", type: "note", by: "master", visibility: "public", data: {} })}\n`;
        appendFileSync(log(other), played("there"));
        sendFromOther(other, "elsewhere.md", "the other's\n");
        appendFileSync(log(top), played("here"));
        await commitCampaign(root, "rpg: both");
        expect(gitProblem(root)).toBeUndefined();
        expect(readLogFile(root).map((entry) => entry.id).slice(-2)).toEqual(["there", "here"]);
        // The player's own log beside the campaign is theirs to settle.
        appendFileSync(join(other, "log.jsonl"), "theirs\n");
        git(other, "pull", "--quiet", "--rebase", "--autostash");
        sendFromOther(other, "elsewhere.md", "the other's again\n");
        appendFileSync(join(top, "log.jsonl"), "mine\n");
        git(top, "commit", "--quiet", "--all", "--message", "mine");
        await commitCampaign(root, "rpg: nothing new");
        expect(gitProblem(root)).toMatchObject({ kind: "conflict" });
    });

    it("gives back as it was a change not committed elsewhere in a larger repository that clashes with what came, staged or not (T-355)", async () => {
        const folder = makeTempFolder();
        const top = join(folder, "games");
        const root = join(top, "campaign");
        const remote = join(folder, "remote.git");
        mkdirSync(root, { recursive: true });
        git(folder, "init", "--quiet", "--bare", remote);
        git(top, "init", "--quiet");
        git(top, "config", "user.name", "Test");
        git(top, "config", "user.email", "test@example.com");
        git(top, "config", "commit.gpgsign", "false");
        git(top, "remote", "add", "origin", remote);
        writeFileSync(join(top, "elsewhere.md"), "first\n");
        writeFileSync(join(top, "staged.md"), "first\n");
        const context = { ...testContext(root), folder: root };
        await runCommandLine(["init", "--language", "it"], context);
        await runCommandLine(["config", "git", "push"], context);
        git(top, "add", "elsewhere.md", "staged.md");
        git(top, "commit", "--quiet", "--message", "the player's");
        await commitCampaign(root, "rpg: first");
        const other = join(folder, "other");
        git(folder, "clone", "--quiet", remote, other);
        git(other, "config", "user.name", "Other");
        git(other, "config", "user.email", "other@example.com");
        sendFromOther(other, "elsewhere.md", "the other's\n");
        // The player's own work in the larger repository, not committed: one clashes with what comes, one is staged.
        writeFileSync(join(top, "elsewhere.md"), "the player's, not committed\n");
        writeFileSync(join(top, "staged.md"), "staged\n");
        git(top, "add", "staged.md");
        const head = git(top, "rev-parse", "HEAD");
        await commitCampaign(root, "rpg: nothing new");
        expect(gitProblem(root)).toMatchObject({ act: "pull", kind: "conflict" });
        expect(git(top, "rev-parse", "HEAD")).toBe(head);
        expect(lines(join(top, "elsewhere.md"))).toBe("the player's, not committed\n");
        expect(git(top, "status", "--porcelain").split("\n").filter((line) => line !== "").sort()).toEqual([" M elsewhere.md", "M  staged.md"]);
        expect(git(top, "stash", "list").trim()).toBe("");
    });

    it("commits only the campaign's folder of a larger repository, what the player staged elsewhere left staged", async () => {
        const folder = makeTempFolder();
        const root = join(folder, "campaigns", "first");
        mkdirSync(root, { recursive: true });
        git(folder, "init", "--quiet");
        git(folder, "config", "user.name", "Test");
        git(folder, "config", "user.email", "test@example.com");
        git(folder, "config", "commit.gpgsign", "false");
        const context = { ...testContext(root), folder: root };
        await runCommandLine(["init", "--language", "it"], context);
        await runCommandLine(["config", "git", "commit"], context);
        writeFileSync(join(folder, "elsewhere.txt"), "the player's");
        git(folder, "add", "elsewhere.txt");
        await commitCampaign(root, "rpg: first");
        expect(git(folder, "show", "--name-only", "--format=", "HEAD")).not.toContain("elsewhere.txt");
        expect(git(folder, "diff", "--cached", "--name-only").trim()).toBe("elsewhere.txt");
        expect(readFileSync(join(root, ".gitignore"), "utf8")).toContain("/.saves/\n");
        // The chats out again with something staged elsewhere: the one in the repository stays as it was, out of the commit all the same.
        await runCommandLine(["config", "git-sessions", "in"], context);
        mkdirSync(join(root, "sessions"), { recursive: true });
        writeFileSync(join(root, "sessions", "chat.md"), "what the player wrote");
        await commitCampaign(root, "rpg: in");
        expect(git(folder, "ls-files", "campaigns/first/sessions")).toContain("chat.md");
        await runCommandLine(["config", "git-sessions", "out"], context);
        writeFileSync(join(root, "sessions", "chat.md"), "what the player wrote next");
        writeFileSync(join(root, "notes.md"), "the campaign goes on");
        await commitCampaign(root, "rpg: out");
        expect(git(folder, "show", "--name-only", "--format=", "HEAD").split("\n")).toContain("campaigns/first/notes.md");
        expect(git(folder, "show", "--name-only", "--format=", "HEAD")).not.toContain("sessions/");
        expect(git(folder, "show", "HEAD:campaigns/first/sessions/chat.md")).toBe("what the player wrote");
        expect(git(folder, "diff", "--cached", "--name-only").trim()).toBe("elsewhere.txt");
    });

    it("takes out of the repository the engine's files the player had committed", async () => {
        const { root, context } = await repository();
        git(root, "add", "--all");
        git(root, "commit", "--quiet", "--message", "by hand");
        expect(git(root, "ls-files")).toContain("AGENTS.md");
        await runCommandLine(["config", "git", "commit"], context);
        await commitCampaign(root, "rpg: tidy");
        expect(git(root, "ls-files")).not.toContain("AGENTS.md");
        expect(existsSync(join(root, "AGENTS.md"))).toBe(true);
    });

    it("commits as a save is made, through the command", async () => {
        const { root, context } = await repository();
        await runCommandLine(["config", "git", "commit"], context);
        await runCommandLine(["config", "saves", "free"], context);
        const made = await runCommandLine(["save", "make", "--label", "before the duel"], context);
        expect(made.exitCode).toBe(0);
        // Still running as the command ends: what the command line waits for, a commit alone with no push to say.
        expect(gitUnderWay().map(({ root: running, pushes }) => ({ running, pushes }))).toEqual([{ running: root, pushes: false }]);
        // The commit runs once the command has ended: the next one in the queue waits for it.
        await commitCampaign(root, "rpg: after");
        expect(commits(root)[0]).toMatch(/^rpg: .*before the duel/);
    });

    it("says how to fix a push with no remote, and who commits when git does not know", async () => {
        const { root, context } = await repository();
        await runCommandLine(["config", "git", "push"], context);
        await commitCampaign(root, "rpg: first");
        expect(gitProblem(root)?.why).toContain("connect GitHub in the dashboard's Settings");
        // No identity of its own, and none guessed: the global one of this computer kept out.
        const global = process.env.GIT_CONFIG_GLOBAL;
        process.env.GIT_CONFIG_GLOBAL = join(root, "no-global-config");

        try {
            git(root, "config", "--unset", "user.name");
            git(root, "config", "--unset", "user.email");
            git(root, "config", "user.useConfigOnly", "true");
            writeFileSync(join(root, "notes.txt"), "more");
            await commitCampaign(root, "rpg: who");
        } finally {
            if (global === undefined) {
                delete process.env.GIT_CONFIG_GLOBAL;
            } else {
                process.env.GIT_CONFIG_GLOBAL = global;
            }
        }

        expect(gitProblem(root)).toEqual({ act: "commit", why: expect.stringContaining("git config user.name") as string });
    });
});

describe("the settings of git on the dashboard", () => {
    it("show only where the campaign's folder is a repository", async () => {
        const root = join(makeTempFolder(), "campaign");
        mkdirSync(root);
        const context = { ...testContext(root), folder: root };
        await runCommandLine(["init", "--language", "it"], context);
        const names = (): string[] => shownPlayerSettings(root, context).map((setting) => setting.name).filter((name) => name.startsWith("git"));
        expect(names()).toEqual([]);
        // The master, who may set it anyway, hears that nothing is committed yet.
        expect((await runCommandLine(["config", "git"], context)).output).toContain("This folder is not a git repository yet");
        mkdirSync(join(root, ".git"));
        expect(names()).toEqual(["git", "git-saves", "git-sessions"]);
        expect(shownPlayerSettings(root, context).find((setting) => setting.name === "git")?.value).toBe("off");
    });

    it("warn in the setup's question where the repository holds more than the campaign, as a push sends the player's other commits", async () => {
        const folder = makeTempFolder();
        const root = join(folder, "campaigns", "first");
        mkdirSync(root, { recursive: true });
        const context = { ...testContext(root), folder: root };
        await runCommandLine(["init", "--language", "it"], context);
        const question = (): string | undefined => setupQuestions(root, context, false).find((setting) => setting.name === "git")?.question;
        mkdirSync(join(root, ".git"));
        expect(question()).toBe(gitQuestions[0]);
        rmSync(join(root, ".git"), { recursive: true });
        mkdirSync(join(folder, ".git"));
        expect(question()).toBe(gitQuestions[1]);
    });
});
