import { McpServer, type RegisteredTool } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type { Transport } from "@modelcontextprotocol/sdk/shared/transport.js";
import type { CallToolResult, ClientCapabilities, ServerNotification, ServerRequest } from "@modelcontextprotocol/sdk/types.js";
import { join } from "node:path";
import type { Readable } from "node:stream";
import { z } from "zod";
import { campaignKind, codexChatFenced, codexChatStarts, codexPlaces, findCampaign, hasCharacterAgent, readTextSetting, refreshHostFiles, refreshUserHostFiles } from "../campaign/index.ts";
import { codexThreadBirth, codexThreadFolder } from "../chats/index.ts";
import { commands } from "../commands/index.ts";
import { installCampaignSystem } from "../commands/package/install.ts";
import { pagePhrase } from "../commands/shared/books/words.ts";
import { commitSessionStart } from "../commands/shared/campaign/git.ts";
import { outsideNews, whileClosedNews } from "../commands/shared/campaign/outside.ts";
import { tableNewChatText, wentBackTo } from "../commands/shared/campaign/saves.ts";
import { campaignWorld } from "../commands/shared/campaign/world.ts";
import { campaignExamples } from "../commands/shared/examples.ts";
import { packageCommands } from "../commands/shared/packages/code/index.ts";
import type { CampaignKind } from "../core/campaign-kinds.ts";
import { type Context, defaultContext, type LaterLines, type Player, playerWait } from "../core/context.ts";
import { type Examples, neutralExamples, withExamples } from "../core/examples.ts";
import { hostOfClient } from "../core/hosts.ts";
import type { Command } from "../core/registry.ts";
import { SessionStore } from "../core/session-store.ts";
import { FileStore, withFiles } from "../core/store.ts";
import { getVersion } from "../core/version.ts";
import { hostInstructions, startInstructions } from "../instructions/index.ts";
import type { World } from "../pages/index.ts";
import { chatKeeper } from "./chats.ts";
import { servedContext } from "./context.ts";
import { dashboardOpener } from "./dashboard/opener.ts";
import { fromSubagent, subagentRefusal } from "./subagent.ts";

type AnyCommand = Command<any, any>;
type ToolExtra = RequestHandlerExtra<ServerRequest, ServerNotification>;

// While the player decides, the call reports progress this often, so that a host does not take it for a call that hangs.
const progressEvery = 20 * 1000;

// A form closed faster than anyone could read it was never shown: the host declares forms it does not show (ASK-6).
const tooFastForPerson = 1500;

// Hosts that declare forms but do not show them, by the entry point Claude Code gives its servers: inside the desktop app a form is closed at once,
// or stays stuck while it renders (tried on 5 October 2026). There the master asks in words (ASK-1).
// A claude started from inside the desktop app inherits its entry point, so its servers leave out the forms too.
const entryPointsWithoutForms = ["claude-desktop"];

// Hosts ask for the tools tens of milliseconds after initialized: the world, which takes a second or more to read in a large campaign, is read after that.
const preloadAfter = 250;

// The calls of a chat of Codex that look for its thread's folder: Codex writes it within a moment of the first turn, before the master's first call (T-256).
const fenceTries = 5;

/** The line that closes every answer of a tool, a phrase of the page's, so that its languages have it. */
export const masterScreenLine = "The text above lies behind the master's screen, forbidden to the players' eyes: they know only what your story tells them.";

/** What a chat opened by hand in a campaign to play hears, as its start and at every call: the game is played only in the chat of the campaign's page (D-658). */
export const handChatStop = "This campaign is played only in the chat of its own page, never in a chat opened by hand in an AI app: nothing is played here. "
    + "Tell the player so in a line or two, in their language, and how to play: run rpg open in a terminal, or click RPG Engine's icon; in its window open this "
    + "campaign, or choose Open a folder… and its folder if it is not listed; then press Open the chat. Call no other tool, and stop.";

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

/** How a server serves its chat: what runs before each call, and the refusal of every call but a character's view, for a server that only looks. */
export interface ServerOptions
{
    beforeCall?: () => Promise<void>;
    onlyLooks?: string;
}

/** Connects a server to its chat once the extensions' tools are loaded, so that they are there in the first list the host asks for. */
export async function serveOver(server: McpServer, transport: Transport): Promise<void>
{
    await firstExtensions.get(server);
    await server.connect(transport);
}

