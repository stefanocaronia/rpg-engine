// The campaign for writing an adventure (D-627; AUT-1–AUT-6): its kind, the commands that play refused and left out, the co-author's instructions, its status
// and what it keeps for whoever runs the adventure.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { dirname, join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { readAdventureZip } from "../src/adventures/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { ask } from "../src/commands/ask/ask.ts";
import { commands } from "../src/commands/index.ts";
import type { Context, Player } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { startDashboard } from "../src/server/dashboard/index.ts";
import { createMcpServer } from "../src/server/mcp/server.ts";
import { toolDescriptions } from "../src/server/mcp/tools.ts";
import { makeTempFolder, readLogFile, removeFolder, tableChat, testContext } from "./support.ts";

// The commands that play the game, which a campaign for writing has none of.
const playing = ["roll", "choices", "cards", "scene", "advance", "travel", "change", "effect", "mood", "thoughts", "reveal", "trade", "mode", "book", "save", "voice"];

// Short, stable fragments of the texts the co-author's files hold, whose wording is not the code's.
const writingStart = "you are its co-author";
const writingCore = "# Co-author: core instructions";
const writingCompact = "The adventure's pages are reread after this summary";

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
});

afterEach(() => removeFolder(folder));

function rpg(...args: string[])
{
    return runCommandLine(args, context);
}

async function ok(...args: string[]): Promise<string>
{
    const result = await rpg(...args);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function refused(...args: string[]): Promise<string>
{
    const result = await rpg(...args);
    expect(result.exitCode, result.output).toBe(1);
    return result.output;
}

function file(name: string): string
{
    return readFileSync(join(folder, name), "utf8");
}

/** A client connected to a new server for the context's folder, as a chat that starts there. */
async function chat(): Promise<Client>
{
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    await createMcpServer(context, tableChat).connect(serverTransport);
    const client = new Client({ name: "test", version: "1.0.0" });
    await client.connect(clientTransport);
    return client;
}

/** A POST from the dashboard's own page, with its origin. */
function post(port: number, path: string, body: unknown): Promise<{ status: number; body: string; }>
{
    const headers = { origin: `http://127.0.0.1:${port}`, "content-type": "application/json" };
    return new Promise((done, fail) => {
        const sent = request({ host: "127.0.0.1", port, path, method: "POST", headers }, (response) => {
            let text = "";
            response.setEncoding("utf8");
            response.on("data", (chunk: string) => (text += chunk));
            response.on("end", () => done({ status: response.statusCode ?? 0, body: text }));
        });
        sent.on("error", fail).end(JSON.stringify(body));
    });
}

/** The opening an export waits for (AUT-7): a page tagged opening, starting in Guado. */
async function opening(): Promise<void>
{
    await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Guado]]");
}

async function toolNames(client: Client): Promise<string[]>
{
    return (await client.listTools()).tools.map((tool) => tool.name);
}

describe("the kind (AUT-1)", () => {
    it("is written by init for writing, with no mode, and refused by config", async () => {
        const made = await ok("init", "--name", "Il pozzo", "--kind", "writing");
        expect(made).toMatch(/^Created "Il pozzo" in .+: a folder for writing an adventure with an AI co-author\.$/m);
        expect(made).toContain("your co-author asks how you want to work together");
        expect(file("campaign.yaml")).toContain("kind: writing");
        expect(file("state.yaml")).not.toContain("mode:");

        expect(await refused("config", "kind", "game")).toContain(
            "kind says what the folder is for, a game to play or an adventure to write: it is chosen when it is made, with init, and never changes. Nothing changed.",
        );
        expect(file("campaign.yaml")).toContain("kind: writing");
    });

    it("is never written for a game, whose campaign keeps its mode", async () => {
        await ok("init", "--name", "Ferro");
        expect(file("campaign.yaml")).not.toContain("kind:");
        expect(file("state.yaml")).toContain("mode: setup");
        expect(await ok("config")).not.toContain("kind");
    });

    it("with master true, says what the short setup lacks and that a new chat must be opened", async () => {
        const made = await ok("init", "--name", "Il pozzo", "--kind", "writing", "--master");
        expect(made).toContain("For the co-author: Missing to start: game system, premise.");
        expect(made).toContain("This chat started as a game master's: tell the author to open a NEW chat in that folder to write the adventure.");
    });

    it("still reads where another setting breaks campaign.yaml, and in another case, so that what plays stays refused", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        appendFileSync(join(folder, "campaign.yaml"), "difficulty: impossibile\n");
        expect(await ok("validate")).toContain("difficulty");
        expect(await refused("roll", "1d20", "--why", "test")).toContain("roll belongs to play");

        writeFileSync(join(folder, "campaign.yaml"), file("campaign.yaml").replace("kind: writing", "kind: Writing"));
        expect(await refused("roll", "1d20", "--why", "test")).toContain("roll belongs to play");
    });

    it("keeps its game system from its first page, as a game from its first player character", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "free");
        // Still empty, the system is the author's to change.
        await ok("config", "system", "fake");
        expect(file("campaign.yaml")).toContain("system: fake");
        await ok("write", "Guado", "--type", "place", "--text", "Un guado.");
        expect(await refused("config", "system", "free")).toContain("Il pozzo is being written for fake, and has pages already: an adventure keeps its system.");
        expect(file("campaign.yaml")).toContain("system: fake");
        // The same system is no change.
        await ok("config", "system", "fake");
    });

    it("never changes when init is asked another, and says so", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing");
        const again = await ok("init", "--kind", "game");
        expect(again).toContain("is already an adventure being written");
        expect(again).toContain("It is an adventure being written and stays one: what a folder is for never changes. To make a campaign to play, run init in a new folder.");
        expect(file("campaign.yaml")).toContain("kind: writing");
        expect(await ok("init", "--kind", "writing")).not.toContain("never changes");
    });

    it("never changes a game asked to be written, and says so", async () => {
        await ok("init", "--name", "Ferro");
        const again = await ok("init", "--kind", "writing");
        expect(again).toContain("is already a campaign:");
        expect(again).toContain("It is a campaign to play and stays one: what a folder is for never changes. To write an adventure, run init in a new folder, kind writing.");
    });

    it("takes no difficulty nor lethality, a game's, and makes nothing", async () => {
        const said = await refused("init", "--name", "Il pozzo", "--kind", "writing", "--difficulty", "hard");
        expect(said).toContain("Difficulty and lethality are a game's, and nothing is played while an adventure is written: leave them out of init with kind writing.");
        expect(await refused("init", "--name", "Il pozzo", "--kind", "writing", "--lethality", "dice")).toContain("leave them out");
        expect(existsSync(join(folder, "campaign.yaml"))).toBe(false);
    });
});

