// The dice tray (D-278, D-279, D-284): the dice of a roll the master asked land on the numbers the engine rolled, and a plate says the check, each die and the
// total. The player can also always throw dice from the column of dice over the button, as many as they like and a modifier: dice that make a check the master
// asks answer it, and the engine rolls it (D-330); any other throw is free, the engine does not hear of it, the dice fade away and its line stays in this
// browser's rolls alone. With two dice or more of a kind, which count: all, the highest one or the lowest one (D-337, D-397). The dice show as pictures, never as their
// notation. The dice and their physics load at the first throw. Coins too, one to three, never with dice: a toss shown lands on its faces, and the player tosses
// them as free dice (D-524 (1)).
import { render } from "preact";
import { useEffect, useLayoutEffect, useRef, useState } from "preact/hooks";
import type { Member, ShownRoll, ThrownDie } from "../data.ts";
import { CoinFace, type CoinSide, tossWords } from "../parts/faces.tsx";
import { DieIcon, Icon } from "../parts/icons.tsx";
import { signed } from "../parts/labels.ts";
import { trayCheck, useRequested } from "../play/requested.ts";
import { soundPref, usePref } from "../shell/prefs.ts";
import { capitalized, t } from "../text.ts";
import { type ChosenDice, useChosenDice } from "./chosen.ts";
import { fairDie } from "./fair.ts";
import { TrayPanel } from "./panel.tsx";
import { loggedPlate, PlateContent, sheetPlate } from "./plate.tsx";
import { diceText, type Keep, keptTotal, notation, sheetDice, trayCoin, withDropped } from "./pool.ts";
import { mastersDice } from "./sets.ts";
import type { SheetThrow } from "./sheet-throw.ts";
import { lingers, type ThrownTo, useThrows } from "./throws.ts";

