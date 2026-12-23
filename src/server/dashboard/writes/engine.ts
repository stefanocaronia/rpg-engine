import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import type { Context } from "../../../core/context.ts";
import { Refusal } from "../../../core/refusal.ts";
import { getVersion, isNewerVersion } from "../../../core/version.ts";
import { readBody, sendJson } from "../../page/index.ts";
import { askLatest, knownLatest } from "../engine.ts";
import type { Served } from "../index.ts";
import { packageWork } from "./work.ts";

/**
 * rpg-engine itself on the Packages page (D-515 (3)): its version, npm's latest and whether it is newer, asked at most once a day (T-219), and how it is
 * installed; its update, from the page alone with the player's yes in a window of their computer, globally with npm as it was installed, a development link or
 * another install told and never touched; then how the chat takes it.
 */
export async function engineNow(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const updater = served.context.engine;
    const version = runningVersion;

    // Where nothing updates it, as in the demo, its version alone.
    if (updater === undefined) {
        sendJson(response, request.method === "GET" ? 200 : 400, request.method === "GET" ? { version } : { error: "Only the game's server, started by the chat, updates rpg-engine." });
        return;
    }

    // What npm installed since this server started comes with a new chat: said apart, never as the version that runs.
    const onDisk = updater.onDisk();

    if (request.method === "GET") {
        const [latest, installed] = await Promise.all([knownLatest(served, updater), updater.installed()]);
        sendJson(response, 200, {
            version,
            ...(onDisk === version ? {} : { installed: onDisk }),
            ...("failed" in latest ? { failed: latest.failed } : { latest: latest.version, update: isNewerVersion(latest.version, onDisk) }),
            install: installed.how,
            ...("folder" in installed ? { folder: installed.folder } : {}),
            ...(served.packageWork === undefined ? {} : { working: served.packageWork }),
        });
        return;
    }

    const parsed = z.object({ action: z.literal("update") }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send what to do with rpg-engine: { action: update }." });
        return;
    }

    await packageWork(response, served, "rpg-engine", "engine", async (context) => {
        const latest = await askLatest(served, updater);

        if ("failed" in latest) {
            throw new Refusal(`${latest.failed}: update it once this computer is online. Nothing changed.`, "engine-offline", { why: latest.failed });
        }

        if (!isNewerVersion(latest.version, onDisk)) {
            throw onDisk === version
                ? new Refusal(`rpg-engine ${version} is npm's latest: there is nothing to update.`, "engine-latest", { version })
                : new Refusal(`rpg-engine ${onDisk} is installed already: it comes with a new chat.`, "engine-installed", { version: onDisk });
        }

        const installed = await updater.installed();

        if (installed.how !== "global") {
            throw installed.how === "link"
                ? new Refusal(
                    `rpg-engine here is a link to the folder ${installed.folder}, made by npm link for its development: update it there, with git pull and npm run build. Nothing changed.`,
                    "engine-link",
                    { name: installed.folder },
                )
                : new Refusal(`rpg-engine runs from ${installed.folder}, not from npm's global folder: update it the way it was installed. Nothing changed.`, "engine-elsewhere", {
                    name: installed.folder,
                });
        }

        await engineYes(context, onDisk, latest.version);
        const why = await updater.update(latest.version);

        if (why !== undefined) {
            throw new Refusal(`rpg-engine could not be updated: ${why}. Nothing changed.`, "engine-failed", { why });
        }

        // The chat goes on with the server it started, and so does this page: the new engine comes with a new chat, or the app opened again.
        const host = served.context.host?.() ?? "";
        const restart = /codex|claude-ai|claude desktop/i.test(host) ? "app" : "chat";
        return {
            kind: "engine-updated",
            news: `The player updated rpg-engine from ${version} to ${latest.version} on the dashboard: this chat goes on with ${version}, the new one comes with their next chat. Nothing to do now.`,
            answer: { version: latest.version, restart },
        };
    });
}

/**
 * The player's own yes to updating rpg-engine, in a window of their computer, never the page's click alone (D-477): a no holds for the session (D-510); where
 * no window opens, the command that updates it from a terminal.
 */
async function engineYes(context: Context, from: string, to: string): Promise<void>
{
    if (context.declined?.has("rpg-engine") === true) {
        throw new Refusal("The player said no to updating rpg-engine in this session: it is not asked again until the game's server starts again. Nothing changed.", "declined");
    }

    const question = `Update RPG Engine from ${from} to ${to}? npm installs it on this computer, for every campaign. The chat you play in keeps ${from} until you start a new one.`;
    const answer = context.confirm === undefined ? "none" : await context.confirm.ask("Update RPG Engine", question, context.signal, { yes: "Update", no: "Not now" });

    if (answer === "no") {
        context.declined?.add("rpg-engine");
        throw new Refusal("The player did not want to update rpg-engine. Nothing changed.", "declined");
    }

    if (answer === "none") {
        throw new Refusal("No window for the player's yes opens on this computer: update it in a terminal with npm install -g rpg-engine. Nothing changed.", "no-window");
    }
}

// The version of rpg-engine this server runs, read as it starts: an update on disk comes only with a new chat (D-515 (3)).
const runningVersion = getVersion();
