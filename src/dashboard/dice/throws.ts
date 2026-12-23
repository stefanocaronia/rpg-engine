// The throws of the page's dice: each lands on its numbers, its plate shows, and after a while both go, the plate into its line of the rolls; a newer throw
// ends an older one. The dice and their physics load at the first.
import type { RefObject } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { PageRoll } from "../play/free-rolls.ts";
import { useChoice } from "../shell/prefs.ts";
import { fairDie } from "./fair.ts";
import { coinsToThrow, diceToThrow } from "./models.ts";
import { type GivenPlate, pageRoll, type Plate, rareOf } from "./plate.tsx";
import type { Roller } from "./roller.ts";
import { coinDesignPref, coinPref, diceEdgesPref, type DiceLook, diceSetPref } from "./sets.ts";
import { wakeSound } from "./sounds.ts";

/** The dice in the air and the plate under them, with where both are drawn. */
export interface Throws
{
    canvas: RefObject<HTMLCanvasElement | null>;
    /** The plate the player sees, and the one measured, unseen, before the dice fly. */
    shownPlate: RefObject<HTMLDivElement | null>;
    measuredPlate: RefObject<HTMLDivElement | null>;
    plate: Plate | undefined;
    rolling: boolean;
    fading: boolean;
    /** Throws these dice, then shows the plate; `look`, the dice of the master's own. */
    throwIt(given: GivenPlate, linger: number, look?: DiceLook): void;
}

/** Where what a throw did goes: a roll of the log whose dice have landed, then whose dice go, its line into the rolls; a free one as this browser keeps it. */
export interface ThrownTo
{
    onLanded?: ((roll: string) => void) | undefined;
    onShown?: ((roll: string) => void) | undefined;
    onFree?: ((roll: PageRoll) => void) | undefined;
}

// After a throw, how long the dice stay before they fade: a roll the master asked stays longer, to be read, then flies into its line of the rolls.
export const lingers = { free: 3200, asked: 4200 };
// As --long and --flight in the style sheet.
const fadeLength = 600;
const flight = 450;

