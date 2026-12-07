// The adventure's trial on its author's page (D-638): the page's address that says how it stands and stops it, and the line and the co-author's sentence
// the page makes of it. No trial is played: the trials' runner is the test's own, and a trial is written as its process would leave it.
import { existsSync, mkdirSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context, TrialRunner } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { endedShown, trialId, trialInSight, trialLine, trialOver, trialPrompt, type TrialShown } from "../src/dashboard/adventure/trial.ts";
import type { Served } from "../src/server/dashboard/index.ts";
import { changeTrial, trialNow, type TrialsShown } from "../src/server/dashboard/trial.ts";
import { newTrial, noteRunning, type TrialState } from "../src/trial/index.ts";
import { makeTempFolder, testContext } from "./support.ts";

let folder: string;
let trials: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    trials = makeTempFolder();
    context = { ...testContext(folder), trials: runner() };
    const made = await runCommandLine(["init", "--name", "Il mulino", "--kind", "writing", "--system", "fake", "--language", "it"], context);
    expect(made.exitCode, made.output).toBe(0);
});

function runner(): TrialRunner
{
    return { folder: trials, models: () => Promise.resolve([]), account: () => Promise.resolve("in"), playerReady: () => false, start: () => ({ failed: "the test starts none" }) };
}

const state: Omit<TrialState, "number"> = {
    part: "la notte al mulino",
    at: "Mulino",
    party: "tre personaggi",
    master: { host: "codex", model: "gpt-5", effort: "high" },
    player: { host: "claudeCode", model: "haiku" },
    copy: "copy",
    phase: "play",
    turn: 4,
    started: "2026-12-07T10:00:00.000Z",
    pid: process.pid,
};

