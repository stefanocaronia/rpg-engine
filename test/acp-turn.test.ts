// Antigravity's turns in a playtest (playtests/acp-turn.mjs): the table's trace of the Agent Client Protocol written again in Claude Code's stream shape, each
// call named as the table reads it, so that the counts read them as Claude Code's.
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { describe, expect, it } from "vitest";
import { toolOf } from "../src/master/antigravity/tools.ts";
import { makeTempFolder } from "./support.ts";

interface Entry
{
    t: string;
    dir: "in" | "out";
    line: string;
}

interface Event
{
    type: string;
    parent_tool_use_id?: string;
    is_error?: boolean;
    subtype?: string;
    result?: string;
    num_turns?: number;
    duration_ms?: number;
    message?: { id?: string; usage?: { input_tokens: number; }; content: { type: string; text?: string; name?: string; input?: Record<string, unknown>; is_error?: boolean; content?: { text: string; }[]; }[]; };
}

interface Turn
{
    events: Event[];
    agent?: string;
    isolation: string;
    error: string;
}

const { acpReader } = (await import(pathToFileURL(join(import.meta.dirname, "..", "playtests", "acp-turn.mjs")).href)) as { acpReader: (tool: typeof toolOf) => (entries: Entry[]) => Turn; };
const session = "s-master";

