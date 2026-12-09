// ElevenLabs as a maker of pictures the engine calls itself (D-645): never through the master. With the player's sign-in it asks creative_generate_image
// for one picture from the brief, then creative_get_flow_run_status until it is done, downloads it, and hands the file to the image command.
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { MadePicture, PictureMaker, PictureSubject } from "../../core/context.ts";
import { getVersion } from "../../core/version.ts";
import { serviceBrief } from "../briefs.ts";
import { osKeychain, type SecretStore } from "../keychain.ts";
import { elevenLabsServer } from "./client.ts";
import { elevenLabsAuth, notSignedIn, type SignInPlaces, signInRanOut, signInState } from "./sign-in.ts";
import { fullAddress, imageArguments, readResult, runOf, type RunState, runState, type ToolShape } from "./tools.ts";

/** What the player reads where ElevenLabs cannot make the pictures, and how to have them (D-341). */
export const elevenLabsSays = {
    signedOut: { why: notSignedIn, fix: signInFix() },
    expired: { why: signInRanOut, fix: signInFix() },
};

/** The tools of ElevenLabs' server as the maker calls them: in the tests, a fake. */
export interface ElevenLabsTools
{
    list(): Promise<ToolShape[]>;
    call(name: string, args: Record<string, unknown>): Promise<{ isError?: boolean; content?: unknown; structuredContent?: unknown; }>;
    close(): Promise<void>;
}

/** What the maker reaches, the tests' own in place of the network, and how long it waits. */
export interface ElevenLabsPlaces extends SignInPlaces
{
    connect?: (token: string) => Promise<ElevenLabsTools>;
    /** Between two askings of the generation, and at most in all, in milliseconds. */
    every?: number;
    waitFor?: number;
}

/** ElevenLabs as the campaign's maker of pictures, with the sign-in kept in `store`. */
export function elevenLabsPictures(store: SecretStore = osKeychain(), places: ElevenLabsPlaces = {}): PictureMaker
{
    const signIn = elevenLabsAuth(store, places);
    const connect = places.connect ?? ((token: string) => connectTo(places.server ?? elevenLabsServer, token, places.fetch));
    return {
        ready: () => {
            const state = signInState(store);
            return state === "in" ? { ready: true, maker: "ElevenLabs" } : { ready: false, ...elevenLabsSays[state === "expired" ? "expired" : "signedOut"] };
        },
        make: async (subject) => {
            const token = await signIn.accessToken();

            if ("why" in token) {
                return { refused: token.why, onlyThis: true };
            }

            try {
                const tools = await connect(token.token);

                try {
                    return await made(tools, subject, places);
                } finally {
                    await tools.close().catch(() => undefined);
                }
            } catch (error) {
                return { refused: `ElevenLabs could not be reached: ${error instanceof Error ? error.message : String(error)}`, onlyThis: true };
            }
        },
    };
}

const generate = "creative_generate_image";
const status = "creative_get_flow_run_status";
const generations = "creative_get_generations";

