import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { hostIds } from "../src/core/hosts.ts";
import { isHostName, type MasterChat, masterDriver, type MasterEvent, masterHosts, type MasterOptions, openMaster, type ToolKind } from "../src/master/index.ts";
import { checklist, type Scenario } from "./master/checklist.ts";
import {
    type FakeHost,
    fakeHost,
    type FakeOptions,
    type FlowEntry,
    isModelRequest,
    isPlayerWords,
    isServerRequest,
    listen,
    loadFlow,
    manualClock,
    playerWords,
    sessionOf,
    ticksUntil,
    turnEnds,
    wholeTexts,
    wordsId,
} from "./master/fake-host.ts";
import { makeTempFolder } from "./support.ts";

type Message = Record<string, unknown>;

const folder = "/campaigns/test";
const recorded: Record<Scenario, string> = { prose: "three-turns", refused: "denied", interrupt: "three-turns", resumed: "resumed" };

// The arguments every chat has: the protocol, then the campaign's own settings and rpg server.
const protocol = ["-p", "--input-format", "stream-json", "--output-format", "stream-json", "--verbose", "--include-partial-messages", "--permission-prompt-tool", "stdio"];
const campaign = ["--setting-sources", "project,local", "--strict-mcp-config", "--mcp-config", join(folder, ".mcp.json")];
// The settings every chat has, and with a subagent allowed.
const settings = ["--settings", JSON.stringify({ showThinkingSummaries: true })];
const agentSettings = ["--settings", JSON.stringify({ showThinkingSummaries: true, permissions: { ask: ["Agent"] } })];

checklist({
    host: "Claude Code",
    open: (scenario) => {
        const flow = loadFlow(`claude-code/${recorded[scenario]}`);
        const session = scenario === "resumed" ? sessionOf(flow) : undefined;
        // The second turn of three-turns runs a command without asking, as the recording's settings let it: the table here allows the shell.
        const { chat, host } = open(flow, { allowed: scenario === "refused" ? ["read"] : ["rpg", "read", "shell"], session });
        return { chat, host, turns: playerWords(flow), texts: wholeTexts(flow), session, interruptTurn: 2 };
    },
    isModelRequest,
    isPlayerWords,
});

