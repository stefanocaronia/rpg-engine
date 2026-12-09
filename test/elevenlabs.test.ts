// ElevenLabs as a service the engine calls itself (D-645): the sign-in with the browser and the keychain, and a picture made with creative_generate_image and
// creative_get_generations, against a server of the test's own that speaks OAuth and MCP as ElevenLabs' does; never the network, never the real keychain.
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import { existsSync, readFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { z } from "zod";

import type { PictureSubject, ServiceSignIn } from "../src/core/context.ts";
import { clientDocumentAddress } from "../src/helpers/elevenlabs/client.ts";
import { elevenLabsPictures, elevenLabsSignIn, signedIn, signIn, signInName, signInState, signOut } from "../src/helpers/elevenlabs/index.ts";
import { fullAddress, imageArguments, readResult, runOf, runState } from "../src/helpers/elevenlabs/tools.ts";
import { memoryStore } from "../src/helpers/keychain.ts";
import { changeElevenLabs, elevenLabsNow, type ElevenLabsShown } from "../src/server/dashboard/elevenlabs.ts";
import type { Served } from "../src/server/dashboard/index.ts";

const png = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3]);
const bridge: PictureSubject = { kind: "place", name: "Ponte", seen: "un ponte di pietra", unseen: ["ragni"] };

/** What the fake ElevenLabs saw: the codes it gave, the tokens it took, the arguments of each tool, and how many times the picture was asked before it was done. */
interface Seen
{
    tokens: string[];
    refreshes: string[];
    exchanges: { code: string; verifier: string; clientId: string; }[];
    generated: Record<string, unknown>[];
    asked: Record<string, unknown>[];
    bearers: string[];
}

let server: Server;
let base = "";
let seen: Seen;
let pending = 1;

beforeAll(async () => {
    server = createServer((request, response) => void answer(request, response));
    await new Promise<void>((resolve) => server.listen(0, "127.0.0.1", resolve));
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
});

afterAll(() => new Promise<void>((resolve) => server.close(() => resolve())));

function fresh(): void
{
    seen = { tokens: [], refreshes: [], exchanges: [], generated: [], asked: [], bearers: [] };
    pending = 1;
}

describe("ElevenLabs' tools as the engine calls them (D-645)", () => {
    const generate = (models: string[]) => ({ name: "creative_generate_image", inputSchema: { properties: { prompt: { type: "string" }, model_id: { type: "string", enum: models } }, required: ["prompt", "model_id"] } });

    it("asks one picture of the brief with the first of the engine's models the tool offers, and says so where it offers none", () => {
        expect(imageArguments(generate(["gpt-image-2", "recraft-v4.1-flash", "krea-3"]), "a bridge")).toEqual({ args: { prompt: "a bridge", model_id: "recraft-v4.1-flash", generations_count: 1 } });
        expect(imageArguments(generate(["gpt-image-2", "krea-3"]), "a bridge")).toMatchObject({ args: { model_id: "krea-3" } });
        expect(imageArguments(generate(["gpt-image-2"]), "a bridge")).toEqual({ missing: "one of the models recraft-v4.1-flash, krea-3, bytedance-seedream-4" });
    });

    it("reads the run a generation started, how it stands, and the full picture's address", () => {
        expect(runOf({ flow_id: "f1", session_ids: ["s1"] })).toEqual({ flow: "f1", sessions: ["s1"] });
        expect(runOf({ flow_id: "f1", session_ids: [] })).toBeUndefined();
        expect(runState({ all_completed: false, has_failures: false, poll_after_seconds: 5 })).toEqual({ going: true, wait: 5000 });
        expect(runState({ all_completed: false, has_failures: true, generations: [{ id: "g1", status: "failed", error: "moderation" }] })).toEqual({ failed: "moderation" });
        expect(runState({ all_completed: true, generations: [{ id: "g1", status: "completed", content_url: "https://x/g1.webp" }] })).toEqual({ done: true, address: "https://x/g1.webp", generation: "g1" });
        expect(runState({ all_completed: true, generations: [{ id: "g1", status: "completed" }] })).toEqual({ done: true, generation: "g1" });
        expect(fullAddress({ generations: [{ generation_id: "g1", full_res_url: "https://x/full.png" }] })).toBe("https://x/full.png");
        expect(readResult({ content: [{ type: "text", text: '{"a":1}' }] })).toEqual({ text: '{"a":1}', values: { a: 1 } });
    });
});

