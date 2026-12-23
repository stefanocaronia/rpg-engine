// The card of a package's question on the page (D-507): the card shown, from one reading to the next, and what its buttons, the player's own words and its
// cross do; with the dice of a rest, spent one at a time (D-492, ASK-14).
import { useRef } from "preact/hooks";
import { answer, closeCard } from "../api.ts";
import type { Asked, AskedNow, ShownRoll } from "../data.ts";
import { checkOf } from "../parts/labels.ts";
import { nextPackCard, type PackCard } from "./card.ts";

export interface CardAnswers
{
    /** The card after a reading; `rolled`, the roll of the player's it brought. No reading of the question leaves the card as it was. */
    take(told: AskedNow | undefined, rolled: ShownRoll | undefined): PackCard | undefined;
    /** A button of the card is pressed, its answer going or its dice in the air. */
    pressed(): boolean;
    /** The card's dice landed: the buttons of a rest's are free again, and what waited for them shows. */
    landed(): void;
    press(index: number): Promise<void>;
    /** The player's own words in place of a button (ASK-10): whether the game took them. */
    say(text: string, focused: boolean): Promise<boolean>;
    close(focused: boolean): void;
    /** A die of a rest spent, or the rest's question ended (D-492): whether the engine took it; the page read again. */
    spend(id: string | undefined, reply: 0 | { spend: string; }): Promise<boolean>;
}

/** The card's answers: `show` puts a card on the page, `read` reads the page again, `letGo` shows what waited for the dice; none ever changes what it does. */
export function useCardAnswers({ show, read, letGo }: { show(pack: PackCard | undefined): void; read(): Promise<void>; letGo(): void; }): CardAnswers
{
    // The card as last read, even while the dice that changed it fly; the attempts the player let go, with the question then.
    const now = useRef<PackCard | undefined>(undefined);
    const gone = useRef(new Map<string, string | undefined>());
    // In the card of a rest's dice, how many dice were rolled as the player pressed one, until its roll lands.
    const restSent = useRef<number | undefined>(undefined);

    // The card shown, and as last read, the same: pressed, closed.
    const set = (pack: PackCard | undefined): void => {
        now.current = pack;
        show(pack);
    };

    // The card after a reading: an attempt asked again is no longer let go; one whose card went unanswered is.
    const nextOf = (told: AskedNow): PackCard | undefined => {
        const key = told.asked?.card?.key;

        if (key !== undefined && gone.current.has(key) && gone.current.get(key) !== told.asked?.id) {
            gone.current.delete(key);
        }

        const next = nextPackCard(now.current, told, gone.current);

        if (next.let !== undefined) {
            gone.current.set(next.let, undefined);
        }

        return next.card;
    };

    const landed = (): void => {
        const card = now.current;
        restSent.current = undefined;
        letGo();

        if (card?.asked?.spend !== undefined && card.sent !== undefined) {
            set({ ...card, sent: undefined });
        }
    };

    const spend: CardAnswers["spend"] = async (id, reply) => {
        const taken = id === undefined ? false : await answer(id, reply).catch(() => false);
        void read();
        return taken;
    };

    // The question of the card, when a button or words can still answer it.
    const open = (): { card: PackCard; asked: Asked; } | undefined => {
        const card = now.current;
        return card?.asked === undefined || card.ended === true || card.sent !== undefined ? undefined : { card, asked: card.asked };
    };

    // A button of the card of a rest's dice: a die of a counter, which the question keeps; the last, the end, which takes the card away with it.
    const spendFromCard = async (card: PackCard, asked: Asked, index: number): Promise<void> => {
        const dice = asked.spend?.dice[index];

        // The die's button waits, pressed, until its roll lands (or the engine refuses it).
        if (dice !== undefined) {
            restSent.current = asked.spend?.rolls.length;
            set({ ...card, sent: index });

            if (!await spend(asked.id, { spend: dice.field })) {
                restSent.current = undefined;
                set(now.current === undefined ? undefined : { ...now.current, sent: undefined });
            }

            return;
        }

        const focused = (document.activeElement?.closest(".ask-card") ?? null) !== null;
        gone.current.set(card.key, asked.id);
        set(undefined);

        if (!await spend(asked.id, 0)) {
            gone.current.delete(card.key);
            set(card);
        } else if (focused) {
            focusAfterCard();
        }
    };

    return {
        take: (told, rolled) => {
            const waited = now.current?.sent !== undefined;
            const next = told === undefined ? now.current : nextOf(told);
            // The roll that answers a card is its last, for its drawing to tell (D-510).
            now.current = waited && rolled !== undefined && next !== undefined
                ? { ...next, rolled: { total: rolled.total, faces: rolled.dice.map((die) => die.value), ...(rolled.target === undefined ? {} : { target: rolled.target }) } }
                : next;
            const spends = now.current?.asked?.spend;

            // A die of a rest's card whose roll came with none to wait for, as with no dice to throw: its buttons free at once.
            if (restSent.current !== undefined && (spends?.rolls.length ?? 0) > restSent.current && spends?.rolls.some((roll) => roll.id === rolled?.id) !== true) {
                window.setTimeout(landed);
            }

            return now.current;
        },
        pressed: () => now.current?.sent !== undefined,
        landed,
        // The card waits with its button pressed while the answer goes; the core's change of mind takes the card away with it.
        press: async (index) => {
            const waiting = open();

            if (waiting === undefined) {
                return;
            }

            const { card, asked } = waiting;

            if (asked.spend !== undefined) {
                await spendFromCard(card, asked, index);
                return;
            }

            const leaves = checkOf(asked.labels[index] ?? "", asked.title) === undefined && (asked.buttons?.[index] ?? undefined) === undefined;

            if (leaves) {
                gone.current.set(card.key, asked.id);
            }

            set(leaves ? undefined : { ...card, sent: index });

            try {
                await answer(asked.id, index);
            } catch {
                gone.current.delete(card.key);
                set({ ...card, sent: undefined });
            }

            void read();
        },
        // Taken, the card goes with its question, as the master hears the words.
        say: async (text, focused) => {
            const waiting = open();

            if (waiting === undefined) {
                return false;
            }

            const taken = await answer(waiting.asked.id, text).catch(() => false);

            if (taken) {
                gone.current.set(waiting.card.key, waiting.asked.id);
                set(undefined);

                if (focused) {
                    focusAfterCard();
                }
            }

            void read();
            return taken;
        },
        close: (focused) => {
            const key = now.current?.key;

            if (key !== undefined) {
                gone.current.set(key, undefined);
                // Closed for the server too: no reading, here or on another page, brings it back.
                void closeCard(key);
            }

            set(undefined);

            if (focused) {
                focusAfterCard();
            }
        },
        spend,
    };
}

/** A card of the master's closed, the focus goes to the notice of the turn, or else to the page (D-461, D-492). */
export function focusAfterCard(): void
{
    requestAnimationFrame(() => {
        const page = document.querySelector<HTMLElement>("main");
        page?.setAttribute("tabindex", "-1");
        (document.querySelector<HTMLElement>(".turn-notice") ?? page)?.focus({ preventScroll: true });
    });
}
