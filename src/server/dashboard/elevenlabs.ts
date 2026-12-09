// ElevenLabs in the page's Settings (D-645): the player's sign-in on this computer, made at a click as rpg sign-in elevenlabs makes it, with ElevenLabs'
// page opened in the player's browser by the server itself, and opened again at a click while the engine waits, for a browser that lost the request at
// ElevenLabs' own login; how it stands, and the sign-out. One sign-in at a time, as its port is one.
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { ServiceSignIn } from "../../core/context.ts";
import { readBody, sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";

/**
 * The sign-in as the Settings show it: kept, never made, run out; whether the engine waits for it, or why the last one failed, with the code the page words
 * it by where it knows it: the client's document out of reach, or no answer in time.
 */
export interface ElevenLabsShown
{
    account: "in" | "out" | "expired";
    waiting?: true;
    failed?: { why: string; code?: string; };
}

/** The sign-in as it stands now. */
export function elevenLabsNow(response: ServerResponse, served: Served): void
{
    const service = served.context.elevenLabs;

    if (service === undefined) {
        sendJson(response, 404, { error: "This server signs in to no service: open the campaign from RPG Engine." });
        return;
    }

    sendJson(response, 200, shown(service));
}

/**
 * Starts the sign-in, { signIn: true }, opens its page again, { reopen: true }, stops waiting for it, { cancel: true }, or forgets it, { signOut: true }: the
 * sign-in as it stands then.
 */
export async function changeElevenLabs(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const asked = z.union([
        z.object({ signIn: z.literal(true) }).strict(),
        z.object({ reopen: z.literal(true) }).strict(),
        z.object({ cancel: z.literal(true) }).strict(),
        z.object({ signOut: z.literal(true) }).strict(),
    ]).safeParse(await readBody(request));
    const service = served.context.elevenLabs;

    if (!asked.success) {
        sendJson(response, 400, {
            error: "Send { signIn: true } to connect ElevenLabs, { reopen: true } to open its page again, { cancel: true } to stop waiting for it, or { signOut: true } to sign out.",
        });
        return;
    }

    if (service === undefined) {
        sendJson(response, 404, { error: "This server signs in to no service: open the campaign from RPG Engine." });
        return;
    }

    if ("signIn" in asked.data) {
        await start(service);
    } else if ("reopen" in asked.data) {
        // The same link, of the same sign-in: its state and its verifier still wait for the code.
        if (signing?.link !== undefined) {
            await service.browse(signing.link);
        }
    } else {
        signing?.stop.abort();
        signing = undefined;
        failed = undefined;

        if ("signOut" in asked.data) {
            service.signOut();
        }
    }

    sendJson(response, 200, shown(service));
}

// The sign-in under way, with ElevenLabs' link once it is known, and the stop of its wait; why the last one failed.
let signing: { link?: string; stop: AbortController; } | undefined;
let failed: ElevenLabsShown["failed"];

function shown(service: ServiceSignIn): ElevenLabsShown
{
    return { account: service.state(), ...(signing === undefined ? {} : { waiting: true as const }), ...(failed === undefined ? {} : { failed }) };
}

// Starts the sign-in in the background, opening ElevenLabs' page in the browser, and waits until it is open, or the sign-in ended; a browser that would not
// start ends it, with why.
async function start(service: ServiceSignIn): Promise<void>
{
    if (signing !== undefined) {
        return;
    }

    const own = { stop: new AbortController() } as { link?: string; stop: AbortController; };
    signing = own;
    failed = undefined;
    let opened: () => void = () => undefined;
    const shownThere = new Promise<void>((resolve) => (opened = resolve));
    const ended = service.signIn(async (address) => {
        own.link = address;

        if (!await service.browse(address)) {
            failed = { why: "no browser opened on this computer" };
            own.stop.abort();

            if (signing === own) {
                signing = undefined;
            }
        }

        opened();
    }, own.stop.signal).then(
        () => undefined,
        (error: unknown) => {
            // A cancel the player asked for is no failure.
            if (!own.stop.signal.aborted) {
                const code = (error as { code?: unknown; }).code;
                failed = { why: error instanceof Error ? error.message : String(error), ...(typeof code === "string" ? { code } : {}) };
            }
        },
    ).finally(() => {
        if (signing === own) {
            signing = undefined;
        }
    });
    await Promise.race([shownThere, ended]);
}
