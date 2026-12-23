// The campaign's inbox (D-589 (2), (4)): the player's own files, attached in the chat of the page or put there; the engine lists them, shows the master a
// picture, gives a document's text a piece at a time, keeps what the page sends and takes them away, never reading a file out of the inbox.
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { existsSync, linkSync, mkdirSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { inboxFiles, inboxFolderFiles, keepInInbox } from "../src/commands/shared/campaign/inbox.ts";
import type { Context } from "../src/core/context.ts";
import { FileStore, withFiles } from "../src/core/store.ts";
import { createMcpServer } from "../src/server/mcp/server.ts";
import { tinyPdf } from "./pdf-fixture.ts";
import { inPlay, makeTempFolder, readLogFile, removeFolder, tableChat, testContext } from "./support.ts";

const png = Uint8Array.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0, 0, 0, 13]);
const svg = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M0 0h24v24H0z"/></svg>';

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
});

afterEach(() => removeFolder(folder));

describe("inbox", () => {
    it("lists the player's files, never a hidden one, and says so when there is none", async () => {
        expect(await ok("inbox")).toBe("The inbox is empty: the player attaches files in the chat of their dashboard, or puts them in the campaign's inbox folder.");
        put("ritratto.png", png);
        put("scheda.md", "# Ennio\n\nGuerriero.");
        put("scans/p1.png", png);
        put(".DS_Store", "x");
        put("desktop.ini", "x");
        put("archivio.zip", "PK");
        expect(await ok("inbox")).toBe(
            "In the inbox, the player's files: inbox/archivio.zip (2 bytes), inbox/ritratto.png (picture, 12 bytes), inbox/scheda.md (document, 19 bytes), "
                + "inbox/scans/p1.png (picture, 12 bytes). Look at one with inbox, file inbox/archivio.zip.",
        );
    });

    it("shows the master a picture with its answer, and an SVG as its code", async () => {
        put("ritratto.png", png);
        put("stemma.svg", svg);
        expect(await ok("inbox", "inbox/ritratto.png")).toBe(
            "inbox/ritratto.png is a picture (PNG, 12 bytes): it comes with this answer for you to see; called from code, pass it on with image(), never as text. If you see none, your app shows you no pictures from tools: "
                + "ask the player what it shows. For a page's picture: image, page <its name>, file inbox/ritratto.png; then remove it with inbox.",
        );
        // The same by its name alone.
        expect(await ok("inbox", "ritratto.png")).toContain("inbox/ritratto.png is a picture");
        expect(await ok("inbox", "stemma.svg")).toContain(`inbox/stemma.svg is a drawing as SVG code, the player's: \n\n${svg}`);
    });

    it("gives a picture to the MCP host as an image beside the text", async () => {
        put("ritratto.png", png);
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer(context, tableChat).connect(serverTransport);
        const client = new Client({ name: "test", version: "1.0.0" });
        await client.connect(clientTransport);
        const result = await client.callTool({ name: "inbox", arguments: { file: "inbox/ritratto.png" } });
        const content = result.content as { type: string; text?: string; data?: string; mimeType?: string; }[];
        expect(content[0].type).toBe("text");
        expect(content[0].text).toContain("is a picture (PNG");
        expect(content[1]).toEqual({ type: "image", data: Buffer.from(png).toString("base64"), mimeType: "image/png" });
        // A list has no picture.
        const listed = await client.callTool({ name: "inbox", arguments: {} });
        expect((listed.content as { type: string; }[]).filter((part) => part.type === "image")).toEqual([]);
        await client.close();
    });

    it("never closes the player's own file behind the master's screen, which covers only the master's lines before it (T-243)", async () => {
        put("scheda.md", "# Ennio\n\nGuerriero.");
        const screen = "The text above lies behind the master's screen";
        const lines: string[] = [];
        const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
        await createMcpServer({ ...context, news: () => ({ lines: lines.splice(0), restore: () => undefined }) }, tableChat).connect(serverTransport);
        const client = new Client({ name: "test", version: "1.0.0" });
        await client.connect(clientTransport);
        const texts = async (args: Record<string, unknown>): Promise<string[]> => ((await client.callTool({ name: "inbox", arguments: args })).content as { text?: string; }[]).flatMap((part) => (part.text === undefined ? [] : [part.text]));

        // Alone, the player's file has no screen at all.
        for (const args of [{ file: "inbox/scheda.md" }, {}]) {
            expect((await texts(args)).join("\n")).not.toContain(screen);
        }

        // With the master's own lines at its head, the screen comes after them and before the player's file.
        lines.push("Sul cruscotto il giocatore ha segnato la Torre Nera.");
        const answer = await texts({ file: "inbox/scheda.md" });
        expect(answer[0]).toBe("Sul cruscotto il giocatore ha segnato la Torre Nera.");
        expect(answer[1]).toContain(screen);
        expect(answer.slice(2).join("\n")).toMatch(/^inbox\/scheda\.md, the player's document, to read:/);
        // Any other answer still ends with it.
        expect((await client.callTool({ name: "status", arguments: {} })).content).toContainEqual(expect.objectContaining({ text: expect.stringContaining(screen) }));
        await client.close();
    });

    it("tells a picture too big to show, and what is neither a picture nor a document", async () => {
        const big = new Uint8Array(4 * 1024 * 1024);
        big.set(png);
        put("mappa.png", big);
        put("archivio.zip", "PK");
        expect(await ok("inbox", "mappa.png")).toContain("inbox/mappa.png is a picture too big to show you (4.0 MB, more than 3.5 MB)");
        expect(await ok("inbox", "archivio.zip")).toContain("inbox/archivio.zip is no picture or document the engine reads");
        put("finta.png", "<html>no</html>");
        expect(await refused("inbox", "finta.png")).toContain("finta.png is not a PNG, JPEG, WebP or SVG picture");
    });

    it("says in play that a tale the player brings has a place in the game, changing nothing prepared, and nothing of it before play (T-520)", async () => {
        const place = "What it says of the world, when the player wants it in the game, becomes what someone there tells, as far as the teller knows it: what you prepared stays as it is, and how much of the tale is true stays unsaid.";
        put("leggenda.md", "La campana suona da sola.");
        expect(await ok("inbox", "leggenda.md")).toMatch(new RegExp(`${place}$`));
        const before = makeTempFolder();

        try {
            const setup = testContext(before);
            await runCommandLine(["init", "--name", "Prima", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], setup);
            mkdirSync(join(before, "inbox"), { recursive: true });
            writeFileSync(join(before, "inbox", "leggenda.md"), "La campana suona da sola.");
            const read = await runCommandLine(["inbox", "leggenda.md"], setup);
            expect(read.output).toContain("La campana suona da sola.");
            expect(read.output).not.toContain("becomes what someone there tells");
        } finally {
            removeFolder(before);
        }
    });

    it("gives a document's text with the label of each part, and a long one a piece at a time", async () => {
        put("scheda.pdf", tinyPdf([{ text: "Ennio, guerriero di Guadoscuro" }, { text: "Forza 16, Destrezza 12" }]));
        const sheet = await ok("inbox", "inbox/scheda.pdf");
        expect(sheet).toMatch(
            /^inbox\/scheda\.pdf, the player's document, to read:\n\n\[p\. 1\]\nEnnio, guerriero di Guadoscuro\n\n\[p\. 2\]\nForza 16, Destrezza 12\n\nWhat it says of the world, when the player wants it in the game, becomes what someone there tells/,
        );
        const long = Array.from({ length: 140 }, (_, index) => `Paragrafo ${index + 1}. ${"parola ".repeat(60)}`).join("\n\n");
        put("romanzo.txt", long);
        const first = await ok("inbox", "romanzo.txt");
        expect(first).toMatch(/^inbox\/romanzo\.txt, piece 1 of \d, the player's document, to read:\n\n\[part 1\]\nParagrafo 1\./);
        expect(first).toContain("For the next: inbox, file inbox/romanzo.txt, piece 2.");
        const pieces = Number(/piece 1 of (\d)/.exec(first)?.[1]);
        const last = await ok("inbox", "romanzo.txt", "--piece", String(pieces));
        expect(last).toContain("Paragrafo 140.");
        expect(last).not.toContain("For the next");
        // What becomes of it in the game is said once, with its last piece (T-520).
        expect(first).not.toContain("becomes what someone there tells");
        expect(last).toContain("becomes what someone there tells");
        expect(await refused("inbox", "romanzo.txt", "--piece", String(pieces + 1))).toBe(`inbox/romanzo.txt has ${pieces} pieces: give piece 1 to ${pieces}. Nothing changed.`);
    });

    it("removes a file, with a hidden line in the log", async () => {
        put("ritratto.png", png);
        expect(await ok("inbox", "inbox/ritratto.png", "--remove")).toBe("inbox/ritratto.png is out of the inbox.");
        expect(existsSync(join(folder, "inbox", "ritratto.png"))).toBe(false);
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "inbox-removed", visibility: "hidden", data: { file: "inbox/ritratto.png" } });
        expect(await refused("inbox", "--remove")).toBe("Give the file with file, by its name as inbox lists it: call inbox alone to list them. Nothing changed.");
    });

    it("never reads a file out of the inbox: a path out of it, a file of the campaign, a link", async () => {
        put("ritratto.png", png);
        const outside = join(makeTempFolder(), "segreto.png");
        writeFileSync(outside, png);
        const missing = "In it: inbox/ritratto.png. Nothing changed.";
        expect(await refused("inbox", outside)).toBe(`There is no file ${outside} in the campaign's inbox. ${missing}`);
        expect(await refused("inbox", "../campaign.yaml")).toBe(`There is no file ../campaign.yaml in the campaign's inbox. ${missing}`);
        expect(await refused("inbox", "inbox/../state.yaml", "--remove")).toContain("There is no file inbox/../state.yaml in the campaign's inbox.");
        expect(existsSync(join(folder, "state.yaml"))).toBe(true);
        linkSync(outside, join(folder, "inbox", "legato.png"));
        expect(await refused("inbox", "legato.png")).toContain("There is no file legato.png in the campaign's inbox.");

        try {
            symlinkSync(outside, join(folder, "inbox", "simbolico.png"));
        } catch {
            // Windows without the right to make symbolic links: the hard link above stands for them.
            return;
        }

        expect(await refused("inbox", "simbolico.png")).toContain("There is no file simbolico.png in the campaign's inbox.");
        expect(withFiles(new FileStore(), () => inboxFiles(folder)).map((file) => file.name)).toEqual(["inbox/ritratto.png"]);
    });

    it("refuses an inbox that is itself a link, a junction on Windows, reading and removing nothing where it leads", async () => {
        const outside = makeTempFolder();
        writeFileSync(join(outside, "tasse.txt"), "segreto");
        rmSync(join(folder, "inbox"), { recursive: true });
        symlinkSync(outside, join(folder, "inbox"), "junction");
        expect(await refused("inbox")).toContain(`${join(folder, "inbox")} is a link to somewhere else`);
        expect(await refused("inbox", "tasse.txt", "--remove")).toContain("is a link to somewhere else");
        expect(existsSync(join(outside, "tasse.txt"))).toBe(true);
        removeFolder(outside);
    });

    it("gives a long drawing's code to no one, as image takes none longer than 100 KB", async () => {
        put("grande.svg", `<svg xmlns="http://www.w3.org/2000/svg">${'<path d="M0 0h24v24H0z"/>'.repeat(5000)}</svg>`);
        expect(await ok("inbox", "grande.svg")).toBe(
            "inbox/grande.svg is a drawing too long to show you as code (122 KB, more than 100 KB): ask the player what it shows. "
                + "It can still be a page's picture with image, if it is 5 MB at most.",
        );
    });

    it("is named in status while it holds something", async () => {
        expect(await ok("status")).not.toContain("In the inbox");
        put("ritratto.png", png);
        put("scheda.pdf", "x");
        expect(await ok("status")).toContain("In the inbox, the player's files to look at with inbox: inbox/ritratto.png, inbox/scheda.pdf.");
    });
});

