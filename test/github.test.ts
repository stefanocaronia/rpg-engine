// GitHub connected from the page's Settings (D-598): the device flow of the engine's app on a GitHub of the test's own, which also serves the repositories it
// makes over http behind the token; a private repository, its remote, the sign-in given to a credential helper of the test's own and kept nowhere else, and
// the first push made with it. Then what git says when a push fails, by its kind, and the page's words for each refusal.
import { execFileSync, spawn } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { join } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { readSettings } from "../src/campaign/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { shownPlayerSettings } from "../src/commands/config/dashboard.ts";
import { commitCampaign, gitProblem } from "../src/commands/shared/campaign/git.ts";
import type { Context } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { refusalText, type Refused } from "../src/dashboard/parts/refusals.ts";
import { gitRefusals } from "../src/dashboard/parts/refusals/git.ts";
import { repositoryName } from "../src/git/index.ts";
import { changeGit, gitNow, type GitShown, sendGitHubCode } from "../src/server/dashboard/git.ts";
import type { Served } from "../src/server/dashboard/index.ts";
import { makeTempFolder, removeMadeFolders, testContext } from "./support.ts";

const hasGit = (() => {
    try {
        execFileSync("git", ["--version"], { stdio: "ignore" });
        return true;
    } catch {
        return false;
    }
})();

const token = "gho_testToken0123456789";

/** A GitHub of the test's own: what the engine asked of it, how it answers the ask for the token, the names already taken, and its address. */
interface FakeGitHub
{
    site: string;
    asked: { path: string; body: string; }[];
    tokenAnswers: object[];
    taken: string[];
    remotes: string;
    close(): Promise<void>;
}

