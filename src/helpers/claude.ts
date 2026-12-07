// Claude draws the pictures as SVG where Codex cannot (D-342, D-390): Claude Code with the player's Claude login, never an API key, in an empty folder of its
// own without tools, settings, memory or a session kept; its SVG cleaned before the engine takes it. Three minutes at most; a refusal never tried again.
import { spawn } from "node:child_process";
import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { DocumentReader, MadePicture, PictureMaker, PicturesReady, PictureSubject, TextWriter } from "../core/context.ts";
import { endingOf, stopGently } from "../core/process.ts";
import { svgBrief } from "./briefs.ts";
import { helperEnvironment, helperState, isProgramWord, knownReady } from "./programs.ts";
import { cleanSvg, svgIn } from "./svg.ts";

// How long a picture may take before the engine gives it up: the probe's took 18 to 74 seconds.
const longest = 3 * 60 * 1000;
// How long a run of the importer may take: Elena's probe read sixteen pages in about four minutes (D-489).
const longestReading = 30 * 60 * 1000;
// Off Windows a line of the shell leads a group of its own: stopped, Claude Code goes with it, where the shell alone would go and leave it.
const ownGroup = process.platform !== "win32";

// Claude Code without the chat's own settings, tools, memory or session, Sonnet at low effort unless another model is given: only the brief, and what the
// system prompt asks as its answer.
const briefOnly = (claude: string, prompt: string, model = "sonnet"): string =>
    `${claude} -p --model "${model}" --effort low --output-format json --tools "" --setting-sources "" --strict-mcp-config --no-session-persistence `
    + `--disable-slash-commands --max-budget-usd 0.5 --system-prompt "${prompt}"`;
// The SVG as its answer, and a writer of text (D-406).
const drawing = (claude: string): string => briefOnly(claude, "You draw pictures as SVG code from a brief. You reply with the SVG alone.");
const writing = (claude: string, model?: string): string => briefOnly(claude, "You write what a brief asks, and only that.", model);

/**
 * Claude Code on this computer as a writer of text (D-406): ready where the player's Claude login lets it draw too. With a model, as Claude Code names it,
 * the simulated player of a trial (D-638), a name that the shell reads as nothing but a word.
 */
export function claudeWriter(maker: PictureMaker = claudePictures(), model?: string): TextWriter
{
    if (model !== undefined && !isProgramWord(model)) {
        throw new Error(`${model} is no model's name Claude Code takes: give one of its list, as trial models shows it.`);
    }

    return { ready: () => maker.ready().ready, write: (brief) => write(brief, model) };
}

/** Claude Code on this computer as the importer (D-489 (1)): ready where the player's Claude login lets it draw too. */
export function claudeReader(maker: PictureMaker = claudePictures()): DocumentReader
{
    return { ready: () => maker.ready().ready, program: () => "Claude Code", read };
}

/** Why Claude draws no pictures, for the master and the player (D-390). */
export const claudeSays = {
    loggedOut: { why: "Claude Code is not logged in on this computer" },
    apiKey: { why: "Claude Code uses an API key, which pays by the call: pictures are drawn only with the Claude login" },
};

// How Claude Code is started, as the last look found it: by name on the PATH, or by its full path in the engine's folder (D-425).
let claude = "claude";

/** Claude Code on this computer, as the player's Claude login lets it draw pictures. */
export function claudePictures(): PictureMaker
{
    return { ready: knownReady(claudeReady), make };
}

/** Whether Claude Code is there and logged in with the player's Claude plan: asked in a moment, without spending anything. */
function claudeReady(): PicturesReady
{
    const { state, line } = helperState("claude");
    claude = line ?? "claude";

    if (state === "missing" || state === "logged out") {
        return { ready: false, ...claudeSays.loggedOut };
    }

    return state === "ready" ? { ready: true, maker: "Claude" } : { ready: false, ...claudeSays.apiKey };
}

