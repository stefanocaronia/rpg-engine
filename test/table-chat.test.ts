import { mkdirSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { codexFence, codexHookHash } from "../src/campaign/host-files/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { view } from "../src/commands/view/view.ts";
import type { Context } from "../src/core/context.ts";
import type { HostId } from "../src/core/hosts.ts";
import { FileStore, withFiles } from "../src/core/store.ts";
import type { Failure, MasterChat, MasterDriver, MasterEvent, MasterModel, MasterOptions, ModelsOptions } from "../src/master/index.ts";
import type { TurnSight } from "../src/server/dashboard/index.ts";
import { flowSessions, markedUnseen, readFlow, unseenWords } from "../src/server/flow/index.ts";
import { type ChatShown, type TableChat, tableChat, type TableChatOptions } from "../src/server/table/chat/index.ts";
import { type LastChat, readLastChat, writeLastChat } from "../src/server/table/last-chat.ts";
import { type ResolvedMarks, storyMarks, turnSight } from "../src/server/table/marks.ts";
import { pictureSeen, picturesSet } from "../src/server/table/pictures.ts";
import { tableFile } from "../src/server/table/place.ts";
import { drivenHelpers } from "./fake-helpers.ts";
import { inPlay, makeTempFolder, testContext } from "./support.ts";

// The table's own chat with the master, against a host the test drives: no process.

/** A chat with the master the test drives: what it was sent, interrupted and closed, and the events it tells. */
interface FakeMaster extends MasterChat
{
    options: MasterOptions;
    sent: string[];
    interrupted: number;
    closed: boolean;
    /** Whether it was closed gently, its program let go to end by itself. */
    gently?: boolean;
    /** Whether send says no, as while the host's turn runs; the models asked in the open chat, and whether it takes them. */
    refuses: boolean;
    changed: string[];
    takesModels: boolean;
    emit(event: MasterEvent): void;
}

function fakeMaster(options: MasterOptions): FakeMaster
{
    let listener: ((event: MasterEvent) => void) | undefined;
    const fake: FakeMaster = {
        options,
        sent: [],
        interrupted: 0,
        closed: false,
        refuses: false,
        changed: [],
        takesModels: true,
        send: (text) => {
            if (fake.refuses) {
                return false;
            }

            fake.sent.push(text);
            return true;
        },
        onEvent: (given) => (listener = given),
        interrupt: () => fake.interrupted++,
        close: (gently) => {
            fake.closed = true;
            fake.gently = gently === true;
        },
        emit: (event) => listener?.(event),
        // A driver whose model changes in an open chat, where the test says so.
        ...(changing
            ? {
                setModel: (model: string, effort?: string): boolean => {
                    fake.changed.push(`${model} ${effort ?? "-"}`);
                    return fake.takesModels;
                },
            }
            : {}),
    };
    return fake;
}

const driver: MasterDriver = {
    open: () => {
        throw new Error("The test opens through its own open.");
    },
    missing: () => missing,
    program: () => ({ command: "claude-program", args: [] }),
    environment: (environment) => ({ ...environment, DRIVER: "yes" }),
    models: (options) => {
        asked.push(options);
        return Promise.resolve(listed);
    },
    model: "sonnet",
    efforts: ["low", "high"],
    web: "WebSearch",
};

let root: string;
let home: string;
let masters: FakeMaster[];
let found: boolean;
let elsewhere: boolean;
let changes: number;
let idles: number;
let logged: string[];
let tokens: number;
let missing: string | undefined;
let left: string[];
// The models the host lists, and every ask of them.
let listed: MasterModel[];
let asked: ModelsOptions[];
// Whether the fake masters change their model in an open chat.
let changing: boolean;

beforeEach(() => {
    root = makeTempFolder();
    home = makeTempFolder();
    masters = [];
    found = true;
    elsewhere = false;
    changes = 0;
    idles = 0;
    logged = [];
    tokens = 0;
    missing = undefined;
    left = [];
    listed = [];
    asked = [];
    changing = false;
});

function chatWith(overrides: Partial<TableChatOptions> = {}): TableChat
{
    return tableChat({
        root,
        home,
        environment: { PATH: "/bin" },
        platform: "linux",
        userHome: "/home/player",
        open: (host, options) => {
            const master = fakeMaster(options);
            masters.push(master);
            return host === "claudeCode" ? master : undefined;
        },
        driver: (host) => (host === "claudeCode" ? { ...driver, program: () => (found ? { command: "claude-program", args: [] } : undefined) } : undefined),
        npmProgram: () => undefined,
        elsewhere: () => elsewhere,
        changed: () => changes++,
        idle: () => idles++,
        newToken: () => `token-${++tokens}`,
        log: (line) => logged.push(line),
        left: (token) => left.push(token),
        ...overrides,
    });
}

const choice = { host: "claudeCode" as HostId, model: "sonnet" };

/** The campaign's last chat as a table leaves it, with its file in the campaign, which a chat with a session has. */
function writeKeptLastChat(last: Omit<LastChat, "root" | "flow">): void
{
    const flow = "2026-11-20 09-00-00.jsonl";
    mkdirSync(join(root, "sessions", "table-chats"), { recursive: true });
    writeFileSync(join(root, "sessions", "table-chats", flow), "");
    writeLastChat(home, root, { root, ...last, flow });
}

/** A chat opened with the choice, and its fake master. */
function opened(overrides: Partial<TableChatOptions> = {}): { chat: TableChat; master: FakeMaster; }
{
    const chat = chatWith(overrides);
    expect(chat.open(choice)).toBeUndefined();
    return { chat, master: masters.at(-1)! };
}

/** A chat opened once the page showed the hosts and their models arrived: the models of an open chat's host are never asked meanwhile. */
async function openedKnowing(overrides: Partial<TableChatOptions> = {}): Promise<{ chat: TableChat; master: FakeMaster; }>
{
    const chat = chatWith(overrides);
    chat.shown();
    await settle();
    expect(chat.open(choice)).toBeUndefined();
    return { chat, master: masters.at(-1)! };
}

function shownWithout(chat: TableChat, ...left: (keyof ChatShown)[]): Partial<ChatShown>
{
    const shown: Partial<ChatShown> = chat.shown();
    left.forEach((key) => delete shown[key]);
    return shown;
}

describe("the table's chat with the master", () => {
    it("shows the hosts with a driver, whether each is on this computer, its model and efforts, and no chat before one opens", () => {
        const notReady = (id: string, name: string): object => ({ id, name, ready: false, found: false, model: "", efforts: [], models: [] });
        expect(chatWith().shown()).toEqual({
            hosts: [
                { id: "claudeCode", name: "Claude Code", ready: true, found: true, model: "sonnet", efforts: ["low", "high"], models: [] },
                notReady("codex", "Codex"),
                notReady("antigravity", "Antigravity"),
                notReady("openCode", "OpenCode"),
            ],
            messages: [],
            elsewhere: false,
        });
        found = false;
        expect(chatWith().shown().hosts[0].found).toBe(false);
        expect(chatWith({ npmProgram: (host) => (host === "claudeCode" ? { command: "node", args: ["cli.js"] } : undefined) }).shown().hosts[0].found).toBe(true);
    });

    it("looks for the host's program again only after a few seconds", () => {
        let time = 0;
        const chat = chatWith({ now: () => time });
        expect(chat.shown().hosts[0].found).toBe(true);
        found = false;
        time += 4000;
        expect(chat.shown().hosts[0].found).toBe(true);
        time += 1000;
        expect(chat.shown().hosts[0].found).toBe(false);
    });

    it("opens the host's program in the campaign, with the tools of the table, none that reads a file, the driver's environment and a token of its own", () => {
        const { chat, master } = opened();
        expect(master.options).toEqual({
            folder: root,
            program: { command: "claude-program", args: [] },
            model: "sonnet",
            allowed: ["rpg", "web", "fetch", "agent", "image"],
            // A host that reads without asking may read the player's files there alone (D-589 (2)).
            readable: [join(root, "inbox")],
            compactAt: 200_000,
            environment: { PATH: "/bin", DRIVER: "yes", RPG_TABLE_MASTER: "token-1" },
            failed: expect.any(Function) as unknown,
            log: expect.any(Function) as unknown,
        });
        expect(changes).toBe(1);
        expect(chat.active()).toBe(true);
        expect(chat.inTurn()).toBe(false);
        expect(chat.owns({ RPG_TABLE_MASTER: "token-1" })).toBe(true);
        expect(chat.owns({ RPG_TABLE_MASTER: "token-2" })).toBe(false);
        expect(chat.owns({})).toBe(false);
        expect(shownWithout(chat, "hosts")).toEqual({ last: { host: "claudeCode", model: "sonnet", resumable: false }, chat: { host: "claudeCode", model: "sonnet", state: "idle" }, messages: [], elsewhere: false });
    });

    it("gives the host the trust of the campaign's fence of Codex for the chat alone, under the campaign's folder, where the campaign has the fence (T-532)", () => {
        mkdirSync(join(root, ".codex"), { recursive: true });
        writeFileSync(join(root, ".codex", "hooks.json"), JSON.stringify({ hooks: { PreToolUse: [{ matcher: "Bash", hooks: [] }, codexFence("linux")] } }));
        const { master } = opened();
        expect(master.options.trustedHooks).toMatchObject({ [`${join(root, ".codex", "hooks.json")}:pre_tool_use:1:0`]: codexHookHash(codexFence("linux")) });
    });

    it("gives the effort chosen, and a new token to each chat", () => {
        const chat = chatWith();
        expect(chat.open({ ...choice, effort: "high" })).toBeUndefined();
        expect(masters[0].options.effort).toBe("high");
        chat.close();
        expect(chat.open(choice)).toBeUndefined();
        expect(masters[1].options.environment.RPG_TABLE_MASTER).toBe("token-2");
        expect(chat.owns({ RPG_TABLE_MASTER: "token-1" })).toBe(false);
    });

    it("refuses, in words with their code and values, a second chat, one while a chat opened by hand sits, a host with no driver or not here, no model, an effort the host does not know", () => {
        const chat = chatWith();
        elsewhere = true;
        // A code with no values.
        expect(chat.open(choice)).toEqual({ error: "A chat opened by hand plays this campaign: close it, then open the chat here.", code: "chat-by-hand" });
        elsewhere = false;
        // Every host of the registry has a driver: this one is left out by the drivers the test gives, while the hosts offered are still the registry's.
        expect(chat.open({ host: "codex", model: "gpt" })).toEqual({
            error: "The page cannot open a chat with Codex yet: choose Claude Code or Codex or Antigravity or OpenCode.",
            code: "host-not-yet",
            values: { host: "Codex", hosts: "Claude Code or Codex or Antigravity or OpenCode" },
        });
        found = false;
        expect(chat.open(choice)).toEqual({ error: "Claude Code is not on this computer: install it, then try again.", code: "app-missing", values: { host: "Claude Code" } });
        found = true;
        expect(chat.open({ ...choice, model: " " })).toEqual({ error: "Choose the model Claude Code plays the master with.", code: "model-needed", values: { host: "Claude Code" } });
        expect(chat.open({ ...choice, effort: "max" })).toEqual({
            error: "Claude Code knows no effort max: choose one of low, high.",
            code: "effort-unknown",
            values: { host: "Claude Code", effort: "max", efforts: "low, high" },
        });
        expect(masters).toEqual([]);
        expect(chat.open(choice)).toBeUndefined();
        expect(chat.open(choice)).toEqual({ error: "A chat with the master is open already: close it first.", code: "chat-open" });
        expect(masters).toHaveLength(1);
    });

    it("refuses a model no host's program may take, what the campaign lacks for the host, and a program that does not start: what is not the table's own in a value", () => {
        const chat = chatWith();
        expect(chat.open({ ...choice, model: "--dangerously-skip-permissions" })).toEqual({
            error: "That is no name of a model: --dangerously-skip-permissions.",
            code: "model-no-name",
            values: { model: "--dangerously-skip-permissions", host: "Claude Code" },
        });
        // A driver that says what the campaign lacks in words alone: the words, with no code.
        missing = "This campaign has no .mcp.json: run rpg init.";
        expect(chat.open(choice)).toEqual({ error: "This campaign has no .mcp.json: run rpg init." });
        missing = undefined;
        expect(masters).toEqual([]);

        // One that says it with its code, as the engine's own drivers do.
        const lacking = (): Failure => ({ why: "This campaign has no .mcp.json, which tells Claude Code how to start the game's server.", code: "no-server-file", values: { file: ".mcp.json", host: "Claude Code" } });
        const coded = chatWith({ driver: (host) => (host === "claudeCode" ? { ...driver, program: () => ({ command: "claude-program", args: [] }), lacking } : undefined) });
        expect(coded.open(choice)).toEqual({
            error: "This campaign has no .mcp.json, which tells Claude Code how to start the game's server.",
            code: "no-server-file",
            values: { file: ".mcp.json", host: "Claude Code" },
        });
        expect(masters).toEqual([]);

        // What the system said as the program did not start travels as it is, in a value.
        const broken = chatWith({
            open: () => {
                throw new Error("spawn ENAMETOOLONG");
            },
        });
        expect(broken.open(choice)).toEqual({ error: "Claude Code could not start: spawn ENAMETOOLONG.", code: "host-not-started", values: { host: "Claude Code", why: "spawn ENAMETOOLONG" } });
        expect(broken.active()).toBe(false);
    });

    it("knows every token it gave a host, open or closed, and tells the server of a chat closed or ended to leave", () => {
        const { chat, master } = opened();
        expect(chat.gave({ RPG_TABLE_MASTER: "token-1" })).toBe(true);
        chat.close();
        expect(left).toEqual(["token-1"]);
        expect(chat.gave({ RPG_TABLE_MASTER: "token-1" })).toBe(true);
        expect(chat.owns({ RPG_TABLE_MASTER: "token-1" })).toBe(false);
        master.emit({ type: "ended", why: "late" });
        expect(left).toEqual(["token-1"]);

        chat.open(choice);
        masters[1].emit({ type: "ended", why: "the host's program ended (exit code 1)" });
        expect(left).toEqual(["token-1", "token-2"]);
        expect(chat.gave({ RPG_TABLE_MASTER: "token-2" })).toBe(true);
        expect(chat.gave({ RPG_TABLE_MASTER: "token-3" })).toBe(false);
        expect(chat.gave({})).toBe(false);
    });

    it("tells the master the words given, and keeps for the page the sentence alone where it is given", () => {
        const { chat, master } = opened();
        expect(chat.say("I open the chest.\n\nWhat the character knows of the chest.", "I open the chest.")).toBe("sent");
        expect(master.sent).toEqual(["I open the chest.\n\nWhat the character knows of the chest."]);
        expect(chat.shown().messages).toEqual([{ id: 1, from: "player", text: "I open the chest." }]);
    });

    it("tells the master what time it is with the words, in a game that runs in real time, and never shows it as the player's (TIM-9)", () => {
        let now = 1000;
        const asked: (number | undefined)[] = [];
        const { chat, master } = opened({ now: () => now, clock: (since) => (asked.push(since), since === undefined ? undefined : "It is 15:47.") });
        chat.say("I come in.");
        now = 5000;
        master.emit({ type: "turnEnd", reason: "done" });
        now = 9000;
        chat.say("I am back.");
        expect(asked).toEqual([undefined, 5000]);
        expect(master.sent).toEqual(["I come in.", "I am back.\n\n[From the table, not the player: It is 15:47.]"]);
        expect(chat.shown().messages.filter(({ from }) => from === "player").map((message) => "text" in message && message.text)).toEqual(["I come in.", "I am back."]);
    });

    it("keeps the files the player attached with their words, in the chat and in its flow, which reads back only a list of names (D-589 (4))", () => {
        const { chat, master } = opened();
        const files = ["inbox/map.png", "inbox/sheet.pdf"];
        expect(chat.say("Here.\n\nThe player attached: inbox/map.png, inbox/sheet.pdf.", "Here.", files)).toBe("sent");
        expect(master.sent).toEqual(["Here.\n\nThe player attached: inbox/map.png, inbox/sheet.pdf."]);
        expect(chat.shown().messages).toEqual([{ id: 1, from: "player", text: "Here.", files }]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages).toEqual([{ id: 1, from: "player", text: "Here.", files }]);
        const broken = [{ id: 2, from: "player", text: "A.", files: [1] }, { id: 3, from: "player", text: "B.", files: "inbox/x.png" }];
        writeFileSync(join(root, "sessions", "table-chats", flow), broken.map((line) => `${JSON.stringify(line)}\n`).join(""));
        expect(readFlow(root, flow, 50).messages).toEqual([{ id: 2, from: "player", text: "A." }, { id: 3, from: "player", text: "B." }]);
    });

    it("puts the name of the character who speaks in front of the words for the master, keeping it beside them for the page and in the flow (T-273)", () => {
        const { chat, master } = opened();
        expect(chat.say("I open the chest.\n\nWhat the character knows of the chest.", "I open the chest.", undefined, false, undefined, "Mira")).toBe("sent");
        expect(master.sent).toEqual(["Mira: I open the chest.\n\nWhat the character knows of the chest."]);
        expect(chat.shown().messages).toEqual([{ id: 1, from: "player", text: "I open the chest.", speaker: "Mira" }]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages).toEqual([{ id: 1, from: "player", text: "I open the chest.", speaker: "Mira" }]);
        master.emit({ type: "text", block: 0, text: "The lid creaks." });
        master.emit({ type: "turnEnd", reason: "done" });
        // Without a speaker, as with one character, the words go as they are.
        expect(chat.say("[OOC: a pause?]")).toBe("sent");
        expect(master.sent.at(-1)).toBe("[OOC: a pause?]");
        expect(chat.shown().messages.at(-1)).toEqual({ id: 3, from: "player", text: "[OOC: a pause?]" });
    });

    it("tells the master quiet words, as Begin sends, keeping them neither for the page nor in the chat's flow", () => {
        const { chat, master } = opened();
        expect(chat.say("[OOC: let's begin]", undefined, undefined, true)).toBe("sent");
        // Marked as unseen, for a copy of the chat made by the host's app to leave them out.
        expect(master.sent).toEqual([markedUnseen("[OOC: let's begin]")]);
        expect(unseenWords(master.sent[0] ?? "")).toBeNull();
        expect(chat.inTurn()).toBe(true);
        master.emit({ type: "text", block: 0, text: "The tavern is loud tonight." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages).toEqual([{ id: 1, from: "master", text: "The tavern is loud tonight." }]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages).toEqual([{ id: 1, from: "master", text: "The tavern is loud tonight." }]);
    });

    it("tells the campaign each turn's end, done or failed, never a turn the host only goes on with: an adventure written commits there (T-456)", () => {
        let answered = 0;
        const { chat, master } = opened({ answered: () => answered++ });
        chat.say("Write the inn.");
        master.emit({ type: "text", block: 0, text: "Written." });
        expect(answered).toBe(0);
        master.emit({ type: "turnEnd", reason: "done" });
        expect(answered).toBe(1);
        chat.say("And its cellar.");
        master.emit({ type: "turnEnd", reason: "failed", why: "the model did not answer" });
        expect(answered).toBe(2);
    });

    it("keeps the line of what quiet words ask once their turn begins, never when refused, and says nothing of a turn that ends silent for it (T-328)", () => {
        const { chat, master } = opened();
        const note = { text: "A picture of Bruna was asked for from the dashboard: it shows there when it is ready.", mark: { code: "picture-asked", values: { page: "Bruna" } } };
        master.refuses = true;
        expect(chat.say("Make a picture of Bruna.", undefined, undefined, true, note)).toBe("busy");
        expect(chat.shown().messages).toEqual([]);
        master.refuses = false;
        expect(chat.say("Make a picture of Bruna.", undefined, undefined, true, note)).toBe("sent");
        const line = { id: 2, from: "table", text: note.text, code: "picture-asked", values: { page: "Bruna" } };
        expect(unseenWords(master.sent.at(-1) ?? "")).toEqual(note.mark);
        expect(chat.shown().messages).toEqual([line]);
        // Made without a word, as told: no line that the master said nothing; what it writes all the same, as the story going on, never shows.
        master.emit({ type: "text", block: 0, text: "The smith is still waiting for your signal." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages).toEqual([line]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages).toEqual([line]);
        // The next turn of the player's words is as ever.
        chat.say("Hello");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.at(-1)).toMatchObject({ from: "table", code: "turn-silent" });
    });

    it("keeps the line of what the adventure lacks, asked from the page, and says a turn that answers it without a word is silent, as any other", () => {
        const { chat, master } = opened();
        const note = { text: "The author asked the co-author what Cantina lacks.", mark: { code: "lack-asked", values: { page: "Cantina" } } };
        expect(chat.say("Fill what Cantina lacks.", undefined, undefined, true, note)).toBe("sent");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.map((message) => message.from === "table" ? message.code : message.from)).toEqual(["lack-asked", "turn-silent"]);
        expect(chat.awaitsPictures()).toBe(false);
    });

    it("keeps no message of the master's with no word, as a lone dash: the turn is silent, and the next words are kept as ever (T-328)", () => {
        const { chat, master } = opened();
        chat.say("Open the door");
        master.emit({ type: "text", block: 0, text: " — " });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages).toEqual([
            { id: 1, from: "player", text: "Open the door" },
            { id: 3, from: "table", text: "The master ended its turn without writing anything. Write to it again.", code: "turn-silent" },
        ]);
        // Punctuation that words follow is the start of a message.
        chat.say("Again");
        master.emit({ type: "text", block: 0, text: "—" });
        master.emit({ type: "text", block: 0, text: " the door opens." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.at(-1)).toEqual({ id: 5, from: "master", text: "— the door opens." });
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages.map((message) => message.text)).not.toContain(" — ");
    });

    it("says in the chat that a picture asked from the page is ready, or why it failed, once each, and forgets one not heard of in three minutes (T-328)", () => {
        let time = 1_000_000;
        const pictures = new Map<string, string>([["Bruna", "bruna.png?v=1"]]);
        const refusals = new Map<string, { why: string; at: number; }>();
        const { chat, master } = opened({
            now: () => time,
            picture: (page) => pictures.get(page),
            pictureRefused: (page, since) => {
                const refused = refusals.get(page);
                return refused !== undefined && refused.at >= since ? refused.why : undefined;
            },
        });

        const ask = (page: string): void => {
            const note = { text: `A picture of ${page} was asked for.`, mark: { code: "picture-asked", values: { page } } };
            expect(chat.say(`Draw ${page}.`, undefined, undefined, true, note)).toBe("sent");
            master.emit({ type: "turnEnd", reason: "done" });
        };

        const lines = () => chat.shown().messages.filter((message) => message.from === "table" && message.code !== "picture-asked");

        // A refusal older than the request is another's.
        refusals.set("Anwy", { why: "old", at: time - 1 });
        ask("Bruna");
        ask("Anwy");
        ask("Lupa");
        expect(chat.awaitsPictures()).toBe(true);
        // Nothing changed yet: nothing said.
        chat.campaignChanged();
        expect(lines()).toEqual([]);
        // Bruna's new picture came; Anwy's making failed.
        time += 1000;
        pictures.set("Bruna", "bruna.webp?v=2");
        refusals.set("Anwy", { why: "the maker refused it.", at: time });
        chat.campaignChanged();
        expect(lines()).toEqual([
            { id: expect.any(Number), from: "table", text: "The picture of Bruna is ready.", code: "picture-ready", values: { page: "Bruna" } },
            { id: expect.any(Number), from: "table", text: "The picture of Anwy could not be made: the maker refused it.", code: "picture-refused", values: { page: "Anwy", why: "the maker refused it." } },
        ]);
        // Never twice; Lupa's past three minutes is forgotten without a word.
        time += 3 * 60_000 + 1;
        pictures.set("Lupa", "lupa.png?v=1");
        chat.campaignChanged();
        expect(lines()).toHaveLength(2);
        expect(chat.awaitsPictures()).toBe(false);
    });

    it("says in the chat that a picture the master made in a turn is ready, however it was asked, once, until three minutes after the turn (T-243)", () => {
        let time = 1_000_000;
        const pictures = new Map<string, string>([["Scala dei frati", "scala.svg?v=1"]]);
        const set: { page: string; at: number; }[] = [];
        const { chat, master } = opened({ now: () => time, picture: (page) => pictures.get(page), picturesSet: (since) => set.filter((one) => one.at >= since) });

        const made = (page: string, file: string): void => {
            time += 1000;
            pictures.set(page, file);
            set.push({ page, at: time });
        };

        const ready = () => chat.shown().messages.flatMap((message) => (message.from === "table" && message.code === "picture-ready" ? [message.values?.page] : []));

        // One made before any turn is no turn's.
        made("Bruna", "bruna.png?v=1");
        expect(chat.awaitsPictures()).toBe(false);
        time += 1000;
        // Asked in words: the master makes it while the turn runs.
        expect(chat.say("Fammi un'immagine della Scala dei frati")).toBe("sent");
        expect(chat.awaitsPictures()).toBe(true);
        made("Scala dei frati", "scala.svg?v=2");
        chat.campaignChanged();
        master.emit({ type: "text", block: 0, text: "È pronta." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(ready()).toEqual(["Scala dei frati"]);
        // Never twice; one the maker gives after the turn's end still is the turn's.
        chat.campaignChanged();
        made("Anwy", "anwy.png?v=1");
        chat.campaignChanged();
        expect(ready()).toEqual(["Scala dei frati", "Anwy"]);
        // Asked from the page too: said once, as ready.
        const note = { text: "A picture of Lupa was asked for.", mark: { code: "picture-asked", values: { page: "Lupa" } } };
        expect(chat.say("Draw Lupa.", undefined, undefined, true, note)).toBe("sent");
        master.emit({ type: "turnEnd", reason: "done" });
        made("Lupa", "lupa.png?v=1");
        chat.campaignChanged();
        chat.campaignChanged();
        expect(ready()).toEqual(["Scala dei frati", "Anwy", "Lupa"]);
        // Three minutes after the turn, one made is no longer the master's of it.
        time += 3 * 60_000;
        made("Bruna", "bruna.png?v=2");
        chat.campaignChanged();
        expect(ready()).toEqual(["Scala dei frati", "Anwy", "Lupa"]);
        expect(chat.awaitsPictures()).toBe(false);
    });

    it("says a picture ready as the player sees its page: by what they saw of one known by sight alone, and never of one they do not see (T-243)", () => {
        let time = 1_000_000;
        const set: { page: string; at: number; }[] = [];
        const seen = new Map([["Varro", { name: "Varro", type: "character" }], ["Strega", { name: "figura velata", type: "character", seen: "seen-1-1" }]]);
        const { chat, master } = opened({ now: () => time, picture: (page) => `${page}.png?v=1`, picturesSet: (since) => set.filter((one) => one.at >= since), pictureSeen: (page) => seen.get(page) });
        expect(chat.say("Draw them all.")).toBe("sent");

        for (const page of ["Varro", "Strega", "Lupo"]) {
            time += 1000;
            set.push({ page, at: time });
        }

        chat.campaignChanged();
        master.emit({ type: "text", block: 0, text: "Done." });
        master.emit({ type: "turnEnd", reason: "done" });
        chat.campaignChanged();
        expect(chat.shown().messages.filter((message) => message.from === "table")).toEqual([
            { id: expect.any(Number), from: "table", text: "The picture of Varro is ready.", code: "picture-ready", values: { page: "Varro", type: "character" } },
            { id: expect.any(Number), from: "table", text: "The picture of figura velata is ready.", code: "picture-ready", values: { page: "figura velata", type: "character", seen: "seen-1-1" } },
        ]);
    });

    it("reads how the player sees a page: by its name where they know it, by what they saw where they know it by sight alone, none where they never saw it (T-243)", async () => {
        const context = testContext(root);

        const run = async (...args: string[]): Promise<void> => {
            const result = await runCommandLine(args, context);
            expect(result.exitCode, result.output).toBe(0);
        };

        await run("init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        inPlay(root);
        await run("write", "Kira", "--type", "character", "--set", "role=pc", "--text", "Una cacciatrice.");
        await run("write", "Castello", "--type", "place", "--text", "Mura nere.", "--add", "contains=[[Kira]]");
        await run("write", "Varro", "--type", "character", "--set", "role=npc", "--text", "Il mugnaio.");
        await run("write", "Strega", "--type", "character", "--set", "role=npc", "--text", "Vive nel bosco.");
        await run("write", "Lupo", "--type", "creature", "--text", "Un lupo grigio.");
        await run("write", "Kira", "--add", "knows=[[Castello]]", "--add", "knows=[[Varro]]");
        await run("advance", "--to", "day 1, 08:00");
        await run("scene", "open", "--title", "Nebbia", "--type", "social", "--place", "Castello", "--with", "Kira", "--with", "Strega", "--seen", "Strega=figura velata");
        await run("scene", "close", "--summary", "Nebbia.");
        const seen = (name: string) => withFiles(new FileStore(context.systemFolders), () => pictureSeen(root, context, name));
        expect(seen("Kira")).toEqual({ name: "Kira", type: "character" });
        expect(seen("Varro")).toEqual({ name: "Varro", type: "character" });
        expect(seen("Strega")).toEqual({ name: "figura velata", type: "character", seen: "seen-1-1" });
        expect(seen("Lupo")).toBeUndefined();
        expect(seen("Nessuno")).toBeUndefined();
    });

    it("reads in the log the pictures the master set since a time, never the player's (T-243)", () => {
        const entry = (at: string, type: string, by: string, page: string): string => JSON.stringify({ id: at, at, type, by, visibility: "public", data: { page } });
        const lines = [
            entry("2026-12-14T22:00:00.000Z", "image-set", "master", "Bruna"),
            entry("2026-12-14T22:58:19.422Z", "image-set", "master", "Scala dei frati"),
            entry("2026-12-14T22:59:00.000Z", "image-set", "player", "Anwy"),
            entry("2026-12-14T22:59:30.000Z", "image-refused", "master", "Lupa"),
        ];
        writeFileSync(join(root, "log.jsonl"), lines.join("\n") + "\n");
        expect(picturesSet(root, Date.parse("2026-12-14T22:30:00.000Z"))).toEqual([{ page: "Scala dei frati", at: Date.parse("2026-12-14T22:58:19.422Z") }]);
    });

    it("logs what failed while it heard the master", () => {
        const { master } = opened();
        master.options.failed?.(new Error("the page's delivery broke"));
        expect(logged).toEqual(["The table's chat failed while hearing the master: the page's delivery broke"]);
    });

    it("says the player's words, and refuses them while a turn runs or the host says no, and with no chat", () => {
        const chat = chatWith();
        expect(chat.say("Hello")).toBe("closed");
        chat.open(choice);
        const master = masters[0];
        expect(chat.say("Open the door")).toBe("sent");
        expect(master.sent).toEqual(["Open the door"]);
        expect(chat.inTurn()).toBe(true);
        expect(chat.say("And again")).toBe("busy");
        master.emit({ type: "turnEnd", reason: "done" });
        master.refuses = true;
        expect(chat.say("Refused")).toBe("busy");
        expect(chat.inTurn()).toBe(false);
        // A turn that ends with nothing written says so on the page.
        expect(chat.shown().messages).toEqual([
            { id: 1, from: "player", text: "Open the door" },
            { id: 2, from: "table", text: "The master ended its turn without writing anything. Write to it again.", code: "turn-silent" },
        ]);
    });

    it("writes to the master once to go on, where its turn ends without a word after a tool it was refused, the player's turn going on, unseen", () => {
        const { chat, master } = opened();
        chat.say("Climb the wall");
        master.emit({ type: "permission", name: "run_command", kind: "shell", allowed: false });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(master.sent).toEqual(["Climb the wall", "The table refused run_command: you cannot use it here. Go on with the game's commands, and answer the player. The web stays open to read: WebSearch."]);
        expect(chat.inTurn()).toBe(true);
        expect(idles).toBe(0);
        expect(chat.shown().messages).toEqual([{ id: 1, from: "player", text: "Climb the wall" }]);
        master.emit({ type: "text", block: 0, text: "The wall is slick." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.inTurn()).toBe(false);
        expect(chat.shown().messages).toEqual([{ id: 1, from: "player", text: "Climb the wall" }, { id: 2, from: "master", text: "The wall is slick." }]);
        // In the campaign's file, the player's turn ends once, after the master's words.
        const folder = join(root, "sessions", "table-chats");
        const lines = readFileSync(join(folder, readdirSync(folder)[0]), "utf8").trim().split("\n");
        expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>).map((line) => line.from ?? line.turn)).toEqual(["player", "master", "ended"]);
    });

    it("says which tool the master was refused, where its turn ends without a word after it once more; nothing where it wrote", () => {
        const { chat, master } = opened();
        chat.say("Climb the wall");
        master.emit({ type: "permission", name: "run_command", kind: "shell", allowed: false });
        master.emit({ type: "turnEnd", reason: "done" });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(master.sent).toHaveLength(2);
        expect(chat.shown().messages.at(-1)).toEqual({
            id: 2,
            from: "table",
            text: "The master ended its turn without writing anything. Write to it again. It tried to use run_command, which the master may not use here.",
            // The tool's name is the host's own: a value, as it came.
            code: "turn-silent-tool",
            values: { tool: "run_command" },
        });

        chat.say("Again");
        master.emit({ type: "text", block: 0, text: "You climb." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.at(-1)).toEqual({ id: 4, from: "master", text: "You climb." });
    });

    it("joins the master's prose of a turn in one message, a new block a new paragraph, and shows the tool in use until it is done or failed", () => {
        const { chat, master } = opened();
        chat.say("Look around");
        master.emit({ type: "tool", id: "t1", name: "view", kind: "rpg", state: "started" });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "turn", tool: "view", toolKind: "rpg", writes: false });
        master.emit({ type: "tool", id: "t1", name: "view", kind: "rpg", state: "done" });
        expect(chat.shown().chat?.tool).toBeUndefined();
        master.emit({ type: "tool", id: "t2", name: "roll", kind: "rpg", state: "started" });
        master.emit({ type: "tool", id: "t2", name: "roll", kind: "rpg", state: "failed" });
        // What the page says the master does (T-401): the kind of tool, and the action a command is called with, until it is done.
        master.emit({ type: "tool", id: "t3", name: "scene", kind: "rpg", action: "open", state: "started" });
        expect(chat.shown().chat).toMatchObject({ tool: "scene", toolKind: "rpg", action: "open" });
        master.emit({ type: "tool", id: "t3", name: "scene", kind: "rpg", state: "done" });
        expect([chat.shown().chat?.toolKind, chat.shown().chat?.action]).toEqual([undefined, undefined]);
        master.emit({ type: "text", block: 0, text: "The hall " });
        master.emit({ type: "text", block: 0, text: "is dark." });
        master.emit({ type: "text", block: 1, text: "A door creaks." });
        master.emit({ type: "turnEnd", reason: "done" });
        chat.say("Go in");
        master.emit({ type: "text", block: 0, text: "Inside." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages).toEqual([
            { id: 1, from: "player", text: "Look around" },
            { id: 2, from: "master", text: "The hall is dark.\n\nA door creaks." },
            { id: 3, from: "player", text: "Go in" },
            { id: 4, from: "master", text: "Inside." },
        ]);
    });

    it("ends a turn: idle, the tool cleared, the page told and the sentences waiting brought; a failed one says why, an interrupted one nothing", () => {
        const { chat, master } = opened();
        chat.say("One");
        master.emit({ type: "tool", id: "t1", name: "view", kind: "rpg", state: "started" });
        master.emit({ type: "turnEnd", reason: "failed", why: "API Error: overloaded" });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "idle" });
        expect(logged).toEqual(["A turn of the master failed in Claude Code: API Error: overloaded"]);
        expect(idles).toBe(1);
        chat.say("Two");
        chat.stop();
        expect(master.interrupted).toBe(1);
        master.emit({ type: "turnEnd", reason: "interrupted" });
        expect(idles).toBe(2);
        chat.stop();
        expect(master.interrupted).toBe(1);
        expect(chat.shown().messages).toEqual([
            { id: 1, from: "player", text: "One" },
            { id: 2, from: "table", text: "API Error: overloaded" },
            { id: 3, from: "player", text: "Two" },
        ]);
    });

    it("says a failed turn with the code and values its driver gave it: the host's own words in a value, a code with none, and the table's own where the driver says nothing", () => {
        const { chat, master } = opened();
        chat.say("One");
        master.emit({ type: "turnEnd", reason: "failed", why: "API Error: overloaded", code: "host-said", values: { why: "API Error: overloaded" } });
        chat.say("Two");
        master.emit({ type: "turnEnd", reason: "failed", why: "the model refused to go on", code: "model-refused" });
        chat.say("Three");
        master.emit({ type: "turnEnd", reason: "failed" });
        expect(chat.shown().messages.filter((message) => message.from === "table")).toEqual([
            { id: 2, from: "table", text: "API Error: overloaded", code: "host-said", values: { why: "API Error: overloaded" } },
            { id: 4, from: "table", text: "the model refused to go on", code: "model-refused" },
            { id: 6, from: "table", text: "The master's turn failed.", code: "turn-failed" },
        ]);
        // The chat goes on: a failed turn ends no chat, and leaves it no code of its own.
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "idle" });
    });

    it("runs a turn the host begins by itself: its words a new message, the player's refused meanwhile, and its end never said empty nor followed", () => {
        const { chat, master } = opened();
        chat.say("Ask Bertoldo");
        master.emit({ type: "text", block: 0, text: "You ask him." });
        master.emit({ type: "turnEnd", reason: "done" });
        master.emit({ type: "turnStart", by: "host" });
        expect(chat.inTurn()).toBe(true);
        expect(chat.shown().chat?.state).toBe("turn");
        expect(chat.say("And?")).toBe("busy");
        master.emit({ type: "text", block: 0, text: "Bertoldo shrugs." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.inTurn()).toBe(false);
        expect(idles).toBe(2);

        // One with no words, even after a tool it was refused: nothing for the page, nothing to the master.
        master.emit({ type: "turnStart", by: "host" });
        master.emit({ type: "permission", name: "run_command", kind: "shell", allowed: false });
        chat.stop();
        expect(master.interrupted).toBe(1);
        master.emit({ type: "turnEnd", reason: "done" });
        expect(master.sent).toEqual(["Ask Bertoldo"]);
        expect(idles).toBe(3);
        expect(chat.shown().messages).toEqual([
            { id: 1, from: "player", text: "Ask Bertoldo" },
            { id: 2, from: "master", text: "You ask him." },
            { id: 3, from: "master", text: "Bertoldo shrugs." },
        ]);
        const folder = join(root, "sessions", "table-chats");
        const lines = readFileSync(join(folder, readdirSync(folder)[0]), "utf8").trim().split("\n");
        expect(lines.map((line) => JSON.parse(line) as Record<string, unknown>).map((line) => line.from ?? line.turn)).toEqual(["player", "master", "ended", "master", "ended", "ended"]);

        // The player's next turn is followed and said empty as ever.
        chat.say("Again");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.at(-1)).toEqual({ id: 5, from: "table", text: "The master ended its turn without writing anything. Write to it again.", code: "turn-silent" });
    });

    it("keeps the turn a host fails while the words are sent", () => {
        const { chat, master } = opened();

        master.send = (text) => {
            master.emit({ type: "turnEnd", reason: "failed", why: `No model for ${text}` });
            return true;
        };

        expect(chat.say("Hello")).toBe("sent");
        expect(chat.inTurn()).toBe(false);
        expect(chat.shown().messages.map((message) => message.from)).toEqual(["player", "table"]);
    });

    it("logs a permission refused and shows nothing of it", () => {
        const { chat, master } = opened();
        const before = changes;
        master.emit({ type: "permission", name: "Bash", kind: "shell", allowed: false });
        master.emit({ type: "permission", name: "Read", kind: "read", allowed: true });
        expect(logged).toEqual(["The master asked for Bash (shell), which the table does not give it."]);
        expect(changes).toBe(before);
        expect(chat.shown().messages).toEqual([]);
    });

    it("shows why a chat ended with its code and the code's values beside the words, as its driver gave them: a host's words in a value, a code with none", () => {
        const first = opened();
        const said = "exit code 1";
        first.master.emit({ type: "ended", why: "the host's program ended (exit code 1): boom | bang", code: "program-ended", values: { reason: said, why: "boom | bang" } });
        expect(first.chat.shown().chat).toEqual({
            host: "claudeCode",
            model: "sonnet",
            state: "ended",
            why: "the host's program ended (exit code 1): boom | bang",
            code: "program-ended",
            values: { reason: said, why: "boom | bang" },
        });

        const second = opened();
        second.master.emit({ type: "ended", why: "the host did not stop its turn and was closed", code: "not-stopped" });
        expect(second.chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "ended", why: "the host did not stop its turn and was closed", code: "not-stopped" });
    });

    it("shows the chat ended, with why, no longer active: words are refused, and a new chat opens", () => {
        const { chat, master } = opened();
        master.emit({ type: "ended", why: "Claude Code ended (code 1)." });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "ended", why: "Claude Code ended (code 1)." });
        expect(logged).toEqual(["The table's chat with Claude Code ended: Claude Code ended (code 1)."]);
        expect(chat.active()).toBe(false);
        expect(chat.owns({ RPG_TABLE_MASTER: "token-1" })).toBe(false);
        expect(chat.say("Hello")).toBe("closed");
        expect(chat.open(choice)).toBeUndefined();
        expect(chat.active()).toBe(true);
    });

    it("names the file of the table's log to the page where the table keeps one, apart from why a chat ended, and nothing where it keeps none", () => {
        expect("log" in chatWith().shown()).toBe(false);
        const chat = chatWith({ logFile: "/data/tables/0123456789abcdef.log" });
        expect(chat.shown().log).toBe("/data/tables/0123456789abcdef.log");
        expect(chat.open(choice)).toBeUndefined();
        masters.at(-1)?.emit({ type: "ended", why: "Claude Code ended (code 1)." });
        expect(chat.shown()).toMatchObject({ chat: { state: "ended", why: "Claude Code ended (code 1)." }, log: "/data/tables/0123456789abcdef.log" });
    });

    it("tells that a chat opened, closed or ended, apart from what changes within it", () => {
        let switches = 0;
        const { chat, master } = opened({ switched: () => switches++ });
        expect(switches).toBe(1);
        chat.say("Hello");
        master.emit({ type: "text", block: 0, text: "Welcome." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(switches).toBe(1);
        master.emit({ type: "ended", why: "gone" });
        expect(switches).toBe(2);
        expect(chat.open(choice)).toBeUndefined();
        chat.close();
        expect(switches).toBe(4);
    });

    it("closes the chat, its events no longer heard; the last choice stays", () => {
        const { chat, master } = opened();
        chat.close();
        expect(master.closed).toBe(true);
        expect(chat.active()).toBe(false);
        master.emit({ type: "text", block: 0, text: "late" });
        expect(shownWithout(chat, "hosts")).toEqual({ last: { host: "claudeCode", model: "sonnet", resumable: false }, messages: [], elsewhere: false });
    });

    it("keeps at most the last 200 messages, ids still growing, and cuts a message at 200,000 characters", () => {
        const { chat, master } = opened();

        for (let turn = 0; turn < 110; turn++) {
            chat.say(`Turn ${turn}`);
            master.emit({ type: "text", block: 0, text: "ok" });
            master.emit({ type: "turnEnd", reason: "done" });
        }

        const messages = chat.shown().messages;
        expect(messages).toHaveLength(200);
        expect(messages[0]).toEqual({ id: 21, from: "player", text: "Turn 10" });
        expect(messages.at(-1)?.id).toBe(220);
        chat.say("x".repeat(250_000));
        master.emit({ type: "text", block: 0, text: "y".repeat(150_000) });
        master.emit({ type: "text", block: 1, text: "z".repeat(150_000) });
        const [said, answer] = chat.shown().messages.slice(-2);
        expect(said.text).toHaveLength(200_000);
        expect(answer.text).toHaveLength(200_000);
        expect(answer.text.slice(150_000, 150_002)).toBe("\n\n");
    });
});

