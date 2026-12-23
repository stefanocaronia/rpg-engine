// The dashboard's chat after the game went back to a save (SAV-5, D-361, T-512): the chat that lived what is gone gives way by itself to a new one, without
// the last turn of a renewed chat, confirmed by the table and begun from the save; the master is told so, never to ask the player for a new chat.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { readdirSync, utimesSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { newChatBegun, wentBackTo } from "../src/commands/shared/campaign/saves.ts";
import type { Context, Player } from "../src/core/context.ts";
import type { HostId } from "../src/core/hosts.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { withFiles } from "../src/core/store.ts";
import type { MasterChat, MasterDriver, MasterEvent, MasterOptions } from "../src/master/index.ts";
import { type Dashboard, showPage, startDashboard } from "../src/server/dashboard/index.ts";
import { createMcpServer } from "../src/server/mcp/server.ts";
import { type TableChat, tableChat, type TableChatOptions } from "../src/server/table/chat/index.ts";
import { writeLastChat } from "../src/server/table/last-chat.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

/** A host the test drives: what it was sent and whether it was closed, and the events it tells. */
interface FakeMaster extends MasterChat
{
    options: MasterOptions;
    sent: string[];
    closed: boolean;
    emit(event: MasterEvent): void;
}

function fakeMaster(options: MasterOptions): FakeMaster
{
    let listener: ((event: MasterEvent) => void) | undefined;
    const fake: FakeMaster = {
        options,
        sent: [],
        closed: false,
        send: (text) => {
            fake.sent.push(text);
            return true;
        },
        onEvent: (given) => (listener = given),
        interrupt: () => undefined,
        close: () => {
            fake.closed = true;
        },
        emit: (event) => listener?.(event),
    };
    return fake;
}

const driver: MasterDriver = {
    open: () => {
        throw new Error("The test opens through its own open.");
    },
    missing: () => undefined,
    program: () => ({ command: "claude-program", args: [] }),
    environment: (environment) => environment,
    models: () => Promise.resolve([]),
    model: "sonnet",
    efforts: ["low", "high"],
};

const choice = { host: "claudeCode" as HostId, model: "sonnet", effort: "high" };

