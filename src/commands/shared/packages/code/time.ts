import type { Context } from "../../../../core/context.ts";
import type { CodePackage } from "../../../../extensions/index.ts";
import type { GameDate } from "../../../../time/index.ts";
import { presentDate } from "../../time/time.ts";
import { gameOf } from "./game.ts";
import { packageCode } from "./load.ts";
import { campaignPackages, firstLine, packageLabel } from "./package.ts";
import { cappedLines } from "./texts.ts";
import { momentOf } from "./view.ts";

/**
 * What the campaign's packages say after time passed from one date to another, or as the game starts, when both are the same (D-436). The time has passed
 * whatever they do: one that fails says so in its line, never in place of the output.
 */
export async function timePassedLines(root: string, context: Context, from: GameDate, to: GameDate): Promise<string[]>
{
    return await linesOf(root, context, campaignPackages(root, context), from, to);
}

/**
 * What an extension says as it comes to a game going on, or as a setting of its own changes (DAT-19): told of this very moment, as when the game starts, it
 * begins at once and not when the time next passes. Nothing before the game has its date.
 */
export async function extensionNowLines(root: string, context: Context, name: string): Promise<string[]>
{
    const now = presentDate(root);
    return now === undefined ? [] : await linesOf(root, context, campaignPackages(root, context).filter((code) => code.kind === "extension" && code.name === name), now, now);
}

async function linesOf(root: string, context: Context, packages: CodePackage[], from: GameDate, to: GameDate): Promise<string[]>
{
    const lines: string[] = [];

    for (const code of packages) {
        try {
            const given = await packageCode(code, context);

            if (given?.timePassed !== undefined) {
                // Its own stop, which the cap and the call's own stop both give: past either, its game writes nothing more.
                const own = new AbortController();
                const signal = context.signal === undefined ? own.signal : AbortSignal.any([context.signal, own.signal]);
                const game = gameOf(root, { ...context, signal }, code);
                const said: unknown = await withinCall(given.timePassed({ from: momentOf(root, context, from), to: momentOf(root, context, to) }, game), signal, () => own.abort());

                if (said !== undefined && (!Array.isArray(said) || !said.every((line) => typeof line === "string"))) {
                    throw new Error("its timePassed gave no list of lines, which is what it gives");
                }

                lines.push(...cappedLines(code, (said ?? []) as string[]));
            }
        } catch (error) {
            // One line: the master reads it among others; a call the player stopped is no fault of the package's.
            lines.push(
                error instanceof StoppedCall
                    ? `The ${packageLabel(code)} gave nothing before the call was stopped. The time did pass: do not advance again.`
                    : `The ${packageLabel(code)} failed after the time passed: ${firstLine(error)}. The time did pass: do not advance again; validate says how to fix it.`,
            );
        }
    }

    return lines;
}

/** What a package's code gives, unless the call is stopped first or it takes longer than any answer of the player's should: then why not. */
async function withinCall<T>(work: T | Promise<T>, signal: AbortSignal | undefined, giveUp: () => void): Promise<T>
{
    // Never a rejection that nothing handles, when it ends after the call went on without it.
    Promise.resolve(work).catch(() => undefined);
    let timer: NodeJS.Timeout | undefined;
    let abort = (): void => undefined;
    const stopped = new Promise<never>((_, refuse) => {
        timer = setTimeout(() => {
            refuse(new Error(`it gave nothing for ${longestPackageWait / 60_000} minutes`));
            giveUp();
        }, longestPackageWait);
        abort = () => refuse(new StoppedCall("the call was stopped before it gave anything"));

        if (signal?.aborted === true) {
            abort();
        }

        signal?.addEventListener("abort", abort, { once: true });
    });

    try {
        return await Promise.race([Promise.resolve(work), stopped]);
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
    }
}

/** A call the player stopped while a package's code had not answered. */
class StoppedCall extends Error
{}

// The longest a package's timePassed may take, a question to the player included: past it, or after the call is stopped, the time has passed all the same.
const longestPackageWait = 10 * 60 * 1000;
