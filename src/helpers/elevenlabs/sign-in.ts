// The player's sign-in to ElevenLabs (D-645): OAuth with PKCE in the browser, the engine a public client whose id is its document on the project's site; the
// refresh token kept in the keychain, never in a file, and the access token only in memory, asked again with it whenever a process needs it.
import type { OAuthClientProvider } from "@modelcontextprotocol/sdk/client/auth.js";
import type { OAuthClientInformationMixed, OAuthTokens } from "@modelcontextprotocol/sdk/shared/auth.js";
import { randomBytes } from "node:crypto";
import { createServer, type Server } from "node:http";
import type { ServiceSignIn } from "../../core/context.ts";
import type { SecretStore } from "../keychain.ts";
import { clientDocument, clientDocumentAddress, elevenLabsScope, elevenLabsServer, redirectAddress, signInPath, signInPort } from "./client.ts";

/** Where the sign-in is kept in the keychain. */
export const signInName = "elevenlabs";

/** What the sign-in reaches: ElevenLabs' server, and a fetch of the tests' own. */
export interface SignInPlaces
{
    server?: string;
    fetch?: typeof fetch;
    /** Where the client's document is read before the sign-in starts: the site's own, else the tests'. */
    document?: string;
}

/** Why a sign-in failed, by a code the page words in its language: the client's document out of reach, no answer in time, ElevenLabs' no, or the port busy. */
export type SignInCode = "document-unreachable" | "timed-out" | "refused" | "port-busy";

/** A sign-in that failed, with its code and the words of why. */
export class SignInFailure extends Error
{
    readonly code: SignInCode;

    constructor(code: SignInCode, message: string)
    {
        super(message);
        this.code = code;
    }
}

/** How long the engine waits for the browser to come back from ElevenLabs. */
export const signInWait = 3 * 60_000;

/** An OAuth client of ElevenLabs' that never opens a browser: it refreshes the access token, and says when the player must sign in again. */
export interface ElevenLabsAuth
{
    provider: OAuthClientProvider;
    /** The access token, refreshed where none is held; undefined where the player must sign in, with why. */
    accessToken(): Promise<{ token: string; } | { why: string; }>;
}

/** Whether a sign-in is kept on this computer. */
export function signedIn(store: SecretStore): boolean
{
    return kept(store) !== undefined;
}

/** How the sign-in stands on this computer: kept, never made or forgotten, or run out, as ElevenLabs refused to renew it. */
export function signInState(store: SecretStore): "in" | "out" | "expired"
{
    return kept(store) !== undefined ? "in" : store.get(signInName)?.includes('"expired"') === true ? "expired" : "out";
}

/** Why ElevenLabs makes no picture where the sign-in is not kept, or ran out. */
export const notSignedIn = "the player has not signed in to ElevenLabs on this computer";
export const signInRanOut = "the ElevenLabs sign-in on this computer has run out";

/** The client of a process that makes pictures: from the sign-in kept, refreshed when it runs out. */
export function elevenLabsAuth(store: SecretStore, places: SignInPlaces = {}): ElevenLabsAuth
{
    const client = new SignInClient(store);
    const server = places.server ?? elevenLabsServer;
    return {
        provider: client,
        accessToken: async () => {
            const now = kept(store);

            // An access token of another sign-in, as after the player signed out and in again, is never used.
            if (client.access !== undefined && client.accessFor === now?.refresh) {
                return { token: client.access };
            }

            if (now === undefined) {
                return { why: signInState(store) === "expired" ? signInRanOut : notSignedIn };
            }

            try {
                const result = await (await sdkAuth())(client, { serverUrl: server, scope: elevenLabsScope, ...(places.fetch === undefined ? {} : { fetchFn: places.fetch }) });

                if (result === "AUTHORIZED" && client.access !== undefined) {
                    return { token: client.access };
                }
            } catch (error) {
                // Only ElevenLabs' own no ends the sign-in: a network that fails leaves it for the next picture.
                if (!refusedGrant(error)) {
                    return { why: `ElevenLabs did not renew the sign-in: ${error instanceof Error ? error.message : String(error)}` };
                }
            }

            store.set(signInName, JSON.stringify({ expired: true }));
            return { why: signInRanOut };
        },
    };
}

/**
 * Signs the player in to ElevenLabs: opens its page in the browser with `open`, which says the address where it opens none, waits on this computer's port for the browser to come back, at most
 * `waitFor` milliseconds, and keeps the refresh token in `store`. The words of how it went, or throws with what to do.
 */