describe("what the engine tells the table's chat between the master's words", () => {
    const question = { id: "q1", text: "Do you open the door?", title: "The door", options: ["Yes", "No"] };
    const roll = { id: "r1", at: "2026-11-25T10:00:00.000Z", by: "player" as const, who: "Ettore", notation: "1d20", total: 12, text: "1d20 = 12", dice: [] };

    it("keeps a question after the master's words so far, what they write after it a new message, and how it ended: answered, or left", () => {
        const { chat, master } = opened();
        chat.say("I knock.");
        master.emit({ type: "text", block: 0, text: "Someone answers." });
        const before = changes;
        chat.askBegins(question);
        expect(changes).toBe(before + 1);
        expect(chat.shown().messages.at(-1)).toEqual({ id: 3, from: "asked", text: "Do you open the door?", title: "The door", options: ["Yes", "No"], state: "waiting" });
        master.emit({ type: "text", block: 0, text: "The handle turns." });
        const after = changes;
        chat.askEnds("other", "Yes");
        expect(changes).toBe(after);
        chat.askEnds("q1", "Yes");
        expect(changes).toBe(after + 1);
        chat.askBegins({ id: "q2", text: "Which square?", options: [] });
        chat.askEnds("q2");
        expect(chat.shown().messages).toEqual([
            { id: 1, from: "player", text: "I knock." },
            { id: 2, from: "master", text: "Someone answers." },
            { id: 3, from: "asked", text: "Do you open the door?", title: "The door", options: ["Yes", "No"], state: "answered", answer: "Yes" },
            { id: 4, from: "master", text: "The handle turns." },
            { id: 5, from: "asked", text: "Which square?", options: [], state: "left" },
        ]);
    });

    it("leaves a question still waiting when another takes its place", () => {
        const { chat } = opened();
        chat.askBegins(question);
        chat.askBegins({ ...question, id: "q2" });
        expect(chat.shown().messages.map((message) => message.from === "asked" && message.state)).toEqual(["left", "waiting"]);
    });

    it("keeps a roll the player may see as it is given, between the master's words", () => {
        const { chat, master } = opened();
        chat.say("I attack.");
        master.emit({ type: "text", block: 0, text: "Roll it." });
        chat.rolled("Ettore: 1d20 = 12", roll);
        master.emit({ type: "text", block: 0, text: "A hit." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.slice(1)).toEqual([
            { id: 2, from: "master", text: "Roll it." },
            { id: 3, from: "roll", text: "Ettore: 1d20 = 12", roll },
            { id: 4, from: "master", text: "A hit." },
        ]);
    });

    it("keeps nothing with no chat open, and empties them with the rest on a chat opened anew, keeps them on one taken up", () => {
        const chat = chatWith();
        chat.askBegins(question);
        chat.rolled("Ettore: 1d20 = 12", roll);
        expect(chat.shown().messages).toEqual([]);
        expect(chat.open(choice)).toBeUndefined();
        masters[0].emit({ type: "session", session: "s1", model: "sonnet" });
        chat.rolled("Ettore: 1d20 = 12", roll);
        chat.close();
        expect(chat.open(choice)).toBeUndefined();
        expect(chat.shown().messages.map((message) => message.from)).toEqual(["roll"]);
        chat.close();
        expect(chat.open({ ...choice, fresh: true })).toBeUndefined();
        expect(chat.shown().messages).toEqual([]);
    });

    it("answers a question that takes words with the player's words, during the master's turn; one that takes none keeps them busy", () => {
        const { chat, master } = opened();
        const answered: string[] = [];
        chat.say("I knock.");
        chat.askBegins(question, (words) => {
            answered.push(words);
            chat.askEnds("q1", words);
        });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "turn", writes: false, answers: true });
        expect(chat.say("I wait a moment.\n\nWhat the character knows.", "I wait a moment.")).toBe("sent");
        expect(answered).toEqual(["I wait a moment.\n\nWhat the character knows."]);
        expect(master.sent).toEqual(["I knock."]);
        expect(chat.inTurn()).toBe(true);
        expect(chat.shown().chat?.answers).toBeUndefined();
        expect(chat.shown().messages.slice(1)).toEqual([
            { id: 2, from: "asked", text: "Do you open the door?", title: "The door", options: ["Yes", "No"], state: "answered", answer: "I wait a moment.\n\nWhat the character knows." },
            { id: 3, from: "player", text: "I wait a moment." },
        ]);

        chat.askBegins({ id: "q2", text: "Spend your dice.", options: ["Done"] });
        expect(chat.shown().chat?.answers).toBeUndefined();
        expect(chat.say("Words")).toBe("busy");
        chat.askEnds("q2", "Done");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.say("Hello")).toBe("sent");
        expect(master.sent).toEqual(["I knock.", "Hello"]);
    });

    it("holds the limits for them too: 200 messages, each text cut at 200,000 characters, the roll kept whole", () => {
        const { chat } = opened();

        for (let count = 0; count < 210; count++) {
            chat.rolled(`Roll ${count}`, roll);
        }

        chat.askBegins({ id: "q", text: "q".repeat(250_000), title: "t".repeat(250_000), options: ["Yes"] });
        chat.askEnds("q", "a".repeat(250_000));
        chat.rolled("r".repeat(250_000), roll);
        const messages = chat.shown().messages;
        expect(messages).toHaveLength(200);
        const [asked, rolled] = messages.slice(-2);
        expect(asked).toMatchObject({ from: "asked", state: "answered" });
        expect(asked.from === "asked" && [asked.text.length, asked.title?.length, asked.answer?.length]).toEqual([200_000, 200_000, 200_000]);
        expect(rolled).toEqual({ id: 212, from: "roll", text: "r".repeat(200_000), roll });
    });
});