describe("the player's sign-in to ElevenLabs (D-645)", () => {
    it("signs in with the browser, PKCE and the client's document as its id, keeping only the refresh token in the keychain, and signs out", async () => {
        fresh();
        const store = memoryStore();
        let opened = "";
        let tab: Promise<string> = Promise.resolve("");

        // The browser: ElevenLabs' page sends it back to this computer's port with the code; its tab hears it is done once the code became a sign-in.
        const browser = async (address: string): Promise<void> => {
            opened = address;
            tab = fetch(address).then((answer) => answer.text());
            await Promise.resolve();
        };

        expect(await signIn(store, browser, { server: `${base}/v1/mcp-creative`, document: `${base}/oauth/client.json` })).toMatch(/^Signed in to ElevenLabs: the engine makes the pictures with it/);
        const asked = new URL(opened);
        expect(asked.searchParams.get("client_id")).toBe(clientDocumentAddress);
        expect(asked.searchParams.get("redirect_uri")).toBe("http://127.0.0.1:47395/elevenlabs/callback");
        expect(asked.searchParams.get("code_challenge_method")).toBe("S256");
        expect(asked.searchParams.get("scope")).toBe("image_video_generation flows");
        expect(seen.exchanges).toEqual([{ code: "code-1", verifier: expect.stringMatching(/^.{43,}$/) as unknown as string, clientId: clientDocumentAddress }]);
        expect(JSON.parse(store.get(signInName) ?? "")).toEqual({ refresh: "refresh-1", issuer: `${base}/` });
        expect(signedIn(store)).toBe(true);
        expect(await tab).toContain("You can close this tab.");
        signOut(store);
        expect(signedIn(store)).toBe(false);
    });

    it("fails the sign-in the browser comes back from without the code, saying to sign in again", async () => {
        fresh();
        const store = memoryStore();
        const refused = async (address: string): Promise<void> => void (await fetch(`http://127.0.0.1:47395/elevenlabs/callback?error=access_denied&state=${new URL(address).searchParams.get("state") ?? ""}`));
        await expect(signIn(store, refused, { server: `${base}/v1/mcp-creative`, document: `${base}/oauth/client.json` })).rejects.toThrow("ElevenLabs said access_denied: sign in again.");
        expect(signedIn(store)).toBe(false);
    });
});

describe("ElevenLabs' pictures, made by the engine (D-645)", () => {
    it("is not ready before the sign-in, with the steps to have it", () => {
        expect(elevenLabsPictures(memoryStore()).ready()).toMatchObject({ ready: false, why: "the player has not signed in to ElevenLabs on this computer", fix: expect.stringContaining("`rpg sign-in elevenlabs`") as unknown });
    });

    it("renews the access token, asks one picture, waits for it, downloads it, and keeps the refresh token ElevenLabs turned", async () => {
        fresh();
        pending = 2;
        const store = memoryStore(new Map([[signInName, JSON.stringify({ refresh: "refresh-1", issuer: `${base}/` })]]));
        const maker = elevenLabsPictures(store, { server: `${base}/v1/mcp-creative`, every: 5 });
        expect(maker.ready()).toEqual({ ready: true, maker: "ElevenLabs" });
        const made = await maker.make(bridge);

        if ("refused" in made) {
            throw new Error(made.refused);
        }

        expect(readFileSync(made.file)).toEqual(png);
        expect(made.file).toMatch(/picture\.png$/);
        made.done();
        expect(existsSync(made.file)).toBe(false);
        expect(seen.refreshes).toEqual(["refresh-1"]);
        expect(JSON.parse(store.get(signInName) ?? "")).toMatchObject({ refresh: "refresh-2" });
        expect(new Set(seen.bearers)).toEqual(new Set(["access-2"]));
        expect(seen.generated).toEqual([{ prompt: expect.stringContaining("Primary request: Ponte, as adventurers see it arriving: un ponte di pietra") as unknown, model_id: "recraft-v4.1-flash", generations_count: 1 }]);
        expect(String(seen.generated[0]?.prompt)).not.toContain("Use your built-in image generation tool");
        // Its run asked about until done, then the full picture of its generation, as the status gave no address.
        expect(seen.asked).toEqual([{ flow_id: "f1", session_ids: ["s1"] }, { flow_id: "f1", session_ids: ["s1"] }, { flow_id: "f1", generation_ids: ["gen-1"] }]);
    });

    it("refuses with why where the sign-in ran out, or ElevenLabs refuses the picture", async () => {
        fresh();
        const expired = memoryStore(new Map([[signInName, JSON.stringify({ refresh: "revoked", issuer: `${base}/` })]]));
        expect(await elevenLabsPictures(expired, { server: `${base}/v1/mcp-creative`, every: 5 }).make(bridge)).toMatchObject({ refused: expect.stringMatching(/sign-in/) as unknown, onlyThis: true });
        fresh();
        const store = memoryStore(new Map([[signInName, JSON.stringify({ refresh: "refresh-1", issuer: `${base}/` })]]));
        const refused = await elevenLabsPictures(store, { server: `${base}/v1/mcp-creative`, every: 5 }).make({ ...bridge, seen: "limit" });
        expect(refused).toEqual({ refused: "ElevenLabs made no picture: daily_generation_limit_reached" });
    });
});

