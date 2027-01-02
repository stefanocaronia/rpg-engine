import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { masterDriver, type MasterEvent, type MasterOptions, openMaster, refusalBefore, type TableLimits, tableLimits, type ToolKind } from "../src/master/index.ts";
import { approval } from "../src/server/approver.ts";
import { checklist, type Scenario } from "./master/checklist.ts";
import { fakeAgent, type FakeAgentOptions, isModelSetting, isPrompt, joinedTexts, promptWords } from "./master/fake-agent.ts";
import { type FakeHost, type FlowEntry, listen, loadFlow, manualClock, turnEnds } from "./master/fake-host.ts";
import { makeTempFolder } from "./support.ts";

type Message = Record<string, unknown>;

// No session of Antigravity was recorded, only its handshake (agy 1.5.14): the flows here are that handshake, then sessions in the protocol's shapes, its
// models listed apart from the options of configuration, as the protocol's models field has them.
const handshake = loadFlow("antigravity/handshake");
const folder = "/campaigns/test";
const model = "gemini-3-pro";
const session = "agy-session-1";

checklist({
    host: "Antigravity",
    open: (scenario) => {
        const flow = flows[scenario]();
        const resumed = scenario === "resumed" ? session : undefined;
        const { chat, host } = open(flow, { allowed: scenario === "refused" ? ["read"] : ["rpg", "read"], ...(resumed === undefined ? {} : { session: resumed }) });
        return { chat, host, turns: promptWords(flow), texts: joinedTexts(flow), ...(resumed === undefined ? {} : { session: resumed }), interruptTurn: 0 };
    },
    isModelRequest: isModelSetting,
    isPlayerWords: isPrompt,
});

