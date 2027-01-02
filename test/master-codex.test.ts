import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { codex } from "../src/master/codex/index.ts";
import type { MasterChat, MasterEvent, MasterOptions } from "../src/master/index.ts";
import { checklist, type Scenario } from "./master/checklist.ts";
import { deltaTexts, fakeCodex, type FakeCodexOptions, isThreadRequest, isTurnStart, threadOfFlow, turnWords } from "./master/fake-codex.ts";
import { type FakeHost, type FlowEntry, listen, loadFlow, manualClock, ticksUntil, turnEnds } from "./master/fake-host.ts";
import { makeTempFolder } from "./support.ts";

type Message = Record<string, unknown>;

const folder = "/campaigns/test";
const model = "gpt-6-luna";
const thread = "thr_1";
// The kinds of tools the table allows.
const tableKinds: MasterOptions["allowed"] = ["rpg", "web", "fetch", "agent", "image"];
// What of the player's own Codex settings the table leaves out, each key checked on codex-cli 0.172.0 (T-531): as written here, a change shows in the test.
const playersOwnSettings = [
    "-c",
    "features.apps=false",
    "-c",
    "features.plugins=false",
    "-c",
    "skills.include_instructions=false",
    "-c",
    "skills.bundled.enabled=false",
    "-c",
    "features.skill_search=false",
    "-c",
    'personality="pragmatic"',
    "-c",
    "notify=[]",
    "-c",
    'developer_instructions=""',
    "-c",
    "features.memories=false",
    "-c",
    'history.persistence="none"',
];
// The flows of codex-cli 0.171.0 (24 Nov): a new chat of two turns that runs rpg's commands without asking, as the campaign's configuration lets them.
// Codex asked no approval and took no thread up in those runs: the refused flow is the first turn with each command asking its approval as an MCP form of
// the shape guessed, and the resumed one the same turn on thread/resume.
const recorded: Record<Scenario, string> = { prose: "new", refused: "refused", interrupt: "new", resumed: "resumed" };

checklist({
    host: "Codex",
    open: (scenario) => {
        const flow = loadFlow(`codex/${recorded[scenario]}`);
        const session = scenario === "resumed" ? threadOfFlow(flow) : undefined;
        const { chat, host } = open(flow, { allowed: scenario === "refused" ? ["read"] : ["rpg", "read"], ...(session === undefined ? {} : { session }) });
        return { chat, host, turns: turnWords(flow), texts: deltaTexts(flow), ...(session === undefined ? {} : { session }), interruptTurn: 1 };
    },
    isModelRequest: isThreadRequest,
    isPlayerWords: isTurnStart,
});

