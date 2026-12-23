// What the master said while the player was in another section, the chat in its own: a dot on its tab, until they go there.
import { useRef } from "preact/hooks";
import { lastHeard, unseenWords } from "./chat.ts";
import type { MasterChat } from "./sending.ts";

/** Whether the chat has news for the player, who is `there` or elsewhere; so it has while turns of a fight wait there for their Next (T-408). */
export function useChatNews(master: MasterChat, there: boolean): boolean
{
    const seen = useRef<number | undefined>(undefined);
    const words = unseenWords(master.shown === undefined ? undefined : seen.current, lastHeard(master.shown), there);
    seen.current = master.shown === undefined ? undefined : words.seen;
    return words.unseen || (master.held?.byHand === true && !there);
}