describe("the table's chat after the game went back (T-512)", () => {
    let root: string;
    let home: string;
    let masters: FakeMaster[];
    let elsewhere: boolean;
    // The campaign's mark of a load not confirmed yet, and how many times the table confirmed a new chat.
    let mark: string | undefined;
    let begun: number;

    beforeEach(() => {
        root = makeTempFolder();
        home = makeTempFolder();
        masters = [];
        elsewhere = false;
        mark = undefined;
        begun = 0;
    });

    afterEach(() => {
        removeFolder(root);
        removeFolder(home);
    });

    function chatWith(overrides: Partial<TableChatOptions> = {}): TableChat
    {
        return tableChat({
            root,
            home,
            environment: {},
            platform: "linux",
            userHome: "/home/player",
            open: (_host, options) => {
                const master = fakeMaster(options);
                masters.push(master);
                return master;
            },
            driver: () => driver,
            npmProgram: () => undefined,
            elsewhere: () => elsewhere,
            changed: () => undefined,
            idle: () => undefined,
            newToken: () => `token-${masters.length + 1}`,
            wentBackTo: () => mark,
            newChatBegun: () => {
                mark = undefined;
                begun += 1;
            },
            ...overrides,
        });
    }

    /** A chat open after one turn of the player's, its master's words shown. */
    function played(): TableChat
    {
        const chat = chatWith();
        expect(chat.open(choice)).toBeUndefined();
        masters[0].emit({ type: "session", session: "old-session", model: "sonnet" });
        expect(chat.say("I climb the wall.")).toBe("sent");
        masters[0].emit({ type: "text", block: 0, text: "The rope snaps." });
        masters[0].emit({ type: "turnEnd", reason: "done" });
        return chat;
    }

    /** The new chat's first turn is the table's own: it tells the master the save and never shows on the page. */
    function begunFrom(chat: TableChat, master: FakeMaster, save: string): void
    {
        expect(master.options).toMatchObject({ model: "sonnet", effort: "high" });
        expect(master.options.session).toBeUndefined();
        expect(master.sent).toHaveLength(1);
        expect(master.sent[0]).toContain(`The game went back to save ${save}, and this chat began after it`);
        expect(master.sent[0]).toMatch(/<!-- unseen -->$/);
        const shown = chat.shown();
        expect(shown.chat).toMatchObject({ host: "claudeCode", model: "sonnet", effort: "high", state: "turn" });
        expect(shown.messages).toEqual([expect.objectContaining({ from: "table", code: "went-back", values: { save } })]);
    }

    it("gives way as the turn in which the master went back ends: no last turn, a new chat in the same host, model and effort, confirmed and begun from the save", () => {
        const chat = played();
        expect(chat.say("[OOC: go back to the last save]")).toBe("sent");
        mark = "3 - day 2, 06.10 - Al guado";
        expect(chat.wentBack?.(mark)).toBe(true);
        // While the turn runs nothing changes: the master ends it with its line out of the game.
        expect(masters).toHaveLength(1);
        masters[0].emit({ type: "text", block: 0, text: "[OOC: back to the ford, in a new chat.]" });
        masters[0].emit({ type: "turnEnd", reason: "done" });

        expect(masters[0].closed).toBe(true);
        expect(masters[0].sent.join("\n")).not.toContain("The player started a new chat");
        expect(masters).toHaveLength(2);
        expect(begun).toBe(1);
        begunFrom(chat, masters[1], "3 - day 2, 06.10 - Al guado");
        // The new chat's first turn ends as any other: it stays.
        masters[1].emit({ type: "text", block: 0, text: "Dawn at the ford." });
        masters[1].emit({ type: "turnEnd", reason: "done" });
        expect(masters).toHaveLength(2);
        expect(chat.shown().messages.map((message) => message.from)).toEqual(["table", "master"]);
    });

    it("gives way at once where the player went back from the page between two turns, and even where the master confirmed the chat itself", () => {
        const chat = played();
        expect(chat.wentBack?.("2 - Alla locanda")).toBe(true);
        expect(masters[0].closed).toBe(true);
        expect(masters).toHaveLength(2);
        begunFrom(chat, masters[1], "2 - Alla locanda");

        // A master that calls save new chat in the turn it went back in leaves no mark: the chat gives way all the same.
        masters[1].emit({ type: "turnEnd", reason: "done" });
        expect(chat.say("Again.")).toBe("sent");
        expect(chat.wentBack?.("1 - Uno")).toBe(true);
        masters[1].emit({ type: "turnEnd", reason: "done" });
        expect(masters).toHaveLength(3);
        begunFrom(chat, masters[2], "1 - Uno");
    });

    it("gives way where the game went back elsewhere during the turn, as the campaign's mark says, and opens nothing where it did not", () => {
        const chat = played();
        expect(masters).toHaveLength(1);
        expect(chat.say("Go on.")).toBe("sent");
        mark = "1 - Uno";
        masters[0].emit({ type: "turnEnd", reason: "done" });
        expect(masters).toHaveLength(2);
        begunFrom(chat, masters[1], "1 - Uno");
    });

    it("opens a new chat begun from the save where the game went back while none was open, the campaign's last one not taken up", () => {
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "old-session" });
        mark = "1 - Uno";
        const chat = chatWith();
        expect(chat.wentBack?.("1 - Uno")).toBe(true);
        expect(masters).toHaveLength(0);
        expect(chat.open({ host: "claudeCode", model: "sonnet" })).toBeUndefined();
        expect(masters[0].options.session).toBeUndefined();
        expect(begun).toBe(1);
        expect(masters[0].sent[0]).toContain("The game went back to save 1 - Uno, and this chat began after it");

        // With no mark, the last chat is taken up, and nothing is sent.
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", session: "kept-session" });
        const again = chatWith();
        expect(again.open({ host: "claudeCode", model: "sonnet" })).toBeUndefined();
        expect(masters[1].options.session).toBe("kept-session");
        expect(masters[1].sent).toEqual([]);
    });

    it("gives way after a turn the master ended without a word after a tool it was refused, never asking it to go on", () => {
        const chat = played();
        expect(chat.say("Back, please.")).toBe("sent");
        expect(chat.wentBack?.("1 - Uno")).toBe(true);
        masters[0].emit({ type: "permission", name: "Bash", kind: "shell", allowed: false });
        masters[0].emit({ type: "turnEnd", reason: "done" });
        expect(masters[0].sent.join("\n")).not.toContain("The table refused Bash");
        expect(masters).toHaveLength(2);
        begunFrom(chat, masters[1], "1 - Uno");
    });

    it("opens the chat a renewal brings begun from the save where the game went back during the last turn", () => {
        const chat = played();
        expect(chat.renew()).toBeUndefined();
        mark = "1 - Uno";
        expect(chat.wentBack?.("1 - Uno")).toBe(true);
        masters[0].emit({ type: "turnEnd", reason: "done" });
        expect(masters).toHaveLength(2);
        begunFrom(chat, masters[1], "1 - Uno");
    });

    it("opens the chat all the same where the campaign's mark cannot be read or taken away, and logs why", () => {
        const logged: string[] = [];
        const locked = chatWith({ wentBackTo: () => "1 - Uno", newChatBegun: () => fail("locked"), log: (line) => logged.push(line) });
        expect(locked.open(choice)).toBeUndefined();
        expect(masters[0].sent[0]).toContain("The game went back to save 1 - Uno");
        expect(logged).toEqual([expect.stringMatching(/^The table could not confirm the new chat after going back: locked/)]);

        const unread = chatWith({ wentBackTo: () => fail("unreadable"), log: (line) => logged.push(line) });
        expect(unread.open(choice)).toBeUndefined();
        expect(masters[1].sent).toEqual([]);
        expect(logged.at(-1)).toMatch(/^The table could not read whether the game went back: unreadable/);
    });

    it("says since when the session goes on in a chat that took another's place, gone back or renewed; none in a chat that began by itself", () => {
        let time = 1_000;
        const chat = chatWith({ now: () => time });
        expect(chat.goesOnSince?.()).toBeUndefined();
        expect(chat.open(choice)).toBeUndefined();
        expect(chat.goesOnSince?.()).toBeUndefined();
        time = 5_000;
        expect(chat.wentBack?.("1 - Uno")).toBe(true);
        expect(chat.goesOnSince?.()).toBe(1_000);
        masters[1].emit({ type: "turnEnd", reason: "done" });
        time = 9_000;
        expect(chat.renew()).toBeUndefined();
        masters[1].emit({ type: "turnEnd", reason: "done" });
        expect(masters).toHaveLength(3);
        expect(chat.goesOnSince?.()).toBe(1_000);
        chat.close();
        expect(chat.open(choice)).toBeUndefined();
        expect(chat.goesOnSince?.()).toBeUndefined();
    });

    it("leaves a chat opened by hand to the player: the table sees to nothing", () => {
        const chat = chatWith();
        elsewhere = true;
        expect(chat.wentBack?.("1 - Uno")).toBe(false);
        expect(masters).toHaveLength(0);
    });
});

