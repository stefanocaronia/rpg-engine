import { checkTargetDice, DiceError, outcomeText, readTarget, type Target, type TargetOutcome } from "../../../dice/index.ts";
import type { Page, World } from "../../../pages/index.ts";
import type { GameSystem } from "../../../systems/index.ts";
import { screenUp } from "../scene/master-rolls.ts";
import { effectiveFields } from "../sheet/effect-layer.ts";
import { sheetValue } from "./sheet-numbers.ts";

/** What target takes, in roll and in ask (ASK-16). */
export const targetDescription = 'what the roll must reach to succeed: ">= 10" at least, "> 10" more than, "< 10" less than, "<= 10" at most; a field of who rolls in place of the number; '
    + 'after a comma, a natural face of the one die that decides alone, such as ">= 10, natural 1 fails"; the engine says whether it succeeded';

/** How a roll went against its target, as the log keeps it: screened when the player may see the outcome but not the number (ASK-16, D-287). */
export type LoggedTarget = TargetOutcome & { screened?: true; };

/** The outcome to log: its number behind the screen unless master-rolls says in view, or it is a number of who rolls' own sheet (ASK-16, D-287). */
export function loggedTarget(root: string, outcome: TargetOutcome): LoggedTarget
{
    return screenUp(root) && outcome.field === undefined ? { ...outcome, screened: true } : outcome;
}

/** A target as the page may see it before the roll: only that there is one behind the screen, as loggedTarget decides (ASK-16, D-287). */
export function targetBeforeRoll(root: string, target: Target): { screened: true; } | Target
{
    return screenUp(root) && target.field === undefined ? { screened: true } : target;
}

/**
 * "target >= 15: failed (the player sees only that it failed)": how a roll went, for the master, with what the player sees of it; of a hidden roll nothing,
 * as its line in the log is hidden: only the master's story tells it (T-502).
 */
export function targetLine(target: LoggedTarget, hidden = false): string
{
    const seen = hidden ? " (the player sees nothing of it but what you tell)" : ` (the player sees only that it ${target.met ? "succeeded" : "failed"}, never the number)`;
    return `${outcomeText(target)}${hidden || target.screened === true ? seen : ""}`;
}

/** Whether a target names a field of who rolls in place of its number, as "<= dex". */
export function targetNames(target: string | undefined): boolean
{
    return target !== undefined && /\p{L}/u.test(target.split(",")[0]);
}

/** The target a roll must reach (ASK-16): its number, or a field of who rolls read as the notation reads one; refused with how to write it. Nothing rolled yet. */
export function targetOf(text: string, notation: string, roller: { world: World; page: Page; } | undefined, who: string | undefined, system: GameSystem | undefined): Target
{
    const valueOf = (name: string): number => {
        if (roller === undefined) {
            throw new Error(`target "${text}" names ${name}: give who rolls, whose sheet holds it, or the number. Nothing rolled.`);
        }

        return sheetValue(roller, effectiveFields(roller.world, roller.page), name, who, false, system);
    };

    try {
        const target = readTarget(text, valueOf);
        checkTargetDice(target, notation);
        return target;
    } catch (error) {
        throw error instanceof DiceError ? new Error(`${error.message} Nothing rolled.`) : error;
    }
}