describe("the master in Antigravity", () => {
    it("starts as agy acp after its own arguments, in the campaign's folder, and passes no MCP server: the campaign's own gives rpg", async () => {
        const { host, until } = play(flows.prose());
        await until(() => host.written.length >= 3);
        expect(host.started?.args).toEqual(["--first", "acp"]);
        expect(host.started?.options.cwd).toBe(folder);
        expect(host.written[1]).toMatchObject({ method: "session/new", params: { cwd: folder, mcpServers: [] } });
    });

    it("plays the handshake as recorded, then sets the model by the protocol's own call before the player's words", async () => {
        const { chat, host, events, until } = play(flows.prose());
        chat.send("Hello");
        await until(() => turnEnds(events).length === 1);
        expect(host.written.map((message) => message.method)).toEqual(["initialize", "session/new", "session/set_model", "session/prompt"]);
        expect(host.written[2].params).toEqual({ sessionId: session, modelId: model });
        expect(events[0]).toEqual({ type: "session", session, model, efforts: [] });
        expect(host.problems).toEqual([]);
    });

    it("tells the tokens of the session's context after each request, and none of a 0 (D-618)", async () => {
        const usage = (used: number): FlowEntry => update({ sessionUpdate: "usage_update", used, size: 1_048_576 });
        const { chat, events, until } = play([...handshake, ...newSession(), ...turn("Hello", usage(30_000), text("The rain falls.", "m1"), usage(0), usage(31_500))]);
        chat.send("Hello");
        await until(() => turnEnds(events).length === 1);
        expect(events.filter((event) => event.type === "context")).toEqual([{ type: "context", used: 30_000 }, { type: "context", used: 31_500 }]);
    });

    it("takes a chat up with session/load, which replays nothing, and sets the model again", async () => {
        const { chat, host, events, until } = play(flows.resumed(), { session });
        chat.send("Again");
        await until(() => turnEnds(events).length === 1);
        expect(host.written.map((message) => message.method)).toEqual(["initialize", "session/load", "session/set_model", "session/prompt"]);
        expect(host.written[1].params).toEqual({ cwd: folder, mcpServers: [], sessionId: session });
        expect(events.filter((event) => event.type === "text").map((event) => event.type === "text" && event.text).join("")).toBe("Welcome back.");
    });

    it("ends the chat with the agent's words when it does not take the model", async () => {
        const { chat, events, until } = play(flows.prose(), {}, { failing: ["session/set_model"] });
        chat.send("Hello");
        await until(() => events.some((event) => event.type === "ended"));
        expect(events.at(-1)).toEqual({ type: "ended", why: `the host did not take the model ${model}: session/set_model failed`, code: "model-not-taken", values: { model, why: "session/set_model failed" } });
    });

    it("never sends words while a turn runs, which the agent would take to steer it: the next words wait for the turn's end", async () => {
        const { chat, host, events, until } = play(flows.prose());
        chat.send("Hello");
        await until(() => host.written.some(isPrompt));
        expect(chat.send("And also this")).toBe(false);
        await until(() => turnEnds(events).length === 1);
        expect(host.written.filter(isPrompt)).toHaveLength(1);
    });

    it("reads its own tools by name, a command of rpg by every name a host gives it, and other tools by the protocol's kinds, which a name never overrides where they act", async () => {
        const inside = [{ path: join(folder, "campaign.yaml") }];
        const tools = [
            call("c1", { title: "rpg: status", kind: "other" }),
            call("c2", { name: "mcp__rpg__roll", kind: "other" }),
            call("c3", { name: "rpg_scene", kind: "other" }),
            // As agy 1.5.17 names one with many sessions in a process, with a suffix or none (Chesspal, 2026-11-26).
            call("c3a", { name: "mcp_rpg_move_0a1b2c3d", kind: "other" }),
            call("c3b", { name: "mcp_rpg_look", kind: "other" }),
            call("c4", { title: "Read campaign.yaml", kind: "read", locations: inside }),
            call("c5", { title: "Fetch a page", kind: "fetch" }),
            call("c6", { name: "call_mcp_tool", kind: "other", rawInput: { ServerName: "rpg", ToolName: "advance" } }),
            call("c7", { name: "read_file", kind: "read", rawInput: { Path: "C:\\Users\\player\\.gemini\\antigravity-cli\\mcp\\rpg\\advance.json" } }),
            call("c8", { name: "read_file", kind: "other", rawInput: { Path: join(folder, "campaign.yaml") } }),
            call("c9", { title: "rpg/steal", kind: "execute" }),
            call("c10", { title: "rpg: write", kind: "edit" }),
            call("c11", { name: "run_command", kind: "other" }),
            call("c12", { name: "write_file", kind: "other" }),
            call("c13", { name: "call_mcp_tool", kind: "other", rawInput: { ServerName: "jira", ToolName: "search" } }),
            call("c14", { name: "invoke_subagent", kind: "other", rawInput: {} }),
            call("c15", { title: "Think", kind: "think" }),
            call("c16", { title: "Plan mode", kind: "switch_mode" }),
        ].flat();
        const { chat, events, until } = play([...handshake, ...newSession(), ...turn("Hello", ...tools)], { allowed: ["rpg", "read", "fetch", "shell", "write", "agent"] });
        chat.send("Hello");
        await until(() => turnEnds(events).length === 1);
        const done = events.filter((event) => event.type === "tool" && event.state === "done").map((event) => event.type === "tool" && [event.name, event.kind]);
        expect(done).toEqual([
            ["status", "rpg"],
            ["roll", "rpg"],
            ["scene", "rpg"],
            ["move", "rpg"],
            ["look", "rpg"],
            ["Read campaign.yaml", "read"],
            ["Fetch a page", "fetch"],
            ["advance", "rpg"],
            ["read_file", "rpg"],
            ["read_file", "read"],
            ["rpg/steal", "shell"],
            ["rpg: write", "write"],
            ["run_command", "shell"],
            ["write_file", "write"],
            ["call_mcp_tool", "other"],
        ]);
        expect(turnEnds(events)).toEqual([
            { type: "turnEnd", reason: "failed", why: "the host ran a tool without asking: the table does not let this chat use call_mcp_tool", code: "tool-unasked", values: { tool: "call_mcp_tool" } },
        ]);
        expect(events.filter((event) => event.type === "permission")).toEqual([]);
    });

    it("reads a subagent, a thought and a switch of mode as of kind other, never allowed", async () => {
        const asked = async (toolCall: Message): Promise<MasterEvent[]> => {
            const { chat, events, until } = play([...handshake, ...newSession(), ...turn("Hello", ...permission(toolCall, "reject"))], { allowed: ["rpg", "read", "agent", "shell", "write", "fetch", "web"] });
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            return events.filter((event) => event.type === "permission");
        };

        expect(await asked({ name: "invoke_subagent", kind: "other", rawInput: { subagents: [{ type_name: "rpg-character" }] } })).toEqual([{ type: "permission", name: "invoke_subagent", kind: "other", allowed: false }]);
        expect(await asked({ title: "Think", kind: "think", rawInput: {} })).toEqual([{ type: "permission", name: "Think", kind: "other", allowed: false }]);
        expect(await asked({ title: "Bypass permissions", kind: "switch_mode", rawInput: {} })).toEqual([{ type: "permission", name: "Bypass permissions", kind: "other", allowed: false }]);
    });

    // agy 1.5.27 asks, in the master's session, for the send_message by which a subagent answers its parent; refused, it cancels the subagent (T-243).
    it("lets a subagent's answer come to the master by send_message, and refuses a message to anyone else", async () => {
        const asked = async (recipient: string, chosen: string): Promise<MasterEvent[]> => {
            const message = { name: "send_message", kind: "other", rawInput: { Message: "Says: «Only the lantern.»", Recipient: recipient } };
            const { chat, host, events, until } = play([...handshake, ...newSession(), ...turn("Ask Olimpia", ...permission(message, chosen))], { allowed: ["rpg", "agent"] });
            chat.send("Ask Olimpia");
            await until(() => turnEnds(events).length === 1);
            expect(host.problems).toEqual([]);
            return events.filter((event) => event.type === "permission");
        };

        expect(await asked(session, "allow-once")).toEqual([{ type: "permission", name: "send_message", kind: "agent", allowed: true }]);
        expect(await asked("a-subagent", "reject")).toEqual([{ type: "permission", name: "send_message", kind: "other", allowed: false }]);
    });

    // agy 1.5.27 asks, in the master's session, for the painter's generate_image and for its own search_web, of kinds other and search (T-243, t243-2).
    it("lets the painter make a picture and the master search the web, as the table's kinds image and web", async () => {
        const asked = async (toolCall: Message): Promise<MasterEvent[]> => {
            const { chat, host, events, until } = play([...handshake, ...newSession(), ...turn("Show me", ...permission(toolCall, "allow-once"))], { allowed: ["rpg", "web", "fetch", "agent", "image"] });
            chat.send("Show me");
            await until(() => turnEnds(events).length === 1);
            expect(host.problems).toEqual([]);
            return events.filter((event) => event.type === "permission");
        };

        const picture = { name: "generate_image", kind: "other", title: "Run generate_image", rawInput: { AspectRatio: "1:1", ImageName: "slate", Prompt: "A slate with scratches." } };
        const search = { name: "search_web", kind: "search", title: 'search "artesian well" on Web', rawInput: { domain: "it.wikipedia.org", query: "artesian well" } };
        expect(await asked(picture)).toEqual([{ type: "permission", name: "generate_image", kind: "image", allowed: true }]);
        expect(await asked(search)).toEqual([{ type: "permission", name: "search_web", kind: "web", allowed: true }]);
    });

    describe("recorded turns (agy 1.5.17, gemini-3.8-flash)", () => {
        // The table's own kinds.
        const tableKinds: MasterOptions["allowed"] = ["rpg", "web", "fetch", "agent", "image"];

        function playRecorded(name: string): ReturnType<typeof play> & { flow: FlowEntry[]; }
        {
            const flow = loadFlow(`antigravity/${name}`);
            const opened = play(flow, { model: "gemini-3.8-flash", allowed: tableKinds });
            opened.chat.send(promptWords(flow)[0]);
            return { ...opened, flow };
        }

        const done = (events: MasterEvent[]): (string | ToolKind)[][] => events.flatMap((event) => (event.type === "tool" && event.state === "done" ? [[event.name, event.kind]] : []));

        it("reads rpg's commands through call_mcp_tool, the descriptions and the answers of the chat it reads in its folder, and the painter it starts; the shell is refused", async () => {
            const { events, host, until } = playRecorded("picture-by-subagent");
            await until(() => turnEnds(events).length === 1);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
            expect(done(events).filter(([, kind]) => kind !== "rpg")).toEqual([["invoke_subagent", "agent"]]);
            expect(done(events).filter(([name]) => name === "read_file")).toHaveLength(4);
            expect(events.filter((event) => event.type === "permission")).toEqual([{ type: "permission", name: "run_command", kind: "shell", allowed: false }]);
            expect(host.problems).toEqual([]);
        });

        it("ends the turn as agy does when its shell is refused, with no word of the master's", async () => {
            const { events, host, until } = playRecorded("denied-command-ends-turn");
            await until(() => turnEnds(events).length === 1);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
            expect(events.filter((event) => event.type === "text")).toEqual([]);
            expect(events.filter((event) => event.type === "permission")).toEqual([{ type: "permission", name: "run_command", kind: "shell", allowed: false }]);
            expect(host.problems).toEqual([]);
        });

        it("lets the character's agent start, be listed and stopped, and tells the master's words around it, in the turn after one its shell ended", async () => {
            const { chat, events, host, until, flow } = playRecorded("voice-subagent-stop-hook-waits");
            await until(() => turnEnds(events).length === 1);
            expect(chat.send(promptWords(flow)[1])).toBe(true);
            await until(() => host.done());
            expect(done(events).filter(([, kind]) => kind !== "rpg")).toEqual([["invoke_subagent", "agent"], ["manage_subagents", "agent"], ["manage_subagents", "agent"]]);
            expect(events.filter((event) => event.type === "text").map((event) => event.type === "text" && event.text).join("")).toBe(joinedTexts(flow)[1].join(""));
            // Its Stop hook held the prompt's answer past the recording's end.
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
            expect(host.problems).toEqual([]);
        });

        // The tool lines of a turn at the table (agy, 2026-11-26), the chat's words replaced: the master waits for the painter with a timer, then asks its task.
        const waiting = loadFlow("antigravity/picture-waits-with-schedule");

        /** The waiting flow in a turn, the timer's or the task's input as given; the tools that ended, and the turn's end. */
        const waited = async (tool?: "schedule" | "manage_task", input?: Message): Promise<{ done: (string | ToolKind)[][]; ends: MasterEvent[]; }> => {
            const flow = waiting.map((entry) => {
                const update = (entry.msg.params as Message).update as Message;
                return update.name === tool ? { ...entry, msg: { ...entry.msg, params: { sessionId: session, update: { ...update, rawInput: input } } } } : entry;
            });
            const { chat, events, until } = play([...handshake, ...newSession(), ...turn("Paint the inn", ...flow)], { model: "gemini-3.8-flash", allowed: tableKinds });
            chat.send("Paint the inn");
            await until(() => turnEnds(events).length === 1);
            return { done: done(events).filter(([, kind]) => kind !== "rpg"), ends: turnEnds(events) };
        };

        it("lets the master wait for the painter with a timer that wakes it once, and look at its task", async () => {
            expect(await waited()).toEqual({
                done: [["invoke_subagent", "agent"], ["manage_subagents", "agent"], ["manage_subagents", "agent"], ["manage_task", "agent"], ["schedule", "agent"]],
                ends: [{ type: "turnEnd", reason: "done" }],
            });
        });

        it("keeps a turn it began by itself open while a timer of that turn runs, past the silence that ends one; then ends it after the silence", async () => {
            const clock = manualClock();
            const host = fakeAgent([...handshake, ...newSession(), ...turn("Paint the inn")]);
            const chat = openMaster("antigravity", { folder, program: { command: "agy-program", args: [] }, model, allowed: tableKinds, environment: {}, start: host.start, later: clock.later })!;
            const { events, until } = listen(chat);
            chat.send("Paint the inn");
            await until(() => turnEnds(events).length === 1);

            const timer = { name: "schedule", kind: "other", title: "Run schedule", rawInput: { DurationSeconds: 60, Prompt: "Check if subagent has completed." } };
            host.says(update({ sessionUpdate: "tool_call", toolCallId: "s1", status: "in_progress", ...timer }).msg);
            await until((all) => all.some((event) => event.type === "turnStart"));
            clock.advance(59_000);
            expect(turnEnds(events)).toHaveLength(1);

            host.says(update({ sessionUpdate: "tool_call_update", toolCallId: "s1", status: "completed", ...timer }).msg);
            await until((all) => all.some((event) => event.type === "tool" && event.state === "done"));
            clock.advance(20_000);
            expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }, { type: "turnEnd", reason: "done" }]);
        });

        it("refuses a timer with any field beside its wait and its words, as one that repeats, and a look at a task by an action not seen", async () => {
            const stopped = (name: string): MasterEvent[] => [
                { type: "turnEnd", reason: "failed", why: `the host ran a tool without asking: the table does not let this chat use ${name}`, code: "tool-unasked", values: { tool: name } },
            ];
            expect((await waited("schedule", { DurationSeconds: 10, Prompt: "Check again.", Recurring: true })).ends).toEqual(stopped("schedule"));
            expect((await waited("schedule", { DurationSeconds: "10", Prompt: "Check again." })).ends).toEqual(stopped("schedule"));
            expect((await waited("manage_task", { Action: "cancel", TaskId: `${session}/task-40` })).ends).toEqual(stopped("manage_task"));
            expect((await waited("manage_task", { Action: "kill", TaskId: "another-session/task-40" })).ends).toEqual(stopped("manage_task"));
            expect((await waited("manage_task", { Action: "kill" })).ends).toEqual(stopped("manage_task"));
        });

        it("lets the master set a timer that says what wakes it, as agy 1.5.24 does (2026-12-07)", async () => {
            expect((await waited("schedule", { DurationSeconds: 60, Prompt: "Subagent completed or timer fired.", TimerCondition: "any" })).ends).toEqual([{ type: "turnEnd", reason: "done" }]);
        });

        it("lets the master end a task of its own chat, as its timer once the subagent answered (agy, 2026-11-28)", async () => {
            expect((await waited("manage_task", { Action: "kill", TaskId: `${session}/task-4` })).ends).toEqual([{ type: "turnEnd", reason: "done" }]);
        });

        it("holds what is not the chat's own to the table's limits: another chat's answers, another subagent, another server, another action", async () => {
            const answers = (chat: string, file = "output.txt"): string => `/home/player/.gemini/antigravity-cli/brain/${chat}/.system_generated/steps/2/${file}`;
            const tools = [
                call("c1", { name: "read_file", kind: "read", rawInput: { Path: answers(session) } }),
                // A picture an answer gave, as the inbox's, kept beside it and read again (agy, 2026-12-06).
                call("c0", { name: "read_file", kind: "read", rawInput: { Path: answers(session, "media_0.png") } }),
                call("c2", { name: "invoke_subagent", kind: "other", rawInput: { TypeName: "general", Role: "Helper", Prompt: "Look around" } }),
                call("c3", { name: "manage_subagents", kind: "other", rawInput: { Action: "send" } }),
                call("c4", { name: "call_mcp_tool", kind: "execute", rawInput: { ServerName: "jira", ToolName: "search" } }),
                call("c5", { name: "read_file", kind: "read", rawInput: { Path: answers("another-chat") } }),
            ].flat();
            // Every kind allowed, but reading outside the campaign: only the kinds tell what each is.
            const { chat, events, until } = play([...handshake, ...newSession(), ...turn("Hello", ...tools)], { allowed: ["rpg", "read", "agent", "other"] });
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(done(events)).toEqual([["read_file", "rpg"], ["read_file", "rpg"], ["invoke_subagent", "other"], ["manage_subagents", "other"], ["call_mcp_tool", "other"], ["read_file", "read"]]);
            expect(turnEnds(events)).toEqual([{
                type: "turnEnd",
                reason: "failed",
                why: `the host ran a tool without asking: read_file read ${answers("another-chat")}, and the table lets this chat read only the campaign's folder`,
                code: "read-outside",
                values: { tool: "read_file", path: answers("another-chat") },
            }]);
        });

        it("lets its own reading read the player's files in the folder given as readable, the inbox (D-589 (2)), never a page beside it", async () => {
            const read = (id: string, path: string): FlowEntry[] => call(id, { name: "read_file", kind: "read", rawInput: { Path: path } });
            const inbox = join(folder, "inbox");
            const given = play([...handshake, ...newSession(), ...turn("Hello", ...read("c1", join(inbox, "Gemma", "map.pdf")), ...read("c2", "inbox/notes.md"))], { readable: [inbox] });
            given.chat.send("Hello");
            await given.until(() => turnEnds(given.events).length === 1);
            expect(turnEnds(given.events)).toEqual([{ type: "turnEnd", reason: "done" }]);

            for (const path of [join(folder, "world", "villain.md"), join(inbox, "..", "world", "villain.md")]) {
                const beside = play([...handshake, ...newSession(), ...turn("Hello", ...read("c1", path))], { readable: [inbox] });
                beside.chat.send("Hello");
                await beside.until(() => turnEnds(beside.events).length === 1);
                // The path it read is said, for the table's log to tell what it was.
                expect(turnEnds(beside.events)).toEqual([{
                    type: "turnEnd",
                    reason: "failed",
                    why: `the host ran a tool without asking: the table does not let this chat use read_file, which read ${path}`,
                    code: "tool-unasked",
                    values: { tool: "read_file", path },
                }]);
            }
        });
    });

    it("refuses a session it is not signed in for, saying how to sign in", async () => {
        const { chat, events, until } = play([
            ...handshake,
            { dir: "in", msg: { jsonrpc: "2.0", id: 2, method: "session/new", params: {} } },
            { dir: "out", msg: { jsonrpc: "2.0", id: 2, error: { code: -32000, message: "Authentication required" } } },
        ]);
        chat.send("Hello");
        await until(() => events.some((event) => event.type === "ended"));
        expect(events.at(-1)).toEqual({
            type: "ended",
            why: "the host did not open the chat: Authentication required: open Antigravity on this computer and sign in there, then try again",
            code: "signin",
            values: { host: "Antigravity", why: "Authentication required" },
        });
    });

    it("answers a permission by the tool's kind, and a read by its paths", async () => {
        const asked = async (toolCall: Message, chosen: string): Promise<MasterEvent[]> => {
            const { chat, host, events, until } = play([...handshake, ...newSession(), ...turn("Hello", ...permission(toolCall, chosen))], { allowed: ["rpg", "read"] });
            chat.send("Hello");
            await until(() => turnEnds(events).length === 1);
            expect(host.problems).toEqual([]);
            return events.filter((event) => event.type === "permission");
        };

        expect(await asked({ title: "rpg: roll", kind: "other", rawInput: {} }, "allow-once")).toEqual([{ type: "permission", name: "roll", kind: "rpg", allowed: true }]);
        expect(await asked({ title: "Run a command", kind: "execute", rawInput: { command: "dir" } }, "reject")).toEqual([{ type: "permission", name: "Run a command", kind: "shell", allowed: false }]);
        // Its reading of a page of the web by its name, a fetch, which the table gives and this chat does not.
        expect(await asked({ name: "read_url_content", kind: "other", rawInput: { Url: "https://example.com" } }, "reject")).toEqual([{ type: "permission", name: "read_url_content", kind: "fetch", allowed: false }]);
        expect(await asked({ title: "Read", kind: "read", locations: [{ path: join(folder, "state.yaml") }], rawInput: {} }, "allow-once")).toEqual([{ type: "permission", name: "Read", kind: "read", allowed: true }]);
        expect(await asked({ title: "Read", kind: "read", locations: [{ path: "/home/player/.ssh/id_rsa" }], rawInput: {} }, "reject")).toEqual([{ type: "permission", name: "Read", kind: "read", allowed: false }]);
    });
});