describe("the commands that play (AUT-2)", () => {
    it("are refused on the command line, with the sentence that says why", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        const said = await refused("roll", "1d20", "--why", "test");
        expect(said).toContain("This is a session for writing an adventure, and nothing is played here: roll belongs to play.");
        expect(said).toContain("Propose to the author what should happen instead, as an event, a secret or a step of a quest; write it once they approve.");
        expect(await refused("mode", "play")).toContain("mode belongs to play");
        // What does not play still runs.
        expect(await ok("write", "Guado", "--type", "place")).not.toContain("nothing is played here");
    });

    it("are not listed by the MCP server, nor an extension's, whose instructions are the co-author's and whose answers have no closing line", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "free", "--language", "en");
        appendFileSync(join(folder, "campaign.yaml"), 'extensions:\n  "@rpgengine/omens": 1.2.0\n');
        const client = await chat();

        try {
            expect(client.getInstructions()).toContain(writingStart);
            const status = await client.callTool({ name: "status", arguments: {} });
            const names = await toolNames(client);
            expect(names.filter((name) => playing.includes(name))).toEqual([]);
            expect(names).not.toContain("omens");
            expect(names).toEqual(expect.arrayContaining(["instructions", "status", "write", "show", "config"]));
            expect(status.content as unknown[]).toHaveLength(1);
            const tools = (await client.listTools()).tools;
            expect(tools.find((tool) => tool.name === "status")?.description).toContain("Show where the adventure stands.");
            expect(tools.find((tool) => tool.name === "instructions")?.description).toContain("co-author");
            expect(Object.keys(toolDescriptions(context))).not.toContain("roll");
        } finally {
            await client.close();
        }
    });

    it("go once init makes a campaign for writing inside the chat, never the other way", async () => {
        const client = await chat();

        try {
            expect(await toolNames(client)).toContain("roll");
            await client.callTool({ name: "init", arguments: { name: "Il pozzo", kind: "writing" } });
            const names = await toolNames(client);
            expect(names.filter((name) => playing.includes(name))).toEqual([]);
            expect((await client.listTools()).tools.find((tool) => tool.name === "status")?.description).toContain("Show where the adventure stands.");
        } finally {
            await client.close();
        }
    });

    it("are refused from the page too, as its saves, and left out of the command line's help", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        const help = await ok("--help");
        expect(help).toContain("  write ");
        expect(help).not.toMatch(/^ {2}(roll|save|scene|change) /m);

        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const dashboard = await startDashboard({ ...context, files: session }, session, { ports: [0] });

        try {
            const port = Number(new URL(dashboard?.url ?? "").port);
            const answer = await post(port, "/api/saves", { action: "make" });
            expect(answer.status).toBe(400);
            expect(answer.body).toContain("save belongs to play");
            expect(existsSync(join(folder, "saves"))).toBe(false);
        } finally {
            await dashboard?.close();
            session.close();
        }
    });

    it("leave ask to the author as a choice of two to four answers, logged as the game's, and refuse a roll with the sentence", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        const shown: string[][] = [];
        const author: Player = {
            choose: async (_question, _title, labels) => {
                shown.push(labels);
                return 1;
            },
        };
        const asking = { ...context, player: author };
        const result = await ask.run(ask.input.parse({ question: "Who opens it?", options: ["Bruna", "A stranger"] }), asking);
        expect(ask.format(result)).toBe("The author chose: A stranger.");
        expect(shown).toEqual([["Bruna", "A stranger"]]);
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "asked", data: { question: "Who opens it?", options: ["Bruna", "A stranger"], answer: "A stranger" } });

        const refusal = "Nothing is rolled while an adventure is written: there ask takes a question and two to four answers for the author to choose from.";
        const rolls = [
            { question: "Jump?", options: ["Athletics 1d20+5", "Acrobatics 1d20+3"] },
            { question: "Jump?", options: ["Yes", "No"], target: ">= 10" },
            { question: "Which?", options: ["Yes"] },
            { question: "Which?", options: ["A", "B", "C", "D", "E"] },
            { question: "Heads?", toss: 1 },
            { question: "Where?", square: true },
            { question: "Rest?", recipe: "rest" },
            { question: "Who?", options: ["Yes", "No"], who: "Bruna" },
        ];

        for (const roll of rolls) {
            await expect(ask.run(ask.input.parse(roll), asking)).rejects.toThrow(refusal);
        }

        // Asked before the co-author wrote anything since the author's words: the author would see buttons for proposals never shown.
        const unwritten = ask.run(ask.input.parse({ question: "Who opens it?", options: ["Bruna", "A stranger"] }), { ...asking, page: { ...author, storyTold: () => false } });
        await expect(unwritten).rejects.toThrow("Not asked: the author has read nothing of what they are to choose, as what you write before a call never reaches them. Give it in told");

        // The proposals in told, shown right before the buttons (ASK-17).
        const seen: string[] = [];
        const page: Player = { choose: async (question) => (seen.push(question), 0), storyTold: (told) => told !== undefined, askTold: (told) => void seen.push(told) };
        const telling = { ...context, page, chat: { calls: 0, atTable: true } };
        const told = await ask.run(ask.input.parse({ question: "Who opens it?", options: ["Bruna", "A stranger"], told: "Bruna, who fears the well. Or a stranger, soaked." }), telling);
        expect(ask.format(told)).toBe("The author chose: Bruna.");
        expect(seen).toEqual(["Bruna, who fears the well. Or a stranger, soaked.", "Who opens it?"]);

        // Where told is not shown, the author would choose among proposals they never read.
        const unshown = ask.run(ask.input.parse({ question: "Who opens it?", options: ["Bruna", "A stranger"], told: "Bruna, who fears the well." }), { ...telling, chat: { calls: 0 } });
        await expect(unshown).rejects.toThrow("told is not shown to the author here");
        expect(seen).toHaveLength(2);

        context = asking;
        const client = await chat();

        try {
            const tool = (await client.listTools()).tools.find((one) => one.name === "ask");
            expect(tool?.description).toContain("Ask the author with buttons: a question in one line and two to four answers");
            const answer = await client.callTool({ name: "ask", arguments: { question: "Who opens it?", options: ["Bruna", "A stranger"] } });
            expect(JSON.stringify(answer.content)).toContain("chose: A stranger");
        } finally {
            await client.close();
        }
    });

    it("leave ask out of the MCP list where the author has no buttons, as in a game", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        const client = await chat();

        try {
            expect(await toolNames(client)).not.toContain("ask");
            expect(toolDescriptions(context).ask).toContain("Never a roll: nothing is played while an adventure is written.");
        } finally {
            await client.close();
        }
    });

    it("stay in a game, every one of them marked", async () => {
        expect(commands.filter((command) => command.playOnly === true).map((command) => command.name).sort()).toEqual([...playing].sort());
        await ok("init", "--name", "Ferro", "--system", "free", "--language", "en");
        appendFileSync(join(folder, "campaign.yaml"), 'extensions:\n  "@rpgengine/omens": 1.2.0\n');
        const client = await chat();

        try {
            const status = await client.callTool({ name: "status", arguments: {} });
            expect(await toolNames(client)).toEqual(expect.arrayContaining(["roll", "omens"]));
            expect(status.content as unknown[]).toHaveLength(2);
        } finally {
            await client.close();
        }
    });
});

describe("the status of an adventure in writing (AUT-4)", () => {
    it("says what the author and the co-author settled, for a chat that begins without it, and nothing of it while nothing is", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        expect(await ok("status")).not.toMatch(/Agreed with the author|Rulings for this adventure/);
        await ok("config", "table", "--add", "Every page is read before it goes in");
        await ok("config", "precedents", "--add", "Fights: counted as the author's club does");
        const status = await ok("status");
        expect(status).toContain("Agreed with the author: Every page is read before it goes in");
        expect(status).toContain("Rulings for this adventure: Fights: counted as the author's club does");
    });
});

describe("the co-author's instructions (AUT-3)", () => {
    it("are the writing part, the world's pages and the adventure's rules, and none of the master's opening", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        const text = await ok("instructions");
        expect(text.startsWith(writingCore)).toBe(true);
        expect(text).toContain("\n\n## The world's pages\n\n");
        expect(text).toContain("\n\n## The adventure's rules\n\n");
        expect(text.indexOf("## The world's pages")).toBeLessThan(text.indexOf("## The adventure's rules"));
        expect(text).not.toContain("# Game master: core instructions");
        expect(text).not.toContain("Now read where the game stands");
    });

    it("are what AGENTS.md and CLAUDE.md of the campaign carry, start lines and summary, and init in its folder keeps them", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing");
        expect(file("AGENTS.md")).toContain(writingStart);
        expect(file("CLAUDE.md")).toContain(writingCompact);
        writeFileSync(join(folder, "AGENTS.md"), "");
        expect(await ok("init")).toContain("is already an adventure being written");
        expect(file("AGENTS.md")).toContain(writingStart);
    });

    it("add the buttons' line only where the author sees buttons, after the writing part and before the pages' rules", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        const buttons = "two to four short answers";
        expect(await ok("instructions")).not.toContain(buttons);
        context = { ...context, player: { choose: async () => undefined } };
        const text = await ok("instructions");
        expect(text).toContain(buttons);
        expect(text.indexOf(buttons)).toBeLessThan(text.indexOf("## The world's pages"));
    });

    it("get the system's own lines of writing and of the adventure from config, once the system is chosen after them, and none of the core's again", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing");
        expect(await ok("instructions")).not.toContain("size each fight with rules Fake Encounters");
        const chosen = await ok("config", "system", "fake");
        expect(chosen).toContain("The game system fake adds to your instructions; follow it from now on.");
        expect(chosen).toContain("On writing:\n\nIn the fake system, write each creature with its grit and its vocations.");
        expect(chosen).toContain("On the adventure's rules:\n\nIn the fake system, size each fight with rules Fake Encounters.");
        expect(chosen).not.toContain(writingCore);
        // The same system again is no change, and free has no lines of its own.
        expect(await ok("config", "system", "fake")).not.toContain("adds to your instructions");
        expect(await ok("config", "system", "free")).not.toContain("adds to your instructions");
    });

    it("leave a game's untouched", async () => {
        await ok("init", "--name", "Ferro");
        expect(await ok("instructions")).toMatch(/^# Game master: core instructions/);
        expect(file("AGENTS.md")).not.toContain(writingStart);
        expect(file("CLAUDE.md")).not.toContain(writingCompact);
    });
});