// The fake ElevenLabs: the protected resource's and the authorization server's documents, the authorization page, the token endpoint, the MCP server and the
// picture's signed address.
async function answer(request: IncomingMessage, response: ServerResponse): Promise<void>
{
    const url = new URL(request.url ?? "/", base);
    const body = await new Promise<string>((resolve) => {
        let text = "";
        request.on("data", (chunk: Buffer) => (text += chunk.toString()));
        request.on("end", () => resolve(text));
    });
    const json = (value: unknown, status = 200): void => void response.writeHead(status, { "content-type": "application/json" }).end(JSON.stringify(value));

    if (url.pathname === "/.well-known/oauth-protected-resource/v1/mcp-creative") {
        return json({ resource: `${base}/v1/mcp-creative`, authorization_servers: [`${base}/`], scopes_supported: ["image_video_generation", "flows", "convai_read"] });
    }

    if (url.pathname === "/.well-known/oauth-authorization-server") {
        return json({
            issuer: `${base}/`,
            authorization_endpoint: `${base}/authorize`,
            token_endpoint: `${base}/token`,
            response_types_supported: ["code"],
            grant_types_supported: ["authorization_code", "refresh_token"],
            code_challenge_methods_supported: ["S256"],
            token_endpoint_auth_methods_supported: ["none"],
            client_id_metadata_document_supported: true,
        });
    }

    if (url.pathname === "/authorize") {
        const back = new URL(url.searchParams.get("redirect_uri") ?? "");
        back.searchParams.set("code", "code-1");
        back.searchParams.set("state", url.searchParams.get("state") ?? "");
        response.writeHead(302, { location: back.href }).end();
        return;
    }

    if (url.pathname === "/token") {
        const form = new URLSearchParams(body);

        if (form.get("grant_type") === "authorization_code") {
            seen.exchanges.push({ code: form.get("code") ?? "", verifier: form.get("code_verifier") ?? "", clientId: form.get("client_id") ?? "" });
            // ElevenLabs' no as it writes it, which the SDK does not read (tried on 9 December).
            return form.get("code") === "code-1"
                ? json({ access_token: "access-1", token_type: "Bearer", expires_in: 3600, refresh_token: "refresh-1" })
                : json({ detail: { error: "invalid_grant", error_description: "Invalid authorization code" } }, 400);
        }

        const refresh = form.get("refresh_token") ?? "";
        seen.refreshes.push(refresh);
        return refresh === "refresh-1"
            ? json({ access_token: "access-2", token_type: "Bearer", expires_in: 3600, refresh_token: "refresh-2" })
            : json({ detail: { error: "invalid_grant", error_description: "the refresh token was revoked" } }, 400);
    }

    if (url.pathname === "/oauth/client.json") {
        return json({ client_id: clientDocumentAddress });
    }

    if (url.pathname === "/picture.png") {
        response.writeHead(200, { "content-type": "image/png" }).end(png);
        return;
    }

    if (url.pathname === "/v1/mcp-creative") {
        const bearer = (request.headers.authorization ?? "").replace(/^Bearer /, "");

        if (bearer !== "access-2") {
            response.writeHead(401, { "www-authenticate": `Bearer resource_metadata="${base}/.well-known/oauth-protected-resource/v1/mcp-creative"` }).end();
            return;
        }

        seen.bearers.push(bearer);
        const mcp = new McpServer({ name: "fake-elevenlabs", version: "1" });
        mcp.registerTool("creative_generate_image", {
            inputSchema: { prompt: z.string(), model_id: z.enum(["gpt-image-2", "recraft-v4.1-flash"]), generations_count: z.number().int().optional() },
        }, (args) => {
            seen.generated.push(args);
            return args.prompt.includes("limit")
                ? { isError: true, content: [{ type: "text", text: "daily_generation_limit_reached" }] }
                : { content: [{ type: "text", text: JSON.stringify({ flow_id: "f1", session_ids: ["s1"], pending: [{ generation_id: "gen-1" }], poll_after_seconds: 0 }) }] };
        });
        mcp.registerTool("creative_get_flow_run_status", { inputSchema: { flow_id: z.string(), session_ids: z.array(z.string()) } }, (args) => {
            seen.asked.push(args);
            pending -= 1;
            const now = pending > 0
                ? { all_completed: false, has_failures: false, poll_after_seconds: 0, generations: [{ id: "gen-1", status: "processing" }] }
                : { all_completed: true, has_failures: false, generations: [{ id: "gen-1", status: "completed" }] };
            return { content: [{ type: "text", text: JSON.stringify(now) }] };
        });
        mcp.registerTool("creative_get_generations", { inputSchema: { flow_id: z.string(), generation_ids: z.array(z.string()) } }, (args) => {
            seen.asked.push(args);
            return { content: [{ type: "text", text: JSON.stringify({ flow_id: "f1", generations: [{ generation_id: "gen-1", status: "completed", full_res_url: `${base}/picture.png` }] }) }] };
        });
        const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
        await mcp.connect(transport);
        await transport.handleRequest(request, response, body === "" ? undefined : JSON.parse(body));
        return;
    }

    response.writeHead(404).end();
}