/** One SVG picture: Claude Code in an empty folder of its own, the brief on its input, its answer read, cleaned and written there. */
function make(subject: PictureSubject): Promise<MadePicture | { refused: string; }>
{
    const folder = mkdtempSync(join(tmpdir(), "rpg-picture-"));
    const clean = (): void => rmSync(folder, { recursive: true, force: true });

    return new Promise((done) => {
        const child = spawn(drawing(claude), { shell: true, detached: ownGroup, windowsHide: true, cwd: folder, env: helperEnvironment("claude"), stdio: ["pipe", "pipe", "pipe"] });
        const ending = endingOf(child);
        let output = "";
        let errors = "";
        let settled = false;

        // Out of time, the answer is given at once and the drawing ends, gently first (T-301), its folder gone after; what comes after counts for nothing.
        const timer = setTimeout(() => {
            settled = true;
            void stopGently(ending).then(() => {
                try {
                    clean();
                } catch {
                    // Held a moment longer by what it started: a folder of the temporary one, left.
                }
            });
            done({ refused: "no picture came in three minutes" });
        }, longest);

        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => (output += chunk));
        child.stderr.on("data", (chunk: string) => (errors += chunk));
        child.stdin.on("error", () => undefined);
        child.on("error", () => undefined);
        child.on("close", () => {
            clearTimeout(timer);

            if (settled) {
                return;
            }

            const answer = parsed(output);
            const svg = answer?.is_error === true || typeof answer?.result !== "string" ? undefined : cleanSvg(svgIn(answer.result) ?? "");

            if (svg === undefined) {
                clean();
                done({ refused: refusal(answer, errors) });
                return;
            }

            const file = join(folder, "picture.svg");
            writeFileSync(file, svg);
            done({ file, done: clean });
        });
        child.stdin.end(svgBrief(subject));
    });
}

/** Claude's answer to a brief, in an empty folder of its own; none when it failed or gave none in time. */
function write(brief: string, model?: string): Promise<string | undefined>
{
    const folder = mkdtempSync(join(tmpdir(), "rpg-writing-"));

    return new Promise((done) => {
        const child = spawn(writing(claude, model), { shell: true, detached: ownGroup, windowsHide: true, cwd: folder, env: helperEnvironment("claude"), stdio: ["pipe", "pipe", "ignore"] });
        const ending = endingOf(child);
        let output = "";
        const timer = setTimeout(() => void stopGently(ending), longest);
        child.stdout.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => (output += chunk));
        child.stdin.on("error", () => undefined);
        child.on("error", () => undefined);
        child.on("close", () => {
            clearTimeout(timer);
            rmSync(folder, { recursive: true, force: true });
            const answer = parsed(output);
            done(answer?.is_error === true || typeof answer?.result !== "string" ? undefined : answer.result);
        });
        child.stdin.end(brief);
    });
}

/**
 * One run of the importer: Claude Code in the import's folder with no settings, memory or session of its own, reading only there and writing only in the
 * folders given, every other tool and path refused (D-489 (1)). Its last words, or why it stopped.
 */
function read(folder: string, brief: string, writable: string[], signal?: AbortSignal): Promise<{ said: string; } | { failed: string; }>
{
    const allowed = ["Read(./**)", "Glob", ...writable.map((name) => `Edit(./${name}/**)`)].map((rule) => `"${rule}"`).join(" ");
    const line = `${claude} -p --model sonnet --output-format json --setting-sources "" --strict-mcp-config --no-session-persistence --disable-slash-commands `
        + `--tools "Read,Write,Edit,Glob" --permission-mode dontAsk --allowedTools ${allowed} --max-budget-usd 3 `
        + `--system-prompt "You read a player's documents and write a tabletop adventure from them, as files in this folder."`;

    return new Promise((done) => {
        const child = spawn(line, { shell: true, detached: ownGroup, windowsHide: true, cwd: folder, env: helperEnvironment("claude"), stdio: ["pipe", "pipe", "pipe"] });
        // Dropped while it runs, or out of time: the helper ends with all it started, gently first (T-301).
        const ending = endingOf(child);
        const stop = (): void => void stopGently(ending);
        signal?.addEventListener("abort", stop, { once: true });
        let output = "";
        let errors = "";
        const timer = setTimeout(stop, longestReading);
        child.stdout.setEncoding("utf8");
        child.stderr.setEncoding("utf8");
        child.stdout.on("data", (chunk: string) => (output += chunk));
        child.stderr.on("data", (chunk: string) => (errors += chunk));
        child.stdin.on("error", () => undefined);
        child.on("error", () => undefined);
        child.on("close", () => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", stop);
            const answer = parsed(output);
            done(answer?.is_error === true || typeof answer?.result !== "string" ? { failed: refusal(answer, errors) } : { said: answer.result });
        });
        child.stdin.end(brief);
    });
}

/** Why no picture came: Claude's own error, a drawing that could not be used, or what Claude Code said as it stopped. */
function refusal(answer: { is_error?: unknown; result?: unknown; } | undefined, errors: string): string
{
    if (answer === undefined) {
        const said = errors.trim().split("\n").at(-1)?.trim() ?? "";
        return said === "" ? "Claude Code stopped without an answer" : `Claude Code said: ${said}`;
    }

    return answer.is_error === true ? `Claude failed: ${String(answer.result)}` : "Claude drew no picture that could be used";
}

function parsed(output: string): { is_error?: unknown; result?: unknown; } | undefined
{
    try {
        return JSON.parse(output) as { is_error?: unknown; result?: unknown; };
    } catch {
        return undefined;
    }
}
