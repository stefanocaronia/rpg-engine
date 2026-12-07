// The trials of an adventure being written (D-628, D-638): the trial command, its copy and its refusals, and a trial played at the copy's table by a master
// and a player the test drives. No program of an AI app starts, nor the engine apart: the trials' runner is the test's own.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { appendFileSync, existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { stringify } from "yaml";
import { readAdventureZip } from "../src/adventures/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context, TrialRunner } from "../src/core/context.ts";
import { hosts } from "../src/core/hosts.ts";
import { SessionStore } from "../src/core/session-store.ts";
import type { MasterChat, MasterDriver, MasterEvent } from "../src/master/index.ts";
import { createMcpServer } from "../src/server/mcp.ts";
import { trialRunner } from "../src/server/trial/index.ts";
import { runTrial } from "../src/server/trial/run.ts";
import { lastTrial, readTrial, type TrialState } from "../src/trial/index.ts";
import { pageFolder } from "./i18n/phrases.ts";
import { makeTempFolder, readLogFile, testContext, testSystemFolders } from "./support.ts";

let folder: string;
let trials: string;
let context: Context;
let started: string[];
let ready: boolean;
let pid: number;

beforeEach(async () => {
    folder = makeTempFolder();
    trials = makeTempFolder();
    started = [];
    ready = true;
    pid = process.pid;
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
                { host: "claudeCode", models: [{ id: "haiku", name: "Haiku", efforts: ["low", "high"], advised: true }] },
                { host: "codex", models: [] },
                { host: "antigravity", models: [{ id: "gemini-4", name: "Gemini 4", efforts: [] }] },
                { host: "openCode", models: [{ id: "opencode/free-one", name: "Free", efforts: [] }, { id: "anthropic/opus", name: "Opus", efforts: [], metered: true }] },
            ]),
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
        expect(models).toContain("- OpenCode, as master or player: openCode:opencode/free-one; and 1 more paid by each answer on the author's key.");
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
        expect(report).toContain(`Its dialogue, the master's and the player's by turn, with the questions, the table's lines and the tools the master used: ${join(trial?.folder ?? "", "transcript.md")}.`);
        expect(report).toContain(join(trial?.folder ?? "", "log.jsonl"));
        expect(report).toContain("Up to six findings, the one that would hurt another table most first");
        expect(await refused("trial", "stop")).toContain("Trial 1 already ended");
    });

    it("stop marks stopped at once a trial whose process is gone", async () => {
        await ok(...starting);
        const trial = lastTrial(folder);
        writeFileSync(join(trial?.folder ?? "", "state.yaml"), stringify({ ...trial?.state, pid: 2 ** 30, turn: 3 }));
        expect(await ok("trial", "stop")).toContain("Trial 1 was no longer played: its process was gone");
        expect(readTrial(trial?.folder ?? "")).toMatchObject({ phase: "done", end: "stopped", turn: 3 });
    });

    it("starts nothing from inside a run of the engine's own helper", () => {
        expect(trialRunner({ RPG_HELPER: "1" }).start(join(folder, ".trials", "1"))).toEqual({ failed: "this is a run of RPG Engine's own helper, which starts no trial" });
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
    });
});

/** The tools a chat lists in the context's folder. */
async function toolNames(given: Context): Promise<string[]>
{
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createMcpServer(given).connect(serverTransport);
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientTransport);
    const names = (await client.listTools()).tools.map((tool) => tool.name);
    await client.close();
    return names;
}