describe("ElevenLabs' sign-in in the page's Settings (D-645)", () => {
    it("tells how the sign-in stands, opens ElevenLabs' page in the browser, opens the same again, takes the browser's return, cancels the wait and signs out", async () => {
        fresh();
        const store = memoryStore();
        const browsed: string[] = [];
        const page = await pageFor(elevenLabsSignIn(store, browser(browsed), { server: `${base}/v1/mcp-creative`, document: `${base}/oauth/client.json` }));

        try {
            expect(await (await page.get()).json()).toEqual({ account: "out" });
            const started = await (await page.post({ signIn: true })).json() as ElevenLabsShown;
            expect(started).toEqual({ account: "out", waiting: true });
            const link = browsed[0] ?? "";
            expect(new URL(link).searchParams.get("client_id")).toBe(clientDocumentAddress);
            // A second click while it waits starts no other; Reopen opens the same link of the same sign-in, as after ElevenLabs' own login lost it.
            expect(await (await page.post({ signIn: true })).json()).toEqual(started);
            expect(await (await page.post({ reopen: true })).json()).toEqual(started);
            expect(browsed).toEqual([link, link]);
            // The browser's tab hears it is done once the code became a sign-in.
            expect(await (await fetch(link)).text()).toContain("ElevenLabs is connected");
            expect(await (await page.get()).json()).toEqual({ account: "in" });
            expect(await (await page.post({ signOut: true })).json()).toEqual({ account: "out" });
            // Cancelled while it waits: no failure, and the port is free for the next.
            expect((await (await page.post({ signIn: true })).json() as ElevenLabsShown).waiting).toBe(true);
            expect(await (await page.post({ cancel: true })).json()).toEqual({ account: "out" });
            await waitFor(async () => (await page.post({ signIn: true }).then((answer) => answer.json() as Promise<ElevenLabsShown>)).waiting !== undefined);
            // A code ElevenLabs does not take: said plainly, and the row offers it again.
            const state = new URL(browsed.at(-1) ?? "").searchParams.get("state") ?? "";
            expect(await (await fetch(`http://127.0.0.1:47395/elevenlabs/callback?code=fake&state=${state}`)).text()).toContain("ElevenLabs is not connected");
            expect(await (await page.get()).json()).toEqual({ account: "out", failed: { code: "refused", why: "ElevenLabs did not take the sign-in's code: try again." } });
            expect((await page.post({ nothing: true })).status).toBe(400);
        } finally {
            await page.close();
        }

        // A computer where no browser starts: said at once, never a silent wait.
        const blind = await pageFor(elevenLabsSignIn(store, () => Promise.resolve(false), { server: `${base}/v1/mcp-creative`, document: `${base}/oauth/client.json` }));

        try {
            expect(await (await blind.post({ signIn: true })).json()).toEqual({ account: "out", failed: { why: "no browser opened on this computer" } });
        } finally {
            await blind.close();
        }
    });

    it("says the sign-in ran out once ElevenLabs refused to renew it, and the maker why", async () => {
        fresh();
        const store = memoryStore(new Map([[signInName, JSON.stringify({ refresh: "revoked", issuer: `${base}/` })]]));
        const maker = elevenLabsPictures(store, { server: `${base}/v1/mcp-creative`, every: 5 });
        expect(await maker.make(bridge)).toEqual({ refused: "the ElevenLabs sign-in on this computer has run out", onlyThis: true });
        expect(signInState(store)).toBe("expired");
        expect(maker.ready()).toMatchObject({ ready: false, why: "the ElevenLabs sign-in on this computer has run out", fix: expect.stringContaining("Connect ElevenLabs") as unknown });
    });

    it("never waits where ElevenLabs could not read the client's document, and stops waiting for a browser that never comes back, offering it again", async () => {
        fresh();
        const store = memoryStore();
        const missing = await pageFor(elevenLabsSignIn(store, browser([]), { server: `${base}/v1/mcp-creative`, document: `${base}/oauth/missing.json` }));

        try {
            // At once, with no link to open and nothing to wait for.
            const said = await (await missing.post({ signIn: true })).json() as ElevenLabsShown;
            expect(said).toEqual({ account: "out", failed: { code: "document-unreachable", why: expect.stringContaining("cannot be reached now") as unknown as string } });
        } finally {
            await missing.close();
        }

        const slow = await pageFor(elevenLabsSignIn(store, browser([]), { server: `${base}/v1/mcp-creative`, document: `${base}/oauth/client.json`, waitFor: 200 }));

        try {
            expect((await (await slow.post({ signIn: true })).json() as ElevenLabsShown).waiting).toBe(true);
            await waitFor(async () => ((await (await slow.get()).json()) as ElevenLabsShown).failed?.code === "timed-out");
            expect(await (await slow.get()).json()).toEqual({ account: "out", failed: { code: "timed-out", why: expect.stringContaining("no sign-in came back from ElevenLabs") as unknown as string } });
            // Tried again: the failure is forgotten while it waits.
            expect(await (await slow.post({ signIn: true })).json()).not.toHaveProperty("failed");
            await slow.post({ cancel: true });
        } finally {
            await slow.close();
        }
    });

    it("answers no sign-in where the server signs in to nothing", async () => {
        const page = await pageFor(undefined);

        try {
            expect((await page.get()).status).toBe(404);
        } finally {
            await page.close();
        }
    });
});