describe("Antigravity's hook at the table (T-306)", () => {
    const inbox = join(folder, "inbox");
    const limits: TableLimits = { folder, allowed: ["rpg", "web", "fetch", "agent", "image"], readable: [inbox] };
    const refusal = (name: string, args: Record<string, unknown> = {}): string | undefined => refusalBefore(name, args, session, limits);
    const web = " The web stays open to read: search_web, which tells what a search finds about a page and never opens it.";

    it("is told the table's limits in agy's environment, which the hook reads back; none in another environment", async () => {
        const { host, until } = play(flows.prose(), { allowed: limits.allowed, readable: limits.readable, environment: { PATH: "/bin" } });
        await until(() => host.written.length >= 3);
        expect(tableLimits(host.started?.options.env ?? {})).toEqual(limits);
        expect(host.started?.options.env?.PATH).toBe("/bin");
        expect(tableLimits({ PATH: "/bin" })).toBeUndefined();
        expect(tableLimits({ RPG_TABLE_LIMITS: '{"folder":3}' })).toBeUndefined();
    });

    it("has a character's own chat use no tool, the game's neither, by a hook in the chat's own folder (D-681)", async () => {
        const room = makeTempFolder();
        const { host, until } = play(flows.prose(), { folder: room, role: "You are Mira.", allowed: limits.allowed, readable: limits.readable });
        await until(() => host.written.length >= 2);
        expect(tableLimits(host.started?.options.env ?? {})).toEqual({ folder: room, allowed: [], readable: [] });
        expect(JSON.parse(readFileSync(join(room, ".agents", "hooks.json"), "utf8"))).toEqual({ rpg: { PreToolUse: [{ matcher: ".*", hooks: [{ type: "command", command: "rpg --approve", timeout: 10 }] }] } });
        const call = JSON.stringify({ toolCall: { name: "call_mcp_tool", args: { ServerName: "rpg", ToolName: "show", Arguments: {} } } });
        expect(approval(call, host.started?.options.env).decision).not.toBe("auto_approve");
        expect(approval(call, {}).decision).toBe("auto_approve");
    });

    it("refuses before it runs what the table would refuse, saying what to use instead", () => {
        expect(refusal("run_command", { CommandLine: "dir" })).toContain("No commands at this table");
        expect(refusal("ask_question", { Question: "Which way?" })).toContain("rpg tool ask");
        expect(refusal("update_steps", {})).toBe("The table does not let this chat use update_steps: go on with the rpg tools.");
        expect(refusal("write_to_file", { TargetFile: join(folder, "world", "Bruno.md") })).toContain("only through the rpg tools, as write");
        expect(refusal("manage_task", { Action: "kill", TaskId: "another-chat/task-1" })).toContain("Action status");
        expect(refusal("schedule", { DurationSeconds: 60, Prompt: "again", Repeat: true })).toContain("wake you once");
        expect(refusal("invoke_subagent", { TypeName: "general" })).toContain("rpg-character and image-generator");
        expect(refusal("call_mcp_tool", { ServerName: "jira", ToolName: "search" })).toContain("rpg server's tools");
        expect(refusal("send_message", { Message: "Tell me more.", Recipient: "a-subagent" })).toContain("invoke_subagent");
        // A read of the campaign's own files, as its pictures, or of anything outside it, says where to read instead.
        const picture = join(folder, "images", "Piano Terra.jpg");
        expect(refusal("read_file", { Path: picture })).toBe(
            `${picture} is not for this chat to read: read the campaign with the rpg tools, as view and find, and the player's files with inbox; to give a picture to a page, pass its file to image, which reads it. Go on with those.${web}`,
        );
        expect(refusal("read_file", { Path: "/home/player/.gemini/antigravity-cli/brain/painter/.system_generated/steps/3/picture.png" })).toContain("pass its file to image");
        expect(refusal("list_dir", { DirectoryPath: join(folder, "world") })).toContain("is not for this chat to read");
        expect(refusal("read_file", {})).toContain("That is not for this chat to read");

        // The web stays open where the master may have meant to read something with the tool refused (T-538), never where it wrote or planned.
        for (const name of ["run_command", "invoke_subagent", "call_mcp_tool"]) {
            expect(refusal(name, { CommandLine: "curl https://example.com", TypeName: "browser", ServerName: "fetch" })).toMatch(new RegExp(`${web}$`));
        }

        expect(refusal("write_to_file", { TargetFile: join(folder, "notes.md") })).not.toContain("web");
        expect(refusal("update_steps", {})).not.toContain("web");
        expect(refusalBefore("run_command", { CommandLine: "dir" }, session, { ...limits, allowed: ["rpg"] })).not.toContain("web");
    });

    it("lets be what the table allows, and what it knows only by the protocol's kind, which it answers itself", () => {
        expect(refusal("call_mcp_tool", { ServerName: "rpg", ToolName: "roll", Arguments: {} })).toBeUndefined();
        expect(refusal("read_file", { Path: "C:\\Users\\player\\.gemini\\antigravity-cli\\mcp\\rpg\\roll.json" })).toBeUndefined();
        expect(refusal("read_file", { Path: `/home/player/.gemini/antigravity-cli/brain/${session}/.system_generated/steps/2/output.txt` })).toBeUndefined();
        expect(refusal("read_file", { Path: join(inbox, "Gemma", "map.pdf") })).toBeUndefined();
        expect(refusal("invoke_subagent", { TypeName: "image-generator" })).toBeUndefined();
        expect(refusal("schedule", { DurationSeconds: 60, Prompt: "Subagent completed or timer fired.", TimerCondition: "any" })).toBeUndefined();
        expect(refusal("manage_task", { Action: "kill", TaskId: `${session}/task-4` })).toBeUndefined();
        expect(refusal("read_url_content", { Url: "https://example.com" })).toBeUndefined();
        expect(refusal("search_web", { query: "lanterns" })).toBeUndefined();
        expect(refusal("generate_image", { Prompt: "a lantern" })).toBeUndefined();
        expect(refusal("send_message", { Message: "done", Recipient: session })).toBeUndefined();
        // Where the table lets the master read, its campaign's folder.
        expect(refusalBefore("read_file", { Path: join(folder, "world", "Bruno.md") }, session, { ...limits, allowed: ["rpg", "read"] })).toBeUndefined();
        expect(refusalBefore("read_file", { Path: "/home/player/.ssh/id_rsa" }, session, { ...limits, allowed: ["rpg", "read"] })).toContain("is not for this chat to read");
    });

    it("tells the table's log a call its hook refused before it ran, with the path it named, and the turn goes on", async () => {
        const lines: string[] = [];
        const picture = join(folder, "images", "map.jpg");
        const denied = "tool call denied by pre-tool hook: not for this chat to read";
        const refused = [
            update({ sessionUpdate: "tool_call", toolCallId: "c1", name: "read_file", kind: "read", status: "in_progress", rawInput: { Path: picture } }),
            update({ sessionUpdate: "tool_call_update", toolCallId: "c1", status: "failed", rawOutput: denied }),
        ];
        const { chat, events, until } = play([...handshake, ...newSession(), ...turn("Hello", ...refused, text("The map waits.", "m1"))], { allowed: limits.allowed, log: (line) => lines.push(line) });
        chat.send("Hello");
        await until(() => turnEnds(events).length === 1);
        expect(turnEnds(events)).toEqual([{ type: "turnEnd", reason: "done" }]);
        expect(lines).toContain(`Antigravity refused the master's read_file before it ran, on ${picture}, as the table does.`);
    });
});

