// How full the master's context is before the first word, as Claude Code's get_context_usage tells it: what every turn sends again, whatever the chat says.
import { isObject, type Message } from "../lines.ts";
import { serverName } from "./program.ts";

/** What fills the context before the first word, in tokens, the point at which the host summarizes the chat, and the other servers by their tools' tokens there. */
export interface Crowded
{
    fixed: number;
    compactAt: number;
    servers: { name: string; tokens: number; }[];
}

/**
 * What the host's answer says fills the context, where it fills more than half of what the host keeps before it summarizes the chat: a summary takes away
 * only the chat's messages, so the context would be full again at once and the host would summarize at every turn until it stops. Undefined where there is
 * room, the host does not summarize by itself, or the answer says none of it.
 */
export function crowdedContext(usage: unknown): Crowded | undefined
{
    if (!isObject(usage) || typeof usage.totalTokens !== "number" || typeof usage.autoCompactThreshold !== "number" || usage.isAutoCompactEnabled === false) {
        return undefined;
    }

    const categories = Array.isArray(usage.categories) ? usage.categories.filter(isObject) : [];
    const messages = categories.filter((category) => category.name === "Messages").reduce((sum, category) => sum + tokensOf(category), 0);
    const fixed = usage.totalTokens - messages;
    const compactAt = usage.autoCompactThreshold;
    return fixed * 2 > compactAt ? { fixed, compactAt, servers: heaviestServers(usage, categories) } : undefined;
}

/**
 * The most tokens the model's context holds, as the host's answer says it: its window is the less of the model's and the point the table asked, so only a
 * window under that point is the model's own. Undefined where the answer does not say it, or the table asked for no point.
 */
export function modelWindow(usage: unknown, asked: number | undefined): number | undefined
{
    const window = isObject(usage) ? usage.maxTokens : undefined;
    return typeof window === "number" && Number.isFinite(window) && window > 0 && asked !== undefined && window < asked ? window : undefined;
}

// The servers but the game's whose tools are in the context, the heaviest first: all their tools where the host defers none, as where ToolSearch is off.
function heaviestServers(usage: Message, categories: Message[]): { name: string; tokens: number; }[]
{
    const deferring = categories.some((category) => category.isDeferred === true && typeof category.name === "string" && category.name.startsWith("MCP tools"));
    const tools = Array.isArray(usage.mcpTools) ? usage.mcpTools.filter(isObject) : [];
    const servers = new Map<string, number>();

    for (const tool of tools) {
        if (typeof tool.serverName !== "string" || tool.serverName === serverName || (deferring && tool.isLoaded === false)) {
            continue;
        }

        servers.set(tool.serverName, (servers.get(tool.serverName) ?? 0) + tokensOf(tool));
    }

    return [...servers].map(([name, tokens]) => ({ name, tokens })).filter((server) => server.tokens > 0).sort((one, other) => other.tokens - one.tokens);
}

function tokensOf(entry: Message): number
{
    return typeof entry.tokens === "number" ? entry.tokens : 0;
}
