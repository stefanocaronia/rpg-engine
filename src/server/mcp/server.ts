import { McpServer, type RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Readable } from "node:stream";
import { findCampaign } from "../../campaign/index.ts";
import { packageCommands } from "../../commands/shared/packages/code/index.ts";
import { type Context, defaultContext } from "../../core/context.ts";
import { neutralExamples } from "../../core/examples.ts";
import { SessionStore } from "../../core/session-store.ts";
import { FileStore, withFiles } from "../../core/store.ts";
import { getVersion } from "../../core/version.ts";
import { startInstructions } from "../../instructions/index.ts";
import { chatKeeper } from "../chats.ts";
import { servedContext } from "../context.ts";
import { dashboardOpener } from "../dashboard/opener.ts";
import { handChatStop, playsHere } from "./by-hand.ts";
import { runTool } from "./call.ts";
import { entryPointsWithoutForms, formPlayer, showsForms } from "./forms.ts";
import { systemInstaller } from "./installer.ts";
import { laterLines, watchOutside } from "./outside.ts";
import { preload } from "./preload.ts";
import { examplesFor, followWriting, kindFor, refreshExamples, shownCommands, toolConfig } from "./tools.ts";
import type { AnyCommand, ServerOptions, ToolExtra } from "./types.ts";

// Hosts ask for the tools tens of milliseconds after initialized: the world, which takes a second or more to read in a large campaign, is read after that.
const preloadAfter = 250;

/**
 * The MCP server: every command becomes a tool with the same name, description and parameters, and answers with the same text as the command line, closed by a line for the player's eyes (T-176), never after the player's own file (T-243). Its instructions send
 * the host to instructions, then status. The commands that ask the player appear for a host that shows forms, through which they ask (D-148), and wherever the
 * dashboard runs, whose page asks first (D-279). A server that `onlyLooks` starts nothing of a chat's and runs only `view` as a character, refusing every other
 * call with that sentence: another server of a chat a table serves, or one the table sent away (D-588 (2)). A chat opened by hand, with no token of the table,
 * in a campaign to play, starts nothing either and hears at its start and at every call that the game is played in the campaign's page (D-658).
 */
export function createMcpServer(context: Context = defaultContext(), environment: Record<string, string | undefined> = process.env, options: ServerOptions = {}): McpServer
{
    const { beforeCall } = options;
    // What the campaign of the folder is for, read as the server is made: a campaign for writing has the co-author's start lines and no tools that play (D-627).
    const kind = { shown: kindFor(context, new FileStore(context.systemFolders)) };
    // A server lives as long as its chat: it gives each part of the instructions once (D-97).
    context.told ??= new Set();
    context.chat ??= { calls: 0 };
    // The host's own name for the chat, for the doorbell's hook to find its server (D-495).
    context.chat.session ??= environment.CLAUDE_CODE_SESSION_ID;
    // A chat the table opened itself carries its token: it is a panel of the dashboard's page.
    context.chat.atTable ??= environment.RPG_TABLE_MASTER !== undefined;
    // A chat opened by hand in a campaign to play plays nothing: it hears where the game is played, starts nothing of a chat's, and every call says it (D-658).
    const byHand = (): boolean => context.chat?.atTable !== true && playsHere(context);
    const startedByHand = byHand();
    const onlyLooks = options.onlyLooks ?? (startedByHand ? handChatStop : undefined);
    const instructions = startedByHand ? handChatStop : startInstructions(kind.shown);
    // The descriptions change together, after a call: hosts hear one list_changed for all of them.
    const server = new McpServer({ name: "rpg", version: getVersion() }, { instructions, debouncedNotificationMethods: ["notifications/tools/list_changed"] });
    const askingTools: RegisteredTool[] = [];
    // What came after a call answered, as a picture made in its place or none, for the next (D-572).
    context.later ??= laterLines();
    // What changed outside the chat's commands, at the head of each call (OUT-1–OUT-4); never for a server that only looks, whose watch would take the chat's.
    const outside = context.files instanceof SessionStore && onlyLooks === undefined ? watchOutside(context, context.files) : { take: () => [], giveBack: () => undefined };
    // The campaign's game system, one of ours, installed by itself when it is not on this computer, and said once (SYS-10).
    const installer = systemInstaller(context);

    // The campaign read as the chat starts, once: a call that comes before it waits for it, as it says which character agents the chat has (T-256).
    let preloaded: Promise<boolean> | undefined;
    let startPreload: (() => Promise<boolean>) | undefined;

    // Before each call, once the files are read again: the dashboard opens, and its page asks the player too, so the asking tools are there, forms or not (ASK-1, D-279).
    const prepare = async (): Promise<void> => {
        await startPreload?.();
        // The campaign's game system first, when it is one of ours missing here, so that the dashboard reads it with its code (SYS-10).
        await installer.install();
        await beforeCall?.();

        if (context.page !== undefined) {
            askingTools.filter((tool) => !tool.enabled).forEach((tool) => tool.enable());
        }
    };

    // The examples of the descriptions in the names of the campaign's system, read without the session's store before the host asks for the tools (D-518).
    const examples = { shown: examplesFor(context, new FileStore(context.systemFolders)) };
    const coreTools = new Map<AnyCommand, RegisteredTool>();
    // The chats copied into the campaign, the first time as the server starts, once its world is read (T-225); by the chat's own server alone.
    const keepChats = onlyLooks === undefined ? chatKeeper(context) : () => undefined;

    // After every call the descriptions follow the campaign's system, as after init or config system, and the extensions' tools follow campaign.yaml; a
    // campaign made for writing in this chat takes the tools that play away (D-627).
    const afterCall = (): Promise<void> => {
        keepChats();
        const store = context.files ?? new FileStore(context.systemFolders);
        followWriting(coreTools, askingTools, kind, kindFor(context, store), examples.shown);
        refreshExamples(coreTools, examples, examplesFor(context, store), kind.shown);
        return extensions();
    };

    // The tools of the campaign's extensions, kept in step after every call, as one that installs an extension or makes the campaign (D-63).
    const call = (command: AnyCommand) => (input: unknown, extra: ToolExtra) => runTool(command, input, context, extra, { prepare, installer, outside, examples, onlyLooks, byHand }).finally(afterCall);
    const extensions = extensionTools(server, context, call);
    firstExtensions.set(server, extensions());

    for (const command of shownCommands(kind.shown)) {
        const tool = server.registerTool(command.name, toolConfig(command, examples.shown, kind.shown), call(command));
        coreTools.set(command, tool);

        if (command.needsVoices === true && context.voices === undefined) {
            tool.disable();
        }

        if (command.needsPlayer && context.player === undefined) {
            tool.disable();
            askingTools.push(tool);
        }
    }

    server.server.oninitialized = () => {
        // The chat's forms, its reading of the campaign and its commit are its own server's.
        if (onlyLooks !== undefined) {
            return;
        }

        const hidesForms = entryPointsWithoutForms.includes(environment.CLAUDE_CODE_ENTRYPOINT ?? "");

        if (context.player === undefined && !hidesForms && showsForms(server.server.getClientCapabilities())) {
            context.player = formPlayer(server, () => {
                context.player = undefined;

                if (context.page === undefined) {
                    askingTools.forEach((tool) => tool.disable());
                }
            });
            askingTools.forEach((tool) => tool.enable());
        }

        // The world is read once the host has the tools, never before: initialize and the list of tools answer at once (D-194). The campaign's system, one of
        // ours missing here, starts to install then, while the player writes: the first call waits for the same install and says it (SYS-10, D-520).
        const installing = (): void => void installer.install().then(afterCall).catch(() => undefined);

        if (context.files instanceof SessionStore) {
            // The campaign's page too, as the chat starts, never waiting for the player's first words (D-577). A chat that left a table meanwhile, whose
            // context the table gave the next one, starts nothing.
            const chat = context.chat;
            startPreload = () => (preloaded ??= preload(context, context.files as SessionStore, chat).then((done) => {
                if (done) {
                    void beforeCall?.().catch(() => undefined);
                    installing();
                }

                return done;
            }));
            setTimeout(() => {
                if (context.chat === chat) {
                    void startPreload?.();
                }
            }, preloadAfter);
        } else {
            installing();
        }
    };

    return server;
}

