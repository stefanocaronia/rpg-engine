// The campaign's past chats in the Journal (D-652): the table's files and the apps' copies, the newest first, a chat the table opened in an app listed once.
import { mkdirSync, readdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { chatText, keepChats } from "../src/chats/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { checkPrompt, lackPrompt } from "../src/dashboard/adventure/gaps.ts";
import { bellLine } from "../src/server/bell/listener.ts";
import { startDashboard } from "../src/server/dashboard/index.ts";
import { pastChat, pastChats } from "../src/server/dashboard/past-chats.ts";
import { markedUnseen, turnEnded, writeFlow } from "../src/server/flow/index.ts";
import { makeTempFolder, removeMadeFolders, testContext } from "./support.ts";

afterEach(removeMadeFolders);

const opening = "*[OOC: Riprendo il filo.]*\n\nLa pioggia batte sulle imposte della **locanda**.";

function campaign(): string
{
    const root = makeTempFolder();
    mkdirSync(join(root, "sessions"), { recursive: true });
    return root;
}

/** A chat an app keeps, copied into the campaign as rpg copies it. */
function kept(root: string, host: string, id: string, messages: [who: "player" | "master", at: string, text: string][]): void
{
    const chat = { host, id, messages: messages.map(([who, at, text]) => ({ who, at, text })) };
    writeFileSync(join(root, "sessions", `${messages[0]?.[1].slice(0, 10)} ${host} ${id.slice(-8)}.md`), chatText(chat, []));
}

describe("pastChats", () => {
    it("lists the table's chats and the apps' copies, the newest first, with where each was played and the first words of its story", () => {
        const root = campaign();
        writeFlow(root, "2026-12-08 20-15-02.jsonl", [{ id: 1, from: "master", text: opening }, turnEnded], Date.parse("2026-12-08T20:15:05Z"));
        kept(root, "codex", "019a7f00-0000-7000-8000-00005e6f7a8b", [["player", "2026-11-19T18:00:00Z", "[OOC: let's begin]"], ["master", "2026-11-19T18:00:50Z", "Il carro si ferma."]]);
        kept(root, "claude-code", "aaaabbbb-cccc-dddd-eeee-ffff1a2b3c4d", [["master", "2026-11-27T19:02:40Z", "Il Guado dorme."]]);

        expect(pastChats(root)).toEqual([
            { key: "table:2026-12-08 20-15-02", at: "2026-12-08T20:15:02.000Z", table: true, opening: "La pioggia batte sulle imposte della locanda." },
            { key: "claude-code:aaaabbbb-cccc-dddd-eeee-ffff1a2b3c4d", at: "2026-11-27T19:02:40Z", app: "Claude Code", opening: "Il Guado dorme." },
            { key: "codex:019a7f00-0000-7000-8000-00005e6f7a8b", at: "2026-11-19T18:00:00Z", app: "Codex", opening: "Il carro si ferma." },
        ]);
    });

    it("lists once a chat the table opened in an app, as the table's, in that app; an app's chat with more than the table's file stays", () => {
        const root = campaign();
        writeFlow(root, "2026-12-09 09-30-00.jsonl", [{ id: 1, from: "master", text: opening }, { id: 2, from: "player", text: "Entro." }, { id: 3, from: "master", text: "Il fuoco crepita." }], 0);
        kept(root, "claude-code", "11112222-3333-4444-5555-66669f8e7d6c", [
            ["player", "2026-12-09T09:30:01Z", "[OOC: cominciamo]"],
            ["master", "2026-12-09T09:30:20Z", opening.replace("\n\n", "\n\n\n")],
            ["master", "2026-12-09T09:31:30Z", "Il fuoco crepita."],
        ]);
        kept(root, "claude-code", "99998888-3333-4444-5555-666600000001", [["master", "2026-12-09T11:00:00Z", opening], ["master", "2026-12-09T11:05:00Z", "Poi, da solo, nel terminale."]]);

        const chats = pastChats(root);
        expect(chats.map((chat) => [chat.key, chat.app, chat.table])).toEqual([
            ["claude-code:99998888-3333-4444-5555-666600000001", "Claude Code", undefined],
            ["table:2026-12-09 09-30-00", "Claude Code", true],
        ]);
    });

    it("lists once a chat the table held in an app whose copy says it otherwise: by the app's session the table wrote, or before it by the same first words", () => {
        const root = campaign();
        const asked = { id: 2, from: "asked" as const, text: "Come preferisci lavorare?", options: ["A", "B"], state: "answered" as const, answer: "A" };
        // The table wrote the app's session: the copy is the same chat, whatever its words.
        writeFlow(root, "2026-12-06 20-47-23.jsonl", [{ id: 1, from: "player", text: "[OOC: cominciamo]" }, asked, { session: "a8456319-0bf6-4431-929a-b642071f0553" }], Date.parse("2026-12-06T20:47:24Z"));
        kept(root, "antigravity", "a8456319-0bf6-4431-929a-b642071f0553", [["player", "2026-12-06T20:47:24Z", "[OOC: cominciamo]"], ["master", "2026-12-06T20:47:39Z", "Come preferisci lavorare?\n\n- A\n- B"]]);
        // Before it did, as the copies already made: the player's same first words, within two minutes.
        writeFlow(root, "2026-12-07 21-10-00.jsonl", [{ id: 1, from: "player", text: "[OOC: cominciamo]" }, asked], Date.parse("2026-12-07T21:10:01Z"));
        kept(root, "antigravity", "0c0d0e0f-1111-2222-3333-444455556666", [["player", "2026-12-07T21:10:01Z", "[OOC:  cominciamo]"], ["master", "2026-12-07T21:10:30Z", "Come preferisci lavorare? A o B?"]]);
        // The same words an hour later are another chat.
        kept(root, "claude-code", "99998888-3333-4444-5555-666600000001", [["player", "2026-12-07T22:10:00Z", "[OOC: cominciamo]"], ["master", "2026-12-07T22:10:30Z", "Riprendiamo."]]);

        expect(pastChats(root).map((chat) => [chat.key, chat.app])).toEqual([
            ["claude-code:99998888-3333-4444-5555-666600000001", "Claude Code"],
            ["table:2026-12-07 21-10-00", "Antigravity"],
            ["table:2026-12-06 20-47-23", "Antigravity"],
        ]);
        // The copy stays in the campaign, should the table's file be lost.
        expect(pastChat(root, "antigravity:a8456319-0bf6-4431-929a-b642071f0553")).toBeUndefined();
        expect(readdirSync(join(root, "sessions")).filter((name) => name.includes("antigravity"))).toHaveLength(2);
    });

    it("leaves out a chat with no words of the player's nor the master's", () => {
        const root = campaign();
        writeFlow(root, "2026-12-09 10-00-00.jsonl", [{ id: 1, from: "table", text: "The master could not start." }], 0);
        expect(pastChats(root)).toEqual([]);
    });
});

describe("pastChat", () => {
    it("gives a chat's messages as the chat showed them: the table's whole, with its rolls and questions; an app's as the player's and the master's words", () => {
        const root = campaign();
        const roll = { id: "aa11bb22", at: "2026-12-08T20:21:00.000Z", by: "player" as const, notation: "1d20", total: 14, text: "1d20 = 14", dice: [{ sides: 20, value: 14 }] };
        writeFlow(root, "2026-12-08 20-15-02.jsonl", [
            { id: 1, from: "master", text: opening },
            { id: 2, from: "asked", text: "Tira.", options: ["1d20"], state: "answered", answer: "1d20" },
            { id: 3, from: "roll", text: "1d20 = 14", roll },
        ], 0);
        kept(root, "codex", "019a7f00-0000-7000-8000-00005e6f7a8b", [["player", "2026-11-19T18:00:00Z", "Ciao."], ["master", "2026-11-19T18:00:50Z", "Il carro si ferma."]]);

        expect(pastChat(root, "table:2026-12-08 20-15-02")?.map((message) => message.from)).toEqual(["master", "asked", "roll"]);
        expect(pastChat(root, "codex:019a7f00-0000-7000-8000-00005e6f7a8b")).toEqual([{ id: 1, from: "player", text: "Ciao." }, { id: 2, from: "master", text: "Il carro si ferma." }]);
        expect(pastChat(root, "../campaign.yaml")).toBeUndefined();
    });

    it("leaves out of an app's copy, in every app, the words the page sent unseen, the table's line in their place where the chat had one", () => {
        const root = campaign();
        const picture = "The player asks you, from their dashboard, for a new picture of Rossetto nero. Make it as this campaign makes its pictures (pictures-by in config) and set it "
            + "with image. Write nothing in the chat when it is set or being made: the dashboard says it.";
        const hidden: [who: "player" | "master", at: string, text: string][] = [
            ["player", "2026-12-09T15:00:00Z", "Entro nella chiusa."],
            ["master", "2026-12-09T15:00:20Z", "L'acqua è nera."],
            ["player", "2026-12-09T15:58:11Z", picture],
            ["master", "2026-12-09T15:58:16Z", "*[OOC: Il rossetto arriva tra un attimo.]*"],
            ["player", "2026-12-09T16:10:00Z", markedUnseen(picture.replace("Rossetto nero", "Sorella Ilde"), { code: "picture-asked", values: { page: "Sorella Ilde" } })],
            ["player", "2026-12-09T16:20:00Z", markedUnseen(checkPrompt("Cantina"), { code: "check-asked", values: { page: "Cantina" } })],
            ["player", "2026-12-09T16:30:00Z", markedUnseen("[OOC: let's begin]")],
            ["player", "2026-12-09T16:40:00Z", bellLine],
            ["player", "2026-12-09T16:41:00Z", `Stop hook feedback:\n${bellLine}`],
            ["player", "2026-12-09T16:50:00Z", lackPrompt([{ code: "place-no-text", page: "Cantina", text: "Cantina has no text" }])],
            ["master", "2026-12-09T17:00:00Z", "Fatto."],
        ];
        const hosts = { "claude-code": "aaaabbbb-cccc-dddd-eeee-ffff1a2b3c4d", codex: "019a7f00-0000-7000-8000-00005e6f7a8b", antigravity: "0c0d0e0f-1111-2222-3333-444455556666", opencode: "ses_4b2c9d8e7f6a5b4c3d2e1f0a" };

        for (const [host, id] of Object.entries(hosts)) {
            kept(root, host, id, hidden);
            expect(pastChat(root, `${host}:${id}`)?.map((message) => [message.id, message.from, message.from === "table" ? message.code : message.text])).toEqual([
                [1, "player", "Entro nella chiusa."],
                [2, "master", "L'acqua è nera."],
                [3, "table", "picture-asked"],
                [4, "master", "*[OOC: Il rossetto arriva tra un attimo.]*"],
                [5, "table", "picture-asked"],
                [6, "table", "check-asked"],
                [7, "table", "lack-asked"],
                [8, "master", "Fatto."],
            ]);
        }

        expect(pastChat(root, "codex:019a7f00-0000-7000-8000-00005e6f7a8b")?.filter((message) => message.from === "table").map((message) => message.from === "table" && message.values)).toEqual([
            { page: "Rossetto nero" },
            { page: "Sorella Ilde" },
            { page: "Cantina" },
            undefined,
        ]);
    });

    it("keeps the table's line of marked unseen words through the copy Claude Code's and Codex's chats make, whose readers drop words that begin with a tag", () => {
        const folder = makeTempFolder();
        const root = join(folder, "Guadoscuro");
        mkdirSync(join(root, "sessions"), { recursive: true });
        const folders = { claudeCode: join(folder, "claude", "projects"), codex: join(folder, "codex", "sessions"), antigravity: [join(folder, "agy")], openCode: join(folder, "opencode.db") };
        const asked = markedUnseen("The player asks you, from their dashboard, for a new picture of Sorella Ilde.", { code: "picture-asked", values: { page: "Sorella Ilde" } });
        const claude = (type: "user" | "assistant", at: string, content: unknown): unknown => ({ type, timestamp: at, isSidechain: false, message: { role: type, content } });
        const codex = (at: string, role: string, text: string): unknown => ({
            timestamp: at,
            type: "response_item",
            payload: { type: "message", role, content: [{ type: role === "assistant" ? "output_text" : "input_text", text }] },
        });

        const lines = (path: string, written: unknown[]): void => {
            mkdirSync(join(path, ".."), { recursive: true });
            writeFileSync(path, written.map((line) => `${JSON.stringify(line)}\n`).join(""));
        };

        lines(join(folders.claudeCode, root.replace(/[^a-zA-Z0-9]/g, "-"), "6c8687ce-e1e1-43fe-98ba-42527dfe1e5a.jsonl"), [
            claude("user", "2026-12-05T21:00:00.000Z", "Busso alla porta."),
            claude("assistant", "2026-12-05T21:00:30.000Z", [{ type: "text", text: "Ti apre Sorella Ilde." }]),
            claude("user", "2026-12-05T21:02:00.000Z", asked),
            claude("assistant", "2026-12-05T21:02:20.000Z", [{ type: "text", text: "*[OOC: Arriva tra un attimo.]*" }]),
        ]);
        lines(join(folders.codex, "2026", "12", "05", "rollout-2026-12-05T21-00-00-019a7f00-0000-7000-8000-00005e6f7a8b.jsonl"), [
            { timestamp: "2026-12-05T21:00:00.000Z", type: "session_meta", payload: { id: "019a7f00-0000-7000-8000-00005e6f7a8b", cwd: root } },
            codex("2026-12-05T21:00:00.000Z", "user", "Busso alla porta."),
            codex("2026-12-05T21:00:30.000Z", "assistant", "Ti apre Sorella Ilde."),
            codex("2026-12-05T21:02:00.000Z", "user", asked),
            codex("2026-12-05T21:02:20.000Z", "assistant", "*[OOC: Arriva tra un attimo.]*"),
        ]);

        expect(keepChats(root, join(root, "sessions"), folders, process.platform, [])).toBe(2);
        const shown = pastChats(root).map((chat) => pastChat(root, chat.key)?.map((message) => (message.from === "table" ? [message.code, message.values?.page] : message.from)));
        expect(shown).toEqual([
            ["player", "master", ["picture-asked", "Sorella Ilde"], "master"],
            ["player", "master", ["picture-asked", "Sorella Ilde"], "master"],
        ]);
    });

    it("marks undone what was said in a stretch a load undid, by the log as the master's chats reads it, in the table's chats and in the apps'", () => {
        const root = campaign();
        const loaded = { id: "l1", at: "2026-12-08T20:30:00.000Z", type: "save-loaded", by: "player", visibility: "public", data: { save: 3, made: "2026-12-08T20:20:00.000Z" } };
        writeFileSync(join(root, "log.jsonl"), `${JSON.stringify(loaded)}\n`);
        writeFlow(root, "2026-12-08 20-15-02.jsonl", [{ id: 1, from: "master", text: opening }], Date.parse("2026-12-08T20:15:05Z"));
        writeFlow(root, "2026-12-08 20-15-02.jsonl", [{ id: 2, from: "player", text: "Entro." }, { id: 3, from: "master", text: "Il fuoco crepita." }], Date.parse("2026-12-08T20:25:00Z"));
        writeFlow(root, "2026-12-08 20-15-02.jsonl", [{ id: 4, from: "player", text: "Riprovo." }], Date.parse("2026-12-08T20:31:00Z"));
        kept(root, "codex", "019a7f00-0000-7000-8000-00005e6f7a8b", [["player", "2026-12-08T20:21:00Z", "Ciao."], ["master", "2026-12-08T20:40:00Z", "Il carro si ferma."]]);

        expect(pastChat(root, "table:2026-12-08 20-15-02")?.map((message) => [message.id, message.undone])).toEqual([[1, undefined], [2, true], [3, true], [4, undefined]]);
        expect(pastChat(root, "codex:019a7f00-0000-7000-8000-00005e6f7a8b")?.map((message) => message.undone)).toEqual([true, undefined]);
    });
});

describe("/api/past-chats", () => {
    it("gives the page the list, a chat by its key, and says so of a key the campaign does not keep", async () => {
        const folder = makeTempFolder();
        const context = testContext(folder);
        const made = await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it", "--system", "fake"], context);
        expect(made.exitCode, made.output).toBe(0);
        writeFlow(folder, "2026-12-08 20-15-02.jsonl", [{ id: 1, from: "master", text: opening }], 0);
        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const dashboard = await startDashboard({ ...context, files: session }, session, { ports: [0] });

        try {
            const list = (await (await fetch(new URL("/api/past-chats", dashboard?.url))).json()) as { chats: { key: string; }[]; };
            expect(list.chats.map((chat) => chat.key)).toEqual(["table:2026-12-08 20-15-02"]);
            const read = await fetch(new URL(`/api/past-chats?${new URLSearchParams({ chat: "table:2026-12-08 20-15-02" })}`, dashboard?.url));
            expect(await read.json()).toEqual({ messages: [{ id: 1, from: "master", text: opening }] });
            expect((await fetch(new URL("/api/past-chats?chat=nothing", dashboard?.url))).status).toBe(404);
        } finally {
            await dashboard?.close();
            session.close();
        }
    });
});