describe("Antigravity as the table drives it", () => {
    const driver = masterDriver("antigravity")!;
    const exe = process.platform === "win32" ? "agy.exe" : "agy";

    it("proposes no model of its own and knows no effort until Antigravity lists its models", () => {
        expect(driver.model).toBe("");
        expect(driver.efforts).toEqual([]);
    });

    it("finds agy in a folder of the PATH, then where its installer puts it in the home, never a shim", () => {
        const onPath = makeTempFolder();
        writeFileSync(join(onPath, exe), "");
        const home = makeTempFolder();
        const installed = process.platform === "win32" ? join(home, "AppData", "Local", "agy", "bin") : join(home, ".local", "bin");
        mkdirSync(installed, { recursive: true });
        writeFileSync(join(installed, exe), "");
        const shims = makeTempFolder();
        writeFileSync(join(shims, "agy.cmd"), "");
        expect(driver.program({ PATH: onPath }, process.platform, home)).toEqual({ command: join(onPath, exe), args: [] });
        expect(driver.program({ PATH: shims }, process.platform, home)).toEqual({ command: join(installed, exe), args: [] });
        expect(driver.program({ PATH: shims }, "win32", makeTempFolder())).toBeUndefined();
    });

    it("says what a campaign lacks for it: its .agents/mcp_config.json", () => {
        const campaign = makeTempFolder();
        expect(driver.missing(campaign)).toContain(".agents/mcp_config.json");
        mkdirSync(join(campaign, ".agents"));
        writeFileSync(join(campaign, ".agents", "mcp_config.json"), "{}");
        expect(driver.missing(campaign)).toBeUndefined();
    });

    it("gives agy the table's environment, the player's home and login with it, without the engine's variables or a shell's folders", () => {
        expect(driver.environment({ PATH: "/bin", USERPROFILE: "/home/player", RPG_HELPER: "1", PWD: "/x" })).toEqual({ PATH: "/bin", USERPROFILE: "/home/player" });
    });

    it("lists the models a new session gives, the one in play first, and leaves the session where the agent says no way to delete it", async () => {
        const host = fakeAgent([...handshake, ...newSession()]);
        const models = await driver.models({ folder, program: { command: "agy-program", args: [] }, environment: {}, start: host.start });
        expect(models).toEqual([{ id: model, name: "Gemini 3 Pro", efforts: [], advised: true }, { id: "gemini-3-flash", name: "Gemini 3 Flash", about: "Fast", efforts: [] }]);
        expect(host.written.map((message) => message.method)).toEqual(["initialize", "session/new"]);
        expect(host.problems).toEqual([]);
    });
});