describe("the campaign's last chat", () => {
    it("forgets the session of a chat taken up that ends before the host says it: the next chat starts new, with the same host, model and effort", () => {
        writeKeptLastChat({ host: "claudeCode", model: "sonnet", effort: "low", session: "gone-session" });
        const chat = chatWith();
        chat.open({ ...choice, effort: "low" });
        expect(masters[0].options.session).toBe("gone-session");
        masters[0].emit({ type: "ended", why: "the host's program ended (exit code 1): No conversation found" });
        expect(chat.shown().last).toEqual({ host: "claudeCode", model: "sonnet", effort: "low", resumable: false });
        expect(readLastChat(home, root)).toEqual({ root, host: "claudeCode", model: "sonnet", effort: "low", flow: expect.any(String) as unknown });
        chat.open({ ...choice, effort: "low" });
        expect(masters[1].options.session).toBeUndefined();
    });

    it("keeps the session of a chat taken up that ends after the host said it", () => {
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "session-1" });
        const chat = chatWith();
        chat.open(choice);
        masters[0].emit({ type: "session", session: "session-1", model: "sonnet" });
        masters[0].emit({ type: "ended", why: "the host's program ended (exit code 1)" });
        expect(chat.shown().last?.resumable).toBe(true);
    });

    it("writes in the chat's file the session of the host's app once it says it, once a chat, which leaves the messages read back as they were (D-652)", () => {
        const { chat, master } = opened();
        chat.say("Hello");
        master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        master.emit({ type: "turnEnd", reason: "done" });
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(flowSessions(root, flow)).toEqual(["session-1"]);
        expect(readFileSync(join(root, "sessions", "table-chats", flow), "utf8").match(/"session"/g)).toHaveLength(1);
        expect(readFlow(root, flow, 50).messages.map((message) => message.from)).toEqual(["player", "table"]);
    });

    it("takes up the last chat in the same host, with its session and messages; fresh or another host start anew", () => {
        const { chat, master } = opened();
        chat.say("Hello");
        master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().last).toEqual({ host: "claudeCode", model: "sonnet", resumable: true });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", runs: "claude-sonnet-5", state: "idle" });
        chat.close();

        expect(chat.open(choice)).toBeUndefined();
        expect(masters[1].options.session).toBe("session-1");
        expect(chat.shown().messages).toHaveLength(2);
        // Taken up, with nothing said in it yet: the page offers to ask where the story stands, until the player says something.
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", takenUp: true, state: "idle" });
        chat.say("Where were we?");
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "turn", writes: false });
        masters[1].emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "idle" });
        chat.close();

        expect(chat.open({ ...choice, fresh: true })).toBeUndefined();
        expect(masters[2].options.session).toBeUndefined();
        expect(chat.shown().messages).toEqual([]);
        expect(chat.shown().last).toEqual({ host: "claudeCode", model: "sonnet", resumable: false });
    });

    it("is read back by the next table of the campaign, and a session of another host is never taken up", () => {
        const first = opened();
        first.master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        first.chat.close();

        const next = chatWith();
        expect(next.shown().last).toEqual({ host: "claudeCode", model: "sonnet", resumable: true });
        next.open({ ...choice, effort: "low" });
        expect(masters[1].options.session).toBe("session-1");
        expect(readLastChat(home, root)).toEqual({ root, host: "claudeCode", model: "sonnet", effort: "low", session: "session-1", flow: expect.any(String) as unknown });

        writeLastChat(home, root, { root, host: "codex", model: "gpt", session: "codex-thread" });
        const third = chatWith();
        third.open(choice);
        expect(masters[2].options.session).toBeUndefined();
    });

    it("is none when its file does not read, names a host the engine does not know, or is another campaign's", () => {
        const file = tableFile(home, root, ".chat.json");
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "s" });
        expect(JSON.parse(readFileSync(file, "utf8"))).toEqual({ root, host: "claudeCode", model: "sonnet", session: "s" });
        writeFileSync(file, "{ not json");
        expect(readLastChat(home, root)).toBeUndefined();
        expect(chatWith().shown().last).toBeUndefined();
        writeFileSync(file, JSON.stringify({ root, host: "someHost", model: "m" }));
        expect(readLastChat(home, root)).toBeUndefined();
        writeFileSync(file, JSON.stringify({ root, host: "claudeCode", model: "" }));
        expect(readLastChat(home, root)).toBeUndefined();
        writeFileSync(file, JSON.stringify({ root: join(root, "other"), host: "claudeCode", model: "sonnet" }));
        expect(readLastChat(home, root)).toBeUndefined();

        for (const hostile of [{ model: "--dangerously-skip-permissions" }, { model: "sonnet", session: "--dangerously-skip-permissions" }, { model: "sonnet", session: "s".repeat(40_000) }, { model: "a\u0000b" }]) {
            writeFileSync(file, JSON.stringify({ root, host: "claudeCode", ...hostile }));
            expect(readLastChat(home, root), JSON.stringify(hostile).slice(0, 80)).toBeUndefined();
        }

        expect(readLastChat(home, join(root, "missing"))).toBeUndefined();
    });

    it("never throws where its file cannot be written", () => {
        const file = join(makeTempFolder(), "a-file");
        writeFileSync(file, "");
        expect(() => writeLastChat(file, root, { root, host: "claudeCode", model: "sonnet" })).not.toThrow();
        expect(readLastChat(file, root)).toBeUndefined();
    });
});

describe("the models a host offers at the table", () => {
    const sonnet = { id: "sonnet", name: "Sonnet 5.5", about: "Most efficient for simpler tasks", efforts: ["low", "medium", "high"] };
    const haiku = { id: "haiku", name: "Haiku 4.5", efforts: [] };

    it("asks the host in the campaign's folder, with the driver's environment and no rpg server of its own, and shows its models once they arrive", async () => {
        listed = [sonnet, haiku];
        const chat = chatWith();
        expect(chat.shown().hosts[0].models).toEqual([]);
        await new Promise((resolve) => setImmediate(resolve));
        expect(asked).toEqual([{ folder: root, program: { command: "claude-program", args: [] }, environment: { PATH: "/bin", DRIVER: "yes", RPG_HELPER: "1" }, log: expect.any(Function) as unknown }]);
        expect(changes).toBe(1);
        expect(chat.shown().hosts[0].models).toEqual([sonnet, haiku]);
        expect(asked).toHaveLength(1);

        // What the host's program said of itself reaches the table's log with the time and the host's name.
        asked[0].log?.("started for its models (process 42).");
        expect(logged.at(-1)).toMatch(/^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d\.\d{3}Z Claude Code started for its models \(process 42\)\.$/);
    });

    it("asks a host's models again once its account changed, as after the player signed in: a list that came empty does not wait ten minutes", async () => {
        const helpers = drivenHelpers({ claude: "logged out" }, true);
        const chat = chatWith({ helpers });
        chat.shown();
        await settle();
        chat.shown();
        await settle();
        expect(asked).toHaveLength(1);

        listed = [{ id: "opus", name: "Opus 5.5", efforts: [] }];
        expect(chat.hostWish({ signIn: { host: "claudeCode" } })).toBeUndefined();
        helpers.states.claude = "ready";
        helpers.endLogin("claude", { state: "done" });
        await settle();
        chat.shown();
        await settle();
        expect(asked).toHaveLength(2);
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")?.models).toEqual(listed);
    });

    it("asks a program its models never while another window replaces it, and as soon as that ends (T-685)", async () => {
        const helpers = drivenHelpers({ claude: "ready" }, true);
        listed = [{ id: "opus", name: "Opus 5.6", efforts: [] }];
        const chat = chatWith({ helpers });
        const before = asked.length;
        helpers.updatedElsewhere.add("claudeCode");
        chat.shown();
        await settle();
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")).toMatchObject({ updating: true, models: [] });
        expect(asked).toHaveLength(before);
        helpers.updatedElsewhere.clear();
        chat.followWork();
        chat.shown();
        await settle();
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")).toMatchObject({ models: listed });
    });

    it("updates the host's program at the page's click, opening no chat meanwhile; updated while a chat is open, its models are asked once the chat closes (T-663)", async () => {
        const program = join(makeTempFolder(), "claude-program");
        writeFileSync(program, "old");
        const helpers = drivenHelpers({ claude: "ready" }, true);
        helpers.versions.claudeCode = { version: "2.1.332", newer: "2.1.358", by: "engine" };
        listed = [{ id: "opus", name: "Opus 5.5", efforts: [] }];
        let clock = 0;
        const chat = chatWith({ helpers, now: () => clock, driver: (host) => (host === "claudeCode" ? { ...driver, program: () => ({ command: program, args: [] }) } : undefined) });

        const shownHost = async (): Promise<unknown> => {
            chat.shown();
            await settle();
            return chat.shown().hosts.find((host) => host.id === "claudeCode");
        };

        expect(await shownHost()).toMatchObject({ version: "2.1.332", newer: "2.1.358", update: { by: "engine" }, models: listed });

        expect(chat.hostWish({ update: { host: "claudeCode" } })).toBeUndefined();
        expect(chat.open(choice)).toMatchObject({ code: "app-updating", values: { host: "Claude Code" } });
        writeFileSync(program, "the new one");
        helpers.versions.claudeCode = { version: "2.1.358" };
        listed = [{ id: "opus", name: "Opus 5.6", efforts: [] }];
        helpers.endUpdate("claudeCode", undefined);
        await settle();
        expect(await shownHost()).toMatchObject({ version: "2.1.358", models: listed });

        // With its chat open, another program updates it: nothing is asked beside the chat, however long the page reads.
        expect(chat.open(choice)).toBeUndefined();
        const before = asked.length;
        writeFileSync(program, "a newer one still");
        const earlier = listed;
        listed = [{ id: "opus", name: "Opus 6", efforts: [] }];
        clock = 60_000;
        expect(await shownHost()).toMatchObject({ models: earlier });
        expect(asked).toHaveLength(before);
        expect(chat.hostWish({ update: { host: "claudeCode" } })).toMatchObject({ code: expect.stringMatching(/^update-/) as unknown });
        chat.close();
        expect(await shownHost()).toMatchObject({ models: listed });
        expect(asked).toHaveLength(before + 1);
    });

    it("never asks the models of the host whose chat is open or opening, only those known; the other hosts' as always", async () => {
        const codex: MasterDriver = { ...driver, program: () => ({ command: "codex-program", args: [] }) };
        const chat = chatWith({ driver: (host) => (host === "claudeCode" ? driver : host === "codex" ? codex : undefined) });
        expect(chat.open(choice)).toBeUndefined();
        chat.shown();
        await settle();
        expect(asked.map((one) => one.program.command)).toEqual(["codex-program"]);

        // Closed: the host's models are asked as always.
        chat.close();
        chat.shown();
        await settle();
        expect(asked.map((one) => one.program.command)).toEqual(["codex-program", "claude-program"]);
    });

    it("asks no host that is not on this computer", async () => {
        found = false;
        expect(chatWith().shown().hosts[0].models).toEqual([]);
        await new Promise((resolve) => setImmediate(resolve));
        expect(asked).toEqual([]);
    });

    it("takes an effort of the model chosen, refuses one it does not take naming its own, and takes a model the host did not list", async () => {
        listed = [sonnet, haiku];
        const chat = chatWith();
        chat.shown();
        await new Promise((resolve) => setImmediate(resolve));
        expect(chat.open({ ...choice, effort: "max" })).toEqual({
            error: "Sonnet 5.5 takes no effort max in Claude Code: choose one of low, medium, high.",
            code: "effort-not-of-model",
            values: { model: "Sonnet 5.5", effort: "max", host: "Claude Code", efforts: "low, medium, high" },
        });
        expect(chat.open({ ...choice, model: "haiku", effort: "low" })).toEqual({
            error: "Haiku 4.5 takes no effort in Claude Code: leave the effort to the host.",
            code: "effort-none",
            values: { model: "Haiku 4.5", host: "Claude Code" },
        });
        expect(masters).toEqual([]);
        expect(chat.open({ ...choice, effort: "medium" })).toBeUndefined();
        chat.close();
        expect(chat.open({ ...choice, model: "claude-sonnet-6", effort: "high" })).toBeUndefined();
        expect(masters.map((master) => [master.options.model, master.options.effort])).toEqual([["sonnet", "medium"], ["claude-sonnet-6", "high"]]);
    });
});