describe("the master in Codex", () => {
    describe("its program", () => {
        it("starts as codex app-server after its own arguments, in the campaign's folder trusted for this process alone", () => {
            const host = fakeCodex([]);
            codex.open({ ...options(host), environment: { HOME: "/home/player" } });
            expect(host.started?.command).toBe("codex-program");
            expect(host.started?.args).toEqual([
                "--first",
                "app-server",
                "-c",
                `projects.${folder}.trust_level="trusted"`,
                "-c",
                "check_for_update_on_startup=false",
                ...playersOwnSettings,
                "-c",
                "features.shell_tool=false",
                "-c",
                "include_permissions_instructions=false",
                "-c",
                "features.view_image=false",
                "-c",
                "features.image_generation=false",
                "-c",
                "agents.enabled=false",
            ]);
            expect(host.started?.options.cwd).toBe(folder);
            expect(host.started?.options.env).toEqual({ HOME: "/home/player" });
        });

        it("trusts a folder with a dot, which a key of -c cannot hold, in the value: a table of projects holding it alone, in TOML's quotes", () => {
            const host = fakeCodex([]);
            codex.open({ ...options(host), folder: 'C:\\Users\\mario.rossi\\"x"' });
            expect(host.started?.args).toEqual([
                "--first",
                "app-server",
                "-c",
                'projects={"C:\\\\Users\\\\mario.rossi\\\\\\"x\\""={trust_level="trusted"}}',
                "-c",
                "check_for_update_on_startup=false",
                ...playersOwnSettings,
                "-c",
                "features.shell_tool=false",
                "-c",
                "include_permissions_instructions=false",
                "-c",
                "features.view_image=false",
                "-c",
                "features.image_generation=false",
                "-c",
                "agents.enabled=false",
            ]);
        });

        it("keeps its shell, its look at a picture, its drawing and its subagents only where the kinds allowed hold them: at the table, which allows its subagents, neither of the others", () => {
            const started = (allowed: MasterOptions["allowed"]): string[] => {
                const host = fakeCodex([]);
                codex.open({ ...options(host), allowed });
                return (host.started?.args ?? []).filter((arg) => /^(features\.shell_tool|features\.view_image|features\.image_generation|agents\.enabled)/.test(arg));
            };

            expect(started(tableKinds)).toEqual(["features.shell_tool=false", "features.view_image=false"]);
            expect(started([])).toEqual(["features.shell_tool=false", "features.view_image=false", "features.image_generation=false", "agents.enabled=false"]);
            expect(started(["rpg", "shell"])).toEqual(["features.view_image=false", "features.image_generation=false", "agents.enabled=false"]);
            expect(started(["rpg", "read"])).toEqual(["features.shell_tool=false", "features.image_generation=false", "agents.enabled=false"]);
            expect(started(["rpg"])).toEqual(["features.shell_tool=false", "features.view_image=false", "features.image_generation=false", "agents.enabled=false"]);
        });

        it("leaves the player's own settings out whatever the kinds allowed, and the rules of their commands with the shell, which they would go with (T-531)", () => {
            const started = (allowed: MasterOptions["allowed"]): string[] => {
                const host = fakeCodex([]);
                codex.open({ ...options(host), allowed });
                return host.started?.args ?? [];
            };

            for (const allowed of [tableKinds, ["rpg", "shell"], ["rpg"]] as MasterOptions["allowed"][]) {
                expect(started(allowed).join(" ")).toContain(playersOwnSettings.join(" "));
            }

            expect(started(tableKinds)).toContain("include_permissions_instructions=false");
            expect(started(["rpg", "shell"])).not.toContain("include_permissions_instructions=false");
        });

        it("trusts the campaign's hooks it is given for this process alone, a table of their keys in TOML's quotes, and none where it is given none (T-532)", () => {
            const started = (trustedHooks?: Record<string, string>): string[] => {
                const host = fakeCodex([]);
                codex.open({ ...options(host), ...(trustedHooks === undefined ? {} : { trustedHooks }) });
                return host.started?.args ?? [];
            };

            const key = 'C:\\Campagne\\La "forra"\\.codex\\hooks.json:pre_tool_use:0:0';
            const args = started({ [key]: "sha256:abc", "/home/p/forra/.codex/hooks.json:pre_tool_use:0:0": "sha256:abc" });
            const trust = 'hooks.state={"C:\\\\Campagne\\\\La \\"forra\\"\\\\.codex\\\\hooks.json:pre_tool_use:0:0"={trusted_hash="sha256:abc"},'
                + '"/home/p/forra/.codex/hooks.json:pre_tool_use:0:0"={trusted_hash="sha256:abc"}}';
            expect(args.slice(args.indexOf(`projects.${folder}.trust_level="trusted"`) + 1, args.indexOf("check_for_update_on_startup=false"))).toEqual(["-c", trust, "-c"]);
            expect(started().some((arg) => arg.startsWith("hooks."))).toBe(false);
            expect(started({}).some((arg) => arg.startsWith("hooks."))).toBe(false);
        });

        it("begins the protocol as the table, reads its configuration and the account, then opens a thread with the model, the effort, its approvals, its sandbox and no web search", async () => {
            const { host, until } = play([...begin(), ...threadStart()], { effort: "low" });
            await until(() => host.written.length >= 5);
            expect(host.written.map((message) => message.method)).toEqual(["initialize", "initialized", "config/read", "account/read", "thread/start"]);
            expect(host.written[0].params).toMatchObject({ clientInfo: { name: "rpg-engine", title: "RPG Engine" }, capabilities: { experimentalApi: true } });
            expect(host.written[2].params).toEqual({ cwd: folder });
            expect(host.written[4].params).toEqual({ cwd: folder, model, approvalPolicy: "on-request", sandbox: "read-only", config: { model_reasoning_effort: "low", web_search: "disabled" } });
        });

        it("opens the thread with the point at which Codex summarizes it by itself, where the table gives one (D-618)", async () => {
            const { host, until } = play([...begin(), ...threadStart()], { compactAt: 200_000 });
            await until(() => host.written.some(isThreadRequest));
            expect((host.written.find(isThreadRequest)?.params as Message).config).toEqual({ web_search: "disabled", model_auto_compact_token_limit: 200_000 });
        });

        it("opens the thread with the player's own MCP servers turned off, rpg alone left on", async () => {
            const servers = { rpg: { command: "rpg" }, github: { command: "gh-mcp" }, "my.notes": { url: "http://localhost:9" } };
            const { host, until } = play([...begin(), ...threadStart()], {}, { servers });
            await until(() => host.written.some(isThreadRequest));
            expect((host.written.find(isThreadRequest)?.params as Message).config).toEqual({ web_search: "disabled", mcp_servers: { github: { enabled: false }, "my.notes": { enabled: false } } });
        });

        it("never writes in the chat's trace the environment of the player's own servers, which Codex says, nor the account's email and ids", async () => {
            const trace = join(makeTempFolder(), "trace.jsonl");
            const account = { account: { type: "chatgpt", email: "player@example.com", planType: "plus" }, userId: "user-secret", workspaceRouting: { chatgptAccountId: "account-secret" } };
            const servers = { rpg: { command: "rpg", args: ["mcp"] }, notes: { command: "notes-mcp", env: { NOTES_TOKEN: "token-secret" } } };
            const { host, until } = play([...begin(account), ...threadStart()], { trace }, { servers });
            await until(() => host.written.some(isThreadRequest));
            const traced = readFileSync(trace, "utf8");
            expect(traced).toContain("NOTES_TOKEN");
            expect(traced).toContain("planType");

            for (const secret of ["token-secret", "player@example.com", "user-secret", "account-secret"]) {
                expect(traced).not.toContain(secret);
            }
        });

        it("opens the thread all the same where Codex fails to say its configuration, or keeps silent 5 seconds, turning off no server, and the table's log says so", async () => {
            const logged: string[] = [];
            const log = (line: string): number => logged.push(line);
            const failed = play([...begin(), ...threadStart()], { log }, { failing: ["config/read"] });
            await failed.until(() => failed.host.written.some(isThreadRequest));
            expect((failed.host.written.find(isThreadRequest)?.params as Message).config).toEqual({ web_search: "disabled" });

            const clock = manualClock();
            const silent = play([...begin(), ...threadStart()], { later: clock.later, log }, { ignore: ["config/read"], servers: { github: {} } });
            await silent.until(() => silent.host.written.some((message) => message.method === "config/read"));
            clock.advance(4999);
            expect(silent.host.written.map((message) => message.method)).toEqual(["initialize", "initialized", "config/read"]);
            clock.advance(1);
            await silent.until(() => silent.host.written.some(isThreadRequest));
            expect((silent.host.written.find(isThreadRequest)?.params as Message).config).toEqual({ web_search: "disabled" });
            expect(logged).toEqual([
                "Codex did not say its configuration (config/read failed): the chat opens with the player's own MCP servers on.",
                "Codex did not say its configuration within 5 seconds: the chat opens with the player's own MCP servers on.",
            ]);
        });
    });

    describe("the model and the effort", () => {
        it("are confirmed by the thread before the player's words, which carry them again", async () => {
            const { chat, host, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", delta("Fine"))], { effort: "low" });
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(host.written.find(isTurnStart)?.params).toEqual({ threadId: thread, input: [{ type: "text", text: "Hello", text_elements: [] }], model, effort: "low" });
            expect(events).toEqual([{ type: "session", session: thread, model }, { type: "text", block: 0, text: "Fine" }, { type: "turnEnd", reason: "done" }]);
            expect(host.problems).toEqual([]);
        });

        it("are set again on the thread taken up, as Codex goes back to the account's own", async () => {
            const { chat, host, events, until } = play([...begin(), ...threadStart(), ...turn("Again", delta("Back"))], { session: thread, effort: "high" });
            chat.send("Again");
            await until(() => turnEnds(events).length === 1);
            expect(host.written.find(isThreadRequest)).toMatchObject({
                method: "thread/resume",
                params: { threadId: thread, cwd: folder, model, config: { model_reasoning_effort: "high" }, excludeTurns: true },
            });
            expect(events[0]).toEqual({ type: "session", session: thread, model });
            expect(host.problems).toEqual([]);
        });

        it("ends the chat, writing none of the player's words, when the thread runs another model or effort than those asked", async () => {
            for (
                const [fake, failure] of [
                    [{ models: { [model]: "gpt-6.1-sol" } }, { why: `the host was asked for the model ${model} and runs gpt-6.1-sol`, code: "model-other", values: { asked: model, model: "gpt-6.1-sol" } }],
                    [{ efforts: { low: "high" } }, { why: "the host was asked for the effort low and runs high", code: "effort-other", values: { asked: "low", effort: "high" } }],
                ] as [FakeCodexOptions, object][]
            ) {
                for (const session of [undefined, "thr_old"]) {
                    const { chat, host, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", delta("leaked"))], { effort: "low", ...(session === undefined ? {} : { session }) }, fake);
                    chat.send("Hello");
                    await until(() => events.some((event) => event.type === "ended"));
                    expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
                    expect(host.written.some(isTurnStart)).toBe(false);
                    expect(host.inputClosed).toBe(true);
                    expect(host.stopped).toBe(false);
                }
            }
        });

        it("ends the chat with the sign-in's code, saying to sign in from the page, when Codex is not signed in", async () => {
            const flow = begin({ account: null, requiresOpenaiAuth: true });
            const { chat, events, until } = play(flow);
            chat.send("Hello");
            await until(() => events.some((event) => event.type === "ended"));
            // The sign-in's code keeps its meaning, and names the app in a value.
            const failure = { why: "Codex is not signed in on this computer: sign in here, then open the chat", code: "signin", values: { host: "Codex" } };
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            expect(failure.why).not.toMatch(/terminal/);
        });

        it("ends the chat with Codex's words when it opens no thread", async () => {
            const { events, until } = play(begin(), {}, { failing: ["thread/start"] });
            await until(() => events.some((event) => event.type === "ended"));
            expect(events).toEqual([{ type: "ended", why: "the host did not open the chat: thread/start failed", code: "chat-not-opened", values: { why: "thread/start failed" } }]);
        });

        it("says with a code and Codex's words as its value why the protocol does not begin, a chat is not taken up, the player's words are not taken", async () => {
            const noProtocol = play(begin(), {}, { failing: ["initialize"] });
            await noProtocol.until(() => noProtocol.events.some((event) => event.type === "ended"));
            expect(noProtocol.events).toEqual([{ type: "ended", why: "the host did not begin the protocol: initialize failed", code: "no-protocol", values: { why: "initialize failed" } }]);

            const notResumed = play(begin(), { session: "thr_old" }, { failing: ["thread/resume"] });
            await notResumed.until(() => notResumed.events.some((event) => event.type === "ended"));
            expect(notResumed.events).toEqual([{ type: "ended", why: "the host did not take the chat up again: thread/resume failed", code: "chat-not-resumed", values: { why: "thread/resume failed" } }]);

            const notTaken = play([...begin(), ...threadStart()], {}, { failing: ["turn/start"] });
            notTaken.chat.send("Hello");
            await notTaken.until(() => turnEnds(notTaken.events).length === 1);
            expect(turnEnds(notTaken.events)).toEqual([{ type: "turnEnd", reason: "failed", why: "the host did not take the player's words: turn/start failed", code: "words-not-taken", values: { why: "turn/start failed" } }]);
        });

        it("fails the turn whose effort Codex changes, and one it ends with a status and no words, each with its code", async () => {
            const changed = notice("thread/settings/updated", { threadSettings: { model, effort: "high" } });
            const switched = play([...begin(), ...threadStart(), ...turn("Hello", changed)], { effort: "low" });
            switched.chat.send("Hello");
            await switched.until(() => turnEnds(switched.events).length === 1);
            expect(turnEnds(switched.events)).toEqual([{ type: "turnEnd", reason: "failed", why: "the host runs the effort high instead of low", code: "effort-switched", values: { effort: "high", asked: "low" } }]);

            const stopped = play([...begin(), ...threadStart(), ...turn("Hello", { status: "failed", error: null })]);
            stopped.chat.send("Hello");
            await stopped.until(() => turnEnds(stopped.events).length === 1);
            expect(turnEnds(stopped.events)).toEqual([{ type: "turnEnd", reason: "failed", why: "the host ended the turn: failed", code: "turn-stopped", values: { why: "failed" } }]);
        });

        it("ends the chat when Codex is not ready within 60 seconds", async () => {
            const clock = manualClock();
            const { chat, host, events, until } = play(begin(), { later: clock.later }, { ignore: ["thread/start"] });
            chat.send("Hello");
            await until(() => host.written.some(isThreadRequest));
            clock.advance(59_999);
            expect(events).toEqual([]);
            clock.advance(1);
            const failure = { why: `the host was not ready to play with the model ${model} within 60 seconds`, code: "not-ready", values: { model, seconds: "60" } };
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            // Its input closed, it has ten seconds to end by itself before it is stopped.
            expect(host.inputClosed).toBe(true);
            clock.advance(9999);
            expect(host.stopped).toBe(false);
            clock.advance(1);
            expect(host.stopped).toBe(true);
        });

        it("fails the turn whose model Codex changes, and asks it to stop", async () => {
            const changed = notice("thread/settings/updated", { threadSettings: { model: "gpt-6.1-sol", effort: "low" } });
            const { chat, host, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", delta("Fine"), changed, delta("leaked"))]);
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "failed", why: `the host runs the model gpt-6.1-sol instead of ${model}`, code: "model-switched", values: { model: "gpt-6.1-sol", asked: model } }]);
            expect(events.filter((event) => event.type === "text").map((event) => event.type === "text" && event.text)).toEqual(["Fine"]);
            expect(host.written.filter((message) => message.method === "turn/interrupt")).toMatchObject([{ params: { threadId: thread, turnId: "turn_1" } }]);
        });
    });

    describe("the master's prose and tools", () => {
        it("tells the tokens of the thread's context from its last request, never the thread's total, and no 0 after a summary (D-618)", async () => {
            const usage = (last: number): FlowEntry =>
                notice("thread/tokenUsage/updated", {
                    turnId: "turn_1",
                    tokenUsage: { total: { inputTokens: 900_000, totalTokens: 950_000 }, last: { inputTokens: last, cachedInputTokens: 0, totalTokens: last + 10 }, modelContextWindow: 258_400 },
                });
            const { chat, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", usage(48_000), item("completed", { type: "contextCompaction", id: "c1" }), usage(0), usage(21_000))]);
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(events.filter((event) => event.type === "context")).toEqual([{ type: "context", used: 48_000 }, { type: "context", used: 21_000 }]);
            // The model's window, as Codex says it with each request (D-646).
            expect(events.filter((event) => event.type === "window").map((event) => event.type === "window" && event.tokens)).toEqual([258_400, 258_400, 258_400]);
        });

        it("tells the rpg commands by their own names, started and done, and nothing of Codex's warnings", async () => {
            const flow = loadFlow("codex/new");
            const { chat, events, until } = play(flow, { allowed: ["rpg"] });
            chat.send(turnWords(flow)[0]);
            await until(() => turnEnds(events).length === 1);
            expect(events.filter((event) => event.type === "tool")).toEqual([
                { type: "tool", id: "exec-00000000-0000-0000-0000-000000000004", name: "instructions", kind: "rpg", state: "started" },
                { type: "tool", id: "exec-00000000-0000-0000-0000-000000000004", name: "instructions", kind: "rpg", state: "done" },
                { type: "tool", id: "exec-00000000-0000-0000-0000-000000000005", name: "status", kind: "rpg", state: "started" },
                { type: "tool", id: "exec-00000000-0000-0000-0000-000000000005", name: "status", kind: "rpg", state: "done" },
            ]);
            expect(events.filter((event) => event.type === "text").every((event) => event.type === "text" && !event.text.includes("deprecated"))).toBe(true);
        });

        it("tells the action a command of the game is called with, a word alone, never its other arguments (T-401)", async () => {
            const call = (id: string, more: Record<string, unknown>): FlowEntry[] => [
                item("started", { type: "mcpToolCall", id, server: "rpg", tool: "scene", status: "inProgress", ...more }),
                item("completed", { type: "mcpToolCall", id, server: "rpg", tool: "scene", status: "completed", ...more }),
            ];
            const flow = [
                ...begin(),
                ...threadStart(),
                ...turn("Hello", ...call("call_1", { arguments: { action: "open", title: "La cripta segreta" } }), ...call("call_2", { arguments: '{"Action":"close"}' }), ...call("call_3", { arguments: { action: "open the crypt" } })),
            ];
            const { chat, events, until } = play(flow);
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(events.filter((event) => event.type === "tool" && event.state === "started")).toEqual([
                { type: "tool", id: "call_1", name: "scene", kind: "rpg", action: "open", state: "started" },
                { type: "tool", id: "call_2", name: "scene", kind: "rpg", action: "close", state: "started" },
                { type: "tool", id: "call_3", name: "scene", kind: "rpg", state: "started" },
            ]);
        });

        it("numbers a new block for each message and after a tool, and tells a message's whole text where none came in pieces", async () => {
            const tool = [
                item("started", { type: "mcpToolCall", id: "call_1", server: "rpg", tool: "roll", status: "inProgress" }),
                item("completed", { type: "mcpToolCall", id: "call_1", server: "rpg", tool: "roll", status: "completed" }),
            ];
            const whole = [item("started", { type: "agentMessage", id: "m3", text: "" }), item("completed", { type: "agentMessage", id: "m3", text: "Four" })];
            const flow = [
                ...begin(),
                ...threadStart(),
                ...turn("Hello", delta("One", "m1"), delta(" more", "m1"), item("completed", { type: "agentMessage", id: "m1", text: "One more" }), delta("Two", "m2"), ...tool, delta("Three", "m2"), ...whole),
            ];
            const { chat, events, until } = play(flow);
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(events.filter((event) => event.type === "text")).toEqual([
                { type: "text", block: 0, text: "One" },
                { type: "text", block: 0, text: " more" },
                { type: "text", block: 1, text: "Two" },
                { type: "text", block: 2, text: "Three" },
                { type: "text", block: 3, text: "Four" },
            ]);
        });

        it("never tells the notes Codex marks as its commentary, in pieces or whole: only the master's answer (2026-11-28)", async () => {
            const note = (id: string, text: string) => [
                item("started", { type: "agentMessage", id, text: "", phase: "commentary" }),
                delta(text, id),
                item("completed", { type: "agentMessage", id, text, phase: "commentary" }),
            ];
            const flow = [
                ...begin(),
                ...threadStart(),
                ...turn(
                    "Hello",
                    ...note("n1", "I read the rules first, without telling the stakes."),
                    item("started", { type: "agentMessage", id: "n2", text: "", phase: "commentary" }),
                    item("completed", { type: "agentMessage", id: "n2", text: "The quest status shows the inn.", phase: "commentary" }),
                    item("started", { type: "agentMessage", id: "m1", text: "", phase: "final_answer" }),
                    delta("The door gives way.", "m1"),
                    item("completed", { type: "agentMessage", id: "m1", text: "The door gives way.", phase: "final_answer" }),
                ),
            ];
            const { chat, events, until } = play(flow);
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(events.filter((event) => event.type === "text")).toEqual([{ type: "text", block: 0, text: "The door gives way." }]);
        });

        it("fails a turn Codex fails, with its words", async () => {
            const { chat, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", { status: "failed", error: { message: "You've hit your usage limit." } })]);
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "failed", why: "You've hit your usage limit.", code: "host-said", values: { why: "You've hit your usage limit." } }]);
        });

        it("stops the turn, failed, where a tool the table does not allow ran without asking", async () => {
            const command = { type: "commandExecution", id: "cmd_1", command: "curl example.com", cwd: folder, commandActions: [{ type: "unknown", command: "curl example.com" }] };
            const flow = [...begin(), ...threadStart(), ...turn("Hello", item("started", { ...command, status: "inProgress" }), item("completed", { ...command, status: "completed" }), delta("leaked"))];
            const { chat, host, events, until } = play(flow, { allowed: ["rpg", "read"] });
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(events.filter((event) => event.type === "tool").map((event) => event.type === "tool" && [event.kind, event.state])).toEqual([["shell", "started"], ["shell", "done"]]);
            expect(turnEnds(events)).toEqual([
                { type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table does not let this chat use commandExecution", code: "tool-unasked", values: { tool: "commandExecution" } },
            ]);
            expect(host.written.some((message) => message.method === "turn/interrupt")).toBe(true);
            expect(events.some((event) => event.type === "text")).toBe(false);
        });

        it("names the path where a read outside the folder ran without asking", async () => {
            const command = { type: "commandExecution", id: "cmd_1", command: "cat /etc/passwd", cwd: folder, commandActions: [{ type: "read", command: "cat /etc/passwd", name: "passwd", path: "/etc/passwd" }] };
            const flow = [...begin(), ...threadStart(), ...turn("Hello", item("completed", { ...command, status: "completed" }))];
            const { chat, events, until } = play(flow, { allowed: ["rpg", "read"] });
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(turnEnds(events)).toEqual([
                {
                    type: "turnEnd",
                    reason: "failed",
                    why: "the host ran a tool without asking: commandExecution read /etc/passwd, and the table lets this chat read only the campaign's folder",
                    code: "read-outside",
                    values: { tool: "commandExecution", path: "/etc/passwd" },
                },
            ]);
        });

        it("lets a page of the web opened by its search go on at the table, which gives fetching; never where fetching is not given", async () => {
            const opened = async (allowed: MasterOptions["allowed"]): Promise<MasterEvent[]> => {
                const search = { type: "webSearch", id: "ws_1", query: "", action: { type: "openPage", url: "https://example.com" } };
                const flow = [...begin(), ...threadStart(), ...turn("Hello", item("started", search), item("completed", search))];
                const { chat, events, until } = play(flow, { allowed });
                chat.send("Hello");
                await until(() => turnEnds(events).length === 1);
                return turnEnds(events);
            };

            expect(await opened(tableKinds)).toEqual([{ type: "turnEnd", reason: "done" }]);
            expect(await opened(["rpg", "read", "web"])).toEqual([
                { type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table does not let this chat use webSearch", code: "tool-unasked", values: { tool: "webSearch" } },
            ]);
        });

        it("reads a picture Codex painted as failed only where it says its failure, whatever its status says", async () => {
            const painted = async (fields: Message): Promise<string[]> => {
                const picture = { type: "imageGeneration", id: "img_1", revisedPrompt: null, result: "", ...fields };
                const flow = [...begin(), ...threadStart(), ...turn("Hello", item("started", { ...picture, status: "generating" }), item("completed", picture))];
                const { chat, events, until } = play(flow, { allowed: ["rpg"] });
                chat.send("Hello");
                await until(() => turnEnds(events).length === 1);
                return events.flatMap((event) => (event.type === "tool" && event.state !== "started" ? [event.state] : event.type === "turnEnd" ? [event.reason] : []));
            };

            expect(await painted({ status: "generated", savedPath: "/home/player/.codex/images/a.png", failure: null })).toEqual(["done", "failed"]);
            expect(await painted({ status: "failed", failure: "the model refused" })).toEqual(["failed", "done"]);
        });

        it("reads a picture whose line is megabytes long, its whole image in it, and tells nothing of the image (recorded, its image grown back)", async () => {
            const flow = loadFlow("codex/picture-saved-outside").map((entry): FlowEntry => {
                const painted = entry.msg.method === "item/completed" && (entry.msg.params as { item: Message; }).item.type === "imageGeneration";
                const params = entry.msg.params as { item: Message; };
                return painted ? { ...entry, raw: JSON.stringify({ ...entry.msg, params: { ...params, item: { ...params.item, result: "iVBORw0KGgo".repeat(400_000) } } }) } : entry;
            });
            expect(flow.find((entry) => entry.raw !== undefined)?.raw?.length).toBeGreaterThan(4_000_000);
            const { chat, host, events, until } = play(flow, { effort: "low", allowed: tableKinds });

            for (const [index, words] of turnWords(flow).entries()) {
                await until(() => turnEnds(events).length === index);
                chat.send(words);
            }

            await until(() => turnEnds(events).length === 2);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }, { type: "turnEnd", reason: "done" }]);
            expect(events.filter((event) => event.type === "tool" && event.kind === "image")).toEqual([
                { type: "tool", id: "exec-964013f0-660c-4d08-a847-4b7f6072e75d", name: "imageGeneration", kind: "image", state: "started" },
                { type: "tool", id: "exec-964013f0-660c-4d08-a847-4b7f6072e75d", name: "imageGeneration", kind: "image", state: "done" },
            ]);
            expect(JSON.stringify(events)).not.toContain("iVBORw0KGgo");
            expect(host.problems).toEqual([]);
        });
    });

    describe("a subagent", () => {
        const voice = loadFlow("codex/voice-subagent");
        const child = "01a2148d-0899-7a51-8ebd-fd7ee186078c";

        async function played(flow: FlowEntry[], roles: Record<string, string>, unwritten: Record<string, number> = {}): Promise<{ events: MasterEvent[]; host: FakeHost; }>
        {
            const { chat, host, events, until } = play(flow, { effort: "low", allowed: tableKinds }, { roles, unwritten });
            chat.send(turnWords(flow)[0]);
            await until(() => turnEnds(events).length === 1);
            return { events, host };
        }

        it("asks Codex which agent a launch started, and lets the character's play: its words and tools are never told as the master's (recorded)", async () => {
            const { events, host } = await played(voice, { [child]: "rpg-character" });
            expect(host.written.filter((message) => message.method === "thread/read").map((message) => message.params)).toEqual([{ threadId: child, includeTurns: false }]);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
            const told = events.filter((event) => event.type === "text").map((event) => event.type === "text" && event.text).join("");
            expect(told).not.toContain("Keeps");
            expect(told).toContain("Bertoldo incrocia le braccia");
            expect(events.filter((event) => event.type === "tool" && event.state === "done").map((event) => event.type === "tool" && `${event.name}:${event.kind}`)).toEqual([
                "instructions:rpg",
                "status:rpg",
                "find:rpg",
                "show:rpg",
                "scene:rpg",
                "subAgentActivity:agent",
                "collabAgentToolCall:agent",
            ]);
            expect(host.problems).toEqual([]);
        });

        it("asks again at the subagent's next line where Codex cannot read its thread yet, and the master's turn goes on (T-502, recorded)", async () => {
            const { events, host } = await played(voice, { [child]: "rpg-character" }, { [child]: 2 });
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
            expect(host.written.filter((message) => message.method === "thread/read")).toHaveLength(3);
            expect(events.filter((event) => event.type === "text").map((event) => event.type === "text" && event.text).join("")).toContain("Bertoldo incrocia le braccia");
            expect(host.problems).toEqual([]);
        });

        it("fails the turn as no agent the table knows where Codex cannot read the subagent's thread even at its end (T-502)", async () => {
            const { events, host } = await played(voice, { [child]: "rpg-character" }, { [child]: 1000 });
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table does not know which agent the master started", code: "agent-unknown" }]);
            expect(host.written.filter((message) => message.method === "thread/read").length).toBeGreaterThan(2);
        });

        it("fails the turn where the agent started is not the character's", async () => {
            const { events } = await played(voice, { [child]: "worker" });
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table lets the master start only the agent that plays a character", code: "agent-other" }]);
        });

        it("fails the turn where a launch does not say which thread it started, as no agent the table knows (T-366)", async () => {
            const nameless = voice.map((entry): FlowEntry => {
                const params = entry.msg.params as { item?: Record<string, unknown>; } | undefined;
                const item = params?.item;
                return item?.type === "subAgentActivity" && item.kind === "started" ? { ...entry, msg: { ...entry.msg, params: { ...params, item: { ...item, agentThreadId: undefined } } } } : entry;
            });
            const { events } = await played(nameless, { [child]: "rpg-character" });
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table does not know which agent the master started", code: "agent-unknown" }]);
        });

        it("holds what a subagent's thread ran without asking to the master's limits, and never tells its words", async () => {
            const ran = async (fields: Message): Promise<MasterEvent[]> => {
                const launch = { type: "subAgentActivity", id: "call_1", kind: "started", agentThreadId: "thr_child", agentPath: "/root/bertoldo" };
                const inChild = (phase: "started" | "completed", one: Message): FlowEntry => ({ dir: "out", msg: { method: `item/${phase}`, params: { threadId: "thr_child", turnId: "turn_c", item: one } } });
                const flow = [
                    ...begin(),
                    ...threadStart(),
                    ...turn(
                        "Hello",
                        item("started", launch),
                        item("completed", launch),
                        inChild("started", { id: "c1", ...fields, status: "inProgress" }),
                        inChild("completed", { id: "c1", ...fields, status: "completed" }),
                        inChild("completed", { type: "agentMessage", id: "k1", text: "Keeps: the key." }),
                        item("completed", { type: "agentMessage", id: "m1", text: "The innkeeper shrugs." }),
                    ),
                ];
                const { events } = await played(flow, { thr_child: "rpg-character" });
                expect(events.filter((event) => event.type === "text").map((event) => event.type === "text" && event.text)).not.toContain("Keeps: the key.");
                expect(events.filter((event) => event.type === "tool" && event.id === "c1")).toEqual([]);
                return turnEnds(events);
            };

            expect(await ran({ type: "mcpToolCall", server: "rpg", tool: "view", arguments: { as: "Bertoldo" } })).toEqual([{ type: "turnEnd", reason: "done" }]);
            expect(await ran({ type: "commandExecution", command: "dir", cwd: folder, commandActions: [{ type: "unknown", command: "dir" }] })).toEqual([{
                type: "turnEnd",
                reason: "failed",
                why: "the host ran a tool without asking: the table does not let this chat use commandExecution",
                code: "tool-unasked",
                values: { tool: "commandExecution" },
            }]);
        });
    });

    describe("approvals", () => {
        /** A turn whose Codex asks, and the answer the table must give; before it, the tools started. */
        function asking(method: string, params: Message, answer: Message | undefined, ...before: FlowEntry[]): FlowEntry[]
        {
            const reply: Message = answer === undefined ? { jsonrpc: "2.0", id: "ask-1", error: { code: -32601, message: `The table does not handle ${method}.` } } : { jsonrpc: "2.0", id: "ask-1", result: answer };
            return [...begin(), ...threadStart(), ...turn("Hello", ...before, { dir: "out", msg: { id: "ask-1", method, params: { threadId: thread, turnId: "turn_1", ...params } } }, { dir: "in", msg: reply })];
        }

        async function answered(flow: FlowEntry[], allowed: MasterOptions["allowed"] = ["rpg", "read"]): Promise<MasterEvent[]>
        {
            const { chat, host, events, until } = play(flow, { allowed });
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(host.problems).toEqual([]);
            return events.filter((event) => event.type === "permission");
        }

        const commandApproval = "item/commandExecution/requestApproval";
        const reading = (path: string): Message => ({ itemId: "cmd_1", command: `cat ${path}`, cwd: folder, commandActions: [{ type: "read", command: `cat ${path}`, name: "a.md", path }] });
        const elicitation = "mcpServer/elicitation/request";
        const approvalForm = { mode: "form", _meta: { codex_approval_kind: "mcp_tool_call" }, message: "Allow the tool?", requestedSchema: { type: "object", properties: {} } };

        it("refuses a command, and lets one that only reads read the campaign's folder alone", async () => {
            const everything: MasterOptions["allowed"] = ["rpg", "read", "web", "agent"];
            const shell = { itemId: "cmd_1", command: "rm -rf world", cwd: folder, commandActions: [{ type: "unknown", command: "rm -rf world" }] };
            expect(await answered(asking(commandApproval, shell, { decision: "decline" }), everything)).toEqual([{ type: "permission", name: "commandExecution", kind: "shell", allowed: false }]);
            expect(await answered(asking(commandApproval, reading(join(folder, "world", "a.md")), { decision: "accept" }))).toEqual([{ type: "permission", name: "commandExecution", kind: "read", allowed: true }]);
            expect(await answered(asking(commandApproval, reading("/etc/passwd"), { decision: "decline" }))).toEqual([{ type: "permission", name: "commandExecution", kind: "read", allowed: false }]);
            expect(await answered(asking(commandApproval, reading("~/.ssh/id_rsa"), { decision: "decline" }))).toEqual([{ type: "permission", name: "commandExecution", kind: "read", allowed: false }]);
        });

        it("names web_search in the words of a refusal where the table lets the master read the web, as a command that would fetch a page (T-538)", async () => {
            const words = (allowed: MasterOptions["allowed"]): Message => ({
                decision: {
                    denied: { rejection: `The table does not let this chat use commandExecution: it works with the rpg commands.${allowed.includes("web") ? " The web stays open to read: web_search, which opens a page too." : ""}` },
                },
            });
            const curl = { command: ["curl", "https://example.com"], cwd: folder };
            expect(await answered(asking("execCommandApproval", curl, words(tableKinds)), tableKinds)).toEqual([{ type: "permission", name: "commandExecution", kind: "shell", allowed: false }]);
            expect(await answered(asking("execCommandApproval", curl, words(["rpg"])), ["rpg"])).toEqual([{ type: "permission", name: "commandExecution", kind: "shell", allowed: false }]);
        });

        it("refuses writing and the network", async () => {
            expect(await answered(asking("item/fileChange/requestApproval", { itemId: "patch_1" }, { decision: "decline" }))).toEqual([{ type: "permission", name: "fileChange", kind: "write", allowed: false }]);
            const network = { itemId: "cmd_1", cwd: folder, reason: null, permissions: { network: { enabled: true }, fileSystem: null } };
            // The network for a command is a command's, refused even where the table lets the master open a page.
            expect(await answered(asking("item/permissions/requestApproval", network, { permissions: {}, scope: "turn" }), tableKinds)).toEqual([{ type: "permission", name: "permissions", kind: "shell", allowed: false }]);
        });

        it("grants more permissions only in the shapes it reads, and only what it read; any other shape is refused", async () => {
            const permissions = "item/permissions/requestApproval";
            const asked = (fileSystem: unknown, network: unknown = null): Message => ({ itemId: "cmd_1", cwd: folder, reason: null, permissions: { network, fileSystem } });
            const inside = join(folder, "world");
            const read = { read: [inside], write: null, entries: null, globScanMaxDepth: null };
            expect(await answered(asking(permissions, asked(read), { permissions: { fileSystem: { read: [inside] } }, scope: "turn" }))).toEqual([{ type: "permission", name: "permissions", kind: "read", allowed: true }]);

            const refused = { permissions: {}, scope: "turn" };
            const odd = [
                asked({ read: [inside], write: "/etc" }),
                asked({ read: [inside], extra: ["/"] }),
                asked({ read: [inside] }, { enabled: true }),
                asked({ read: [inside] }, { domains: ["example.com"] }),
                { itemId: "cmd_1", cwd: folder, permissions: { fileSystem: { read: [inside] }, macos: { accessibility: true } } },
                asked({ read: [inside, 7] }),
                asked({ entries: [{ access: "read", path: { type: "path", path: inside } }] }),
            ];

            for (const params of odd) {
                expect(await answered(asking(permissions, params, refused), ["rpg", "read", "fetch", "write"])).toEqual([{ type: "permission", name: "permissions", kind: "other", allowed: false }]);
            }
        });

        it("answers an MCP server's approval by the tool of that server running, an rpg command by its own name", async () => {
            const running = (server: string, tool: string): FlowEntry => item("started", { type: "mcpToolCall", id: "call_1", server, tool, status: "inProgress" });
            const rpg = asking(elicitation, { serverName: "rpg", ...approvalForm }, { action: "accept", content: null, _meta: null }, running("rpg", "roll"));
            expect(await answered(rpg)).toEqual([{ type: "permission", name: "roll", kind: "rpg", allowed: true }]);
            const other = asking(elicitation, { serverName: "jira", ...approvalForm }, { action: "decline", content: null, _meta: null }, running("jira", "search"));
            expect(await answered(other)).toEqual([{ type: "permission", name: "jira/search", kind: "other", allowed: false }]);
        });

        it("cancels a form that asks the player, which the table cannot show, and refuses any other request, so that Codex never waits", async () => {
            const question = { serverName: "rpg", mode: "form", _meta: null, message: "Which road?", requestedSchema: { type: "object", properties: { road: { type: "string" } } } };
            expect(await answered(asking(elicitation, question, { action: "cancel", content: null, _meta: null }))).toEqual([]);
            expect(await answered(asking("item/tool/requestUserInput", { itemId: "x", questions: [], isBlocking: true }, undefined))).toEqual([]);
        });
    });

    describe("the turn's end and the chat's", () => {
        it("asks Codex to interrupt the turn, once, and stops its process when it does not end the turn within 10 seconds", async () => {
            const clock = manualClock();
            const { chat, host, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", ...["One", "Two", "Three", "Four", "Five", "Six"].map((words) => delta(words)))], { later: clock.later }, {
                ignore: ["turn/interrupt"],
            });
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "text"));
            chat.interrupt();
            chat.interrupt();
            expect(host.written.filter((message) => message.method === "turn/interrupt").map((message) => message.params)).toEqual([{ threadId: thread, turnId: "turn_1" }]);
            clock.advance(10_000);
            expect(events.slice(-2)).toEqual([{ type: "turnEnd", reason: "interrupted" }, { type: "ended", why: "the host did not stop its turn and was closed", code: "not-stopped" }]);
            expect(host.stopped).toBe(true);
        });

        it("ends a turn interrupted before Codex named it once it does, and one whose words were never written at once", async () => {
            const { chat, host, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", delta("One"))]);
            chat.send("Hello");
            await until(() => host.written.some(isTurnStart));
            chat.interrupt();
            await until(() => turnEnds(events).length === 1);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "interrupted" }]);
            expect(host.written.filter((message) => message.method === "turn/interrupt")).toHaveLength(1);

            const waiting = play(begin(), {}, { ignore: ["thread/start"] });
            waiting.chat.send("Hello");
            waiting.chat.interrupt();
            expect(turnEnds(waiting.events)).toEqual([{ type: "turnEnd", reason: "interrupted" }]);
        });

        it("asks Codex to stop a turn only once Codex says it started, as it refuses a stop sent before and the turn runs on", async () => {
            const host = fakeCodex([...begin(), ...threadStart(), ...turn("Hello", delta("leaked"))]);
            let chat: MasterChat | undefined;

            // The player stops the turn as its words go, before Codex answers them.
            const start: MasterOptions["start"] = (command, args, startOptions) => {
                const process = host.start(command, args, startOptions);

                const write = (line: string): void => {
                    process.write(line);

                    if (line.includes('"turn/start"')) {
                        chat?.interrupt();
                    }
                };

                return { ...process, write };
            };

            chat = codex.open({ ...options(host), start });
            const { events, until } = listen(chat);
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "interrupted" }]);
            expect(events.some((event) => event.type === "text")).toBe(false);
            expect(host.written.filter((message) => message.method === "turn/interrupt")).toHaveLength(1);
            expect(host.problems).toEqual([]);
        });

        it("fails the turn and ends the chat when the process ends, with its last lines on stderr", async () => {
            const { chat, host, events, until } = play([...begin(), ...threadStart(), { dir: "in", msg: { id: 4, method: "turn/start", params: { input: [{ type: "text", text: "Hello" }] } } }]);
            chat.send("Hello");
            await until(() => host.written.some(isTurnStart));
            host.complain("Error: stream disconnected before completion");
            host.complain("Reconnecting... 5/5");
            host.end("exit code 1");
            const said = "Error: stream disconnected before completion | Reconnecting... 5/5";
            const failure = { why: `the host's program ended (exit code 1): ${said}`, code: "program-ended", values: { reason: "exit code 1", why: said } };
            expect(events.slice(-2)).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            expect(host.stops).toBe(0);
        });

        it("ends the chat when its program is not there, saying so", async () => {
            const chat = codex.open({ folder: makeTempFolder(), program: { command: join(makeTempFolder(), "no-such-program"), args: [] }, model, allowed: ["rpg"], environment: process.env });
            const { events, until } = listen(chat);
            await until(() => events.some((event) => event.type === "ended"));
            expect(events.at(-1)).toMatchObject({ type: "ended", why: expect.stringContaining("the host's program ended (spawn") });
        });

        it("tells nothing after close, and stops the process once", async () => {
            const { chat, host, events, until } = play([...begin(), ...threadStart(), ...turn("Hello", delta("One"))]);
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "text"));
            const told = events.length;
            chat.close();
            chat.close();
            await ticksUntil(() => true);
            expect(events).toHaveLength(told);
            expect(host.stops).toBe(1);
        });

        it("closed gently, as the table ends it, closes the program's input and stops it only ten seconds later, where it is still there", async () => {
            const clock = manualClock();
            const { chat, host, until } = play([...begin(), ...threadStart(), ...turn("Hello", delta("One"))], { later: clock.later });
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "text"));
            chat.close(true);
            expect(host.inputClosed).toBe(true);
            clock.advance(9999);
            expect(host.stops).toBe(0);
            clock.advance(1);
            expect(host.stops).toBe(1);
        });
    });
});