describe("status and the data for whoever runs it (AUT-4)", () => {
    /** Brings in the author's notes as an adventure, with the credit they ask for and these files. */
    const bring = async (attribution: string, files: Record<string, string>): Promise<void> => {
        const document = join(makeTempFolder(), "Notes");
        const brought = { "adventure.yaml": `title: Notes\nabout: The author's notes.\nlanguage: en\nversion: 1.0.0\nattribution: ${attribution}\n`, ...files };

        for (const [path, text] of Object.entries(brought)) {
            mkdirSync(dirname(join(document, path)), { recursive: true });
            writeFileSync(join(document, path), text);
        }

        context = { ...context, confirm: { ask: () => Promise.resolve("yes") } };
        await ok("package", "install", document);
    };

    /** The credit the adventure gives, exported now. */
    const credit = async (): Promise<string | undefined> => {
        await ok("package", "export");
        return readAdventureZip(readFileSync(join(folder, "exports", "Il pozzo.adventure.zip")), "Il pozzo.adventure.zip").manifest.attribution;
    };

    it("names in the export the author of the notes, whatever credit they give, and keeps to the player what is for them alone (T-628)", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--language", "it");
        await ok("write", "Guado", "--type", "place");
        await opening();
        const notes = { "world/places/Cave.md": "---\n---\n\nA cave.\n" };
        await bring("The numbers are from a game's SRD.\nauthor: Ada Rossi\nlicense: personal use only", notes);
        expect(await credit()).toBe('The numbers are from a game\'s SRD.\n\n"Notes" by Ada Rossi, personal use only; used and adapted here.');
        const exported = readAdventureZip(readFileSync(join(folder, "exports", "Il pozzo.adventure.zip")), "Il pozzo.adventure.zip");
        expect(exported.manifest.license).toBe("personal use only");
    });

    it("adds nothing to a credit that names the author (T-628)", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--language", "it");
        await ok("write", "Guado", "--type", "place");
        await opening();
        await bring("The notes are by Ada Rossi, CC BY 4.0.\nauthor: Ada Rossi\nlicense: CC BY 4.0", { "world/places/Cave.md": "---\n---\n\nA cave.\n" });
        expect(await credit()).toBe("The notes are by Ada Rossi, CC BY 4.0.");
    });

    it("says what the short setup lacks, then the premise, the data and the pages", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--language", "it");
        const first = await ok("status");
        expect(first).toMatch(/^Adventure in writing: Il pozzo · it$/m);
        expect(first).toContain("Missing to start: game system, premise.");
        expect(first).not.toContain("No player character");

        await ok("config", "system", "fake");
        await ok("config", "premise", "Un pozzo che parla a chi lo ascolta.");
        await ok("write", "Guado", "--type", "place");
        await ok("write", "Borgo", "--type", "place");
        await ok("write", "Mirta", "--type", "character");
        await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Guado]]");
        const status = await ok("status");
        expect(status).not.toContain("Missing to start");
        expect(status).toContain("Premise: Un pozzo che parla a chi lo ascolta.");
        expect(status).toContain("Not yet said for whoever runs it: party, levels, length (ask with the experience it gives");
        expect(status).toContain("content (when a strong theme comes in); author, license (before the export).");
        expect(status).toContain("Pages: 2 places, 1 character, 1 topic");
        expect(status).toContain("Opening: Inizio, starting in Guado");
        expect(status).not.toContain("mode");
    });

    it("are written and removed by config, entry by entry, and a wrong one is refused", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        await ok("config", "adventure", "levels: 1-3");
        await ok("config", "adventure", "content: [body horror, a child in danger]");
        await ok("config", "adventure", "party: 4 characters, length: 3 sessions");
        const status = await ok("status");
        expect(status).toContain("For whoever runs it: levels 1-3 · party 4 characters · length 3 sessions · content: body horror, a child in danger");
        expect(status).toContain("Not yet said for whoever runs it: author, license (before the export).");

        await ok("config", "adventure", "--remove", "party");
        expect(await ok("status")).toContain("party (ask with the experience it gives");
        expect(await refused("config", "adventure", "levels: many")).toContain("levels such as 1-3, or 5");
        expect(await refused("config", "adventure", "colour: red")).toContain("adventure has no entry colour");
        expect(file("campaign.yaml")).not.toContain("colour");
    });

    it("go into the manifest of the export, the export's own author winning", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "it");
        await ok("config", "premise", "Un pozzo che parla.");
        await ok("write", "Guado", "--type", "place");
        await ok("config", "adventure", "levels: 2-4, party: 3, length: one evening, content: [drowning], author: Ada, license: CC BY 4.0, version: 1.1.0");
        await opening();
        await ok("package", "export", "--author", "Bea");
        const read = readAdventureZip(readFileSync(join(folder, "exports", "Il pozzo.adventure.zip")), "Il pozzo.adventure.zip");
        expect(read.manifest).toMatchObject({ title: "Il pozzo", about: "Un pozzo che parla.", author: "Bea", license: "CC BY 4.0", version: "1.1.0" });
        expect(read.manifest).toMatchObject({ levels: { from: 2, to: 4 }, party: "3", length: "one evening", content: ["drowning"] });
    });

    it("leave the levels out with a game system that has none, in status and in the export", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "free", "--language", "it");
        await ok("config", "adventure", "levels: 1-3, party: 4");
        await ok("write", "Guado", "--type", "place");
        await opening();
        const status = await ok("status");
        expect(status).toContain("levels 1-3 (left out of the export: free has no levels)");
        expect(status).not.toMatch(/Not yet said[^\n]*levels/);
        // The chats with the co-author, copied as text and kept by the table, stay in the campaign (T-482).
        mkdirSync(join(folder, "sessions", "table-chats"), { recursive: true });
        writeFileSync(join(folder, "sessions", "2026-12-06 claude-code 7dfe1e5a.md"), "# 2026-12-06 · claude-code\n");
        writeFileSync(join(folder, "sessions", "table-chats", "2026-12-06 20-47-24.jsonl"), "{}\n");
        await ok("package", "export");
        const read = readAdventureZip(readFileSync(join(folder, "exports", "Il pozzo.adventure.zip")), "Il pozzo.adventure.zip");
        expect([...Object.keys(read.files), ...read.ignored].filter((path) => path.startsWith("sessions"))).toEqual([]);
        expect(read.manifest.levels).toBeUndefined();
        expect(read.manifest).toMatchObject({ party: "4" });
    });

    it("written wrongly by hand, are each a problem of validate with how to fix it, and the others still read", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        appendFileSync(join(folder, "campaign.yaml"), "adventure:\n  levels: many\n  colour: red\n  party: 4\n");
        const problems = await ok("validate");
        expect(problems).toContain("- campaign.yaml: adventure levels:");
        expect(problems).toContain("- campaign.yaml: adventure has no entry colour.");
        expect(problems).toContain("Fix: set it again with config, setting adventure");
        expect(await ok("status")).toContain("For whoever runs it: party 4");
    });

    it("keep a comma in a value, parting two entries only before an entry's name and a colon", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        await ok("config", "adventure", "length: una sessione, 3-4 ore");
        await ok("config", "adventure", "author: Rossi, Mario");
        expect(await ok("status")).toContain("For whoever runs it: length una sessione, 3-4 ore · by Rossi, Mario");
        await ok("config", "adventure", "party: 4 characters, length: 2 sessions");
        expect(await ok("status")).toContain("For whoever runs it: party 4 characters · length 2 sessions · by Rossi, Mario");
        await ok("config", "adventure", "author: 'Bianchi, Anna'");
        expect(await ok("status")).toContain("by Bianchi, Anna");
        const refusal = await refused("config", "adventure", "colour: red, party: 3");
        expect(refusal).toContain("adventure has no entry colour.");
        expect(refusal).not.toContain("quotes");
    });

    it("are what config lists, with the adventure's settings and of the game's only those set", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake");
        const listed = await ok("config");

        for (const name of ["name", "kind", "language", "system", "premise", "adventure"]) {
            expect(listed).toMatch(new RegExp(`^${name}:`, "m"));
        }

        expect(listed).not.toMatch(/^(difficulty|lethality|saves|mentor):/m);
        await ok("config", "mentor", "hints");
        expect(await ok("config")).toMatch(/^mentor:/m);
    });

    it("offer free for what it is, and the systems to install for the author", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing");
        const status = await ok("status");
        expect(status).toContain("Once you have agreed how you work together, ask the author for the game system first, offering free (free play, without a game system) and those installed");
        expect(status).toContain("Game systems to install, if the author wants one: ");
        expect(status).toContain("Install the one chosen with package install and its name, then set it with config system.");
        expect(status).not.toContain("player character");
    });

    it("take the pages of what came in through package install into the export, the campaign being the adventure", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place");
        await opening();
        await bring("From the well notes, CC BY 4.0.", { "world/places/Pozzo.md": "A well that whispers.\n" });
        const exported = await ok("package", "export");
        const read = readAdventureZip(readFileSync(join(folder, "exports", "Il pozzo.adventure.zip")), "Il pozzo.adventure.zip");
        expect(Object.keys(read.files)).toEqual(expect.arrayContaining(["world/places/Guado.md", "world/places/Notes/Pozzo.md"]));
        expect(exported).not.toContain("Notes");
        // With the credit its own material asks for (ADV-7), under the new name the author gives its page too.
        expect(read.manifest.attribution).toBe("From the well notes, CC BY 4.0.");
        await ok("rename", "Pozzo", "Fonte");
        expect(await credit()).toBe("From the well notes, CC BY 4.0.");
    });

    it("give each credit once, the game system's that what came in gives already too, and that of layers alone (ADV-7)", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place", "--text", "Home of a [[Bog Hound]].");
        await opening();
        const system = await credit() ?? "";
        expect(system).not.toBe("");
        const layer = { "layers/fake/world/creatures/Bog Hound.md": "---\ngrit: 12/12\n---\nA bigger hound.\n" };
        await bring(`"${system}\\n\\nFrom the hounds' notes, CC BY 4.0."\nneeds: {system: fake}`, layer);
        const both = await credit() ?? "";
        expect(both.split(system)).toHaveLength(2);
        expect(both).toContain("Changes were made");
        expect(both).toContain("\n\nFrom the hounds' notes, CC BY 4.0.");
    });

    it("give the credit of a drawing that goes out, its page or not (ADV-7, GRD-7)", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place");
        await opening();
        await bring("Drawn by Ada, CC BY 4.0.\nsquare-kinds: {gallows: {like: pillar}}", { "world/places/Yard.md": "A yard.\n" });
        rmSync(join(folder, "world", "places", "Notes", "Yard.md"));
        expect(await credit()).toBe("Drawn by Ada, CC BY 4.0.");
        await ok("config", "square-kinds", "--remove", "gallows");
        expect(await credit()).toBeUndefined();
    });
});