describe("the chat's flow in the campaign", () => {
    const question = { id: "q1", text: "Do you open the door?", title: "The door", options: ["Yes", "No"] };
    const roll = { id: "r1", at: "2026-11-25T10:00:00.000Z", by: "player" as const, who: "Ettore", notation: "1d20", total: 12, text: "1d20 = 12", dice: [] };
    const flowFolder = (): string => join(root, "sessions", "table-chats");
    const flowFiles = (): string[] => readdirSync(flowFolder()).sort();
    const flowLines = (name: string): Record<string, unknown>[] => readFileSync(join(flowFolder(), name), "utf8").trim().split("\n").map((line) => JSON.parse(line) as Record<string, unknown>);

    it("writes each message once complete, a question as it begins and as it ends, and is read back in order by the next table's chat", async () => {
        const { chat, master } = opened();
        chat.say("I knock.");
        master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        master.emit({ type: "text", block: 0, text: "Someone " });
        master.emit({ type: "text", block: 0, text: "answers." });
        const [name] = flowFiles();
        expect(name).toMatch(/^\d{4}-\d{2}-\d{2} \d{2}-\d{2}-\d{2}\.jsonl$/);
        // The player's words, then the session of the host's app, once it says it.
        expect(flowLines(name).map((line) => line.id)).toEqual([1, undefined]);
        expect(flowLines(name)[1]).toMatchObject({ session: "session-1" });
        chat.askBegins(question);
        master.emit({ type: "text", block: 0, text: "The handle turns." });
        chat.askEnds("q1", "Yes");
        chat.rolled("Ettore: 1d20 = 12", roll);
        master.emit({ type: "text", block: 0, text: "A hit." });
        master.emit({ type: "turnEnd", reason: "done" });
        chat.say("Go in");
        master.emit({ type: "text", block: 0, text: "Inside, " });
        chat.release();
        expect(flowLines(name).map((line) => [line.id, line.from])).toEqual([
            [1, "player"],
            [undefined, undefined],
            [2, "master"],
            [3, "asked"],
            [3, "asked"],
            [4, "master"],
            [5, "roll"],
            [6, "master"],
            [undefined, undefined],
            [7, "player"],
            [8, "master"],
        ]);
        expect(flowLines(name)[8]).toMatchObject({ turn: "ended" });
        expect(flowLines(name)[0]).toEqual({ at: expect.stringMatching(/^\d{4}-.*Z$/) as unknown, id: 1, from: "player", text: "I knock." });
        expect(readLastChat(home, root)).toEqual({ root, host: "claudeCode", model: "sonnet", session: "session-1", flow: name });

        const next = chatWith();
        expect(next.shown().messages).toEqual([]);
        await listen(next);
        expect(masters[1].options.session).toBe("session-1");
        expect(next.shown().messages).toEqual([
            { id: 1, from: "player", text: "I knock." },
            { id: 2, from: "master", text: "Someone answers." },
            { id: 3, from: "asked", text: "Do you open the door?", title: "The door", options: ["Yes", "No"], state: "answered", answer: "Yes" },
            { id: 4, from: "master", text: "The handle turns." },
            { id: 5, from: "roll", text: "Ettore: 1d20 = 12", roll },
            { id: 6, from: "master", text: "A hit." },
            { id: 7, from: "player", text: "Go in" },
            { id: 8, from: "master", text: "Inside, " },
        ]);
        // The table ended in the middle of the turn that "Go in" began.
        expect(next.shown().chat?.cutShort).toBe(true);
        next.say("Look around");
        expect(next.shown().chat?.cutShort).toBeUndefined();
        expect(next.shown().messages.at(-1)).toEqual({ id: 9, from: "player", text: "Look around" });
        expect(flowFiles()).toEqual([name]);
        expect(flowLines(name).at(-1)).toMatchObject({ id: 9, from: "player" });
    });

    it("keeps the code and values of every line of the table in the file, and the next table's chat reads them back: a code alone, one with values, a model's line", async () => {
        changing = true;
        listed = [{ id: "opus", name: "Opus 5.5", efforts: [] }];
        const { chat, master } = await openedKnowing();
        master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        chat.say("One");
        master.emit({ type: "turnEnd", reason: "done" });
        chat.say("Two");
        master.emit({ type: "turnEnd", reason: "failed", why: "the host's program ended (exit code 1): boom", code: "program-ended", values: { reason: "exit code 1", why: "boom" } });
        chat.say("Three");
        master.emit({ type: "permission", name: "run_command", kind: "shell", allowed: false });
        master.emit({ type: "turnEnd", reason: "done" });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.changeModel("opus")).toBeUndefined();
        master.emit({ type: "changeTaken", model: "opus" });
        const lines = [
            { id: 2, from: "table", text: "The master ended its turn without writing anything. Write to it again.", code: "turn-silent" },
            { id: 4, from: "table", text: "the host's program ended (exit code 1): boom", code: "program-ended", values: { reason: "exit code 1", why: "boom" } },
            {
                id: 6,
                from: "table",
                text: "The master ended its turn without writing anything. Write to it again. It tried to use run_command, which the master may not use here.",
                code: "turn-silent-tool",
                values: { tool: "run_command" },
            },
            { id: 7, from: "table", text: "From now on the master plays with Opus 5.5.", code: "model", model: "Opus 5.5" },
        ];
        expect(chat.shown().messages.filter((message) => message.from === "table")).toEqual(lines);
        chat.release();

        const next = chatWith();
        await listen(next);
        expect(next.shown().messages.filter((message) => message.from === "table")).toEqual(lines);
    });

    it("reads a line of the table whose code or values are not well formed as its words alone, never refusing the line", async () => {
        const { chat, master } = opened();
        master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        chat.say("One");
        master.emit({ type: "turnEnd", reason: "done" });
        chat.release();
        const [name] = flowFiles();
        const written = (line: object): void => writeFileSync(join(flowFolder(), name), `${readFileSync(join(flowFolder(), name), "utf8")}${JSON.stringify(line)}\n`);
        written({ id: 10, from: "table", text: "A code that is none.", code: "Not A Code" });
        written({ id: 11, from: "table", text: "Values that are no texts.", code: "turn-failed", values: { why: 3 } });
        written({ id: 12, from: "table", text: "Values that are a list.", code: "turn-failed", values: ["why"] });
        written({ id: 13, from: "table", text: "A code of another engine.", code: "newer-code", values: { what: "ever" } });

        const next = chatWith();
        await listen(next);
        expect(next.shown().messages.filter((message) => message.id >= 10)).toEqual([
            { id: 10, from: "table", text: "A code that is none." },
            { id: 11, from: "table", text: "Values that are no texts." },
            { id: 12, from: "table", text: "Values that are a list." },
            // A code this engine has no line for is kept as it is: the page says the words where it does not know it.
            { id: 13, from: "table", text: "A code of another engine.", code: "newer-code", values: { what: "ever" } },
        ]);
    });

    it("keeps what the master wrote so far as the chat ends, and the player's words only once said", () => {
        const { chat, master } = opened();
        master.refuses = true;
        chat.say("Refused");
        master.refuses = false;
        chat.say("Hello");
        master.emit({ type: "text", block: 0, text: "Wel" });
        master.emit({ type: "ended", why: "gone" });
        expect(flowLines(flowFiles()[0]).map((line) => line.text)).toEqual(["Hello", "Wel"]);
    });

    it("starts a new file for a chat opened anew, the old one left as it was", () => {
        const { chat } = opened();
        chat.say("First chat");
        chat.close();
        const [first] = flowFiles();
        const before = readFileSync(join(flowFolder(), first), "utf8");
        expect(chat.open({ ...choice, fresh: true })).toBeUndefined();
        chat.say("Second chat");
        expect(flowFiles()).toHaveLength(2);
        expect(readFileSync(join(flowFolder(), first), "utf8")).toBe(before);
        const second = flowFiles().find((name) => name !== first) ?? "";
        expect(flowLines(second).map((line) => line.text)).toEqual(["Second chat"]);
        expect(readLastChat(home, root)?.flow).toBe(second);
    });

    it("skips a line that does not read, and shows a question still waiting as left", () => {
        mkdirSync(flowFolder(), { recursive: true });
        const lines = [
            JSON.stringify({ at: "x", id: 1, from: "player", text: "Hello" }),
            "{ not json",
            JSON.stringify({ id: 2, from: "someone", text: "?" }),
            JSON.stringify({ id: 3, from: "asked", text: "Which way?", options: [1], state: "waiting" }),
            JSON.stringify({ id: 4, from: "roll", text: "no roll" }),
            JSON.stringify({ id: 5, from: "asked", text: "Left or right?", options: ["Left"], state: "waiting" }),
            "",
        ];
        writeFileSync(join(flowFolder(), "2026-11-20 10-00-00.jsonl"), lines.join("\n"));
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "s", flow: "2026-11-20 10-00-00.jsonl" });
        const chat = chatWith();
        expect(chat.open(choice)).toBeUndefined();
        expect(chat.shown().messages).toEqual([
            { id: 1, from: "player", text: "Hello" },
            { id: 5, from: "asked", text: "Left or right?", options: ["Left"], state: "left" },
        ]);
        chat.say("Next");
        expect(chat.shown().messages.at(-1)?.id).toBe(6);
    });

    /** A chat taken up by a new table from a file of `lines`; the last choice names it, with a session. */
    async function takenUp(lines: string): Promise<TableChat>
    {
        mkdirSync(flowFolder(), { recursive: true });
        writeFileSync(join(flowFolder(), "2026-11-20 10-00-00.jsonl"), lines);
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "s", flow: "2026-11-20 10-00-00.jsonl" });
        const chat = chatWith();
        await listen(chat);
        return chat;
    }

    const said = JSON.stringify({ id: 1, from: "player", text: "I open the chest." });
    const answered = JSON.stringify({ id: 2, from: "master", text: "It is empty." });
    const ended = JSON.stringify({ turn: "ended" });

    it("is not cut short where every turn ended, nor with no words of the player", async () => {
        expect((await takenUp(`${said}\n${answered}\n${ended}\n`)).shown().chat?.cutShort).toBeUndefined();
        expect((await takenUp(`${answered}\n`)).shown().chat?.cutShort).toBeUndefined();
        expect((await takenUp("")).shown().chat?.cutShort).toBeUndefined();
    });

    it("is cut short where the player's last words have no end of a turn after them, even with some of the master's", async () => {
        expect((await takenUp(`${said}\n${answered}\n${ended}\n${JSON.stringify({ id: 3, from: "player", text: "Again." })}\n`)).shown().chat).toMatchObject({ cutShort: true });
        expect((await takenUp(`${said}\n${answered}\n`)).shown().chat).toMatchObject({ cutShort: true });
    });

    it("is cut short where a question was left waiting: read as left, and written so the next time the file is written", async () => {
        const question = JSON.stringify({ id: 2, from: "asked", text: "Which door?", options: ["Left", "Right"], state: "waiting" });
        const chat = await takenUp(`${said}\n${question}\n`);
        expect(chat.shown().chat?.cutShort).toBe(true);
        expect(chat.shown().messages[1]).toEqual({ id: 2, from: "asked", text: "Which door?", options: ["Left", "Right"], state: "left" });
        expect(flowLines("2026-11-20 10-00-00.jsonl")).toHaveLength(2);
        chat.say("The left one.");
        expect(flowLines("2026-11-20 10-00-00.jsonl").slice(2)).toEqual([
            expect.objectContaining({ id: 2, from: "asked", state: "left" }),
            expect.objectContaining({ id: 3, from: "player", text: "The left one." }),
        ]);
        expect(chat.shown().chat?.cutShort).toBeUndefined();
    });

    it("is safe to cut anywhere: a last line torn in the middle is skipped, and the next line is written on a line of its own", async () => {
        const whole = `${said}\n${answered}\n${ended}\n`;
        const torn = JSON.stringify({ id: 3, from: "player", text: "I climb the stairs." });
        const chat = await takenUp(`${whole}${torn.slice(0, torn.length / 2)}`);
        expect(chat.shown().messages.map((message) => message.id)).toEqual([1, 2]);
        expect(chat.shown().chat?.cutShort).toBeUndefined();
        chat.say("I climb.");
        const text = readFileSync(join(flowFolder(), "2026-11-20 10-00-00.jsonl"), "utf8");
        expect(text.startsWith(whole)).toBe(true);
        expect(text.split("\n").at(-2)).toContain('"text":"I climb."');
        chat.release();
        expect((await takenUp(text)).shown().messages.map((message) => message.id)).toEqual([1, 2, 3]);
    });

    it("writes the turn's end after the player's words even where the host ends the turn while they are sent", () => {
        const { chat, master } = opened();

        master.send = () => {
            master.emit({ type: "turnEnd", reason: "failed", why: "No model" });
            return true;
        };

        chat.say("Hello");
        expect(flowLines(flowFiles()[0]).map((line) => line.text ?? line.turn)).toEqual(["No model", "Hello", "ended"]);
    });

    it("gives the page the last 200 messages of a longer file, which keeps them all", () => {
        mkdirSync(flowFolder(), { recursive: true });
        const lines = Array.from({ length: 250 }, (_, index) => JSON.stringify({ id: index + 1, from: index % 2 === 0 ? "player" : "master", text: `Line ${index + 1}` }));
        writeFileSync(join(flowFolder(), "2026-11-20 10-00-00.jsonl"), `${lines.join("\n")}\n`);
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "s", flow: "2026-11-20 10-00-00.jsonl" });
        const chat = chatWith();
        chat.open(choice);
        const messages = chat.shown().messages;
        expect(messages).toHaveLength(200);
        expect(messages[0]).toEqual({ id: 51, from: "player", text: "Line 51" });
        chat.say("More");
        expect(flowLines("2026-11-20 10-00-00.jsonl")).toHaveLength(251);
    });

    it("is another campaign's once the folder is made again without its file: nothing is taken up, and a chat opens new (T-550)", async () => {
        const { chat, master } = opened();
        chat.say("I knock.");
        master.emit({ type: "session", session: "session-1", model: "claude-sonnet-5" });
        master.emit({ type: "turnEnd", reason: "done" });
        chat.release();
        // The campaign deleted, and a new one made in the same folder.
        rmSync(root, { recursive: true, force: true });
        mkdirSync(root);

        const next = chatWith();
        await listen(next);
        expect(masters).toHaveLength(1);
        expect(next.open(choice)).toBeUndefined();
        expect(masters[1].options.session).toBeUndefined();
        expect(next.shown().chat?.takenUp).toBeUndefined();
        expect(next.shown().messages).toEqual([]);
    });

    it("starts anew, its session not taken up, where the last chat's file is gone, and goes on where a message cannot be written", () => {
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "s", flow: "2026-11-20 10-00-00.jsonl" });
        const chat = chatWith();
        chat.open(choice);
        expect(chat.shown().messages).toEqual([]);
        expect(masters[0].options.session).toBeUndefined();
        chat.close();

        // A folder where the new chat's file would be: nothing is written, the chat goes on.
        const flow = (JSON.parse(readFileSync(tableFile(home, root, ".chat.json"), "utf8")) as { flow: string; }).flow;
        mkdirSync(join(flowFolder(), flow), { recursive: true });
        chat.open(choice);
        expect(chat.say("Hello")).toBe("sent");
        expect(chat.shown().messages).toEqual([{ id: 1, from: "player", text: "Hello" }]);
        expect(logged.some((line) => line.startsWith("The table could not keep a message of its chat in the campaign:"))).toBe(true);
    });
});

describe("the last chat taken up by itself", () => {
    beforeEach(() => {
        writeKeptLastChat({ host: "claudeCode", model: "sonnet", effort: "low", session: "session-1" });
    });

    it("opens as the first page listens, with the last choice and its session, once a table, and sends the host nothing", async () => {
        const chat = chatWith();
        expect(masters).toEqual([]);
        await listen(chat);
        expect(masters).toHaveLength(1);
        expect(masters[0].options).toMatchObject({ model: "sonnet", effort: "low", session: "session-1" });
        expect(masters[0].sent).toEqual([]);
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", effort: "low", takenUp: true, state: "idle" });
        chat.release();
        await listen(chat);
        expect(masters).toHaveLength(1);
    });

    it("asks its host's models first where none are known, opens once they came, failed or empty too, and the page has them", async () => {
        const sonnet = { id: "sonnet", name: "Sonnet 5.5", efforts: ["low", "high"] };
        let answer: (models: MasterModel[]) => void = () => expect.fail("the models were not asked");
        const waited: MasterDriver = {
            ...driver,
            models: (options) => {
                asked.push(options);
                return new Promise((resolve) => (answer = resolve));
            },
        };
        const chat = chatWith({ driver: (host) => (host === "claudeCode" ? waited : undefined) });
        await listen(chat);
        expect(asked).toHaveLength(1);
        expect(masters).toEqual([]);
        // The page looks meanwhile: the models are not asked twice.
        chat.shown();
        expect(asked).toHaveLength(1);
        answer([sonnet]);
        await settle();
        expect(masters).toHaveLength(1);
        expect(masters[0].options).toMatchObject({ model: "sonnet", session: "session-1" });
        expect(chat.shown().hosts[0].models).toEqual([sonnet]);
        expect(asked).toHaveLength(1);

        // An answer that fails opens it as well.
        const failing = { ...driver, models: () => Promise.reject(new Error("the host failed")) };
        chat.release();
        const next = chatWith({ driver: (host) => (host === "claudeCode" ? failing : undefined) });
        await listen(next);
        expect(masters).toHaveLength(2);

        // Models known already, as the page looked before it listened: it opens at once, asking nothing more.
        listed = [sonnet];
        next.release();
        const knowing = chatWith();
        knowing.shown();
        await settle();
        asked = [];
        knowing.listened();
        expect(masters).toHaveLength(3);
        expect(asked).toEqual([]);
    });

    it("is not taken up where the player opened or closed a chat, or the table let it go, while its host's models were asked", async () => {
        let answers: ((models: MasterModel[]) => void)[] = [];
        const waited = { ...driver, models: () => new Promise<MasterModel[]>((resolve) => answers.push(resolve)) };
        const waiting = (): TableChat => chatWith({ driver: (host) => (host === "claudeCode" ? waited : undefined) });

        const opening = waiting();
        opening.listened();
        expect(opening.open({ ...choice, fresh: true })).toBeUndefined();
        answers.forEach((answer) => answer([]));
        await settle();
        expect(masters).toHaveLength(1);
        expect(masters[0].options.session).toBeUndefined();
        opening.close();

        // Let go by the table, as it ends, while the models were asked.
        answers = [];
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "session-1" });
        const released = waiting();
        released.listened();
        released.release();
        answers.forEach((answer) => answer([]));
        await settle();
        expect(masters).toHaveLength(1);

        // A chat opened by hand sat at the table meanwhile.
        answers = [];
        const byHand = waiting();
        byHand.listened();
        elsewhere = true;
        answers.forEach((answer) => answer([]));
        await settle();
        expect(masters).toHaveLength(1);
    });

    it("stays closed once the player closed it, at this table and the next, until they open one", async () => {
        const chat = chatWith();
        await listen(chat);
        chat.close();
        // The player's close lets its program end by itself too, as the table's own: one saving the player's login is never stopped at once.
        expect(masters[0]).toMatchObject({ closed: true, gently: true });
        expect(readLastChat(home, root)).toMatchObject({ session: "session-1", closed: true });
        expect(chat.shown().last).toEqual({ host: "claudeCode", model: "sonnet", effort: "low", resumable: true });

        const next = chatWith();
        next.listened();
        expect(masters).toHaveLength(1);
        expect(next.open({ ...choice, effort: "low" })).toBeUndefined();
        expect(readLastChat(home, root)?.closed).toBeUndefined();
        next.release();
        expect(masters[1]).toMatchObject({ closed: true, gently: true });
        await listen(chatWith());
        expect(masters).toHaveLength(3);
    });

    it("opens nothing with a chat opened by hand, a program not found, or no session to take up; a host that refuses is logged", async () => {
        elsewhere = true;
        await listen(chatWith());
        elsewhere = false;
        found = false;
        await listen(chatWith());
        found = true;
        expect(masters).toEqual([]);
        expect(logged).toEqual(["The table did not take up the campaign's last chat: Claude Code is not on this computer: install it, then try again."]);

        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet" });
        await listen(chatWith());
        expect(masters).toEqual([]);
    });

    it("shows the chat ended and the form again where the host's session is gone, and does not try again", async () => {
        const chat = chatWith();
        await listen(chat);
        masters[0].emit({ type: "ended", why: "the host's program ended (exit code 1): No conversation found" });
        expect(chat.shown().chat?.state).toBe("ended");
        expect(chat.shown().last?.resumable).toBe(false);
        await listen(chat);
        expect(masters).toHaveLength(1);
    });
});