/**
 * Serves the tools over standard input and output, as AI hosts expect, with the files kept for the whole session (D-137, D-193). It ends when the host
 * goes and its input closes: its watchers, or a player's form still waiting, never keep it alive. `input` is the process's own, or what the router passes on.
 * One that `onlyLooks`, as where its campaign's table sent it away, opens no page either: the table's serves the campaign.
 */
export async function startMcpServer(input: Readable = process.stdin, onlyLooks?: string): Promise<void>
{
    const leave = (): never => process.exit(0);
    input.on("end", leave);
    input.on("close", leave);
    let server: ReturnType<typeof createMcpServer> | undefined;
    const { context, session } = await servedContext({ host: () => server?.server.getClientVersion()?.name, environment: () => process.env });
    server = createMcpServer(context, process.env, onlyLooks === undefined ? { beforeCall: dashboardOpener(context, session).open } : { onlyLooks });
    await serveOver(server, new StdioServerTransport(input));
}

/** Connects a server to its chat once the extensions' tools are loaded, so that they are there in the first list the host asks for. */
export async function serveOver(server: McpServer, transport: Transport): Promise<void>
{
    await firstExtensions.get(server);
    await server.connect(transport);
}

// The first loading of each server's extension tools, which the server started for a host waits for.
const firstExtensions = new WeakMap<McpServer, Promise<void>>();

/**
 * Keeps the tools of the campaign's extensions in step with campaign.yaml (D-63, D-428): a tool is registered once its code is loaded, and enabled only while
 * the campaign uses its extension; hosts hear the list changed. What does not load stays out: status and validate say why.
 */
function extensionTools(server: McpServer, context: Context, handler: (command: AnyCommand) => (input: unknown, extra: ToolExtra) => Promise<CallToolResult>): () => Promise<void>
{
    // Each tool with the package and version that give it: another one in its place is registered anew.
    const registered = new Map<string, { tool: RegisteredTool; source: string; }>();
    let running = Promise.resolve();

    const sync = async (): Promise<void> => {
        const store = context.files ?? new FileStore(context.systemFolders);
        const own = await withFiles(store, async () => {
            const root = findCampaign(context.folder);
            return root === undefined ? { commands: [], sources: {} as Record<string, string> } : await packageCommands(root, context);
        });

        for (const command of own.commands) {
            const kept = registered.get(command.name);
            const source = own.sources[command.name] ?? "";

            if (kept !== undefined && kept.source !== source) {
                kept.tool.remove();
            }

            if (kept === undefined || kept.source !== source) {
                // A command that does not register leaves the others theirs: validate names what is wrong with it.
                try {
                    registered.set(command.name, { tool: server.registerTool(command.name, toolConfig(command, neutralExamples), handler(command)), source });
                } catch {
                    registered.delete(command.name);
                }
            } else if (!kept.tool.enabled) {
                kept.tool.enable();
            }
        }

        for (const [name, kept] of registered) {
            if (kept.tool.enabled && !own.commands.some((command) => command.name === name)) {
                kept.tool.disable();
            }
        }
    };

    // One at a time, and never failing the call it follows.
    return () => (running = running.then(sync).catch(() => undefined));
}