describe("going back at the dashboard's chat, by the master's call and from the page (T-512)", () => {
    let folder: string;
    let context: Context;

    beforeEach(async () => {
        folder = makeTempFolder();
        context = testContext(folder);
        const made = await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
        expect(made.exitCode, made.output).toBe(0);
        inPlay(folder);
        await ok(context, "config", "saves", "free");
        await ok(context, "write", "Kira", "--type", "character", "--set", "role=pc");
        await ok(context, "save", "make");
    });

    afterEach(() => removeFolder(folder));

    it("tells the master the dashboard's chat opens the new one itself, naming no command; elsewhere, to ask the player for one", async () => {
        const page: Player = { choose: () => Promise.resolve("absent"), wentBack: () => true };
        const atTable = await ok({ ...context, page }, "save", "load", "1");
        expect(atTable).toContain("The dashboard's chat opens a new chat by itself when this turn ends, and the game goes on there from that save");
        expect(atTable).not.toContain("/clear");
        expect(await ok({ ...context, page }, "save", "reset")).toContain("The dashboard's chat opens a new chat by itself");

        // A page that opens no chat itself, as a host's own chat's dashboard: the player is asked for a new chat.
        expect(await ok({ ...context, page: { ...page, wentBack: () => false } }, "save", "load", "1")).toContain("/clear in Claude Code");
    });

    it("refuses the master's next calls in the turn it went back in with the same words, never naming /clear, until the table confirms the new chat", async () => {
        const page: Player = { choose: () => Promise.resolve("absent"), wentBack: () => true };
        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...context, files: session, page }, { RPG_TABLE_MASTER: "token-1" }).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);
        const tool = async (name: string, args: Record<string, unknown>): Promise<string> => ((await host.callTool({ name, arguments: args })).content as { text: string; }[])[0].text;

        try {
            await tool("instructions", {});
            expect(await tool("save", { action: "load", save: "1" })).toContain("The dashboard's chat opens a new chat by itself");
            const refused = await tool("status", {});
            expect(refused).toMatch(/^The game went back to save 1 - .*The dashboard's chat opens a new chat by itself when this turn ends/);
            expect(refused).not.toContain("/clear");
            expect(await tool("instructions", {})).not.toContain("/clear");
            withFiles(session, () => newChatBegun(folder));
            expect(await tool("status", {})).not.toContain("The game went back");
        } finally {
            await host.close();
            session.close();
        }
    });

    it("goes on with the session under way in the chat that took another's place, no session opened twice, unless the save is from before it or an hour went by", async () => {
        const start = context.now().getTime();
        const minutes = (count: number): number => start + count * 60_000;
        const save = join(folder, ".saves", readdirSync(join(folder, ".saves")).find((file) => file.startsWith("001")) ?? "");
        const chatStatus = (since: number | undefined, at: number): Promise<string> => ok({ ...context, now: () => new Date(at), told: new Set(), page: { choose: () => Promise.resolve("absent"), goesOnSince: () => since } }, "status");
        const opens = "Before this session opens";
        const goesOn = "The session under way goes on in this chat";

        // A chat that began by itself opens a session; one renewed, minutes after the last move, goes on with it.
        expect(await chatStatus(undefined, minutes(5))).toContain(opens);
        const renewed = await chatStatus(minutes(-30), minutes(5));
        expect(renewed).toContain(goesOn);
        expect(renewed).not.toContain(opens);
        expect(renewed).not.toContain("No threat is in motion yet");
        expect(await chatStatus(minutes(-30), minutes(61))).toContain(opens);

        // Gone back to a save made in the session, it goes on; to one from before it, its opening is undone and comes again.
        utimesSync(save, new Date(minutes(-10)), new Date(minutes(-10)));
        await ok(context, "save", "load", "1");
        expect(await chatStatus(minutes(-30), minutes(5))).toContain(goesOn);
        const before = await chatStatus(minutes(-5), minutes(5));
        expect(before).toContain(opens);
        expect(before).not.toContain(goesOn);
    });

    it("gives way at once as the player goes back on the page between two turns, and the master hears of it in the new chat, asked for nothing", async () => {
        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const masters: FakeMaster[] = [];
        let dashboard: Dashboard | undefined;
        const master = tableChat({
            root: folder,
            home: makeTempFolder(),
            environment: {},
            platform: process.platform,
            userHome: makeTempFolder(),
            open: (_host, options) => {
                const fake = fakeMaster(options);
                masters.push(fake);
                return fake;
            },
            driver: () => driver,
            elsewhere: () => false,
            changed: () => dashboard?.chatChanged(),
            idle: () => dashboard?.deliver(),
            newToken: () => `token-${masters.length + 1}`,
            wentBackTo: () => withFiles(session, () => wentBackTo(folder)),
            newChatBegun: () => withFiles(session, () => newChatBegun(folder)),
        });
        const served = { ...context, files: session };
        dashboard = await startDashboard(served, session, { ports: [0], master });

        if (dashboard === undefined) {
            throw new Error("The dashboard with a master did not start.");
        }

        showPage(served, dashboard);
        const port = Number(new URL(dashboard.url).port);

        try {
            expect(master.open(choice)).toBeUndefined();
            expect(master.say("I fall.")).toBe("sent");
            // While the master answers the page goes back nowhere, as no new chat starts then: the turn would go on in the game loaded.
            expect(await post(port, "/api/saves", { action: "load", save: 1 })).toEqual({
                status: 409,
                body: { error: "The master is answering: go back to a save once they have finished.", code: "go-back-answering" },
            });
            expect(withFiles(session, () => wentBackTo(folder))).toBeUndefined();
            expect(masters[0].closed).toBe(false);
            masters[0].emit({ type: "turnEnd", reason: "done" });

            expect((await post(port, "/api/saves", { action: "load", save: 1 })).status).toBe(202);
            expect(masters[0].closed).toBe(true);
            expect(masters).toHaveLength(2);
            expect(masters[1].sent[0]).toContain("The game went back to save 1 - ");
            // Confirmed by the table: the Saves page asks the player for no new chat, and the master's calls are not refused.
            expect(withFiles(session, () => wentBackTo(folder))).toBeUndefined();
            const news = dashboard.news().lines.join("\n");
            expect(news).toContain("The player went back on the dashboard to save 1 - ");
            expect(news).toContain("This chat began after it, as the dashboard's chat opened it");
            expect(news).not.toContain("/clear");
        } finally {
            await dashboard.close();
            session.close();
        }
    });
});

function fail(why: string): never
{
    throw new Error(why);
}

async function ok(context: Context, ...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

/** A write as the page sends one: its status and answer. */
function post(port: number, path: string, body: unknown): Promise<{ status: number; body: unknown; }>
{
    return new Promise((done, fail) => {
        request({ host: "127.0.0.1", port, path, method: "POST", headers: { "origin": `http://127.0.0.1:${port}`, "content-type": "application/json" } }, (response) => {
            let text = "";
            response.setEncoding("utf8");
            response.on("data", (chunk: string) => (text += chunk));
            response.on("end", () => done({ status: response.statusCode ?? 0, body: JSON.parse(text || "{}") as unknown }));
        }).on("error", fail).end(JSON.stringify(body));
    });
}