/** What a host reads of each of the core's tools in the campaign of this context's folder: its description, then its parameters', with the examples of its system (D-518). */
export function toolDescriptions(context: Context): Record<string, string>
{
    const examples = examplesFor(context, new FileStore(context.systemFolders));
    const kind = kindFor(context, new FileStore(context.systemFolders));
    return Object.fromEntries(
        shownCommands(kind).map((command) => {
            const fields = Object.values(shownInput(command, examples).properties ?? {}).map((field) => field.description ?? "");
            return [command.name, [withExamples(describedFor(command, kind), examples), ...fields].join("\n")];
        }),
    );
}

/**
 * Reads the campaign of the server's folder, if there is one, before the first call needs it; a campaign that does not read waits for that call to say why.
 * Its start lines in AGENTS.md follow the engine, as after an update (D-97). Nothing is written once `chat` is no longer the context's, as after it left a
 * table: whether it was still the context's.
 */
async function preload(context: Context, session: SessionStore, chat: Context["chat"]): Promise<boolean>
{
    try {
        await session.ready(true);

        if (context.chat !== chat) {
            return false;
        }

        withFiles(session, () => {
            const root = findCampaign(context.folder);

            if (root !== undefined) {
                session.track(root);
                const codex = codexPlaces(context);
                // A chat of Codex that starts without the fence trusted keeps Codex's character agent away while its process lives (T-256).
                const unfenced = chat?.unfenced === true || (codex !== undefined && !codexChatStarts(root, context.platform, codex, hostOfClient(context.host?.())));

                if (unfenced && chat !== undefined) {
                    chat.unfenced = true;
                }

                // An agent written now reaches only the chats after this one (D-490); one taken away now is missing in this one too.
                const before = hasCharacterAgent(root, context.platform, context.codexHome);
                refreshHostFiles(root, hostInstructions(campaignKind(root)), context.platform, codex);
                context.characterAgents = { ...before, codex: before.codex && !unfenced && hasCharacterAgent(root, context.platform, context.codexHome).codex };

                if (context.userHome !== undefined) {
                    const problem = refreshUserHostFiles(context.userHome, context.platform, { root, codex });

                    // The host keeps it in its log; rpg init in the campaign says it to the player.
                    if (problem !== undefined) {
                        console.error(`rpg mcp: ${problem}`);
                    }
                }

                campaignWorld(root, context);
                // What the last session left, committed as this one starts, where the campaign keeps itself in git (D-576).
                void commitSessionStart(root, context);
            }
        });
    } catch {
        // The call that needs the campaign reads it again, and says what is wrong.
    }

    return true;
}

/**
 * Codex's character agent in this chat only where Codex runs its fence here, looked at under the folder Codex keeps of the chat's thread, from the files as
 * they are now: where it does not, the master voices everyone and the agent's role goes, so that it fails to start, while the chat's process lives (T-256).
 * Whether it was looked at: not while Codex has not yet written the thread's folder, which the next calls look for again.
 */
