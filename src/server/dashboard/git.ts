// Git in the page's Settings (D-598): whether git is on this computer, the campaign's repository and where it pushes, and GitHub connected by the player's
// click: the device flow of the engine's OAuth app, a private repository with its remote, the sign-in given to git's own credential helper and forgotten. A
// remote the player has already, as one over SSH, stays theirs. Get the changes brings in what another computer sent online (T-355).
import type { IncomingMessage, ServerResponse } from "node:http";
import { basename } from "node:path";
import { setTimeout as sleep } from "node:timers/promises";
import qrcode from "qrcode-generator";
import { z } from "zod";
import { findCampaign, readSettings } from "../../campaign/index.ts";
import { config } from "../../commands/config/config.ts";
import { commitCampaign, gitProblem, isInLargerRepository, pullCampaign } from "../../commands/shared/campaign/git.ts";
import type { GitHubServer } from "../../core/context.ts";
import { Refusal, type RefusalBody, refusalBody, refusalWords } from "../../core/refusal.ts";
import { withFiles } from "../../core/store.ts";
import { askDeviceCode, askToken, type DeviceCode, gitHubAccount, giveIdentity, hasGit, isRepository, keepCredential, keepsCredentials, makeGitHubRepository, makeRepository, remotes, repositoryName, setRemote } from "../../git/index.ts";
import { readBody, send, sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";

/** GitHub connected from the page, as it stands: the engine at work, the code the player enters at the link, done with the repository's page, or failed and why. */
export type GitHubLink =
    | { state: "working"; }
    | { state: "waiting"; code: string; link: string; }
    | { state: "done"; repository: string; }
    | ({ state: "failed"; } & RefusalBody);

/** Git as the Settings show it: whether it is on this computer, the campaign's repository and where it pushes, what Connect GitHub would do, and how it stands. */
export interface GitShown
{
    git: boolean;
    repository: boolean;
    /** Where the campaign pushes, its first remote, without a user name. */
    remote?: string;
    /** What Connect GitHub does: a new private repository, or a sign-in again for a remote on GitHub that no longer takes this computer's. */
    connect?: "new" | "again";
    github?: GitHubLink;
    /** Whether Get the changes is offered: the campaign has a remote, and the engine commits it. */
    pulls?: true;
}

/** Git as the Settings show it now. */
export async function gitNow(response: ServerResponse, served: Served): Promise<void>
{
    const root = campaignOf(served);

    if (root === undefined) {
        sendJson(response, 404, { error: "There is no campaign here: open one from RPG Engine." });
        return;
    }

    sendJson(response, 200, await gitShown(root, served));
}

/**
 * Connects GitHub at the player's click, { connect: true }, stops waiting for their code, { cancel: true }, or gets the changes of the copy online,
 * { pull: true } (T-355): git as it stands then, or why not.
 */
export async function changeGit(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.union([z.object({ connect: z.literal(true) }).strict(), z.object({ cancel: z.literal(true) }).strict(), z.object({ pull: z.literal(true) }).strict()]).safeParse(
        await readBody(request),
    );
    const root = campaignOf(served);

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send { connect: true } to connect GitHub, { cancel: true } to stop waiting for the code, or { pull: true } to get the changes of the copy online." });
        return;
    }

    if (root === undefined) {
        sendJson(response, 404, { error: "There is no campaign here: open one from RPG Engine." });
        return;
    }

    if ("cancel" in parsed.data) {
        cancelConnection(root);
    }

    const refused = "connect" in parsed.data ? await connectGitHub(root, served) : "pull" in parsed.data ? await getChanges(root, served) : undefined;
    sendJson(response, refused === undefined ? 200 : 409, refused ?? await gitShown(root, served));
}

/** The QR code of the link where the player enters their code, as an SVG picture, while the engine waits for it: a phone signs in there too. */
export function sendGitHubCode(response: ServerResponse, served: Served): void
{
    const root = campaignOf(served);
    const link = root === undefined ? undefined : connections.get(root)?.link;

    if (link?.state !== "waiting") {
        send(response, 404, "text/plain; charset=utf-8", "No GitHub code is waiting: connect GitHub first.");
        return;
    }

    const code = qrcode(0, "M");
    code.addData(link.link);
    code.make();
    send(response, 200, "image/svg+xml", code.createSvgTag({ cellSize: 4, margin: 2, scalable: true }));
}

// GitHub connecting or connected from the page, by campaign: how it stands, and the stop of the wait for the player's code.
const connections = new Map<string, { link: GitHubLink; stop: AbortController; }>();

