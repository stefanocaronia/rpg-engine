// The adventure's trial on its author's page (D-638): read while the page is open, more often while one runs; the line on the adventure's document that says
// it, with Stop after a question; and, once it ended, what the co-author is sent, unseen, once for each trial (D-628).
import { useEffect, useRef, useState } from "preact/hooks";
import { speaker } from "../chat/chat.ts";
import { Confirm } from "../parts/confirm.tsx";
import { Icon, type IconName } from "../parts/icons.tsx";
import { trialWhy } from "../parts/refusals.ts";
import { readKept, useKeptText } from "../shell/prefs.ts";
import { t } from "../text.ts";
import type { AskCoauthor } from "./gaps.ts";
import { elsewhereLine, masterLine, readTrials, stopTrial, trialId, trialInSight, trialLine, trialOver, trialPrompt, type TrialsShown } from "./trial.ts";

// How often the page reads the trial again: while one runs, its turns; else, for one the co-author starts.
const runningEvery = 4000;
const restingEvery = 20_000;

/** The co-author's chat as the trial's end finds it: closed, answering, or free to be told. */
export type CoauthorChat = "closed" | "busy" | "free";

/** The trial as the page holds it: how it stands, Stop, and the co-author told of its end, or the way to ask them. */
export interface TrialView
{
    shown: TrialsShown | undefined;
    /** Stops the trial: what went wrong, if anything. */
    stop(): Promise<string | undefined>;
    /** Whether the co-author is still to be told of the trial that ended; and telling them, as a click does. */
    unreported: boolean;
    report(send: (prompt: string) => void): void;
}

/**
 * The adventure's trial, in a campaign for writing (`on`): read again at each `version` and every few seconds. A trial seen running that ends while the
 * co-author's chat is open is told to them at once, or once their answer under way ends; one that ended with the chat closed, or before the page saw it
 * run, waits for the author's click. Each trial once, as this browser keeps it.
 */
export function useTrial({ on, version, campaign, chat, say }: { on: boolean; version: number; campaign: string | undefined; chat: CoauthorChat; say(prompt: string): void; }): TrialView
{
    const [shown, setShown] = useState<TrialsShown>();
    const key = `rpg-engine.trial-told.${campaign ?? ""}`;
    const [told, setTold] = useKeptText(key);
    // The trials this page saw running: only their end is told by itself.
    const seenRunning = useRef(new Set<string>());

    useEffect(() => {
        if (!on) {
            setShown(undefined);
            return;
        }

        let stopped = false;
        let timer: number | undefined;

        const read = async (): Promise<void> => {
            const got = await readTrials();

            if (stopped) {
                return;
            }

            setShown((before) => (got === undefined || JSON.stringify(before) === JSON.stringify(got) ? before : got));
            const running = got?.trial !== undefined && !trialOver(got.trial);
            timer = window.setTimeout(() => void read(), running ? runningEvery : restingEvery);
        };

        void read();

        return () => {
            stopped = true;
            window.clearTimeout(timer);
        };
    }, [on, version]);

    const trial = shown?.trial;
    const id = trial === undefined ? undefined : trialId(trial);
    const over = trial !== undefined && trialOver(trial);
    const unreported = trial !== undefined && over && trialInSight(trial, Date.now()) && told !== id;

    if (trial !== undefined && id !== undefined && !over) {
        seenRunning.current.add(id);
    }

    const tell = (send: (prompt: string) => void): void => {
        // Read again here: another tab may have told them meanwhile.
        if (trial === undefined || id === undefined || readKept(key) === id) {
            return;
        }

        setTold(id);
        send(trialPrompt(trial, shown?.most ?? 15));
    };

    // Its end told by itself: at once with the chat free, once it is with the chat answering; never with it closed, which the author's click waits for.
    useEffect(() => {
        if (!unreported || id === undefined || !seenRunning.current.has(id)) {
            return;
        }

        if (chat === "closed") {
            seenRunning.current.delete(id);
        } else if (chat === "free") {
            tell(say);
        }
    }, [id, unreported, chat]);

    return {
        shown,
        stop: async () => {
            const stopped = await stopTrial();

            if ("problem" in stopped) {
                // Ended meanwhile, as the read again says.
                void readTrials().then((read) => read !== undefined && setShown(read));
                return stopped.problem;
            }

            setShown(stopped.shown);
            return undefined;
        },
        unreported,
        report: tell,
    };
}

/**
 * The trial's line on the adventure's document, while it runs and for a day after: what is tried and how far, its master's app and model, and Stop after a
 * question; once over, how it ended, and the way to ask the co-author for the report while they were not told. Another adventure's trial on this computer
 * in a line of its own. Its end is said to a screen reader once, in a status kept from its start.
 */