describe("the author's view (AUT-6)", () => {
    /** The pages both kinds of campaign share: places on the map, one with a secret, a character and a creature with numbers, a planned quest. */
    async function pages(): Promise<void>
    {
        await ok("write", "Valle", "--type", "place", "--set", "kind=valley", "--set", "position=0 km E, 0 km N");
        await ok("write", "Guado", "--type", "place", "--set", "kind=ford", "--set", "position=2 km E, 1 km N", "--in", "Valle", "--text", "Un guado basso.");
        await ok("write", "Guado#Sotto", "--text", "> [!secret]\n> Un pozzo sotto il guado.");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--set", "grit=7/9", "--set", "guard=4", "--text", "Una traghettatrice.");
        await ok("write", "Lupo", "--type", "creature", "--set", "grit=5/5", "--text", "Un lupo grigio.");
        await ok("write", "Il pozzo", "--type", "quest", "--set", "status=planned", "--text", "Scendere nel pozzo.\n\n- [ ] Trovare la corda");
    }

    async function view(...args: string[]): Promise<Record<string, unknown>>
    {
        return JSON.parse(await ok("view", ...args, "--json")) as Record<string, unknown>;
    }

    /** The settings view gives, each with its name, what it is and what its values mean. */
    async function settings(): Promise<{ name: string; about: string; choices?: { means?: string; }[]; }[]>
    {
        return (await view("--settings")).settings as { name: string; about: string; choices?: { means?: string; }[]; }[];
    }

    it("gives an author only the settings an author has, with the co-author where a game has the master, and a game what it gave", async () => {
        // In a git repository, for git's settings, which show only there.
        mkdirSync(join(folder, ".git"));
        const own = await settings();
        expect(own.map((setting) => setting.name)).toEqual(["pictures", "pictures-by", "language", "git", "git-sessions"]);
        expect(own.find((setting) => setting.name === "git")?.about).toBe("what the engine does with git, as this adventure's folder is a git repository");
        expect(own.find((setting) => setting.name === "git")?.choices?.map((choice) => choice.means)).toContain("a commit at the start of each session");
        expect(own.find((setting) => setting.name === "language")?.about).toBe("the language the co-author writes in, and the page's too when it is translated");
        expect(own.find((setting) => setting.name === "pictures-by")?.choices?.map((choice) => choice.means)).toContain("RPG Engine makes them with ElevenLabs, from your ElevenLabs plan, once you connect it below");
        expect(JSON.stringify(own)).not.toMatch(/master|campaign|scene/i);

        removeFolder(folder);
        folder = makeTempFolder();
        context = testContext(folder);
        mkdirSync(join(folder, ".git"));
        await ok("init", "--name", "Ferro", "--system", "fake", "--language", "en");
        const game = await settings();
        expect(game.map((setting) => setting.name)).toEqual(expect.arrayContaining(["difficulty", "saves", "mentor", "dice", "units", "voices", "pictures", "language", "git"]));
    });

    beforeEach(async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await pages();
    });

    it("lists every page in world, with nothing hidden", async () => {
        const world = await view("--world");
        expect((world.known as { name: string; }[]).map((entry) => entry.name)).toEqual(["Bruna", "Guado", "Lupo", "Valle"]);
    });

    it("gives a page whole, its secret in the clear, and says plainly when there is none", async () => {
        const page = await view("Guado");
        expect(page.text).toContain("Un guado basso.");
        expect(page.text).toContain("Un pozzo sotto il guado.");
        expect((await view("Guado#Sotto")).text).toContain("Un pozzo sotto il guado.");
        expect(await ok("view", "Nessuno")).toBe("No page is called Nessuno, in the adventure or in its game system.");
    });

    it("gives the numbers of a character, of a creature of the campaign and of one of the system", async () => {
        const values = (page: Record<string, unknown>): string[] => (page.sheet as { values: { field: string; }[]; }[]).flatMap((group) => group.values.map((value) => value.field));
        expect(values(await view("Bruna"))).toEqual(expect.arrayContaining(["grit", "guard"]));
        expect(values(await view("Lupo"))).toContain("grit");
        expect(values(await view("Bog Hound"))).toContain("grit");
    });

    it("has the planned quests in the journal, with their goals, and nothing of play", async () => {
        const journal = await view("--journal");
        expect(journal.quests).toEqual([expect.objectContaining({ name: "Il pozzo", status: "planned", goals: [{ text: "Trovare la corda", done: false }] })]);
        expect(journal).toMatchObject({ chapters: [], thoughts: [], book: [] });
    });

    it("draws every place on the map, with no party nor trail", async () => {
        const map = await view("--map");
        expect((map.places as { name: string; }[]).map((place) => place.name).sort()).toEqual(["Guado", "Valle"]);
        expect(map.party).toBeUndefined();
        expect(map.trail).toEqual([]);
        expect(await ok("view", "--map")).toContain("- Guado (ford)");
    });

    it("alone, says it is the author's, never none, with no party; setup has no mode", async () => {
        const overview = await view();
        expect(overview).toMatchObject({ kind: "overview", campaign: "Il pozzo", language: "en", writing: true, party: [], diary: [], rolls: [] });
        expect(overview.place).toBeUndefined();
        expect(await ok("view")).toContain("Il pozzo: an adventure being written.");

        const setup = await view("--setup");
        expect(setup).toMatchObject({ kind: "setup", writing: true, name: "Il pozzo", missing: [], questions: [] });
        expect(setup.mode).toBeUndefined();
    });

    it("refuses as and focus: there is no character's view", async () => {
        expect(await refused("view", "--as", "Bruna")).toContain("while an adventure is written there is no character's view: its author sees everything");
        expect(await refused("view", "--focus", "Bruna")).toContain("Leave focus out");
    });

    it("lists the player characters and the items with no text too, and not the documents", async () => {
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
        await ok("write", "Corda", "--type", "item");
        await ok("write", "Lettera", "--type", "item", "--set", "document=letter", "--text", "Vieni al guado.");
        const world = await view("--world");
        expect((world.known as { name: string; }[]).map((entry) => entry.name)).toEqual(["Bruna", "Corda", "Ettore", "Guado", "Lupo", "Valle"]);
        expect((world.documents as { name: string; }[]).map((entry) => entry.name)).toEqual(["Lettera"]);
    });

    it("keeps the comments, the author's notes, in a page's text, its introduction and a section", async () => {
        await ok("write", "Bruna", "--text", "Una traghettatrice. %%Sa del pozzo.%%\n\n## Barca\n\nVecchia. %%Da rifare.%%");
        expect((await view("Bruna")).text).toContain("%%Sa del pozzo.%%");
        expect((await view("Bruna#Barca")).text).toContain("%%Da rifare.%%");
        expect((await view("--world")).known).toEqual(expect.arrayContaining([expect.objectContaining({ name: "Bruna", summary: "Una traghettatrice. %%Sa del pozzo.%%" })]));
    });

    it("has the deadlines of the planned quests in the calendar", async () => {
        await ok("write", "Il pozzo", "--set", "deadline=day 5, 18:00");
        expect(((await view("--world")).calendar as { deadlines: unknown[]; }).deadlines).toEqual([expect.objectContaining({ quest: "Il pozzo", day: 5 })]);
    });

    it("takes a picture from the page for any page of the campaign", async () => {
        const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const dashboard = await startDashboard({ ...context, files: session }, session, { ports: [0] });

        try {
            const port = Number(new URL(dashboard?.url ?? "").port);
            const answer = await new Promise<{ status: number; body: string; }>((done, fail) => {
                const headers = { origin: `http://127.0.0.1:${port}`, "x-file-name": "mine.png" };
                const sent = request({ host: "127.0.0.1", port, path: "/api/picture?page=Guado", method: "POST", headers }, (response) => {
                    let text = "";
                    response.setEncoding("utf8");
                    response.on("data", (chunk: string) => (text += chunk));
                    response.on("end", () => done({ status: response.statusCode ?? 0, body: text }));
                });
                sent.on("error", fail).end(png);
            });
            expect(answer).toEqual({ status: 200, body: JSON.stringify({ page: "Guado" }) });
            expect(existsSync(join(folder, "images", "Guado.png"))).toBe(true);
        } finally {
            await dashboard?.close();
            session.close();
        }
    });

    it("leaves a game with the same pages hiding what its player character does not know", async () => {
        removeFolder(folder);
        folder = makeTempFolder();
        context = testContext(folder);
        await ok("init", "--name", "Ferro", "--system", "fake", "--language", "en");
        await pages();
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--in", "Guado");

        expect((await view("--world")).known).toEqual([expect.objectContaining({ name: "Guado" }), expect.objectContaining({ name: "Valle" })]);
        const guado = await view("Guado");
        expect(guado.text).toContain("Un guado basso.");
        expect(guado.text).not.toContain("pozzo");
        expect(await view("Bruna")).toMatchObject({ kind: "unknown" });
        expect((await view("--journal")).quests).toEqual([]);
        expect((await view()).writing).toBeUndefined();

        // The player's world leaves out the player character and an item with no text; comments are dropped; a planned quest has no deadline in the calendar.
        await ok("write", "Corda", "--type", "item", "--in", "Guado");
        await ok("write", "Guado", "--text", "Un guado basso. %%Nota del master.%%");
        await ok("write", "Il pozzo", "--set", "deadline=day 5, 18:00");
        const world = await view("--world");
        const known = (world.known as { name: string; }[]).map((entry) => entry.name);
        expect(known).not.toContain("Ettore");
        expect(known).not.toContain("Corda");
        expect((await view("Guado")).text).not.toContain("Nota del master");
        expect((world.calendar as { deadlines: unknown[]; }).deadlines).toEqual([]);
    });
});