export async function signIn(store: SecretStore, open: (address: string) => Promise<void>, places: SignInPlaces & { waitFor?: number; signal?: AbortSignal; } = {}): Promise<string>
{
    const client = new SignInClient(store);
    const server = places.server ?? elevenLabsServer;
    const fetchFn = places.fetch === undefined ? {} : { fetchFn: places.fetch };
    await documentReachable(places);
    const back = await listenForCode(client.expected, places.waitFor ?? signInWait, places.signal);
    let opened = "";

    client.redirect = async (address) => {
        opened = address.href;
        await open(address.href);
    };

    try {
        const first = await (await sdkAuth())(client, { serverUrl: server, scope: elevenLabsScope, ...fetchFn });

        if (first === "AUTHORIZED") {
            return "Signed in to ElevenLabs already: the engine makes the pictures with it where the campaign's pictures-by is elevenlabs.";
        }

        const came = await back.code;

        try {
            await (await sdkAuth())(client, { serverUrl: server, scope: elevenLabsScope, authorizationCode: came.code, ...fetchFn });
        } catch (error) {
            came.answer(page("ElevenLabs is not connected", "Go back to RPG Engine: it says why."));
            throw refusedGrant(error) ? new SignInFailure("refused", "ElevenLabs did not take the sign-in's code: try again.") : error;
        }

        came.answer(page("ElevenLabs is connected", "RPG Engine makes your pictures with it now. You can close this tab."));
    } finally {
        back.close();
    }

    return opened === ""
        ? "Signed in to ElevenLabs."
        : "Signed in to ElevenLabs: the engine makes the pictures with it, from your ElevenLabs plan, in each campaign whose pictures-by is elevenlabs (Settings, Pictures).";
}

/** Forgets the sign-in on this computer. */
export function signOut(store: SecretStore): void
{
    store.remove(signInName);
}

// What the keychain keeps: the refresh token and the authorization server it is for.
interface Kept
{
    refresh: string;
    issuer: string;
}

function kept(store: SecretStore): Kept | undefined
{
    try {
        const read = JSON.parse(store.get(signInName) ?? "null") as Partial<Kept> | null;
        return typeof read?.refresh === "string" && typeof read.issuer === "string" ? { refresh: read.refresh, issuer: read.issuer } : undefined;
    } catch {
        return undefined;
    }
}

// The SDK's client of the sign-in: the id is the document's address, the verifier and the state live only as long as the sign-in, and the access token as
// long as the process.
class SignInClient implements OAuthClientProvider
{
    access?: string;
    /** The refresh token the access token came with. */
    accessFor?: string;
    redirect?: (address: URL) => Promise<void>;
    readonly expected = randomBytes(16).toString("hex");
    readonly clientMetadataUrl = clientDocumentAddress;
    private verifier = "";
    private issuer?: string;
    private readonly store: SecretStore;

    constructor(store: SecretStore)
    {
        this.store = store;
        this.issuer = kept(store)?.issuer;
    }

    get redirectUrl(): string {
        return redirectAddress;
    }

    get clientMetadata(): { redirect_uris: string[]; client_name: string; grant_types: string[]; response_types: string[]; token_endpoint_auth_method: string; scope: string; } {
        return { ...clientDocument, scope: elevenLabsScope };
    }

    state(): string
    {
        return this.expected;
    }

    clientInformation(): OAuthClientInformationMixed | undefined
    {
        return this.issuer === undefined ? undefined : { client_id: clientDocumentAddress, issuer: this.issuer };
    }

    saveClientInformation(information: OAuthClientInformationMixed): void
    {
        this.issuer = information.issuer ?? this.issuer;
    }

    tokens(): OAuthTokens | undefined
    {
        const stored = kept(this.store);
        return stored === undefined ? undefined : { access_token: this.access ?? "", token_type: "Bearer", refresh_token: stored.refresh, issuer: stored.issuer };
    }

    saveTokens(tokens: OAuthTokens): void
    {
        this.access = tokens.access_token;
        const issuer = tokens.issuer ?? this.issuer ?? "";
        // A server that gives no new refresh token keeps the old one good.
        const refresh = tokens.refresh_token ?? kept(this.store)?.refresh;

        this.accessFor = refresh;

        if (refresh !== undefined) {
            this.store.set(signInName, JSON.stringify({ refresh, issuer } satisfies Kept));
        }
    }

    async redirectToAuthorization(address: URL): Promise<void>
    {
        // A process that makes pictures never opens the browser: the player signs in again from Settings or the terminal.
        await this.redirect?.(address);
    }

    saveCodeVerifier(verifier: string): void
    {
        this.verifier = verifier;
    }

