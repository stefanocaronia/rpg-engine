import type { ServerResponse } from "node:http";
import type { Context } from "../../../core/context.ts";
import { refusalBody } from "../../../core/refusal.ts";
import { withFiles } from "../../../core/store.ts";
import { sendJson } from "../../page/index.ts";
import type { Served } from "../index.ts";

/** What the player does with a package on the page (D-475), or with the library (D-491 (13)). */
export type PackageAction = "add" | "update" | "remove" | "uninstall" | "library" | "engine";

/** Where a package's work on the page is: at work, or waiting for the player's yes in a window of their computer (D-478). */
export type PackagePhase = "working" | "yes";

/**
 * One package's work on the page, one at a time (D-475): while it lasts, the page shows it and its phase, the player's yes waited for in a window of their
 * computer among them (D-478); then the master hears of it, and the page has the kind the engine recognized, or what went wrong, with a code when the yes was not given.
 */
export async function packageWork(
    response: ServerResponse,
    served: Served,
    name: string,
    action: PackageAction,
    work: (context: Context) => Promise<{ kind: string; news: string; answer?: Record<string, unknown>; }>,
): Promise<void>
{
    if (served.packageWork !== undefined) {
        sendJson(response, 409, { error: `${served.packageWork.name} is still being worked on: wait for it, then try again.`, code: "busy", values: { name: served.packageWork.name } });
        return;
    }

    served.packageWork = { name, action, phase: "working" };
    served.notify();

    const phase = (now: PackagePhase): void => {
        if (served.packageWork !== undefined) {
            served.packageWork = { ...served.packageWork, phase: now };
            served.notify();
        }
    };

    const confirm = served.context.confirm;
    // The page's player is asked in a window of their computer only: never the host's form, which the page cannot show, and never the page's click (D-477).
    const context: Context = {
        ...served.context,
        actor: "player",
        player: undefined,
        // Never the terminal: a folder new to the library asks the yes in a window (D-477).
        terminal: undefined,
        // A no in a window holds for the session: a page, or a package's code in it, cannot make the window come back and back (D-510).
        declined: served.declined,
        ...(confirm === undefined ? {} : {
            confirm: {
                ask: async (title, text, signal, answers) => {
                    phase("yes");
                    return await confirm.ask(title, text, signal, answers).finally(() => phase("working"));
                },
            },
        }),
    };

    try {
        await served.session.ready();
        const done = await withFiles(served.session, () => work(context));

        if (done.news !== "") {
            served.events.push(done.news);
        }

        sendJson(response, 202, { kind: done.kind, ...done.answer });
    } catch (error) {
        sendJson(response, 400, refusalBody(error));
    } finally {
        served.packageWork = undefined;
        served.notify();
    }
}
