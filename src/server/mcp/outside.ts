import { findCampaign } from "../../campaign/index.ts";
import { outsideNews, whileClosedNews } from "../../commands/shared/campaign/outside.ts";
import { campaignWorld } from "../../commands/shared/campaign/world.ts";
import type { Context, LaterLines } from "../../core/context.ts";
import { SessionStore } from "../../core/session-store.ts";
import { withFiles } from "../../core/store.ts";
import type { World } from "../../pages/index.ts";

/** Lines for the master at the head of a call, once: taken by the call, given back by one whose answer never goes. */
export interface Told
{
    take(): string[];
    giveBack(lines: string[]): void;
}

/**
 * What changed outside the chat's commands since its last call (OUT-1–OUT-4): the world as it was is read before the session lets the changes in, so that the
 * events they set off fire; at the server's first call, the files changed while no chat was open.
 */
export function watchOutside(context: Context, session: SessionStore): Told
{
    let before: World | undefined;
    let first = true;
    // What an answer that never went told, for the next call; and when the chat began, for what changed while no chat was open.
    let untold: string[] = [];
    const began = Date.now();

    const inCampaign = <T>(work: (root: string) => T, none: T): T => {
        try {
            return withFiles(session, () => {
                const root = findCampaign(context.folder);
                return root === undefined ? none : work(root);
            });
        } catch {
            // A campaign that does not read now: the command says why.
            return none;
        }
    };

    session.beforeOutsideChanges(() => {
        before ??= inCampaign((root) => campaignWorld(root, context), undefined);
    });

    return {
        take: () => {
            // A session that outlives its chats, as a table's, saw some of the changes made while no chat was open: those are told once, with what changed.
            const lines = [
                ...untold,
                ...inCampaign((root) => {
                    const changes = session.takeOutsideChanges();
                    return [...(first ? whileClosedNews(root, context, began, changes.map((change) => change.path)) : []), ...outsideNews(root, context, changes, before)];
                }, []),
            ];
            untold = [];
            first = false;
            before = undefined;
            return lines;
        },
        giveBack: (lines) => {
            untold = [...lines, ...untold];
        },
    };
}

/** Lines a command leaves for the master's next call, as of a picture that came after its call answered (D-572). */
export function laterLines(): LaterLines
{
    let untold: string[] = [];
    return {
        add: (line) => {
            untold = [...untold, line];
        },
        take: () => {
            const lines = untold;
            untold = [];
            return lines;
        },
        giveBack: (lines) => {
            untold = [...lines, ...untold];
        },
    };
}