describe("the master in Claude Code", () => {
    describe("its program", () => {
        it("starts with the protocol's arguments after its own, in the campaign's folder: a new chat with no built-in tool", () => {
            const { host } = open([], { allowed: [] });
            expect(host.started).toEqual({
                command: "claude-program",
                args: ["--first", ...protocol, "--model", "haiku", ...campaign, "--disable-slash-commands", "--tools", "ToolSearch", ...settings],
                options: { cwd: folder, env: { HOME: "/home/player" }, errors: expect.any(Function) as unknown },
            });
        });

        it("tells Claude Code where to summarize the chat by itself, where the table gives a point (D-618)", () => {
            const { host } = open([], { compactAt: 200_000 });
            expect(host.started?.options.env).toEqual({ HOME: "/home/player", CLAUDE_CODE_AUTO_COMPACT_WINDOW: "200000" });
        });

        it("keeps the rpg server's tools always in the context and lets the master load another server's only when it searches for them", () => {
            const campaignFolder = makeTempFolder();
            const other = { command: "node", args: ["C:\\voice\\server.js"], env: { KEY: "${VOICE_KEY}" } };
            writeFileSync(join(campaignFolder, ".mcp.json"), JSON.stringify({ mcpServers: { rpg: { command: "rpg", args: ["mcp"] }, voice: other } }));
            const args = open([], { folder: campaignFolder }).host.started?.args ?? [];
            expect(JSON.parse(args[args.indexOf("--mcp-config") + 1] ?? "")).toEqual({ mcpServers: { rpg: { command: "rpg", args: ["mcp"], alwaysLoad: true }, voice: other } });
            expect(args[args.indexOf("--tools") + 1]).toBe("ToolSearch");

            // A file that is no such JSON is given by its path, for the host to say what is wrong with it.
            for (const broken of ["{ not json", JSON.stringify({ mcpServers: { voice: other } }), "[]"]) {
                writeFileSync(join(campaignFolder, ".mcp.json"), broken);
                const given = open([], { folder: campaignFolder }).host.started?.args ?? [];
                expect(given[given.indexOf("--mcp-config") + 1], broken).toBe(join(campaignFolder, ".mcp.json"));
            }
        });

        it("gives the rpg server's tools alone no built-in tool", () => {
            const { host } = open([], { allowed: ["rpg"] });
            expect(host.started?.args.slice(-4)).toEqual(["--tools", "ToolSearch", ...settings]);
        });

        it("names the effort, the built-in tools of the kinds allowed and the chat taken up", () => {
            const { host } = open([], { allowed: ["rpg", "read", "web", "fetch", "agent", "shell", "write"], effort: "high", session: "a-session" });
            expect(host.started?.args).toEqual([
                "--first",
                ...protocol,
                "--model",
                "haiku",
                "--effort",
                "high",
                ...campaign,
                "--disable-slash-commands",
                "--tools",
                "Read,Glob,Grep,WebSearch,WebFetch,Task,Bash,PowerShell,Write,Edit,NotebookEdit,ToolSearch",
                ...agentSettings,
                "--resume",
                "a-session",
            ]);
        });

        it("asks for thinking summaries, so the API never sums up the master's words before a call in their place, a scene lost to a line about it", () => {
            for (const allowed of [[], ["rpg"], ["rpg", "agent"]] as ToolKind[][]) {
                const args = open([], { allowed }).host.started?.args ?? [];
                const asked = args.flatMap((arg, index) => (arg === "--settings" ? [JSON.parse(args[index + 1] ?? "") as Message] : []));
                expect(asked, allowed.join(",")).toEqual([expect.objectContaining({ showThinkingSummaries: true })]);
            }
        });

        it("makes the host ask before any subagent starts only where the master may start one", () => {
            const given = (allowed: ToolKind[]): string[] => {
                const args = open([], { allowed }).host.started?.args ?? [];
                return args.flatMap((arg, index) => (arg === "--settings" ? [args[index + 1] ?? ""] : []));
            };

            expect(given(["rpg", "agent"])).toEqual([agentSettings[1]]);
            expect(given(["rpg", "read", "shell"])).toEqual([settings[1]]);
        });

        it("gives the subagent tool, asked before each start, where the master may read a page of the web: a newer Claude Code reads one with a subagent", () => {
            const args = open([], { allowed: ["rpg", "fetch"] }).host.started?.args ?? [];
            expect(args.slice(args.indexOf("--tools"))).toEqual(["--tools", "WebFetch,Task,ToolSearch", ...agentSettings]);
        });

        it("gives the table's master no tool that reads, writes or runs on the computer: the web and the subagent alone, beside the rpg server", () => {
            const args = open([], { allowed: ["rpg", "web", "fetch", "agent", "image"] }).host.started?.args ?? [];
            expect(args[args.indexOf("--tools") + 1]).toBe("WebSearch,WebFetch,Task,ToolSearch");
        });

        it("lists only the kinds allowed: searching the web is not fetching from it", () => {
            const { host } = open([], { allowed: ["read", "web"] });
            expect(host.started?.args.at(-3)).toBe("Read,Glob,Grep,WebSearch,ToolSearch");
        });

        it("never starts with a model or a chat whose name could be read as an option", () => {
            for (const overrides of [{ model: "--dangerously-skip-permissions" }, { model: "a\0b" }, { session: "-x" }, { session: "s".repeat(201) }]) {
                const host = fakeHost([]);
                expect(() => openMaster("claudeCode", { ...options(host), ...overrides }), JSON.stringify(overrides).slice(0, 60)).toThrow("is no name of a model or a chat");
                expect(host.started).toBeUndefined();
            }
        });

        it("is a host with a driver, as every host of the registry is, in its order", () => {
            expect(masterHosts()).toEqual(hostIds);
            expect(masterHosts()).toEqual(["claudeCode", "codex", "antigravity", "openCode"]);
        });
    });

    describe("the model", () => {
        it("holds the player's words until the host confirms the model, then writes them", async () => {
            const { chat, host, events, until } = play(turn("Hello", delta("Hi")));
            expect(chat.send("Hello")).toBe(true);
            expect(host.written.map(kindOf)).toEqual(["set_model"]);
            await until((all) => turnEnds(all).length === 1);
            expect(host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "get_context_usage", "user"]);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
            expect(host.problems).toEqual([]);
        });

        it("takes the very name it asked", async () => {
            const { chat, host, until } = play([said("Hello"), init("session-1", "claude-opus-5-5"), result()], { model: "claude-opus-5-5" });
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(host.problems).toEqual([]);
        });

        it("fails the turn held and ends the chat, its process stopped, writing none of the player's words, when the host answers with an error", async () => {
            const { chat, host, events, until } = play(modelAnswer({ subtype: "error", error: "no such model" }));
            expect(chat.send("Hello")).toBe(true);
            await until((all) => all.some((event) => event.type === "ended"));
            // The host's own words travel as they are, in a value beside the code.
            const failure = { why: "the host did not take the model haiku: no such model", code: "model-not-taken", values: { model: "haiku", why: "no such model" } };
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            // Let go to end by itself: its input closed, never stopped at once.
            expect(host.inputClosed).toBe(true);
            expect(host.stops).toBe(0);
            expect(chat.send("Again")).toBe(false);
            expect(host.written.filter(isPlayerWords)).toEqual([]);
            expect(host.problems).toEqual([]);
        });

        it("ends the chat when the host names another model, saying both", async () => {
            const { chat, host, events, until } = play(modelAnswer({ subtype: "success", response: { model: "claude-sonnet-5" } }));
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "ended"));
            const failure = { why: "the host was asked for the model haiku and runs claude-sonnet-5", code: "model-other", values: { asked: "haiku", model: "claude-sonnet-5" } };
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            expect(host.written.filter(isPlayerWords)).toEqual([]);
            expect(chat.send("Again")).toBe(false);
        });

        it("ends the chat when the host does not answer within 30 seconds", () => {
            const { chat, host, clock, events } = play([], {}, { ignore: ["set_model"] });
            chat.send("Hello");
            clock.advance(29_999);
            expect(events).toEqual([]);
            clock.advance(1);
            const failure = { why: "the host did not confirm the model haiku within 30 seconds", code: "model-not-confirmed", values: { model: "haiku", seconds: "30" } };
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            expect(host.inputClosed).toBe(true);
            expect(host.stopped).toBe(false);
            clock.advance(10_000);
            expect(host.stopped).toBe(true);
            expect(chat.send("Again")).toBe(false);
            expect(host.written.filter(isPlayerWords)).toEqual([]);
        });

        it("ends the chat with no turn when the answer is missing before the player's first words", () => {
            const { chat, host, clock, events } = play([], {}, { ignore: ["set_model"] });
            clock.advance(30_000);
            expect(events).toEqual([{ type: "ended", why: "the host did not confirm the model haiku within 30 seconds", code: "model-not-confirmed", values: { model: "haiku", seconds: "30" } }]);
            expect(host.inputClosed).toBe(true);
            clock.advance(10_000);
            expect(host.stopped).toBe(true);
            expect(chat.send("Hello")).toBe(false);
        });

        it("stops a turn whose start names another model and fails it saying both; the next turn plays", async () => {
            const { chat, host, events, until } = play([said("Hello"), init("session-1", "claude-sonnet-5"), delta("leaked"), result(), ...turn("Again", delta("Fine"))]);
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events).toEqual([
                { type: "turnEnd", reason: "failed", why: "the host runs the model claude-sonnet-5 instead of claude-haiku-5-5", code: "model-switched", values: { model: "claude-sonnet-5", asked: "claude-haiku-5-5" } },
            ]);
            expect(host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "get_context_usage", "user", "interrupt"]);
            chat.send("Again");
            await until((all) => turnEnds(all).length === 2);
            expect(events.slice(1)).toEqual([session("session-1"), { type: "text", block: 0, text: "Fine" }, { type: "turnEnd", reason: "done" }]);
            expect(host.problems).toEqual([]);
        });

        it("takes a turn whose start names the confirmed model with a suffix, as for a longer context; never one that names none", async () => {
            const { chat, host, events, until } = play([said("Hello"), init("session-1", "claude-haiku-5-5[1m]"), delta("Fine"), result(), said("Again"), init("session-1", ""), delta("leaked"), result()]);
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events).toEqual([{ type: "session", session: "session-1", model: "claude-haiku-5-5[1m]" }, { type: "text", block: 0, text: "Fine" }, { type: "turnEnd", reason: "done" }]);
            chat.send("Again");
            await until((all) => turnEnds(all).length === 2);
            expect(events.at(-1)).toEqual({ type: "turnEnd", reason: "failed", why: "the host runs the model  instead of claude-haiku-5-5", code: "model-switched", values: { model: "", asked: "claude-haiku-5-5" } });
            expect(host.problems).toEqual([]);
        });

        it("tells the session again only when it or the model changes", async () => {
            const { chat, events, until } = play([...turn("One"), ...turn("Two"), said("Three"), init("session-2"), result()]);

            for (const [index, words] of ["One", "Two", "Three"].entries()) {
                chat.send(words);
                await until((all) => turnEnds(all).length === index + 1);
            }

            expect(events.filter((event) => event.type === "session")).toEqual([session("session-1"), session("session-2")]);
        });
    });

    describe("the game's server (T-311)", () => {
        // As Claude Code 2.1.332 said it of a .mcp.json whose rpg server named a folder that was gone (2026-11-28/t311, r1 and r2).
        const command = "node /gone/rpg-engine/dist/cli/cli.js mcp";
        const failed = {
            why: `the host could not start the game's server with ${command}, as the campaign's .mcp.json tells it to: Connection closed`,
            code: "server-failed",
            values: { file: ".mcp.json", command, why: "Connection closed" },
        };

        it("ends the chat as it opens when the host says the server failed to start, with the command and why, the player's words never written", async () => {
            const { chat, host, clock, events, until } = play(loadFlow("claude-code/server-failed"));
            expect(chat.send("Hello")).toBe(true);
            // Still starting at the first answer: asked again half a second later.
            await ticksUntil(() => host.written.filter(isServerRequest).length === 1);
            await ticks(10);
            expect(events).toEqual([]);
            clock.advance(499);
            expect(host.written.filter(isServerRequest)).toHaveLength(1);
            clock.advance(1);
            await until((all) => all.some((event) => event.type === "ended"));
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failed }, { type: "ended", ...failed }]);
            expect(host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "mcp_status"]);
            // Let go to end by itself, as a chat that cannot play.
            expect(host.inputClosed).toBe(true);
            expect(host.stops).toBe(0);
            expect(chat.send("Again")).toBe(false);
            expect(host.problems).toEqual([]);
        });

        it("ends the chat with no turn when no words came before", async () => {
            const { clock, events, until } = play(loadFlow("claude-code/server-failed"));
            await ticks(10);
            clock.advance(500);
            await until((all) => all.length > 0);
            expect(events).toEqual([{ type: "ended", ...failed }]);
        });

        it("ends the chat, the turn stopped and none of its words told, when a turn's start says the server failed, without the command it never gave", async () => {
            const flow = loadFlow("claude-code/server-failed-turn");
            const { chat, host, events, until } = play(flow);
            const failure = { why: "the host could not start the game's server, as the campaign's .mcp.json tells it to", code: "server-failed", values: { file: ".mcp.json" } };
            chat.send(playerWords(flow)[0]);
            await until((all) => all.some((event) => event.type === "ended"));
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            expect(host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "get_context_usage", "user", "interrupt"]);
            expect(host.inputClosed).toBe(true);
            expect(host.problems).toEqual([]);
        });

        it("writes the words once the server started, asked again while it is starting", async () => {
            const { chat, host, clock, until } = play([...serverAnswers("pending", "pending", "connected"), ...turn("Hello", delta("Hi"))]);
            chat.send("Hello");

            for (const asked of [1, 2]) {
                await ticksUntil(() => host.written.filter(isServerRequest).length === asked);
                await ticks(10);
                clock.advance(500);
            }

            await until((all) => turnEnds(all).length === 1);
            expect(host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "mcp_status", "mcp_status", "get_context_usage", "user"]);
            expect(host.problems).toEqual([]);
        });

        it("writes the words where the host answers the question with an error, does not answer it within 5 seconds, or says the server is starting for 30", async () => {
            const refused = out({ type: "control_response", response: { subtype: "error", request_id: "s1", error: "Unsupported control request subtype: mcp_status" } });
            const errored = play([{ dir: "in", msg: { type: "control_request", request_id: "s1", request: { subtype: "mcp_status" } } }, refused, ...turn("Hello")]);
            errored.chat.send("Hello");
            await errored.until((all) => turnEnds(all).length === 1);
            expect(errored.host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "get_context_usage", "user"]);

            const silent = play(turn("Hello"), {}, { ignore: ["mcp_status"] });
            silent.chat.send("Hello");
            await ticksUntil(() => silent.host.written.some(isServerRequest));
            silent.clock.advance(4_999);
            expect(silent.host.written.filter(isPlayerWords)).toEqual([]);
            silent.clock.advance(1);
            await silent.until((all) => turnEnds(all).length === 1);

            const slow = play([...serverAnswers(...Array<string>(60).fill("pending")), ...turn("Hello")]);
            slow.chat.send("Hello");

            for (let asked = 1; asked < 60; asked++) {
                await ticksUntil(() => slow.host.written.filter(isServerRequest).length === asked);
                await ticks(10);
                slow.clock.advance(500);
            }

            await slow.until((all) => turnEnds(all).length === 1);
            expect(slow.host.written.filter(isServerRequest)).toHaveLength(60);
            expect(slow.events.filter((event) => event.type === "ended")).toEqual([]);
        });

        it("asks only as the chat opens, never after another model", async () => {
            const { chat, host, until } = play([...turn("One"), ...turn("Two")]);
            chat.send("One");
            await until((all) => turnEnds(all).length === 1);
            chat.setModel?.("sonnet");
            await ticksUntil(() => host.written.filter(isModelRequest).length === 2);
            await ticks(10);
            chat.send("Two");
            await until((all) => turnEnds(all).length === 2);
            expect(host.written.filter(isServerRequest)).toHaveLength(1);
        });
    });

    describe("the context before the first word", () => {
        // As Claude Code 2.1.332 answered get_context_usage with a server of 240 large tools beside rpg, ToolSearch off (2026-12-09/elena-mcp, a-today).
        const crowded = {
            totalTokens: 324183,
            autoCompactThreshold: 167000,
            isAutoCompactEnabled: true,
            categories: [{ name: "System prompt", tokens: 2762 }, { name: "MCP tools", tokens: 317904 }, { name: "Free space", tokens: 642817 }],
            mcpTools: [
                { name: "mcp__fat__voice_tool_0", serverName: "fat", tokens: 297160, isLoaded: false },
                { name: "mcp__rpg__status", serverName: "rpg", tokens: 20769, isLoaded: true },
                { name: "mcp__small__one", serverName: "small", tokens: 3000, isLoaded: false },
            ],
        };
        const full = {
            why: "the host fills 324K tokens of the master's context before the first word, with the tools of the MCP servers fat (297K), small (3K): more than half of the 167K at which it summarizes the chat, so it would summarize at every turn and stop; remove those servers from the campaign's .mcp.json, then open the chat again",
            code: "context-full",
            values: { file: ".mcp.json", used: "324K", limit: "167K", servers: "fat (297K), small (3K)" },
        };

        it("ends the chat as it opens when what the host loads would fill more than half of it before summarizing, naming the servers, the player's words never written", async () => {
            const { chat, host, events, until } = play(turn("Hello"), {}, { context: crowded });
            expect(chat.send("Hello")).toBe(true);
            await until((all) => all.some((event) => event.type === "ended"));
            expect(events).toEqual([{ type: "turnEnd", reason: "failed", ...full }, { type: "ended", ...full }]);
            expect(host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "get_context_usage"]);
            expect(host.inputClosed).toBe(true);
        });

        it("counts only the tools in the context where the host defers the others, and never the chat's messages, which a summary takes away", async () => {
            const deferring = { ...crowded, totalTokens: 29731, categories: [{ name: "MCP tools", tokens: 20769 }, { name: "MCP tools (deferred)", tokens: 297160, isDeferred: true }, { name: "Messages", tokens: 3116 }] };
            const roomy = play(turn("Hello"), {}, { context: deferring });
            roomy.chat.send("Hello");
            await roomy.until((all) => turnEnds(all).length === 1);
            expect(roomy.events.filter((event) => event.type === "ended")).toEqual([]);

            const talked = play(turn("Hello"), {}, { context: { ...deferring, totalTokens: 150_000, categories: [...deferring.categories, { name: "Messages", tokens: 120_000 }] } });
            talked.chat.send("Hello");
            await talked.until((all) => turnEnds(all).length === 1);
            expect(talked.events.filter((event) => event.type === "ended")).toEqual([]);

            // A server the master loaded by ToolSearch, or one always loaded, is in the context.
            const loaded = { ...deferring, totalTokens: 120_000, mcpTools: [{ name: "mcp__fat__a", serverName: "fat", tokens: 90_000, isLoaded: true }, ...deferring.mcpTools] };
            const heavy = play(turn("Hello"), {}, { context: loaded });
            heavy.chat.send("Hello");
            await heavy.until((all) => all.some((event) => event.type === "ended"));
            expect(heavy.events.at(-1)).toMatchObject({ type: "ended", code: "context-full", values: { used: "117K", servers: "fat (90K)" } });
        });

        it("tells the most tokens the model holds before the player's words, only where its window is under the point asked, as Claude Code 2.1.332 caps it (D-646)", async () => {
            const usage = (maxTokens: number): Message => ({ totalTokens: 26615, autoCompactThreshold: maxTokens - 33000, isAutoCompactEnabled: true, maxTokens, rawMaxTokens: maxTokens });
            const capped = play(turn("Hello"), { compactAt: 1_000_000 }, { context: usage(200_000) });
            capped.chat.send("Hello");
            await capped.until((all) => turnEnds(all).length === 1);
            expect(capped.events.filter((event) => event.type === "window")).toEqual([{ type: "window", tokens: 200_000 }]);
            expect(capped.events.findIndex((event) => event.type === "window")).toBeLessThan(capped.events.findIndex((event) => event.type === "turnEnd"));

            // The window the table asked for says nothing of how much more the model holds.
            const asked = play(turn("Hello"), { compactAt: 400_000 }, { context: usage(400_000) });
            asked.chat.send("Hello");
            await asked.until((all) => turnEnds(all).length === 1);
            expect(asked.events.filter((event) => event.type === "window")).toEqual([]);
        });

        it("names no server where only what is not a server fills it", async () => {
            const { chat, events, until } = play(turn("Hello"), {}, { context: { ...crowded, mcpTools: [] } });
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "ended"));
            expect(events.at(-1)).toMatchObject({ type: "ended", code: "context-full", values: { file: ".mcp.json", used: "324K", limit: "167K" } });
            expect((events.at(-1) as { values: Record<string, string>; }).values.servers).toBeUndefined();
        });

        it("writes the words where the host answers with an error, does not answer within 5 seconds, or does not summarize by itself", async () => {
            const refusedAnswer = play(turn("Hello"), {}, { contextError: "Unsupported control request subtype: get_context_usage" });
            refusedAnswer.chat.send("Hello");
            await refusedAnswer.until((all) => turnEnds(all).length === 1);

            const silent = play(turn("Hello"), {}, { ignore: ["get_context_usage"] });
            silent.chat.send("Hello");
            await ticksUntil(() => silent.host.written.some((line) => kindOf(line) === "get_context_usage"));
            silent.clock.advance(4_999);
            expect(silent.host.written.filter(isPlayerWords)).toEqual([]);
            silent.clock.advance(1);
            await silent.until((all) => turnEnds(all).length === 1);

            const off = play(turn("Hello"), {}, { context: { ...crowded, isAutoCompactEnabled: false } });
            off.chat.send("Hello");
            await off.until((all) => turnEnds(all).length === 1);
            expect(off.events.filter((event) => event.type === "ended")).toEqual([]);
        });
    });

    describe("the master's prose", () => {
        it("tells a whole message whose text never came in pieces, once", async () => {
            const { chat, events, until } = play(turn("Hello", whole([text("All at once")]), whole([text("All at once")]), whole([text("And more")], "m2")));
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(texts(events)).toEqual([{ type: "text", block: 0, text: "All at once" }, { type: "text", block: 1, text: "And more" }]);
        });

        it("tells what Claude Code hands over as narration, a thinking block it marks, as the master's work, once, and no other thinking (T-511)", async () => {
            const narration = (words: string, indexes: number[]): FlowEntry =>
                out({ type: "assistant", parent_tool_use_id: null, narration_block_indexes: indexes, message: { id: "m1", role: "assistant", content: [{ type: "thinking", thinking: words }] } });
            const { chat, events, until } = play(
                turn(
                    "Hello",
                    messageStart("m1"),
                    whole([{ type: "thinking", thinking: "The master's own thought" }]),
                    narration("One action, two left.\n\n", [0]),
                    narration("One action, two left.\n\n", [0]),
                    narration("Not marked", []),
                    textStart(),
                    delta("The story"),
                    whole([text("The story")]),
                ),
            );
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(texts(events)).toEqual([{ type: "text", block: 0, text: "One action, two left.", work: true }, { type: "text", block: 1, text: "The story" }]);
        });

        it("does not tell again the whole text of a message that came in pieces, known by its message_start when the pieces carry no id", async () => {
            const { chat, events, until } = play(turn("Hello", messageStart("m1"), textStart(), delta("Pie", undefined), delta("ces", undefined), whole([text("Pieces")])));
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(texts(events)).toEqual([{ type: "text", block: 0, text: "Pie" }, { type: "text", block: 0, text: "ces" }]);
        });

        it("numbers each new block of text from 0 in each turn, an empty block taking the next text", async () => {
            const { chat, events, until } = play([...turn("One", textStart(), delta("a"), textStart(), textStart(), delta("b")), ...turn("Two", textStart(), whole([text("c")], "m2"))]);
            chat.send("One");
            await until((all) => turnEnds(all).length === 1);
            chat.send("Two");
            await until((all) => turnEnds(all).length === 2);
            expect(texts(events).map((event) => [event.block, event.text])).toEqual([[0, "a"], [1, "b"], [0, "c"]]);
        });

        it("tells nothing of a subagent's text and tools", async () => {
            const { chat, events, until } = play(
                turn("Hello", delta("secret", "m9", "toolu_agent"), whole([text("secret"), toolUse("t9", "mcp__rpg__view")], "m9", "toolu_agent"), toolResult("t9", false, "toolu_agent")),
            );
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events).toEqual([session("session-1"), { type: "turnEnd", reason: "done" }]);
        });

        it("tells the tokens of the master's context from each message of theirs, a subagent's and a message of none left out (D-618)", async () => {
            const usage = { input_tokens: 3, cache_creation_input_tokens: 1_200, cache_read_input_tokens: 40_000, output_tokens: 90 };
            const { chat, events, until } = play(turn(
                "Hello",
                out({ type: "assistant", parent_tool_use_id: null, message: { id: "m1", role: "assistant", content: [text("Hi")], usage } }),
                out({ type: "assistant", parent_tool_use_id: "toolu_agent", message: { id: "m9", role: "assistant", content: [], usage: { input_tokens: 7 } } }),
                out({ type: "assistant", parent_tool_use_id: null, message: { id: "m2", role: "assistant", content: [], usage: { input_tokens: 0 } } }),
            ));
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events.filter((event) => event.type === "context")).toEqual([{ type: "context", used: 41_203 }]);
        });
    });

    describe("tools and permissions", () => {
        it("tells each tool once, done or failed, with its kind; a result for a tool never started is ignored", async () => {
            const uses = whole([toolUse("t1", "Read", { file_path: join(folder, "a.md") }), toolUse("t2", "Bash"), toolUse("t3", "Skill")]);
            const { chat, events, until } = play(turn("Hello", uses, uses, toolResult("t0"), toolResult("t1"), toolResult("t1"), toolResult("t2", true), toolResult("t3", true)), { allowed: ["read"] });
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events.filter((event) => event.type === "tool").map((event) => `${event.name} ${event.kind} ${event.state}`)).toEqual([
                "Read read started",
                "Bash shell started",
                "Skill other started",
                "Read read done",
                "Bash shell failed",
                "Skill other failed",
            ]);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
        });

        it("stops the turn, failed, where a tool the table does not allow, or a read outside the folder, ran without asking; the tool search never", async () => {
            const ran = async (use: Message): Promise<MasterEvent[]> => {
                const { chat, host, events, until } = play(turn("Hello", whole([toolUse("t0", "ToolSearch", { query: "rpg" }), use]), toolResult("t0"), toolResult("t1"), whole([text("leaked")], "m2")), {
                    allowed: ["rpg", "read", "agent"],
                });
                chat.send("Hello");
                await until((all) => turnEnds(all).length === 1);
                expect(host.written.some((line) => (line.request as Message | undefined)?.subtype === "interrupt")).toBe(true);
                expect(texts(events)).toEqual([]);
                return turnEnds(events);
            };

            expect(await ran(toolUse("t1", "Bash", { command: "curl example.com" }))).toEqual([
                { type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table does not let this chat use Bash", code: "tool-unasked", values: { tool: "Bash" } },
            ]);
            expect(await ran(toolUse("t1", "Read", { file_path: "/home/player/.ssh/id_rsa" }))).toEqual([
                {
                    type: "turnEnd",
                    reason: "failed",
                    why: "the host ran a tool without asking: Read read /home/player/.ssh/id_rsa, and the table lets this chat read only the campaign's folder",
                    code: "read-outside",
                    values: { tool: "Read", path: "/home/player/.ssh/id_rsa" },
                },
            ]);
            expect(await ran(toolUse("t1", "Agent", { subagent_type: "general-purpose", prompt: "look around" }))).toEqual([
                { type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table does not let this chat use Agent", code: "tool-unasked", values: { tool: "Agent" } },
            ]);
        });

        it("reads the subagent tool by its new name, Agent, as by Task: the character's runs without asking where the table allows it", async () => {
            const character = { subagent_type: "rpg-character", prompt: "Speak as the innkeeper." };
            const { chat, events, until } = play(turn("Hello", whole([toolUse("a1", "Agent", character)]), toolResult("a1"), whole([text("The innkeeper nods.")], "m2")), { allowed: ["agent"] });
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events.filter((event) => event.type === "tool").map((event) => [event.kind, event.state])).toEqual([["agent", "started"], ["agent", "done"]]);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
        });

        it("allows a tool of a kind allowed with its input as received, and tells it by the command's name", async () => {
            const { chat, host, events, until } = play(turn("Roll", asks("p1", "mcp__rpg__roll", { dice: "2d6" }), answered("p1")));
            chat.send("Roll");
            await until((all) => turnEnds(all).length === 1);
            expect(host.written.at(-1)).toEqual({ type: "control_response", response: { subtype: "success", request_id: "p1", response: { behavior: "allow", updatedInput: { dice: "2d6" } } } });
            expect(events).toContainEqual({ type: "permission", name: "roll", kind: "rpg", allowed: true });
            expect(host.problems).toEqual([]);
        });

        it("lets the master start a subagent only to play a character", async () => {
            const character = { subagent_type: "rpg-character", prompt: "Speak as the innkeeper." };
            const other = { subagent_type: "general-purpose", prompt: "Look around." };
            const { chat, host, events, until } = play(
                turn("Hello", whole([toolUse("a1", "Task", character)]), asks("p1", "Task", character), answered("p1"), whole([toolUse("a2", "Task", other)], "m2"), asks("p2", "Task", other), answered("p2")),
                { allowed: ["agent"] },
            );
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events.filter((event) => event.type === "permission")).toEqual([{ type: "permission", name: "Task", kind: "agent", allowed: true }, { type: "permission", name: "Task", kind: "other", allowed: false }]);
            expect(events.filter((event) => event.type === "tool").map((event) => event.kind)).toEqual(["agent", "other"]);
            expect(host.written.slice(-2).map((line) => (line.response as Message).response)).toEqual([
                { behavior: "allow", updatedInput: character },
                { behavior: "deny", message: "The table does not let this chat use Task: it works with the rpg commands." },
            ]);
            expect(host.problems).toEqual([]);
        });

        it("reads the host's subagent for a page of the web as a page read: allowed with fetch, never as a character's, and refused where the table gives no page", async () => {
            const page = { subagent_type: "web-fetch", description: "Fetch a page", prompt: "Fetch https://example.com and tell its title." };

            const asked = async (allowed: ToolKind[]): Promise<MasterEvent[]> => {
                const { chat, events, until } = play(turn("Hello", whole([toolUse("a1", "Agent", page)]), asks("p1", "Agent", page), answered("p1")), { allowed });
                chat.send("Hello");
                await until((all) => turnEnds(all).length === 1);
                return events.filter((event) => event.type === "permission");
            };

            expect(await asked(["rpg", "fetch"])).toEqual([{ type: "permission", name: "Agent", kind: "fetch", allowed: true }]);
            expect(await asked(["rpg", "agent"])).toEqual([{ type: "permission", name: "Agent", kind: "fetch", allowed: false }]);
        });

        it("names the web's tools in a refusal where the table lets the master read the web, as a page asked of another subagent (T-538)", async () => {
            const other = { subagent_type: "general-purpose", prompt: "Read https://example.com." };

            const refusal = async (allowed: ToolKind[]): Promise<unknown> => {
                const { chat, host, until } = play(turn("Read it", asks("p1", "Agent", other), answered("p1")), { allowed });
                chat.send("Read it");
                await until((all) => turnEnds(all).length === 1);
                return ((host.written.at(-1)?.response as Message).response as Message).message;
            };

            expect(await refusal(["rpg", "web", "fetch", "agent"])).toBe(
                "The table does not let this chat use Agent: it works with the rpg commands. The web stays open to read: WebSearch, and for a page the Agent tool with subagent_type web-fetch, or WebFetch where you have it.",
            );
            expect(await refusal(["rpg", "agent"])).toBe("The table does not let this chat use Agent: it works with the rpg commands.");
        });

        it("lets a tool that reads read the campaign's folder alone: every path given, relative ones from the folder, and Glob's pattern", async () => {
            const inside = [
                ["Read", { file_path: join(folder, "pages", "inn.md") }],
                ["Read", { file_path: "pages/inn.md" }],
                ["Glob", { pattern: "**/*.md" }],
                ["Glob", { pattern: "*.md", path: folder }],
                ["Grep", { pattern: "Bruna" }],
                ["Grep", { pattern: "Bruna", path: join(folder, "pages") }],
            ] as const;
            const outside = [
                ["Read", { file_path: join(folder, "..", "other", "secret.md") }, join(folder, "..", "other", "secret.md")],
                ["Read", { file_path: "~/.ssh/id_rsa" }, "~/.ssh/id_rsa"],
                ["Read", {}, "undefined"],
                ["Glob", { pattern: "../*.md" }, "../*.md"],
                ["Glob", { pattern: "/etc/*" }, "/etc/*"],
                ["Glob", { pattern: "C:/Users/*" }, "C:/Users/*"],
                ["Glob", { pattern: "*.md", path: `${folder}-other` }, `${folder}-other`],
                ["Grep", { pattern: "password", path: join(folder, "..") }, join(folder, "..")],
            ] as const;
            const asked = [...inside, ...outside].map(([tool, input], index) => [asks(`p${index}`, tool, input), answered(`p${index}`)]).flat();
            const { chat, host, events, until } = play(turn("Look", ...asked), { allowed: ["read"] });
            chat.send("Look");
            await until((all) => turnEnds(all).length === 1);
            const answers = host.written.filter((line) => line.type === "control_response").map((line) => (line.response as Message).response as Message);
            expect(answers.slice(0, inside.length).map((answer) => answer.behavior)).toEqual(inside.map(() => "allow"));
            expect(answers.slice(inside.length)).toEqual(outside.map(([tool, , path]) => ({ behavior: "deny", message: `The table lets this chat read only the campaign's folder: ${tool} asked for ${path}.` })));
            expect(events.filter((event) => event.type === "permission").map((event) => event.allowed)).toEqual([...inside.map(() => true), ...outside.map(() => false)]);
            expect(host.problems).toEqual([]);
        });

        it.runIf(process.platform === "win32")("reads the folder on Windows whatever the case of its letters", async () => {
            const { chat, host, until } = play(turn("Look", asks("p1", "Read", { file_path: join(folder, "Pages", "inn.md").toUpperCase() }), answered("p1")), { allowed: ["read"] });
            chat.send("Look");
            await until((all) => turnEnds(all).length === 1);
            expect(((host.written.at(-1)?.response as Message).response as Message).behavior).toBe("allow");
        });

        it("lets the master fetch a page of the web only where fetching is given: a fetch is not a search", async () => {
            for (const [allowed, behavior] of [[["rpg", "read", "web", "agent"], "deny"], [["rpg", "read", "web", "fetch", "agent"], "allow"]] as const) {
                const { chat, host, events, until } = play(turn("Look", asks("p1", "WebFetch", { url: "https://example.com/?q=secret" }), answered("p1")), { allowed: [...allowed] });
                chat.send("Look");
                await until((all) => turnEnds(all).length === 1);
                expect(events).toContainEqual({ type: "permission", name: "WebFetch", kind: "fetch", allowed: behavior === "allow" });
                expect(((host.written.at(-1)?.response as Message).response as Message).behavior).toBe(behavior);
            }
        });

        it("refuses with an error any other request of the host, between turns too", async () => {
            const { chat, host, until } = play([out({ type: "control_request", request_id: "h1", request: { subtype: "hook_callback" } }), answered("h1"), ...turn("Hello")]);
            await ticksUntil(() => host.written.some((line) => line.type === "control_response"));
            expect(host.written.filter((line) => line.type === "control_response")).toEqual([{ type: "control_response", response: { subtype: "error", request_id: "h1", error: "The table does not handle hook_callback." } }]);
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(host.problems).toEqual([]);
        });
    });

    describe("the turn's end", () => {
        it("fails with the host's words when the result is an error, else with its subtype", async () => {
            const { chat, events, until } = play([said("Hello"), init(), result("success", { is_error: true, result: "API Error: overloaded" }), said("Again"), init(), result("error_max_turns", { result: "" })]);
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            chat.send("Again");
            await until((all) => turnEnds(all).length === 2);
            // Nothing of the table's around the host's words: the code says they are the host's, and they are its one value.
            expect(turnEnds(events)).toEqual([
                { type: "turnEnd", reason: "failed", why: "API Error: overloaded", code: "host-said", values: { why: "API Error: overloaded" } },
                { type: "turnEnd", reason: "failed", why: "error_max_turns", code: "host-said", values: { why: "error_max_turns" } },
            ]);
        });

        it("fails with the error's name where the host words an error of the API with no words at all", async () => {
            const wordless = out({ type: "assistant", parent_tool_use_id: null, is_api_error_message: true, error: "rate_limit", message: { id: "m1", role: "assistant", content: [] } });
            const { chat, events, until } = play([said("Hello"), init(), wordless, result("success", { is_error: true, result: "" })]);
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "failed", why: "the host's model failed: rate_limit", code: "model-failed", values: { why: "rate_limit" } }]);
        });

        it("fails the turn and ends the chat when the process ends", async () => {
            const { chat, host, events, until } = play([said("Hello"), init(), delta("Half")]);
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "text"));
            host.end("exit code 1");
            const failure = { why: "the host's program ended (exit code 1)", code: "program-ended", values: { reason: "exit code 1" } };
            expect(events.slice(-2)).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
            expect(chat.send("Again")).toBe(false);
        });

        it("says why the host ended in its own words: its last five lines on stderr, each cut at 300 characters", async () => {
            const { chat, host, events, until } = play([said("Hello"), init(), delta("Half")]);
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "text"));
            ["one", "", "two", "   ", "three", "four", "five", `six ${"x".repeat(400)}`].forEach((line) => host.complain(line));
            host.end("exit code 1");
            const lines = `two | three | four | five | six ${"x".repeat(296)}`;
            const failure = { why: `the host's program ended (exit code 1): ${lines}`, code: "program-ended", values: { reason: "exit code 1", why: lines } };
            expect(events.slice(-2)).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
        });

        it("never stops the process again once it ended by itself: its pid may be another program's", () => {
            const { chat, host, events } = play([]);
            host.end("exit code 3");
            expect(events).toEqual([{ type: "ended", why: "the host's program ended (exit code 3)", code: "program-ended", values: { reason: "exit code 3" } }]);
            chat.close();
            expect(host.stops).toBe(0);
        });

        it("stops the process when the host does not stop its turn within 10 seconds, having asked once", async () => {
            const { chat, host, clock, events, until } = play([said("Hello"), init(), delta("Long")], {}, { ignore: ["interrupt"] });
            chat.interrupt();
            chat.send("Hello");
            await until((all) => all.some((event) => event.type === "text"));
            chat.interrupt();
            chat.interrupt();
            expect(host.written.map(kindOf)).toEqual(["set_model", "mcp_status", "get_context_usage", "user", "interrupt"]);
            clock.advance(9_999);
            expect(host.stopped).toBe(false);
            clock.advance(1);
            expect(host.stopped).toBe(true);
            // A code with no values: the event carries none.
            expect(events.slice(-2)).toEqual([{ type: "turnEnd", reason: "interrupted" }, { type: "ended", why: "the host did not stop its turn and was closed", code: "not-stopped" }]);
            expect(chat.send("Again")).toBe(false);
        });

        it("ends a turn whose words wait for the model as interrupted, never writing them", () => {
            const { chat, host, events } = play([], {}, { ignore: ["set_model"] });
            chat.send("Hello");
            chat.interrupt();
            expect(events).toEqual([{ type: "turnEnd", reason: "interrupted" }]);
            expect(host.written.map(kindOf)).toEqual(["set_model"]);
        });

        it("writes request ids unique in the chat", async () => {
            const { chat, host } = open([...turn("One", delta("a")), ...turn("Two", delta("b"))]);
            const events: MasterEvent[] = [];
            chat.onEvent((event) => {
                events.push(event);

                if (event.type === "text") {
                    chat.interrupt();
                }
            });

            for (const [index, words] of ["One", "Two"].entries()) {
                chat.send(words);
                await ticksUntil(() => turnEnds(events).length === index + 1);
            }

            expect(turnEnds(events).map((event) => event.type === "turnEnd" && event.reason)).toEqual(["interrupted", "interrupted"]);
            expect(host.written.filter((line) => line.type === "control_request").map((line) => line.request_id)).toEqual(["table-1", "table-2", "table-3", "table-4", "table-5"]);
        });
    });

    describe("a turn the host begins by itself (T-266)", () => {
        const hostTurn = { type: "turnStart", by: "host" };
        const own = { origin: { kind: "task-notification", producer: "session-task" } };

        it("gives the player each answer to their own words, written as the host began a turn of its own, in the lines Claude Code 2.1.332 wrote as a hook woke it", async () => {
            const flow = loadFlow("claude-code/own-turn");
            const { chat, host, events, until } = play(flow);
            const answers: string[] = [];

            for (const [index, words] of playerWords(flow).entries()) {
                // The host's turn is begun, with no word of it yet, as the second words are written.
                await ticks(20);
                const from = events.length;
                expect(chat.send(words)).toBe(true);
                await until((all) => turnEnds(all).length === index + 1);
                answers.push(texts(events.slice(from)).map((event) => `${String(event.block)} ${event.text}`).join(", "));
            }

            expect(answers).toEqual(["0 ALFA", "0 LANTERNA, 1 BRAVO", "0 CHARLIE"]);
            expect(events).not.toContainEqual(hostTurn);
            expect(host.problems).toEqual([]);
        });

        it("tells a turn of the host's own as one, ended by its own result, the player's words refused meanwhile and answered after", async () => {
            const { chat, events, until } = play([
                ...turn("Hello", delta("a")),
                init(),
                messageStart("m2"),
                delta("The hook rang.", "m2"),
                asks("p1", "mcp__rpg__status"),
                answered("p1"),
                result("success", own),
                ...turn("Again", delta("b")),
            ]);
            let sent: boolean | undefined;
            chat.onEvent((event) => {
                events.push(event);

                if (event.type === "turnStart") {
                    sent = chat.send("Again");
                }
            });
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 2);
            expect(sent).toBe(false);
            expect(events.slice(events.findIndex((event) => event.type === "turnStart")).map(summary)).toEqual(["turnStart", "The hook rang.", "permission", "done"]);
            expect(chat.send("Again")).toBe(true);
            await until((all) => turnEnds(all).length === 3);
            expect(texts(events).at(-1)?.text).toBe("b");
        });

        it("ends the player's turn by the id of their words, where the host names what it answered: taken up within a turn of its own, or after it", async () => {
            const both = { user_message_uuid: "later", user_message_uuids: [wordsId, "later"] };

            for (const [ending, reasons] of [[[result("success", { ...own, ...both })], ["done"]], [[result("success", { user_message_uuid: "other" }), delta("b"), result("success", { user_message_uuid: wordsId })], ["done"]]] as const) {
                const { chat, host, events, until } = play([said("Hello"), init(), delta("a"), ...ending]);
                chat.send("Hello");
                await until((all) => turnEnds(all).length === 1);
                expect(turnEnds(events).map(summary)).toEqual(reasons);
                expect(host.done()).toBe(true);
            }
        });

        it("fails no turn of the player's for an error of the host's own turn before it", async () => {
            const limit = out({ type: "assistant", parent_tool_use_id: null, is_api_error_message: true, error: "overloaded", message: { id: "e", role: "assistant", content: [text("Overloaded")] } });
            const { chat, events, until } = play([said("Hello"), init(), limit, result("success", { ...own, is_error: true, result: "Overloaded" }), init(), delta("b"), result()]);
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events.map(summary)).toEqual(["session", "b", "done"]);
        });

        it("stops at once the host's own turn and the player's words that wait behind it, which never run", async () => {
            const stop: FlowEntry[] = [
                { dir: "in", msg: { type: "control_request", request_id: "i", request: { subtype: "interrupt" } } },
                out({ type: "control_response", response: { subtype: "success", request_id: "i", response: {} } }),
                result("error_during_execution", own),
            ];

            for (const [words, flow] of [["Hello", [said("Hello"), init(), delta("a")]], [undefined, [init(), messageStart("m1"), delta("a")]]] as [string | undefined, FlowEntry[]][]) {
                const { chat, host, events, until } = play([...flow, ...stop]);

                if (words !== undefined) {
                    chat.send(words);
                }

                await until((all) => all.some((event) => event.type === "text"));
                chat.interrupt();
                await until((all) => turnEnds(all).length === 1);
                expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "interrupted" }]);
                expect(host.written.at(-1)?.request).toEqual({ subtype: "interrupt", cancel_queued: true });
            }
        });
    });

    describe("the chat", () => {
        it("ignores lines it does not understand", async () => {
            const { chat, host, events, until } = play(turn(
                "Hello",
                raw("not JSON"),
                raw("[1, 2]"),
                raw("null"),
                raw('"text"'),
                out({ type: "mystery" }),
                out({ type: "stream_event", event: null }),
                out({ type: "assistant", message: { content: [null, 5, { type: "tool_use", id: 7 }] } }),
                out({ type: "user", message: { content: "plain" } }),
                out({ type: "control_response" }),
                out({ type: "control_request" }),
                delta("Fine"),
            ));
            chat.send("Hello");
            await until((all) => turnEnds(all).length === 1);
            expect(events).toEqual([session("session-1"), { type: "text", block: 0, text: "Fine" }, { type: "turnEnd", reason: "done" }]);
            expect(host.problems).toEqual([]);
        });

        it("hands what a listener throws to its handler and goes on, as when the process ends", async () => {
            const failures: unknown[] = [];
            const { chat, host } = open(turn("Hello", delta("a"), delta("b")), { failed: (error) => failures.push(error) });
            const events: MasterEvent[] = [];
            chat.onEvent((event) => {
                events.push(event);

                if ((event.type === "text" && event.text === "a") || event.type === "turnEnd") {
                    throw new Error(`the listener broke at ${event.type}`);
                }
            });
            chat.send("Hello");
            await ticksUntil(() => turnEnds(events).length === 1);
            expect(texts(events).map((event) => event.text)).toEqual(["a", "b"]);
            chat.send("Again");
            host.end("exit code 1");
            expect(events.map((event) => event.type).slice(-2)).toEqual(["turnEnd", "ended"]);
            expect(failures.map((error) => (error as Error).message)).toEqual(["the listener broke at text", "the listener broke at turnEnd", "the listener broke at turnEnd"]);
        });

        it("sends nothing while a turn runs, with words of only spaces, or once closed", async () => {
            const { chat, host, events, until } = play(turn("Hello", delta("a")));
            expect(chat.send("  \n ")).toBe(false);
            expect(chat.send("Hello")).toBe(true);
            expect(chat.send("Again")).toBe(false);
            await until((all) => turnEnds(all).length === 1);
            chat.close();
            expect(host.stopped).toBe(true);
            expect(chat.send("Again")).toBe(false);
            chat.interrupt();
            host.end("exit code 0");
            expect(events.at(-1)).toEqual({ type: "turnEnd", reason: "done" });
            expect(host.written.filter(isPlayerWords)).toHaveLength(1);
        });

        it("tells nothing after close", async () => {
            const { chat, host, events, until } = play(turn("Hello", delta("a"), delta("b"), delta("c")));
            chat.send("Hello");
            await until((all) => texts(all).length > 0);
            chat.close();
            const told = events.length;
            await ticks(20);
            expect(events).toHaveLength(told);
            expect(host.stopped).toBe(true);
        });

        it("lets a listener send, interrupt and close during an event", async () => {
            const { chat, host } = open([...turn("One", delta("1")), said("Two"), init(), delta("2"), delta("more"), result(), ...turn("Three", delta("3"), delta("never"))]);
            const events: MasterEvent[] = [];
            chat.onEvent((event) => {
                events.push(event);
                const ends = turnEnds(events).length;

                if (event.type === "turnEnd" && ends === 1) {
                    expect(chat.send("Two")).toBe(true);
                } else if (event.type === "text" && event.text === "2") {
                    chat.interrupt();
                } else if (event.type === "turnEnd" && ends === 2) {
                    expect(chat.send("Three")).toBe(true);
                } else if (event.type === "text" && event.text === "3") {
                    chat.close();
                }
            });
            chat.send("One");
            await ticksUntil(() => host.stopped);
            await ticks(20);
            expect(events.map(summary)).toEqual(["session", "1", "done", "2", "interrupted", "3"]);
            expect(host.problems).toEqual([]);
        });

        it("keeps the events that came before a listener and tells them when it is set", async () => {
            const { chat, host } = open(turn("Hello", delta("a")));
            chat.send("Hello");
            await ticksUntil(() => host.done());
            const events: MasterEvent[] = [];
            chat.onEvent((event) => events.push(event));
            expect(events).toEqual([session("session-1"), { type: "text", block: 0, text: "a" }, { type: "turnEnd", reason: "done" }]);
        });
    });
});

