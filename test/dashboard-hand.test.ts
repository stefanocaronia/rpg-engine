// A page's text and name as the author changes them by hand on the adventure's document (D-642): read with its version, written only over that version,
// renamed with every link following; the co-author hears of each change; never in a game.
import { readFileSync } from "node:fs";
import { createServer } from "node:http";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { HandText } from "../src/commands/write/by-hand.ts";
import type { Context, HandWritten } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { handPage, handWrittenOf } from "../src/server/dashboard/hand.ts";
import type { Served } from "../src/server/dashboard/index.ts";
import { makeTempFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
});

async function made(kind: "writing" | "game"): Promise<void>
{
    const commands = [
        ["init", "--name", "Il mulino", ...(kind === "writing" ? ["--kind", "writing"] : []), "--system", "fake", "--language", "it"],
        ["write", "Bruna", "--type", "character", "--set", "role=npc", "--text", "Traghettatrice del guado."],
        ["write", "Guado", "--type", "place", "--text", "Qui lavora [[Bruna]]."],
    ];

    for (const line of commands) {
        const result = await runCommandLine(line, context);
        expect(result.exitCode, result.output).toBe(0);
    }
}

/** The page's address of the text by hand, on a server of the test's own, with what the master would hear. */
async function pageFor(given: Context): Promise<{ read(page: string): Promise<Response>; send(body: unknown): Promise<Response>; events: string[]; handWritten: HandWritten; close(): Promise<void>; }>
{
    // A watcher that never tells, as macOS's tells late: what the co-author writes from another process must be seen all the same.
    const session = new SessionStore({ systemFolders: given.systemFolders, watchFolder: () => ({ close: () => undefined }) });
    const events: string[] = [];
    const served = { context: { ...given, files: session }, session, events, handWritten: new Set<string>(), notify: () => undefined } as unknown as Served;
    const server = createServer((request, response) => void handPage(request, response, served, new URL(request.url ?? "/", "http://localhost")));
    await new Promise<void>((done) => server.listen(0, "127.0.0.1", done));
    const address = server.address();
    const base = `http://127.0.0.1:${typeof address === "object" && address !== null ? address.port : 0}/api/page-text`;
    return {
        read: (page) => fetch(`${base}?page=${encodeURIComponent(page)}`),
        send: (body) => fetch(base, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
        events,
        handWritten: handWrittenOf(served),
        close: () => new Promise((done) => server.close(() => done())),
    };
}

describe("the author's text by hand (D-642)", () => {
    it("reads a page's text without its fields, writes it whole over the version read, and tells the co-author", async () => {
        await made("writing");
        const page = await pageFor(context);

        try {
            const read = await page.read("Bruna");
            expect(read.status).toBe(200);
            const shown = await read.json() as HandText;
            expect(shown).toMatchObject({ name: "Bruna", body: "Traghettatrice del guado." });
            expect(shown.body).not.toContain("role:");
            const body = "Traghettatrice del guado, da vent'anni.\r\n\r\n## Come parla\r\n\r\nPoco, e sempre del fiume.\r\n\r\n> [!secret] Il debito\r\n> Deve soldi ai Barcaioli.";
            const written = await page.send({ page: "Bruna", body, version: shown.version });
            expect(written.status).toBe(200);
            const after = await written.json() as HandText;
            expect(after.version).not.toBe(shown.version);
            const file = readFileSync(join(folder, "world", "characters", "Bruna.md"), "utf8");
            expect(file).toContain("role: npc");
            expect(file).toContain("## Come parla\n\nPoco, e sempre del fiume.");
            expect(file).toContain("> [!secret] Il debito");
            expect(file).not.toContain("\r");
            expect(page.events).toEqual([expect.stringContaining("wrote the text of Bruna by hand")]);
        } finally {
            await page.close();
        }
    });

    it("refuses a text written over a version the page no longer has, giving the text as it is now", async () => {
        await made("writing");
        const page = await pageFor(context);

        try {
            const shown = await (await page.read("Bruna")).json() as HandText;
            const meanwhile = await runCommandLine(["write", "Bruna", "--text", "Traghettatrice, e spia."], context);
            expect(meanwhile.exitCode, meanwhile.output).toBe(0);
            const refused = await page.send({ page: "Bruna", body: "Un'altra cosa.", version: shown.version });
            expect(refused.status).toBe(409);
            const body = await refused.json() as { code: string; now: HandText; };
            expect(body.code).toBe("page-changed");
            expect(body.now.body).toBe("Traghettatrice, e spia.");
            expect(readFileSync(join(folder, "world", "characters", "Bruna.md"), "utf8")).not.toContain("Un'altra cosa.");
            expect(page.events).toEqual([]);
        } finally {
            await page.close();
        }
    });

    it("renames a page, every link following it, and tells the co-author", async () => {
        await made("writing");
        const page = await pageFor(context);

        try {
            const renamed = await page.send({ page: "Bruna", to: "Bruna la Rossa" });
            expect(renamed.status).toBe(200);
            expect(await renamed.json()).toMatchObject({ name: "Bruna la Rossa", body: "Traghettatrice del guado." });
            expect(readFileSync(join(folder, "world", "places", "Guado.md"), "utf8")).toContain("[[Bruna la Rossa]]");
            expect(page.events).toEqual([expect.stringContaining("renamed Bruna to Bruna la Rossa")]);
        } finally {
            await page.close();
        }
    });

    it("keeps the co-author from writing over the author's text by hand until show reads it", async () => {
        await made("writing");
        const page = await pageFor(context);

        try {
            const shown = await (await page.read("Bruna")).json() as HandText;
            expect((await page.send({ page: "Bruna", body: "Scritta dall'autore.", version: shown.version })).status).toBe(200);
            const coAuthor = { ...context, handWritten: page.handWritten };
            const stale = await runCommandLine(["write", "Bruna#Come parla", "--text", "Testo vecchio."], coAuthor);
            expect(stale.exitCode).not.toBe(0);
            expect(stale.output).toContain("read it with show Bruna");
            expect(readFileSync(join(folder, "world", "characters", "Bruna.md"), "utf8")).toContain("Scritta dall'autore.");
            const read = await runCommandLine(["show", "Bruna"], coAuthor);
            expect(read.output).toContain("Scritta dall'autore.");
            expect(read.output).not.toContain("When the player asks");
            const written = await runCommandLine(["write", "Bruna", "--append", "--text", "Poi tace."], coAuthor);
            expect(written.exitCode, written.output).toBe(0);
        } finally {
            await page.close();
        }
    });

    it("is refused in a game, where the master writes the pages", async () => {
        await made("game");
        const page = await pageFor(context);

        try {
            const read = await page.read("Bruna");
            expect(read.status).toBe(400);
            expect(((await read.json()) as { error: string; }).error).toContain("only while an adventure is written");
            const shown = await page.send({ page: "Bruna", body: "Altro.", version: "0123456789abcdef" });
            expect(shown.status).toBe(400);
            const renamed = await page.send({ page: "Bruna", to: "Bruna la Rossa" });
            expect(renamed.status).toBe(400);
            expect(readFileSync(join(folder, "world", "places", "Guado.md"), "utf8")).toContain("[[Bruna]]");
            expect(page.events).toEqual([]);
        } finally {
            await page.close();
        }
    });
});
