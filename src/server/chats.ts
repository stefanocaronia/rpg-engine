// The campaign's chats copied as text into its sessions folder (T-225, T-482): as the server starts, as each of the master's turns ends where the table or
// the host's hook tells it, and once the calls pause where nothing tells it, as in Codex opened by hand; always apart from a call or a turn.
import { findCampaign } from "../campaign/index.ts";
import { copyChats } from "../commands/shared/campaign/chats.ts";
import type { Context } from "../core/context.ts";

// The master's turn ends soon after its last call: the chats are copied once the calls pause this long, or after this long of calls with no pause.
const quietFor = 60_000;
const mostFor = 5 * 60_000;
// How long after a turn ends its host may still be writing its last lines.
const turnSettle = 2000;

/**
 * What copies the chats, called after every call: at once the first time, then once the calls pause for `quiet` ms, or at the next call `most` ms after
 * the last copy; never in a call's way. Nothing where the context has no chat folders.
 */
export function chatKeeper(context: Context, quiet = quietFor, most = mostFor): () => void
{
    let last: number | undefined;
    let pause: NodeJS.Timeout | undefined;

    const copy = (): void => {
        clearTimeout(pause);
        last = context.now().getTime();

        try {
            const root = findCampaign(context.folder);

            if (root !== undefined) {
                copyChats(root, context);
            }
        } catch {
            // The chats are copied again the next time.
        }
    };

    return () => {
        if (context.chatFolders === undefined) {
            return;
        }

        clearTimeout(pause);

        if (last === undefined || context.now().getTime() - last >= most) {
            setTimeout(copy, 0);
        } else {
            pause = setTimeout(copy, quiet);
            pause.unref();
        }
    };
}

/** Runs `copy`, which copies a campaign's chats, once a turn that just ended has settled, `after` ms, apart from whatever runs now; what fails is let go. */
export function copyAfterTurn(copy: () => void, after = turnSettle): void
{
    setTimeout(() => {
        try {
            copy();
        } catch {
            // The next turn's end copies them again.
        }
    }, after);
}
