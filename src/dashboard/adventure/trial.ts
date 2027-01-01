// The adventure's trial on its author's page (D-628, D-638): how it stands as the server reads it, the line that says so, and what the page sends the
// co-author, unseen, once it ended, for them to read its report and tell the author what it showed.
import { refusalText, type Refused } from "../parts/refusals.ts";
import { t } from "../text.ts";

/** A trial as the server shows it: what is tried, how far it is, its master's app and model, and how it ended. */
export interface TrialShown
{
    number: number;
    part: string;
    at: string;
    phase: "copy" | "play" | "done";
    turn: number;
    master: { app: string; model: string; effort?: string; };
    started: string;
    ended?: string;
    end?: "closed" | "turns" | "stopped" | "failed";
    /** Why it failed, in the engine's words, which the co-author reads; with a code and its values for the page's own. */
    why?: string;
    code?: string;
    values?: Record<string, string>;
    /** Its process still makes or plays it. */
    alive: boolean;
    /** The author asked to stop it: it stops once the master's turn under way ends. */
    stopping?: true;
}

/** The adventure's last trial, another adventure's that runs on this computer, and the most turns a trial plays. */
export interface TrialsShown
{
    most: number;
    trial?: TrialShown;
    elsewhere?: { title: string; part: string; phase: TrialShown["phase"]; turn: number; };
}

/** How long a trial that ended stays on the page, its report still to ask for. */
export const endedShown = 24 * 60 * 60 * 1000;

/** Whether a trial is over: done, or its process gone without an end, as after a restart. */
export function trialOver(trial: TrialShown): boolean
{
    return trial.phase === "done" || !trial.alive;
}

/** Whether the page shows the trial: while it runs, and for a day after it ended. */
export function trialInSight(trial: TrialShown, now: number): boolean
{
    const since = Date.parse(trial.ended ?? trial.started);
    return !trialOver(trial) || (Number.isFinite(since) && now - since < endedShown);
}

/** What tells one trial from another, the adventure's numbers starting again once its trials' folder is gone. */
export function trialId(trial: TrialShown): string
{
    return `${trial.number}@${trial.started}`;
}

/** The line that says the trial: what is tried and how far it is while it runs, how it ended and why once it is over. */
export function trialLine(trial: TrialShown, most: number): string
{
    const values = { number: trial.number, part: trial.part, turn: trial.turn, most };

    if (!trialOver(trial)) {
        return trial.stopping === true
            ? t("The trial stops once the master's turn ends: “{part}”, turn {turn} of {most}", values)
            : trial.phase === "copy"
            ? t("A trial is starting: “{part}”, its copy being made")
            : t("A trial is running: “{part}”, turn {turn} of {most}", values);
    }

    const ends: Record<NonNullable<TrialShown["end"]>, string> = {
        closed: t("Trial {number} ended: the master closed “{part}” at turn {turn} of {most}.", values),
        turns: t("Trial {number} ended: its {most} turns ran out before the master closed “{part}”.", values),
        stopped: t("Trial {number} was stopped at turn {turn} of {most}: “{part}”.", values),
        failed: t("Trial {number} broke off at turn {turn} of {most}: “{part}”.", values),
    };
    return trial.phase === "done" && trial.end !== undefined ? ends[trial.end] : t("Trial {number} stopped at turn {turn} without an end, its program closed: “{part}”.", values);
}

/** The trial's master, as its app and model, and its effort where it has one. */
export function masterLine(trial: TrialShown): string
{
    const { app, model, effort } = trial.master;
    return effort === undefined ? `${app} ${model}` : `${app} ${model} · ${effort}`;
}

/** Another adventure's trial on this computer, which a new trial of this one waits for. */
export function elsewhereLine(elsewhere: NonNullable<TrialsShown["elsewhere"]>, most: number): string
{
    return elsewhere.phase === "copy"
        ? t("Another adventure's trial is starting on this computer: “{title}”. A new trial waits for it to end.", { title: elsewhere.title })
        : t("Another adventure's trial is running on this computer: “{title}”, turn {turn} of {most}. A new trial waits for it to end.", { title: elsewhere.title, turn: elsewhere.turn, most });
}

/** What the page sends the co-author, unseen, once a trial is over: that it ended and how, and to report it as their instructions say. In English, as they are. */
export function trialPrompt(trial: TrialShown, most: number): string
{
    const why = trial.why === undefined ? "" : `: ${trial.why}`;
    const how = trial.phase !== "done"
        ? "its process closed without an end, as after a restart"
        : trial.end === "closed"
        ? `the master closed the part at turn ${trial.turn} of ${most}`
        : trial.end === "turns"
        ? `its ${most} turns ran out before the master closed the part`
        : trial.end === "stopped"
        ? `stopped at turn ${trial.turn} of ${most}${why}`
        : `it failed at turn ${trial.turn} of ${most}${why}`;
    return `The trial ${trial.number}, "${trial.part}", ended (${how}). Read it with trial, action report, then report to the author as its instructions say.`;
}

/** How the adventure's trials stand now; undefined where the game does not tell. */
export async function readTrials(): Promise<TrialsShown | undefined>
{
    try {
        const response = await fetch("/api/trial");
        return response.ok ? await response.json() as TrialsShown : undefined;
    } catch {
        return undefined;
    }
}

/** Stops the adventure's trial: how the trials stand after, or what went wrong in the page's words. */
export async function stopTrial(): Promise<{ shown: TrialsShown; } | { problem: string; }>
{
    try {
        const response = await fetch("/api/trial", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stop: true }) });
        const body = await response.json().catch(() => ({})) as TrialsShown & Refused;
        return response.ok ? { shown: body } : { problem: refusalText(body, t("It did not reach the game: try again.")) };
    } catch {
        return { problem: t("It did not reach the game: try again.") };
    }
}
