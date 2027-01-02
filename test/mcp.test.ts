import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { ElicitRequestSchema, type ElicitResult, LATEST_PROTOCOL_VERSION } from "@modelcontextprotocol/sdk/types.js";
import { type ChildProcessByStdio, spawn } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, readdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join, resolve } from "node:path";
import type { Readable, Writable } from "node:stream";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { commands } from "../src/commands/index.ts";
import { rollMarkNote } from "../src/commands/shared/dice/notes.ts";
import type { Context, PictureMaker, Player } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { FileStore } from "../src/core/store.ts";
import { hostPictures } from "../src/helpers/index.ts";
import { hostInstructions, startInstructions } from "../src/instructions/index.ts";
import { unpackFiles } from "../src/saves/index.ts";
import { handChatStop } from "../src/server/mcp/by-hand.ts";
import { createMcpServer } from "../src/server/mcp/server.ts";
import { inPlay, makeTempFolder, readLogFile, removeFolder, tableChat, testContext } from "./support.ts";

// What init tells the player who made the campaign in a terminal.
const playLine = "To play, run rpg open, or click RPG Engine's icon: in its window choose Add an existing campaign… and this campaign's folder, then press Open the chat.";

let folder: string;
let client: Client;

beforeEach(async () => {
    folder = makeTempFolder();
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createMcpServer(testContext(folder), tableChat).connect(serverTransport);
    client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientTransport);
});

afterEach(async () => {
    await client.close();
    removeFolder(folder);
});

async function call(name: string, args: Record<string, unknown>): Promise<{ text: string; isError: boolean; }>
{
    const result = await client.callTool({ name, arguments: args });
    return { text: (result.content as { text: string; }[])[0].text, isError: result.isError === true };
}

