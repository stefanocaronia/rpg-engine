// The trials of an adventure being written (D-624 (4), D-628, D-638): the co-author proposes one with the models of this computer's AI apps, and on the
// author's yes a master and a simulated player play a part of it in a copy, apart from the chat, one at a time on a computer; then the co-author reports.
import { dirname } from "node:path";
import { z } from "zod";
import { campaignKind, readSettings, requireCampaign } from "../../campaign/index.ts";
import type { Context, OfferedModel } from "../../core/context.ts";
import { type HostId, hostIds, hostName, hostOfClient, hosts } from "../../core/hosts.ts";
import { Refusal } from "../../core/refusal.ts";
import { defineCommand } from "../../core/registry.ts";
import { isProgramWord, playerHosts } from "../../helpers/index.ts";
import { pageNamedQuietly } from "../../pages/index.ts";
import {
    askToStop,
    copyFolder,
    lastTrial,
    mostTurns,
    newTrial,
    noteRunning,
    reportText,
    reserveTrial,
    runningTrial,
    transcriptFile,
    type Trial,
    trialAlive,
    trialLogFile,
    type TrialSide,
    type TrialState,
    writeTrial,
} from "../../trial/index.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { dropExport, exportForTrial, makeCopy } from "./copy.ts";
import { adventureStrength } from "./party.ts";

type TrialResult =
    | { kind: "models"; hosts: { host: HostId; master: boolean; player: boolean; models: OfferedModel[]; }[]; leftOut: boolean; }
    | { kind: "started"; state: TrialState; }
    | { kind: "status"; trial?: Trial; alive: boolean; elsewhere?: { title: string; state: TrialState; }; }
    | { kind: "stopping"; state: TrialState; }
    | { kind: "report"; state: TrialState; transcript: string; log: string; };

export const trial = defineCommand({
    name: "trial",
    writingOnly: true,
    description: "Trials of the adventure being written: a master and a simulated player play a part of it in a copy, to see how it plays. "
        + "models lists the models of this computer's AI apps, as app:model, for the master and for the player; propose a pair to the author, with the part, where it starts and the party's strength. "
        + "start starts one only once the author said yes: at, the place or page where it starts; part, what is tried, in a few words; party, the strength the master makes the party at, "
        + "else the one the adventure says; master and player, each as app:model; effort, the master's. One trial at a time on this computer: it runs apart, up to 15 of the "
        + "player's turns, and ends when its master closes the scene of the part. status says how far it is, or how it ended; stop ends it; report gives its dialogue and log, and how to tell the author what it showed. "
        + 'Example: trial start, at "Old mill", part "the night at the mill", master codex:gpt-5, player claudeCode:haiku.',
    group: "campaign",
    positionals: ["action"],
    slow: true,
    input: z.object({
        action: z.enum(["models", "start", "status", "stop", "report"]).describe("models, start, status, stop or report"),
        at: z.string().trim().min(1).optional().describe("start: the place or page of the adventure where the trial starts"),
        part: z.string().trim().min(1).max(300).optional().describe("start: the part of the adventure to try, in a few words, such as the night at the mill"),
        party: z.string().trim().min(1).max(300).optional().describe("start: the party's strength, such as four characters of the third level; else the adventure's own"),
        master: z.string().trim().min(1).optional().describe("start: the master's app and model, as app:model from models, such as codex:gpt-5"),
        effort: z.string().trim().min(1).optional().describe("start: the master's effort, one of its model's"),
        player: z.string().trim().min(1).optional().describe("start: the player's app and model, as app:model from models; Claude Code, Codex or OpenCode"),
    }),

    async run(input, context): Promise<TrialResult>
    {
        const root = requireCampaign(context.folder);

        if (campaignKind(root) !== "writing") {
            throw new Refusal(
                "trial plays a part of an adventure being written, in a copy of it, and this folder is a campaign to play: open the folder where the adventure is written and run it there. Nothing started.",
                "trial-not-writing",
            );
        }

        const trials = context.trials;

        if (trials === undefined) {
            throw new Error("Trials run only where RPG Engine can start programs, from an AI app's chat or the command line: nothing started.");
        }

        if (input.action === "models") {
            const inAntigravity = writesInAntigravity(context);
            const listed = await trials.models();
            return {
                kind: "models",
                hosts: listed.map(({ host, models }) => ({ host, master: !(inAntigravity && isAntigravity(host)), player: playerHosts.includes(host), models })),
                leftOut: inAntigravity,
            };
        }

        if (input.action === "start") {
            return { kind: "started", state: await started(root, context, trials.folder, input) };
        }

        const last = lastTrial(root);

        if (input.action === "status") {
            const running = runningTrial(trials.folder);
            const elsewhere = running === undefined || running.folder === last?.folder ? undefined : { title: titleOf(running.folder), state: running.state };
            return { kind: "status", ...(last === undefined ? {} : { trial: last }), alive: last !== undefined && trialAlive(last.state), ...(elsewhere === undefined ? {} : { elsewhere }) };
        }

        if (last === undefined) {
            throw new Refusal(`No trial of this adventure was played yet: ${input.action === "stop" ? "nothing to stop" : "nothing to report"}. Start one with trial start, once the author agrees.`, "no-trial");
        }

        return input.action === "stop" ? stopped(last, context) : reported(last);
    },

    format(result)
    {
        if (result.kind === "models") {
            return modelsText(result);
        }

        if (result.kind === "started") {
            const { state } = result;
            return [
                `Trial ${state.number} started: "${state.part}" from [[${state.at}]], the party: ${state.party}; ${sideText(state.master)} as master, ${sideText(state.player)} as the player.`,
                `It plays apart in a copy of the adventure, up to ${mostTurns} of the player's turns, and ends when the master closes the part's scene. Tell the author; trial status says how far it is, trial stop ends it, trial report once it ended.`,
            ].join(" ");
        }

        if (result.kind === "stopping") {
            return result.state.phase === "done"
                ? `Trial ${result.state.number} was no longer played: its process was gone. It is marked stopped; trial report gives what it played.`
                : `Trial ${result.state.number} stops once the master's turn under way ends: trial status says when it did, then trial report.`;
        }

        if (result.kind === "report") {
            const { state } = result;
            return [
                `Trial ${state.number}, "${state.part}" from [[${state.at}]]: ${endText(state)}`,
                `Its dialogue, the master's and the player's by turn, with the questions, the table's lines and the tools the master used: ${result.transcript}.`,
                `The log of the campaign it was played in, a JSON line for each thing the engine did, as rolls, scenes, pages written and revealed: ${result.log}.`,
                `The campaign itself stays in ${state.copy} until the next trial.`,
                "",
                reportText,
            ].join("\n");
        }

        return statusText(result);
    },
});