async function fakeGitHub(folder: string): Promise<FakeGitHub>
{
    const remotes = join(folder, "github");
    mkdirSync(join(remotes, "player-one"), { recursive: true });
    const github: Omit<FakeGitHub, "site" | "close"> = { asked: [], tokenAnswers: [], taken: [], remotes };
    let site = "";

    const server: Server = createServer((request, response) => {
        void (async () => {
            const url = new URL(request.url ?? "/", "http://localhost");

            if (url.pathname.endsWith(".git") || url.pathname.includes(".git/")) {
                gitOverHttp(request, response, url, remotes);
                return;
            }

            const body = await textOf(request);
            github.asked.push({ path: url.pathname, body });
            const json = (status: number, value: object): void => void response.writeHead(status, { "Content-Type": "application/json" }).end(JSON.stringify(value));

            if (url.pathname === "/login/device/code") {
                json(200, { device_code: "device-1", user_code: "WDJB-MJHT", verification_uri: `${site}/login/device`, expires_in: 900, interval: 0 });
            } else if (url.pathname === "/login/oauth/access_token") {
                json(200, github.tokenAnswers.shift() ?? { error: "authorization_pending" });
            } else if (request.headers.authorization !== `Bearer ${token}`) {
                json(401, { message: "Bad credentials" });
            } else if (url.pathname === "/user") {
                json(200, { login: "player-one", id: 7, name: "Player One" });
            } else if (url.pathname === "/user/repos") {
                const name = (JSON.parse(body) as { name: string; }).name;

                if (github.taken.includes(name)) {
                    json(422, { message: "Repository creation failed.", errors: [{ resource: "Repository", field: "name", message: "name already exists on this account" }] });
                    return;
                }

                execFileSync("git", ["init", "--quiet", "--bare", join(remotes, "player-one", `${name}.git`)]);
                json(201, { clone_url: `${site}/player-one/${name}.git`, html_url: `${site}/player-one/${name}` });
            } else {
                json(404, { message: "Not Found" });
            }
        })();
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    site = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
    return { ...github, site, close: () => new Promise((done) => server.close(() => done())) };
}

/** git's smart http, served by git http-backend, only with the token as the password. */
function gitOverHttp(request: IncomingMessage, response: ServerResponse, url: URL, remotes: string): void
{
    const basic = request.headers.authorization?.replace(/^Basic /, "") ?? "";

    if (Buffer.from(basic, "base64").toString().split(":")[1] !== token) {
        response.writeHead(401, { "WWW-Authenticate": 'Basic realm="fake"' }).end();
        return;
    }

    const child = spawn("git", ["http-backend"], {
        env: {
            ...process.env,
            GIT_PROJECT_ROOT: remotes,
            GIT_HTTP_EXPORT_ALL: "1",
            REMOTE_USER: "player-one",
            REQUEST_METHOD: request.method ?? "GET",
            PATH_INFO: url.pathname,
            QUERY_STRING: url.search.slice(1),
            CONTENT_TYPE: request.headers["content-type"] ?? "",
            HTTP_CONTENT_ENCODING: request.headers["content-encoding"] ?? "",
        },
        windowsHide: true,
    });
    request.pipe(child.stdin);
    const chunks: Buffer[] = [];
    child.stdout.on("data", (chunk: Buffer) => chunks.push(chunk));
    child.on("close", () => {
        const all = Buffer.concat(chunks);
        const split = all.indexOf("\r\n\r\n");
        const headers: Record<string, string> = {};
        let status = 200;

        for (const line of all.subarray(0, split).toString().split("\r\n")) {
            const [key, ...rest] = line.split(":");

            if (key.toLowerCase() === "status") {
                status = Number(rest.join(":").trim().split(" ")[0]);
            } else {
                headers[key] = rest.join(":").trim();
            }
        }

        response.writeHead(status, headers).end(all.subarray(split + 4));
    });
}

async function textOf(request: IncomingMessage): Promise<string>
{
    let text = "";

    for await (const chunk of request) {
        text += String(chunk);
    }

    return text;
}

/** The page's three addresses of git, on a server of the test's own, for a campaign served as the dashboard serves it. */
async function pageFor(context: Context): Promise<{ get(path?: string): Promise<Response>; post(body: object): Promise<Response>; close(): Promise<void>; }>
{
    const session = new SessionStore({ systemFolders: context.systemFolders });
    const served = { context: { ...context, files: session }, session, notify: () => undefined } as unknown as Served;
    const server = createServer((request, response) => {
        const path = new URL(request.url ?? "/", "http://localhost").pathname;

        if (path === "/api/git/code") {
            sendGitHubCode(response, served);
        } else if (request.method === "POST") {
            void changeGit(request, response, served);
        } else {
            void gitNow(response, served);
        }
    });
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    const base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}`;
    return {
        get: (path = "/api/git") => fetch(`${base}${path}`),
        post: (body) => fetch(`${base}/api/git`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        close: () => new Promise((done) => server.close(() => done())),
    };
}

function git(folder: string, ...args: string[]): string
{
    return execFileSync("git", args, { cwd: folder, encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim();
}

/** Every file under a folder, .git's included. */
function filesUnder(folder: string): string[]
{
    return readdirSync(folder, { recursive: true, encoding: "utf8" }).map((path) => join(folder, path)).filter((path) => statSync(path).isFile());
}

describe.runIf(hasGit)("GitHub connected from the page (D-598)", () => {
    const saved = { global: process.env.GIT_CONFIG_GLOBAL, noSystem: process.env.GIT_CONFIG_NOSYSTEM };
    let home: string;
    let kept: string;
    let github: FakeGitHub;

    /**
     * git's settings for every repository, as the player's global ones: the test's credential helper, or the one given, or none. Nothing is flushed to the
     * disk nor tidied after each commit and fetch, which on a busy machine is most of the time these tests take (T-655).
     */
    function globalHelper(helper?: string): void
    {
        const line = helper ?? `!node ${join(home, "helper.mjs").replaceAll("\\", "/")} ${kept.replaceAll("\\", "/")}`;
        const quick = "[core]\n\tfsync = none\n[maintenance]\n\tauto = false\n[gc]\n\tauto = 0\n";
        writeFileSync(join(home, "gitconfig"), helper === "" ? quick : `${quick}[credential]\n\thelper = ${line}\n`);
    }

    beforeAll(() => {
        home = makeTempFolder();
        kept = join(home, "kept.json");
        // A helper that keeps what git gives it in a file of the test's: store, get and erase, as git's credential helpers do.
        writeFileSync(
            join(home, "helper.mjs"),
            [
                'import { existsSync, readFileSync, writeFileSync } from "node:fs";',
                "const [file, action] = process.argv.slice(2);",
                'const asked = Object.fromEntries(readFileSync(0, "utf8").split(/\\r?\\n/).filter((line) => line.includes("=")).map((line) => [line.slice(0, line.indexOf("=")), line.slice(line.indexOf("=") + 1)]));',
                'const all = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : [];',
                "const same = (one) => one.protocol === asked.protocol && one.host === asked.host && (asked.username === undefined || one.username === asked.username);",
                'if (action === "store") writeFileSync(file, JSON.stringify([...all.filter((one) => !same(one)), asked]));',
                'if (action === "erase") writeFileSync(file, JSON.stringify(all.filter((one) => !same(one))));',
                'if (action === "get") { const found = all.find(same); if (found) process.stdout.write(`username=${found.username}\\npassword=${found.password}\\n`); }',
            ].join("\n"),
        );
        process.env.GIT_CONFIG_GLOBAL = join(home, "gitconfig");
        process.env.GIT_CONFIG_NOSYSTEM = "1";
    });

    afterAll(() => {
        for (const [key, value] of [["GIT_CONFIG_GLOBAL", saved.global], ["GIT_CONFIG_NOSYSTEM", saved.noSystem]] as const) {
            if (value === undefined) {
                delete process.env[key];
            } else {
                process.env[key] = value;
            }
        }

        removeMadeFolders();
    });

    beforeEach(async () => {
        globalHelper();
        writeFileSync(kept, "[]");
        github = await fakeGitHub(makeTempFolder());
    });

    afterEach(async () => {
        await github.close();
    });

    /** A campaign in a folder of its own, not yet a repository, with the context of a server that reaches the fake GitHub. */
    async function campaign(name = "Città di ferro"): Promise<{ root: string; context: Context; }>
    {
        const root = join(makeTempFolder(), name);
        mkdirSync(root);
        const context: Context = { ...testContext(root), folder: root, github: { site: github.site, api: github.site, app: "test-app" } };
        await runCommandLine(["init", "--language", "it"], context);
        return { root, context };
    }

    async function shownBy(page: Awaited<ReturnType<typeof pageFor>>): Promise<GitShown>
    {
        return await (await page.get()).json() as GitShown;
    }

    /** Asks the page until GitHub is done or failed, as the page does every two seconds: each time it runs git, so not in a rush. */
    async function ended(page: Awaited<ReturnType<typeof pageFor>>): Promise<GitShown>
    {
        for (let tries = 0; tries < 100; tries++) {
            const shown = await shownBy(page);

            if (shown.github?.state === "done" || shown.github?.state === "failed") {
                return shown;
            }

            await new Promise((done) => setTimeout(done, 200));
        }

        throw new Error("GitHub never ended");
    }

    it("makes a private repository for a campaign that is none, gives git the sign-in, keeps it nowhere else and pushes with it", async () => {
        const { root, context } = await campaign();
        const page = await pageFor(context);
        github.taken.push("Citta-di-ferro");
        github.tokenAnswers.push({ error: "authorization_pending" }, { error: "slow_down", interval: 0 }, { access_token: token, token_type: "bearer", scope: "repo" });

        try {
            expect(await shownBy(page)).toEqual({ git: true, repository: false, connect: "new" });
            const started = await (await page.post({ connect: true })).json() as GitShown;
            expect(started.github).toEqual({ state: "waiting", code: "WDJB-MJHT", link: `${github.site}/login/device` });
            const code = await page.get("/api/git/code");
            expect(code.headers.get("content-type")).toBe("image/svg+xml");
            expect(await code.text()).toContain("<svg");
            const shown = await ended(page);
            expect(shown).toEqual({
                git: true,
                repository: true,
                remote: `${github.site}/player-one/Citta-di-ferro-2.git`,
                github: { state: "done", repository: `${github.site}/player-one/Citta-di-ferro-2` },
                pulls: true,
            });
        } finally {
            await page.close();
        }

        // The engine's app, with the repo scope; a private repository, the name taken passed by.
        expect(new URLSearchParams(github.asked[0].body).get("client_id")).toBe("test-app");
        expect(new URLSearchParams(github.asked[0].body).get("scope")).toBe("repo");
        const made = github.asked.filter((asked) => asked.path === "/user/repos").map((asked) => JSON.parse(asked.body) as { name: string; private: boolean; });
        expect(made.map(({ name, private: hidden }) => ({ name, hidden }))).toEqual([{ name: "Citta-di-ferro", hidden: true }, { name: "Citta-di-ferro-2", hidden: true }]);
        // The remote named by the account; who commits, where git knew no one; the push on; the first push made with the helper's sign-in.
        expect(git(root, "remote", "get-url", "origin")).toBe(`${github.site.replace("//", "//player-one@")}/player-one/Citta-di-ferro-2.git`);
        expect([git(root, "config", "user.name"), git(root, "config", "user.email")]).toEqual(["Player One", "7+player-one@users.noreply.github.com"]);
        expect(readSettings(root).git).toBe("push");
        expect(git(join(github.remotes, "player-one", "Citta-di-ferro-2.git"), "log", "--format=%s", "main")).toBe("rpg: the campaign on GitHub");
        expect(gitProblem(root)).toBeUndefined();
        // The token only in the helper's keeping, never in the campaign nor in its repository.
        expect(JSON.parse(readFileSync(kept, "utf8"))).toEqual([{ protocol: "http", host: new URL(github.site).host, username: "player-one", password: token }]);
        expect(filesUnder(root).filter((file) => readFileSync(file).includes(token))).toEqual([]);
    });

    it("leaves a remote the player has as it is, and a larger repository too", async () => {
        const { root, context } = await campaign();
        git(root, "init", "--quiet");
        git(root, "remote", "add", "origin", "git@github.com:someone/own.git");
        const page = await pageFor(context);

        try {
            expect(await shownBy(page)).toEqual({ git: true, repository: true, remote: "git@github.com:someone/own.git" });
            const refused = await page.post({ connect: true });
            expect(refused.status).toBe(409);
            expect(await refused.json()).toMatchObject({ code: "git-own-remote", values: { remote: "git@github.com:someone/own.git" } });
        } finally {
            await page.close();
        }

        const larger = join(makeTempFolder(), "games");
        mkdirSync(join(larger, "first"), { recursive: true });
        git(larger, "init", "--quiet");
        const inside = { ...context, folder: join(larger, "first") };
        await runCommandLine(["init", "--language", "it"], inside);
        const second = await pageFor(inside);

        try {
            expect((await shownBy(second)).connect).toBeUndefined();
            expect(await (await second.post({ connect: true })).json()).toMatchObject({ code: "git-larger" });
        } finally {
            await second.close();
        }

        expect(git(root, "remote", "get-url", "origin")).toBe("git@github.com:someone/own.git");
        expect(github.asked).toEqual([]);
    });

    it("asks GitHub nothing where git has no safe place for the sign-in: no helper, or one that writes it in clear", async () => {
        const { context } = await campaign();
        const page = await pageFor(context);

        try {
            for (const helper of ["", "store", "cache --timeout 900"]) {
                globalHelper(helper);
                expect(await (await page.post({ connect: true })).json()).toMatchObject({ code: "git-no-keychain" });
            }
        } finally {
            await page.close();
        }

        expect(github.asked).toEqual([]);
    });

    it("makes no repository where git's helper did not keep the sign-in", async () => {
        const { root, context } = await campaign();
        const page = await pageFor(context);
        // A helper that takes what it is given and keeps nothing.
        globalHelper("!true");
        github.tokenAnswers.push({ access_token: token });

        try {
            await page.post({ connect: true });
            expect((await ended(page)).github).toMatchObject({ state: "failed", code: "git-not-kept" });
        } finally {
            await page.close();
        }

        expect(github.asked.some((asked) => asked.path === "/user/repos")).toBe(false);
        expect(() => git(root, "rev-parse", "--show-toplevel")).toThrow();
    });

    it("makes nothing when the player says no on GitHub, and stops asking when they cancel", async () => {
        const { root, context } = await campaign();
        const page = await pageFor(context);
        github.tokenAnswers.push({ error: "access_denied" });

        try {
            await page.post({ connect: true });
            expect((await ended(page)).github).toMatchObject({ state: "failed", code: "github-denied" });
            // Again, and cancelled while GitHub waits for the code.
            const again = await (await page.post({ connect: true })).json() as GitShown;
            expect(again.github?.state).toBe("waiting");
            expect(await (await page.post({ cancel: true })).json()).toEqual({ git: true, repository: false, connect: "new" });
            const asked = github.asked.length;
            await new Promise((done) => setTimeout(done, 200));
            expect(github.asked.length).toBe(asked);
            expect((await page.get("/api/git/code")).status).toBe(404);
        } finally {
            await page.close();
        }

        expect(github.asked.some((asked) => asked.path === "/user/repos")).toBe(false);
        expect(() => git(root, "rev-parse", "--show-toplevel")).toThrow();
    });

    /** A campaign that pushes to a remote of its own and has pushed once, with a line in notes.md, and what sends a file there from another computer. */
    async function twoComputers(): Promise<{ root: string; remote: string; context: Context; send(file: string, text: string): void; }>
    {
        const { root, context } = await campaign();
        const remote = join(makeTempFolder(), "remote.git");
        identified(root);
        git(root, "init", "--quiet", "--bare", "--initial-branch=main", remote);
        git(root, "remote", "add", "origin", remote);
        await runCommandLine(["config", "git", "push"], context);
        writeFileSync(join(root, "notes.md"), "a line\n");
        await commitCampaign(root, "rpg: online");
        const other = join(makeTempFolder(), "other");
        git(root, "clone", "--quiet", remote, other);
        return {
            root,
            remote,
            context,
            send: (file, text) => {
                writeFileSync(join(other, file), text);
                git(other, "add", "--all");
                git(other, "-c", "user.name=Other", "-c", "user.email=other@example.com", "commit", "--quiet", "-m", `other: ${file}`);
                git(other, "push", "--quiet");
            },
        };
    }

    /** Makes the campaign's folder a repository with who commits in it. */
    function identified(root: string): void
    {
        git(root, "init", "--quiet", "--initial-branch=main");
        git(root, "config", "user.name", "Test");
        git(root, "config", "user.email", "test@example.com");
    }

    it("has no changes to get with automatic commits off, and with no upstream yet only commits, pushing nothing (T-355)", async () => {
        const { root, context } = await campaign();
        identified(root);
        const page = await pageFor(context);

        try {
            // Automatic commits off: no button, and the engine does nothing.
            expect((await shownBy(page)).pulls).toBeUndefined();
            expect(await (await page.post({ pull: true })).json()).toMatchObject({ code: "git-no-pull" });
            await runCommandLine(["config", "git", "commit"], context);
            const remote = join(makeTempFolder(), "remote.git");
            git(root, "init", "--quiet", "--bare", "--initial-branch=main", remote);
            git(root, "remote", "add", "origin", remote);
            expect((await shownBy(page)).pulls).toBe(true);
            expect(await (await page.post({ pull: true })).json()).toMatchObject({ pulls: true });
            expect(git(root, "log", "--format=%s")).toBe("rpg: before getting the changes");
            expect(git(remote, "branch", "--list")).toBe("");
        } finally {
            await page.close();
        }
    });

    it("gets the changes another computer sent online at the player's click, what was written here put after them and sent (T-355)", async () => {
        const { root, remote, context, send } = await twoComputers();
        const page = await pageFor(context);

        try {
            send("elsewhere.md", "made elsewhere\n");
            writeFileSync(join(root, "notes.md"), "written here\n");
            const got = await page.post({ pull: true });
            expect(got.status).toBe(200);
            expect(readFileSync(join(root, "elsewhere.md"), "utf8").replaceAll("\r\n", "\n")).toBe("made elsewhere\n");
            expect(git(remote, "log", "--format=%s", "main").split("\n")).toEqual(["rpg: before getting the changes", "other: elsewhere.md", "rpg: online"]);
        } finally {
            await page.close();
        }
    });

    it("says why it cannot get the changes where both computers changed the same lines, the campaign here as it was (T-355)", async () => {
        const { root, context, send } = await twoComputers();
        const page = await pageFor(context);

        try {
            send("notes.md", "written there\n");
            writeFileSync(join(root, "notes.md"), "written here\n");
            const clashed = await page.post({ pull: true });
            expect(clashed.status).toBe(409);
            const refused = await clashed.json() as Refused;
            expect(refused.code).toBe("git-conflict");
            expect(refusalText(refused, "")).toMatch(/^This computer and the copy online changed the same parts/);
            expect(readFileSync(join(root, "notes.md"), "utf8").replaceAll("\r\n", "\n")).toBe("written here\n");
            expect(gitProblem(root)).toMatchObject({ act: "pull", kind: "conflict" });
        } finally {
            await page.close();
        }
    });

    /** What the settings of the dashboard say below the choice of git. */
    function gitNote(root: string, context: Context): string | undefined
    {
        return shownPlayerSettings(root, context).find((setting) => setting.name === "git")?.note?.text;
    }

    it("tells a push that did not reach the remote", async () => {
        const { root, context } = await campaign();
        identified(root);
        await runCommandLine(["config", "git", "push"], context);
        // A port no one can hold, refused at once, where Windows tries a free one again for two seconds.
        git(root, "remote", "add", "origin", "http://127.0.0.1:0/nowhere.git");
        await commitCampaign(root, "rpg: no network");
        expect(gitProblem(root)?.kind).toBe("network");
        expect(gitNote(root, context)).toMatch(/^The last push did not reach the remote/);
    });

    it("tells a push the remote refused, having commits the campaign lacks", async () => {
        const { root, context } = await campaign();
        identified(root);
        await runCommandLine(["config", "git", "push"], context);
        const bare = join(makeTempFolder(), "remote.git");
        git(root, "init", "--quiet", "--bare", bare);
        const other = join(makeTempFolder(), "other");
        git(root, "clone", "--quiet", bare, other);
        writeFileSync(join(other, "elsewhere.md"), "made elsewhere");
        git(other, "add", ".");
        git(other, "-c", "user.name=Other", "-c", "user.email=other@example.com", "commit", "--quiet", "-m", "elsewhere");
        git(other, "push", "--quiet", "origin", "HEAD:main");
        git(root, "remote", "add", "origin", bare);
        await commitCampaign(root, "rpg: behind");
        expect(gitProblem(root)).toMatchObject({ kind: "refused", why: expect.stringContaining("git pull") as string });
        expect(gitNote(root, context)).toMatch(/^The remote refused the last push/);
    });

    it("signs in again where GitHub no longer takes this computer's sign-in, and pushes what waited", async () => {
        const { root, context } = await campaign();
        identified(root);
        await runCommandLine(["config", "git", "push"], context);
        // The helper has no sign-in.
        execFileSync("git", ["init", "--quiet", "--bare", join(github.remotes, "player-one", "own.git")]);
        git(root, "remote", "add", "origin", `${github.site}/player-one/own.git`);
        await commitCampaign(root, "rpg: signed out");
        expect(gitProblem(root)?.kind).toBe("access");
        expect(gitNote(root, context)).toBe("The remote no longer accepts this computer's sign-in: the campaign is safe here, only its copy online is behind.");
        const page = await pageFor(context);
        github.tokenAnswers.push({ access_token: token });

        try {
            expect((await shownBy(page)).connect).toBe("again");
            await page.post({ connect: true });
            expect((await ended(page)).github).toEqual({ state: "done", repository: `${github.site}/player-one/own` });
        } finally {
            await page.close();
        }

        expect(gitProblem(root)).toBeUndefined();
        expect(git(root, "remote", "get-url", "origin")).toBe(`${github.site.replace("//", "//player-one@")}/player-one/own.git`);
        expect(git(join(github.remotes, "player-one", "own.git"), "rev-parse", "main")).toBe(git(root, "rev-parse", "HEAD"));
        expect(github.asked.some((asked) => asked.path === "/user/repos")).toBe(false);
    });
});

describe("GitHub's words on the page", () => {
    it("has the page's words for every code of git and GitHub, each name filled", () => {
        const values = { remote: "git@example.com:me/own.git", why: "Bad credentials", name: "campaign" };
        const said = Object.keys(gitRefusals).map((code) => refusalText({ code, values }, ""));
        expect(said.filter((words) => words === "" || /\{\w+\}/.test(words))).toEqual([]);
    });

    it("names a repository by the campaign's folder, accents and spaces taken off", () => {
        expect(["Città di ferro", "La torre d'avorio", ".hidden", "東京", "a/b"].map(repositoryName)).toEqual(["Citta-di-ferro", "La-torre-d-avorio", "hidden", "campaign", "a-b"]);
    });
});