// One picture: started with one of the engine's models, its run asked about until it is done, downloaded into a folder of its own, which done() takes away.
async function made(tools: ElevenLabsTools, subject: PictureSubject, places: ElevenLabsPlaces): Promise<MadePicture | { refused: string; onlyThis?: true; }>
{
    const listed = await tools.list();
    const making = listed.find((tool) => tool.name === generate);
    const missingTool = [generate, status, generations].find((name) => !listed.some((tool) => tool.name === name));

    if (making === undefined || missingTool !== undefined) {
        return { refused: `ElevenLabs' server gave no ${missingTool ?? generate} tool: its pictures need the full creative server, which this sign-in does not reach` };
    }

    const asked = imageArguments(making, serviceBrief(subject));

    if ("missing" in asked) {
        return { refused: `ElevenLabs' ${generate} no longer offers ${asked.missing}, which the engine makes pictures with` };
    }

    const started = await tools.call(generate, asked.args);
    const said = readResult(started);
    const run = runOf(said.values);

    if (started.isError === true || run === undefined) {
        return { refused: `ElevenLabs made no picture: ${said.text}`, ...(started.isError === true ? {} : { onlyThis: true as const }) };
    }

    const every = places.every ?? 5_000;
    const until = Date.now() + (places.waitFor ?? 180_000);
    let state: RunState = { going: true };

    while ("going" in state && Date.now() < until) {
        // As long as the server says to wait, never longer than every.
        const pause = Math.min(state.wait ?? every, every);
        await new Promise((resolve) => setTimeout(resolve, pause));
        const read = await tools.call(status, { flow_id: run.flow, session_ids: run.sessions });

        if (read.isError === true) {
            return { refused: `ElevenLabs did not say how the picture stands: ${readResult(read).text}`, onlyThis: true };
        }

        state = runState(readResult(read).values);
    }

    if ("failed" in state) {
        return { refused: `ElevenLabs could not make the picture: ${state.failed}`, onlyThis: true };
    }

    if ("going" in state) {
        return { refused: "ElevenLabs had not finished the picture after three minutes", onlyThis: true };
    }

    const address = state.address ?? (state.generation === undefined ? undefined : fullAddress(readResult(await tools.call(generations, { flow_id: run.flow, generation_ids: [state.generation] })).values));
    return address === undefined ? { refused: "ElevenLabs finished the picture but gave no address to download it from", onlyThis: true } : downloaded(address, places.fetch ?? fetch);
}

// The picture at its signed address, which needs no sign-in, into a folder of its own.
async function downloaded(address: string, fetchFn: typeof fetch): Promise<MadePicture | { refused: string; onlyThis: true; }>
{
    const response = await fetchFn(address);

    if (!response.ok) {
        return { refused: `ElevenLabs' picture could not be downloaded: ${response.status} ${response.statusText}`, onlyThis: true };
    }

    const type = response.headers.get("content-type") ?? "";
    const extension = type.includes("jpeg") ? "jpg" : type.includes("webp") ? "webp" : "png";
    const folder = mkdtempSync(join(tmpdir(), "rpg-elevenlabs-"));
    const file = join(folder, `picture.${extension}`);
    writeFileSync(file, Buffer.from(await response.arrayBuffer()));
    return { file, done: () => rmSync(folder, { recursive: true, force: true }) };
}

// The SDK's client on ElevenLabs' server, with the access token of the sign-in; loaded only here, as every command starts faster without it.
async function connectTo(server: string, token: string, fetchFn?: typeof fetch): Promise<ElevenLabsTools>
{
    const { Client } = await import("@modelcontextprotocol/sdk/client/index.js");
    const { StreamableHTTPClientTransport } = await import("@modelcontextprotocol/sdk/client/streamableHttp.js");
    const client = new Client({ name: "rpg-engine", version: getVersion() });
    const transport = new StreamableHTTPClientTransport(new URL(server), { requestInit: { headers: { authorization: `Bearer ${token}` } }, ...(fetchFn === undefined ? {} : { fetch: fetchFn }) });
    await client.connect(transport);
    return {
        // The server gives its tools a page at a time, the agents' first: the creative ones come only on the later pages.
        list: async () => {
            const tools = [];
            let cursor: string | undefined;

            do {
                const page = await client.listTools(cursor === undefined ? undefined : { cursor });
                tools.push(...page.tools);
                cursor = page.nextCursor;
            } while (cursor !== undefined);

            return tools;
        },
        call: async (name, args) => (await client.callTool({ name, arguments: args })) as { isError?: boolean; content?: unknown; structuredContent?: unknown; },
        close: () => client.close(),
    };
}

// How the player signs in: on the page, below the choice, or in a terminal.
function signInFix(): string
{
    return "Pictures with ElevenLabs need it connected on this computer: choose Connect ElevenLabs below Who makes them, or run `rpg sign-in elevenlabs` in a terminal.";
}