/** Starts a trial, as the author agreed with the co-author: checked, reserved, its copy made, then played apart; how it stands then. */
async function started(root: string, context: Context, trials: string, input: { at?: string; part?: string; party?: string; master?: string; effort?: string; player?: string; }): Promise<TrialState>
{
    const runner = context.trials;

    if (runner === undefined) {
        throw new Error("Trials run only where RPG Engine can start programs: nothing started.");
    }

    if (input.at === undefined || input.part === undefined) {
        throw new Refusal('Give start the part to try, part, and where it starts, at, such as trial start, at "Old mill", part "the night at the mill". Nothing started.', "trial-what");
    }

    const master = sideOf(input.master, "master", input.effort);
    const player = sideOf(input.player, "player");
    refuseSides(context, master, player);
    const page = pageNamedQuietly(campaignWorld(root, context), input.at);

    if (page === undefined || page.system !== undefined) {
        throw new Refusal(`The adventure has no page ${input.at}: give at the name of the place or page where the trial starts, as find shows it. Nothing started.`, "trial-no-page", {
            name: input.at,
        });
    }

    const running = runningTrial(trials);

    if (running !== undefined) {
        throw busyRefusal(running);
    }

    const title = readSettings(root).name;
    const copy = copyFolder(trials, title);
    // The export's own check first: an adventure that cannot be played yet is refused as its export is (D-629).
    const zip = exportForTrial(root, context, `${copy}-${context.newId()}`);
    const state: Omit<TrialState, "number"> = {
        part: input.part,
        at: page.name,
        party: input.party ?? adventureStrength(root) ?? "the party the adventure is written for, at the strength it expects there",
        master,
        player,
        copy,
        phase: "copy",
        turn: 0,
        started: context.now().toISOString(),
        pid: process.pid,
    };
    const reserved = reserveTrial(trials, () => {
        const running = runningTrial(trials);

        if (running !== undefined) {
            return { running };
        }

        const made = newTrial(root, state);
        noteRunning(trials, made.folder);
        return { made };
    });

    if (reserved === false || "running" in reserved.done) {
        dropExport(zip);
        throw busyRefusal(reserved === false ? runningTrial(trials) : reserved.done.running);
    }

    const { folder } = reserved.done.made;
    const made = reserved.done.made.state;

    try {
        await makeCopy(root, context, trials, copy, zip);
    } catch (error) {
        writeTrial(folder, { ...made, phase: "done", end: "failed", ended: context.now().toISOString(), why: `its copy could not be made: ${error instanceof Error ? error.message : String(error)}` });
        throw error;
    }

    const run = runner.start(folder);

    if ("failed" in run) {
        writeTrial(folder, { ...made, phase: "done", end: "failed", ended: context.now().toISOString(), why: run.failed });
        throw new Refusal(`The trial could not start: ${run.failed}. Its copy is made; try again once that is mended.`, "trial-not-started", { why: run.failed });
    }

    const playing: TrialState = { ...made, phase: "play", pid: run.pid };
    writeTrial(folder, playing);
    return playing;
}

