// Antigravity's approval of the rpg tools: `rpg --approve`, the hook init writes before each tool, lets the rpg server's tools run without asking, and the
// reading of their descriptions, which Antigravity keeps in its own folder; every other tool asks the player, as the app would. As it approves an rpg tool,
// it notes which campaign the conversation plays, for the router of Antigravity's app (D-578). The character agent it refuses any other tool (T-256). In a chat
// the table opened, it refuses the master what the table would, before it runs, saying what to use instead (T-306).
// `rpg --approve codex` is Codex's hook, which refuses the character agent every tool but the rpg server's view, and leaves every other call as it is (T-256).
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { findCampaign } from "../campaign/index.ts";
import { userDataFolder } from "../core/context.ts";
import { refusalBefore, tableLimits } from "../master/index.ts";
import { noteConversation } from "./route/index.ts";
import { subagentRefusal } from "./subagent.ts";

/** Reads the hook's input and answers it on its output, as Codex's hook or as Antigravity's, which then notes the conversation's campaign. */
export async function approveHere(codex = false, home = userDataFolder()): Promise<void>
{
    let input = "";

    for await (const chunk of process.stdin) {
        input += String(chunk);
    }

    if (codex) {
        process.stdout.write(codexApproval(input));
        return;
    }

    process.stdout.write(JSON.stringify(approval(input)));
    noteCampaign(input, home);
}

/** Codex's answer for a tool call, as its hook gives it: a refusal for the character agent's call of any tool but the rpg server's view (T-256), else nothing. */
export function codexApproval(input: string): string
{
    const { agent_type: agent, tool_name: tool } = hookFields(input);
    const refused = { hookSpecificOutput: { hookEventName: "PreToolUse", permissionDecision: "deny", permissionDecisionReason: subagentRefusal } };
    return agent === "rpg-character" && tool !== "mcp__rpg__view" ? JSON.stringify(refused) : "";
}

/**
 * Antigravity's decision for a tool call, as its hook gives it: auto_approve for the rpg server's tools and their descriptions, else ask; the character agent,
 * started as a subagent, is denied every other tool but its message to the master (T-256); the master at the table, by the limits in `environment`, what
 * the table would refuse, with what to use instead (T-306). Any other subagent, as the painter, is asked.
 */
export function approval(input: string, environment: NodeJS.ProcessEnv = process.env): { decision: "auto_approve" | "ask" | "deny"; reason?: string; }
{
    const call = toolCall(input);
    const args = call.args ?? {};
    // The description of an rpg tool, which Antigravity reads before it calls one.
    const rpgDescription = call.name === "read_file" && typeof args.Path === "string" && /[\\/]antigravity-cli[\\/]mcp[\\/]rpg[\\/][\w-]+\.(?:json|md)$/i.test(args.Path);

    const agent = subagentType(input);
    const limits = agent === undefined ? tableLimits(environment) : undefined;

    // A character's own chat has none of the game's tools (D-681).
    if ((isRpgTool(input) || rpgDescription) && (limits === undefined || limits.allowed.includes("rpg"))) {
        return { decision: "auto_approve" };
    }

    if (agent === "rpg-character" && call.name !== "send_message") {
        return { decision: "deny", reason: subagentRefusal };
    }

    const { conversationId } = hookFields(input);
    const session = typeof conversationId === "string" ? conversationId : undefined;
    const reason = limits === undefined || typeof call.name !== "string" ? undefined : refusalBefore(call.name, args, session, limits);
    return reason === undefined ? { decision: "ask" } : { decision: "deny", reason };
}

/** For a call of an rpg tool, notes in `home` the campaign of the hook's folder as the one its conversation plays; nothing outside a campaign. */
export function noteCampaign(input: string, home: string): void
{
    const { conversationId, cwd } = hookFields(input);
    const root = isRpgTool(input) && typeof conversationId === "string" ? findCampaign(typeof cwd === "string" ? cwd : process.cwd()) : undefined;

    if (root !== undefined && typeof conversationId === "string") {
        noteConversation(home, conversationId, root);
    }
}

function isRpgTool(input: string): boolean
{
    const call = toolCall(input);
    return call.name === "call_mcp_tool" && call.args?.ServerName === "rpg";
}

// The type of the subagent whose conversation calls, undefined for the master's own: Antigravity writes each subagent, as it starts, under its parent's
// conversation, in the folder of conversations that holds the call's own artifacts, brain/<parent>/.system_generated/subagents/<id>.json, with its type.
function subagentType(input: string): string | undefined
{
    const { conversationId, artifactDirectoryPath } = hookFields(input);

    if (typeof conversationId !== "string" || !/^[\w-]+$/.test(conversationId) || typeof artifactDirectoryPath !== "string" || artifactDirectoryPath === "") {
        return undefined;
    }

    const brain = dirname(artifactDirectoryPath);

    try {
        const note = readdirSync(brain).map((parent) => join(brain, parent, ".system_generated", "subagents", `${conversationId}.json`)).find((path) => existsSync(path));
        const descriptor = note === undefined ? undefined : (JSON.parse(readFileSync(note, "utf8")) as { subagentDescriptor?: { typeName?: unknown; }; }).subagentDescriptor;
        return typeof descriptor?.typeName === "string" ? descriptor.typeName : undefined;
    } catch {
        return undefined;
    }
}

function toolCall(input: string): { name?: unknown; args?: Record<string, unknown>; }
{
    const call = hookFields(input).toolCall;
    return call !== null && typeof call === "object" ? call as { name?: unknown; args?: Record<string, unknown>; } : {};
}

// The fields of a hook's input this reads: Antigravity's, then Codex's.
interface HookFields
{
    toolCall?: unknown;
    conversationId?: unknown;
    cwd?: unknown;
    artifactDirectoryPath?: unknown;
    agent_type?: unknown;
    tool_name?: unknown;
}

function hookFields(input: string): HookFields
{
    try {
        const parsed = JSON.parse(input) as unknown;
        return parsed !== null && typeof parsed === "object" ? parsed as HookFields : {};
    } catch {
        return {};
    }
}