describe("counters and stacks set by write where nothing is played (AUT-5)", () => {
    it("takes a counter's and a stack's new value in a campaign for writing", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "it");
        await ok("write", "La marea", "--type", "event", "--set", "clock=2/6");
        await ok("write", "La marea", "--set", "clock=0/6");
        expect(file("world/events/La marea.md")).toContain("clock: 0/6");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--set", "hp=5/12", "--add", "inventory=[[Rushlight]] 7");
        await ok("write", "Bruna", "--set", "hp=12/12", "--set", "inventory=[[Rushlight]] 3");
        const bruna = file("world/characters/Bruna.md");
        expect(bruna).toContain("hp: 12/12");
        expect(bruna).toContain("[[Rushlight]] 3");
        const added = await refused("write", "Bruna", "--add", "inventory=[[Rushlight]] 2");
        expect(added).toContain('set its count with set, the whole list as it should be, such as set inventory=["[[Rushlight]] 5"]');
        expect(added).not.toContain("with change");
        const help = (await ok("write", "--help")).split("\n")[2];
        expect(help).toContain("Moving someone or something goes with move, what a character learns with reveal");
        expect(toolDescriptions(context).write).toContain("a counter and a stack's count are set here too, since nothing is played");
    });

    it("keeps a counter's maximum for a number alone, sets both from a whole value, and refuses another kind saying what write takes", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "it");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--set", "grit=5/12", "--set", "money=3 crown");
        await ok("write", "Bruna", "--set", "grit=8");
        expect(file("world/characters/Bruna.md")).toContain("grit: 8/12");
        await ok("write", "Bruna", "--set", "grit=8/20");
        expect(file("world/characters/Bruna.md")).toContain("grit: 8/20");

        const money = await refused("write", "Bruna", "--set", "money=tanti");
        expect(money).toContain("Bruna's money holds money: write sets it here, where nothing is played, to a value of its kind, such as set money=3 crown.");
        expect(money).not.toContain("change");
        const counter = await refused("write", "Bruna", "--set", "grit=molto");
        expect(counter).toContain("such as set grit=8/20, or a number alone, which keeps the maximum.");
        expect(counter).not.toContain("change");
    });

    it("refuses them as before in a game, sending to change", async () => {
        await ok("init", "--name", "Ferro", "--system", "fake", "--language", "it");
        await ok("write", "La marea", "--type", "event", "--set", "clock=2/6");
        expect(await refused("write", "La marea", "--set", "clock=0/6")).toContain("use change");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--add", "inventory=[[Rushlight]] 7");
        expect(await refused("write", "Bruna", "--set", "inventory=[[Rushlight]] 3")).toContain("a stack's count changes with change");
        // A number alone for a counter is refused as before, and money's sentence names what to sets the purse.
        await ok("write", "Bruna", "--set", "grit=5/12", "--set", "money=3 crown");
        expect(await refused("write", "Bruna", "--set", "grit=8")).toContain('use change, page "Bruna", field grit, to 8');
        expect(file("world/characters/Bruna.md")).toContain("grit: 5/12");
        expect(await refused("write", "Bruna", "--set", "money=tanti")).toContain("by adds coins, to a value sets the purse.");
        expect(toolDescriptions(context).write).toContain("what a character learns with reveal, conditions and forms with effect");
    });
});