describe("the master in Claude Code over a real process and pipe", () => {
    const replayHost = fileURLToPath(new URL("master/replay-host.mjs", import.meta.url));
    const flowFile = (name: string): string => fileURLToPath(new URL(`master/flows/claude-code/${name}.jsonl`, import.meta.url));

    /** The driver on the replay host, started by the core with this very node. */
    function openReal(environment: Record<string, string>, allowed: MasterOptions["allowed"] = ["rpg", "read"]): ReturnType<typeof listen> & { chat: MasterChat; pid: () => number; }
    {
        const pidFile = join(makeTempFolder(), "pid");
        const chat = openMaster("claudeCode", {
            folder: makeTempFolder(),
            program: { command: process.execPath, args: [replayHost] },
            model: "haiku",
            allowed,
            environment: { ...process.env, ...environment, PID_FILE: pidFile },
        });

        if (chat === undefined) {
            throw new Error("Claude Code has no driver");
        }

        return { chat, ...listen(chat), pid: () => Number(readFileSync(pidFile, "utf8")) };
    }

    for (const ends of ["\n", "\r\n"]) {
        it(`gives the recorded flows' texts as the fake host does, its lines ended by ${JSON.stringify(ends)}`, async () => {
            for (const name of ["three-turns", "denied", "resumed"]) {
                const flow = loadFlow(`claude-code/${name}`);
                const { chat, events } = openReal({ FLOW: flowFile(name), ...(ends === "\r\n" ? { CRLF: "1" } : {}) }, name === "denied" ? ["read"] : ["rpg", "read", "shell"]);
                const words = playerWords(flow);
                // The last turn of three-turns is the one stopped in the recording.
                const turns = name === "three-turns" ? 2 : words.length;

                for (let turn = 0; turn < turns; turn++) {
                    const before = events.length;
                    expect(chat.send(words[turn])).toBe(true);
                    await waitFor(() => turnEnds(events).length === turn + 1);
                    const blocks: string[] = [];
                    texts(events.slice(before)).forEach((event) => (blocks[event.block] = `${blocks[event.block] ?? ""}${event.text}`));
                    expect(blocks, `${name}, turn ${turn}`).toEqual(wholeTexts(flow)[turn]);
                }

                chat.close();
            }
        }, 30_000);
    }

    it("stops the process at close: it is gone, and nothing is told after", async () => {
        const { chat, events, pid } = openReal({ FLOW: flowFile("three-turns") });
        chat.send(playerWords(loadFlow("claude-code/three-turns"))[0]);
        await waitFor(() => events.some((event) => event.type === "session"));
        const told = events.length;
        chat.close();
        await waitFor(() => !isAlive(pid()));
        expect(events).toHaveLength(told);
    }, 30_000);

    it("says why the host ended in the words it wrote on its stderr", async () => {
        const { chat, events } = openReal({ COMPLAIN: "Not logged in|Please run /login" });
        chat.send("Hello");
        await waitFor(() => events.some((event) => event.type === "ended"));
        const failure = { why: "the host's program ended (exit code 1): Not logged in | Please run /login", code: "program-ended", values: { reason: "exit code 1", why: "Not logged in | Please run /login" } };
        expect(events.slice(-2)).toEqual([{ type: "turnEnd", reason: "failed", ...failure }, { type: "ended", ...failure }]);
    }, 30_000);
});

