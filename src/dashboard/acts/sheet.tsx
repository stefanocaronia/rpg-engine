// The player's action as their own sentence to the master (D-495, D-573, D-581): a thing of the sheet opens on itself, what it is and its verbs, each of which
// goes to the master; someone at the place opens on themselves too, what the character knows of them, and their page (T-503): words to them go in the chat.
import type { ShownPlace, ShownScene } from "../data.ts";
import type { ActStart } from "./acts.ts";
import { ThingSheet } from "./thing.tsx";

/** How the sentence goes: told to the master, or as the answer to what the master asks (ASK-10). */
export type ActReply = "tell" | "answer";

/** The card of an action: a thing's (D-573) or someone's (T-503). A card in the middle, wider with the map; a sheet from the foot on a phone. */
export function ActSheet(
    { start, self, place, scene, companions, reply, onSend, onClose }: {
        start: ActStart;
        /** The player character who acts, with more than one: the others are people to act on (VIEW-12). */
        self?: string | undefined;
        place?: ShownPlace;
        scene?: ShownScene;
        companions: string[];
        reply: ActReply;
        /** Sends or copies the sentence: undefined when done, else what went wrong. */
        onSend(text: string): Promise<string | undefined>;
        onClose(): void;
    },
)
{
    return "someone" in start
        ? <ThingSheet start={{ verbs: [], item: start.someone, facts: start.facts }} someone={start} companions={[]} reply={reply} onSend={onSend} onClose={onClose} />
        : <ThingSheet start={start} self={self} place={place} scene={scene} companions={companions} reply={reply} onSend={onSend} onClose={onClose} />;
}
