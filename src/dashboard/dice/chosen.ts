// The dice the player chose in the tray for the next throw: how many of each kind, which of a kind count, the number added and whether they are doubled.
import { useState } from "preact/hooks";
import { doubled, type Keep, keptOf, mostCoins, trayCoin, withAdded } from "./pool.ts";

export interface ChosenDice
{
    pool: number[];
    /** Coins chosen, which nothing adds to nor doubles. */
    coins: number;
    /** Which of a kind count: only the kinds with two dice or more keep a choice (D-337); dice doubled all count. */
    keeps: Partial<Record<number, Keep>>;
    modifier: number;
    /** The dice doubled, as a critical hit's damage: a free throw alone. */
    double: boolean;
    /** The dice a throw throws: those chosen, or twice as many. */
    thrown: number[];
    /** There is something to clear. */
    any: boolean;
    more(sides: number): void;
    /** One die of a kind less: how many are left. */
    less(sides: number): number;
    keep(sides: number, mode: Keep | "sum"): void;
    add(number: number): void;
    toggleDouble(): void;
    clear(): void;
}

export function useChosenDice(): ChosenDice
{
    const [pool, setPool] = useState<number[]>([]);
    const [keeps, setKeeps] = useState<Partial<Record<number, Keep>>>({});
    const [modifier, setModifier] = useState(0);
    const [double, setDouble] = useState(false);
    const coins = pool.filter((chosen) => chosen === trayCoin).length;
    return {
        pool,
        coins,
        keeps: double ? {} : keptOf(pool, keeps),
        modifier,
        double,
        thrown: double ? doubled(pool) : pool,
        any: pool.length > 0 || modifier !== 0,
        // A coin takes the dice away, and nothing added nor doubled stays with it; a die takes the coins away.
        more: (sides) => {
            if (sides === trayCoin && coins >= mostCoins) {
                return;
            }

            if (sides === trayCoin) {
                setModifier(0);
                setDouble(false);
            }

            setPool(withAdded(pool, sides));
        },
        less: (sides) => {
            const at = pool.lastIndexOf(sides);
            const left = pool.filter((_, index) => index !== at);
            setPool(left);
            return left.filter((chosen) => chosen === sides).length;
        },
        keep: (sides, mode) => setKeeps({ ...keeps, [sides]: mode === "sum" ? undefined : mode }),
        add: (number) => coins === 0 && setModifier(modifier + number),
        toggleDouble: () => coins === 0 && setDouble(!double),
        clear: () => {
            setPool([]);
            setKeeps({});
            setModifier(0);
            setDouble(false);
        },
    };
}