describe("Antigravity's turns in a playtest's counts", () => {
    it("are Claude Code's stream: the master's text, rpg's calls as mcp__rpg__, its own tools by name, a subagent's session apart", () => {
        const kept = join(makeTempFolder(), "output.txt");
        writeFileSync(kept, "the whole status");
        const turn = acpReader(toolOf)([
            out({ id: 1, result: { agentInfo: { name: "Antigravity ACP Server", version: "1.5.24" } } }, 0),
            entry("in", { id: 5, method: "session/prompt", params: { sessionId: session, prompt: [{ type: "text", text: "Ciao" }] } }, 1),
            update({ sessionUpdate: "tool_call", toolCallId: "a", name: "call_mcp_tool", status: "in_progress", kind: "execute", rawInput: { ServerName: "rpg", ToolName: "status", Arguments: {} } }),
            update({
                sessionUpdate: "tool_call_update",
                toolCallId: "a",
                status: "completed",
                content: [{ type: "content", content: { type: "resource_link", uri: pathToFileURL(kept).href } }],
            }),
            update({ sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text: "La notte " } }),
            update({ sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text: "è fredda." } }),
            update({ sessionUpdate: "tool_call", toolCallId: "b", name: "write_to_file", status: "failed", kind: "edit", rawInput: { TargetFile: "x.md" }, rawOutput: "tool call denied by pre-tool hook: no" }),
            update({ sessionUpdate: "tool_call", toolCallId: "c", name: "invoke_subagent", status: "completed", kind: "other", rawInput: { TypeName: "rpg-character", Prompt: "Olimpia" } }),
            update({ sessionUpdate: "agent_message_chunk", messageId: "k1", content: { type: "text", text: "Sono Olimpia." } }, "s-child"),
            update({ sessionUpdate: "usage_update", used: 40000, size: 1048576 }),
            update({ sessionUpdate: "agent_message_chunk", messageId: "m2", content: { type: "text", text: "Cosa fai?" } }),
            out({ id: 5, result: { stopReason: "end_turn", usage: { totalTokens: 9 } } }, 4),
        ]);

        expect(turn.agent).toBe("Antigravity ACP Server 1.5.24");
        expect(turn.isolation).toBe("");
        expect(turn.error).toBe("");
        const master = turn.events.filter((event) => event.type === "assistant" && event.parent_tool_use_id === undefined).flatMap((event) => event.message?.content ?? []);
        expect(master.map((block) => block.text ?? block.name)).toEqual(["mcp__rpg__status", "La notte è fredda.", "write_to_file", "Agent", "Cosa fai?"]);
        expect(master.find((block) => block.name === "Agent")?.input?.subagent_type).toBe("rpg-character");
        const results = turn.events.filter((event) => event.type === "user").flatMap((event) => event.message?.content ?? []);
        expect(results.map((block) => [block.content?.[0]?.text, block.is_error])).toEqual([["the whole status", false], ["tool call denied by pre-tool hook: no", true], ["", false]]);
        expect(turn.events.find((event) => event.parent_tool_use_id === "session:s-child")?.message?.content[0]?.text).toBe("Sono Olimpia.");
        expect(turn.events.findLast((event) => event.type === "assistant" && event.parent_tool_use_id === undefined)?.message?.usage).toEqual({ input_tokens: 40000 });
        expect(turn.events.at(-1)).toMatchObject({ type: "result", subtype: "end_turn", is_error: false, num_turns: 3, duration_ms: 3000 });
    });

    // agy 1.5.27 asks in the master's session for its subagents' calls, their ids prefixed with the subagent's session (t243-2, M4 and M16).
    it("give a subagent's calls asked in the master's session to the subagent, and its send_message to the master as the character's answer", () => {
        const call = (toolCallId: string, name: string, rawInput: Record<string, unknown>): Entry => update({ sessionUpdate: "tool_call", toolCallId, name, status: "completed", kind: "other", rawInput });
        const turn = acpReader(toolOf)([
            entry("in", { id: 9, method: "session/prompt", params: { sessionId: session, prompt: [{ type: "text", text: "Fratello?" }] } }, 0),
            call("call_1", "invoke_subagent", { TypeName: "image-generator", Prompt: "A slate." }),
            call("painter:call_2", "generate_image", { Prompt: "A slate." }),
            call("call_3", "invoke_subagent", { TypeName: "rpg-character", Prompt: "Fra Ilario." }),
            call("voice:call_4", "send_message", { Message: "Says: «È finita la sete?»\nDoes: tira la corda.", Recipient: session }),
            out({ id: 9, result: { stopReason: "end_turn" } }, 3),
        ]);

        const master = turn.events.filter((event) => event.type === "assistant" && event.parent_tool_use_id === undefined).flatMap((event) => event.message?.content ?? []);
        expect(master.map((block) => block.name)).toEqual(["invoke_subagent", "Agent"]);
        expect(turn.events.find((event) => event.parent_tool_use_id === "call_1")?.message?.content[0]?.name).toBe("generate_image");
        expect(turn.events.filter((event) => event.parent_tool_use_id === "call_3").map((event) => event.message?.content[0])).toEqual([
            { type: "text", text: "Says: «È finita la sete?»\nDoes: tira la corda." },
        ]);
    });

    it("follow the master into the new chat a save loaded opens: its words there are the master's, not a subagent's", () => {
        const read = acpReader(toolOf);
        const turn = (chat: string): Turn =>
            read([
                entry("in", { id: 5, method: "session/prompt", params: { sessionId: chat, prompt: [] } }, 0),
                update({ sessionUpdate: "agent_message_chunk", messageId: "m1", content: { type: "text", text: chat } }, chat),
                out({ id: 5, result: { stopReason: "end_turn" } }, 1),
            ]);
        const parents = ["first", "second"].map((chat) => turn(chat).events.find((event) => event.type === "assistant")?.parent_tool_use_id);
        expect(parents).toEqual([undefined, undefined]);
    });

    it("void the run on a tool of another server, and fail the turn on the host's error or on no answer", () => {
        const read = acpReader(toolOf);
        const other = read([
            entry("in", { id: 7, method: "session/prompt", params: { sessionId: session, prompt: [] } }, 0),
            update({ sessionUpdate: "tool_call", toolCallId: "d", name: "call_mcp_tool", status: "completed", rawInput: { ServerName: "chesspal", ToolName: "board" } }),
            out({ id: 7, error: { code: -32603, message: "quota exhausted" } }, 1),
        ]);
        expect(other.isolation).toBe("tools of other servers: chesspal.board");
        expect(other.error).toBe("quota exhausted");
        expect(other.events.at(-1)).toMatchObject({ is_error: true, result: "quota exhausted" });
        expect(read([entry("in", { id: 8, method: "session/prompt", params: { sessionId: session, prompt: [] } }, 2)]).error).toMatch(/no answer/);
    });
});

function entry(dir: "in" | "out", message: Record<string, unknown>, second = 2): Entry
{
    return { t: new Date(Date.UTC(2026, 11, 14, 10, 0, second)).toISOString(), dir, line: JSON.stringify({ jsonrpc: "2.0", ...message }) };
}

function out(message: Record<string, unknown>, second: number): Entry
{
    return entry("out", message, second);
}

function update(change: Record<string, unknown>, sessionId = session): Entry
{
    return entry("out", { method: "session/update", params: { sessionId, update: change } });
}
