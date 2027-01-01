// The campaign as each turn of a fight left it (T-644): while the chat holds the turns the master already told, the page reads the game's view, the sheet,
// the journal, the world, the decks and the packages' widgets here, so that none says how the fight goes on before its turn is told, and no package has to
// know. The files are the session's own as they were read, shared and never copied: only a page changed since weighs twice.
import type { Context } from "../../core/context.ts";
import type { FileStore } from "../../core/store.ts";
import type { Served } from "./index.ts";

// How many turns at most: a few more than the views of the player's the chat keeps for its page.
const mostTurns = 16;

/** Keeps the campaign as the turn that passes now leaves it; the number the page asks it by. */
export function keepTurn(served: Served): number
{
    const turn = ([...served.turns.keys()].at(-1) ?? 0) + 1;
    served.turns.set(turn, served.session.asNow());
    [...served.turns.keys()].slice(0, -mostTurns).forEach((old) => served.turns.delete(old));
    return turn;
}

/** What a reading of the page's reads: the campaign as the `turn` its address names left it, else as it is now. */
export async function campaignRead(served: Served, query: URLSearchParams): Promise<{ store: FileStore; context: Context; }>
{
    const store = served.turns.get(Number(query.get("turn")));

    if (store !== undefined) {
        return { store, context: { ...served.context, files: store } };
    }

    await served.session.ready();
    return { store: served.session, context: served.context };
}