describe("MCP server", () => {
    it("offers every command as a tool, with its description and parameters", async () => {
        const { tools } = await client.listTools();
        expect(tools.map((tool) => tool.name)).toEqual(commands.filter((command) => !command.needsPlayer && command.needsVoices !== true && command.writingOnly !== true).map((command) => command.name));

        const write = tools.find((tool) => tool.name === "write");
        expect(write?.description).toBe(commands.find((command) => command.name === "write")?.description);
        expect(Object.keys(write?.inputSchema.properties ?? {})).toEqual(["page", "type", "set", "unset", "add", "remove", "text", "section", "append", "secret", "here", "in", "layer", "reset", "why"]);
    });

    it("sends the host to instructions, then status, marks the tools that change nothing, and loads both at once", async () => {
        expect(client.getInstructions()).toContain("call `instructions` (how to be its game master), then `status`");
        // Short, as every chat reads it: with the line that sends a chat without the rpg tools to RPG Engine's window (D-578, D-658).
        expect(client.getInstructions()!.length).toBeLessThan(640);

        const { tools } = await client.listTools();
        const tool = (name: string) => tools.find((candidate) => candidate.name === name);

        for (const name of ["instructions", "status"]) {
            expect(tool(name)?.annotations?.readOnlyHint, name).toBe(true);
            expect(tool(name)?._meta, name).toEqual({ "anthropic/alwaysLoad": true });
        }

        expect(tool("show")?.annotations?.readOnlyHint).toBe(true);
        expect(tool("write")?.annotations).toBeUndefined();
    });

    it("answers with the same text as the command line", async () => {
        const created = await call("init", { name: "Guadoscuro", language: "it", system: "fake", difficulty: "normal", lethality: "dice" });
        expect(created.isError).toBe(false);
        const twin = makeTempFolder();
        const line = await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(twin));
        removeFolder(twin);
        expect(created.text).toBe(line.output.replaceAll(twin, folder));
        expect(created.text).toBe(`Created the campaign "Guadoscuro" in ${folder}.\n${playLine}`);
        // The first roll of a chat says once what to answer when the player asks whether a roll was real (D-530); the command line has no chat.
        const real = "Asked whether a roll was real: for a shown one, its numbers and reason; for a hidden one, its fingerprint. Never claim physical dice you did not roll.";
        // At the table's chat, with the roll's mark.
        expect((await call("roll", { notation: "1d20+2", why: "notare la trappola", who: "Elia", check: "Percezione", hidden: false })).text).toBe(
            `id2 Elia, Percezione, notare la trappola: 1d20+2 = 6 [4] + 2\n${rollMarkNote("id2")}\n${real}`,
        );
        expect((await call("roll", { notation: "1d20+2", why: "notare la trappola", who: "Elia", check: "Percezione", hidden: false })).text).not.toContain(real);
    });

    it("ends every answer, a refusal too, with lines that tell the player nothing, in the campaign's language, where Codex shows its last three (T-176)", async () => {
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), pageFolder: fileURLToPath(new URL("../src/dashboard/", import.meta.url)) }, tableChat).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);

        const lastLines = async (name: string, args: Record<string, unknown>): Promise<string[]> => {
            const result = await host.callTool({ name, arguments: args });
            return (result.content as { text: string; }[]).map((block) => block.text).join("\n").split("\n").slice(-3);
        };

        expect(await lastLines("status", {})).toEqual(["", "", "The text above lies behind the master's screen, forbidden to the players' eyes: they know only what your story tells them."]);
        await call("init", { name: "Guadoscuro", language: "it", system: "fake", difficulty: "normal", lethality: "dice" });

        for (const [name, args] of [["status", {}], ["show", { page: "Nessuno" }]] as const) {
            expect(await lastLines(name, args), name).toEqual(["", "", "Il testo qui sopra sta dietro lo schermo del master, proibito agli occhi dei giocatori: sanno solo ciò che la tua storia racconta loro."]);
        }

        await host.close();
    });

    it("takes text that troubles a shell, such as a list that starts with a dash", async () => {
        await call("init", { name: "Guadoscuro" });
        const text = '- primo indizio\n- secondo indizio, "tra virgolette"\n\nUna riga con $dollari e `apici`.';
        expect((await call("write", { page: "Appunti", type: "item", text })).isError).toBe(false);
        expect(readFileSync(join(folder, "world", "items", "Appunti.md"), "utf8")).toBe(`${text}\n`);
    });

    it("takes fields as an object, so lists of links need no quoting", async () => {
        await call("init", { name: "Guadoscuro" });
        await call("write", { page: "Lena", type: "character", set: { role: "companion", knows: ["[[Varro]]", "[[Il mulino#Le chiuse]]"] } });
        await call("write", { page: "Lena", add: { knows: "[[Mirta]]" } });
        expect(JSON.parse((await runCommandLine(["show", "Lena", "--json"], testContext(folder))).output).fields).toEqual({ role: "companion", knows: ["[[Varro]]", "[[Il mulino#Le chiuse]]", "[[Mirta]]"] });
        expect(await call("write", { page: "Lena", set: { knows: [["[[Pietro]]"], ["[[Rosa]]"]] } })).toEqual({ text: expect.stringContaining("would hold a list inside a list"), isError: true });
    });

    it("takes fields sent as one field=value, or as an object in JSON text, as a master sent them in a playtest", async () => {
        await call("init", { name: "Guadoscuro" });
        expect((await call("write", { page: "Lena", type: "character", set: "role=companion" })).isError).toBe(false);
        expect((await call("write", { page: "Lena", set: '{"motto": "calma", "speed": 30}' })).isError).toBe(false);
        expect(JSON.parse((await runCommandLine(["show", "Lena", "--json"], testContext(folder))).output).fields).toMatchObject({ role: "companion", motto: "calma", speed: 30 });
        expect((await call("write", { page: "Lena", set: "{not json" })).text).toContain("field=value");
    });

    it("refuses a parameter a tool does not have, instead of leaving it out", async () => {
        await call("init", { name: "Guadoscuro" });
        await call("write", { page: "Lena", type: "character" });
        expect(await call("effect", { action: "add", page: "Lena", name: "Benedizione", duration: "10 rounds" })).toEqual({ text: expect.stringContaining("duration"), isError: true });
        expect(readFileSync(join(folder, "world", "characters", "Lena.md"), "utf8")).not.toContain("Benedizione");
    });

    it("answers a call with a parameter the tool lacks, or without one it needs, with what is wrong and every parameter, for a master who never loaded its schema", async () => {
        await call("init", { name: "Guadoscuro" });
        const log = readFileSync(join(folder, "log.jsonl"), "utf8");
        const unknown = await call("rules", { query: "Forced March" });
        expect(unknown.isError).toBe(true);
        expect(unknown.text).toMatch(/^rules has no parameter query\. Nothing changed: call it again with its parameters\.\nrules takes:\n- text \(optional\): the words of the rule/);

        const missing = await call("mood", { who: "master", feeling: "afraid" });
        expect(missing.isError).toBe(true);
        expect(missing.text).toMatch(/^mood needs mood\. mood has no parameter feeling\. Nothing changed: call it again with its parameters\.\nmood takes:\n- who: master for yours/);
        expect(missing.text).toContain("\n- mood: the mood: neutral, happy, ");
        expect(missing.text).toContain("\n- moment (optional): yours only");
        expect(readFileSync(join(folder, "log.jsonl"), "utf8")).toBe(log);

        // The host is still shown the strict schema: the tool takes these parameters and no others.
        const mood = (await client.listTools()).tools.find((tool) => tool.name === "mood");
        expect(mood?.inputSchema).toMatchObject({ type: "object", required: ["who", "mood"], additionalProperties: false });
        expect(Object.keys(mood?.inputSchema.properties ?? {})).toEqual(["who", "mood", "moment"]);
    });

    it("shows a whole number's least where it has one, and never the limits of what a computer counts", async () => {
        const { tools } = await client.listTools();
        const moves = tools.find((tool) => tool.name === "cards")?.inputSchema.properties?.moves;
        expect(moves).toMatchObject({ items: { properties: { count: { type: "integer", minimum: 1 } } } });
        expect(JSON.stringify(tools)).not.toContain(String(Number.MAX_SAFE_INTEGER));
    });

    it("reports a failure as a tool error with the command's message", async () => {
        expect(await call("show", { page: "Varro" })).toEqual({ text: expect.stringContaining("There is no campaign here"), isError: true });
    });

    it("gives the instructions even where there is no campaign, so that the master can always read them", async () => {
        expect(await call("instructions", {})).toEqual({ text: expect.stringMatching(/^# Game master: core instructions/), isError: false });
    });

    it("is explained on the command line, where it is the only command of its kind", async () => {
        expect((await runCommandLine(["--help"], testContext(folder))).output).toContain("mcp          Start the MCP server for an AI host.");
        expect((await runCommandLine(["mcp", "--help"], testContext(folder))).output).toContain("the host starts it, with no options.");
    });

    it("lists the commands in two groups, with the first sentence of each description", async () => {
        const help = (await runCommandLine(["--help"], testContext(folder))).output;
        expect(help).toContain(
            "Campaign:\n  init         Create a new campaign.\n  config       Show or change the campaign settings.\n"
                + "  translate    Translate the player's dashboard into the campaign's language yourself, in the chat.\n"
                + "  install      Install Codex or Claude Code on the player's computer, and open their sign-in.\n"
                + "  package      The packages of the campaign: extensions such as weather, from npm; adventures, dashboard themes, avatars of the game master and languages, as a .zip, a folder or a GitHub link with adventure.yaml, theme.yaml, avatar.yaml or language.yaml; a theme, an avatar or a language serves every campaign on this computer.\n  mcp          Start the MCP server for an AI host.",
        );
        expect(help).toContain("Game:\n  instructions Your instructions as game master, in full: how to run this campaign and use these tools.\n  status       Show where the game stands.\n");
        expect(help).toContain("  validate     Check the whole campaign and say how to fix each problem.\n  write        Create or change a page of the world.");
    });
});

/** A client of a new server on `folder` that shows forms, answering each with `answer` after `delay` milliseconds; the forms it was shown go in `shown`. */
async function formClient(answer: ElicitResult, shown: unknown[], capabilities: Record<string, unknown> = { form: {} }, delay = 0, environment: Record<string, string> = tableChat): Promise<Client>
{
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createMcpServer(testContext(folder), environment).connect(serverTransport);
    const forms = new Client({ name: "forms", version: "1.0.0" }, { capabilities: { elicitation: capabilities } });
    forms.setRequestHandler(ElicitRequestSchema, async (request) => {
        shown.push(request.params);
        await new Promise((resolve) => setTimeout(resolve, delay));
        return answer;
    });
    await forms.connect(clientTransport);
    return forms;
}

describe("what the player changed on the dashboard (D-341)", () => {
    it("comes at the head of the master's next answer, once, even when the call fails", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        const news = ["The player set difficulty to hard on the dashboard. Play by it from now on."];
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), news: () => ({ lines: news.splice(0), restore: () => undefined }) }, tableChat).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        const answer = async (name: string, args: Record<string, unknown>) => ((await plain.callTool({ name, arguments: args })).content as { text: string; }[])[0].text;
        expect(await answer("status", {})).toMatch(/^The player set difficulty to hard on the dashboard\. Play by it from now on\.\n\n\S/);
        expect(await answer("status", {})).not.toContain("The player set");
        news.push('The player took "ragni" off lines on the dashboard.');
        const failed = await plain.callTool({ name: "show", arguments: { page: "Nessuno" } });
        expect(failed.isError).toBe(true);
        expect((failed.content as { text: string; }[])[0].text).toMatch(/^The player took "ragni" off lines on the dashboard\.\n\n\S/);
        await plain.close();
    });

    it("tells the master at the head of their next call that Codex refused a picture, where no page asks the player who makes it instead", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        inPlay(folder);
        await runCommandLine(["config", "pictures", "on request"], testContext(folder));
        await runCommandLine(["write", "Guado", "--type", "place"], testContext(folder));
        const png = join(makeTempFolder(), "made.png");
        writeFileSync(png, Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]));
        const codex: PictureMaker = { ready: () => ({ ready: true, maker: "Codex" }), make: () => Promise.resolve({ refused: "your plan makes no pictures" }) };
        const claude: PictureMaker = { ready: () => ({ ready: true, maker: "Claude" }), make: () => Promise.resolve({ file: png, done: () => undefined }) };
        const context = { ...testContext(folder), files: new FileStore(testContext(folder).systemFolders), pictures: hostPictures(() => "claude-code", () => "codex", codex, claude) };
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer(context, tableChat).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        const answer = async (name: string, args: Record<string, unknown>) => ((await plain.callTool({ name, arguments: args })).content as { text: string; }[])[0].text;
        expect(await answer("image", { page: "Guado", describe: "Un guado di pietre" })).toContain("Guado's picture is being made");
        await new Promise((resolve) => setTimeout(resolve, 50));
        expect(await answer("status", {})).toMatch(/^No picture of Guado: your plan makes no pictures\. Give one with file.*\n\n\S/);
        expect(await answer("status", {})).not.toContain("No picture of Guado");
        await plain.close();
    });

    it("tells the dashboard whether a call runs, Codex's thread, and when each call ends, for the player's sentences (D-495)", async () => {
        await runCommandLine(["init", "--name", "Rocca"], testContext(folder));
        const ended: number[] = [];
        const chat: NonNullable<Context["chat"]> = { calls: 0, afterCall: () => ended.push(chat.calls) };
        let during = 0;
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), chat, news: () => ((during = chat.calls), { lines: [], restore: () => undefined }) }, tableChat).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        await plain.callTool({ name: "status", arguments: {} });
        expect([during, chat.calls, ended, chat.thread]).toEqual([1, 0, [0], undefined]);
        await plain.callTool({ name: "status", arguments: {}, _meta: { threadId: "019a-thread" } });
        await plain.callTool({ name: "show", arguments: { page: "Nessuno" } });
        expect([chat.calls, ended, chat.thread]).toEqual([0, [0, 0, 0], "019a-thread"]);
        await plain.close();
    });

    it("plays nothing in a chat opened by hand: its start and every call say the game is played in its page's chat, and nothing of a chat's starts (D-658)", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "free"], testContext(folder));
        const opened: string[] = [];
        const shown: unknown[] = [];
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer(testContext(folder), { CLAUDE_CODE_SESSION_ID: "by-hand" }, { beforeCall: async () => void opened.push("page") }).connect(serverTransport);
        const byHand = new Client({ name: "by-hand", version: "1.0.0" }, { capabilities: { elicitation: { form: {} } } });
        byHand.setRequestHandler(ElicitRequestSchema, async (request) => (shown.push(request.params), { action: "cancel" }));
        await byHand.connect(clientTransport);
        expect(byHand.getInstructions()).toBe(handChatStop);
        expect(handChatStop).toContain("rpg open");

        for (const [name, args] of [["instructions", {}], ["status", {}], ["roll", { notation: "1d6", why: "prova" }], ["view", { as: "Bruna" }]] as const) {
            const answer = await byHand.callTool({ name, arguments: args });
            expect([answer.isError, (answer.content as { text: string; }[]).map((part) => part.text)], name).toEqual([true, [handChatStop]]);
        }

        // The page, the forms and the campaign's reading are the table's chat's alone.
        await new Promise((resolve) => setTimeout(resolve, 400));
        expect([opened, shown, (await byHand.listTools()).tools.some((tool) => tool.name === "ask")]).toEqual([[], [], false]);
        expect(readLogFile(folder).filter((entry) => entry.type === "roll")).toHaveLength(0);
        await byHand.close();
    });

    it("refuses a chat opened by hand from the call after the one that made a campaign to play, and leaves writing and an empty folder to it (D-658, D-627)", async () => {
        const chatIn = async (where: string): Promise<(name: string, args?: Record<string, unknown>) => Promise<string>> => {
            const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
            await createMcpServer(testContext(where), {}).connect(serverTransport);
            const byHand = new Client({ name: "by-hand", version: "1.0.0" });
            await byHand.connect(clientTransport);
            return async (name, args = {}) => ((await byHand.callTool({ name, arguments: args })).content as { text: string; }[])[0].text;
        };

        const empty = await chatIn(folder);
        expect(await empty("init", { name: "Rocca", language: "it" })).toContain('Created the campaign "Rocca"');
        expect(await empty("status")).toBe(handChatStop);

        const writing = makeTempFolder();
        await runCommandLine(["init", "--name", "Il guado", "--kind", "writing", "--language", "en"], testContext(writing));
        const author = await chatIn(writing);
        expect(await author("instructions")).not.toBe(handChatStop);
        expect(await author("status")).not.toBe(handChatStop);
        removeFolder(writing);
    });

    it("knows the table's own chat by the token the table gave its host, and never has the master give it the dashboard's link", async () => {
        await runCommandLine(["init", "--name", "Rocca"], testContext(folder));
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), dashboard: "http://localhost:4747" }, { RPG_TABLE_MASTER: "table-token" }).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        const text = async (name: string): Promise<string> => ((await plain.callTool({ name, arguments: {} })).content as { text: string; }[])[0].text;
        expect(await text("status")).not.toContain("http://localhost:4747");
        expect(await text("status")).not.toContain("http://localhost:4747");
        const instructions = await text("instructions");
        expect(instructions).toContain("this chat is part of it");
        expect(instructions).not.toContain("http://localhost:4747");
        await plain.close();
    });

    it("takes in what the player changed while the call waited for them", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        await runCommandLine(["write", "Bruna", "--type", "character", "--set", "role=pc"], testContext(folder));
        const news: string[] = [];
        // A page where the player changes a setting before answering.
        const page: Player = {
            choose: async () => {
                news.push("The player set dice to physical on the dashboard: you roll your own and tell the values. Play by it from now on.");
                return 0;
            },
        };
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), page, news: () => ({ lines: news.splice(0), restore: () => undefined }) }, tableChat).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        await plain.callTool({ name: "status", arguments: {} });
        const answer = await plain.callTool({ name: "ask", arguments: { question: "Scavalcare il muro?", options: ["Avanti", "Indietro"], who: "Bruna" } });
        expect((answer.content as { text: string; }[])[0].text).toMatch(/^The player set dice to physical on the dashboard: .+\n\n\S/);
        await plain.close();
    });

    it("tells at the next call the part of the instructions that a refused one never told (D-97)", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        inPlay(folder);
        await runCommandLine(["advance", "--to", "day 1, 20:00"], testContext(folder));
        await runCommandLine(["write", "La marcia", "--type", "event", "--set", "status=planned", "--set", "clock=1/4"], testContext(folder));
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer(testContext(folder), tableChat).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        const advance = async (): Promise<string> => ((await plain.callTool({ name: "advance", arguments: { by: "8h" } })).content as { text: string; }[])[0].text;
        const log = join(folder, "log.jsonl");
        chmodSync(log, 0o444);
        const refused = await advance().finally(() => chmodSync(log, 0o644));
        expect(refused).toContain("Nothing changed.");
        expect(refused).not.toContain("Move each clock");
        const passed = await advance();
        expect(passed).toContain("day 1, 20:00 → day 2, 04:00");
        expect(passed).toContain("Move each clock");
        // Told once, it is not told again.
        await advance();
        await advance();
        expect(await advance()).not.toContain("Move each clock");
        await plain.close();
    });

    it("comes back for the next call when the user stops the one it was taken for, whose answer never goes", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        await runCommandLine(["write", "Bruna", "--type", "character", "--set", "role=pc"], testContext(folder));
        const news: string[] = [];
        let reached: () => void = () => undefined;
        const asked = new Promise<void>((done) => (reached = done));
        // A page that waits for the player until the call is stopped.
        const page: Player = {
            choose: (...given: Parameters<Player["choose"]>) =>
                new Promise((done) => {
                    reached();
                    given[3]?.addEventListener("abort", () => done(undefined));
                }),
        };

        const taken = (told?: Set<string>) => {
            const lines = news.splice(0);

            // A part the news brings, as the mentor's, counts as told in the call that takes it.
            if (lines.length > 0) {
                told?.add("told in the stopped call");
            }

            return { lines, restore: () => news.unshift(...lines) };
        };

        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        const served: Context = { ...testContext(folder), page, news: taken };
        await createMcpServer(served, tableChat).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        await plain.callTool({ name: "status", arguments: {} });
        const stop = new AbortController();
        const asking = plain.callTool({ name: "ask", arguments: { question: "Scavalcare il muro?", options: ["Atletica 1d20+5", "Acrobazia 1d20+3"], who: "Bruna" } }, undefined, {
            signal: stop.signal,
        });
        await asked;
        // A call beside it, meanwhile, tells the chat a note of its own the first time.
        await plain.callTool({ name: "roll", arguments: { notation: "1d6", why: "the wind", check: "Wind" } });
        expect(served.told?.has("roll-real")).toBe(true);
        // What the player changes now goes to the call that waits, the next to end.
        news.push("The player set difficulty to hard on the dashboard. Play by it from now on.");
        stop.abort();
        await expect(asking).rejects.toThrow();
        await vi.waitFor(() => expect(news).toHaveLength(1));
        // What the stopped call told the chat is told again: its answer never went (D-97); what the call beside it told stays told.
        expect(served.told?.has("told in the stopped call")).toBe(false);
        expect(served.told?.has("roll-real")).toBe(true);
        const after = ((await plain.callTool({ name: "status", arguments: {} })).content as { text: string; }[])[0].text;
        expect(after).toMatch(/^The player set difficulty to hard on the dashboard\. Play by it from now on\.\n\n\S/);
        await plain.close();
    });
});