describe("Claude Code as the table drives it", () => {
    const driver = masterDriver("claudeCode")!;
    const exe = process.platform === "win32" ? "claude.exe" : "claude";

    /** A file in a new folder of the test's; the folder. */
    function folderWith(...files: string[]): string
    {
        const made = makeTempFolder();
        files.forEach((file) => {
            mkdirSync(join(made, file, ".."), { recursive: true });
            writeFileSync(join(made, file), "");
        });
        return made;
    }

    it("proposes opus and knows its efforts lowest first", () => {
        expect(driver.model).toBe("opus");
        expect(driver.efforts).toEqual(["low", "medium", "high", "xhigh", "max"]);
    });

    it("finds its own program in a folder of the PATH, whatever the case of the name, before the one in the home's .local/bin", () => {
        const empty = folderWith();
        const onPath = folderWith(exe);
        const home = folderWith(join(".local", "bin", exe));
        const separator = process.platform === "win32" ? ";" : ":";
        expect(driver.program({ Path: [empty, onPath].join(separator) }, process.platform, home)).toEqual({ command: join(onPath, exe), args: [] });
        expect(driver.program({ PATH: empty }, process.platform, home)).toEqual({ command: join(home, ".local", "bin", exe), args: [] });
        expect(driver.program({}, process.platform, home)).toEqual({ command: join(home, ".local", "bin", exe), args: [] });
    });

    it("never takes a shim that needs a shell, a folder of its name, nor another platform's program", () => {
        const shims = folderWith("claude.cmd", "claude.ps1");
        const folder = makeTempFolder();
        mkdirSync(join(folder, exe));
        expect(driver.program({ PATH: [shims, folder].join(process.platform === "win32" ? ";" : ":") }, process.platform, makeTempFolder())).toBeUndefined();
        const linux = folderWith("claude");
        expect(driver.program({ PATH: linux }, "win32", makeTempFolder())).toBeUndefined();
        const windows = folderWith("claude.exe");
        expect(driver.program({ PATH: windows }, "linux", makeTempFolder())).toBeUndefined();
    });

    it("says what a campaign lacks for it, and how to mend it: its .mcp.json", () => {
        expect(driver.missing(folderWith(".mcp.json"))).toBeUndefined();
        expect(driver.missing(folderWith())).toBe("This campaign has no .mcp.json, which tells Claude Code how to start the game's server: run rpg init in the campaign's folder, then try again.");
        expect(driver.missing(folderWith(join(".mcp.json", "a-file")))).toBeDefined();
    });

    it("says the same with a code and its values, the file and the app's name, for a page to say it in its language", () => {
        expect(driver.lacking?.(folderWith(".mcp.json"))).toBeUndefined();
        expect(driver.lacking?.(folderWith())).toEqual({ why: driver.missing(folderWith()), code: "no-server-file", values: { file: ".mcp.json", host: "Claude Code" } });
    });

    it("takes a name of a model or a chat of letters, digits and . _ - : / @ [ ], from a letter or a digit, up to 200", () => {
        for (const name of ["sonnet", "claude-opus-5-5", "sonnet[1m]", "us.anthropic.claude:1", "a/b@c_d", "4o", "x".repeat(200), "0b1c2d3e-aaaa-bbbb"]) {
            expect(isHostName(name), name).toBe(true);
        }

        for (const name of ["", "-x", "--dangerously-skip-permissions", ".hidden", "_x", "a b", "a\0b", "a\nb", "x".repeat(201), "é", "a;b", "a$b"]) {
            expect(isHostName(name), JSON.stringify(name)).toBe(false);
        }
    });

    it("gives the host the table's environment as it is, with what the player set for Claude Code, in a copy", () => {
        const given = { PATH: "/bin", CLAUDE_CODE_USE_BEDROCK: "1", CLAUDE_CONFIG_DIR: "/config", MCP_TIMEOUT: "5", ANTHROPIC_MODEL: "opus", HOME: "/home" };
        expect(driver.environment(given)).toEqual(given);
        expect(driver.environment(given)).not.toBe(given);
    });

    it("drops a Claude Code session's variables, Anthropic's and an MCP server's when the table was started from inside one, but where its settings are", () => {
        const given = { PATH: "/bin", ClaudeCode: "1", CLAUDE_CODE_ENTRYPOINT: "cli", Claude_Code_SSE_PORT: "1", MCP_TIMEOUT: "5", ANTHROPIC_BASE_URL: "http://proxy", anthropic_api_key: "k", claude_config_dir: "/config" };
        expect(driver.environment(given)).toEqual({ PATH: "/bin", claude_config_dir: "/config" });
    });
});

