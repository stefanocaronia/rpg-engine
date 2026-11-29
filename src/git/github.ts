// GitHub for a campaign's repository (D-598): the player's sign-in to the engine's OAuth app by the device flow, their account, and a private repository
// made for the campaign. Each failure is a refusal with a code, for the dashboard to say in the player's language.
import type { GitHubServer } from "../core/context.ts";
import { Refusal } from "../core/refusal.ts";

/** The real GitHub, with the engine's OAuth app, registered by its maintainer with the device flow on and tokens that do not expire (D-598). */
export const gitHub: GitHubServer = { site: "https://github.com", api: "https://api.github.com", app: "Ov23lig1cqAow4f7E2dW" };

/** The code the player enters at the link to sign in, the device's own code the engine asks the token with, and how long and how often to ask, in seconds. */
export interface DeviceCode
{
    device: string;
    code: string;
    link: string;
    expires: number;
    interval: number;
}

/** What GitHub answered the engine's ask for the token: the token, or how many seconds to wait before asking again. */
export type TokenAnswer = { token: string; } | { wait: number; };

/** The player's GitHub account, as the token says it. */
export interface GitHubAccount
{
    login: string;
    id: number;
    name?: string;
}

/** A repository made on GitHub: its address for git, and its page. */
export interface MadeRepository
{
    cloneUrl: string;
    page: string;
}

/** Asks GitHub for a code the player enters to let the engine's app at their repositories (the `repo` scope). */
export async function askDeviceCode(server: GitHubServer, signal?: AbortSignal): Promise<DeviceCode>
{
    const { status, body } = await ask(`${server.site}/login/device/code`, { method: "POST", form: { client_id: server.app, scope: "repo" } }, signal);
    const { device_code: device, user_code: code, verification_uri: link, expires_in: expires, interval } = body;

    if (status !== 200 || typeof device !== "string" || typeof code !== "string" || typeof link !== "string") {
        throw said(status, body);
    }

    return { device, code, link, expires: typeof expires === "number" ? expires : 900, interval: typeof interval === "number" ? interval : 5 };
}

/** Asks GitHub once whether the player entered the code: the token, or how long to wait; it throws when they said no or the code expired. */
export async function askToken(server: GitHubServer, device: DeviceCode, signal?: AbortSignal): Promise<TokenAnswer>
{
    const form = { client_id: server.app, device_code: device.device, grant_type: "urn:ietf:params:oauth:grant-type:device_code" };
    const { status, body } = await ask(`${server.site}/login/oauth/access_token`, { method: "POST", form }, signal);

    if (typeof body.access_token === "string") {
        return { token: body.access_token };
    }

    if (body.error === "authorization_pending") {
        return { wait: device.interval };
    }

    // Asked too often: GitHub says the longer wait, else five seconds more.
    if (body.error === "slow_down") {
        return { wait: typeof body.interval === "number" ? body.interval : device.interval + 5 };
    }

    if (body.error === "access_denied") {
        throw new Refusal("The player said no to RPG Engine on GitHub: nothing was connected.", "github-denied");
    }

    if (body.error === "expired_token") {
        throw new Refusal("The code expired before the player entered it on GitHub: connect GitHub again for a new one.", "github-expired");
    }

    throw said(status, body);
}

/** The account the token belongs to. */
export async function gitHubAccount(server: GitHubServer, token: string, signal?: AbortSignal): Promise<GitHubAccount>
{
    const { status, body } = await ask(`${server.api}/user`, { token }, signal);

    if (status !== 200 || typeof body.login !== "string" || typeof body.id !== "number") {
        throw said(status, body);
    }

    return { login: body.login, id: body.id, ...(typeof body.name === "string" && body.name.trim() !== "" ? { name: body.name } : {}) };
}

/** Makes a private repository named `name` in the player's account, or `name-2` and on where they have one of that name already. */
export async function makeGitHubRepository(server: GitHubServer, token: string, name: string, signal?: AbortSignal): Promise<MadeRepository>
{
    for (let tried = 1; tried <= 20; tried++) {
        const json = { name: tried === 1 ? name : `${name}-${tried}`, private: true, description: "A campaign of RPG Engine" };
        const { status, body } = await ask(`${server.api}/user/repos`, { method: "POST", token, json }, signal);

        if (status === 201 && typeof body.clone_url === "string" && typeof body.html_url === "string") {
            return { cloneUrl: body.clone_url, page: body.html_url };
        }

        if (status !== 422 || !JSON.stringify(body.errors ?? "").includes("already exists")) {
            throw said(status, body);
        }
    }

    throw new Refusal(`The player's GitHub account already has repositories named ${name} up to ${name}-20: rename the campaign's folder, then connect GitHub again.`, "github-names", { name });
}

/** The name of a repository for a campaign's folder: its letters, digits, dots and dashes, accents taken off; campaign where none is left. */
export function repositoryName(folderName: string): string
{
    const plain = folderName.normalize("NFD").replace(/\p{M}/gu, "").replace(/[^A-Za-z0-9._-]+/g, "-").replace(/^[-.]+|[-.]+$/g, "").slice(0, 90);
    return plain === "" ? "campaign" : plain;
}

// How long GitHub may take to answer one request.
const longestWait = 30_000;

/** A request to GitHub, a form or JSON sent, with the token where given: its status and its JSON body, or a refusal saying it did not answer. */
async function ask(url: string, request: { method?: string; form?: Record<string, string>; json?: object; token?: string; }, signal?: AbortSignal): Promise<{ status: number; body: Record<string, unknown>; }>
{
    const headers: Record<string, string> = {
        Accept: request.token === undefined ? "application/json" : "application/vnd.github+json",
        "User-Agent": "rpg-engine",
        ...(request.token === undefined ? {} : { Authorization: `Bearer ${request.token}`, "X-GitHub-Api-Version": "2022-11-28" }),
        ...(request.form === undefined ? {} : { "Content-Type": "application/x-www-form-urlencoded" }),
        ...(request.json === undefined ? {} : { "Content-Type": "application/json" }),
    };
    const body = request.form !== undefined ? new URLSearchParams(request.form).toString() : request.json === undefined ? undefined : JSON.stringify(request.json);
    const stop = signal === undefined ? AbortSignal.timeout(longestWait) : AbortSignal.any([signal, AbortSignal.timeout(longestWait)]);
    let response: Response;

    try {
        response = await fetch(url, { method: request.method ?? "GET", headers, ...(body === undefined ? {} : { body }), signal: stop });
    } catch (error) {
        // The player's cancel stops it as it is, said by no one.
        if (signal?.aborted === true) {
            throw error;
        }

        const why = error instanceof Error ? (error.cause instanceof Error ? error.cause.message : error.message) : String(error);
        throw new Refusal(`GitHub did not answer (${why}): check this computer's network, then connect GitHub again.`, "github-unreachable", { why });
    }

    const read = await response.json().catch(() => ({})) as unknown;
    return { status: response.status, body: typeof read === "object" && read !== null && !Array.isArray(read) ? read as Record<string, unknown> : {} };
}

/** GitHub's own refusal, in its words. */
function said(status: number, body: Record<string, unknown>): Refusal
{
    const words = [body.error_description, body.message, body.error].find((one) => typeof one === "string" && one.trim() !== "");
    const why = typeof words === "string" ? words : `status ${status}`;
    return new Refusal(`GitHub answered ${why}: try connecting GitHub again later.`, "github-said", { why });
}
