// The trials of an adventure being written (D-628, D-638): the trial command, its copy and its refusals, and a trial played at the copy's table by a master
// and a player the test drives. No program of an AI app starts, nor the engine apart: the trials' runner is the test's own.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { appendFileSync, existsSync, readdirSync, readFileSync, utimesSync, writeFileSync } from "node:fs";
import { uptime } from "node:os";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { readAdventureZip } from "../src/adventures/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { trial as trialCommand } from "../src/commands/trial/trial.ts";
import type { AppAccount, Context, TrialRunner } from "../src/core/context.ts";
import { hosts } from "../src/core/hosts.ts";
import { SessionStore } from "../src/core/session-store.ts";
import type { MasterChat, MasterDriver, MasterEvent } from "../src/master/index.ts";
import { createMcpServer } from "../src/server/mcp/server.ts";
import { trialRunner } from "../src/server/trial/index.ts";
import { runTrial } from "../src/server/trial/run.ts";
import { lastTrial, readTrial, trialAlive, type TrialState } from "../src/trial/index.ts";
import { pageFolder } from "./i18n/phrases.ts";
import { makeTempFolder, readLogFile, tableChat, testContext, testSystemFolders } from "./support.ts";

let folder: string;
let trials: string;
let context: Context;
let started: string[];
let ready: boolean;
let pid: number;
let codexAccount: AppAccount;

beforeEach(async () => {
    folder = makeTempFolder();
    trials = makeTempFolder();
    started = [];
    ready = true;
    pid = process.pid;
    codexAccount = "in";
    context = { ...testContext(folder), trials: runner() };
    await ok("init", "--name", "Il mulino", "--kind", "writing", "--system", "fake", "--language", "it");
    await ok("config", "premise", "Un mulino che macina di notte.");
    await ok("config", "adventure", "levels: 2-3, party: 3");
    await ok("write", "Mulino", "--type", "place", "--text", "Un mulino sul fiume.");
    await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Mulino]]");
});

/** The trials of the test's computer: their folder, the apps' models as the test lists them, and a start that only notes the trial, as a live process. */
function runner(): TrialRunner
{
    return {
        folder: trials,
        models: () =>
            Promise.resolve([
                { host: "claudeCode", models: [{ id: "haiku", name: "Haiku", efforts: ["low", "high"], advised: true }], account: "in" },
                { host: "codex", models: [], account: codexAccount },
                { host: "antigravity", models: [{ id: "gemini-4", name: "Gemini 4", efforts: [] }], account: "unknown" },
                { host: "openCode", models: [{ id: "opencode/free-one", name: "Free", efforts: [] }, { id: "anthropic/opus", name: "Opus", efforts: [], metered: true }], account: "unknown" },
            ]),
        account: (host) => Promise.resolve(host === "codex" ? codexAccount : "in"),
        playerReady: () => ready,
        start: (trial) => {
            started.push(trial);
            return { pid };
        },
    };
}

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function refused(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(1);
    return result.output;
}

const starting = ["trial", "start", "--at", "Mulino", "--part", "la notte al mulino", "--master", "claudeCode:haiku", "--effort", "low", "--player", "codex:gpt-5"];

function copyOf(state: TrialState): string
{
    return state.copy;
}