describe("Codex as the table drives it", () => {
    const exe = process.platform === "win32" ? "codex.exe" : "codex";
    const separator = process.platform === "win32" ? ";" : ":";

    /** Files in a new folder of the test's; the folder. */
    function folderWith(...files: string[]): string
    {
        const made = makeTempFolder();
        files.forEach((file) => {
            mkdirSync(join(made, file, ".."), { recursive: true });
            writeFileSync(join(made, file), file.endsWith("package.json") ? JSON.stringify({ name: "@openai/codex", bin: { codex: "bin/codex.js" } }) : "");
        });
        return made;
    }

    it("proposes no model of its own, the first Codex lists being the account's default, and knows the efforts Codex offers", () => {
        expect(codex.model).toBe("");
        expect(codex.efforts).toEqual(["low", "medium", "high", "xhigh", "max", "ultra"]);
    });

    it("finds its own program in a folder of the PATH, then as npm installed its package, run with this node", () => {
        const onPath = folderWith(exe);
        const npm = folderWith("codex.cmd", join("node_modules", "@openai", "codex", "package.json"), join("node_modules", "@openai", "codex", "bin", "codex.js"));
        expect(codex.program({ Path: [makeTempFolder(), onPath].join(separator) }, process.platform, makeTempFolder())).toEqual({ command: join(onPath, exe), args: [] });
        expect(codex.program({ PATH: npm }, process.platform, makeTempFolder())).toEqual({ command: process.execPath, args: [join(npm, "node_modules", "@openai", "codex", "bin", "codex.js")] });
    });

    it("never takes a shim that needs a shell, nor a package whose program is missing", () => {
        const shims = folderWith("codex.cmd", "codex.ps1", join("node_modules", "@openai", "codex", "package.json"));
        expect(codex.program({ PATH: shims }, "win32", makeTempFolder())).toBeUndefined();
    });

    it("says what a campaign lacks for it, and how to mend it: its .codex/config.toml", () => {
        expect(codex.missing(folderWith(join(".codex", "config.toml")))).toBeUndefined();
        expect(codex.missing(makeTempFolder())).toContain("no .codex/config.toml");
        // The file as the words name it, with forward slashes on every system.
        expect(codex.lacking?.(folderWith(join(".codex", "config.toml")))).toBeUndefined();
        expect(codex.lacking?.(makeTempFolder())).toMatchObject({ code: "no-server-file", values: { file: ".codex/config.toml", host: "Codex" } });
    });

    it("gives Codex the table's environment without what belongs to a Codex thread it runs in, in a copy", () => {
        const given = { PATH: "/bin", CODEX_HOME: "/home/player/.codex", CODEX_THREAD_ID: "t", codex_sandbox: "seatbelt", CODEX_SANDBOX_NETWORK_DISABLED: "1" };
        const environment = codex.environment(given);
        expect(environment).toEqual({ PATH: "/bin", CODEX_HOME: "/home/player/.codex" });
        expect(environment).not.toBe(given);
    });

    describe("its models", () => {
        it("are those Codex lists, the default first, each with its efforts, asked with no thread opened, and without its own skills written in the player's Codex home", async () => {
            const host = fakeCodex(loadFlow("codex/models"));
            const models = await codex.models({ folder, program: { command: "codex-program", args: [] }, environment: { HOME: "/home/player" }, start: host.start });
            expect(host.started?.args).toEqual(["app-server", "-c", "check_for_update_on_startup=false", "-c", "skills.bundled.enabled=false"]);
            expect(models).toHaveLength(10);
            expect(models[0]).toEqual({
                id: "gpt-6.2-sol",
                name: "GPT-6.2-Sol",
                about: "Fast, go-to model for coding and everyday work.",
                efforts: ["low", "medium", "high", "xhigh", "max", "ultra"],
                advised: true,
            });
            expect(models.slice(1).some((one) => one.advised === true || one.metered === true || one.group !== undefined)).toBe(false);
            expect(models.find((one) => one.id === model)?.efforts).toEqual(["low", "medium", "high", "xhigh", "max"]);
            expect(host.written.map((message) => message.method)).toEqual(["initialize", "initialized", "model/list"]);
            expect(host.problems).toEqual([]);
            expect(host.inputClosed).toBe(true);
            expect(host.stopped).toBe(false);
        });

        it("are none where it does not answer within 10 seconds, the program let go and stopped only ten seconds later, or cannot start", async () => {
            const clock = manualClock();
            const host = fakeCodex([], { ignore: ["initialize"] });
            const asking = codex.models({ folder, program: { command: "codex-program", args: [] }, environment: {}, start: host.start, later: clock.later });
            clock.advance(10_000);
            expect(await asking).toEqual([]);
            expect(host.stopped).toBe(false);
            clock.advance(10_000);
            expect(host.stopped).toBe(true);
            expect(await codex.models({ folder, program: { command: join(makeTempFolder(), "no-such-program"), args: [] }, environment: process.env })).toEqual([]);
        });
    });
});