    codeVerifier(): string
    {
        return this.verifier;
    }
}

// The port of this computer the browser comes back to, with the code, whose tab is answered once the code became a sign-in; any other state, or an error of
// ElevenLabs's, fails the sign-in.
function listenForCode(state: string, waitFor: number, signal?: AbortSignal): Promise<{ code: Promise<CodeBack>; close(): void; }>
{
    let settle: { resolve(code: CodeBack): void; reject(error: Error): void; } = { resolve: () => undefined, reject: () => undefined };
    const code = new Promise<CodeBack>((resolve, reject) => (settle = { resolve, reject }));
    const server: Server = createServer((request, response) => {
        const url = new URL(request.url ?? "/", redirectAddress);

        if (url.pathname !== signInPath) {
            response.writeHead(404).end();
            return;
        }

        const error = url.searchParams.get("error");
        const given = url.searchParams.get("code");
        const fine = error === null && given !== null && url.searchParams.get("state") === state;
        const answer = (text: string): void => void response.writeHead(200, { "content-type": "text/html; charset=utf-8" }).end(text);

        if (fine) {
            settle.resolve({ code: given, answer });
        } else {
            answer(page("ElevenLabs is not connected", "Go back to RPG Engine: it says why."));
            settle.reject(new SignInFailure("refused", error === null ? "the browser came back without the sign-in's code: sign in again." : `ElevenLabs said ${error}: sign in again.`));
        }
    });
    const timer = setTimeout(() => settle.reject(new SignInFailure("timed-out", "no sign-in came back from ElevenLabs in time: sign in again.")), waitFor);
    signal?.addEventListener("abort", () => settle.reject(new Error("the sign-in was cancelled.")), { once: true });

    const close = (): void => {
        clearTimeout(timer);
        server.close();
        server.closeAllConnections();
    };

    code.catch(() => undefined);
    return new Promise((resolve, reject) => {
        server.once(
            "error",
            (error: NodeJS.ErrnoException) =>
                reject(error.code === "EADDRINUSE" ? new SignInFailure("port-busy", `the port ${signInPort} of this computer, where ElevenLabs sends the browser back, is busy: close what uses it and try again.`) : error),
        );
        server.listen(signInPort, "127.0.0.1", () => resolve({ code, close }));
    });
}

// The client's document, which ElevenLabs reads at the sign-in: where it cannot be read, the sign-in would never come back, so it never starts.
async function documentReachable(places: SignInPlaces): Promise<void>
{
    const address = places.document ?? clientDocumentAddress;
    const reached = await (places.fetch ?? fetch)(address, { signal: AbortSignal.timeout(10_000) }).then(
        async (response) => response.ok && ((await response.json().catch(() => undefined)) as { client_id?: string; } | undefined)?.client_id === clientDocumentAddress,
        () => false,
    );

    if (!reached) {
        throw new SignInFailure("document-unreachable", `RPG Engine's page that ElevenLabs reads at the sign-in, ${address}, cannot be reached now: check the connection and try again later.`);
    }
}

// ElevenLabs' no to a code or a refresh token: the SDK's own code, or ElevenLabs' answer as it writes it, { detail: { error: "invalid_grant" } }, which the
// SDK does not read and quotes in its message.
function refusedGrant(error: unknown): boolean
{
    return (error as { errorCode?: string; }).errorCode === "invalid_grant" || (error instanceof Error && error.message.includes('"invalid_grant"'));
}

// The code the browser brought back, and the answer its tab waits for.
interface CodeBack
{
    code: string;
    answer(text: string): void;
}

function page(title: string, text: string): string
{
    return `<!doctype html><meta charset="utf-8"><title>${title}</title><body style="font-family:system-ui;margin:3rem"><h1>${title}</h1><p>${text}</p></body>`;
}

// The SDK's OAuth, loaded only when a sign-in is used: every command starts faster without it.
async function sdkAuth(): Promise<typeof import("@modelcontextprotocol/sdk/client/auth.js").auth>
{
    return (await import("@modelcontextprotocol/sdk/client/auth.js")).auth;
}

/** The sign-in as the page's Settings use it (D-645): its state, the sign-in with the browser `browse` opens, and the sign-out, on `store`. */
export function elevenLabsSignIn(store: SecretStore, browse: (address: string) => Promise<boolean>, places: SignInPlaces & { waitFor?: number; } = {}): ServiceSignIn
{
    return {
        state: () => signInState(store),
        signIn: async (open, signal) => void (await signIn(store, open, { ...places, signal })),
        signOut: () => signOut(store),
        browse,
    };
}