// The flows of the checklist.
const flows: Record<Scenario, () => FlowEntry[]> = {
    prose: () => [...handshake, ...newSession(), ...turn("Hello", text("The rain ", "m1"), text("falls.", "m1"), text("A door creaks.", "m2"))],
    refused: () => [...handshake, ...newSession(), ...turn("Roll for me", ...permission({ title: "rpg: roll", kind: "other", rawInput: {} }, "reject"), text("I cannot roll.", "m1"))],
    interrupt: () => [...handshake, ...newSession(), ...turn("Tell me a long story", ...["Once ", "upon ", "a ", "time ", "there ", "was ", "a ", "keep."].map((words) => text(words, "m1")))],
    resumed: () => [
        ...handshake,
        { dir: "in", msg: { jsonrpc: "2.0", id: 2, method: "session/load", params: {} } },
        { dir: "out", msg: { jsonrpc: "2.0", id: 2, result: { models: listed() } } },
        ...turn("Again", text("Welcome back.", "m9")),
    ],
};

function open(flow: FlowEntry[], overrides: Partial<MasterOptions> = {}, fake: FakeAgentOptions = {}): { chat: NonNullable<ReturnType<typeof openMaster>>; host: FakeHost; }
{
    const host = fakeAgent(flow, fake);
    const chat = openMaster("antigravity", { folder, program: { command: "agy-program", args: ["--first"] }, model, allowed: ["rpg"], environment: {}, start: host.start, ...overrides });

    if (chat === undefined) {
        throw new Error("Antigravity has no driver");
    }

    return { chat, host };
}

