// The master in Claude Code: its program started with no terminal, spoken to by its stream-json protocol, one JSON object a line each way.
import { hosts } from "../../core/hosts.ts";
import { type Failure, isHostName, type MasterChat, type MasterDriver, type MasterOptions } from "../chat.ts";
import { lackingServerFile } from "../program.ts";
import { heldChat, startHost } from "../state.ts";
import { claudeModels } from "./models.ts";
import { chatSettings, claudeEnvironment, claudeProgram, roleArguments, serverConfig, serverFile, settingArguments, streamArguments } from "./program.ts";
import { builtInTools, subagentKinds, subagentTool, toolLoaders, webTools } from "./protocol.ts";
import { readMessage } from "./read.ts";
import { askModel, changeModel, newTurn, type State, writeStop, writeWords } from "./state.ts";

/** Claude Code as the table drives it. */
export const claudeCode: MasterDriver = {
    open: (options) => openClaudeCode(options),
    missing: (folder) => lacking(folder)?.why,
    lacking,
    program: claudeProgram,
    environment: claudeEnvironment,
    models: claudeModels,
    model: "opus",
    efforts: ["low", "medium", "high", "xhigh", "max"],
    memory: true,
    web: webTools,
};

/** What a campaign lacks for Claude Code: the file that names the game's server. */
function lacking(folder: string): Failure | undefined
{
    return lackingServerFile(folder, serverFile, hosts.claudeCode.name);
}

/** Opens a chat with the master in Claude Code, or takes one up again by its session. */
function openClaudeCode(options: MasterOptions): MasterChat
{
    // The last guard: a name that could be read as an option never becomes an argument.
    for (const name of [options.model, options.session].filter((value) => value !== undefined)) {
        if (!isHostName(name)) {
            throw new Error(`${JSON.stringify(name.slice(0, 200))} is no name of a model or a chat`);
        }
    }

    const state: State = {
        ...startHost({ ...options, environment: compactingEnvironment(options) }, hosts.claudeCode.name, programArguments(options)),
        requests: 0,
        ...(options.compactAt === undefined ? {} : { compactAt: options.compactAt }),
        model: { asked: options.model, request: "" },
        ...(options.effort === undefined ? {} : { effort: options.effort }),
        ...(options.role === undefined ? {} : { serverless: true as const }),
        protocol: {
            newTurn,
            words: (turn, text) => writeWords(state, turn, text),
            stop: () => writeStop(state),
            read: (message) => readMessage(state, message),
            change: (model, effort) => changeModel(state, model, effort),
        },
    };
    return heldChat(state, () => askModel(state));
}

/** The host's environment, with the point at which Claude Code summarizes the chat by itself where the table gives one. */
function compactingEnvironment(options: MasterOptions): NodeJS.ProcessEnv
{
    return options.compactAt === undefined ? options.environment : { ...options.environment, CLAUDE_CODE_AUTO_COMPACT_WINDOW: String(options.compactAt) };
}

/**
 * The program's arguments after its own: the protocol, the model and effort, the campaign's settings and its MCP servers alone, the tools allowed with
 * ToolSearch, which loads a server's tools only when the master needs them, a subagent asked before it starts, the chat taken up. A character's own chat
 * has none of them: its role alone.
 */
function programArguments(options: MasterOptions): string[]
{
    const spoken = [...streamArguments, "--include-partial-messages", "--permission-prompt-tool", "stdio", "--model", options.model, ...(options.effort === undefined ? [] : ["--effort", options.effort])];

    if (options.role !== undefined) {
        return [...spoken, ...roleArguments(options.folder, options.role), "--disable-slash-commands"];
    }

    // The subagent tool serves a character played apart and a page of the web read: given where either is allowed, and each start asked of the table.
    const subagents = subagentKinds.some((kind) => options.allowed.includes(kind));
    const tools = builtInTools.filter((tool) => (tool.name === subagentTool ? subagents : options.allowed.includes(tool.kind))).map((tool) => tool.name);
    return [
        ...spoken,
        ...settingArguments,
        "--mcp-config",
        serverConfig(options.folder),
        "--disable-slash-commands",
        "--tools",
        [...tools, ...toolLoaders].join(","),
        ...chatSettings(subagents),
        ...(options.session === undefined ? [] : ["--resume", options.session]),
    ];
}