describe("trial", () => {
    it("is refused in a campaign to play, which does not list it, and listed only where an adventure is written", async () => {
        const game = makeTempFolder();
        context = { ...testContext(game), trials: runner() };
        await ok("init", "--name", "Partita", "--system", "fake");
        expect(await refused("trial", "status")).toContain("trial plays a part of an adventure being written, in a copy of it, and this folder is a campaign to play");
        expect(await ok("--help")).not.toMatch(/^\s+trial /m);
        expect(await toolNames(context)).not.toContain("trial");

        context = { ...testContext(folder), trials: runner() };
        expect(await ok("--help")).toMatch(/^\s+trial /m);
        expect(await toolNames(context)).toContain("trial");
    });

    it("lists the models for the master and the player as app:model, the paid ones counted, and Antigravity's not as master from Antigravity's chat", async () => {
        const models = await ok("trial", "models");
        expect(models).toContain("- Claude Code, as master or player: claudeCode:haiku (low, high) *.");
        expect(models).toContain("- Codex: not on this computer, or it gave no models.");
        expect(models).toContain("- Antigravity, as master: antigravity:gemini-4.");
        expect(models).toContain("- OpenCode, as master or player: openCode:opencode/free-one, Free; and 1 more paid by each answer on the author's key.");
        expect(models).toContain("each with the name its app gives it: prefer the newest of a kind");
        expect(models).toContain("start only on their yes");

        context = { ...context, host: () => hosts.antigravity.client };
        const fromAntigravity = await ok("trial", "models");
        expect(fromAntigravity).toContain("- Antigravity, as neither: antigravity:gemini-4.");
        expect(fromAntigravity).toContain("Antigravity is not offered as master");
        const refusedThere = await refused(...starting.map((word) => (word === "claudeCode:haiku" ? "antigravity:gemini-4" : word)).filter((word) => word !== "--effort" && word !== "low"));
        expect(refusedThere).toContain("Antigravity cannot be the trial's master while you write in Antigravity");
        expect(started).toEqual([]);
    });

    it("start makes the copy, a new campaign to play out of the adventure's folder with the adventure installed and the setup answered, then plays it apart", async () => {
        const said = await ok(...starting);
        expect(said).toContain('Trial 1 started: "la notte al mulino" from [[Mulino]], the party: a party of 3, levels 2 to 3; Claude Code with haiku (low) as master, Codex with gpt-5 as the player.');

        const trial = lastTrial(folder);
        expect(trial?.folder).toBe(join(folder, ".trials", "1"));
        expect(started).toEqual([trial?.folder]);
        expect(trial?.state).toMatchObject({ number: 1, phase: "play", pid, turn: 0, at: "Mulino", master: { host: "claudeCode", model: "haiku", effort: "low" }, player: { host: "codex", model: "gpt-5" } });

        const copy = copyOf(trial?.state as TrialState);
        expect(copy).toBe(join(trials, "Il mulino"));
        const settings = readFileSync(join(copy, "campaign.yaml"), "utf8");
        expect(settings).not.toContain("kind: writing");
        expect(settings).toContain("system: fake");
        expect(settings).toContain("language: it");
        expect(settings).toContain("character: made by the master");
        expect(settings).toContain("lethality: dice");
        expect(readLogFile(copy).map((entry) => entry.type)).toContain("adventure-installed");
        expect(existsSync(join(copy, "world", "places", "Il mulino", "Mulino.md"))).toBe(true);
        // The adventure's export for the copy, gone once installed; the adventure's own exports untouched.
        expect(readdirSync(trials).filter((name) => name.endsWith(".zip"))).toEqual([]);
        expect(existsSync(join(folder, "exports"))).toBe(false);
    });

    it("refuses a second trial while one runs on this computer, saying which and how far it is, from this adventure or another", async () => {
        await ok(...starting);
        const again = await refused(...starting);
        expect(again).toContain('Another trial runs on this computer: "Il mulino", part "la notte al mulino", Claude Code with haiku (low) as master, turn 0 of 15.');
        expect(again).toContain("trial stop in that adventure's folder");

        const other = makeTempFolder();
        context = { ...testContext(other), trials: runner() };
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        await ok("write", "Pozzo", "--type", "place");
        await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Pozzo]]");
        expect(await refused(...starting.map((word) => (word === "Mulino" ? "Pozzo" : word)))).toContain('Another trial runs on this computer: "Il mulino"');
        expect(await ok("trial", "status")).toContain('Another adventure\'s trial runs on this computer: "Il mulino", turn 0 of 15');
        expect(started.length).toBe(1);
    });

    it("lets the next start once the one before ended, or its process is gone, its copy made anew", async () => {
        pid = 2 ** 30;
        await ok(...starting);
        const first = lastTrial(folder);
        writeFileSync(join(first?.state.copy ?? "", "left-over.txt"), "from the trial before");
        expect(await ok("trial", "status")).toContain("it stopped without an end at turn 0, its process gone");
        await ok(...starting);
        expect(lastTrial(folder)?.state.number).toBe(2);
        expect(existsSync(join(first?.state.copy ?? "", "left-over.txt"))).toBe(false);
    });

    it("starts again and again in one session, whose store still knows the copy as it made it while the trial before was played there", async () => {
        pid = 2 ** 30;
        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        context = { ...context, files: session };

        try {
            for (const number of [1, 2, 3]) {
                await ok(...starting);
                expect(lastTrial(folder)?.state).toMatchObject({ number, phase: "play" });
            }
        } finally {
            session.close();
        }
    });

    it("refuses a start with no page there, without part, with a player that cannot play, or an adventure the export refuses, starting nothing", async () => {
        expect(await refused(...starting.map((word) => (word === "Mulino" ? "Lago" : word)))).toContain("The adventure has no page Lago: give at the name of the place or page");
        expect(await refused("trial", "start", "--at", "Mulino", "--master", "claudeCode:haiku", "--player", "codex:gpt-5")).toContain("Give start the part to try");
        expect(await refused(...starting.map((word) => (word === "codex:gpt-5" ? "antigravity:gemini-4" : word)))).toContain("Antigravity cannot play the party");
        expect(await refused(...starting.map((word) => (word === "codex:gpt-5" ? "codex gpt-5" : word)))).toContain("Give player as app:model");
        expect(await refused(...starting.map((word) => (word === "codex:gpt-5" ? 'codex:gpt"5' : word)))).toContain("Give player as app:model");
        ready = false;
        expect(await refused(...starting)).toContain("Codex cannot play the party on this computer now");
        ready = true;

        await ok("write", "Inizio", "--set", "start=[[Lago]]");
        expect(await refused(...starting)).toContain("The export waits for a place page for Lago");
        expect(started).toEqual([]);
        expect(existsSync(join(folder, ".trials"))).toBe(false);
        expect(readdirSync(trials).filter((name) => name.endsWith(".zip"))).toEqual([]);
    });

    it("keeps the trials out of the adventure's export and of its repository", async () => {
        await ok(...starting);
        writeFileSync(join(folder, ".trials", "1", "transcript.md"), "## Turn 0 · Master\n\nNotte.\n");
        await ok("package", "export");
        const read = readAdventureZip(readFileSync(join(folder, "exports", "Il mulino.adventure.zip")), "Il mulino.adventure.zip");
        expect(JSON.stringify(read)).not.toContain(".trials");
        expect(readFileSync(join(folder, ".trials", ".gitignore"), "utf8")).toBe("*\n");
    });

    it("status, stop and report follow the trial: running, asked to stop, ended, with its dialogue and log and how to report it", async () => {
        expect(await ok("trial", "status")).toContain("No trial of this adventure yet");
        expect(await refused("trial", "report")).toContain("No trial of this adventure was played yet");
        await ok(...starting);
        expect(await ok("trial", "status")).toContain('Trial 1, "la notte al mulino" from [[Mulino]], Claude Code with haiku (low) as master and Codex with gpt-5 as the player: it runs, turn 0 of 15.');
        expect(await refused("trial", "report")).toContain("Trial 1 is still played, at turn 0 of 15");
        expect(await ok("trial", "stop")).toContain("Trial 1 stops once the master's turn under way ends");
        expect(existsSync(join(folder, ".trials", "1", "stop"))).toBe(true);

        const trial = lastTrial(folder);
        writeFileSync(join(trial?.folder ?? "", "state.yaml"), stringify({ ...trial?.state, phase: "done", end: "closed", turn: 6, ended: "2026-10-02T11:00:00.000Z" }));
        expect(await ok("trial", "status")).toContain("the master closed the part at the player's turn 6 of 15.");
        const report = await ok("trial", "report");
        expect(report).toContain(
            'Trial 1, "la notte al mulino" from [[Mulino]], Claude Code with haiku (low) as master and Codex with gpt-5 as the player: the master closed the part at the player\'s turn 6 of 15.',
        );
        expect(report).toContain("Up to six findings, the one that would hurt another table most first");
        expect(report).toContain("The trial has no dialogue: it ended before the master's first narration.");
        expect(report).toContain("- No log of the copy was kept.");
        expect(report).toContain(`The campaign itself stays in ${trial?.state.copy} until the next trial.`);
        expect(report).not.toContain("transcript.md");
        expect(await refused("trial", "report", "--turn", "1")).toContain("Trial 1 has no dialogue");
        expect(await refused("trial", "stop")).toContain("Trial 1 already ended");
    });

    it("lists an app signed out on this computer as neither master nor player, and refuses it as master", async () => {
        codexAccount = "out";
        const models = await ok("trial", "models");
        expect(models).toContain("- Codex: not signed in on this computer: the author signs in from Codex itself or from RPG Engine's launcher, then ask models again.");
        expect(models).not.toMatch(/codex:/);

        const asMaster = await refused(...starting.map((word) => (word === "claudeCode:haiku" ? "codex:gpt-5" : word === "codex:gpt-5" ? "claudeCode:haiku" : word)));
        expect(asMaster).toContain("Codex cannot be the trial's master on this computer now: it is not signed in.");
        const given = trialCommand.input.parse({ action: "start", at: "Mulino", part: "la notte", master: "codex:gpt-5", player: "claudeCode:haiku" });
        await expect(trialCommand.run(given, context)).rejects.toMatchObject({ code: "trial-master-not-ready", values: { app: "Codex" } });
        expect(started).toEqual([]);
    });

    it("stop marks stopped at once a trial whose process is gone", async () => {
        await ok(...starting);
        const trial = lastTrial(folder);
        // Another program's number, in a file from before the computer started: its process is gone (T-686).
        const file = join(trial?.folder ?? "", "state.yaml");
        const before = new Date(Date.now() - uptime() * 1000 - 5 * 60_000);
        writeFileSync(file, stringify({ ...trial?.state, pid: process.ppid, turn: 3 }));
        const isAlive = (): boolean => trialAlive({ folder: trial?.folder ?? "", state: readTrial(trial?.folder ?? "") as TrialState });
        expect(isAlive()).toBe(true);
        utimesSync(file, before, before);
        expect(isAlive()).toBe(false);
        writeFileSync(file, stringify({ ...trial?.state, pid: 2 ** 30, turn: 3 }));
        expect(await ok("trial", "stop")).toContain("Trial 1 was no longer played: its process was gone");
        expect(readTrial(trial?.folder ?? "")).toMatchObject({ phase: "done", end: "stopped", turn: 3 });
    });

    it("starts nothing from inside a run of the engine's own helper", () => {
        expect(trialRunner({ RPG_HELPER: "1" }).start(join(folder, ".trials", "1"))).toEqual({ failed: "this is a run of RPG Engine's own helper, which starts no trial" });
    });
});