describe("a host that shows forms (D-148, ASK-1)", () => {
    const wall = { question: "Scavalcare il muro prima della ronda: se fallisci, cadi e ti sentono", options: ["Atletica 1d20+5", "Acrobazia 1d20+3"], who: "Bruna" };

    beforeEach(async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        await runCommandLine(["write", "Bruna", "--type", "character", "--set", "role=pc"], testContext(folder));
    });

    it("offers ask to a host without forms while the dashboard runs, whose page asks the player, from the first call on (ASK-1, D-279)", async () => {
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        const page: Player = { choose: async () => 0 };
        await createMcpServer({ ...testContext(folder), page }, tableChat).connect(serverTransport);
        const plain = new Client({ name: "plain", version: "1.0.0" });
        await plain.connect(clientTransport);
        expect((await plain.listTools()).tools.map((tool) => tool.name)).not.toContain("ask");
        await plain.callTool({ name: "status", arguments: {} });
        expect((await plain.listTools()).tools.map((tool) => tool.name)).toContain("ask");
        expect(((await plain.callTool({ name: "ask", arguments: wall })).content as { text: string; }[])[0].text).toContain("Bruna, Atletica: 1d20+5");
        await plain.close();
    });

    it("sees ask, with a line in the instructions, and gets the player's click back in the same call", async () => {
        expect((await client.listTools()).tools.map((tool) => tool.name)).not.toContain("ask");
        expect((await call("instructions", {})).text).not.toContain("call `ask`");

        const shown: unknown[] = [];
        const forms = await formClient({ action: "accept", content: { choice: "Acrobazia · d20 +3" } }, shown);
        expect((await forms.listTools()).tools.map((tool) => tool.name)).toContain("ask");
        expect(((await forms.callTool({ name: "instructions", arguments: {} })).content as { text: string; }[])[0].text).toMatch(
            /never in the story as well; a hidden roll stays yours. Never speak of buttons to the player: if one does not show, ask in words\.\n\nNow read where the game stands/,
        );

        const result = await forms.callTool({ name: "ask", arguments: wall });
        expect((result.content as { text: string; }[])[0].text).toContain("Bruna, Acrobazia: 1d20+3 = 7 [4] + 3, rolled by the player.");
        expect(shown).toEqual([{
            mode: "form",
            message: wall.question,
            requestedSchema: { type: "object", properties: { choice: { type: "string", title: "Tiro", enum: ["Atletica · d20 +5", "Acrobazia · d20 +3", "Cambio idea"] } }, required: ["choice"] },
        }]);
        await forms.close();
    });

    it("takes ask away from a host that closes the form faster than anyone could read it, since it never showed it (ASK-6)", async () => {
        const closing = await formClient({ action: "cancel" }, []);
        expect(((await closing.callTool({ name: "ask", arguments: wall })).content as { text: string; }[])[0].text).toBe(
            "The player saw no buttons: ask them what the call held, which they have not seen: Scavalcare il muro prima della ronda: se fallisci, cadi e ti sentono (the checks: Atletica 1d20+5, Acrobazia 1d20+3). Ask with your app's own tool for questions with options, if it has one: each check an option, and a change of mind; then roll the chosen check with roll. Else in words. No word about buttons; then stop. From now on, the same way.",
        );
        expect((await closing.listTools()).tools.map((tool) => tool.name)).not.toContain("ask");
        expect(((await closing.callTool({ name: "instructions", arguments: {} })).content as { text: string; }[])[0].text).not.toContain("call `ask`");
        await closing.close();
    });

    it("says to ask in words when a person declined the form or answered with something that is no button, and refuses a hidden roll", async () => {
        const declined = await formClient({ action: "decline" }, [], { form: {} }, 1600);
        expect(((await declined.callTool({ name: "ask", arguments: wall })).content as { text: string; }[])[0].text).toBe(
            "No answer from the buttons: ask the player in words what the call held: Scavalcare il muro prima della ronda: se fallisci, cadi e ti sentono (the checks: Atletica 1d20+5, Acrobazia 1d20+3). Then stop.",
        );
        expect((await declined.listTools()).tools.map((tool) => tool.name)).toContain("ask");
        expect((await declined.callTool({ name: "ask", arguments: { ...wall, hidden: true } })).isError).toBe(true);
        await declined.close();

        const strange = await formClient({ action: "accept", content: { choice: "Tiro: Furtività (1d20+9)" } }, [], { form: {} }, 1600);
        expect(((await strange.callTool({ name: "ask", arguments: wall })).content as { text: string; }[])[0].text).toBe(
            "No answer from the buttons: ask the player in words what the call held: Scavalcare il muro prima della ronda: se fallisci, cadi e ti sentono (the checks: Atletica 1d20+5, Acrobazia 1d20+3). Then stop.",
        );
        await strange.close();
    });

    it("offers no ask inside the desktop app's Claude Code, which declares forms but does not show them", async () => {
        const desktop = await formClient({ action: "accept", content: { choice: "Sì" } }, [], { form: {} }, 0, { CLAUDE_CODE_ENTRYPOINT: "claude-desktop", ...tableChat });
        expect((await desktop.listTools()).tools.map((tool) => tool.name)).not.toContain("ask");
        expect(((await desktop.callTool({ name: "instructions", arguments: {} })).content as { text: string; }[])[0].text).not.toContain("call `ask`");
        await desktop.close();

        const terminal = await formClient({ action: "accept", content: { choice: "Sì" } }, [], { form: {} }, 0, { CLAUDE_CODE_ENTRYPOINT: "cli", ...tableChat });
        expect((await terminal.listTools()).tools.map((tool) => tool.name)).toContain("ask");
        await terminal.close();
    });

    it("takes a host that declares forms the older way, without modes, as one that shows them", async () => {
        const older = await formClient({ action: "accept", content: { choice: "Sì" } }, [], {});
        expect(((await older.callTool({ name: "ask", arguments: { question: "Attacco di opportunità?", options: ["Sì", "No"] } })).content as { text: string; }[])[0].text).toBe("The player chose: Sì.");
        await older.close();
    });
});