describe("the last choice's file", () => {
    it("reads back its flow and whether the player closed it, an older file without them, and leaves out a flow that is no name of ours", () => {
        const file = tableFile(home, root, ".chat.json");
        mkdirSync(join(root, "sessions", "table-chats"), { recursive: true });
        writeFileSync(join(root, "sessions", "table-chats", "2026-11-25 21-04-17.jsonl"), "");
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "s", flow: "2026-11-25 21-04-17.jsonl", closed: true });
        expect(readLastChat(home, root)).toEqual({ root, host: "claudeCode", model: "sonnet", session: "s", flow: "2026-11-25 21-04-17.jsonl", closed: true });
        writeFileSync(file, JSON.stringify({ root, host: "claudeCode", model: "sonnet", effort: "low", session: "s" }));
        expect(readLastChat(home, root)).toEqual({ root, host: "claudeCode", model: "sonnet", effort: "low", session: "s" });

        for (const flow of ["../escape.jsonl", "a/b.jsonl", "notes.md", 7, ".jsonl"]) {
            writeFileSync(file, JSON.stringify({ root, host: "claudeCode", model: "sonnet", flow, closed: "yes" }));
            expect(readLastChat(home, root), String(flow)).toEqual({ root, host: "claudeCode", model: "sonnet" });
        }
    });
});

describe("the player's rolls the master has not told in its words yet", () => {
    const roll = { id: "3cbdb056", at: "2026-11-25T10:00:00.000Z", by: "player" as const, who: "Ettore", check: "Shield", notation: "2d6", total: 4, text: "2d6 = 4", dice: [] };

    it("knows a roll of the player's untold, once its mark was handed out, until the master's words, written or being written, hold its mark", () => {
        const { chat, master } = opened();
        chat.say("I raise my shield.");
        master.emit({ type: "text", block: 0, text: "The blow falls." });
        expect(chat.untold()).toBeUndefined();
        chat.rolled("Ettore, Shield: 2d6 = 4", roll);
        chat.owed("3cbdb056");
        master.emit({ type: "text", block: 0, text: " The shield shakes, 4 on the dice." });
        expect(chat.untold()).toEqual({ id: "3cbdb056", check: "Shield" });
        master.emit({ type: "text", block: 0, text: " It holds [roll 3cbdb056]" });
        expect(chat.untold()).toBeUndefined();
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.untold()).toBeUndefined();
    });

    it("never counts a roll of the player's whose mark no command handed the master, as the dice of a rest or a package's roll", () => {
        const { chat } = opened();
        chat.say("We rest.");
        chat.rolled("Ettore, Stamina: 1d6 = 4", roll);
        expect(chat.untold()).toBeUndefined();
        chat.owed("aaaa0009");
        expect(chat.untold()).toBeUndefined();
    });

    it("gives the first untold, without a check where the roll has none, and never counts the master's own rolls", () => {
        const { chat, master } = opened();
        chat.say("I attack.");
        chat.rolled("Wolf: 1d20 = 15", { ...roll, id: "aaaa0001", by: "master", check: "Bite" });
        chat.owed("aaaa0001");
        expect(chat.untold()).toBeUndefined();
        const { check: _check, ...unnamed } = roll;
        chat.rolled("Ettore: 2d6 = 4", { ...unnamed, id: "aaaa0002" });
        chat.rolled("Ettore: 2d6 = 4", { ...roll, id: "aaaa0003" });
        chat.owed("aaaa0002");
        chat.owed("aaaa0003");
        expect(chat.untold()).toEqual({ id: "aaaa0002" });
        master.emit({ type: "text", block: 0, text: "The first blow glances off your shield [roll aaaa0002], then" });
        expect(chat.untold()).toEqual({ id: "aaaa0003", check: "Shield" });
    });

    it("gives the same roll three times at most: the fourth time it gives nothing, and the roll is no longer owed", () => {
        const { chat } = opened();
        chat.say("I attack.");
        chat.rolled("Ettore, Shield: 2d6 = 4", roll);
        chat.rolled("Ettore: 2d6 = 4", { ...roll, id: "aaaa0002" });
        chat.owed("3cbdb056");
        chat.owed("aaaa0002");
        expect([chat.untold(), chat.untold(), chat.untold()]).toEqual(Array(3).fill({ id: "3cbdb056", check: "Shield" }));
        expect(chat.untold()).toBeUndefined();
        expect([chat.untold(), chat.untold(), chat.untold()]).toEqual(Array(3).fill({ id: "aaaa0002", check: "Shield" }));
        expect(chat.untold()).toBeUndefined();
        expect(chat.untold()).toBeUndefined();
    });

    it("reads the mark whatever its case and spaces, with a colon after roll or a backslash before each bracket", () => {
        for (
            const text of [
                "The blow lands and your shield holds \\[roll 3cbdb056\\]",
                "The blow lands and your shield holds [roll: 3cbdb056]",
                "The blow lands and your shield holds [Roll  3cbdb056 ]",
                "The blow lands and your shield holds [ROLL:3cbdb056]",
            ]
        ) {
            const { chat, master } = opened();
            chat.say("I raise my shield.");
            chat.rolled("Ettore, Shield: 2d6 = 4", roll);
            chat.owed("3cbdb056");
            master.emit({ type: "text", block: 0, text });
            expect(chat.untold(), text).toBeUndefined();
        }

        const { chat, master } = opened();
        chat.say("I raise my shield.");
        chat.rolled("Ettore, Shield: 2d6 = 4", roll);
        chat.owed("3cbdb056");
        master.emit({ type: "text", block: 0, text: "It holds [roll 3cbdb05] [roll3cbdb056]" });
        expect(chat.untold()).toEqual({ id: "3cbdb056", check: "Shield" });
    });

    it("takes no mark alone for a roll told: the message that holds it has a few words of story too", () => {
        const { chat, master } = opened();
        chat.say("I raise my shield.");
        chat.rolled("Ettore, Shield: 2d6 = 4", roll);
        chat.owed("3cbdb056");
        master.emit({ type: "text", block: 0, text: "[roll 3cbdb056]" });
        expect(chat.untold()).toEqual({ id: "3cbdb056", check: "Shield" });
        master.emit({ type: "text", block: 0, text: " It holds." });
        expect(chat.untold()).toEqual({ id: "3cbdb056", check: "Shield" });
        master.emit({ type: "text", block: 0, text: " The club slides off the rim and the brigand stumbles past you." });
        expect(chat.untold()).toBeUndefined();
    });

    it("keeps a roll owed through a turn the host begins by itself, which goes on the player's turn", () => {
        const { chat, master } = opened();
        chat.say("I raise my shield.");
        chat.rolled("Ettore, Shield: 2d6 = 4", roll);
        chat.owed("3cbdb056");
        master.emit({ type: "text", block: 0, text: "The blow falls." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.untold()).toBeUndefined();
        master.emit({ type: "turnStart", by: "host" });
        expect(chat.untold()).toEqual({ id: "3cbdb056", check: "Shield" });
        master.emit({ type: "text", block: 0, text: "Your shield holds and the brigand stumbles past you [roll 3cbdb056]" });
        expect(chat.untold()).toBeUndefined();
    });

    it("forgets the rolls of the turns before as the player speaks again, and knows none with no turn running or no chat", () => {
        const { chat, master } = opened();
        chat.say("I raise my shield.");
        chat.rolled("Ettore, Shield: 2d6 = 4", roll);
        chat.owed("3cbdb056");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.untold()).toBeUndefined();
        chat.say("And now?");
        expect(chat.untold()).toBeUndefined();
        chat.close();
        expect(chat.untold()).toBeUndefined();
        expect(chatWith().untold()).toBeUndefined();
    });
});

describe("a question of the master's after some story of theirs (T-417)", () => {
    it("finds no story while the master's words since the player's say nothing, a few times at most, and some once they tell it", () => {
        const { chat, master } = opened();
        expect(chat.storyTold()).toBe(true);
        chat.say("I watch the dark water.");
        expect(chat.storyTold()).toBe(false);
        master.emit({ type: "text", block: 0, text: "[OOC: Perception]" });
        expect(chat.storyTold()).toBe(false);
        master.emit({ type: "text", block: 0, text: " A boat without a lantern slides out of the fog." });
        expect(chat.storyTold()).toBe(true);
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.storyTold()).toBe(true);
        expect(chatWith().storyTold()).toBe(true);
    });

    it("counts the told a call is about to show as story and as the telling of a roll, before the page shows it (T-565)", () => {
        const { chat } = opened();
        const roll = { id: "aaaa0001", at: "2026-11-25T10:00:00.000Z", by: "player" as const, who: "Ettore", check: "Mace", notation: "1d6", total: 4, text: "1d6 = 4", dice: [] };
        chat.say("I aim at the glint on the bank.");
        chat.rolled("Ettore, Mace: 1d6 = 4", roll);
        chat.owed("aaaa0001");
        expect(chat.storyTold("[OOC: an opposed check]")).toBe(false);
        expect(chat.untold("A man crouches in the roots, his crossbow aimed at the wagon.")).toEqual({ id: "aaaa0001", check: "Mace" });
        const told = "A man crouches in the roots, his crossbow aimed at the wagon [roll aaaa0001].";
        expect(chat.storyTold(told)).toBe(true);
        expect(chat.untold(told)).toBeUndefined();
        expect(chat.shown().messages.filter((message) => message.from === "master")).toEqual([]);
    });

    it("lets the question through the fourth time, and counts again from the player's next words", () => {
        const { chat, master } = opened();
        chat.say("I watch.");
        expect([chat.storyTold(), chat.storyTold(), chat.storyTold(), chat.storyTold()]).toEqual([false, false, false, true]);
        master.emit({ type: "turnEnd", reason: "done" });
        chat.say("Again.");
        expect(chat.storyTold()).toBe(false);
    });
});

