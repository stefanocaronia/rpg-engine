// Codex's turns in a playtest (playtests/codex-turn.mjs): the table's trace of Codex's app-server written again in Claude Code's stream shape, so that the
// counts read them as Claude Code's; the lines' shapes as Codex 0.172.0 wrote them at the table (t502-proof, run B, 11 December).
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";

interface Entry
{
    t: string;
    dir: "in" | "out";
    line: string;
}

interface Block
{
    type: string;
    id?: string;
    text?: string;
    thinking?: string;
    name?: string;
    input?: Record<string, unknown>;
    tool_use_id?: string;
    is_error?: boolean;
    content?: { text: string; }[];
}

interface Event
{
    type: string;
    subtype?: string;
    parent_tool_use_id?: string;
    is_error?: boolean;
    result?: string;
    num_turns?: number;
    duration_ms?: number;
    message?: { id?: string; usage?: Record<string, number>; content: Block[]; };
}

interface Turn
{
    events: Event[];
    agent?: string;
    isolation: string;
    error: string;
}

const { codexReader } = (await import(pathToFileURL(join(import.meta.dirname, "..", "playtests", "codex-turn.mjs")).href)) as { codexReader: (model: string) => (entries: Entry[]) => Turn; };
const master = "t-master";
const child = "t-child";
const model = "gpt-6.2-astra";

