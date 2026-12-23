import type { Context, Points, PointsAsked } from "../../../core/context.ts";
import { diceProblem, type Target } from "../../../dice/index.ts";
import { change } from "../../change/change.ts";
import { campaignSystem, campaignWorld } from "../campaign/world.ts";
import { diceKey } from "../dice/sheet-numbers.ts";
import { counterOn } from "./characters.ts";
import type { Option } from "./types.ts";

/**
 * The points the player may spend on a roll before the dice (ASK-18): those of the first counter of the system that boosts one of the checks and has some
 * left; what the page is given, and what spends them once a check is chosen. Undefined when there is none, or when a roll must stay low, which they would harm.
 */
export function pointsFor(root: string, context: Context, who: string, checks: Option[], target: Target | undefined): { page: Points; spend(index: number, why: string): { spent: number; said: string; } | undefined; } | undefined
{
    if (target?.operator.startsWith("<") === true) {
        return undefined;
    }

    const world = campaignWorld(root, context);
    const boosts = campaignSystem(root, context)?.boosts ?? {};
    const counters = Object.entries(boosts).map(([field, dice]) => ({ field, adds: checks.map((check) => dice.some((one) => takesPoints(check.notation ?? "", one))) }));
    const found = counters.find(({ field, adds }) => adds.includes(true) && (counterOn(world, who, field)?.value ?? 0) > 0);

    if (found === undefined) {
        return undefined;
    }

    const { field, adds } = found;
    let given = 0;

    const shown = (): PointsAsked | undefined => {
        const counter = counterOn(campaignWorld(root, context), who, field);
        return counter === undefined || counter.value <= 0
            ? undefined
            : { field, value: counter.value, ...(counter.max === undefined ? {} : { max: counter.max }), given: Math.min(given, counter.value), adds };
    };

    return {
        page: {
            shown,
            give: (count) => {
                given = count;
            },
        },
        spend: (index, why) => {
            const spent = adds[index] === true ? shown()?.given ?? 0 : 0;

            if (spent === 0) {
                return undefined;
            }

            const changed = change.run({ page: who, field, spend: spent, why }, { ...context, actor: "player" });

            if (changed instanceof Promise) {
                throw new Error(`The points of ${field} were not spent: ask again.`);
            }

            return { spent, said: `The player spent ${spent} of ${field} before the dice, already in the total and taken off: do not take it off again. ${change.format(changed)}` };
        },
    };
}

/** Whether a check rolls these dice, whatever it adds to them, as 1d10+8 rolls 1d10, and has room for one number more. */
function takesPoints(notation: string, dice: string): boolean
{
    return diceProblem(`${notation}+1`) === undefined && diceKey(notation) === diceKey(dice);
}