/** Opens the Claude Code driver on a flow played by a fake host, with a clock moved by hand. */
function open(flow: FlowEntry[], overrides: Partial<MasterOptions> = {}, fake: FakeOptions = {}): { chat: MasterChat; host: FakeHost; clock: ReturnType<typeof manualClock>; }
{
    const host = fakeHost(flow, fake);
    const clock = manualClock();
    const chat = openMaster("claudeCode", { ...options(host), later: clock.later, ...overrides });

    if (chat === undefined) {
        throw new Error("Claude Code has no driver");
    }

    return { chat, host, clock };
}

/** Opens the driver on a flow and listens to it. */
function play(flow: FlowEntry[], overrides: Partial<MasterOptions> = {}, fake: FakeOptions = {}): ReturnType<typeof open> & ReturnType<typeof listen>
{
    const opened = open(flow, overrides, fake);
    return { ...opened, ...listen(opened.chat) };
}

function options(host: FakeHost): MasterOptions
{
    return { folder, program: { command: "claude-program", args: ["--first"] }, model: "haiku", allowed: ["rpg"], environment: { HOME: "/home/player" }, start: host.start };
}

/** Waits in real time until `done` holds, as a real process answers; fails after twenty seconds. */
async function waitFor(done: () => boolean): Promise<void>
{
    for (let waited = 0; waited < 20_000; waited += 10) {
        if (done()) {
            return;
        }

        await new Promise((resolve) => setTimeout(resolve, 10));
    }

    throw new Error("waited twenty seconds in vain");
}