export function useThrows(sound: boolean, { onLanded, onShown, onFree }: ThrownTo): Throws
{
    const canvas = useRef<HTMLCanvasElement>(null);
    const shownPlate = useRef<HTMLDivElement>(null);
    const measuredPlate = useRef<HTMLDivElement>(null);
    const roller = useRef<Promise<Roller | undefined> | undefined>(undefined);
    // The number of the throw shown now: a newer throw ends an older one's animation and timers.
    const throwing = useRef(0);
    const skipping = useRef(false);
    const [plate, setPlate] = useState<Plate>();
    const [rolling, setRolling] = useState(false);
    const [fading, setFading] = useState(false);
    const [diceSet] = useChoice(diceSetPref);
    const [edges] = useChoice(diceEdgesPref);
    const [coin] = useChoice(coinPref);
    const [design] = useChoice(coinDesignPref);
    const shownSet = useRef(`${diceSet} ${edges} ${coin} ${design}`);

    useEffect(() => {
        const onResize = (): void => void roller.current?.then((loaded) => loaded?.resize());

        // Escape lets the dice land at once.
        const onKey = (event: KeyboardEvent): void => {
            wakeSound();
            skipping.current ||= event.key === "Escape";
        };

        window.addEventListener("resize", onResize);
        window.addEventListener("keydown", onKey);
        window.addEventListener("pointerdown", wakeSound);

        return () => {
            window.removeEventListener("resize", onResize);
            window.removeEventListener("keydown", onKey);
            window.removeEventListener("pointerdown", wakeSound);
        };
    }, []);

    /** The dice and their stage, loaded once; undefined when the browser cannot draw them, and then the plate comes alone. */
    const loadRoller = (): Promise<Roller | undefined> => {
        const surface = canvas.current;
        // A load that failed, as the game away for a moment, is tried again at the next throw.
        roller.current ??= surface === null ? Promise.resolve(undefined) : import("./roller.ts").then((module) => module.makeRoller(surface)).catch(() => {
            roller.current = undefined;
            return undefined;
        });
        return roller.current;
    };

    /** Throws these dice, each landing on its value, then shows the plate, and fades it all after a while; the plate alone when the dice cannot be thrown. */
    const throwAndShow = async (given: GivenPlate, linger: number, look?: DiceLook): Promise<void> => {
        const shown = { ...given, ...rareOf(given.dice, given.target), ...(look === undefined ? {} : { look }) };
        const number = ++throwing.current;
        const current = (): boolean => number === throwing.current;
        skipping.current = false;
        setFading(false);
        setRolling(true);
        setPlate({ ...shown, shown: false });
        const loaded = await loadRoller();
        // The plate is measured, unseen, before the dice fly: they land above it, however many rows its dice take (D-366).
        await new Promise((painted) => requestAnimationFrame(painted));
        const plateTop = measuredPlate.current?.getBoundingClientRect().top;
        // The header as it stands now, full at the page's top or compact below it: no die lands under it; on a wide screen nor on the card of a package's
        // question, whose outcome comes as they land, as a death save's (D-461, D-507), or on a rest's dice (D-492). A phone has no room under it.
        const card = matchMedia("(min-width: 601px)").matches ? document.querySelector(".ask-card, .asked-rest")?.getBoundingClientRect().bottom : undefined;
        const headerBottom = Math.max(0, document.querySelector(".top")?.getBoundingClientRect().bottom ?? 0, card ?? 0);

        if (plateTop !== undefined && plateTop > 0) {
            loaded?.cover(window.innerHeight - plateTop, headerBottom, card !== undefined);
        }

        try {
            const toThrow = loaded === undefined ? [] : given.toss === undefined ? diceToThrow(given.dice, loaded.kinds, given.target) : coinsToThrow(given.toss);

            if (toThrow.length === 0) {
                loaded?.hide();
            } else if (await loaded?.roll(toThrow, { instant: matchMedia("(prefers-reduced-motion: reduce)").matches, sound, skipping: () => skipping.current, current, ...(look === undefined ? {} : { look }) }) !== true) {
                return;
            }
        } catch {
            // Dice written by hand in the log, which the page cannot throw: the plate says the roll all the same.
            loaded?.hide();
        }

        if (!current()) {
            return;
        }

        setRolling(false);
        setPlate({ ...shown, shown: true });

        if (shown.roll !== undefined) {
            onLanded?.(shown.roll);
        }

        const done = (): void => {
            if (current()) {
                loaded?.hide();
                setPlate(undefined);
                setFading(false);
            }
        };

        window.setTimeout(() => {
            if (!current()) {
                return;
            }

            // The roll's line comes into the rolls only now, as its dice go (D-300); a free throw's into this browser's rolls (D-330 (4)). The plate waits for
            // its place to open, then flies into it, wherever the rolls are, out of the window on a phone; into the rolls' title when their card is closed, or
            // the switch of their column when it is put away (D-281, D-303, D-366). It fades with reduced motion.
            if (shown.roll !== undefined) {
                onShown?.(shown.roll);
            }

            const free = shown.free ? pageRoll(shown, number) : undefined;

            if (free !== undefined) {
                onFree?.(free);
            }

            const line = shown.roll ?? free?.id;
            const flies = line !== undefined && matchMedia("(prefers-reduced-motion: no-preference)").matches;

            window.setTimeout(() => {
                if (!current()) {
                    return;
                }

                const row = [line === undefined ? null : document.querySelector(`[data-roll="${CSS.escape(line)}"]`), document.querySelector(".rolls-card > summary"), document.querySelector(".column-handle")]
                    .find((target) => target !== null && target.getBoundingClientRect().height > 0);
                setFading(true);

                if (flies && row !== undefined && row !== null && shownPlate.current !== null) {
                    flyInto(shownPlate.current, row, done);
                } else {
                    window.setTimeout(done, fadeLength);
                }
            }, flies ? flight : 0);
        }, linger);
    };

    // A set of dice or their edges chosen in Settings: a d20 of them rolls, to be seen, with no plate and no line in the rolls, then goes (D-352, D-354); a coin
    // or its design chosen, a coin of it (D-526).
    useEffect(() => {
        const chosen = `${diceSet} ${edges} ${coin} ${design}`;

        if (chosen === shownSet.current) {
            return;
        }

        const coinChosen = shownSet.current.split(" ").slice(2).join(" ") !== `${coin} ${design}`;
        shownSet.current = chosen;
        const number = ++throwing.current;
        const current = (): boolean => number === throwing.current;
        skipping.current = false;
        setPlate(undefined);
        setRolling(false);
        void loadRoller().then(async (loaded) => {
            const showing = { instant: matchMedia("(prefers-reduced-motion: reduce)").matches, sound, skipping: () => skipping.current, current };

            const shown = coinChosen ? coinsToThrow([fairDie(2) === 1 ? "heads" : "tails"]) : [{ kind: "d20", values: [fairDie(20)], dropped: false }];

            if (await loaded?.roll(shown, showing) === true) {
                window.setTimeout(() => current() && loaded?.hide(), lingers.free);
            }
        });
    }, [diceSet, edges, coin, design]);

    return { canvas, shownPlate, measuredPlate, plate, rolling, fading, throwIt: (given, linger, look) => void throwAndShow(given, linger, look) };
}

/** Flies the plate into a line of the rolls, small, as the line appears; then what comes after. */
function flyInto(plate: HTMLElement, row: Element, then: () => void): void
{
    const from = plate.getBoundingClientRect();
    const to = row.getBoundingClientRect();
    const across = to.left + to.width / 2 - (from.left + from.width / 2);
    const down = to.top + to.height / 2 - (from.top + from.height / 2);
    // On its way it closes the side it came out of, a card again: its border all round, its corners rounded below (D-374).
    const drawn = getComputedStyle(plate);
    plate.style.transition = ["transform", "border-radius", "border-bottom-width"].map((property) => `${property} var(--flight) var(--ease)`).concat("opacity var(--flight) var(--ease-in)").join(", ");
    plate.style.borderBottom = `${drawn.borderTopWidth} ${drawn.borderTopStyle} ${drawn.borderTopColor}`;
    plate.style.borderRadius = drawn.borderTopLeftRadius;
    plate.style.transform = `translate(calc(var(--plate-x) + ${across}px), ${down}px) scale(${Math.min(1, to.height / from.height)})`;
    plate.style.opacity = "0.25";
    window.setTimeout(() => {
        plate.style.visibility = "hidden";
        then();
        // Once gone, the plate takes back its own place, unseen.
        requestAnimationFrame(() => {
            plate.style.transition = "";
            plate.style.transform = "";
            plate.style.opacity = "";
            plate.style.borderBottom = "";
            plate.style.borderRadius = "";
            plate.style.visibility = "";
        });
    }, flight);
}