describe("keepInInbox", () => {
    it("keeps a file under its own name made safe, another with the same name under a number, the same file sent again once", () => {
        const keep = (name: string, bytes: Uint8Array): string => withFiles(new FileStore(), () => keepInInbox(folder, name, bytes));
        expect(keep("Ritratto di Ennio.PNG", png)).toBe("inbox/Ritratto di Ennio.png");
        expect(keep("Ritratto di Ennio.png", png)).toBe("inbox/Ritratto di Ennio.png");
        expect(keep("Ritratto di Ennio.png", Uint8Array.from([...png, 1]))).toBe("inbox/Ritratto di Ennio 2.png");
        // A folder attached whole sends its files with their folders: each kept, made safe, and none climbing out of the inbox.
        expect(keep("..\\..\\fuori/../ecco:qui?.pdf", png)).toBe("inbox/fuori/ecco qui.pdf");
        expect(keep("Gemma/mappe/terra.png", png)).toBe("inbox/Gemma/mappe/terra.png");
        expect(keep("con.txt", png)).toBe("inbox/file con.txt");
        expect(keep("...", png)).toBe("inbox/file");
        expect(keep(`${"a".repeat(300)}.md`, png)).toBe(`inbox/${"a".repeat(97)}.md`);
        expect(readdirSync(join(folder, "inbox")).sort()).toEqual(["Gemma", "Ritratto di Ennio 2.png", "Ritratto di Ennio.png", `${"a".repeat(97)}.md`, "file", "file con.txt", "fuori"]);
        expect(withFiles(new FileStore(), () => inboxFolderFiles(folder, "inbox/Gemma")).map((file) => file.name)).toEqual(["inbox/Gemma/mappe/terra.png"]);
        expect(withFiles(new FileStore(), () => inboxFolderFiles(folder, "Gemma/../..")).map((file) => file.name)).toEqual([]);
        // A folder of the player's with the file's name: the file beside it.
        mkdirSync(join(folder, "inbox", "scheda.pdf"));
        expect(keep("scheda.pdf", png)).toBe("inbox/scheda 2.pdf");
    });
});

function put(name: string, content: string | Uint8Array): void
{
    const path = join(folder, "inbox", name);
    mkdirSync(join(path, ".."), { recursive: true });
    writeFileSync(path, content);
}

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function refused(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).not.toBe(0);
    return result.output;
}