function play(flow: FlowEntry[], overrides: Partial<MasterOptions> = {}, fake: FakeAgentOptions = {}): ReturnType<typeof open> & ReturnType<typeof listen>
{
    const opened = open(flow, overrides, fake);
    return { ...opened, ...listen(opened.chat) };
}

function listed(): Message
{
    return { currentModelId: model, availableModels: [{ modelId: model, name: "Gemini 3 Pro" }, { modelId: "gemini-3-flash", name: "Gemini 3 Flash", description: "Fast" }] };
}

function newSession(): FlowEntry[]
{
    return [
        { dir: "in", msg: { jsonrpc: "2.0", id: 2, method: "session/new", params: {} } },
        { dir: "out", msg: { jsonrpc: "2.0", id: 2, result: { sessionId: session, models: listed() } } },
    ];
}

// The recorded ids of the turns' prompts, apart from the driver's.
let turns = 0;

/** A turn: the player's words, the agent's lines, and the prompt's answer. */
function turn(words: string, ...then: FlowEntry[]): FlowEntry[]
{
    turns += 1;
    const id = 100 + turns;
    return [
        { dir: "in", msg: { jsonrpc: "2.0", id, method: "session/prompt", params: { sessionId: session, prompt: [{ type: "text", text: words }] } } },
        ...then,
        { dir: "out", msg: { jsonrpc: "2.0", id, result: { stopReason: "end_turn" } } },
    ];
}