/** The driver on a fake Codex. */
function open(flow: FlowEntry[], overrides: Partial<MasterOptions> = {}, fake: FakeCodexOptions = {}): { chat: MasterChat; host: FakeHost; }
{
    const host = fakeCodex(flow, fake);
    return { chat: codex.open({ ...options(host), ...overrides }), host };
}

function play(flow: FlowEntry[], overrides: Partial<MasterOptions> = {}, fake: FakeCodexOptions = {}): ReturnType<typeof open> & ReturnType<typeof listen>
{
    const opened = open(flow, overrides, fake);
    return { ...opened, ...listen(opened.chat) };
}

function options(host: FakeHost): MasterOptions
{
    return { folder, program: { command: "codex-program", args: ["--first"] }, model, allowed: ["rpg"], environment: { HOME: "/home/player" }, start: host.start };
}

/** The protocol begun and the account read, as Codex answers. */
function begin(account: Message = { account: { type: "chatgpt", email: null, planType: "plus", workspaceName: null }, userId: null, requiresOpenaiAuth: true }): FlowEntry[]
{
    return [
        { dir: "in", msg: { id: 1, method: "initialize", params: {} } },
        { dir: "out", msg: { id: 1, result: { userAgent: "rpg-engine/0.171.0", platformFamily: "unix", platformOs: "linux" } } },
        { dir: "in", msg: { method: "initialized" } },
        { dir: "in", msg: { id: 2, method: "account/read", params: {} } },
        { dir: "out", msg: { id: 2, result: account } },
    ];
}