/** The page's address of the trial, on a server of the test's own, for the campaign served as the dashboard serves it. */
async function pageFor(given: Context): Promise<{ get(): Promise<TrialsShown>; stop(): Promise<Response>; close(): Promise<void>; }>
{
    const session = new SessionStore({ systemFolders: given.systemFolders });
    const served = { context: { ...given, files: session }, session, notify: () => undefined } as unknown as Served;
    const server = createServer((request, response) => void (request.method === "POST" ? changeTrial(request, response, served) : trialNow(response, served)));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    const base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/api/trial`;
    return {
        get: async () => await (await fetch(base)).json() as TrialsShown,
        stop: () => fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ stop: true }) }),
        close: () => new Promise((done) => server.close(() => done())),
    };
}

describe("the adventure's trial on the page (D-638)", () => {
    it("says none before the first, then the last as trial status gives it, its master by the app's name", async () => {
        const page = await pageFor(context);

        try {
            expect(await page.get()).toEqual({ most: 15 });
            newTrial(folder, state);
            const shown = await page.get();
            expect(shown.trial).toMatchObject({ number: 1, part: "la notte al mulino", phase: "play", turn: 4, alive: true, master: { app: "Codex", model: "gpt-5", effort: "high" } });
            expect(shown.trial?.stopping).toBeUndefined();
            expect(JSON.stringify(shown)).not.toContain(folder.replaceAll("\\", "\\\\"));
        } finally {
            await page.close();
        }
    });

    it("stops the trial at the author's click, which then stops once the master's turn ends; one already over is refused", async () => {
        const page = await pageFor(context);

        try {
            const { folder: trial } = newTrial(folder, state);
            const stopped = await page.stop();
            expect(stopped.status).toBe(200);
            expect(((await stopped.json()) as TrialsShown).trial).toMatchObject({ alive: true, stopping: true });
            expect(existsSync(join(trial, "stop"))).toBe(true);
            writeFileSync(join(trial, "state.yaml"), stringify({ ...state, number: 1, phase: "done", end: "stopped", ended: "2026-12-07T10:30:00.000Z" }));
            const again = await page.stop();
            expect(again.status).toBe(409);
            expect(await again.json()).toMatchObject({ code: "trial-ended" });
            expect((await page.get()).trial).toMatchObject({ phase: "done", end: "stopped" });
        } finally {
            await page.close();
        }
    });

    it("says another adventure's trial that runs on this computer, by its title", async () => {
        const other = makeTempFolder();
        mkdirSync(join(other, ".trials", "2"), { recursive: true });
        writeFileSync(join(other, "campaign.yaml"), "name: La torre di sale\nkind: writing\n");
        writeFileSync(join(other, ".trials", "2", "state.yaml"), stringify({ ...state, number: 2, turn: 7 }));
        noteRunning(trials, join(other, ".trials", "2"));
        const page = await pageFor(context);

        try {
            expect(await page.get()).toEqual({ most: 15, elsewhere: { title: "La torre di sale", part: "la notte al mulino", phase: "play", turn: 7 } });
        } finally {
            await page.close();
        }
    });

    it("says nothing where this server runs no trials, or in a campaign to play", async () => {
        const without = await pageFor({ ...context, trials: undefined });
        const play = makeTempFolder();
        const playing = { ...testContext(play), trials: runner() };
        expect((await runCommandLine(["init", "--name", "Guado", "--system", "fake", "--language", "it"], playing)).exitCode).toBe(0);
        const game = await pageFor(playing);

        try {
            newTrial(folder, state);
            expect(await without.get()).toEqual({ most: 15 });
            expect(await game.get()).toEqual({ most: 15 });
        } finally {
            await without.close();
            await game.close();
        }
    });
});

describe("the trial's line and the co-author's sentence", () => {
    const shown: TrialShown = { number: 3, part: "la notte al mulino", at: "Mulino", phase: "play", turn: 4, master: { app: "Codex", model: "gpt-5" }, started: "2026-12-07T10:00:00.000Z", alive: true };
    const ended = Date.parse("2026-12-07T11:00:00.000Z");
    const closed: TrialShown = { ...shown, phase: "done", end: "closed", turn: 9, ended: "2026-12-07T11:00:00.000Z" };

    it("says the trial running, stopping, and how it ended", () => {
        expect(trialLine(shown, 15)).toBe("A trial is running: “la notte al mulino”, turn 4 of 15");
        expect(trialLine({ ...shown, stopping: true }, 15)).toBe("The trial stops once the master's turn ends: “la notte al mulino”, turn 4 of 15");
        expect(trialLine(closed, 15)).toBe("Trial 3 ended: the master closed “la notte al mulino” at turn 9 of 15.");
        expect(trialLine({ ...shown, alive: false }, 15)).toBe("Trial 3 stopped at turn 4 without an end, its program closed: “la notte al mulino”.");
    });

    it("keeps a trial in sight while it runs and for a day after it ended, a process gone counted as over", () => {
        expect(trialInSight(shown, ended + 10 * endedShown)).toBe(true);
        expect(trialInSight(closed, ended + endedShown - 1)).toBe(true);
        expect(trialInSight(closed, ended + endedShown)).toBe(false);
        expect([trialOver(shown), trialOver(closed), trialOver({ ...shown, alive: false })]).toEqual([false, true, true]);
        expect(trialId(closed)).not.toBe(trialId({ ...closed, started: "2026-12-08T10:00:00.000Z" }));
    });

    it("tells the co-author, in English, which trial ended and how, to read it with trial's report", () => {
        expect(trialPrompt(closed, 15)).toBe(
            'The trial 3, "la notte al mulino", ended (the master closed the part at turn 9 of 15). Read it with trial, action report, then report to the author as its instructions say.',
        );
        expect(trialPrompt({ ...closed, end: "failed", turn: 2, why: "the player's app gave no answer" }, 15)).toContain("(it failed at turn 2 of 15: the player's app gave no answer)");
        expect(trialPrompt({ ...shown, alive: false }, 15)).toContain("its process closed without an end");
    });
});