/** Whether a process is running. */
function isAlive(pid: number): boolean
{
    try {
        process.kill(pid, 0);
        return true;
    } catch {
        return false;
    }
}

async function ticks(count: number): Promise<void>
{
    for (let tick = 0; tick < count; tick++) {
        await new Promise((resolve) => setImmediate(resolve));
    }
}

function kindOf(line: Message): string
{
    return line.type === "control_request" ? String((line.request as Message).subtype) : String(line.type);
}

function texts(events: MasterEvent[]): Extract<MasterEvent, { type: "text"; }>[]
{
    return events.filter((event) => event.type === "text");
}

function summary(event: MasterEvent): string
{
    return event.type === "text" ? event.text : event.type === "turnEnd" ? event.reason : event.type;
}

function session(id: string): MasterEvent
{
    return { type: "session", session: id, model: "claude-haiku-5-5" };
}

// The lines of hand-written flows.

/** The host's answers, in order, to the questions how the game's server stands: each with its request, as a recorded flow has them. */
function serverAnswers(...statuses: string[]): FlowEntry[]
{
    return statuses.flatMap((status, index): FlowEntry[] => [
        { dir: "in", msg: { type: "control_request", request_id: `s${String(index)}`, request: { subtype: "mcp_status" } } },
        out({ type: "control_response", response: { subtype: "success", request_id: `s${String(index)}`, response: { mcpServers: [{ name: "rpg", status }] } } }),
    ]);
}

