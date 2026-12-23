import type { Context, Rows, Said } from "../../../core/context.ts";
import { appendLogEntry } from "../../../core/log.ts";
import { newDatedLogEntry } from "../time/time.ts";
import type { AskResult } from "./types.ts";

type Answer = number | Said | undefined | "unavailable" | "absent";

/**
 * The player's answer, on the dashboard's page and in the host's form at once, where both are (ASK-13, D-455): the first answer wins and takes the other
 * away; one that never showed, a page not open or a form the host does not show, leaves the other to answer. Neither shown is absent: the master asks in words.
 * A form shows `shown` in place of the labels, when they are as many and each its own.
 */
export async function chooseAnswer(context: Context, question: string, title: string, labels: string[], rows?: Rows, shown?: string[]): Promise<Answer>
{
    const formLabels = shown?.length === labels.length && new Set(shown).size === shown.length ? shown : labels;
    const { page, player } = context;

    if (page === undefined && player === undefined) {
        return "absent";
    }

    // One stop for both: the call's own, and the first answer's (ASK-9).
    const stop = new AbortController();
    const outer = context.signal;
    const cancel = (): void => stop.abort();
    outer?.addEventListener("abort", cancel);

    if (outer?.aborted === true) {
        stop.abort();
    }

    // The app's form shows no points: a check clicked there spends none given on the page before (ASK-18).
    const formed = async (): Promise<Answer> => {
        const answer = await player?.choose(question, title, formLabels, stop.signal);

        if (typeof answer === "number") {
            rows?.points?.give(0);
        }

        return answer;
    };

    const ways = [...(page === undefined ? [] : [page.choose(question, title, labels, stop.signal, rows)]), ...(player === undefined ? [] : [formed()])];
    const answer = await firstAnswer(ways, page === undefined ? "unavailable" : "absent");
    outer?.removeEventListener("abort", cancel);
    stop.abort();
    return answer;
}

/** Refused in a turn the player never sees, as the master's last before a new chat: no one would answer, and the turn would wait. */
export function refuseWhileUnseen(context: Context): void
{
    if (context.page?.unseen?.() === true) {
        throw new Error("This turn is not shown to the player: write into the campaign, do not ask.");
    }
}

export function isSaid(chosen: unknown): chosen is Said
{
    return typeof chosen === "object" && chosen !== null && "said" in chosen;
}

/** The player's own words in place of a button (ASK-10): no roll, a public line with them as the answer, and the master takes them as what the player does. */
export function said(root: string, context: Context, question: string, labels: string[], words: Said): AskResult
{
    logAnswer(root, context, question, labels, words.said);
    return { kind: "said", words: words.said };
}

/** A public line for what the player answered, or that no one did (ASK-6); a roll has its own line instead. */
export function logAnswer(root: string, context: Context, question: string, labels: string[], answered: string | undefined): void
{
    appendLogEntry(root, newDatedLogEntry(root, { ...context, actor: answered === undefined ? context.actor : "player" }, "asked", "public", { question, options: labels, answer: answered ?? null }));
}

/** Whether the call came from the table's own chat, whose page draws the player's roll where the master marks it; there, the roll's mark is owed. */
export function atTable(context: Context, id: string): { atTable?: true; }
{
    if (context.chat?.atTable !== true) {
        return {};
    }

    context.page?.owed?.(id);
    return { atTable: true };
}

/** The first of the ways that showed and settled, a click or nothing; when none showed, `none` says why: no page open, or no form at all. */
function firstAnswer(ways: Promise<Answer>[], none: "unavailable" | "absent"): Promise<Answer>
{
    return new Promise((done) => {
        let left = ways.length;

        for (const way of ways) {
            void way.then((answer) => {
                left -= 1;

                if (answer !== "absent" && answer !== "unavailable") {
                    done(answer);
                } else if (left === 0) {
                    done(none);
                }
            });
        }
    });
}