// Git found on this computer once: never looked for again in this process. Not found, it is looked for at each reading, as after the player installs it.
let gitFound = false;

function campaignOf(served: Served): string | undefined
{
    return withFiles(served.session, () => findCampaign(served.context.folder));
}

async function gitShown(root: string, served: Served): Promise<GitShown>
{
    gitFound ||= await hasGit();
    const repository = isRepository(root);
    const listed = gitFound && repository ? await remotes(root).catch(() => []) : [];
    const link = connections.get(root)?.link;
    const connect = connectWay(root, listed, served.context.github);
    return {
        git: gitFound,
        repository,
        ...(listed[0] === undefined ? {} : { remote: withUser(listed[0].url, "") }),
        ...(connect === undefined ? {} : { connect }),
        ...(link === undefined ? {} : { github: link }),
        ...(listed.length > 0 && commitsOn(root) ? { pulls: true as const } : {}),
    };
}

/** Whether the engine uses git for the campaign, if only to get the changes, as its setting of git says on the disk, where the commits read it. */
function commitsOn(root: string): boolean
{
    try {
        return (readSettings(root).git ?? "off") !== "off";
    } catch {
        return false;
    }
}

/** Gets the changes of the copy online, with a commit before and a push after where the settings push: undefined once they came, else why not (T-355). */
async function getChanges(root: string, served: Served): Promise<RefusalBody | undefined>
{
    if ((await gitShown(root, served)).pulls !== true) {
        return refusalWords("The campaign has no remote, or the engine does not commit it: add a remote or connect GitHub, and turn the setting git on, then try again.", "git-no-pull");
    }

    await pullCampaign(root);
    const problem = gitProblem(root);

    if (problem === undefined) {
        return undefined;
    }

    return problem.kind === "conflict" ? refusalWords(problem.why, "git-conflict") : refusalWords(`Git stopped half way: ${problem.why}`, "git-failed", { why: problem.why });
}

/**
 * What Connect GitHub does: a new repository where the campaign has none, or one of its own with no remote; a sign-in again where GitHub no longer takes
 * this computer's; nothing in a larger repository, nor where the remote is the player's own, which the engine leaves as it is.
 */
function connectWay(root: string, listed: { name: string; url: string; }[], server: GitHubServer | undefined): GitShown["connect"]
{
    if (!gitFound || isInLargerRepository(root)) {
        return undefined;
    }

    if (listed.length === 0) {
        return "new";
    }

    return gitProblem(root)?.kind === "access" && server !== undefined && gitHubRemote(listed, server) !== undefined ? "again" : undefined;
}

/** Starts connecting GitHub: undefined once the player has a code to enter, or one is on its way already; else why not. */
async function connectGitHub(root: string, served: Served): Promise<RefusalBody | undefined>
{
    const server = served.context.github;
    const state = connections.get(root)?.link.state;

    if (state === "working" || state === "waiting") {
        return undefined;
    }

    if (server === undefined) {
        return refusalWords("This server does not reach GitHub: open the campaign from RPG Engine, then try again.", "github-none");
    }

    const shown = await gitShown(root, served);

    if (!shown.git) {
        return refusalWords("Git is not on this computer: install it from https://git-scm.com/downloads, then try again.", "git-missing");
    }

    if (shown.connect === undefined) {
        return isInLargerRepository(root)
            ? refusalWords("The campaign is in a repository that holds other folders too, which is the player's own: the engine connects no GitHub there.", "git-larger")
            : refusalWords(`The campaign already pushes to ${shown.remote ?? "a remote"}, which is the player's own: the engine leaves it as it is.`, "git-own-remote", { remote: shown.remote ?? "" });
    }

    if (!await keepsCredentials(root, server.site)) {
        return refusalWords(
            "git keeps no passwords on this computer, or keeps them in clear: install Git Credential Manager, or set credential.helper to your system's keychain, then try again.",
            "git-no-keychain",
        );
    }

    const stop = new AbortController();
    connections.set(root, { link: { state: "working" }, stop });

    try {
        const device = await askDeviceCode(server, stop.signal);
        connections.set(root, { link: { state: "waiting", code: device.code, link: device.link }, stop });
        void follow(root, served, server, device, shown.connect, stop);
        return undefined;
    } catch (error) {
        connections.delete(root);
        return refusalBody(error);
    }
}