describe("what the adventure still lacks (AUT-7)", () => {
    const noOpening = "an opening page, tagged opening, with start naming the starting place";

    it("says each gap in status, those the export waits for so, and drops each once mended", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        const first = await ok("status");
        expect(first).toContain(`Still to write, as the author chooses it: a quest, with its goal and its steps; last, ${noOpening}.`);
        expect(first).toContain(`The export waits for: ${noOpening}; it will go out titled "Il pozzo".`);
        expect(first.indexOf("Not yet said for whoever runs it")).toBeLessThan(first.indexOf("Still to write"));
        expect(first).not.toMatch(/Still to write[^\n]*the party/);

        // The adventure's area, its map of its own (D-636), so that no place lacks a position here.
        await ok("write", "Guado", "--type", "place", "--set", "map=own", "--text", "Un guado basso.");
        await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]");
        let status = await ok("status");
        expect(status).toContain('The export waits for: a start on the opening Inizio, naming the starting place; it will go out titled "Il pozzo".');
        expect(status).toContain("the text of the opening Inizio");
        expect(status).toContain("links in the opening Inizio to the pages to read first");
        // The opening is written last (AUT-7): its gaps close the line, the first said so.
        expect(status).toContain(
            "Still to write, as the author chooses it: a quest, with its goal and its steps; last, a start on the opening Inizio, naming the starting place; "
                + "the text of the opening Inizio: the situation, the hooks, what happens if no one steps in; links in the opening Inizio to the pages to read first; "
                + "a secret in the opening Inizio: every truth the characters may find out, a line each, linking the pages that lead to it.",
        );
        expect(status).not.toContain("(the export waits for it)");

        await ok("write", "Inizio", "--set", "start=[[Lago]]");
        status = await ok("status");
        expect(status).toContain('The export waits for: a place page for Lago, which the opening Inizio starts in; it will go out titled "Il pozzo".');
        expect(status).toContain("a page for Lago, which Inizio links: ask the author who or what it is");

        await ok("write", "Inizio", "--set", "start=[[Guado]]", "--text", "Al guado, [[Mirta]] aspetta.\n\n> [!secret] Verità\n> Il pozzo parla.");
        status = await ok("status");
        expect(status).toContain('Nothing stops the export: it goes out titled "Il pozzo".');
        // A link to a page still to write is no page to read first.
        expect(status).toContain(
            "Still to write, as the author chooses it: a quest, with its goal and its steps; a page for Mirta, which Inizio links: ask the author who or what it is; "
                + "last, links in the opening Inizio to the pages to read first.",
        );

        await ok("write", "Mirta", "--type", "character", "--set", "role=npc");
        await ok("write", "Il pozzo", "--type", "quest", "--set", "status=planned", "--text", "Scendere nel pozzo.");
        expect(await ok("status")).toContain("Still to write, as the author chooses it: the steps of the quest Il pozzo, as goals to tick (- [ ] …).");
        await ok("write", "Il pozzo", "--text", "Scendere nel pozzo.\n\n- [ ] Trovare la corda");
        status = await ok("status");
        expect(status).not.toContain("Still to write");
        expect(status).toContain('Nothing stops the export: it goes out titled "Il pozzo".');
        // Mirta matters, as the opening links her, yet her voice and her secret are the document's to show, never status's.
        expect(status).not.toContain("voice");
    });

    it("names in status the title the export goes out with, the campaign's name as config name changes it", async () => {
        await ok("init", "--name", "campagna", "--kind", "writing", "--system", "fake", "--language", "en");
        expect(await ok("status")).toContain(`The export waits for: ${noOpening}; it will go out titled "campagna".`);
        await ok("config", "name", "Il pozzo che parla");
        await ok("write", "Guado", "--type", "place");
        await opening();
        expect(await ok("status")).toContain('Nothing stops the export: it goes out titled "Il pozzo che parla".');
    });

    it("refuses the export without an opening, or with a start that names no place, and lets it go once they are there", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place");
        const none = await refused("package", "export");
        expect(none).toContain(`The export waits for ${noOpening}: without them no one can run the adventure.`);
        expect(none).toContain("set tags=[opening], set start=[[<place>]]");
        expect(existsSync(join(folder, "exports"))).toBe(false);

        await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Lago]]");
        expect(await refused("package", "export")).toContain("The export waits for a place page for Lago, which the opening Inizio starts in");
        await ok("write", "Inizio", "--set", "start=[[Guado]]");
        await ok("package", "export");
        expect(existsSync(join(folder, "exports", "Il pozzo.adventure.zip"))).toBe(true);
    });

    it("asks the adventure's area with its own map, then every place's position on it, never the area's, a road's or a room's held by a placed one (D-636)", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "free", "--language", "en");
        await ok("write", "Porto", "--type", "place", "--text", "Moli e reti.");
        await ok("write", "Sala", "--type", "place", "--text", "Tavoli.");
        await ok("write", "Villa", "--type", "place", "--text", "Una villa.", "--add", "contains=[[Sala]]");
        let status = await ok("status");
        expect(status).toContain("the adventure's area, a place that holds all its places");
        expect(status).not.toContain("the position of");
        await ok("write", "Vandermer", "--type", "place", "--set", "map=own", "--text", "La città.", "--add", "contains=[[Porto]]", "--add", "contains=[[Villa]]");
        status = await ok("status");
        expect(status).not.toContain("the adventure's area");
        expect(status).toContain("the position of Porto on the adventure's map");
        expect(status).toContain("the position of Villa on the adventure's map");
        expect(status).not.toContain("the position of Vandermer");
        await ok("write", "Villa", "--set", "position=300 m NE of [[Porto]]");
        status = await ok("status");
        expect(status).not.toContain("the position of Porto");
        expect(status).not.toContain("the position of Villa");
        expect(status).not.toContain("the position of Sala");
    });

    it("asks the map of a place where a fight may happen, a creature or a fighter in it, until its map block is drawn (D-635)", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "free", "--language", "en");
        await ok("write", "Lupo", "--type", "creature", "--text", "Un lupo grigio.");
        await ok("write", "Oste", "--type", "character", "--set", "role=npc");
        await ok("write", "Bandito", "--type", "character", "--set", "role=npc", "--set", "tags=[fights]");
        await ok("write", "Cantina", "--type", "place", "--text", "Botti e buio. Tre [[Lupo|lupi]] dormono fra le botti.");
        await ok("write", "Sala", "--type", "place", "--text", "Tavoli e fumo.", "--add", "contains=[[Oste]]");
        await ok("write", "Cortile", "--type", "place", "--text", "Fango.", "--add", "contains=[[Bandito]]");
        const status = await ok("status");
        expect(status).toContain("the map of Cantina, where a fight may happen");
        expect(status).toContain("the map of Cortile, where a fight may happen");
        expect(status).not.toContain("the map of Sala");
        await ok("write", "Cantina", "--text", "Botti e buio.\n\n## Mappa\n\n```map\n###\n#b#\n#+#\n\nb Botte: barrel\n```");
        expect(await ok("status")).not.toContain("the map of Cantina");
    });

    it("counts a creature without numbers where the system has them, never one from the system's, never a character, and none in free play", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Lupo", "--type", "creature", "--text", "Un lupo grigio.");
        await ok("write", "Segugio", "--type", "creature", "--set", "creature=[[Bog Hound]]");
        await ok("write", "Oste", "--type", "character", "--set", "role=npc");
        let status = await ok("status");
        expect(status).toContain("the numbers of the creature Lupo, its own or from a creature of the game system");
        expect(status).not.toContain("creature Segugio");
        expect(status).not.toContain("Oste");
        await ok("write", "Lupo", "--set", "grit=5/5");
        expect(await ok("status")).not.toContain("numbers of the creature");
        // A character who may fight is asked numbers once tagged so, their own or a creature's of the system (D-634 (3)).
        await ok("write", "Oste", "--set", "tags=[fights]");
        await ok("write", "Bandito", "--type", "character", "--set", "role=npc", "--set", "tags=[fights]", "--set", "creature=[[Bog Hound]]");
        status = await ok("status");
        expect(status).toContain("the numbers of Oste, who may fight, their own or from a creature of the game system");
        expect(status).not.toContain("numbers of Bandito");
        await ok("write", "Oste", "--set", "grit=4/4");
        expect(await ok("status")).not.toContain("who may fight");

        removeFolder(folder);
        folder = makeTempFolder();
        context = testContext(folder);
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "free", "--language", "en");
        await ok("write", "Lupo", "--type", "creature", "--text", "Un lupo grigio.");
        status = await ok("status");
        expect(status).toContain("Still to write");
        expect(status).not.toContain("numbers of the creature");
    });

    it("counts a name cited without a page as work to do, never as a problem, where a game still reports the broken link", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place", "--text", "Qui [[Mirta]] e [[Nadia]] aspettano; [[mirta]] ha la barca.");
        const status = await ok("status");
        expect(status).toContain("a page for Mirta, which Guado links: ask the author who or what it is");
        expect(status).not.toMatch(/problems? in the campaign/);
        expect((JSON.parse(await ok("view", "--json")) as { problems: number; }).problems).toBe(0);
        expect(await ok("validate")).toBe("No problems.\n2 names are cited without a page yet: status lists them, as pages still to write.");
        await ok("write", "Mirta", "--type", "character", "--set", "role=npc");
        await ok("write", "Nadia", "--type", "character", "--set", "role=npc");
        expect(await ok("validate")).toBe("No problems.");

        removeFolder(folder);
        folder = makeTempFolder();
        context = testContext(folder);
        await ok("init", "--name", "Ferro", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place", "--text", "Qui [[Mirta]] aspetta.");
        const game = await rpg("validate");
        expect(game.output).toContain("The text links to [[Mirta]], which does not exist.");
        expect(game.output).not.toContain("cited without a page");
    });

    it("counts a name cited without a page once however it is written, naming every page that cites it", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place", "--text", "Qui [[Mirta]] aspetta; [[mirta]] ha la barca.");
        await ok("write", "Valle", "--type", "place", "--text", "[[Mirta]] viene da qui.");
        const status = await ok("status");
        expect(status.match(/a page for Mirta/gi)).toHaveLength(1);
        expect(status).toContain("a page for Mirta, which Guado and Valle link: ask the author who or what it is");
        const gaps = (JSON.parse(await ok("view", "--adventure", "--json")) as { chapters: { entries: { gaps: { code: string; page?: string; values?: Record<string, string>; }[]; }[]; }[]; })
            .chapters.flatMap((chapter) => chapter.entries.flatMap((entry) => entry.gaps)).filter((gap) => gap.code === "no-page");
        expect(gaps).toEqual([expect.objectContaining({ page: "Guado", values: { name: "Mirta", pages: "Guado; Valle" } })]);
        expect(await ok("validate")).toContain("1 name is cited without a page yet");
    });

    it("counts a quest's giver written without a link among those who matter", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc");
        await ok("write", "Il pozzo", "--type", "quest", "--set", "status=planned", "--set", "giver=Bruna", "--text", "Scendere nel pozzo.\n\n- [ ] Trovare la corda");
        const read = JSON.parse(await ok("view", "--adventure", "--json")) as { chapters: { id: string; entries: { name: string; matters?: true; gaps: { code: string; }[]; }[]; }[]; };
        const bruna = read.chapters.find((chapter) => chapter.id === "people")?.entries.find((entry) => entry.name === "Bruna");
        expect(bruna).toMatchObject({ matters: true });
        expect(bruna?.gaps.map((gap) => gap.code)).toEqual(["no-voice", "no-secret"]);
    });

    it("says a start that names a page of another type is no place, in status and in the export's refusal, never asking for a second page", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc");
        await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Bruna]]");
        const said = "a place for start on the opening Inizio: Bruna is a character, and start names the place the adventure starts in";
        const status = await ok("status");
        expect(status).toContain(`The export waits for: ${said}; it will go out titled "Il pozzo".`);
        expect(status).not.toContain("a place page for Bruna");
        expect(await refused("package", "export")).toContain(`The export waits for ${said}`);
        const read = JSON.parse(await ok("view", "--adventure", "--json")) as { chapters: { id: string; entries: { gaps: { code: string; values?: Record<string, string>; }[]; }[]; }[]; };
        expect(read.chapters[0].entries[0].gaps).toEqual(expect.arrayContaining([expect.objectContaining({ code: "start-not-a-place", values: { start: "Bruna", type: "character" } })]));
    });

    it("takes the first by name of two pages tagged opening everywhere, says so, and lets the export go", async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("write", "Guado", "--type", "place", "--text", "Un guado basso.");
        await ok("write", "Lago", "--type", "place", "--text", "Un lago.");
        await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Guado]]");
        await ok("write", "Alba", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Lago]]");
        const status = await ok("status");
        expect(status).toContain("Opening: Alba, starting in Lago");
        expect(status).toContain("the tag opening on one page alone, where Alba and Inizio have it: the adventure opens with Alba");
        expect(status).toContain('Nothing stops the export: it goes out titled "Il pozzo".');
        const read = JSON.parse(await ok("view", "--adventure", "--json")) as { chapters: { id: string; entries: { name: string; gaps: { code: string; values?: Record<string, string>; }[]; }[]; }[]; };
        expect(read.chapters[0].entries.map((entry) => entry.name)).toEqual(["Alba"]);
        expect(read.chapters[0].entries[0].gaps).toEqual(expect.arrayContaining([expect.objectContaining({ code: "two-openings", values: { pages: "Alba; Inizio" } })]));
        await ok("package", "export");
        expect(readAdventureZip(readFileSync(join(folder, "exports", "Il pozzo.adventure.zip")), "Il pozzo.adventure.zip").manifest).toMatchObject({ opening: "Alba", start: "Lago" });
    });
});