export function TrialLine({ trial, ask }: { trial: TrialView; ask?: AskCoauthor | undefined; })
{
    const [asking, setAsking] = useState(false);
    const [problem, setProblem] = useState<string>();
    const words = useRef<HTMLParagraphElement>(null);
    const shown = trial.shown;
    const own = shown?.trial !== undefined && trialInSight(shown.trial, Date.now()) ? shown.trial : undefined;
    const elsewhere = shown?.elsewhere;

    if (shown === undefined || (own === undefined && elsewhere === undefined)) {
        return null;
    }

    const over = own !== undefined && trialOver(own);

    // Stop goes away once asked: the focus goes to the line, which says the trial stops.
    const confirmed = async (): Promise<void> => {
        setAsking(false);
        setProblem(await trial.stop());
        words.current?.focus();
    };

    return (
        <div class="adventure-trials">
            {own !== undefined && (
                <div class={`notice info adventure-trial${over ? " over" : ""}`}>
                    <Icon name={trialIcon(own)} />
                    <p class="adventure-trial-words" tabIndex={-1} ref={words}>
                        {/* Kept from the trial's start, so that its end is said once, as it comes; once over, the words are said by it alone. */}
                        <span class="visually-hidden" role="status">{over ? trialLine(own, shown.most) : ""}</span>
                        <span aria-hidden={over ? "true" : undefined}>{trialLine(own, shown.most)}</span>
                        {!over && <bdi class="adventure-trial-master" dir="ltr">{masterLine(own)}</bdi>}
                        {over && own.why !== undefined && (own.end === "failed" || own.end === "stopped") && <span class="adventure-trial-why" dir="auto">{trialWhy(own)}</span>}
                    </p>
                    {!over && own.stopping !== true && (
                        <button type="button" class="icon-button trial-stop tip-left" aria-label={t("Stop the trial")} data-tip={t("Stop the trial")} onClick={() => setAsking(true)}>
                            <Icon name="stop" />
                        </button>
                    )}
                    {over && trial.unreported && ask !== undefined && (
                        <button
                            type="button"
                            class="button quiet"
                            aria-disabled={ask.waits !== undefined}
                            data-tip={ask.waits}
                            onClick={() => ask.waits === undefined && trial.report(ask.send)}
                        >
                            <Icon name="chat" />
                            {t("Ask the co-author for the report")}
                        </button>
                    )}
                </div>
            )}
            {problem !== undefined && <p class="adventure-trial-problem" role="alert">{problem}</p>}
            {elsewhere !== undefined && (own === undefined || over) && (
                <p class="notice info adventure-trial elsewhere">
                    <Icon name="working" />
                    <span>{elsewhereLine(elsewhere, shown.most)}</span>
                </p>
            )}
            {asking && own !== undefined && <StopAsked onClose={() => setAsking(false)} onStop={() => void confirmed()} />}
        </div>
    );
}

/**
 * The trial in the co-author's chat while it runs, as a helper of theirs at work: a line at the chat's end with what is tried and how far, its master's app
 * and model, and Stop after a question. Gone once it ended, when the page tells the co-author of its end.
 */
export function ChatTrial({ trial }: { trial: TrialView; })
{
    const [asking, setAsking] = useState(false);
    const [problem, setProblem] = useState<string>();
    const words = useRef<HTMLParagraphElement>(null);
    const shown = trial.shown;
    const own = shown?.trial;

    if (shown === undefined || own === undefined || trialOver(own)) {
        return null;
    }

    const confirmed = async (): Promise<void> => {
        setAsking(false);
        setProblem(await trial.stop());
        words.current?.focus();
    };

    return (
        <li class="chat-message from-table chat-trial">
            <span class="visually-hidden">{speaker("table")}</span>
            <Icon name="working" />
            <div class="chat-trial-body">
                <p class="chat-trial-words" tabIndex={-1} ref={words}>
                    <span>{trialLine(own, shown.most)}</span>
                    <bdi class="chat-trial-master" dir="ltr">{masterLine(own)}</bdi>
                </p>
                {problem !== undefined && <p class="chat-trial-problem" role="alert">{problem}</p>}
            </div>
            {own.stopping !== true && (
                <button type="button" class="icon-button trial-stop tip-left" aria-label={t("Stop the trial")} data-tip={t("Stop the trial")} onClick={() => setAsking(true)}>
                    <Icon name="stop" />
                </button>
            )}
            {asking && <StopAsked onClose={() => setAsking(false)} onStop={() => void confirmed()} />}
        </li>
    );
}

/** The question before a trial stops. */
function StopAsked({ onClose, onStop }: { onClose(): void; onStop(): void; })
{
    return (
        <Confirm title={t("Stop the trial?")} onClose={onClose}>
            <p>{t("The master ends the turn under way, then the trial stops. What it played stays, for the co-author's report.")}</p>
            <div class="confirm-buttons">
                {/* Closed as Escape closes it, so that the focus goes back to Stop. */}
                <button type="button" class="button" autoFocus onClick={(event) => event.currentTarget.closest("dialog")?.close()}>{t("Cancel")}</button>
                <button type="button" class="button danger final" onClick={onStop}>{t("Stop the trial")}</button>
            </div>
        </Confirm>
    );
}

// The trial's icon: a turning arc while it runs, a tick once the master closed it or its turns ran out, the stop's square, and a warning where it broke off.
function trialIcon(trial: NonNullable<TrialsShown["trial"]>): IconName
{
    if (!trialOver(trial)) {
        return "working";
    }

    return trial.phase === "done" && (trial.end === "closed" || trial.end === "turns") ? "check" : trial.phase === "done" && trial.end === "stopped" ? "stop" : "alert";
}