/** A trial asked to stop: its process stops it after the master's turn under way; one whose process is gone is marked stopped at once. */
function stopped(last: Trial, context: Context): TrialResult
{
    if (last.state.phase === "done") {
        throw new Refusal(`Trial ${last.state.number} already ended: ${endText(last.state)} Nothing to stop.`, "trial-ended");
    }

    if (!trialAlive(last.state)) {
        const state: TrialState = { ...last.state, phase: "done", end: "stopped", ended: context.now().toISOString(), why: "its process was gone, as after a restart" };
        writeTrial(last.folder, state);
        return { kind: "stopping", state };
    }

    askToStop(last.folder);
    return { kind: "stopping", state: last.state };
}

function reported(last: Trial): TrialResult
{
    if (last.state.phase !== "done" && trialAlive(last.state)) {
        throw new Refusal(`Trial ${last.state.number} is still played, at turn ${last.state.turn} of ${mostTurns}: report it once it ended, as trial status says.`, "trial-running");
    }

    return { kind: "report", state: last.state, transcript: transcriptFile(last.folder), log: trialLogFile(last.folder) };
}

/** A master or a player as app:model; the effort beside the master's. */
function sideOf(given: string | undefined, role: "master" | "player", effort?: string): TrialSide
{
    const match = /^([A-Za-z]+):(.+)$/.exec(given ?? "");
    const host = hostIds.find((id) => id.toLowerCase() === match?.[1]?.toLowerCase());
    const model = match?.[2]?.trim() ?? "";

    if (host === undefined || !isProgramWord(model) || (effort !== undefined && !isProgramWord(effort))) {
        throw new Refusal(`Give ${role} as app:model, as trial models lists them, such as claudeCode:haiku; the apps are ${hostIds.join(", ")}. Nothing started.`, "trial-side", { role });
    }

    return { host, model, ...(effort === undefined ? {} : { effort }) };
}

/** Refuses a player that cannot play here, and Antigravity as master from Antigravity's own chat, whose tools a trial there would change (D-638 (2)). */
function refuseSides(context: Context, master: TrialSide, player: TrialSide): void
{
    const playerHost = player.host as HostId;

    if (!playerHosts.includes(playerHost)) {
        throw new Refusal(
            `${hosts[playerHost].name} cannot play the party: it plays the model chosen in it, never one given. Choose Claude Code, Codex or OpenCode as player. Nothing started.`,
            "trial-player-app",
            { app: hosts[playerHost].name },
        );
    }

    if (context.trials?.playerReady(playerHost, player.model) !== true) {
        throw new Refusal(
            `${hosts[playerHost].name} cannot play the party on this computer now: it is not here, or not signed in. Choose another player from trial models. Nothing started.`,
            "trial-player-not-ready",
            { app: hosts[playerHost].name },
        );
    }

    if (isAntigravity(master.host) && writesInAntigravity(context)) {
        throw new Refusal(
            "Antigravity cannot be the trial's master while you write in Antigravity: the trial's chat would change the tools of this one. Choose another app as master. Nothing started.",
            "trial-antigravity",
        );
    }
}

/** Whether the author writes in a chat of Antigravity, whose tools a trial's chat there would change (D-638 (2)). */
function writesInAntigravity(context: Context): boolean
{
    const chat = hostOfClient(context.host?.());
    return chat !== undefined && isAntigravity(chat);
}