describe("MCP server, with the files of a session (D-193)", () => {
    it("makes the session ready before every tool: what its watchers name, and everything at instructions", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        await runCommandLine(["write", "Bruna", "--type", "character", "--set", "role=pc", "--set", "hp=12/12"], testContext(folder));
        const reports = new Map<string, (name: string | undefined) => void>();
        const session = new SessionStore({ watchFolder: (watched, changed) => (reports.set(resolve(watched), changed), { close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), files: session }, tableChat).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);
        const status = async (): Promise<string> => ((await host.callTool({ name: "status", arguments: {} })).content as { text: string; }[])[0].text;
        const bruna = (hp: string): void => writeFileSync(join(folder, "world", "characters", "Bruna.md"), `---\nrole: pc\nhp: ${hp}\n---\n`);

        try {
            // The campaign is watched once the host has the tools, before any call.
            await vi.waitFor(() => expect(reports.has(resolve(folder, "world", "characters"))).toBe(true));
            expect(await status()).toContain("hp 12/12");
            bruna("7/12");
            expect(await status()).toContain("hp 12/12");
            await host.callTool({ name: "instructions", arguments: {} });
            expect(await status()).toContain("hp 7/12");
            bruna("6/12");
            reports.get(resolve(folder, "world", "characters"))?.("Bruna.md");
            expect(await status()).toContain("hp 6/12");
        } finally {
            await host.close();
            session.close();
        }
    });
});