describe("the master's work between calls (T-511)", () => {
    const tool = (id: string, name: string): MasterEvent => ({ type: "tool", id, name, kind: "rpg", state: "started" });
    const saidOf = (chat: TableChat) => chat.shown().messages.map((message) => [message.from, message.text, "work" in message ? message.work : undefined]);

    it("keeps the words a call comes after as the master's work, a message of its own in the chat and its flow; the words after the last call are the story", () => {
        const { chat, master } = opened();
        chat.say("I climb down to the yard.");
        master.emit({ type: "text", block: 0, text: "One moment, " });
        master.emit({ type: "text", block: 0, text: "I set up the dock." });
        // While the master writes them, the page reads none of the words: they may still be work (T-618).
        expect(saidOf(chat)).toEqual([["player", "I climb down to the yard.", undefined]]);
        master.emit(tool("t1", "show"));
        master.emit({ type: "text", block: 1, text: "Now Spillo descends and Identifies." });
        master.emit(tool("t2", "rules"));
        master.emit({ type: "text", block: 2, text: "The ladder is cold under your hands." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(saidOf(chat)).toEqual([
            ["player", "I climb down to the yard.", undefined],
            ["master", "One moment, I set up the dock.", true],
            ["master", "Now Spillo descends and Identifies.", true],
            ["master", "The ladder is cold under your hands.", undefined],
        ]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages).toEqual(chat.shown().messages);
    });

    it("keeps as the story words before a call that tell a roll or speak out of the game, and takes out of a message only the work after its story", () => {
        const { chat, master } = opened();
        chat.say("I shoot.");
        master.emit({ type: "text", block: 0, text: "The shot goes off [roll 745a16b9]: Desi flinches." });
        master.emit(tool("t1", "ask"));
        master.emit({ type: "text", block: 1, text: "*[OOC: Yes, the roll is yours.]*" });
        master.emit(tool("t2", "scene"));
        master.emit({ type: "text", block: 2, text: "Checking the rules of the Net." });
        master.emit(tool("t3", "rules"));
        master.emit({ type: "text", block: 3, text: "Desi ducks behind the crates." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(saidOf(chat).slice(1)).toEqual([
            ["master", "The shot goes off [roll 745a16b9]: Desi flinches.\n\n*[OOC: Yes, the roll is yours.]*", undefined],
            ["master", "Checking the rules of the Net.", true],
            ["master", "Desi ducks behind the crates.", undefined],
        ]);
    });

    it("shows at once as work what the host says a call comes after, as Claude Code's narration, and the words before it", () => {
        const { chat, master } = opened();
        chat.say("I watch the yard.");
        master.emit({ type: "text", block: 0, text: "Let me see." });
        master.emit({ type: "text", block: 1, text: "I described the yard; for the blind spots I need a Perception roll.", work: true });
        expect(saidOf(chat).slice(1)).toEqual([
            ["master", "Let me see.", true],
            ["master", "I described the yard; for the blind spots I need a Perception roll.", true],
        ]);
        expect(chat.shown().chat?.writes).toBe(true);
        master.emit(tool("t1", "ask"));
        master.emit({ type: "text", block: 2, text: "You lie in the wet grass for an hour." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(saidOf(chat).at(-1)).toEqual(["master", "You lie in the wet grass for an hour.", undefined]);
    });

    it("shows the words that come once they are more than a note's, tell a roll, speak out of the game, or the turn ends, never a note before it is one (T-618)", () => {
        const { chat, master } = opened();
        const story = "The rain has stopped, and the yard smells of rust and wet rope. Somewhere above you a door opens, then closes, and a man coughs twice, slowly, in the dark.";
        chat.say("I shoot at the camera.");
        master.emit({ type: "text", block: 0, text: "Zinco missed the camera" });
        master.emit({ type: "text", block: 0, text: "; now Spillo acts." });
        expect(saidOf(chat).slice(1)).toEqual([]);
        expect(chat.shown().chat?.writes).toBe(true);
        master.emit(tool("t1", "roll"));
        expect(saidOf(chat).slice(1)).toEqual([["master", "Zinco missed the camera; now Spillo acts.", true]]);
        // Story by its length, as it comes; and the few words after it, held until they are said to be work or story.
        master.emit({ type: "text", block: 1, text: story });
        expect(saidOf(chat).at(-1)).toEqual(["master", story, undefined]);
        master.emit(tool("t2", "ask"));
        expect(saidOf(chat).at(-1)).toEqual(["master", story, true]);
        master.emit({ type: "text", block: 2, text: "The lens cracks [roll 745a16b9]." });
        expect(saidOf(chat).at(-1)).toEqual(["master", "The lens cracks [roll 745a16b9].", undefined]);
        master.emit(tool("t3", "scene"));
        master.emit({ type: "text", block: 3, text: "Now Corti arrives." });
        expect(saidOf(chat).at(-1)).toEqual(["master", "The lens cracks [roll 745a16b9].", undefined]);
        master.emit({ type: "turnEnd", reason: "done" });
        expect(saidOf(chat).at(-1)).toEqual(["master", "The lens cracks [roll 745a16b9].\n\nNow Corti arrives.", undefined]);
    });

    it("says that the master wrote nothing where all they wrote in the turn is work, which the page keeps closed (T-618)", () => {
        const { chat, master } = opened();
        chat.say("I wait.");
        master.emit({ type: "text", block: 0, text: "Now Corti arrives." });
        master.emit(tool("t1", "scene"));
        master.emit({ type: "turnEnd", reason: "done" });
        expect(saidOf(chat).slice(1).map(([from, , work]) => [from, work])).toEqual([["master", true], ["table", undefined]]);
    });

    it("counts no work as story before a question, and keeps the co-author's proposals before an ask in an adventure being written", () => {
        const { chat, master } = opened();
        chat.say("I watch the yard.");
        master.emit({ type: "text", block: 0, text: "I am going down slowly along the blind strip, away from the east camera, while a small car comes in." });
        master.emit(tool("t1", "ask"));
        expect(chat.storyTold()).toBe(false);
        master.emit({ type: "turnEnd", reason: "done" });
        chat.close();
        const writing = opened({ writing: () => true });
        writing.chat.say("Give me three names for the inn.");
        writing.master.emit({ type: "text", block: 0, text: "Three names: The Drowned Lamp, The Salt Door, The Last Ferry." });
        writing.master.emit(tool("t1", "ask"));
        writing.master.emit(tool("t2", "write"));
        expect(saidOf(writing.chat).at(-1)).toEqual(["master", "Three names: The Drowned Lamp, The Salt Door, The Last Ferry.", undefined]);
        expect(writing.chat.storyTold()).toBe(true);
    });

    it("never opens a fight's turn with work: the turn's line and the view kept go to the story the master tells next", () => {
        const passed: TurnSight = { master: { mood: "neutral" }, party: [], openScene: { title: "Ambush", type: "combat", who: [], turn: "Brigand", fighters: [] } };
        const sights = [passed];
        const marks = (text: string) => (text.includes("[turns]") ? { marks: { turns: { order: ["Ettore", "Brigand"], turn: "Brigand", round: 1 } }, unresolved: [] } : { unresolved: [] });
        const { chat, master } = opened({ marks, sight: () => sights.shift() });
        chat.say("I swing.");
        chat.turnTold("Your mace lands hard on his shoulder and he drops to one knee.")();
        master.emit({ type: "text", block: 0, text: "Now the brigand." });
        // Words that may be work are not shown yet, nor what comes of the turn they would open; once work, they never open it.
        expect(chat.shown().passed).toEqual(passed);
        master.emit(tool("t1", "scene"));
        expect(chat.shown().passed).toEqual(passed);
        master.emit({ type: "text", block: 1, text: "He spits blood and comes on." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.slice(1).map((message) => [message.text, message.fightTurn, message.sight, "work" in message ? message.work : undefined])).toEqual([
            ["[turns]\n\nYour mace lands hard on his shoulder and he drops to one knee.", undefined, undefined, undefined],
            ["Now the brigand.", undefined, undefined, true],
            ["[turns]\n\nHe spits blood and comes on.", true, passed, undefined],
        ]);
    });
});

describe("the fight's turns as the master tells them in scene next's told (T-402, SCN-12)", () => {
    const roll = { id: "aaaa0001", at: "2026-11-25T10:00:00.000Z", by: "player" as const, who: "Ettore", check: "Mace", notation: "1d6", total: 4, text: "1d6 = 4", dice: [] };
    const turnOf = (turn: string) => ({ order: ["Ettore", "Brigand"], turn, round: 1 });
    // Whose turn the campaign says it is as the table writes a turn's line: the one that ends, before the pass.
    let acting = "Ettore";
    const marks = (text: string) => (text.includes("[turns]") ? { marks: { turns: turnOf(acting) }, unresolved: [] } : { unresolved: [] });

    beforeEach(() => {
        acting = "Ettore";
    });

    it("shows a turn told under the line of whose turn it was, as the master's words of it: what they write next begins the next turn", () => {
        const { chat, master } = opened({ marks });
        chat.say("I swing at the brigand.");
        master.emit({ type: "text", block: 0, text: "You raise the mace over your head." });
        chat.rolled("Ettore, Mace: 1d6 = 4", roll);
        chat.turnTold("Your mace cracks against his shoulder and he reels back into the mud.")();
        acting = "Brigand";
        master.emit({ type: "text", block: 0, text: "He spits blood and comes on." });
        chat.turnTold("He lunges at you, blade low, and the edge scores your arm.")();
        acting = "Ettore";
        master.emit({ type: "text", block: 0, text: "Your turn: he stands a step away." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.slice(1).map((message) => [message.from, message.text, message.fightTurn, "marks" in message ? message.marks?.turns?.turn : undefined])).toEqual([
            ["master", "You raise the mace over your head.", undefined, undefined],
            ["roll", "Ettore, Mace: 1d6 = 4", undefined, undefined],
            ["master", "[turns]\n\nYour mace cracks against his shoulder and he reels back into the mud.", undefined, "Ettore"],
            // The first words of the brigand's turn open it with its line, and his turn told under them has none (SCN-12).
            ["master", "[turns]\n\nHe spits blood and comes on.", true, "Brigand"],
            ["master", "He lunges at you, blade low, and the edge scores your arm.", undefined, undefined],
            // The hand-back to the player opens Ettore's turn (T-502).
            ["master", "[turns]\n\nYour turn: he stands a step away.", true, "Ettore"],
        ]);
    });

    it("shows once what the master wrote of the turn and told says again: a message told holds goes, one that holds told keeps the rest", () => {
        const { chat, master } = opened({ marks });
        chat.say("I hold the line.");
        master.emit({ type: "text", block: 0, text: "Bertoldo slides into the cart, under the canvas, his sword already drawn." });
        chat.turnTold("[turns] Bertoldo slides into the cart, under the canvas, his sword already drawn. Something gasps in the dark.")();
        master.emit({ type: "text", block: 0, text: "The fog thickens.\n\nThe brigand on the bank draws his bowstring back to his ear." });
        chat.turnTold("The brigand on the bank draws his bowstring back to his ear.")();
        master.emit({ type: "text", block: 0, text: "Short." });
        chat.turnTold("The fog swallows the road, and short of breath, Elke growls at the trunk.")();
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.slice(1).map((message) => [message.text, message.fightTurn])).toEqual([
            ["[turns]\n\nBertoldo slides into the cart, under the canvas, his sword already drawn. Something gasps in the dark.", undefined],
            ["[turns]\n\nThe fog thickens.", true],
            ["The brigand on the bank draws his bowstring back to his ear.", undefined],
            // A word or two the turn holds by chance stays, the turn's line with it.
            ["[turns]\n\nShort.", true],
            ["The fog swallows the road, and short of breath, Elke growls at the trunk.", undefined],
        ]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages.map((message) => message.text)).toEqual(chat.shown().messages.map((message) => message.text));
    });

    it("begins the next turn with the turn told when the master's first words of it were the same", () => {
        const sights = [sightOf("Ettore", 7), sightOf("Brigand", 4)];
        const { chat, master } = opened({ marks, sight: () => sights.shift() });
        chat.say("I swing.");
        chat.turnTold("Your mace lands hard on his shoulder and he drops to one knee.")();
        master.emit({ type: "text", block: 0, text: "He lunges back at you, blade low, and misses by a hair." });
        chat.turnTold("He lunges back at you, blade low, and misses by a hair.")();
        expect(chat.shown().messages.slice(1).map((message) => [message.text, message.fightTurn, message.sight])).toEqual([
            ["[turns]\n\nYour mace lands hard on his shoulder and he drops to one knee.", undefined, undefined],
            ["[turns]\n\nHe lunges back at you, blade low, and misses by a hair.", true, sightOf("Ettore", 7)],
        ]);
    });

    it("shows once a turn told that the master's message after it says again: a message that goes on keeps the rest (T-518)", () => {
        const { chat, master } = opened({ marks });
        // As in the playtest of 15 December: the turn told in scene next, then the closing message that opens with it, roll mark and all.
        chat.say("I swing at the brigand.");
        chat.rolled("Ettore, Mace: 1d6 = 4", roll);
        chat.turnTold("Your mace cracks against his shoulder [roll aaaa0001] and he reels back into the mud.")();
        acting = "Brigand";
        master.emit({ type: "text", block: 0, text: "Your mace cracks against his shoulder [roll aaaa0001] and he reels back into the mud." });
        master.emit({ type: "text", block: 1, text: "He spits blood and looks for the road behind him." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.filter((message) => message.from === "master").map((message) => [message.text, message.fightTurn])).toEqual([
            ["[turns]\n\nYour mace cracks against his shoulder [roll aaaa0001] and he reels back into the mud.", undefined],
            ["[turns]\n\nHe spits blood and looks for the road behind him.", true],
        ]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages.map((message) => message.text)).toEqual(chat.shown().messages.map((message) => message.text));
    });

    it("drops a message that only says again a turn told, the turn's first place going to the master's next words (T-518)", () => {
        const sights = [sightOf("Ettore", 7)];
        const { chat, master } = opened({ marks, sight: () => sights.shift() });
        chat.say("I swing.");
        chat.turnTold("Your mace lands hard on his shoulder and he drops to one knee.")();
        master.emit({ type: "text", block: 0, text: "Your mace lands hard on his shoulder\nand he drops to one knee." });
        chat.askTold("He snarls, grabs the blade of your mace and pulls you towards him.");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.slice(1).map((message) => [message.text, message.fightTurn, message.sight])).toEqual([
            ["[turns]\n\nYour mace lands hard on his shoulder and he drops to one knee.", undefined, undefined],
            ["[turns]\n\nHe snarls, grabs the blade of your mace and pulls you towards him.", true, sightOf("Ettore", 7)],
        ]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages.filter((message) => message.text !== "").map((message) => message.text)).toEqual(chat.shown().messages.map((message) => message.text));
    });

    it("shows once each paragraph of a turn told that the master's message after it says again, the ones they changed kept (T-518)", () => {
        const { chat, master } = opened({ marks: () => ({ unresolved: [] }) });
        chat.say("I open the gate.");
        chat.turnTold("The lock gives way one digit at a time and the gate swings open.\n\nA boy with two sacks steps out of the back door. He sees you: crouched behind the bins.")();
        master.emit({ type: "text", block: 0, text: "The lock gives way one digit at a time and the gate swings open." });
        master.emit({ type: "text", block: 1, text: "A boy with two sacks steps out of the back door. He sees you: you are crouched behind the bins." });
        master.emit({ type: "text", block: 2, text: "He drops the sacks and runs back in." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.filter((message) => message.from === "master").map((message) => message.text)).toEqual([
            "The lock gives way one digit at a time and the gate swings open.\n\nA boy with two sacks steps out of the back door. He sees you: crouched behind the bins.",
            "A boy with two sacks steps out of the back door. He sees you: you are crouched behind the bins.\n\nHe drops the sacks and runs back in.",
        ]);
    });

    it("keeps what the master says again by chance in a line or two, and never takes their work as said (T-518)", () => {
        const { chat, master } = opened({ marks: () => ({ unresolved: [] }) });
        chat.say("I wait by the cart.");
        master.emit({ type: "text", block: 0, text: "All quiet." });
        chat.turnTold("The brigand circles the cart, slowly, and he drops to one knee by the wheel.")();
        master.emit({ type: "text", block: 0, text: "He drops to one knee." });
        chat.rolled("Ettore, Mace: 1d6 = 4", roll);
        master.emit({ type: "text", block: 0, text: "I check whose turn it is now and what the brigand still holds.", work: true });
        master.emit({ type: "text", block: 1, text: "All quiet. I check whose turn it is now and what the brigand still holds." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.filter((message) => message.from === "master").map((message) => [message.text, "work" in message ? message.work : undefined])).toEqual([
            ["All quiet.", undefined],
            ["The brigand circles the cart, slowly, and he drops to one knee by the wheel.", undefined],
            ["He drops to one knee.", undefined],
            ["I check whose turn it is now and what the brigand still holds.", true],
            ["All quiet. I check whose turn it is now and what the brigand still holds.", undefined],
        ]);
    });

    it("opens each turn with its line once: the foes' told, the hand-back to the player, never the question nor the told of the player's action after it (T-502)", () => {
        const { chat, master } = opened({ marks });
        const shownTurns = (): [string, string | undefined][] =>
            chat.shown().messages.filter((message) => message.from === "master").map((message) => [message.text.slice(0, 20), "marks" in message ? message.marks?.turns?.turn : undefined]);
        // As in the playtest of 11 December: the foes told in scene next, then the master's words that give the turn back to the player.
        chat.say("I aim at the glint on the bank.");
        acting = "Brigand";
        chat.turnTold("The brigand whistles three times and looses at the cart.")();
        acting = "Ettore";
        master.emit({ type: "text", block: 0, text: "Your turn, and the narrow road holds its breath." });
        master.emit({ type: "turnEnd", reason: "done" });
        chat.say("I drop the crossbow and swing the mace.");
        chat.askTold("The nearest brigand turns, his axe still high, and you close the step between you.");
        chat.rolled("Ettore, Mace: 1d6 = 4", roll);
        chat.turnTold("Your mace takes him on the hip [roll aaaa0001] and he folds into the mud.")();
        acting = "Brigand";
        chat.turnTold("The second brigand backs off the road, blade low, and looks for a way out.")();
        master.emit({ type: "turnEnd", reason: "done" });
        expect(shownTurns()).toEqual([
            ["[turns]\n\nThe brigand", "Brigand"],
            ["[turns]\n\nYour turn, ", "Ettore"],
            ["The nearest brigand ", undefined],
            ["Your mace takes him ", undefined],
            ["[turns]\n\nThe second ", "Brigand"],
        ]);
    });

    it("lines the told of the player's action where no words of the master's gave the turn back, and a turn of the same name after a pass (T-502)", () => {
        const { chat, master } = opened({ marks: (text) => (text.includes("[turns]") ? { marks: { turns: { order: ["Ettore"], turn: "Ettore" } }, unresolved: [] } : { unresolved: [] }) });
        chat.say("I swing.");
        chat.turnTold("Your mace lands hard on his shoulder and he drops to one knee.")();
        master.emit({ type: "text", block: 0, text: "Your turn again, and he is still on one knee." });
        chat.turnTold("Your second blow lands on his helmet and he falls flat on the road.")();
        master.emit({ type: "turnEnd", reason: "done" });
        chat.say("I look around.");
        chat.turnTold("You look round the narrow road, and nobody else stands up to you there.")();
        expect(chat.shown().messages.filter((message) => message.from === "master").map((message) => message.text.startsWith("[turns]"))).toEqual([true, true, false, true]);
    });

    it("counts the marks of rolls in told as telling them", () => {
        const { chat } = opened({ marks });
        chat.say("I strike.");
        chat.rolled("Ettore, Mace: 1d6 = 4", roll);
        chat.owed("aaaa0001");
        expect(chat.untold()).toEqual({ id: "aaaa0001", check: "Mace" });
        chat.turnTold("Your mace lands hard on his shoulder [roll aaaa0001] and he drops into the mud.")();
        expect(chat.untold()).toBeUndefined();
    });

    it("ASK-17: shows what leads to a question as the master's words, once, counted as story and as the telling of a roll; in a fight, as the turn's first words", () => {
        const sights = [sightOf("Brigand", 4)];
        const { chat, master } = opened({ marks, sight: () => sights.shift() });
        chat.say("I aim at the glint on the bank.");
        chat.rolled("Ettore, Mace: 1d6 = 4", roll);
        chat.owed("aaaa0001");
        expect(chat.storyTold()).toBe(false);
        master.emit({ type: "text", block: 0, text: "The fog parts over the bank." });
        chat.askTold("The fog parts over the bank. A man crouches in the roots, his crossbow aimed at the wagon [roll aaaa0001].");
        expect(chat.storyTold()).toBe(true);
        expect(chat.untold()).toBeUndefined();
        chat.turnTold("Your bolt pins his hand to the stock, and the crossbow tumbles into the ferns.")();
        chat.askTold("[turns] The second brigand drops from the bank onto the wagon, an axe raised over the Raven's chains.");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.slice(1).map((message) => [message.from, message.text, message.fightTurn, message.sight])).toEqual([
            ["roll", "Ettore, Mace: 1d6 = 4", undefined, undefined],
            // The first words of Ettore's turn the page shows open it with its line, and the turn told after them has none (T-499).
            ["master", "[turns]\n\nThe fog parts over the bank. A man crouches in the roots, his crossbow aimed at the wagon [roll aaaa0001].", undefined, undefined],
            ["master", "Your bolt pins his hand to the stock, and the crossbow tumbles into the ferns.", undefined, undefined],
            ["master", "[turns]\n\nThe second brigand drops from the bank onto the wagon, an axe raised over the Raven's chains.", true, sightOf("Brigand", 4)],
        ]);
    });

    it("opens a foe's turn with its line at its first words, a question's told as the attack the player dodges, not at the turn told after it (T-499)", () => {
        const { chat, master } = opened({ marks });
        // As in the gunfight of 13 December: the order just given, the foe first, his attack told in the question of the dodge.
        chat.say("I hit him with the pistol's grip.");
        acting = "Brigand";
        chat.askTold("He opens his hand, five short blades snap out of his fingertips, and he lunges at your side.");
        chat.rolled("Ettore, Dodge: 1d6 = 4", roll);
        chat.turnTold("You turn on your heel and the blades whistle a palm from your side [roll aaaa0001].")();
        acting = "Ettore";
        master.emit({ type: "text", block: 0, text: "His back is to the kiosk, the blades open like a fan." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.filter((message) => message.from === "master").map((message) => [message.text.slice(0, 20), "marks" in message ? message.marks?.turns?.turn : undefined])).toEqual([
            ["[turns]\n\nHe opens hi", "Brigand"],
            ["You turn on your hee", undefined],
            ["[turns]\n\nHis back is", "Ettore"],
        ]);
    });

    it("draws no line above what leads to a question where no turns run", () => {
        const { chat } = opened({ marks: () => ({ unresolved: ["[turns]"] }) });
        chat.say("I watch the bank.");
        chat.askTold("The fog parts over the bank, and a man crouches in the roots.");
        expect(chat.shown().messages.at(-1)?.text).toBe("The fog parts over the bank, and a man crouches in the roots.");
    });

    it("shows nothing of what leads to a question with no turn of the master's running", () => {
        const { chat } = opened({ marks });
        chat.askTold("The fog parts over the bank, and a man crouches in the roots.");
        expect(chat.shown().messages).toEqual([]);
    });

    it("draws no line for a turns' mark the master writes: the table writes its own above each turn told (D-586, SCN-12)", () => {
        const { chat, master } = opened({ marks });
        chat.say("I wait.");
        master.emit({ type: "text", block: 0, text: "[turns]\n\nThe brigand circles you." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.at(-1)).toEqual({ id: 2, from: "master", text: "[turns]\n\nThe brigand circles you." });
        expect(logged.join("\n")).not.toContain("[turns]");
    });

    // The player's view as a turn passes, as the table reads it: here only who acts and their hit points, which the turn changed.
    const sightOf = (turn: string, hp: number): TurnSight => ({
        master: { mood: "neutral" },
        party: [{ name: "Ettore", role: "pc", dead: false, counters: [], effects: [] }],
        openScene: { title: "Ambush", type: "combat", who: [], turn, fighters: [{ name: turn, role: "other", effects: [], health: `${hp}` }] },
    });

    it("keeps with a turn's first message the player's view as the turn before passed, never in the chat's file (T-408)", () => {
        const sights = [sightOf("Ettore", 7), sightOf("Brigand", 4)];
        const { chat, master } = opened({ marks, sight: () => sights.shift() });
        chat.say("I swing at the brigand.");
        chat.turnTold("The mace cracks against his shoulder and he reels back.")();
        expect(chat.shown().passed).toEqual(sightOf("Ettore", 7));
        chat.rolled("Brigand: 1d20 = 12", { ...roll, by: "master" as const, who: "Brigand" });
        expect(chat.shown().passed).toBeUndefined();
        chat.turnTold("He lunges back at you, blade low, and misses by a hair.")();
        master.emit({ type: "text", block: 0, text: "Your turn." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.slice(1).map((message) => [message.from, message.sight])).toEqual([
            ["master", undefined],
            ["roll", sightOf("Ettore", 7)],
            ["master", undefined],
            ["master", sightOf("Brigand", 4)],
        ]);
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFileSync(join(root, "sessions", "table-chats", flow), "utf8")).not.toContain("sight");
    });

    it("keeps the view only with the latest turns, as the page reads them all at each reading", () => {
        let hp = 30;
        const { chat } = opened({ marks, sight: () => sightOf("Brigand", hp--) });
        chat.say("I swing at the brigand.");

        for (let turn = 0; turn < 14; turn++) {
            chat.turnTold(`Turn ${turn}: the blades ring against each other and the brigand gives ground.`)();
        }

        const kept = chat.shown().messages.filter((message) => message.sight !== undefined);
        expect(kept).toHaveLength(12);
        expect(kept.at(-1)?.sight).toEqual(sightOf("Brigand", 18));
    });

    it("passes the turn all the same when the player's view cannot be read, the next turn's first message without it", () => {
        const { chat, master } = opened({
            marks,
            sight: () => {
                throw new Error("the scene is torn");
            },
        });
        chat.say("I swing at the brigand.");
        chat.turnTold("The mace cracks against his shoulder and he reels back.")();
        master.emit({ type: "text", block: 0, text: "He lunges back at you, blade low." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.at(-1)).toMatchObject({ from: "master", fightTurn: true });
        expect(chat.shown().messages.at(-1)?.sight).toBeUndefined();
        expect(logged.at(-1)).toContain("the scene is torn");
    });

    it("shows nothing with no turn of the master's running or no chat, and nothing of a turn told empty", () => {
        const { chat, master } = opened({ marks });
        chat.turnTold("The mace cracks against his shoulder and he reels back.")();
        expect(chat.shown().messages).toEqual([]);
        chat.say("I swing.");
        chat.turnTold("[turns]")();
        expect(chat.shown().messages).toHaveLength(1);
        master.emit({ type: "turnEnd", reason: "done" });
        const after = chat.shown().messages.length;
        chat.turnTold("The mace cracks against his shoulder and he reels back.")();
        expect(chat.shown().messages).toHaveLength(after);
        expect(() => chatWith().turnTold("Nothing here.")()).not.toThrow();
    });
});

/** Lets the promises settled so far run their callbacks. */
async function settle(): Promise<void>
{
    await new Promise((done) => setTimeout(done, 0));
}

/** The first page listens, and the chat it takes up opens once its host's models came. */
async function listen(chat: TableChat): Promise<void>
{
    chat.listened();
    await settle();
}

describe("the hosts' accounts at the table", () => {
    it("come with each host the page shows: its account, how it signs in and installs; none without the programs to ask", async () => {
        const helpers = drivenHelpers({ claude: "logged out" }, true);
        const chat = chatWith({ helpers });
        chat.shown();
        await settle();
        const hosts = chat.shown().hosts;
        expect(hosts.find((host) => host.id === "claudeCode")).toMatchObject({ found: true, account: "out", signIn: "page", install: { page: "https://code.claude.com/docs/en/setup", engine: true } });
        expect(hosts.find((host) => host.id === "antigravity")).toMatchObject({ account: "unknown", install: { page: "https://antigravity.google/download" } });
        expect(hosts.find((host) => host.id === "antigravity")).not.toHaveProperty("signIn");
        expect(chatWith().shown().hosts.find((host) => host.id === "claudeCode")).not.toHaveProperty("account");
    });

    it("never starts a host the player is not signed in to: refused with the sign-in's code, and the accounts looked at again", async () => {
        const helpers = drivenHelpers({ claude: "logged out" }, true);
        let clock = 0;
        const chat = chatWith({ helpers, now: () => clock });
        chat.shown();
        await settle();
        const looks = helpers.asked.length;
        // Signed in since, elsewhere, a minute after the last look: the first try is refused as it was known, and has the account looked at again.
        helpers.states.claude = "ready";
        clock = 61_000;

        expect(chat.open(choice)).toEqual({ error: "Claude Code is not signed in on this computer: sign in here, then open the chat.", code: "signin", values: { host: "Claude Code" } });
        expect(masters).toEqual([]);
        expect(helpers.asked.length).toBeGreaterThan(looks);
        await settle();
        expect(chat.open(choice)).toBeUndefined();
        expect(masters).toHaveLength(1);
    });

    it("opens a chat signed out where its environment holds a key the account's status was asked without: the host says it, if it must", async () => {
        const helpers = drivenHelpers({ claude: "logged out" }, true);
        const chat = chatWith({ helpers, environment: { PATH: "/bin", ANTHROPIC_API_KEY: "a key" } });
        chat.shown();
        await settle();
        expect(chat.open(choice)).toBeUndefined();
        expect(masters[0].options.environment).toMatchObject({ ANTHROPIC_API_KEY: "a key" });
    });

    it("shows an app signed in with an API key as paid by the answer", async () => {
        const chat = chatWith({ helpers: drivenHelpers({ claude: "api key" }, true) });
        chat.shown();
        await settle();
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")).toMatchObject({ account: "in", metered: true });
    });

    it("names a trace to the chat where its environment asks one, never to the host's process nor to the host asked its models", async () => {
        const trace = join(makeTempFolder(), "trace.jsonl");
        const { master } = await openedKnowing({ environment: { PATH: "/bin", RPG_MASTER_TRACE: trace } });
        expect(master.options.trace).toBe(trace);
        expect(master.options.environment).not.toHaveProperty("RPG_MASTER_TRACE");
        expect(asked.at(-1)?.environment).not.toHaveProperty("RPG_MASTER_TRACE");
    });

    it("opens a chat while the account is not known yet: the host says it, if it must", () => {
        const chat = chatWith({ helpers: drivenHelpers({ claude: "logged out" }) });
        expect(chat.open(choice)).toBeUndefined();
    });

    it("signs in, cancels, installs and looks again as the page asks; never installs a host that is here, and says so without the programs", async () => {
        const helpers = drivenHelpers({ claude: "logged out" }, true);
        let clock = 0;
        const chat = chatWith({ helpers, now: () => clock });

        expect(chat.hostWish({ signIn: { host: "claudeCode" } })).toBeUndefined();
        await settle();
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")).toMatchObject({ signingIn: true, signInLink: "https://auth.example/claude" });
        expect(chat.hostWish({ signIn: { host: "claudeCode", cancel: true } })).toBeUndefined();
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")).not.toHaveProperty("signInLink");
        // What the accounts' keeper refuses comes with its code and values.
        expect(chat.hostWish({ signIn: { host: "antigravity" } })).toEqual({
            error: expect.stringMatching(/^Antigravity signs in from its own app/) as unknown,
            code: "signin-in-app-account",
            values: { host: "Antigravity", account: "Google" },
        });
        expect(chat.hostWish({ install: { host: "antigravity" } })).toMatchObject({ code: "install-from-page", values: { host: "Antigravity", page: expect.stringMatching(/^https:/) as unknown } });

        expect(chat.hostWish({ install: { host: "claudeCode" } })).toEqual({ error: "Claude Code is on this computer already: choose it, and open the chat.", code: "app-here", values: { host: "Claude Code" } });
        found = false;
        clock = 5000;
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")?.found).toBe(false);
        expect(chat.hostWish({ install: { host: "claudeCode" } })).toBeUndefined();
        // Installed: whether it is here is looked at again at once, though the clock did not move.
        found = true;
        helpers.endInstall("claude", undefined);
        await settle();
        expect(chat.shown().hosts.find((host) => host.id === "claudeCode")?.found).toBe(true);

        // Asked again by the page a minute after the last look.
        clock = 70_000;
        const before = helpers.asked.filter((one) => one.startsWith("look")).length;
        expect(chat.hostWish({ hosts: true })).toBeUndefined();
        expect(helpers.asked.filter((one) => one.startsWith("look")).length).toBeGreaterThan(before);
        expect(helpers.asked).toEqual(expect.arrayContaining(["login claude", "cancel claude", "install claude"]));

        expect(chatWith().hostWish({ hosts: true })).toEqual({
            error: "This table cannot sign in to the AI apps or install them: start it again with rpg table in the campaign's folder, then try again.",
            code: "no-access-table",
        });
    });

    it("keeps the sign-in's code of a chat that ended so, and looks at the accounts again", async () => {
        const helpers = drivenHelpers({ claude: "ready" }, true);
        const { chat, master } = opened({ helpers });
        await settle();
        const looks = helpers.asked.length;
        chat.say("Hello");
        master.emit({ type: "turnEnd", reason: "failed", why: "Claude Code is not signed in on this computer: sign in here, then open the chat", code: "signin" });
        master.emit({ type: "ended", why: "Claude Code is not signed in on this computer: sign in here, then open the chat", code: "signin" });

        expect(chat.shown().chat).toMatchObject({ state: "ended", code: "signin" });
        expect(chat.shown().messages.at(-1)).toMatchObject({ from: "table", text: "Claude Code is not signed in on this computer: sign in here, then open the chat" });
        expect(helpers.asked.length).toBeGreaterThan(looks);
    });

    it("never looks at the host's account as its chat opens nor while it is open, the other hosts' as the page asks: the chat tells by itself", async () => {
        const helpers = drivenHelpers({ claude: "ready", codex: "ready" }, true);
        let clock = 0;
        const chat = chatWith({ helpers, now: () => clock });
        expect(chat.open(choice)).toBeUndefined();
        await settle();
        expect(helpers.asked).toEqual([]);

        clock = 120_000;
        chat.shown();
        expect(chat.hostWish({ hosts: true })).toBeUndefined();
        await settle();
        expect(helpers.asked).toEqual(["look codex"]);
    });
});

describe("another model in the open chat", () => {
    beforeEach(() => {
        changing = true;
        listed = [{ id: "opus", name: "Opus 5.5", efforts: ["low", "high"] }, { id: "haiku", name: "Haiku", efforts: [] }];
    });

    it("takes any effort for a model whose efforts the host says only once it is chosen; forgets one the host left out, and shows those it takes", async () => {
        listed = [{ id: "opus", name: "Opus 5.5", efforts: [] }, { id: "haiku", name: "Haiku", efforts: [] }];
        const chat = chatWith({ driver: (host) => (host === "claudeCode" ? { ...driver, effortsOnceChosen: true } : undefined) });
        chat.shown();
        await settle();
        expect(chat.open({ ...choice, model: "opus", effort: "max" })).toBeUndefined();
        const master = masters[0];
        master.emit({ type: "session", session: "s-1", model: "opus", efforts: ["low", "high"] });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "opus", runs: "opus", efforts: ["low", "high"], state: "idle", changes: true });
        expect(readLastChat(home, root)).not.toHaveProperty("effort");

        expect(chat.changeModel("haiku", "high")).toBeUndefined();
        master.emit({ type: "session", session: "s-1", model: "haiku", efforts: ["high"] });
        expect(chat.shown().chat).toMatchObject({ model: "opus", efforts: ["low", "high"] });
        master.emit({ type: "changeTaken", model: "haiku" });
        expect(chat.shown().chat).toMatchObject({ model: "haiku", effort: "high", efforts: ["high"] });
        expect(readLastChat(home, root)).toMatchObject({ model: "haiku", effort: "high" });
    });

    it("is asked of the host between turns: the chat, the campaign's last choice and its flow follow, and the page reads that it changes", async () => {
        const { chat, master } = await openedKnowing();
        expect(chat.shown().chat).toMatchObject({ changes: true });
        master.emit({ type: "session", session: "s-1", model: "claude-sonnet-5" });

        expect(chat.changeModel("opus", "high")).toBeUndefined();
        expect(master.changed).toEqual(["opus high"]);
        // Until the host takes it, the chat, the campaign's last choice and the flow say the model it runs, never the one asked.
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", runs: "claude-sonnet-5", state: "idle", changes: true });
        expect(readLastChat(home, root)).toMatchObject({ model: "sonnet", session: "s-1" });
        const line = "From now on the master plays with Opus 5.5, effort high.";
        expect(chat.shown().messages).toEqual([]);
        master.emit({ type: "changeTaken", model: "opus" });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "opus", effort: "high", state: "idle", changes: true });
        expect(readLastChat(home, root)).toMatchObject({ model: "opus", effort: "high", session: "s-1" });
        expect(chat.shown().messages.at(-1)).toMatchObject({ from: "table", text: line });
        const flow = readLastChat(home, root)?.flow;
        expect(flow === undefined ? [] : readFlow(root, flow, 50).messages.map((message) => message.text)).toContain(line);

        // Its own name for it, once the host confirms it; then a model with no effort drops the effort.
        master.emit({ type: "session", session: "s-1", model: "claude-opus-5" });
        expect(chat.shown().chat?.runs).toBe("claude-opus-5");
        expect(chat.changeModel("haiku")).toBeUndefined();
        master.emit({ type: "changeTaken", model: "haiku" });
        expect(chat.shown().chat).not.toHaveProperty("effort");
        expect(readLastChat(home, root)).not.toHaveProperty("effort");
        // The same again asks nothing.
        expect(chat.changeModel("haiku")).toBeUndefined();
        expect(master.changed).toEqual(["opus high", "haiku -"]);

        // The chat taken up by the next table opens with the model changed.
        chat.release();
        await listen(chatWith());
        expect(masters.at(-1)?.options).toMatchObject({ model: "haiku", session: "s-1" });
    });

    it("is refused while the master answers, their own turn too, and while the host is not ready for it", () => {
        const { chat, master } = opened();
        chat.say("Hello");
        const answering = { error: "The master is answering: change the model once they have finished.", code: "model-while-answering" };
        expect(chat.changeModel("opus")).toEqual(answering);
        master.emit({ type: "turnEnd", reason: "done" });
        master.emit({ type: "turnStart", by: "host" });
        expect(chat.changeModel("opus")).toEqual(answering);
        master.emit({ type: "turnEnd", reason: "done" });
        expect(master.changed).toEqual([]);

        master.takesModels = false;
        expect(chat.changeModel("opus")).toEqual({ error: "The master is getting ready: change the model in a moment.", code: "master-getting-ready" });
        expect(chat.shown().chat?.model).toBe("sonnet");
    });

    it("checks the model and its effort as the opening does, and says why with the same codes and values", async () => {
        const { chat, master } = await openedKnowing();
        expect(chat.changeModel("--x")).toEqual({ error: "That is no name of a model: --x.", code: "model-no-name", values: { model: "--x", host: "Claude Code" } });
        expect(chat.changeModel(" ")).toEqual({ error: "Choose the model Claude Code plays the master with.", code: "model-needed", values: { host: "Claude Code" } });
        expect(chat.changeModel("opus", "max")).toEqual({
            error: "Opus 5.5 takes no effort max in Claude Code: choose one of low, high.",
            code: "effort-not-of-model",
            values: { model: "Opus 5.5", effort: "max", host: "Claude Code", efforts: "low, high" },
        });
        expect(chat.changeModel("haiku", "low")).toEqual({ error: "Haiku takes no effort in Claude Code: leave the effort to the host.", code: "effort-none", values: { model: "Haiku", host: "Claude Code" } });
        expect(master.changed).toEqual([]);

        chat.close();
        expect(chat.changeModel("opus")).toEqual({ error: "No chat with the master is open: open one first.", code: "no-chat" });
    });

    it("keeps the effort when none is given and the model takes it, or its efforts are not known yet; leaves it, saying so, where the model takes none", async () => {
        listed = [...listed, { id: "fable", name: "Fable", efforts: ["low", "high"] }];
        const { chat, master } = await openedKnowing();
        expect(chat.changeModel("opus", "high")).toBeUndefined();

        // Another model with no effort given: the one before goes with it, and the line marks it for the page.
        expect(chat.changeModel("fable")).toBeUndefined();
        expect(master.changed).toEqual(["opus high", "fable high"]);
        // Asked twice before the host took either: only the one it took is said.
        master.emit({ type: "changeTaken", model: "fable" });
        expect(chat.shown().chat).toMatchObject({ model: "fable", effort: "high" });
        expect(chat.shown().messages.filter((message) => message.from === "table")).toHaveLength(1);
        expect(chat.shown().messages.at(-1)).toEqual({ id: expect.any(Number) as unknown, from: "table", text: "From now on the master plays with Fable, effort high.", code: "model", model: "Fable", effort: "high" });

        // A model that takes no effort: it is left, and said so.
        expect(chat.changeModel("haiku")).toBeUndefined();
        expect(master.changed.at(-1)).toBe("haiku -");
        master.emit({ type: "changeTaken", model: "haiku" });
        expect(chat.shown().chat).not.toHaveProperty("effort");
        expect(readLastChat(home, root)).not.toHaveProperty("effort");
        expect(chat.shown().messages.at(-1)).toEqual({
            id: expect.any(Number) as unknown,
            from: "table",
            text: "From now on the master plays with Haiku, which takes no effort high: the app chooses its own.",
            code: "model",
            model: "Haiku",
            dropped: true,
        });

        // The marks stay in the campaign's file, for the next table's page.
        const flow = readLastChat(home, root)?.flow;
        expect(flow === undefined ? [] : readFlow(root, flow, 50).messages.filter((message) => message.from === "table")).toEqual(chat.shown().messages.filter((message) => message.from === "table"));
    });

    it("keeps the effort for a model whose efforts are not known until chosen, and leaves it, saying so, once the host says that model takes none such", async () => {
        listed = [{ id: "opus", name: "Opus 5.5", efforts: [] }, { id: "haiku", name: "Haiku", efforts: [] }];
        const chat = chatWith({ driver: (host) => (host === "claudeCode" ? { ...driver, effortsOnceChosen: true } : undefined) });
        chat.shown();
        await settle();
        expect(chat.open({ ...choice, model: "opus", effort: "high" })).toBeUndefined();
        const master = masters[0];
        master.emit({ type: "session", session: "s-1", model: "opus", efforts: ["low", "high"] });

        expect(chat.changeModel("haiku")).toBeUndefined();
        expect(master.changed).toEqual(["haiku high"]);
        master.emit({ type: "session", session: "s-1", model: "haiku", efforts: ["low"] });
        master.emit({ type: "changeTaken", model: "haiku" });
        expect(chat.shown().chat).not.toHaveProperty("effort");
        expect(chat.shown().messages.filter((message) => message.from === "table")).toHaveLength(1);
        expect(chat.shown().messages.at(-1)).toMatchObject({ from: "table", code: "model", model: "Haiku", dropped: true });
    });

    it("shows the model in play, its name and efforts, until the host takes the change or refuses it; never what the host said of the one asked meanwhile", async () => {
        listed = [{ id: "opus", name: "Opus 5.5", efforts: [] }, { id: "haiku", name: "Haiku", efforts: [] }];
        const chat = chatWith({ driver: (host) => (host === "claudeCode" ? { ...driver, effortsOnceChosen: true } : undefined) });
        chat.shown();
        await settle();
        expect(chat.open({ ...choice, model: "opus", effort: "high" })).toBeUndefined();
        const master = masters[0];
        master.emit({ type: "session", session: "s-1", model: "claude-opus-5", efforts: ["low", "high"] });
        const playing = { host: "claudeCode", model: "opus", effort: "high", runs: "claude-opus-5", efforts: ["low", "high"], state: "idle", changes: true };
        expect(chat.shown().chat).toEqual(playing);

        // Asked, then said by the host before it confirms it, as OpenCode does: the chat stays as it is.
        expect(chat.changeModel("haiku")).toBeUndefined();
        expect(chat.shown().chat).toEqual(playing);
        master.emit({ type: "session", session: "s-1", model: "claude-haiku-4", efforts: ["low"] });
        expect(chat.shown().chat).toEqual(playing);

        // Refused: still as it was.
        master.emit({ type: "changeRefused", asked: "haiku", model: "opus", effort: "high", why: "no such model" });
        expect(chat.shown().chat).toEqual(playing);

        // Taken, with what the host said of it meanwhile; the effort it does not take left.
        expect(chat.changeModel("haiku")).toBeUndefined();
        master.emit({ type: "session", session: "s-1", model: "claude-haiku-4", efforts: ["low"] });
        expect(chat.shown().chat).toEqual(playing);
        master.emit({ type: "changeTaken", model: "haiku" });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "haiku", runs: "claude-haiku-4", efforts: ["low"], state: "idle", changes: true });

        // Another model taken with nothing said of it: neither the name nor the efforts of the one before.
        expect(chat.changeModel("opus")).toBeUndefined();
        expect(chat.shown().chat).toMatchObject({ runs: "claude-haiku-4", efforts: ["low"] });
        master.emit({ type: "changeTaken", model: "opus" });
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "opus", state: "idle", changes: true });
    });

    it("keeps the host's name of the model and its efforts when the effort alone changes", async () => {
        listed = [{ id: "opus", name: "Opus 5.5", efforts: [] }];
        const chat = chatWith({ driver: (host) => (host === "claudeCode" ? { ...driver, effortsOnceChosen: true } : undefined) });
        chat.shown();
        await settle();
        expect(chat.open({ ...choice, model: "opus" })).toBeUndefined();
        masters[0].emit({ type: "session", session: "s-1", model: "claude-opus-5", efforts: ["low", "high"] });

        expect(chat.changeModel("opus", "high")).toBeUndefined();
        masters[0].emit({ type: "changeTaken", model: "opus" });
        expect(chat.shown().chat).toMatchObject({ model: "opus", effort: "high", runs: "claude-opus-5", efforts: ["low", "high"] });
    });

    it("goes back to the model the host ran when it does not take the one asked, and says so with its mark; an effort not taken is said with the model's", async () => {
        const { chat, master } = await openedKnowing();
        master.emit({ type: "session", session: "s-1", model: "claude-sonnet-5" });
        expect(chat.changeModel("opus", "high")).toBeUndefined();
        master.emit({ type: "changeRefused", asked: "opus", model: "sonnet", why: "the host did not take the model opus: no such model" });

        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", runs: "claude-sonnet-5", state: "idle", changes: true });
        expect(readLastChat(home, root)).toMatchObject({ model: "sonnet" });
        expect(readLastChat(home, root)).not.toHaveProperty("effort");
        // Only the line of the model kept: none says the master plays with the one the host did not take, on the page or in the campaign.
        const flow = readLastChat(home, root)?.flow;
        expect(chat.shown().messages.filter((message) => message.from === "table")).toHaveLength(1);
        expect(flow === undefined ? [] : readFlow(root, flow, 50).messages.map((message) => message.text).join("\n")).not.toContain("From now on");
        expect(chat.shown().messages.at(-1)).toEqual({
            id: expect.any(Number) as unknown,
            from: "table",
            text: "Claude Code did not take Opus 5.5: the master goes on with sonnet.",
            code: "model-kept",
            model: "sonnet",
            asked: "Opus 5.5",
        });
        expect(logged.at(-1)).toBe("Claude Code did not take opus: the host did not take the model opus: no such model");

        expect(chat.changeModel("opus", "high")).toBeUndefined();
        master.emit({ type: "changeRefused", asked: "opus", model: "opus", why: "the host did not take the effort high: no" });
        expect(chat.shown().chat).toMatchObject({ model: "opus" });
        expect(chat.shown().chat).not.toHaveProperty("effort");
        expect(chat.shown().messages.at(-1)).toMatchObject({ from: "table", code: "model", model: "Opus 5.5", dropped: true });
    });

    it("is refused, and never offered, where the host's driver cannot change it", () => {
        changing = false;
        const { chat } = opened();
        expect(chat.shown().chat).not.toHaveProperty("changes");
        expect(chat.changeModel("opus")).toEqual({
            error: "Claude Code cannot change its model in an open chat: disconnect it, then open the chat with another model.",
            code: "no-model-change",
            values: { host: "Claude Code" },
        });
    });
});

describe("the engine's marks of clocks and turns in the master's words (D-586)", () => {
    const clock = { page: "La marcia", name: "Le guardie arrivano", value: 2, max: 4 };
    const flowFolder = (): string => join(root, "sessions", "table-chats");

    it("resolves the marks of the master's message once it is complete, keeps them in it and in the campaign, and logs a mark that stands for nothing", () => {
        let value = 2;
        const asked: string[] = [];

        const marks = (text: string): ResolvedMarks => {
            asked.push(text);
            return text.includes("[clock") ? { marks: { clocks: [{ ...clock, value }] }, unresolved: ["[clock Nebbia]"] } : { unresolved: [] };
        };

        const kept: (string | undefined)[] = [];

        const { chat, master } = opened({
            marks,
            log: (line, inFile) => {
                logged.push(line);
                kept.push(inFile);
            },
        });
        chat.say("I run.");
        master.emit({ type: "text", block: 0, text: "The bells ring. [clock La marcia] " });
        // While the master writes, the message's marks are not resolved yet.
        expect(asked).toEqual([]);
        master.emit({ type: "text", block: 0, text: "[clock Nebbia] Run." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(asked).toEqual(["The bells ring. [clock La marcia] [clock Nebbia] Run."]);
        expect(chat.shown().messages.at(-1)).toEqual({ id: 2, from: "master", text: "The bells ring. [clock La marcia] [clock Nebbia] Run.", marks: { clocks: [clock] } });
        expect(logged).toContain("The master wrote [clock Nebbia] in the story, which stands for nothing the page can show: it shows nothing there.");
        // The mark is the master's words: the table's log is given a line without it to keep.
        expect(kept).toEqual(["The master wrote a mark in the story which stands for nothing the page can show: it shows nothing there."]);

        // An old message keeps the value of then, as the next table reads it back; one with no marks has none.
        value = 3;
        chat.say("Again.");
        master.emit({ type: "text", block: 0, text: "Nothing moves." });
        master.emit({ type: "turnEnd", reason: "done" });
        const flow = readLastChat(home, root)?.flow ?? "";
        expect(readFlow(root, flow, 50).messages.filter((message) => message.from === "master")).toEqual([
            { id: 2, from: "master", text: "The bells ring. [clock La marcia] [clock Nebbia] Run.", marks: { clocks: [clock] } },
            { id: 4, from: "master", text: "Nothing moves." },
        ]);
    });

    it("keeps the message where its marks cannot be read, and says so", () => {
        const { chat, master } = opened({
            marks: () => {
                throw new Error("campaign.yaml does not read");
            },
        });
        chat.say("I run.");
        master.emit({ type: "text", block: 0, text: "[turns] Ombra moves." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.shown().messages.at(-1)).toEqual({ id: 2, from: "master", text: "[turns] Ombra moves." });
        expect(logged).toContain("The table could not read the marks of a message of its chat: campaign.yaml does not read");
    });

    it("reads back from the flow the marks well formed, and drops those that are not, the message kept", () => {
        mkdirSync(flowFolder(), { recursive: true });
        const turns = { order: ["Ettore", "creature 1"], turn: "Ettore", round: 2 };
        const lines = [
            { id: 1, from: "master", text: "One.", marks: { clocks: [clock], turns } },
            { id: 2, from: "master", text: "Two.", marks: { turns: { order: ["Ettore"], turn: "Ettore" } } },
            { id: 3, from: "master", text: "Three.", marks: { clocks: [{ ...clock, max: 0 }] } },
            { id: 4, from: "master", text: "Four.", marks: { turns: { order: [], turn: "Ettore" } } },
            { id: 5, from: "master", text: "Five.", marks: "[clock La marcia]" },
            { id: 6, from: "master", text: "Six.", marks: {} },
            { id: 7, from: "player", text: "Seven.", marks: { turns } },
        ];
        writeFileSync(join(flowFolder(), "chat.jsonl"), lines.map((line) => `${JSON.stringify(line)}\n`).join(""));
        expect(readFlow(root, "chat.jsonl", 50).messages).toEqual([
            { id: 1, from: "master", text: "One.", marks: { clocks: [clock], turns } },
            { id: 2, from: "master", text: "Two.", marks: { turns: { order: ["Ettore"], turn: "Ettore" } } },
            { id: 3, from: "master", text: "Three." },
            { id: 4, from: "master", text: "Four." },
            { id: 5, from: "master", text: "Five." },
            { id: 6, from: "master", text: "Six." },
            { id: 7, from: "player", text: "Seven." },
        ]);
    });
});

describe("what the marks of clocks and turns stand for in the campaign (D-586)", () => {
    let folder: string;
    let context: Context;

    beforeEach(async () => {
        folder = makeTempFolder();
        context = testContext(folder);

        const rpg = async (...args: string[]): Promise<void> => {
            const result = await runCommandLine(args, context);
            expect(result.exitCode, result.output).toBe(0);
        };

        await rpg("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        inPlay(folder);
        await rpg("write", "Ennio", "--type", "character", "--set", "role=pc");
        await rpg("write", "Ossario", "--type", "place", "--add", "contains=[[Ennio]]");
        await rpg("write", "Annegato", "--type", "creature", "--set", "grit=22/22");
        await rpg("write", "Il piano di Varro", "--type", "event", "--set", "clock=1/4", "--set", "clock-name=Le guardie arrivano");
        await rpg("write", "La piena", "--type", "event", "--set", "clock=2/6");
        await rpg("write", "Il pozzo", "--type", "place", "--set", "clock=1/4", "--set", "clock-name=Acqua");
    });

    const marked = (text: string): ResolvedMarks => withFiles(new FileStore(context.systemFolders), () => storyMarks(folder, context, text));

    it("resolves a clock on the table by its event's page, whatever its spelling, and none behind the screen or of no event", () => {
        expect(marked("The bells. [Clock:  il PIANO di varro ] \[clock Il piano di Varro\] [clock La piena] [clock Il pozzo] [clock Nessuno] [Fuga 1/4]")).toEqual({
            marks: { clocks: [{ page: "il PIANO di varro", name: "Le guardie arrivano", value: 1, max: 4 }] },
            unresolved: ["[clock La piena]", "[clock Il pozzo]", "[clock Nessuno]"],
        });
        expect(marked("No marks. [roll 3cb1a2f0]")).toEqual({ unresolved: [] });
    });

    it("resolves the turns as the player's view names them, and none without an order", async () => {
        expect(marked("[turns]")).toEqual({ unresolved: ["[turns]"] });
        await runCommandLine(["scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=1"], context);
        expect(marked("[turns]")).toEqual({ unresolved: ["[turns]"] });
        await runCommandLine(["scene", "order", "--order", "Annegato 1", "--order", "Ennio"], context);
        await runCommandLine(["scene", "next"], context);
        // The names the player's view gives the turns, never the master's: a copy of a creature the character does not know by what it sees of it.
        const shown = ((await view.run({}, context)) as { openScene?: { order?: string[]; turn?: string; round?: number; }; }).openScene;
        expect(marked("Ennio moves. [turns]")).toEqual({ marks: { turns: { order: shown?.order, turn: "Ennio", round: 1 } }, unresolved: [] });
        expect(shown?.order).toHaveLength(2);
    });

    it("reads the player's view a turn of a fight keeps as the whole view gives it, of the place only who is there and where they stand (T-408)", async () => {
        const sight = (): TurnSight | undefined => withFiles(new FileStore(context.systemFolders), () => turnSight(folder, context));
        await runCommandLine(["scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=1"], context);
        await runCommandLine(["scene", "order", "--order", "Annegato 1", "--order", "Ennio"], context);
        await runCommandLine(["change", "Ennio", "hp", "--by=-2"], context);
        const whole = (await view.run({}, context)) as Extract<Awaited<ReturnType<typeof view.run>>, { kind: "overview"; }>;
        expect(sight()).toEqual({ master: whole.master, party: whole.party, place: { name: "Ossario", here: whole.place?.here }, openScene: whole.openScene });
        expect(sight()?.openScene?.turn).toBe(whole.openScene?.turn);
    });

    it("keeps who is on each level of the structure where the character stands (LVL-4)", async () => {
        const write = (name: string, ...set: string[]): ReturnType<typeof runCommandLine> => runCommandLine(["write", name, "--type", "place", ...set], context);
        await write("Torre");
        await write("Cima", "--set", "level=1", "--in", "Torre");
        await write("Base", "--set", "level=0", "--in", "Torre");
        await runCommandLine(["move", "Ennio", "--to", "Base"], context);
        const whole = (await view.run({}, context)) as Extract<Awaited<ReturnType<typeof view.run>>, { kind: "overview"; }>;
        const sight = withFiles(new FileStore(context.systemFolders), () => turnSight(folder, context));
        expect(sight?.place?.levels?.levels.map((level) => [level.name, level.party])).toContainEqual(["Base", ["Ennio"]]);
        expect(sight?.place?.levels).toEqual(whole.place?.levels);
    });

    it("reads no view before a player character", () => {
        const empty = makeTempFolder();
        expect(withFiles(new FileStore(context.systemFolders), () => turnSight(empty, testContext(empty)))).toBeUndefined();
    });
});

describe("the master's context and a new chat (D-618)", () => {
    /** Every text the campaign holds, its chats' files included. */
    const campaignText = (): string => readdirSync(root, { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => readFileSync(join(entry.parentPath, entry.name), "utf8")).join("\n");

    it("shows how full the master's context is, as the host last said it, against the limit at which the host summarizes it", () => {
        const { chat, master } = opened();
        expect(chat.shown().chat?.memory).toBeUndefined();
        const before = changes;
        master.emit({ type: "context", used: 12_345 });
        expect(chat.shown().chat?.memory).toEqual({ used: 12_345, limit: 200_000 });
        expect(changes).toBe(before + 1);
        master.emit({ type: "context", used: 150_000 });
        expect(chat.shown().chat?.memory).toEqual({ used: 150_000, limit: 200_000 });
    });

    it("sums up the chat where the player's memory says, never past the most the model holds as its host said it, for the next chat of that model (D-646)", () => {
        writeFileSync(join(root, "campaign.yaml"), "memory: long\n");
        const { chat, master } = opened();
        expect(master.options.compactAt).toBe(400_000);
        master.emit({ type: "context", used: 30_000 });
        master.emit({ type: "window", tokens: 1_000_000 });
        expect(chat.shown().chat?.memory).toEqual({ used: 30_000, limit: 400_000 });
        expect(readLastChat(home, root)?.window).toBe(1_000_000);
        expect(chat.shown().last?.window).toBe(1_000_000);

        // A model that holds less than the memory chosen: the ring fills toward what it holds, and its next chat asks no more.
        writeFileSync(join(root, "campaign.yaml"), "memory: very long\n");
        master.emit({ type: "window", tokens: 475_000 });
        expect(chat.shown().chat?.memory).toEqual({ used: 30_000, limit: 400_000 });
        chat.close();
        const next = chatWith();
        next.open(choice);
        expect(masters[1].options.compactAt).toBe(475_000);
        next.close();

        // Another model's window is not known: the memory chosen, whole.
        const other = chatWith();
        other.open({ ...choice, model: "opus" });
        expect(masters[2].options.compactAt).toBe(1_000_000);
        expect(readLastChat(home, root)?.window).toBeUndefined();

        // Unset, or a value no size has: normal.
        writeFileSync(join(root, "campaign.yaml"), "memory: huge\n");
        other.close();
        chatWith().open({ ...choice, model: "opus" });
        expect(masters[3].options.compactAt).toBe(200_000);
    });

    it("shows a session taken up as full as the host last said, even at the next table, until the host says it again; another session forgets it", () => {
        const { chat, master } = opened();
        master.emit({ type: "session", session: "session-1", model: "sonnet" });
        chat.say("Hi");
        master.emit({ type: "context", used: 90_000 });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(readLastChat(home, root)?.used).toBe(90_000);
        chat.close();

        const next = chatWith();
        next.open(choice);
        expect(next.shown().chat?.memory).toEqual({ used: 90_000, limit: 200_000 });
        masters[1].emit({ type: "session", session: "session-1", model: "sonnet" });
        expect(next.shown().chat?.memory).toEqual({ used: 90_000, limit: 200_000 });
        masters[1].emit({ type: "context", used: 95_000 });
        expect(next.shown().chat?.memory).toEqual({ used: 95_000, limit: 200_000 });
        next.close();

        const third = chatWith();
        third.open(choice);
        masters[2].emit({ type: "session", session: "session-2", model: "sonnet" });
        expect(third.shown().chat?.memory).toBeUndefined();
        expect(readLastChat(home, root)?.used).toBeUndefined();
        third.say("Hi");
        masters[2].emit({ type: "context", used: 40_000 });
        masters[2].emit({ type: "turnEnd", reason: "done" });
        expect(readLastChat(home, root)?.used).toBe(40_000);
        third.close();

        const fresh = chatWith();
        expect(fresh.open({ ...choice, fresh: true })).toBeUndefined();
        expect(fresh.shown().chat?.memory).toBeUndefined();
        expect(readLastChat(home, root)?.used).toBeUndefined();
    });

    it("renews the chat: the master's last turn writes into the campaign unseen, then a new chat opens in the same host, model and effort", () => {
        const chat = chatWith();
        expect(chat.open({ ...choice, effort: "high" })).toBeUndefined();
        const master = masters[0];
        master.emit({ type: "session", session: "s-1", model: "sonnet" });
        expect(chat.say("Hi")).toBe("sent");
        master.emit({ type: "text", block: 0, text: "Welcome to the inn." });
        master.emit({ type: "turnEnd", reason: "done" });
        master.emit({ type: "context", used: 170_000 });
        const shownBefore = chat.shown().messages;

        expect(chat.renew()).toBeUndefined();
        expect(master.sent.at(-1)).toContain("The player started a new chat");
        expect(chat.shown().chat).toMatchObject({ state: "turn", renewing: true });
        master.emit({ type: "tool", id: "t1", name: "write", kind: "rpg", state: "started" });
        master.emit({ type: "text", block: 0, text: "Notes the player never reads." });
        master.emit({ type: "tool", id: "t1", name: "write", kind: "rpg", state: "done" });
        expect(chat.shown().messages).toEqual(shownBefore);

        master.emit({ type: "turnEnd", reason: "done" });
        expect(master.closed).toBe(true);
        expect(masters).toHaveLength(2);
        expect(masters[1].options).toMatchObject({ model: "sonnet", effort: "high" });
        expect(masters[1].options.session).toBeUndefined();
        const shown = chat.shown();
        expect(shown.chat).toEqual({ host: "claudeCode", model: "sonnet", effort: "high", state: "idle" });
        expect(shown.messages).toEqual([]);
        expect(campaignText()).not.toContain("Notes the player never reads.");
        expect(campaignText()).not.toContain("The player started a new chat");
    });

    it("closes a renewed chat by what the campaign is for: in one for writing, the author's choices go into the adventure (AUT-3)", () => {
        writeFileSync(join(root, "campaign.yaml"), "name: Il pozzo\nkind: writing\n");
        const { chat, master } = opened();
        expect(chat.say("Ciao")).toBe("sent");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.renew()).toBeUndefined();
        expect(master.sent.at(-1)).toContain("The author started a new chat");
        expect(master.sent.at(-1)).toContain("every choice the author made that is not yet in its pages");
        expect(master.sent.at(-1)).not.toContain("The player started a new chat");
    });

    it("refuses to renew while the master answers, or with no chat open", () => {
        expect(chatWith().renew()?.code).toBe("no-chat");
        const { chat, master } = opened();
        expect(chat.say("Hi")).toBe("sent");
        expect(chat.renew()?.code).toBe("renew-while-answering");
        expect(master.sent).toEqual(["Hi"]);
        expect(masters).toHaveLength(1);
    });

    it("opens the new chat all the same where the last turn failed, the host ended, or the host did not take the last turn", () => {
        const failing = opened();
        expect(failing.chat.renew()).toBeUndefined();
        failing.master.emit({ type: "turnEnd", reason: "failed", why: "Too many requests." });
        expect(masters).toHaveLength(2);
        expect(failing.chat.shown().chat?.state).toBe("idle");
        expect(failing.chat.shown().messages).toEqual([]);
        expect(logged.some((line) => line.includes("Too many requests."))).toBe(true);

        const ending = opened();
        expect(ending.chat.renew()).toBeUndefined();
        ending.master.emit({ type: "ended", why: "The program ended." });
        expect(masters).toHaveLength(4);
        expect(ending.chat.shown().chat?.state).toBe("idle");

        const busy = opened();
        busy.master.refuses = true;
        expect(busy.chat.renew()).toBeUndefined();
        expect(busy.master.closed).toBe(true);
        expect(masters).toHaveLength(6);
        expect(busy.chat.shown().chat).toMatchObject({ state: "idle" });
        expect(busy.chat.shown().chat?.renewing).toBeUndefined();
    });

    it("keeps no roll and no question of the master's last turn, which the page never shows, and says the turn is unseen", () => {
        const roll = { id: "r9", at: "2026-11-25T10:00:00.000Z", by: "player" as const, who: "Ettore", notation: "1d20", total: 12, text: "1d20 = 12", dice: [] };
        const { chat } = opened();
        expect(chat.unseen()).toBe(false);
        expect(chat.renew()).toBeUndefined();
        expect(chat.unseen()).toBe(true);
        const before = changes;
        chat.rolled("Ettore: 1d20 = 12, the roll of the closing turn", roll);
        chat.askBegins({ id: "q9", text: "Which door, in the closing turn?", options: ["Left", "Right"] }, () => undefined);
        expect(chat.shown().messages).toEqual([]);
        expect(chat.shown().chat?.answers).toBeUndefined();
        expect(changes).toBe(before);

        masters[0].emit({ type: "turnEnd", reason: "done" });
        expect(chat.unseen()).toBe(false);
        expect(campaignText()).not.toContain("closing turn");
    });

    it("tells the page why the new chat did not open, and never takes the old chat up again", async () => {
        const { chat, master } = opened();
        master.emit({ type: "session", session: "s-1", model: "sonnet" });
        expect(chat.renew()).toBeUndefined();
        found = false;
        master.emit({ type: "turnEnd", reason: "done" });
        expect(master.closed).toBe(true);
        expect(masters).toHaveLength(1);
        const shown = chat.shown();
        expect(shown.chat).toBeUndefined();
        expect(shown.messages).toEqual([
            { id: 1, from: "table", text: "Claude Code is not on this computer: install it, then try again.", code: "app-missing", values: { host: "Claude Code" } },
        ]);
        expect(logged.some((line) => line.startsWith("The table could not open the new chat"))).toBe(true);
        expect(readLastChat(home, root)).toMatchObject({ session: "s-1", closed: true });

        found = true;
        await listen(chatWith());
        expect(masters).toHaveLength(1);
    });

    it("renews nothing where the player stops the last turn: the chat stays open, between two turns; a failed one renews", () => {
        const { chat, master } = opened();
        expect(chat.renew()).toBeUndefined();
        chat.stop();
        expect(master.interrupted).toBe(1);
        master.emit({ type: "turnEnd", reason: "interrupted" });
        expect(masters).toHaveLength(1);
        expect(master.closed).toBe(false);
        expect(chat.shown().chat).toEqual({ host: "claudeCode", model: "sonnet", state: "idle" });
        expect(chat.shown().messages).toEqual([]);
        expect(chat.unseen()).toBe(false);
        expect(chat.say("Hi")).toBe("sent");
        expect(master.sent.at(-1)).toBe("Hi");
    });
});

describe("a new chat while another model is asked (D-618)", () => {
    const flowText = (): string => {
        const flow = readLastChat(home, root)?.flow;
        return flow === undefined ? "" : readFlow(root, flow, 50).messages.map((message) => message.text).join("\n");
    };

    beforeEach(() => {
        changing = true;
        listed = [{ id: "opus", name: "Opus 5.5", efforts: ["low", "high"] }, { id: "sonnet", name: "Sonnet", efforts: ["low", "high"] }];
    });

    it("opens the new chat with the model asked, which the host had not taken yet", async () => {
        const { chat, master } = await openedKnowing();
        chat.say("Hello");
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.changeModel("opus", "high")).toBeUndefined();
        expect(chat.renew()).toBeUndefined();
        master.emit({ type: "turnEnd", reason: "done" });
        expect(masters[1].options).toMatchObject({ model: "opus", effort: "high" });
        expect(chat.shown().chat).toMatchObject({ model: "opus", effort: "high", state: "idle" });
    });

    it("writes nothing of a change the host takes in the last turn into the old chat's file", async () => {
        const { chat, master } = await openedKnowing();
        chat.say("Hello");
        master.emit({ type: "text", block: 0, text: "Welcome." });
        master.emit({ type: "turnEnd", reason: "done" });
        const oldFlow = readLastChat(home, root)?.flow;
        expect(chat.changeModel("opus", "high")).toBeUndefined();
        expect(chat.renew()).toBeUndefined();
        master.emit({ type: "changeTaken", model: "opus" });
        expect(chat.shown().messages.map((message) => message.from)).toEqual(["player", "master"]);
        master.emit({ type: "turnEnd", reason: "done" });
        expect(masters[1].options).toMatchObject({ model: "opus", effort: "high" });
        expect(oldFlow === undefined ? "" : readFlow(root, oldFlow, 50).messages.map((message) => message.text).join("\n")).not.toContain("From now on");
        expect(flowText()).not.toContain("From now on");
    });

    it("writes the change taken in the last turn into the chat's file where the player stops that turn and the chat stays", async () => {
        const { chat, master } = await openedKnowing();
        chat.say("Hello");
        master.emit({ type: "text", block: 0, text: "Welcome." });
        master.emit({ type: "turnEnd", reason: "done" });
        expect(chat.changeModel("opus", "high")).toBeUndefined();
        expect(chat.renew()).toBeUndefined();
        master.emit({ type: "changeTaken", model: "opus" });
        chat.stop();
        master.emit({ type: "turnEnd", reason: "interrupted" });
        expect(masters).toHaveLength(1);
        expect(chat.shown().chat).toMatchObject({ model: "opus", effort: "high", state: "idle" });
        expect(chat.shown().messages.map((message) => message.from)).toEqual(["player", "master", "table"]);
        expect(flowText()).toContain("From now on");
    });
});
