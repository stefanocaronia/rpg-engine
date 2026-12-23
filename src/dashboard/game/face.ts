// The robot's face for a moment (D-305): the master's last moment once it is new, or a new roll's reaction, whichever came last.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Member, Moment, ShownRoll } from "../data.ts";
import { rollReaction } from "../play/reactions.ts";

export interface Face
{
    moment: Moment | undefined;
    /** A new roll's face, when the roll is remarkable (D-305, 7); it never changes, for a reading that lives as long as the page. */
    react(roll: ShownRoll, party: Member[]): void;
}

/** The face now: `told`, the master's last moment as the page shows it; `held`, whether the chat holds turns of a fight that keep the page back. */
export function useFace(told: Moment | undefined, held: boolean): Face
{
    const [moment, setMoment] = useState<Moment>();
    const last = useRef<string | undefined>(undefined);
    // Whether a turn of a fight held what the page read since the master's last moment showed: their moment then shows as its turn does, however late.
    const late = useRef(false);
    late.current ||= held;

    useEffect(() => {
        const wasLate = late.current;

        if (!held) {
            late.current = false;
        }

        if (told !== undefined && told.id !== last.current) {
            last.current = told.id;
            setMoment(wasLate ? { id: told.id, mood: told.mood } : told);
        }
    }, [told?.id, held]);

    const react = (roll: ShownRoll, party: Member[]): void => {
        const reaction = rollReaction(roll, party.map((member) => member.name));

        if (reaction !== undefined) {
            setMoment(reaction);
        }
    };

    return { moment, react };
}