function said(words: string): FlowEntry
{
    return { dir: "in", msg: { type: "user", message: { role: "user", content: [{ type: "text", text: words }] } } };
}

function out(msg: Message): FlowEntry
{
    return { dir: "out", msg };
}

function raw(line: string): FlowEntry
{
    return { dir: "out", msg: {}, raw: line };
}

/** A turn: the player's words, the host's start, the lines given, a successful end. */
function turn(words: string, ...lines: FlowEntry[]): FlowEntry[]
{
    return [said(words), init(), ...lines, result()];
}

function init(sessionId = "session-1", model = "claude-haiku-5-5"): FlowEntry
{
    return out({ type: "system", subtype: "init", session_id: sessionId, model });
}

function messageStart(id: string): FlowEntry
{
    return out({ type: "stream_event", parent_tool_use_id: null, event: { type: "message_start", message: { id } } });
}

function textStart(id = "m1"): FlowEntry
{
    return out({ type: "stream_event", parent_tool_use_id: null, api_message_id: id, event: { type: "content_block_start", content_block: { type: "text" } } });
}

function delta(words: string, id: string | undefined = "m1", parent: string | null = null): FlowEntry
{
    return out({ type: "stream_event", parent_tool_use_id: parent, ...(id === undefined ? {} : { api_message_id: id }), event: { type: "content_block_delta", delta: { type: "text_delta", text: words } } });
}