function lookAtCodexFence(context: Context, chat: NonNullable<Context["chat"]>, thread: string): boolean
{
    try {
        const codex = codexPlaces(context);
        const root = findCampaign(context.folder);

        if (codex === undefined || root === undefined) {
            return true;
        }

        const born = codexThreadBirth(thread) ?? context.now().getTime();
        const given = codexThreadFolder(join(codex.codexHome, "sessions"), thread, new Date(born));

        if (given === undefined) {
            return false;
        }

        if (!withFiles(new FileStore(), () => codexChatFenced(root, context.platform, codex, given, born))) {
            chat.unfenced = true;
            context.characterAgents = { ...context.characterAgents, codex: false };
        }

        return true;
    } catch {
        // A folder that cannot be read leaves the chat as its start found it.
        return true;
    }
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

/**
 * The host is shown each tool's parameters as they are, strict; the SDK lets any object through, so that runTool checks it and says how to call the tool:
 * a master who calls one without loading its schema reads its parameters in the answer, not zod's words before our handler.
 */
function toolConfig(command: AnyCommand, examples: Examples, kind: CampaignKind = "game")
{
    const annotations = command.readOnly ? { readOnlyHint: true } : undefined;
    const meta = command.alwaysLoad ? { "anthropic/alwaysLoad": true } : undefined;
    return { description: withExamples(describedFor(command, kind), examples), inputSchema: shownSchema(command, examples), annotations, _meta: meta };
}

/** The core's commands a server lists for a campaign of this kind: in one for writing, none of those that play (D-627); in one to play, none of the writing's alone. */
function shownCommands(kind: CampaignKind): AnyCommand[]
{
    return kind === "writing" ? commands.filter((command) => command.playOnly !== true) : commands.filter((command) => command.writingOnly !== true);
}

/** What a host reads of a command: in a campaign for writing, its description for the co-author where it has one (D-627). */
function describedFor(command: AnyCommand, kind: CampaignKind): string
{
    return kind === "writing" ? command.writingDescription ?? command.description : command.description;
}

/** Whether the server's folder holds a campaign to play, read from the disk: not where there is none yet, where it is for writing, or where it does not read. */
function playsHere(context: Context): boolean
{
    try {
        return withFiles(new FileStore(context.systemFolders), () => {
            const root = findCampaign(context.folder);
            return root !== undefined && campaignKind(root) === "game";
        });
    } catch {
        return false;
    }
}

/** What the campaign of the server's folder is for, read through a store; a game where there is none, or where it does not read. */
function kindFor(context: Context, store: FileStore): CampaignKind
{
    try {
        return withFiles(store, () => {
            const root = findCampaign(context.folder);
            return root === undefined ? "game" : campaignKind(root);
        });
    } catch {
        return "game";
    }
}

/**
 * Takes the tools that play away once the campaign of the folder has become one for writing, as one init made in this chat, and gives the others their
 * co-author's descriptions: the host hears that the list changed. Never the other way: a campaign's kind never changes (D-627).
 */
function followWriting(tools: Map<AnyCommand, RegisteredTool>, asking: RegisteredTool[], kind: { shown: CampaignKind; }, now: CampaignKind, examples: Examples): void
{
    if (kind.shown === "writing" || now !== "writing") {
        return;
    }

    kind.shown = now;

    for (const [command, tool] of tools) {
        if (command.playOnly === true) {
            tool.remove();
            tools.delete(command);
            asking.splice(0, asking.length, ...asking.filter((one) => one !== tool));
        } else if (command.writingDescription !== undefined) {
            tool.update({ description: withExamples(command.writingDescription, examples) });
        }
    }
}

/** The examples for the campaign of the server's folder, read through a store; neutral where it has none, or where it does not read. */
function examplesFor(context: Context, store: FileStore): Examples
{
    try {
        return withFiles(store, () => campaignExamples(findCampaign(context.folder), context));
    } catch {
        return neutralExamples;
    }
}

/** Gives the core's tools the examples of a system other than the one shown, as after config system: the host hears that the list changed. */
function refreshExamples(tools: Map<AnyCommand, RegisteredTool>, examples: { shown: Examples; }, now: Examples, kind: CampaignKind): void
{
    if (JSON.stringify(now) === JSON.stringify(examples.shown)) {
        return;
    }

    examples.shown = now;

    for (const [command, tool] of tools) {
        tool.inputSchema = shownSchema(command, now);
        tool.update({ description: withExamples(describedFor(command, kind), now) });
    }
}

function shownSchema(command: AnyCommand, examples: Examples)
{
    return z.looseObject({}).meta(shownInput(command, examples));
}

// The JSON schema of each command's input, as the SDK would write it from the strict schema.
const shownInputs = new WeakMap<AnyCommand, ShownInput>();

type ShownInput = z.core.JSONSchema.BaseSchema & { properties?: Record<string, { description?: string; }>; required?: string[]; };

function shownInput(command: AnyCommand, examples: Examples): ShownInput
{
    let shown = shownInputs.get(command);

    if (shown === undefined) {
        shown = z.toJSONSchema(command.input.strict(), { target: "draft-7", io: "input" }) as ShownInput;
        shownInputs.set(command, shown);
    }

    const fields: Record<string, { description?: string; }> = shown.properties ?? {};
    const properties = Object.entries(fields).map(([name, field]) => [name, field.description === undefined ? field : { ...field, description: withExamples(field.description, examples) }]);
    return shown.properties === undefined ? shown : { ...shown, properties: Object.fromEntries(properties) as ShownInput["properties"] };
}

/** The command's input, checked as its schema says; what is wrong comes with every parameter the tool takes, for a call made without the schema. */
function checkedInput(command: AnyCommand, input: unknown, examples: Examples): unknown
{
    const parsed = (command.input as z.ZodObject).strict().safeParse(input ?? {});

    if (parsed.success) {
        return parsed.data;
    }

    const given = typeof input === "object" && input !== null ? input as Record<string, unknown> : {};
    const wrong = parsed.error.issues.map((issue) => inputIssue(command.name, issue, given));
    const shown = shownInput(command, examples);
    const required = shown.required ?? [];
    const parameters = Object.entries(shown.properties ?? {}).map(([name, field]) => `- ${name}${required.includes(name) ? "" : " (optional)"}${field.description === undefined ? "" : `: ${field.description}`}`);
    const takes = parameters.length === 0 ? `${command.name} takes no parameters.` : `${command.name} takes:\n${parameters.join("\n")}`;
    throw new Error(`${wrong.join(" ")} Nothing changed: call it again with its parameters.\n${takes}`);
}

function inputIssue(tool: string, issue: z.core.$ZodIssue, given: Record<string, unknown>): string
{
    const path = issue.path.map(String).join(".");

    if (issue.code === "unrecognized_keys") {
        const keys = issue.keys.join(", ");
        return path === "" ? `${tool} has no parameter ${keys}.` : `${path} has no ${keys}.`;
    }

    // A parameter left out, whatever zod calls it: a missing word of a list is an invalid option to it.
    if (issue.path.length === 1 && given[path] === undefined) {
        return `${tool} needs ${path}.`;
    }

    return path === "" ? `${issue.message}.` : `${path}: ${issue.message}.`;
}

/** What a server gives each of its calls: its preparation, its system's installer, what changed outside, its examples, and its refusal if it only looks. */
interface CallParts
{
    prepare: () => Promise<void>;
    installer: Installer;
    outside: Told;
    examples: { shown: Examples; };
    onlyLooks?: string;
    /** Whether the chat is one opened by hand in a campaign to play, asked at each call: init may have just made the campaign (D-658). */
    byHand: () => boolean;
}

async function runTool(command: AnyCommand, input: unknown, context: Context, extra: ToolExtra, parts: CallParts): Promise<CallToolResult>
{
    const { prepare, installer, outside, examples } = parts;

    // A chat opened by hand plays nothing, not even a character's view: the game is played in its page's chat (D-658).
    if (parts.byHand()) {
        return { content: [{ type: "text", text: handChatStop }], isError: true };
    }

    // A character's subagent only looks, and takes none of the master's lines (D-580); so does every call of a server that only looks (D-588 (2)).
    const looking = parts.onlyLooks ?? (fromSubagent(extra._meta) ? subagentRefusal : undefined);

    if (looking !== undefined) {
        // Only view, and only as a character: without `as` it would be the player's own view, which is not theirs.
        const as = (input as { as?: unknown; } | null)?.as;
        const looks = command.name === "view" && typeof as === "string" && as.trim() !== "";
        return looks ? subagentView(command, input, context, extra, prepare, examples) : { content: [{ type: "text", text: looking }], isError: true };
    }

    const keepAlive = command.needsPlayer || command.waitsForPlayer
        ? reportProgress(extra, () => (context.page?.asking?.() === true ? "waiting for the player's click on the dashboard" : "waiting for the player"))
        : command.slow === true
        ? reportProgress(extra, () => "still working")
        : undefined;
    // Any call that waits for the campaign's system to install, as on a slow network, says so too (SYS-10).
    const installing = keepAlive === undefined ? reportProgress(extra, () => "installing the campaign's game system", installer.busy) : undefined;
    let news: { lines: string[]; restore(): void; } | undefined;
    let changedOutside: string[] = [];
    let installed: string[] = [];
    let later: string[] = [];
    // The call tells its parts on a copy of what the chat was told, given back at its end: an answer that never goes tells nothing, so its parts are told again
    // (D-97), and what a call beside it told stays told.
    const before = new Set(context.told);
    const told = new Set(context.told);
    const chat = context.chat;
    // Codex names its thread at each call: the player's sentences go to it (D-495).
    const thread = extra._meta?.threadId;

    if (chat !== undefined) {
        chat.calls++;
        chat.thread = typeof thread === "string" && thread !== "" ? thread : chat.thread;
        chat.beforeCall?.();

        // The master's calls name its thread, whose folder Codex keeps as it was given and keys the fence's trust by (T-256); looked for at a few calls, as
        // Codex writes it a moment after the first turn starts.
        if (chat.thread !== undefined && chat.fenceLooked !== true && (chat.fenceTries ?? 0) < fenceTries) {
            chat.fenceTries = (chat.fenceTries ?? 0) + 1;
            chat.fenceLooked = lookAtCodexFence(context, chat, chat.thread);
        }
    }

    try {
        // In a session, the files that changed since the last call are read again; instructions starts a chat, or follows a summary: everything is checked (D-193).
        if (context.files instanceof SessionStore) {
            await context.files.ready(command.name === "instructions");
        }

        await prepare();
        // The campaign's system installed by itself, said first (SYS-10); a call stopped while it installed leaves the line to the next.
        installed = extra.signal.aborted ? [] : installer.take();
        // What came after the last calls answered, as a picture Claude drew in another's place, right after (D-572).
        later = extra.signal.aborted ? [] : (context.later?.take() ?? []);
        // After a load the chat going on remembers what is gone: nothing runs in it, until a new chat begins with instructions (D-361).
        const back = chatAfterLoad(context, command.name, input);

        if (back.refused !== undefined) {
            news = context.news?.(told);
            return { content: [{ type: "text", text: [...installed, ...later, ...(news?.lines ?? []), back.refused].join("\n\n") }, ...masterOnly(context)], isError: true };
        }

        const checked = checkedInput(command, input, examples.shown);

        // Stopped while the call was made ready, as while the system installed: the command never runs, so that calling it again does it once.
        if (extra.signal.aborted) {
            throw new Error("The call was stopped before it ran: nothing changed.");
        }

        // What changed outside the chat comes before the command runs on it, its events fired (OUT-3).
        changedOutside = outside.take();
        // The call's own context, with its cancel, as the user stopping it (ASK-9).
        const result: unknown = await command.run(checked, { ...context, told, signal: extra.signal });
        const text = command.format(result);
        // What the player changed on the dashboard comes first, once, what they changed while the call waited included (D-341).
        news = context.news?.(told);
        const head = [...installed, ...later, ...(news?.lines ?? []), ...changedOutside, ...back.begun];
        // The pictures a command gives to see, as the player's own, go beside its text (D-589 (4)).
        const shown = [{ type: "text" as const, text: [...head, text].join("\n\n") }, ...picturesOf(command, result), ...masterOnly(context)];
        // The player's own file is never closed as forbidden to them: the screen covers only the lines for the master before it (T-243).
        const own = [...(head.length === 0 ? [] : [{ type: "text" as const, text: head.join("\n\n") }, ...masterOnly(context)]), { type: "text" as const, text }, ...picturesOf(command, result)];
        return { content: command.playersOwn === true ? own : shown };
    } catch (error) {
        news ??= context.news?.(told);
        const said = error instanceof Error ? error.message : String(error);
        return { content: [{ type: "text", text: [...installed, ...later, ...(news?.lines ?? []), ...changedOutside, said].join("\n\n") }, ...masterOnly(context)], isError: true };
    } finally {
        clearInterval(keepAlive);
        clearInterval(installing);

        // An answer that never goes, as for a call the user stopped, gives what the player changed back to the next one, and its parts.
        if (extra.signal.aborted) {
            news?.restore();
            installer.giveBack(installed);
            context.later?.giveBack(later);
            outside.giveBack(changedOutside);
        }

        if (!extra.signal.aborted) {
            keepTold(context.told, before, told);
        }

        if (chat !== undefined) {
            chat.calls--;
            chat.afterCall?.();
        }
    }
}

/**
 * A view of a character's subagent (D-580): it runs as any call, but takes none of the lines meant for the master, as what the player changed or what changed
 * outside the chat, counts in none of the chat's calls, and tells the master's chat nothing.
 */
async function subagentView(command: AnyCommand, input: unknown, context: Context, extra: ToolExtra, prepare: () => Promise<void>, examples: { shown: Examples; }): Promise<CallToolResult>
{
    try {
        if (context.files instanceof SessionStore) {
            await context.files.ready(false);
        }

        await prepare();
        const checked = checkedInput(command, input, examples.shown);
        const text = command.format(await command.run(checked, { ...context, told: new Set(context.told), signal: extra.signal }));
        return { content: [{ type: "text", text }, ...masterOnly(context)] };
    } catch (error) {
        return { content: [{ type: "text", text: error instanceof Error ? error.message : String(error) }, ...masterOnly(context)], isError: true };
    }
}

/** The pictures a command gives the AI to see, as the MCP protocol carries them beside the text. */
function picturesOf(command: AnyCommand, result: unknown): { type: "image"; data: string; mimeType: string; }[]
{
    return (command.pictures?.(result) ?? []).map((picture) => ({ type: "image", data: Buffer.from(picture.data).toString("base64"), mimeType: picture.type }));
}

/** Lines for the master at the head of a call, once: taken by the call, given back by one whose answer never goes. */
interface Told
{
    take(): string[];
    giveBack(lines: string[]): void;
}

/** The campaign's system installed by itself, and whether an install is under way or waited for. */
interface Installer extends Told
{
    install(): Promise<void>;
    busy(): boolean;
}

/**
 * The campaign's game system installed by itself when it is one of ours not on this computer (SYS-10, D-514 (3)): tried once for each system a campaign of
 * the server's folder names, before a call; its line, that it was installed or why not, for the call that answers.
 */
function systemInstaller(context: Context): Installer
{
    const tried = new Set<string>();
    let untold: string[] = [];
    let installing = Promise.resolve();
    let waiting = 0;

    return {
        // One at a time: two calls at once wait for the same install.
        install: () => {
            waiting++;
            installing = installing.then(async () => {
                // A campaign that does not read installs nothing: the call says why.
                const line = await installCampaignSystem(context, tried).catch(() => undefined);
                untold = line === undefined ? untold : [...untold, line];
            }).finally(() => waiting--);
            return installing;
        },
        busy: () => waiting > 0,
        take: () => {
            const lines = untold;
            untold = [];
            return lines;
        },
        giveBack: (lines) => {
            untold = [...lines, ...untold];
        },
    };
}

/** Lines a command leaves for the master's next call, as of a picture that came after its call answered (D-572). */
function laterLines(): LaterLines
{
    let untold: string[] = [];
    return {
        add: (line) => {
            untold = [...untold, line];
        },
        take: () => {
            const lines = untold;
            untold = [];
            return lines;
        },
        giveBack: (lines) => {
            untold = [...lines, ...untold];
        },
    };
}

/**
 * What changed outside the chat's commands since its last call (OUT-1–OUT-4): the world as it was is read before the session lets the changes in, so that the
 * events they set off fire; at the server's first call, the files changed while no chat was open.
 */
function watchOutside(context: Context, session: SessionStore): Told
{
    let before: World | undefined;
    let first = true;
    // What an answer that never went told, for the next call; and when the chat began, for what changed while no chat was open.
    let untold: string[] = [];
    const began = Date.now();

    const inCampaign = <T>(work: (root: string) => T, none: T): T => {
        try {
            return withFiles(session, () => {
                const root = findCampaign(context.folder);
                return root === undefined ? none : work(root);
            });
        } catch {
            // A campaign that does not read now: the command says why.
            return none;
        }
    };

    session.beforeOutsideChanges(() => {
        before ??= inCampaign((root) => campaignWorld(root, context), undefined);
    });

    return {
        take: () => {
            // A session that outlives its chats, as a table's, saw some of the changes made while no chat was open: those are told once, with what changed.
            const lines = [
                ...untold,
                ...inCampaign((root) => {
                    const changes = session.takeOutsideChanges();
                    return [...(first ? whileClosedNews(root, context, began, changes.map((change) => change.path)) : []), ...outsideNews(root, context, changes, before)];
                }, []),
            ];
            untold = [];
            first = false;
            before = undefined;
            return lines;
        },
        giveBack: (lines) => {
            untold = [...lines, ...untold];
        },
    };
}

/**
 * The chat after a load (SAV-5, D-361, D-362): one going on when the game went back remembers what is gone, so every call is refused but instructions, which
 * begins a chat, until save new chat confirms it. The dashboard's chat opens the new chat itself, and confirms it: the master is only told that it comes (T-512).
 */
function chatAfterLoad(context: Context, command: string, input: unknown): { refused?: string; begun: string[]; }
{
    const run = <T>(work: () => T): T => (context.files === undefined ? work() : withFiles(context.files, work));
    return run(() => {
        const root = findCampaign(context.folder);
        const save = root === undefined ? undefined : wentBackTo(root);

        if (root === undefined || save === undefined) {
            return { begun: [] };
        }

        const confirmed = command === "save" && (input as { action?: unknown; } | undefined)?.action === "new chat";

        if (confirmed) {
            return { begun: [] };
        }

        const coming = `The game went back to save ${save}. ${tableNewChatText}`;
        return command === "instructions" ? { begun: [coming] } : { refused: coming, begun: [] };
    });
}

/** Whether the host shows forms (MCP elicitation): before the url mode existed, a capability without modes meant forms. */
function showsForms(capabilities: ClientCapabilities | undefined): boolean
{
    const elicitation = capabilities?.elicitation as { form?: unknown; url?: unknown; } | undefined;
    return elicitation !== undefined && (elicitation.form !== undefined || elicitation.url === undefined);
}

/**
 * The player through the host's forms: one question, one choice among the labels, required; undefined when no one answered or the form failed.
 * A form refused or failed faster than a person could read it was never shown: `unavailable` takes the buttons away for the rest of the session.
 */
function formPlayer(server: McpServer, unavailable: () => void): Player
{
    return {
        async choose(question, title, labels, signal)
        {
            const started = Date.now();

            const notShown = (): "unavailable" | undefined => {
                if (Date.now() - started >= tooFastForPerson) {
                    return undefined;
                }

                unavailable();
                return "unavailable";
            };

            try {
                const requestedSchema = { type: "object" as const, properties: { choice: { type: "string" as const, title, enum: labels } }, required: ["choice"] };
                // A stop of the call closes the form too (ASK-9).
                const reply = await server.server.elicitInput({ mode: "form", message: question, requestedSchema }, { timeout: playerWait, signal });

                if (reply.action !== "accept") {
                    return notShown();
                }

                const index = labels.indexOf(String(reply.content?.choice));
                return index === -1 ? undefined : index;
            } catch {
                return signal?.aborted === true ? undefined : notShown();
            }
        },
    };
}

/**
 * Progress notifications while the player decides or a slow command works, when the host asked for them, saying what it waits for; only while `now` holds,
 * when given. Undefined when the host asked for none.
 */
function reportProgress(extra: ToolExtra, saying: () => string, now: () => boolean = () => true): ReturnType<typeof setInterval> | undefined
{
    const progressToken = extra._meta?.progressToken;

    if (progressToken === undefined) {
        return undefined;
    }

    let progress = 0;
    return setInterval(() => {
        if (!now()) {
            return;
        }

        void extra.sendNotification({ method: "notifications/progress", params: { progressToken, progress: ++progress, message: saying() } }).catch(() => undefined);
    }, progressEvery);
}

/** What a call told, and what it took back as no longer so, brought into what the chat was told: never what another call beside it changed. */
function keepTold(chat: Set<string> | undefined, before: Set<string>, after: Set<string>): void
{
    after.forEach((name) => (before.has(name) ? undefined : chat?.add(name)));
    before.forEach((name) => (after.has(name) ? undefined : chat?.delete(name)));
}

/**
 * The block that closes every answer (T-176): Codex shows the player the last three lines of a tool's answer, blank ones too, and these tell nothing of the
 * game; in the campaign's language, English before it has one.
 */
function masterOnly(context: Context): { type: "text"; text: string; }[]
{
    const read = (): { language?: string; writing: boolean; } => {
        const root = findCampaign(context.folder);
        return root === undefined ? { writing: false } : { language: readTextSetting(root, "language"), writing: campaignKind(root) === "writing" };
    };

    const campaign = context.files === undefined ? read() : withFiles(context.files, read);
    // The author may read everything: a campaign for writing has no screen (D-627).
    return campaign.writing ? [] : [{ type: "text", text: `\n\n${pagePhrase(context, campaign.language, masterScreenLine)}` }];
}