describe("the adventure's document (AUT-8)", () => {
    type Chapter = { id: string; entries: Record<string, unknown>[]; gaps: { code: string; }[]; };

    async function document(): Promise<{ chapters: Chapter[]; gaps: { code: string; values?: Record<string, string>; }[]; title: string; }>
    {
        return JSON.parse(await ok("view", "--adventure", "--json")) as { chapters: Chapter[]; gaps: { code: string; }[]; title: string; };
    }

    const names = (chapter: Chapter | undefined): unknown[] => (chapter?.entries ?? []).map((entry) => entry.name);
    const pages = ["Valle", "Guado", "Borgo", "Mulino", "Inizio", "Bruna", "Oste", "Gilda", "Lupo", "Il pozzo", "La marea", "Lettera", "Corda", "Leggenda"];

    beforeEach(async () => {
        await ok("init", "--name", "Il pozzo", "--kind", "writing", "--system", "fake", "--language", "en");
        await ok("config", "premise", "Un pozzo che parla.");
        await ok("write", "Borgo", "--type", "place", "--text", "Un borgo.");
        await ok("write", "Mulino", "--type", "place", "--in", "Borgo", "--text", "Un mulino.");
        await ok("write", "Valle", "--type", "place", "--text", "Una valle.");
        await ok("write", "Guado", "--type", "place", "--in", "Valle", "--text", "Un guado basso.");
        await ok("write", "Guado#Sotto", "--text", "> [!secret]\n> Un pozzo sotto il guado.");
        await ok("write", "Inizio", "--type", "topic", "--set", "tags=[opening]", "--set", "start=[[Guado]]", "--text", "Al guado, [[Bruna]] aspetta.\n\n> [!secret] Verità\n> Il pozzo parla.");
        await ok("write", "Bruna", "--type", "character", "--set", "role=npc", "--text", "Una traghettatrice.");
        await ok("write", "Oste", "--type", "character", "--set", "role=npc", "--text", "Un oste.");
        await ok("write", "Gilda", "--type", "faction", "--text", "I barcaioli.");
        await ok("write", "Lupo", "--type", "creature", "--set", "grit=5/5", "--text", "Un lupo grigio.");
        await ok("write", "Il pozzo", "--type", "quest", "--set", "status=planned", "--set", "giver=[[Bruna]]", "--text", "Scendere nel pozzo.\n\n- [ ] Trovare la corda");
        await ok("write", "La marea", "--type", "event", "--set", "clock=2/6", "--text", "Il fiume sale.");
        await ok("write", "Lettera", "--type", "item", "--set", "document=letter", "--text", "Vieni al guado.");
        await ok("write", "Corda", "--type", "item", "--text", "Una corda lunga.");
        await ok("write", "Leggenda", "--type", "topic", "--text", "Si dice che il pozzo parli.");
    });

    it("has the chapters in order, each with what it holds, and every page of the campaign in one of them (D-634 (2))", async () => {
        const read = await document();
        const chapter = (id: string): Chapter | undefined => read.chapters.find((one) => one.id === id);
        expect(read.title).toBe("Il pozzo");
        expect(read.chapters.map((one) => one.id)).toEqual(["opening", "quests", "people", "places", "events", "creatures", "items", "documents", "secrets", "other"]);
        expect(chapter("opening")?.entries).toEqual([expect.objectContaining({ name: "Inizio", start: "Guado", readFirst: ["Bruna"] })]);
        expect(chapter("quests")?.entries).toEqual([expect.objectContaining({ name: "Il pozzo", goals: [{ text: "Trovare la corda", done: false }] })]);
        expect(names(chapter("people"))).toEqual(["Bruna", "Oste", "Gilda"]);
        expect(names(chapter("places"))).toEqual(["Valle", "Guado", "Borgo", "Mulino"]);
        expect(chapter("places")?.entries[1]).toMatchObject({ name: "Guado", start: true, within: ["Valle"] });
        expect(names(chapter("events"))).toEqual(["La marea"]);
        expect(names(chapter("creatures"))).toEqual(["Lupo"]);
        expect(names(chapter("documents"))).toEqual(["Lettera"]);
        expect(names(chapter("items"))).toEqual(["Corda"]);
        expect(names(chapter("other"))).toEqual(["Leggenda"]);
        expect(chapter("secrets")?.entries.map((entry) => `${String(entry.page)}#${String(entry.name)}`)).toEqual(["Inizio#Verità", "Guado#Sotto"]);

        const held = read.chapters.filter((one) => one.id !== "secrets").flatMap(names);
        expect([...held].sort()).toEqual([...pages].sort());
        expect(read.gaps.map((gap) => gap.values?.entry)).toEqual(["party", "levels", "length", "content"]);

        const text = await ok("view", "--adventure");
        expect(text).toContain("Opening (1): Inizio");
        expect(text).toContain("Places (4): Valle, Guado, Borgo, Mulino");
        expect(text).toContain("  - still to write: a line in voice on how Bruna speaks");
    });

    it("gives a page whole with its secret and numbers, and the gaps of a character who matters to him alone", async () => {
        const read = await document();
        const people = read.chapters.find((one) => one.id === "people")?.entries ?? [];
        const places = read.chapters.find((one) => one.id === "places")?.entries ?? [];
        const creatures = read.chapters.find((one) => one.id === "creatures")?.entries ?? [];
        expect(String(places.find((entry) => entry.name === "Guado")?.text)).toMatch(/Un guado basso\.[\s\S]*Un pozzo sotto il guado\./);
        expect(read.chapters.find((one) => one.id === "secrets")?.entries).toEqual(expect.arrayContaining([expect.objectContaining({ page: "Guado", text: expect.stringContaining("Un pozzo sotto il guado.") as unknown })]));
        expect(String(read.chapters[0].entries[0].text)).toContain("Il pozzo parla.");
        expect(JSON.stringify(creatures[0].sheet)).toContain("grit");

        const bruna = people.find((entry) => entry.name === "Bruna");
        expect(bruna).toMatchObject({ matters: true });
        expect((bruna?.gaps as { code: string; }[]).map((gap) => gap.code)).toEqual(["no-voice", "no-secret"]);
        expect(people.find((entry) => entry.name === "Oste")).toMatchObject({ gaps: [] });
        // A faction is asked its secret, whether it matters or not, and never a voice.
        expect(people.find((entry) => entry.name === "Gilda")?.gaps).toEqual([expect.objectContaining({ code: "no-secret", values: { type: "faction" }, text: "a secret of the faction Gilda: what it wants, fears and hides" })]);

        await ok("write", "Bruna", "--set", "voice=Parla piano, a frasi brevi.", "--text", "Una traghettatrice.\n\n> [!secret] Parte\n> Vuole il pozzo chiuso.");
        const mended = (await document()).chapters.find((one) => one.id === "people")?.entries.find((entry) => entry.name === "Bruna");
        expect(mended).toMatchObject({ voice: "Parla piano, a frasi brevi.", gaps: [] });
        await ok("write", "Gilda", "--text", "I barcaioli.\n\n> [!secret] Patto\n> Pagano il pozzo.");
        expect((await document()).chapters.find((one) => one.id === "people")?.entries.find((entry) => entry.name === "Gilda")).toMatchObject({ gaps: [] });
    });

    it("gives the events in the order a master needs them: by date, then by the fullest clock, then by name", async () => {
        await ok("write", "La fiera", "--type", "event", "--set", "date=day 3");
        await ok("write", "Il diluvio", "--type", "event", "--set", "clock=5/6");
        await ok("write", "Voci", "--type", "event", "--text", "Si dice che il pozzo parli.");
        await ok("write", "L'eclissi", "--type", "event", "--set", "date=day 1, 20:00");
        await ok("write", "Alba", "--type", "event");
        const events = (await document()).chapters.find((one) => one.id === "events");
        expect(names(events)).toEqual(["L'eclissi", "La fiera", "Il diluvio", "La marea", "Alba", "Voci"]);
    });

    it("keeps its empty chapters, says what each lacks there, and leaves other out with nothing in it", async () => {
        removeFolder(folder);
        folder = makeTempFolder();
        context = testContext(folder);
        await ok("init", "--name", "Vuota", "--kind", "writing", "--system", "fake", "--language", "en");
        const read = await document();
        expect(read.chapters.map((one) => one.id)).toEqual(["opening", "quests", "people", "places", "events", "creatures", "items", "documents", "secrets"]);
        expect(read.chapters.every((one) => one.entries.length === 0)).toBe(true);
        expect(read.chapters[0].gaps.map((gap) => gap.code)).toEqual(["no-opening"]);
        expect(read.chapters[1].gaps.map((gap) => gap.code)).toEqual(["no-quest"]);
    });

    it("gives each page its type, none for a free page, a place its text whole, and an event its clock as the journal gives a quest's", async () => {
        writeFileSync(join(folder, "world", "Appunti.md"), "Idee sparse.\n");
        await ok("write", "La marea", "--set", "clock-name=Il fiume rompe gli argini");
        const read = await document();
        const entry = (id: string, name: string): Record<string, unknown> | undefined => read.chapters.find((one) => one.id === id)?.entries.find((one) => one.name === name);
        expect(entry("people", "Bruna")).toMatchObject({ type: "character" });
        expect(entry("people", "Gilda")).toMatchObject({ type: "faction" });
        expect(entry("items", "Corda")).toMatchObject({ type: "item" });
        expect(entry("other", "Appunti")).not.toHaveProperty("type");
        expect(entry("events", "La marea")).toMatchObject({ type: "event", clock: { value: 2, max: 6, name: "Il fiume rompe gli argini" } });
        expect(entry("people", "Oste")).not.toHaveProperty("clock");
        expect(entry("places", "Mulino")).toMatchObject({ text: "Un mulino." });
    });

    it("marks the page tagged opening in the author's world list", async () => {
        const world = JSON.parse(await ok("view", "--world", "--json")) as { known: { name: string; opening?: true; }[]; };
        expect(world.known.filter((one) => one.opening === true).map((one) => one.name)).toEqual(["Inizio"]);
        await ok("write", "Inizio", "--set", "tags=[]");
        const after = JSON.parse(await ok("view", "--world", "--json")) as { known: { opening?: true; }[]; };
        expect(after.known.some((one) => one.opening === true)).toBe(false);
    });

    it("puts the opening page in its chapter alone, whatever else it is, and its gaps there once", async () => {
        await ok("write", "Inizio", "--set", "tags=[]");
        await ok("write", "Avvio", "--type", "quest", "--set", "status=planned", "--set", "tags=[opening]", "--set", "start=[[Guado]]", "--text", "Al guado, [[Bruna]] aspetta.");
        const read = await document();
        const held = read.chapters.filter((one) => one.id !== "secrets").flatMap(names);
        expect(held.filter((name) => name === "Avvio")).toHaveLength(1);
        expect(names(read.chapters.find((one) => one.id === "opening"))).toEqual(["Avvio"]);
        const gaps = read.chapters.flatMap((chapter) => chapter.entries.flatMap((entry) => entry.gaps as { code: string; }[]));
        expect(gaps.filter((gap) => gap.code === "quest-no-steps")).toHaveLength(1);
    });

    it("has every quest page among its quests, one with no status or an unknown one as planned", async () => {
        writeFileSync(join(folder, "world", "quests", "Senza stato.md"), "- [ ] Cercare\n");
        writeFileSync(join(folder, "world", "quests", "Strano.md"), "---\nstatus: someday\n---\n- [ ] Aspettare\n");
        const quests = (await document()).chapters.find((one) => one.id === "quests");
        expect(quests?.entries.map((entry) => [entry.name, entry.status])).toEqual(expect.arrayContaining([["Senza stato", "planned"], ["Strano", "planned"], ["Il pozzo", "planned"]]));
        expect(names((await document()).chapters.find((one) => one.id === "other"))).toEqual(["Leggenda"]);
    });

    it("names a secret with no name nor section by its number, and gives a secret nested in another without the callout's marks", async () => {
        await ok("write", "Corda", "--text", "Una corda lunga.\n\n> [!secret]\n> È marcia.\n\n> [!secret] Nodo\n> Un nodo.\n> > [!secret] Dentro\n> > Il nodo è un segno.");
        const secrets = (await document()).chapters.find((one) => one.id === "secrets")?.entries.filter((entry) => entry.page === "Corda");
        expect(secrets?.map((entry) => entry.name)).toEqual(["Secret 1", "Nodo"]);
        expect(secrets?.[1].text).toBe("Un nodo.\n**Dentro**\nIl nodo è un segno.");
    });

    it("reads first only the pages the opening links outside its secrets, while who matters counts those in its secrets too", async () => {
        await ok("write", "Inizio", "--text", "Al guado, [[Bruna]] aspetta.\n\n> [!secret] Verità\n> [[Oste]] avvelena il pozzo.");
        const read = await document();
        expect(read.chapters[0].entries[0]).toMatchObject({ readFirst: ["Bruna"] });
        expect(read.chapters.find((one) => one.id === "people")?.entries.find((entry) => entry.name === "Oste")).toMatchObject({ matters: true });

        await ok("write", "Inizio", "--text", "Al guado.\n\n> [!secret] Verità\n> [[Oste]] avvelena il pozzo.");
        expect((await document()).chapters[0].entries[0].gaps).toEqual(expect.arrayContaining([expect.objectContaining({ code: "opening-no-links" })]));
    });

    it("is refused in a game, and given alone", async () => {
        expect(await refused("view", "--adventure", "--map")).toContain("Give adventure alone");
        removeFolder(folder);
        folder = makeTempFolder();
        context = testContext(folder);
        await ok("init", "--name", "Ferro", "--system", "fake", "--language", "en");
        expect(await refused("view", "--adventure")).toContain("adventure is the document of a campaign for writing");
    });
});
