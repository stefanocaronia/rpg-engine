// The rolls that come while the page is open: those whose dice fly before their line shows in the list (D-300), those drawn as new, and the master's, which
// wait for the chat to show them (T-406).
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { chatView } from "../chat/chat.ts";
import { rollsDue, rollsIn, type WaitingRoll } from "../chat/fight-turns.ts";
import type { MasterChat } from "../chat/sending.ts";
import type { Member, ShownRoll } from "../data.ts";
import { flies } from "../dice/pool.ts";
import type { Face } from "./face.ts";

export interface NewRolls
{
    /** The roll whose dice the page throws, the last one; and the same until they land. */
    thrown: ShownRoll | undefined;
    flying: ShownRoll | undefined;
    fresh: Set<string>;
    /** Whether a roll's line waits: its dice are in the air, or the chat has not shown it. */
    waits(roll: ShownRoll): boolean;
    /** The rolls of a reading: the check of the player's among the new ones, whose dice the page throws; it never changes, for a reading that lives as long as the page. */
    take(rolls: ShownRoll[], party: Member[]): ShownRoll | undefined;
    landed(roll: string): void;
    /** The dice of a roll go: its line comes into the list. */
    shown(roll: string): void;
    /** A free roll of the player's comes into the list as new. */
    add(roll: string): void;
}

export function useNewRolls(master: MasterChat, party: Member[], react: Face["react"]): NewRolls
{
    // The rolls already read, from the first reading on: a check rolled after it is thrown on the page; the rolls new since come into the list as new.
    const seen = useRef<Set<string> | undefined>(undefined);
    const [thrown, setThrown] = useState<ShownRoll>();
    // The roll whose dice are in the air: its line comes into the rolls only as they go.
    const [held, setHeld] = useState<string>();
    // The last roll whose dice landed: a roll thrown and not landed yet is in the air.
    const [landed, setLanded] = useState<string>();
    const [fresh, setFresh] = useState<Set<string>>(new Set());
    // The master's rolls read while the table's chat is open, which fly only once the chat shows them: never in a turn of the fight it holds.
    const [arriving, setArriving] = useState<WaitingRoll[]>([]);
    const chatOpen = useRef(false);
    chatOpen.current = master.shown !== undefined && chatView(master.shown) === "open";
    const chatRolls = useMemo(() => rollsIn(master.shown?.messages ?? []), [master.shown?.messages]);
    const heldRolls = master.held?.rolls;

    const fly = (roll: ShownRoll | undefined): void => {
        if (roll !== undefined) {
            setThrown(roll);
            setHeld(roll.id);
        }
    };

    // The robot reacts to a new roll as it comes in, to one thrown as its dice go; the master's own moment comes after it (D-305).
    const reactTo = (rolls: ShownRoll[], throwing: ShownRoll | undefined, party: Member[]): void => {
        const coming = rolls.filter((roll) => roll.id !== throwing?.id).at(-1);

        if (coming !== undefined) {
            react(coming, party);
        }
    };

    // A roll of the master's that waited flies as the chat shows it, or once the chat let it be a while: as a roll read now would (VIEW-13).
    useEffect(() => {
        if (arriving.length === 0) {
            return undefined;
        }

        const { due, still, retry } = rollsDue(arriving, chatRolls, heldRolls ?? [], performance.now());

        if (due.length > 0) {
            setArriving(still);
            const throwing = due.filter(flies).at(-1);
            fly(throwing);
            reactTo(due, throwing, party);
            return undefined;
        }

        const timer = retry === undefined ? undefined : window.setTimeout(() => setArriving((list) => [...list]), retry);
        return () => window.clearTimeout(timer);
    }, [arriving, chatRolls, heldRolls]);

    const take = (rolls: ShownRoll[], party: Member[]): ShownRoll | undefined => {
        // New are only the rolls after the newest one read before: older ones read at a Load more are not (D-302).
        const newestSeen = rolls.findLastIndex((roll) => seen.current?.has(roll.id) === true);
        const added = seen.current === undefined ? [] : rolls.slice(newestSeen + 1);
        const asking = added.filter((roll) => roll.by === "player" && roll.check !== undefined && roll.toss === undefined).at(-1);
        // The master's wait for the chat, the rest come now.
        const later = chatOpen.current ? added.filter((roll) => roll.by === "master") : [];
        const now = added.filter((roll) => !later.includes(roll));
        // A roll shown that the master throws in the tray, as a check's dice, a toss unless the master says not (VIEW-13).
        const throwing = asking ?? now.filter(flies).at(-1);
        seen.current = new Set(rolls.map((roll) => roll.id));
        // A roll stays new through the readings that come while its dice roll, until it shows (D-303); the list draws it new once.
        const addedIds = new Set(added.map((roll) => roll.id));
        setFresh((before) => new Set(rolls.map((roll) => roll.id).filter((id) => before.has(id) || addedIds.has(id))));
        reactTo(now, throwing, party);

        if (later.length > 0) {
            const since = performance.now();
            setArriving((before) => [...before, ...later.map((roll) => ({ roll, since }))]);
        }

        fly(throwing);
        return asking;
    };

    return {
        thrown,
        flying: thrown !== undefined && thrown.id !== landed ? thrown : undefined,
        fresh,
        waits: (roll) => roll.id === held || arriving.some((one) => one.roll.id === roll.id),
        take,
        landed: setLanded,
        shown: (id) => {
            setHeld((now) => (now === id ? undefined : now));

            if (thrown?.id === id) {
                react(thrown, party);
            }
        },
        add: (id) => setFresh((before) => new Set([...before, id])),
    };
}