/** The page's address of the sign-in, on a server of the test's own, as the dashboard serves it. */
async function pageFor(service: ServiceSignIn | undefined): Promise<{ get(): Promise<Response>; post(body: object): Promise<Response>; close(): Promise<void>; }>
{
    const served = { context: { folder: ".", ...(service === undefined ? {} : { elevenLabs: service }) } } as unknown as Served;
    const page = createServer((request, response) => void (request.method === "POST" ? changeElevenLabs(request, response, served) : elevenLabsNow(response, served)));
    await new Promise<void>((done) => page.listen(0, "127.0.0.1", done));
    const address = `http://127.0.0.1:${(page.address() as AddressInfo).port}/api/elevenlabs`;
    return {
        get: () => fetch(address),
        post: (body) => fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        close: () => new Promise((done) => page.close(() => done())),
    };
}

/** A browser that opens every link it is given, keeping it in `browsed`. */
function browser(browsed: string[]): (address: string) => Promise<boolean>
{
    return (address) => {
        browsed.push(address);
        return Promise.resolve(true);
    };
}

async function waitFor(done: () => Promise<boolean>): Promise<void>
{
    for (let tries = 0; tries < 100; tries++) {
        if (await done()) {
            return;
        }

        await new Promise((resolve) => setTimeout(resolve, 20));
    }

    throw new Error("it never came");
}