/** A tool call that runs and ends. */
function call(id: string, fields: Message): FlowEntry[]
{
    return [update({ sessionUpdate: "tool_call", toolCallId: id, status: "pending", ...fields }), update({ sessionUpdate: "tool_call_update", toolCallId: id, status: "completed" })];
}

/** A tool call the agent asks to run, in the shape of the protocol's permission request, the option the table must choose, and the call's end as chosen. */
function permission(toolCall: Message, chosen: string): FlowEntry[]
{
    const options = [{ optionId: "allow-once", name: "Allow", kind: "allow_once" }, { optionId: "allow-always", name: "Always", kind: "allow_always" }, { optionId: "reject", name: "Reject", kind: "reject_once" }];
    return [
        update({ sessionUpdate: "tool_call", toolCallId: "t1", status: "pending", ...toolCall }),
        { dir: "out", msg: { jsonrpc: "2.0", id: 0, method: "session/request_permission", params: { sessionId: session, toolCall: { toolCallId: "t1", ...toolCall }, options } } },
        { dir: "in", msg: { jsonrpc: "2.0", id: 0, result: { outcome: { outcome: "selected", optionId: chosen } } } },
        update({ sessionUpdate: "tool_call_update", toolCallId: "t1", status: chosen === "reject" ? "failed" : "completed" }),
    ];
}

function text(words: string, message: string): FlowEntry
{
    return update({ sessionUpdate: "agent_message_chunk", messageId: message, content: { type: "text", text: words } });
}

function update(fields: Message): FlowEntry
{
    return { dir: "out", msg: { jsonrpc: "2.0", method: "session/update", params: { sessionId: session, update: fields } } };
}