describe("Codex's turns in a playtest's counts", () => {
    it("are Claude Code's stream: the master's answer as text, its notes as thinking, rpg's calls as mcp__rpg__, a subagent under its Agent call", () => {
        const turn = codexReader(model)([
            ...opening(0),
            entry("in", { id: 5, method: "turn/start", params: { threadId: master, input: [{ type: "text", text: "Tiro alla mano" }], model } }, 1),
            entry("out", { id: 5, result: { turn: { id: "turn-1", status: "inProgress" } } }, 1),
            item("started", { type: "mcpToolCall", id: "c1", server: "rpg", tool: "status", status: "inProgress", arguments: {} }),
            item("completed", { type: "mcpToolCall", id: "c1", server: "rpg", tool: "status", status: "completed", arguments: {}, result: { content: [{ type: "text", text: "Day 1" }] } }),
            item("completed", { type: "agentMessage", id: "m0", phase: "commentary", text: "Leggo le regole." }),
            item("started", { type: "subAgentActivity", id: "call_a", kind: "started", agentThreadId: child, agentPath: "/root/oste", model }),
            entry("in", { id: 6, method: "thread/read", params: { threadId: child, includeTurns: false } }, 2),
            entry("out", { id: 6, result: { thread: { id: child, parentThreadId: master, agentRole: "rpg-character" } } }, 2),
            serverStatus(child, "ready"),
            item("completed", { type: "mcpToolCall", id: "c2", server: "rpg", tool: "view", status: "completed", arguments: { as: "Bertoldo" }, result: { content: [{ type: "text", text: "Bertoldo" }] } }, child),
            item("completed", { type: "agentMessage", id: "k1", phase: "final_answer", text: "Says: «Buoni.»\nDoes: tiene le redini." }, child),
            item("completed", { type: "subAgentActivity", id: "subagent-completed-x", kind: "completed", agentThreadId: child, agentPath: "/root/oste" }),
            item("completed", { type: "commandExecution", id: "c3", command: "rg Corvo", aggregatedOutput: "", exitCode: 1, status: "failed" }),
            item("completed", { type: "contextCompaction", id: "z1" }),
            entry("out", {
                method: "thread/tokenUsage/updated",
                params: { threadId: master, tokenUsage: { last: { inputTokens: 30000, cachedInputTokens: 20000, outputTokens: 50 }, total: { totalTokens: 60000 } } },
            }, 3),
            item("completed", { type: "agentMessage", id: "m1", phase: "final_answer", text: "La balestra cade. Cosa fai?" }),
            entry("out", { method: "turn/completed", params: { threadId: master, turn: { id: "turn-1", status: "completed", error: null } } }, 5),
        ]);

        expect(turn.agent).toBe("Codex 0.172.0");
        expect(turn.isolation).toBe("");
        expect(turn.error).toBe("");
        const own = turn.events.filter((event) => event.type === "assistant" && event.parent_tool_use_id === undefined).flatMap((event) => event.message?.content ?? []);
        expect(own.map((block) => block.text ?? block.thinking ?? block.name)).toEqual(["mcp__rpg__status", "Leggo le regole.", "Agent", "Bash", "La balestra cade. Cosa fai?"]);
        expect(own[1]?.type).toBe("thinking");
        expect(own.find((block) => block.name === "Agent")?.input).toMatchObject({ subagent_type: "rpg-character", description: "/root/oste" });
        expect(turn.events.filter((event) => event.parent_tool_use_id === "call_a").map((event) => event.message?.content[0]?.name ?? event.message?.content[0]?.text)).toEqual([
            "mcp__rpg__view",
            undefined,
            "Says: «Buoni.»\nDoes: tiene le redini.",
        ]);
        const results = turn.events.filter((event) => event.type === "user" && event.parent_tool_use_id === undefined).flatMap((event) => event.message?.content ?? []);
        expect(results.map((block) => [block.tool_use_id, block.content?.[0]?.text, block.is_error])).toEqual([
            ["c1", "Day 1", false],
            ["call_a", "Says: «Buoni.»\nDoes: tiene le redini.", false],
            ["c3", "", true],
        ]);
        expect(turn.events.some((event) => event.type === "system" && event.subtype === "compact_boundary")).toBe(true);
        expect(turn.events.findLast((event) => event.type === "assistant" && event.parent_tool_use_id === undefined)?.message?.usage).toEqual({
            input_tokens: 10000,
            cache_read_input_tokens: 20000,
            output_tokens: 50,
        });
        expect(turn.events.at(-1)).toMatchObject({ type: "result", subtype: "completed", is_error: false, num_turns: 3, duration_ms: 4000 });
    });

    it("keep the thread from turn to turn: a subagent started in one turn answers in the next under the same call", () => {
        const read = codexReader(model);
        read([
            ...opening(0),
            entry("in", { id: 5, method: "turn/start", params: { threadId: master } }, 1),
            item("started", { type: "subAgentActivity", id: "call_a", kind: "started", agentThreadId: child }),
            entry("out", { method: "turn/completed", params: { threadId: master, turn: { id: "turn-1", status: "completed" } } }, 2),
        ]);
        const next = read([
            entry("in", { id: 7, method: "turn/start", params: { threadId: master } }, 3),
            item("completed", { type: "agentMessage", id: "k1", phase: "final_answer", text: "Says: «Sì.»" }, child),
            item("completed", { type: "subAgentActivity", id: "subagent-completed-x", kind: "completed", agentThreadId: child }),
            entry("out", { method: "turn/completed", params: { threadId: master, turn: { id: "turn-2", status: "completed" } } }, 4),
        ]);

        expect(next.isolation).toBe("");
        expect(next.events.find((event) => event.parent_tool_use_id === "call_a")?.message?.content[0]?.text).toBe("Says: «Sì.»");
        expect(next.events.find((event) => event.type === "user")?.message?.content[0]).toMatchObject({ tool_use_id: "call_a", content: [{ text: "Says: «Sì.»" }] });
    });

    it("void the run on another server, on rpg never ready or on another model; fail the turn when it fails, is interrupted or never ends", () => {
        const other = codexReader(model)([
            ...opening(0, "gpt-5-mini"),
            serverStatus(master, "ready", "chesspal"),
            entry("in", { id: 5, method: "turn/start", params: { threadId: master } }, 1),
            item("completed", { type: "mcpToolCall", id: "c1", server: "chesspal", tool: "board", status: "completed", arguments: {}, result: { content: [] } }),
            entry("out", { method: "turn/completed", params: { threadId: master, turn: { id: "turn-1", status: "failed", error: { message: "usage limit reached" } } } }, 2),
        ]);
        expect(other.isolation).toBe("MCP servers: chesspal; tools of other servers: mcp__chesspal__board; model gpt-5-mini");
        expect(other.error).toBe("usage limit reached");
        expect(other.events.at(-1)).toMatchObject({ is_error: true, result: "usage limit reached" });

        const silent = codexReader(model)([...opening(0).filter((line) => !line.line.includes("startupStatus")), entry("in", { id: 5, method: "turn/start", params: { threadId: master } }, 1)]);
        expect(silent.isolation).toBe("the rpg server never ready");
        expect(silent.error).toMatch(/no end of the master's turn/);

        const stopped = codexReader(model)([
            ...opening(0),
            entry("out", { method: "turn/completed", params: { threadId: master, turn: { id: "turn-1", status: "interrupted" } } }, 1),
        ]);
        expect(stopped.error).toBe("the master's turn was interrupted");
    });
});

/** The table opening the chat: Codex's answer to initialize, the master's thread with its model, and rpg ready in it. */
function opening(second: number, opened = model): Entry[]
{
    return [
        entry("in", { id: 1, method: "initialize", params: { clientInfo: { name: "rpg-engine" } } }, second),
        entry("out", { id: 1, result: { userAgent: "rpg-engine/0.172.0 (Windows 10.0.26300; x86_64) xterm-256color (rpg-engine; 0.49.0)" } }, second),
        entry("in", { id: 4, method: "thread/start", params: { model, approvalPolicy: "on-request", sandbox: "read-only" } }, second),
        entry("out", { id: 4, result: { thread: { id: master }, model: opened, reasoningEffort: "high" } }, second),
        serverStatus(master, "ready"),
    ];
}

function serverStatus(threadId: string, status: string, name = "rpg"): Entry
{
    return entry("out", { method: "mcpServer/startupStatus/updated", params: { threadId, name, status, error: null } });
}

function item(phase: "started" | "completed", body: Record<string, unknown>, threadId = master): Entry
{
    return entry("out", { method: `item/${phase}`, params: { item: body, threadId, turnId: "turn-1" } });
}

function entry(dir: "in" | "out", message: Record<string, unknown>, second = 2): Entry
{
    return { t: new Date(Date.UTC(2026, 11, 18, 10, 0, second)).toISOString(), dir, line: JSON.stringify(message) };
}
