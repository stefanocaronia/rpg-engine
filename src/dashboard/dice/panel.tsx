// The open tray: a coin and the dice to choose, as many as the player likes, which of a kind count, the dice doubled and the number added.
import { useEffect, useRef } from "preact/hooks";
import { CoinFace } from "../parts/faces.tsx";
import { DieIcon, Icon } from "../parts/icons.tsx";
import { signed } from "../parts/labels.ts";
import { arrowStep, t } from "../text.ts";
import type { ChosenDice } from "./chosen.ts";
import { dieName, type Keep, mostCoins, trayCoin, trayDice } from "./pool.ts";

// At most so many dice at once, which the page throws in a moment.
const mostDice = 20;

// The choices of what counts, as the tray says them.
const keepModes = ["sum", "highest", "lowest"] as const;

/** The tray; `answers` when its dice may be a check's the master asks. */
export function TrayPanel({ chosen, answers, sound, onSound, onClose }: { chosen: ChosenDice; answers: boolean; sound: boolean; onSound(on: boolean): void; onClose(): void; })
{
    const tray = useRef<HTMLDivElement>(null);
    const { pool, coins, modifier, double } = chosen;

    const focusDie = (sides: number): void => tray.current?.querySelector<HTMLElement>(`[data-sides="${sides}"]`)?.focus();

    // The open tray takes the focus to the d20.
    useEffect(() => focusDie(20), []);

    // When none of a kind is left, the focus goes to the die itself, as its minus goes away.
    const less = (sides: number): void => {
        if (chosen.less(sides) === 0) {
            focusDie(sides);
        }
    };

    return (
        <div ref={tray} class="dice-tray" role="group" aria-label={answers ? t("Dice: a check the master asks, or a free roll") : t("Free roll: it counts for nothing")}>
            <p class="tray-note">
                <button type="button" class="icon-button" aria-label={t("Dice sound")} aria-pressed={sound} data-tip={sound ? t("Sound: on") : t("Sound: off")} onClick={() => onSound(!sound)}>
                    <Icon name={sound ? "soundOn" : "soundOff"} />
                </button>
                <button type="button" class="icon-button tray-close" aria-label={t("Close the free roll")} data-tip={t("Close")} onClick={onClose}>
                    <Icon name="close" />
                </button>
            </p>
            <ul class="tray-dice">
                <li class={coins > 0 ? "chosen" : undefined}>
                    {coins > 0 && (
                        <button key="less" type="button" class="tray-less" aria-label={t("One coin less")} data-tip={t("One less")} onClick={() => less(trayCoin)}>
                            <Icon name="minus" />
                        </button>
                    )}
                    {/* The coin as it is, its word in its tip: no word of every language fits where a die's name does. */}
                    <button
                        key="die"
                        type="button"
                        class="tray-die tray-coin tip-left"
                        data-sides={trayCoin}
                        data-tip={t("Coin")}
                        aria-disabled={coins >= mostCoins}
                        aria-label={coins > 0 ? t("Add a coin: {count} chosen", { count: coins }) : t("Add a coin")}
                        onClick={() => chosen.more(trayCoin)}
                    >
                        <span class="tray-die-name">{coins > 0 && <span class="tray-count">{coins}</span>}</span>
                        <CoinFace side="heads" />
                    </button>
                </li>
                {trayDice.map((sides) => {
                    const count = pool.filter((one) => one === sides).length;
                    return (
                        <li key={sides} class={count > 0 ? "chosen" : undefined}>
                            {count >= 2 && sides !== 100 && <KeepChoice sides={sides} kept={chosen.keeps[sides] ?? "sum"} onKeep={(mode) => chosen.keep(sides, mode)} />}
                            {count > 0 && (
                                <button key="less" type="button" class="tray-less" aria-label={t("One {die} less", { die: dieName(sides) })} data-tip={t("One less")} onClick={() => less(sides)}>
                                    <Icon name="minus" />
                                </button>
                            )}
                            <button
                                key="die"
                                type="button"
                                class="tray-die"
                                data-sides={sides}
                                disabled={pool.length >= mostDice}
                                aria-label={count > 0 ? t("Add a {die}: {count} chosen", { die: dieName(sides), count }) : t("Add a {die}", { die: dieName(sides) })}
                                onClick={() => chosen.more(sides)}
                            >
                                <span class="tray-die-name">
                                    {count > 0 && <span class="tray-count">{count}</span>}
                                    {dieName(sides)}
                                </span>
                                <DieIcon sides={sides} />
                            </button>
                        </li>
                    );
                })}
            </ul>
            <div class="tray-last">
                <button
                    type="button"
                    class="tray-double"
                    aria-pressed={double}
                    aria-disabled={coins > 0}
                    aria-label={t("Double the dice")}
                    data-tip={t("Twice the dice, the same number added")}
                    onClick={chosen.toggleDouble}
                >
                    <span dir="ltr">×2</span>
                </button>
                <div class="tray-modifier">
                    <button type="button" aria-label={t("Modifier: one less")} aria-disabled={coins > 0} data-tip="−1" onClick={() => chosen.add(-1)}>
                        <Icon name="minus" />
                    </button>
                    <span class="tray-modifier-value">
                        <span class="tray-modifier-label">{t("Mod")}</span>
                        <output aria-live="polite">{signed(modifier)}</output>
                    </span>
                    <button type="button" aria-label={t("Modifier: one more")} aria-disabled={coins > 0} data-tip="+1" onClick={() => chosen.add(1)}>
                        <Icon name="plus" />
                    </button>
                </div>
            </div>
        </div>
    );
}

/** With two dice or more of a kind, which count (D-337), left of its minus. The arrows choose among them, the focus going with the choice, as in a radio group. */
function KeepChoice({ sides, kept, onKeep }: { sides: number; kept: Keep | "sum"; onKeep(mode: Keep | "sum"): void; })
{
    const move = (event: KeyboardEvent): void => {
        const step = arrowStep(event.key);

        if (step === 0) {
            return;
        }

        event.preventDefault();
        const next = keepModes[(keepModes.indexOf(kept) + step + keepModes.length) % keepModes.length];
        onKeep(next);
        const buttons = (event.currentTarget as HTMLElement).querySelectorAll<HTMLElement>("button");
        buttons[keepModes.indexOf(next)]?.focus();
    };

    return (
        <span class="tray-keep" role="radiogroup" aria-label={t("Of the {die}, which count", { die: dieName(sides) })} onKeyDown={move}>
            {keepModes.map((mode) => (
                <button
                    key={mode}
                    type="button"
                    role="radio"
                    aria-checked={kept === mode}
                    aria-label={keepWords(mode, dieName(sides))}
                    data-tip={keepWords(mode, dieName(sides))}
                    tabIndex={kept === mode ? 0 : -1}
                    onClick={() => onKeep(mode)}
                >
                    {mode === "sum" ? t("All") : mode === "highest" ? t("High") : t("Low")}
                </button>
            ))}
        </span>
    );
}

/** Which of a kind count, in full, as a screen reader says the short choice and its tooltip shows it (D-396, D-397). */
function keepWords(mode: Keep | "sum", die: string): string
{
    return mode === "sum" ? t("Every {die} counts", { die }) : mode === "highest" ? t("Only the highest {die} counts", { die }) : t("Only the lowest {die} counts", { die });
}