describe("trial report", () => {
    /** A trial whose player's turns ran out, with that dialogue and that log of its copy, a broken line last; its folder. */
    async function ended(transcript: string, log: object[]): Promise<string>
    {
        await ok(...starting);
        const trial = lastTrial(folder);
        const done = trial?.folder ?? "";
        writeFileSync(join(done, "state.yaml"), stringify({ ...trial?.state, phase: "done", end: "turns", turn: 15, ended: "2026-10-02T11:00:00.000Z" }));
        writeFileSync(join(done, "transcript.md"), transcript);
        writeFileSync(join(done, "log.jsonl"), `${log.map((line) => JSON.stringify(line)).join("\n")}\n{"broken\n`);
        return done;
    }

    const entry = (type: string, data: object, more: object = {}): object => ({ id: type, at: "2026-10-02T10:00:00Z", type, by: "master", visibility: "public", data, ...more });
    const turnOf = (number: number, size: number): string => `## Turn ${number} · Player\n\nBruna: "${"a".repeat(size)}"\n\n## Turn ${number} · Master\n\nLa notte ${number}.\n\n`;

    it("gives how it ended, how to report it, what the engine did once the master took the copy, the party made and the hidden too, and the dialogue, with the files last", async () => {
        const done = await ended('## Turn 0 · Master\n\nIl mulino tace.\n\n## Turn 1 · Player\n\nBruna: "Busso."\n\n## Turn 1 · Master\n\nNessuno apre.\n\n', [
            entry("campaign-created", { name: "Il mulino" }),
            entry("config-changed", { setting: "mentor", value: "off" }),
            entry("page-created", { page: "Bruna", type: "character" }),
            entry("mode-changed", { from: "setup", to: "play" }),
            entry("roll", { notation: "1d20+4", total: 6, result: "1d20+4 = 6 [2] + 4", why: "Percezione: sentire la ruota", check: "Percezione", who: "Bruna", dice: [{ sides: 20, value: 2 }] }, {
                by: "player",
                date: "day 1, 22:00",
            }),
            entry("page-updated", { page: "Mugnaio", set: { hp: 4, "hit-dice-d10": 1 }, text: "Mente\nsul\tsacco.", knows: ["[[Bruna]]", "[[Mulino]]"], from: null }, { visibility: "hidden" }),
            entry("counter-changed", { page: "La piena", before: "0/6", after: "1/6", by: 1, why: "x".repeat(400) }),
        ]);
        const report = await ok("trial", "report");
        expect(report).toMatch(/^Trial 1, "la notte al mulino" from \[\[Mulino\]\], Claude Code with haiku \(low\) as master and Codex with gpt-5 as the player: the player's 15 turns ran out/);
        expect(report).toContain("Up to six findings");
        expect(report).toContain("- day 1, 22:00 · player · roll: Bruna; Percezione: sentire la ruota; 1d20+4 = 6 [2] + 4\n");
        expect(report).toContain("- master · page-updated, hidden: page Mugnaio; set hp 4, hit-dice-d10 1; text Mente sul sacco.; knows [[Bruna]], [[Mulino]]\n");
        expect(report).toContain("- master · mode-changed: from setup; to play\n");
        const counter = report.split("\n").find((line) => line.includes("counter-changed")) ?? "";
        expect([...counter].length).toBe(200);
        expect(counter.endsWith("…")).toBe(true);
        expect(report).not.toContain("campaign-created");
        expect(report).not.toContain("mentor");
        expect(report).toContain("- master · page-created: page Bruna; type character\n");
        expect(report).toContain('## Turn 0 · Master\n\nIl mulino tace.\n\n## Turn 1 · Player\n\nBruna: "Busso."\n\n## Turn 1 · Master\n\nNessuno apre.');
        expect(report.indexOf("Up to six findings")).toBeLessThan(report.indexOf("roll: Bruna"));
        expect(report.indexOf("roll: Bruna")).toBeLessThan(report.indexOf("## Turn 0"));
        expect(report.trimEnd().split("\n").at(-1)).toBe(
            `For an app that reads files: the dialogue in ${join(done, "transcript.md")}; the log of the campaign it was played in, a JSON line for each thing the engine did, in ${join(done, "log.jsonl")}. The campaign itself stays in ${
                lastTrial(folder)?.state.copy
            } until the next trial.`,
        );
        expect(report).not.toContain("The dialogue goes on");
        expect(await refused("trial", "report", "--turn", "2")).toContain("The dialogue of trial 1 goes from turn 0 to 1: give turn one of those.");
    });

    it("gives a long dialogue in answers under the cap, cut between turns, each next one from the turn given", async () => {
        const turns = Array.from({ length: 16 }, (_, number) => turnOf(number, 2500)).join("");
        await ended(turns, [entry("mode-changed", { from: "setup", to: "play" })]);
        const pages = [await ok("trial", "report")];

        for (let next = /The dialogue goes on: trial report, turn (\d+)\.\s*$/.exec(pages[0]); next !== null; next = /The dialogue goes on: trial report, turn (\d+)\.\s*$/.exec(pages.at(-1) ?? "")) {
            pages.push(await ok("trial", "report", "--turn", next[1]));
            expect(pages.length).toBeLessThan(10);
        }

        expect(pages.length).toBeGreaterThan(1);
        expect(pages.every((page) => page.length <= 24_000)).toBe(true);
        expect(pages.slice(1).some((page) => page.includes("Up to six findings") || page.includes("mode-changed"))).toBe(false);
        const heads = pages.join("\n").match(/^## Turn \d+ · Master$/gm) ?? [];
        expect(heads).toEqual(Array.from({ length: 16 }, (_, number) => `## Turn ${number} · Master`));
        expect(pages.at(-1)).toContain("For an app that reads files:");
        expect(pages.slice(0, -1).some((page) => page.includes("For an app that reads files:"))).toBe(false);
    });

    it("gives whole a turn longer than one answer, then where the dialogue goes on", async () => {
        await ended(`${turnOf(0, 100)}${turnOf(1, 30_000)}${turnOf(2, 100)}`, []);
        const first = await ok("trial", "report");
        expect(first).toContain("- The master did nothing in the copy.");
        expect(first.trimEnd()).toMatch(/## Turn 0 · Master\n\nLa notte 0\.\n\nThe dialogue goes on: trial report, turn 1\.$/);
        const long = await ok("trial", "report", "--turn", "1");
        expect(long).toContain(`Bruna: "${"a".repeat(30_000)}"`);
        expect(long).not.toContain("## Turn 0");
        expect(long.trimEnd()).toMatch(/La notte 1\.\n\nThe dialogue goes on: trial report, turn 2\.$/);
        expect((await ok("trial", "report", "--turn", "2")).trimEnd()).toMatch(/La notte 2\.\n\nFor an app that reads files: .* until the next trial\.$/s);
    });
});

describe("a trial played at its copy's table", () => {
    /** A chat with the master the test drives: each message answered by its number, the part's scene closed in the copy at the third. */
    interface FakeMaster extends MasterChat
    {
        sent: string[];
        closed: boolean;
        gently?: boolean;
    }

    function withMaster(copy: string, masters: FakeMaster[]): { open: () => MasterChat; driver: (host: string) => MasterDriver | undefined; environment: NodeJS.ProcessEnv; newToken: () => string; }
    {
        let tokens = 0;
        const driver: MasterDriver = {
            open: () => {
                throw new Error("The test opens through its own open.");
            },
            missing: () => undefined,
            program: () => ({ command: "claude-program", args: [] }),
            environment: (given) => given,
            models: () => Promise.resolve([]),
            model: "haiku",
            efforts: ["low"],
        };
        return {
            open: () => {
                let listener: ((event: MasterEvent) => void) | undefined;
                const fake: FakeMaster = {
                    sent: [],
                    closed: false,
                    send: (text) => {
                        fake.sent.push(text);
                        const number = fake.sent.length;
                        setTimeout(() => {
                            if (number === 3) {
                                const line = { id: "closed1", at: "2026-10-02T10:00:00Z", type: "scene-closed", by: "master", visibility: "public", data: {} };
                                appendFileSync(join(copy, "log.jsonl"), `${JSON.stringify(line)}\n`);
                            }

                            listener?.({ type: "text", block: 0, text: `The master's words ${number}.` });
                            listener?.({ type: "turnEnd", reason: "done" });
                        }, 20);
                        return true;
                    },
                    onEvent: (given) => (listener = given),
                    interrupt: () => listener?.({ type: "turnEnd", reason: "interrupted" }),
                    close: (gently) => {
                        fake.closed = true;
                        fake.gently = gently === true;
                    },
                };
                masters.push(fake);
                return fake;
            },
            driver: (host) => (host === "claudeCode" ? driver : undefined),
            environment: {},
            newToken: () => `token-${++tokens}`,
        };
    }

    it("opens the master's chat in the copy, sends the opening unseen, plays the player's turns and ends once the master closed the part's scene", async () => {
        await ok(...starting);
        const trial = lastTrial(folder);
        const copy = trial?.state.copy ?? "";
        const masters: FakeMaster[] = [];
        const briefs: string[] = [];
        const home = makeTempFolder();
        const ended = await runTrial(trial?.folder ?? "", {
            home,
            table: {
                served: () => {
                    const session = new SessionStore({ systemFolders: testSystemFolders });
                    return Promise.resolve({ context: { ...testContext(copy), files: session, chat: { calls: 0 } }, session });
                },
                dashboard: { ports: [0], page: pageFolder },
                chatFolders: () => undefined,
                master: withMaster(copy, masters),
            },
            player: () => ({
                write: (brief) => {
                    briefs.push(brief);
                    return Promise.resolve(`Bruna: "Turn ${briefs.length}."`);
                },
            }),
            context: testContext(copy),
            every: 10,
            modelsWait: 50,
            now: () => new Date("2026-10-02T12:00:00Z"),
        });

        expect(ended).toMatchObject({ phase: "done", end: "closed", turn: 2, ended: "2026-10-02T12:00:00.000Z" });
        expect(readTrial(trial?.folder ?? "")).toEqual(ended);
        expect(masters.length).toBe(1);
        expect(masters[0].sent[0]).toContain("This campaign is a trial of the adventure installed in it");
        expect(masters[0].sent.slice(1)).toEqual(['Bruna: "Turn 1."', 'Bruna: "Turn 2."']);
        expect(masters[0].closed).toBe(true);
        expect(briefs[0]).toContain("You play in Italian.");
        expect(briefs[0]).toContain("Master: The master's words 1.");
        expect(briefs[0]).toContain("The adventure is written for a party of 3, levels 2 to 3.");

        const transcript = readFileSync(join(trial?.folder ?? "", "transcript.md"), "utf8");
        expect(transcript).toContain("## Turn 0 · Master\n\nThe master's words 1.");
        expect(transcript).toContain("## Turn 2 · Master\n\nThe master's words 3.");
        expect(readFileSync(join(trial?.folder ?? "", "log.jsonl"), "utf8")).toContain('"scene-closed"');
    });

    it("ends failed with the table's words where the master's app cannot open", async () => {
        await ok(...starting.map((word) => (word === "claudeCode:haiku" ? "codex:gpt-5" : word)));
        const trial = lastTrial(folder);
        const copy = trial?.state.copy ?? "";
        const ended = await runTrial(trial?.folder ?? "", {
            home: makeTempFolder(),
            table: {
                served: () => {
                    const session = new SessionStore({ systemFolders: testSystemFolders });
                    return Promise.resolve({ context: { ...testContext(copy), files: session, chat: { calls: 0 } }, session });
                },
                dashboard: { ports: [0], page: pageFolder },
                chatFolders: () => undefined,
                master: withMaster(copy, []),
            },
            player: () => ({ write: () => Promise.resolve("Avanti.") }),
            context: testContext(copy),
            every: 10,
            modelsWait: 50,
        });
        expect(ended).toMatchObject({ phase: "done", end: "failed", turn: 0 });
        expect(ended?.why).toMatch(/^the master's chat did not open: /);
        // With its code, for the author's page to say it in its language.
        expect(ended?.code).toBeTypeOf("string");
    });
});

/** The tools a chat lists in the context's folder. */
async function toolNames(given: Context): Promise<string[]>
{
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createMcpServer(given, tableChat).connect(serverTransport);
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientTransport);
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    await client.close();
    return names;
}
