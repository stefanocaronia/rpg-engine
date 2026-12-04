// The last scenes given back to the master after Claude Code summarizes the chat (D-618 (4)): the newest messages that fit in a hook's 10,000
// characters, frame included, the oldest of them cut; from the table's file of a chat it opened, else from the chat's transcript.
import { spawn } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, describe, expect, it } from "vitest";
import { type ChatMessage, lastScenes, mostScenesLength } from "../src/chats/index.ts";
import { scenesAfterSummary } from "../src/server/scenes.ts";
import { turnEnded, writeFlow } from "../src/server/table/flow.ts";
import { writeLastChat } from "../src/server/table/last-chat.ts";
import { makeTempFolder, removeMadeFolders } from "./support.ts";

afterEach(removeMadeFolders);

const at = "2026-12-04T20:00:00.000Z";

function said(who: "player" | "master", text: string): ChatMessage
{
    return { who, at, text };
}

/** The lines between the scenes' tags. */
function body(text: string): string
{
    return text.slice(text.indexOf("<last-scenes>\n") + 14, text.lastIndexOf("\n</last-scenes>"));
}

describe("lastScenes", () => {
    it("frames the messages, the player's and the master's, oldest first, with what they are", () => {
        const text = lastScenes([said("player", "Entro nella locanda."), said("master", "Il fuoco crepita.")], "table");
        expect(text).toMatch(/^\[Table, not the player: the chat was just summarized\. .* as the table saved them: .*do not answer, retell or mention them\.\]\n\n<last-scenes>\n/);
        expect(body(text)).toBe("[player] Entro nella locanda.\n\n[master] Il fuoco crepita.");
        expect(lastScenes([said("player", "Ciao.")], "transcript")).toContain("as this chat recorded them");
    });

    it("gives nothing for no messages", () => {
        expect(lastScenes([], "table")).toBe("");
    });

    it("keeps the newest whole messages within the cap, frame included, and of the next older the last part that fills the room", () => {
        const messages = Array.from({ length: 60 }, (_, index) => said(index % 2 === 0 ? "player" : "master", `${index} ${"parola ".repeat(50)}`.trim()));
        const text = lastScenes(messages, "table");
        expect(text.length).toBeLessThanOrEqual(mostScenesLength);
        const [first, ...whole] = body(text).split("\n\n");
        // Whole messages, the newest last, none skipped in between; before them, the end of the one that did not fit, marked as cut.
        expect(whole).toEqual(messages.slice(-whole.length).map((message) => `[${message.who}] ${message.text}`));
        const older = messages.at(-whole.length - 1)!;
        expect(first).toMatch(/^\[(player|master)\] …/);
        expect(older.text.endsWith(first!.slice(first!.indexOf("…") + 1))).toBe(true);
        expect(text.length).toBeGreaterThan(mostScenesLength - 300);
        expect(lastScenes(messages, "table", 2000).length).toBeLessThanOrEqual(2000);
    });

    it("leaves out the part of an older message too short to read", () => {
        const text = lastScenes([said("player", "x".repeat(400)), said("master", "y".repeat(9500))], "table");
        expect(body(text)).toBe(`[master] ${"y".repeat(9500)}`);
    });

    it("gives the last part of a newest message longer than the cap by itself", () => {
        const long = `${"a".repeat(20_000)}FINE`;
        const text = lastScenes([said("player", "prima"), said("master", long)], "transcript");
        expect(text.length).toBe(mostScenesLength);
        expect(body(text)).toMatch(/^\[master\] …a+FINE$/);
    });
});

describe("scenesAfterSummary", () => {
    /** A campaign with a table's chat file the table's last chat names, and a transcript of Claude Code's. */
    function world(): { home: string; root: string; transcript: string; }
    {
        const folder = makeTempFolder();
        const root = join(folder, "Guadoscuro");
        const home = join(folder, "home");
        mkdirSync(root);
        writeFileSync(join(root, "campaign.yaml"), "name: Guadoscuro\n");
        const flow = "2026-12-04 20-00-00.jsonl";
        writeFlow(root, flow, [{ id: 1, from: "player", text: "Dal tavolo, io." }, { id: 2, from: "table", text: "Una riga del tavolo." }, { id: 3, from: "master", text: "Dal tavolo, il master." }, turnEnded], 0);
        writeLastChat(home, root, { root, host: "claudeCode", model: "sonnet", flow });
        const transcript = join(folder, "chat.jsonl");
        const lines = [
            { type: "user", timestamp: at, message: { content: "Dalla trascrizione, io." } },
            { type: "assistant", timestamp: at, message: { content: [{ type: "tool_use", name: "mcp__rpg__view" }, { type: "text", text: "Dalla trascrizione, il master." }] } },
            { type: "user", timestamp: at, isCompactSummary: true, message: { content: "This session is being continued from a previous conversation." } },
        ];
        writeFileSync(transcript, lines.map((line) => JSON.stringify(line)).join("\n") + "\n");
        return { home, root, transcript };
    }

    const input = (cwd: string, transcript: string, source = "compact"): string => JSON.stringify({ hook_event_name: "SessionStart", source, cwd, transcript_path: transcript });

    it("reads the table's file of a chat the table opened, its player's and master's words only", () => {
        const { home, root, transcript } = world();
        const text = scenesAfterSummary(input(join(root, "sessions"), transcript), { RPG_TABLE_MASTER: "token" }, home);
        expect(text).toContain("as the table saved them");
        expect(body(text)).toBe("[player] Dal tavolo, io.\n\n[master] Dal tavolo, il master.");
    });

    it("reads the transcript of a chat opened by hand, without tools or Claude Code's summary", () => {
        const { home, root, transcript } = world();
        const text = scenesAfterSummary(input(root, transcript), {}, home);
        expect(text).toContain("as this chat recorded them");
        expect(body(text)).toBe("[player] Dalla trascrizione, io.\n\n[master] Dalla trascrizione, il master.");
    });

    it("falls back to the transcript where the table names no chat file, and says nothing for a start that is no summary's", () => {
        const { root, transcript } = world();
        expect(body(scenesAfterSummary(input(root, transcript), { RPG_TABLE_MASTER: "token" }, join(root, "altra-casa")))).toContain("Dalla trascrizione");
        expect(scenesAfterSummary(input(root, transcript, "startup"), {}, root)).toBe("");
    });
});

describe("rpg --scenes", () => {
    it("prints nothing and exits with 0 where its input is no JSON: a hook that failed would show the player an error", async () => {
        const cli = join(import.meta.dirname, "..", "src", "cli", "cli.ts");
        const child = spawn(process.execPath, ["--no-warnings", cli, "--scenes"], { cwd: makeTempFolder(), env: { ...process.env, RPG_TABLE_MASTER: "token" } });
        let output = "";
        child.stdout.on("data", (chunk: Buffer) => (output += String(chunk)));
        child.stderr.on("data", (chunk: Buffer) => (output += String(chunk)));
        child.stdin.end("{ not json");
        const code = await new Promise<number | null>((done) => child.on("exit", done));
        expect(code).toBe(0);
        expect(output).toBe("");
    }, 30_000);
});