/** Stops waiting for the player's code; what is already at work once they entered it goes on to its end. */
function cancelConnection(root: string): void
{
    const connection = connections.get(root);

    if (connection?.link.state === "waiting") {
        connection.stop.abort();
        connections.delete(root);
    }
}

/** Waits for the player to enter their code, then connects: how it ends is kept for the page, which hears of each step. */
async function follow(root: string, served: Served, server: GitHubServer, device: DeviceCode, way: "new" | "again", stop: AbortController): Promise<void>
{
    const tell = (link: GitHubLink): void => {
        if (!stop.signal.aborted) {
            connections.set(root, { link, stop });
            served.notify();
        }
    };

    try {
        const token = await waitForToken(server, device, served, stop.signal);
        tell({ state: "working" });
        tell({ state: "done", repository: way === "new" ? await connectNew(root, served, server, token) : await signInAgain(root, server, token) });
    } catch (error) {
        // What git said where it stopped half way, as the engine's words in a value.
        const message = error instanceof Error ? error.message : String(error);
        tell({ state: "failed", ...(error instanceof Refusal ? refusalBody(error) : refusalWords(`Git stopped half way: ${message}`, "git-failed", { why: message })) });
    }
}

/** Asks GitHub for the token at the pace it says until the player entered the code, through a network that drops for a while, until the code expires. */
async function waitForToken(server: GitHubServer, device: DeviceCode, served: Served, signal: AbortSignal): Promise<string>
{
    const until = served.context.now().getTime() + device.expires * 1000;
    let wait = device.interval;

    for (;;) {
        await sleep(wait * 1000, undefined, { signal });

        if (served.context.now().getTime() > until) {
            throw new Refusal("The code expired before the player entered it on GitHub: connect GitHub again for a new one.", "github-expired");
        }

        try {
            const answer = await askToken(server, device, signal);

            if ("token" in answer) {
                return answer.token;
            }

            wait = answer.wait;
        } catch (error) {
            if (!(error instanceof Refusal) || error.code !== "github-unreachable") {
                throw error;
            }
        }
    }
}

/**
 * A new private repository for the campaign: the sign-in given to git's credential helper first, so that nothing is made where it cannot be kept; then the
 * repository, the campaign's folder made one where it is not, its remote with the account's name, who commits where git knows no one, the push turned on,
 * and the first push. The repository's page.
 */
async function connectNew(root: string, served: Served, server: GitHubServer, token: string): Promise<string>
{
    const account = await gitHubAccount(server, token);
    await keepCredential(root, server.site, account.login, token);
    const made = await makeGitHubRepository(server, token, repositoryName(basename(root)));

    if (!isRepository(root)) {
        await makeRepository(root);
    }

    // The account's name in the address picks its sign-in where git keeps more than one for GitHub.
    await setRemote(root, "origin", withUser(made.cloneUrl, account.login));
    await giveIdentity(root, account.name ?? account.login, `${account.id}+${account.login}@users.noreply.github.com`);
    withFiles(served.session, () => {
        if (readSettings(root).git !== "push") {
            config.run(config.input.parse({ setting: "git", value: "push" }), { ...served.context, actor: "player" });
        }
    });
    await commitCampaign(root, "rpg: the campaign on GitHub");
    return made.page;
}

/** The sign-in given again to git's credential helper, the remote on GitHub named by the account, then the push that failed tried again. Its page. */
async function signInAgain(root: string, server: GitHubServer, token: string): Promise<string>
{
    const account = await gitHubAccount(server, token);
    await keepCredential(root, server.site, account.login, token);
    const remote = gitHubRemote(await remotes(root), server);

    if (remote !== undefined) {
        await setRemote(root, remote.name, withUser(remote.url, account.login));
    }

    await commitCampaign(root, "rpg: signed in to GitHub again");
    return remote === undefined ? server.site : withUser(remote.url, "").replace(/\.git$/, "");
}

/** The first remote at GitHub's site over https, which a sign-in there serves. */
function gitHubRemote(listed: { name: string; url: string; }[], server: GitHubServer): { name: string; url: string; } | undefined
{
    const site = URL.parse(server.site);
    return listed.find((remote) => {
        const url = URL.parse(remote.url);
        return url !== null && site !== null && url.protocol === site.protocol && url.host === site.host;
    });
}

/** An https address with `user` as its user name, or none, and never a password; any other address, as SSH's, as it is. */
function withUser(address: string, user: string): string
{
    const url = URL.parse(address);

    if (url === null || !/^https?:$/.test(url.protocol)) {
        return address;
    }

    url.username = user;
    url.password = "";
    return url.toString();
}