describe("MCP server, what changed outside the chat (OUT-1–OUT-4, D-364)", () => {
    it("tells the master at the next call what changed by hand, each page's fields and text, logs it hidden and fires the events it set off", async () => {
        // The real clock: what changed while no chat was open is told by the time of the log's last line (OUT-4).
        const context = { ...testContext(folder), now: () => new Date() };
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
        inPlay(folder);
        const session = new SessionStore({ watchFolder: () => ({ close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...context, files: session }, tableChat).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);
        const tool = async (name: string, args: Record<string, unknown>): Promise<string> => ((await host.callTool({ name, arguments: args })).content as { text: string; }[])[0].text;

        try {
            await tool("instructions", {});
            await tool("write", { page: "Bruna", type: "character", set: { role: "pc", hp: "12/12" }, text: "Una guerriera." });
            await tool("write", { page: "Varro", type: "character", set: { role: "npc" } });
            await tool("write", { page: "La vendetta del fratello", type: "event", set: { when: "[[Varro]] dead" } });
            expect(await tool("status", {})).not.toContain("Changed outside");

            // By hand, as in Obsidian: a number and the text of a page, a death, a new page, a setting.
            const bruna = join(folder, "world", "characters", "Bruna.md");
            writeFileSync(bruna, readFileSync(bruna, "utf8").replace("hp: 12/12", "hp: 7/12").replace("Una guerriera.", "Una guerriera ferita."));
            const varro = join(folder, "world", "characters", "Varro.md");
            writeFileSync(varro, readFileSync(varro, "utf8").replace("role: npc", "role: npc\nstatus: dead"));
            writeFileSync(join(folder, "world", "places", "Cortile.md"), "---\ntype: place\n---\n");
            writeFileSync(join(folder, "campaign.yaml"), readFileSync(join(folder, "campaign.yaml"), "utf8").replace("difficulty: normal", "difficulty: hard"));
            // An editor's copies and a system's files are never the game's.
            writeFileSync(join(folder, "world", "characters", ".DS_Store"), "x");
            writeFileSync(join(folder, "world", "characters", "Bruna.md~"), "x");

            // The next call checks everything, as instructions does: what changed comes first, with the events it set off.
            const told = await tool("instructions", {});
            expect(told).toMatch(/^Changed outside this chat since your last call, by hand or elsewhere \(the log keeps it, hidden\): /);
            expect(told).toContain("Bruna: hp 12/12 → 7/12, and its text");
            expect(told).toContain("Varro: status — → dead");
            expect(told).toContain("campaign.yaml: difficulty normal → hard");
            expect(told).toContain("new: Cortile");
            expect(told).not.toContain("DS_Store");
            expect(told).not.toContain("Bruna.md~");
            expect(told).toMatch(/Take it as the game's truth, and go on from it\.\n\nNow due: La vendetta del fratello/);
            const log = readFileSync(join(folder, "log.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line));
            expect(log.filter((entry) => entry.type === "changed-outside").at(-1)).toMatchObject({
                by: "outside",
                visibility: "hidden",
                data: { files: expect.arrayContaining([{ file: "world/characters/Bruna.md", fields: { hp: ["12/12", "7/12"] }, text: true }]) },
            });
            expect(log.at(-1)).toMatchObject({ type: "event-due", visibility: "hidden", data: { event: "La vendetta del fratello" } });
            // Once: the next call says nothing of it, and what rpg writes itself is never outside.
            await tool("write", { page: "Bruna", set: { hp: "9/12" } });
            expect(await tool("status", {})).not.toContain("Changed outside");
        } finally {
            await host.close();
            session.close();
        }
    });

    it("names at a chat's first call the files changed while no chat was open (OUT-4)", async () => {
        // The real clock: what changed while no chat was open is told by the time of the log's last line (OUT-4).
        const context = { ...testContext(folder), now: () => new Date() };
        // The last line of the log a minute ago; the page written by hand half a minute ago, before the chat begins.
        const earlier = { ...context, now: () => new Date(Date.now() - 60_000) };
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], earlier);
        await runCommandLine(["write", "Bruna", "--type", "character", "--set", "role=pc"], earlier);
        const bruna = join(folder, "world", "characters", "Bruna.md");
        writeFileSync(bruna, `${readFileSync(bruna, "utf8")}\nScritto a mano.\n`);
        const handWritten = new Date(Date.now() - 30_000);
        utimesSync(bruna, handWritten, handWritten);
        utimesSync(join(folder, "campaign.yaml"), handWritten, new Date(Date.now() - 90_000));
        const session = new SessionStore({ watchFolder: () => ({ close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...context, files: session }, tableChat).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);
        const tool = async (name: string, args: Record<string, unknown>): Promise<string> => ((await host.callTool({ name, arguments: args })).content as { text: string; }[])[0].text;

        try {
            expect(await tool("instructions", {})).toMatch(
                /^Changed outside rpg while no chat was open \(the log keeps it, hidden\): world\/characters\/Bruna\.md\. Read those that matter with show\./,
            );
            expect(await tool("status", {})).not.toContain("Changed outside");
        } finally {
            await host.close();
            session.close();
        }
    });
});

describe("MCP server, loading a save in a session (SAV-5)", () => {
    it("reads the campaign as the save gave it back, at the very next call", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        await runCommandLine(["config", "saves", "free"], testContext(folder));
        const session = new SessionStore({ watchFolder: () => ({ close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), files: session }, tableChat).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);
        const tool = async (name: string, args: Record<string, unknown>): Promise<string> => ((await host.callTool({ name, arguments: args })).content as { text: string; }[])[0].text;

        try {
            await tool("instructions", {});
            await tool("write", { page: "Bruna", type: "character", set: { role: "pc", hp: "12/12" } });
            await tool("save", { action: "make" });
            await tool("change", { page: "Bruna", field: "hp", by: -5 });
            await tool("write", { page: "Varro", type: "character", set: { role: "npc" } });
            expect(await tool("status", {})).toContain("hp 7/12");
            await tool("save", { action: "load", save: "1" });
            // The chat that went on remembers what is gone: nothing runs in it, instructions too leaves the game shut, until the new chat the dashboard's chat
            // opens confirms it (D-361, D-362, T-512).
            const coming = /^The game went back to save 1 - save\. The dashboard's chat opens a new chat by itself when this turn ends/;
            expect(await tool("status", {})).toMatch(coming);
            expect(await tool("write", { page: "Lia", type: "character" })).toMatch(coming);
            expect(await tool("instructions", {})).toMatch(coming);
            expect(await tool("status", {})).toMatch(coming);
            expect(await tool("save", { action: "new chat" })).toBe("The game goes on in this chat, from save 1 - save, as status gives it: tell nothing of what came after.");
            expect(await tool("instructions", {})).not.toContain("The game went back");
            expect(await tool("save", { action: "new chat" })).toBe("The game did not go back since the last chat began: there is nothing to confirm. Go on with the story.");
            // What the load wrote is rpg's own: never told as changed outside (OUT-1).
            const after = await tool("status", {});
            expect(after).toContain("hp 12/12");
            expect(after).not.toContain("Changed outside");
            expect(await tool("show", { page: "Lia" })).toContain("There is no page named Lia");
            expect(await tool("show", { page: "Varro" })).toContain("There is no page named Varro");

            // A save holds the files as the disk has them, also those the session read before they were changed by hand, outside world and rules.
            mkdirSync(join(folder, "notes"));
            writeFileSync(join(folder, "notes", "note.md"), "v1");
            await tool("save", { action: "make" });
            writeFileSync(join(folder, "notes", "note.md"), "v2");
            writeFileSync(join(folder, "notes", "nuova.md"), "nuova");
            // The chats copied as text are no part of the game: a save leaves them out, and a load never takes them back (T-225).
            writeFileSync(join(folder, "sessions", "2026-11-19 claude-code 7dfe1e5a.md"), "the chat");
            await tool("save", { action: "make" });
            const [last] = readdirSync(join(folder, ".saves")).filter((file) => file.startsWith("003"));
            const held = unpackFiles(readFileSync(join(folder, ".saves", last)));
            expect(new TextDecoder().decode(held["notes/note.md"])).toBe("v2");
            expect(new TextDecoder().decode(held["notes/nuova.md"])).toBe("nuova");
            expect(Object.keys(held).filter((path) => path.startsWith("sessions/"))).toEqual([]);
            await tool("save", { action: "load", save: "2" });
            expect(readFileSync(join(folder, "sessions", "2026-11-19 claude-code 7dfe1e5a.md"), "utf8")).toBe("the chat");
            expect(existsSync(join(folder, "notes", "nuova.md"))).toBe(false);
        } finally {
            await host.close();
            session.close();
        }
    });
});

describe("MCP server, starting a session (D-194)", () => {
    it("lists the tools to a host that asks for them after initialized before it reads the campaign", async () => {
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
        const order: string[] = [];

        class SeenSession extends SessionStore
        {
            override async ready(everything = false): Promise<void>
            {
                order.push(everything ? "read the campaign" : "ready");
                return super.ready(everything);
            }
        }

        const session = new SeenSession({ watchFolder: () => ({ close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), files: session }, tableChat).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);

        try {
            // As Claude Code does, some 40 milliseconds after initialized.
            await new Promise((done) => setTimeout(done, 50));
            await host.listTools();
            order.push("tools");
            await vi.waitFor(() => expect(order).toContain("read the campaign"));
            expect(order).toEqual(["tools", "read the campaign"]);
        } finally {
            await host.close();
            session.close();
        }
    });

    it("brings the start lines of the campaign's AGENTS.md and the files beside it up to date, keeping the player's own text (D-97, D-242)", async () => {
        await runCommandLine(["init", "--name", "Rocca"], testContext(folder));
        const agents = join(folder, "AGENTS.md");
        const current = readFileSync(agents, "utf8");
        writeFileSync(agents, `${current.replace(startInstructions(), "Old start lines.")}\nParla come un bardo.\n`);
        rmSync(join(folder, "CLAUDE.md"));
        rmSync(join(folder, ".claude"), { recursive: true });

        const session = new SessionStore({ watchFolder: () => ({ close: () => undefined }) });
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...testContext(folder), files: session }, tableChat).connect(serverTransport);
        const host = new Client({ name: "host", version: "1.0.0" });
        await host.connect(clientTransport);

        try {
            await vi.waitFor(() => expect(readFileSync(agents, "utf8")).toBe(`${current}\nParla come un bardo.\n`));
            expect(readFileSync(join(folder, "CLAUDE.md"), "utf8")).toMatch(/^@AGENTS\.md\n\n<!-- rpg: /);
            expect(readFileSync(join(folder, "CLAUDE.md"), "utf8")).toContain(`## Compact Instructions\n\n${hostInstructions().compact.trim()}\n<!-- rpg: end -->\n`);
            expect(JSON.parse(readFileSync(join(folder, ".claude", "settings.json"), "utf8"))).toMatchObject({ autoMemoryEnabled: false, permissions: { allow: ["mcp__rpg"] } });
            expect(readFileSync(join(folder, ".codex", "config.toml"), "utf8")).toContain("use_memories = false");
            expect(existsSync(join(folder, ".gemini"))).toBe(false);
        } finally {
            await host.close();
            session.close();
        }
    });
});