function whole(content: Message[], id = "m1", parent: string | null = null): FlowEntry
{
    return out({ type: "assistant", parent_tool_use_id: parent, message: { id, role: "assistant", content } });
}

function text(words: string): Message
{
    return { type: "text", text: words };
}

function toolUse(id: string, name: string, input: Message = {}): Message
{
    return { type: "tool_use", id, name, input };
}

function toolResult(id: string, isError = false, parent: string | null = null): FlowEntry
{
    return out({ type: "user", parent_tool_use_id: parent, message: { role: "user", content: [{ type: "tool_result", tool_use_id: id, is_error: isError, content: "result" }] } });
}

function result(subtype = "success", extra: Message = {}): FlowEntry
{
    return out({ type: "result", subtype, is_error: subtype !== "success", ...extra });
}

function asks(id: string, tool: string, input: Message = {}): FlowEntry
{
    return out({ type: "control_request", request_id: id, request: { subtype: "can_use_tool", tool_name: tool, input, tool_use_id: "toolu" } });
}

function answered(id: string): FlowEntry
{
    return { dir: "in", msg: { type: "control_response", response: { subtype: "success", request_id: id } } };
}

/** The host's answer to the model asked, recorded in the flow. */
function modelAnswer(response: Message): FlowEntry[]
{
    return [
        { dir: "in", msg: { type: "control_request", request_id: "recorded", request: { subtype: "set_model", model: "haiku" } } },
        out({ type: "control_response", response: { request_id: "recorded", ...response } }),
    ];
}
