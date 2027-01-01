// The trial of an adventure on its author's page (D-638): how its last one stands, as trial status says it, and the trial of another adventure that runs on
// this computer; Stop, as trial stop. Nothing in a campaign to play, nor where this server cannot run trials.
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { campaignKind, findCampaign } from "../../campaign/index.ts";
import { trial } from "../../commands/trial/trial.ts";
import { hostName } from "../../core/hosts.ts";
import { refusalBody } from "../../core/refusal.ts";
import { withFiles } from "../../core/store.ts";
import { mostTurns, stopAsked, type TrialSide, type TrialState } from "../../trial/index.ts";
import { readBody, sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";

/** A trial as the page shows it: what is tried, how far it is, its master's app and model, and how it ended. */
export interface TrialShown
{
    number: number;
    part: string;
    at: string;
    phase: TrialState["phase"];
    turn: number;
    master: { app: string; model: string; effort?: string; };
    started: string;
    ended?: string;
    end?: TrialState["end"];
    /** Why it failed, in the engine's words, with a code and its values where the page may say it in its language. */
    why?: string;
    code?: string;
    values?: Record<string, string>;
    /** Its process still makes or plays it. */
    alive: boolean;
    /** The author asked to stop it: it stops once the master's turn under way ends. */
    stopping?: true;
}

/** The adventure's last trial and another adventure's that runs on this computer, with the most turns a trial plays; nothing where there are no trials. */
export interface TrialsShown
{
    most: number;
    trial?: TrialShown;
    elsewhere?: { title: string; part: string; phase: TrialState["phase"]; turn: number; };
}

/** How the adventure's trials stand now. */
export async function trialNow(response: ServerResponse, served: Served): Promise<void>
{
    try {
        sendJson(response, 200, await trialsShown(served));
    } catch (error) {
        sendJson(response, 400, refusalBody(error));
    }
}

/** Stops the adventure's trial at the author's click, { stop: true }: how the trials stand then, or why not. */
export async function changeTrial(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ stop: z.literal(true) }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send { stop: true } to stop the adventure's trial." });
        return;
    }

    try {
        await served.session.ready();
        await withFiles(served.session, () => trial.run(trial.input.parse({ action: "stop" }), { ...served.context, actor: "player" }));
        sendJson(response, 200, await trialsShown(served));
    } catch (error) {
        sendJson(response, 409, refusalBody(error));
    }
}

async function trialsShown(served: Served): Promise<TrialsShown>
{
    await served.session.ready();
    return withFiles(served.session, async () => {
        const root = findCampaign(served.context.folder);

        if (root === undefined || campaignKind(root) !== "writing" || served.context.trials === undefined) {
            return { most: mostTurns };
        }

        const status = await trial.run(trial.input.parse({ action: "status" }), { ...served.context, actor: "player" });

        if (status.kind !== "status") {
            return { most: mostTurns };
        }

        const last = status.trial;
        const elsewhere = status.elsewhere;
        return {
            most: mostTurns,
            ...(last === undefined ? {} : { trial: shownOf(last.state, status.alive, stopAsked(last.folder)) }),
            ...(elsewhere === undefined ? {} : { elsewhere: { title: elsewhere.title, part: elsewhere.state.part, phase: elsewhere.state.phase, turn: elsewhere.state.turn } }),
        };
    });
}

function shownOf(state: TrialState, alive: boolean, stopping: boolean): TrialShown
{
    return {
        number: state.number,
        part: state.part,
        at: state.at,
        phase: state.phase,
        turn: state.turn,
        master: sideShown(state.master),
        started: state.started,
        ...(state.ended === undefined ? {} : { ended: state.ended }),
        ...(state.end === undefined ? {} : { end: state.end }),
        ...(state.why === undefined ? {} : { why: state.why }),
        ...(state.code === undefined ? {} : { code: state.code }),
        ...(state.values === undefined ? {} : { values: state.values }),
        alive,
        ...(stopping && state.phase !== "done" ? { stopping: true as const } : {}),
    };
}

// An app by the name it has for whoever plays, with its model as the app calls it.
function sideShown(side: TrialSide): TrialShown["master"]
{
    return { app: hostName(side.host), model: side.model, ...(side.effort === undefined ? {} : { effort: side.effort }) };
}