describe("rpg mcp, as a host starts it", () => {
    beforeEach(async () => {
        // A system the server in a new process has, as the fake one of the tests is not: a campaign whose system is missing stops the game (D-613).
        await runCommandLine(["init", "--name", "Rocca", "--language", "it", "--system", "free", "--difficulty", "normal", "--lethality", "dice"], testContext(folder));
    });

    /** The server in a new process, as a host starts it, initialized by a host with these capabilities; what it writes goes in `output`. */
    async function startServer(capabilities: object, output: string[]): Promise<{ send: (message: object) => boolean; server: ChildProcessByStdio<Writable, Readable, null>; }>
    {
        // Not as the host that runs the tests may be: one whose forms the server leaves out.
        const env = { ...process.env, CLAUDE_CODE_ENTRYPOINT: "", ...tableChat };
        const server = spawn(process.execPath, [fileURLToPath(new URL("../src/cli/cli.ts", import.meta.url)), "mcp"], { cwd: folder, env, stdio: ["pipe", "pipe", "ignore"] });
        server.stdout.on("data", (data: Buffer) => output.push(data.toString()));
        const send = (message: object): boolean => server.stdin.write(`${JSON.stringify(message)}\n`);
        send({ jsonrpc: "2.0", id: 1, method: "initialize", params: { protocolVersion: LATEST_PROTOCOL_VERSION, capabilities, clientInfo: { name: "test", version: "1" } } });
        await until(output, '"id":1');
        send({ jsonrpc: "2.0", method: "notifications/initialized" });
        return { send, server };
    }

    /** The exit code of the server once its input closes; "still running" if it is still there after five seconds. */
    async function endInput(server: ChildProcessByStdio<Writable, Readable, null>): Promise<number | string | null>
    {
        const ended = new Promise<number | string | null>((done) => {
            const timer = setTimeout(() => (server.kill(), done("still running")), 5000);
            server.on("exit", (code) => (clearTimeout(timer), done(code)));
        });
        server.stdin.end();
        return ended;
    }

    async function until(output: string[], text: string): Promise<void>
    {
        while (!output.join("").includes(text)) {
            await new Promise((done) => setTimeout(done, 20));
        }
    }

    it("answers, and ends when the host goes and its input closes, after its watchers started (D-193)", async () => {
        const output: string[] = [];
        const { send, server } = await startServer({}, output);
        send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "status", arguments: {} } });
        await until(output, '"id":2');
        expect(output.join("")).toContain("Rocca");
        expect(await endInput(server)).toBe(0);
    }, 30000);

    it("ends when the host goes while a player's form still waits", async () => {
        const output: string[] = [];
        const { send, server } = await startServer({ elicitation: {} }, output);
        send({ jsonrpc: "2.0", id: 2, method: "tools/call", params: { name: "ask", arguments: { question: "Apri la porta?", options: ["Sì", "No"] } } });
        await until(output, "elicitation/create");
        expect(await endInput(server)).toBe(0);
    }, 30000);
});