export function DiceTray({ away = false, requested, sheetThrow, party, campaign, onLanded, onShown, onFree }: {
    /** The button and its tray elsewhere, as on a phone out of the table's section: the dice still fly and their plate still shows here. */
    away?: boolean;
    requested?: ShownRoll;
    sheetThrow?: SheetThrow;
    party: Member[];
    /** The campaign's name, which draws the master's dice (D-525 (3)). */
    campaign?: string;
} & ThrownTo)
{
    const asked = useRequested();
    const side = useSideSlot();
    const button = useRef<HTMLButtonElement>(null);
    const controls = useRef<HTMLDivElement>(null);
    const [open, setOpen] = useState(false);
    const [sound, setSound] = usePref(soundPref);
    const chosen = useChosenDice();
    const { canvas, shownPlate, measuredPlate, plate, rolling, fading, throwIt } = useThrows(sound, { onLanded, onShown, onFree });

    // The tray left open where its button goes away closes with it.
    useEffect(() => {
        if (away) {
            setOpen(false);
        }
    }, [away]);

    // Escape closes the tray, giving the focus back to its button.
    useEffect(() => {
        const onKey = (event: KeyboardEvent): void => {
            if (event.key === "Escape") {
                setOpen(false);

                if (controls.current?.contains(document.activeElement) === true) {
                    button.current?.focus();
                }
            }
        };

        window.addEventListener("keydown", onKey);
        return () => window.removeEventListener("keydown", onKey);
    }, []);

    useFieldsAbove();

    // The open tray closes at a click elsewhere on the page, keeping the dice chosen.
    useEffect(() => {
        if (!open) {
            return;
        }

        const onPointer = (event: PointerEvent): void => {
            if (!(event.target instanceof Node && controls.current?.contains(event.target) === true)) {
                setOpen(false);
            }
        };

        window.addEventListener("pointerdown", onPointer);
        return () => window.removeEventListener("pointerdown", onPointer);
    }, [open]);

    // A roll the master asked, as the engine rolled it: its dice land on its numbers. A toss shown, the player's or the master's, lands on its faces.
    useEffect(() => {
        if (requested !== undefined) {
            throwIt(loggedPlate(requested, party), lingers.asked, mastersDice(requested, party, campaign));
        }
    }, [requested?.id]);

    // A number of the sheet, rolled for fun: its dice and its number, which counts for nothing (D-280).
    useEffect(() => {
        if (sheetThrow !== undefined) {
            // Of a roll better or worse, as 2d20kl1, only the die its notation keeps counts; a die that explodes or implodes once is thrown once more.
            throwIt(sheetPlate(sheetThrow, sheetDice(sheetThrow.roll, fairDie)), lingers.free);
        }
    }, [sheetThrow?.number]);

    // The check the master asks whose dice and number the tray's dice are, when one alone is (D-330), or a toss its coins (ASK-15); dice doubled are a free throw.
    const answering = chosen.pool.length === 0 || chosen.double ? undefined : asked?.checks.find((check) => check.index === trayCheck(asked, notation(chosen.pool, chosen.modifier, chosen.keeps)));

    const throwChosen = (): void => {
        // Dice that make a check the master asks answer it: the engine rolls it, and its dice land as for its button. The tray closes, keeping its dice for the
        // next throw until the player clears them (D-405).
        setOpen(false);

        if (answering !== undefined) {
            asked?.answer(answering.index);
            return;
        }

        // Coins tossed free, each heads or tails as fairly as the browser can.
        if (chosen.coins > 0) {
            const toss = chosen.pool.map((): CoinSide => (fairDie(2) === 1 ? "heads" : "tails"));
            const words = tossWords(toss);
            const heads = toss.filter((side) => side === "heads").length;
            throwIt({ free: true, title: t("Coins"), notation: `${chosen.coins}d2`, dice: [], modifier: 0, total: heads, toss, says: capitalized(words), text: words }, lingers.free);
            return;
        }

        // A free throw: the page decides it, as fairly as the browser can, leaving the dice in sight.
        const { thrown, modifier, keeps } = chosen;
        const dice = withDropped(thrown.map((sides): ThrownDie => ({ sides, value: fairDie(sides) })), keeps);
        throwIt({ free: true, title: t("Dice"), notation: notation(thrown, modifier, keeps), dice, modifier, total: keptTotal(dice, modifier), text: diceText(dice, modifier) }, lingers.free);
    };

    const clear = (): void => {
        chosen.clear();
        button.current?.focus();
    };

    const close = (): void => {
        setOpen(false);
        button.current?.focus();
    };

    // The button and its tray: out of a phone the side bar's last button (sidebar.tsx), its tray opening beside it; else over the page's corner. One rule, open
    // or closed: the die's button opens and closes the tray; with dice chosen, or kept from the last throw (D-410), their throw beside it, the only button in the
    // action's colour, and the clearing after it; the tray's close at its top.
    const buttons = (
        <div ref={controls} class="dice-controls" hidden={away}>
            {open && <TrayPanel chosen={chosen} answers={asked !== undefined} sound={sound} onSound={setSound} onClose={close} />}
            <div class="dice-fab">
                {(chosen.pool.length > 0 || (open && chosen.any)) && (
                    <button type="button" class="icon-button tonal" aria-label={t("Clear the dice")} data-tip={t("Clear")} onClick={clear}>
                        <Icon name="clear" />
                    </button>
                )}
                {chosen.pool.length > 0 && (
                    <button type="button" class="dice-button extended" aria-disabled={rolling} onClick={() => !rolling && throwChosen()}>
                        <DieIcon sides={20} />
                        <span>{answering === undefined ? <RollWords chosen={chosen} /> : t("Answer: {check}", { check: answering.check })}</span>
                    </button>
                )}
                <button
                    type="button"
                    ref={button}
                    class="dice-button tip-left"
                    aria-expanded={open}
                    aria-label={t("Free roll")}
                    data-tip={t("Free roll")}
                    onClick={() => setOpen(!open)}
                >
                    <DieIcon sides={20} />
                </button>
            </div>
        </div>
    );

    // In the side bar a tree of its own, drawn again at each render: no context of the page reaches it, and what it draws reads none.
    useLayoutEffect(() => {
        if (side !== null) {
            render(buttons, side);
        }
    });

    useLayoutEffect(() => () => {
        if (side !== null) {
            render(null, side);
        }
    }, [side]);

    return (
        <>
            <canvas ref={canvas} class={fading ? "dice-stage fading" : "dice-stage"} aria-hidden="true" />
            <div
                ref={shownPlate}
                class={["dice-result", plate?.free ? "free" : "", plate?.shown && !fading ? "shown" : "", plate?.shown && fading ? "going" : "", plate?.rare === undefined ? "" : plate.rare.face].filter((name) => name !== "").join(" ")}
                role="status"
                aria-live="polite"
            >
                {plate?.shown && <PlateContent plate={plate} />}
            </div>
            <div ref={measuredPlate} class={["dice-result", "measured", plate?.free ? "free" : "", plate?.rare === undefined ? "" : plate.rare.face].filter((name) => name !== "").join(" ")} aria-hidden="true">
                {plate !== undefined && !plate.shown && <PlateContent plate={plate} />}
            </div>
            {open && !away && <div class="tray-scrim" aria-hidden="true" />}
            {side === null && buttons}
        </>
    );
}

