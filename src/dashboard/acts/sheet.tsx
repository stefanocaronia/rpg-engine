// The player's action as their own sentence to the master (D-495, D-573, D-581): a thing of the sheet opens on itself, what it is and its verbs, each of which
// goes to the master; someone at the place opens on themselves too, what the character knows of them, and talking to them from there (T-503). No rule here.
import { useRef, useState } from "preact/hooks";
import type { ShownPlace, ShownScene } from "../data.ts";
import type { ActStart, SomeoneStart } from "./acts.ts";
import { TalkSheet } from "./talk.tsx";
import { ThingSheet } from "./thing.tsx";

/** How the sentence goes: told to the master, or as the answer to what the master asks (ASK-10). */
export type ActReply = "tell" | "answer";

/** The card of an action: a thing's (D-573) or someone's (T-503). A card in the middle, wider with the map; a sheet from the foot on a phone. */
export function ActSheet(
    { start, self, place, scene, companions, reply, asked, onSend, onClose }: {
        start: ActStart;
        /** The player character who acts, with more than one: the others are people to act on (VIEW-12). */
        self?: string | undefined;
        place?: ShownPlace;
        scene?: ShownScene;
        companions: string[];
        reply: ActReply;
        /** The master's open question the words answer, and whether it has buttons, as a roll, the words take the place of (ASK-10). */
        asked?: { question: string; buttons: boolean; } | undefined;
        /** Sends or copies the sentence: undefined when done, else what went wrong. */
        onSend(text: string): Promise<string | undefined>;
        onClose(): void;
    },
)
{
    return "someone" in start
        ? <SomeoneSheet start={start} self={self} reply={reply} asked={asked} onSend={onSend} onClose={onClose} />
        : <ThingSheet start={start} self={self} place={place} scene={scene} companions={companions} reply={reply} onSend={onSend} onClose={onClose} />;
}

/**
 * Someone's card (T-503): the card of a thing, with talking to them as what is done there, which turns it into the words to say to them; back from those, the
 * card again. One card leaving for the other is no closing: the focus goes back to the name only when the last closes.
 */
function SomeoneSheet({ start, self, reply, asked, onSend, onClose }: {
    start: SomeoneStart;
    self?: string | undefined;
    reply: ActReply;
    asked?: { question: string; buttons: boolean; } | undefined;
    onSend(text: string): Promise<string | undefined>;
    onClose(): void;
})
{
    const [talking, setTalking] = useState(false);
    // Which card is the one shown now: the close of the one left, which may come after, is not the player's.
    const now = useRef(false);

    const turn = (to: boolean): void => {
        now.current = to;
        setTalking(to);
    };

    const closed = (of: boolean) => (): void => {
        if (now.current === of) {
            onClose();
        }
    };

    return talking
        ? <TalkSheet name={start.someone} self={self} reply={reply} asked={asked} onSend={onSend} onBack={() => turn(false)} onClose={closed(true)} />
        : <ThingSheet start={{ verbs: [], item: start.someone, facts: start.facts }} someone={{ start, onTalk: () => turn(true) }} self={self} companions={[]} reply={reply} onSend={onSend} onClose={closed(false)} />;
}