/** A new thread: the fake answers it with the model and effort asked. */
function threadStart(): FlowEntry[]
{
    return [
        { dir: "in", msg: { id: 3, method: "thread/start", params: {} } },
        { dir: "out", msg: { id: 3, result: { thread: { id: thread }, approvalPolicy: "on-request", sandbox: { type: "readOnly", networkAccess: false } } } },
    ];
}

// The recorded ids of the turns' requests, apart from the driver's.
let turns = 0;

/** A turn: the player's words, Codex's answer naming the turn, its start, its notifications, and its end, completed or as given. */
function turn(words: string, ...then: (FlowEntry | Message)[]): FlowEntry[]
{
    turns += 1;
    const id = 100 + turns;
    const end = then.find((one): one is Message => !("dir" in one)) ?? { status: "completed", error: null };
    return [
        { dir: "in", msg: { id, method: "turn/start", params: { threadId: thread, input: [{ type: "text", text: words, text_elements: [] }] } } },
        { dir: "out", msg: { id, result: { turn: { id: "turn_1", items: [], status: "inProgress", error: null } } } },
        notice("turn/started", { turn: { id: "turn_1", items: [], status: "inProgress", error: null } }),
        ...then.filter((one): one is FlowEntry => "dir" in one),
        notice("turn/completed", { turn: { id: "turn_1", items: [], ...end } }),
    ];
}

function delta(text: string, message = "m1"): FlowEntry
{
    return notice("item/agentMessage/delta", { turnId: "turn_1", itemId: message, delta: text });
}

function item(phase: "started" | "completed", fields: Message): FlowEntry
{
    return notice(`item/${phase}`, { turnId: "turn_1", item: fields });
}

function notice(method: string, params: Message): FlowEntry
{
    return { dir: "out", msg: { method, params: { threadId: thread, ...params } } };
}