function isAntigravity(host: string): boolean
{
    return hostIds.includes(host as HostId) && hosts[host as HostId] === hosts.antigravity;
}

/** Why a trial waits while another runs on this computer, saying which and how far it is; or is being started right now, by another chat. */
function busyRefusal(running: Trial | undefined): Error
{
    if (running === undefined) {
        return new Refusal("Another trial is being started on this computer right now: one runs at a time. Nothing started.", "trial-busy");
    }

    const { state } = running;
    const where = state.phase === "copy" ? "its copy is being made" : `turn ${state.turn} of ${mostTurns}`;
    return new Refusal(
        `Another trial runs on this computer: "${titleOf(running.folder)}", part "${state.part}", ${sideText(state.master)} as master, ${where}. One runs at a time: `
            + "wait for it to end, or end it with trial stop in that adventure's folder. Nothing started.",
        "trial-busy",
        { title: titleOf(running.folder), part: state.part, turn: String(state.turn) },
    );
}

// The title of the adventure a trial's folder belongs to, .trials/<number> in its folder.
function titleOf(folder: string): string
{
    try {
        return readSettings(dirname(dirname(folder))).name;
    } catch {
        return dirname(dirname(folder));
    }
}

function sideText(side: TrialSide): string
{
    return `${hostName(side.host)} with ${side.model}${side.effort === undefined ? "" : ` (${side.effort})`}`;
}

/** How a trial ended, in a sentence. */
function endText(state: TrialState): string
{
    const at = `at the player's turn ${state.turn} of ${mostTurns}`;
    const why = state.why === undefined ? "" : `: ${state.why}`;
    const ends: Record<string, string> = {
        closed: `the master closed the part ${at}.`,
        turns: `the player's ${mostTurns} turns ran out before the master closed the part.`,
        stopped: `it was stopped ${at}${why}.`,
        failed: `it failed ${at}${why}.`,
    };
    return ends[state.end ?? "failed"] ?? `it ended ${at}.`;
}

function statusText(result: Extract<TrialResult, { kind: "status"; }>): string
{
    const elsewhere = result.elsewhere === undefined
        ? []
        : [`Another adventure's trial runs on this computer: "${result.elsewhere.title}", turn ${result.elsewhere.state.turn} of ${mostTurns}; a new one waits for its end.`];

    if (result.trial === undefined) {
        return ["No trial of this adventure yet: trial models lists the models of this computer, then trial start once the author agrees.", ...elsewhere].join("\n");
    }

    const { state } = result.trial;
    const what = `Trial ${state.number}, "${state.part}" from [[${state.at}]], ${sideText(state.master)} as master and ${sideText(state.player)} as the player`;

    if (result.alive) {
        const where = state.phase === "copy" ? "its copy is being made" : `turn ${state.turn} of ${mostTurns}`;
        return [`${what}: it runs, ${where}. trial stop ends it.`, ...elsewhere].join("\n");
    }

    if (state.phase !== "done") {
        return [`${what}: it stopped without an end at turn ${state.turn}, its process gone, as after a restart. trial report gives what it played.`, ...elsewhere].join("\n");
    }

    return [`${what}: ${endText(state)} trial report gives its dialogue and log.`, ...elsewhere].join("\n");
}

function modelsText(result: Extract<TrialResult, { kind: "models"; }>): string
{
    const lines = result.hosts.map(({ host, master, player, models }) => {
        const roles = master && player ? "master or player" : master ? "master" : player ? "player" : "neither";
        const free = models.filter((model) => model.metered !== true);
        const paid = models.length - free.length;
        const listed = free.map((model) => `${host}:${model.id}${model.efforts.length === 0 ? "" : ` (${model.efforts.join(", ")})`}${model.advised === true ? " *" : ""}`);
        const more = paid === 0 ? [] : [`and ${paid} more paid by each answer on the author's key`];
        return models.length === 0 ? `- ${hosts[host].name}: not on this computer, or it gave no models.` : `- ${hosts[host].name}, as ${roles}: ${[...listed, ...more].join("; ")}.`;
    });
    return [
        "The models of this computer's AI apps for a trial, as app:model with their efforts (* the app's own default):",
        ...lines,
        ...(result.leftOut ? ["Antigravity is not offered as master: a trial there would change the tools of this chat, which is Antigravity's."] : []),
        "Propose to the author the part to try, where it starts, the party's strength, a master and a player; start only on their yes. A trial spends the author's own accounts.",
    ].join("\n");
}