/** What a throw of the dice chosen says: their pictures, never their notation, which a screen reader hears. */
function RollWords({ chosen: { coins, pool, keeps, double, modifier, thrown } }: { chosen: ChosenDice; })
{
    return (
        <span class="tray-roll">
            {coins > 0 ? t("Toss") : t("Roll")}
            <PoolIcons pool={pool} keeps={keeps} />
            {double && <span class="notation" dir="ltr">×2</span>}
            {modifier !== 0 && <span class="notation" dir="ltr">{signed(modifier)}</span>}
            <span class="visually-hidden">{coins > 0 ? t("Coins") : notation(thrown, modifier, keeps)}</span>
        </span>
    );
}

/** The dice chosen as pictures, the biggest first: of a kind its die once or twice, the one that may not count faded, or once with how many past two. */
function PoolIcons({ pool, keeps }: { pool: number[]; keeps: Partial<Record<number, Keep>>; })
{
    const kinds = [...new Set(pool)].sort((first, second) => second - first);
    return (
        <>
            {kinds.map((sides) => {
                const count = pool.filter((chosen) => chosen === sides).length;
                return (
                    <span key={sides} class="die-icons">
                        {Array.from({ length: Math.min(count, 2) }, (_, index) =>
                            sides === trayCoin ? <CoinFace key={index} side="heads" /> : <DieIcon key={index} sides={sides} faded={index === 1 && keeps[sides] !== undefined && count === 2} />)}
                        {count > 2 && <span class="die-more">×{count}</span>}
                    </span>
                );
            })}
        </>
    );
}

/** A text field that takes the focus comes whole above the dice's button: the browser brings in only its caret, the page's scroll-padding keeps the button's room. */
function useFieldsAbove(): void
{
    useEffect(() => {
        const onFocus = (event: FocusEvent): void => {
            if (event.target instanceof HTMLElement && event.target.matches("textarea, input:not([type=radio], [type=checkbox])")) {
                event.target.scrollIntoView({ block: "nearest" });
            }
        };

        window.addEventListener("focusin", onFocus);
        return () => window.removeEventListener("focusin", onFocus);
    }, []);
}

/** The side bar's place for the dice (sidebar.tsx), looked for again at each drawing, as the window goes to a phone's width and back. */
function useSideSlot(): HTMLElement | null
{
    const [slot, setSlot] = useState<HTMLElement | null>(null);

    useLayoutEffect(() => {
        const found = document.getElementById("side-dice");

        if (found !== slot) {
            setSlot(found);
        }
    });

    return slot;
}
