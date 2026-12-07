// Codex makes the pictures (D-308): only when the player is logged in with ChatGPT, never with an API key, which pays by the picture. It runs in an empty folder of
// its own, so that it never reads the campaign; the picture it makes stays in its own folder, from which the engine takes it. Three minutes at most; a refusal is
// never tried again, as it costs all the same.
import { spawn } from "node:child_process";
import { existsSync, mkdtempSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { join } from "node:path";
import type { DocumentReader, MadePicture, PictureMaker, PicturesReady, PictureSubject, TextWriter } from "../core/context.ts";
import { endingOf, stopGently } from "../core/process.ts";
import { paintedBrief } from "./briefs.ts";
import { helperEnvironment, helperState, isProgramWord, knownReady } from "./programs.ts";

// How long a picture may take before the engine gives it up (D-308): the probe's took 31 to 45 seconds.
const longest = 3 * 60 * 1000;
// How long a run of the importer may take (D-489).
const longestReading = 30 * 60 * 1000;
// Off Windows a line of the shell leads a group of its own: stopped, Codex goes with it, where the shell alone would go and leave it.
const ownGroup = process.platform !== "win32";

/** Why Codex makes no pictures, for the master, and how the player has them, which the dashboard writes in its language (D-308). */
export const codexSays = {
    missing: {
        why: "Codex is not installed on this computer",
        fix: "Pictures need Codex, which is not on this computer yet. To have them:\n"
            + "1. Open a terminal: on Windows, Start, then type Terminal.\n"
            + "2. Paste `npm install -g @openai/codex` and press Enter.\n"
            + "3. Paste `codex login` and sign in with your ChatGPT account in the browser that opens.\n"
            + "Codex makes them with your ChatGPT plan, never paying by the picture.",
    },
    loggedOut: {
        why: "Codex is not logged in on this computer: the player logs in with codex login",
        fix: "Codex is on this computer but not logged in. To have pictures:\n"
            + "1. Open a terminal: on Windows, Start, then type Terminal.\n"
            + "2. Paste `codex login` and sign in with your ChatGPT account in the browser that opens.\n"
            + "Codex makes them with your ChatGPT plan, never paying by the picture.",
    },
    apiKey: {
        why: "Codex uses an API key, which pays by the picture: pictures are made only with the ChatGPT login",
        fix: "Codex on this computer pays for each picture with an API key, which the engine never uses. To make them with your ChatGPT plan instead:\n"
            + "1. Open a terminal: on Windows, Start, then type Terminal.\n"
            + "2. Paste `codex login` and sign in with your ChatGPT account in the browser that opens.",
    },
};

// How Codex is started, as the last look found it: by name on the PATH, or by its full path in the engine's folder (D-425).
let codex = "codex";

/** Codex on this computer, as the player's ChatGPT login lets it make pictures. */
export function codexPictures(): PictureMaker
{
    return { ready: knownReady(codexReady), make };
}

/**
 * Codex on this computer as a writer of text (D-406): ready where its ChatGPT login makes pictures too. With a model, as Codex names it, the simulated
 * player of a trial (D-638), a name that the shell reads as nothing but a word.
 */
export function codexWriter(maker: PictureMaker = codexPictures(), model?: string): TextWriter
{
    if (model !== undefined && !isProgramWord(model)) {
        throw new Error(`${model} is no model's name Codex takes: give one of its list, as trial models shows it.`);
    }

    return { ready: () => maker.ready().ready, write: (brief) => write(brief, model) };
}

/** Codex on this computer as the importer (D-489 (1)): ready where its ChatGPT login makes pictures too. */
export function codexReader(maker: PictureMaker = codexPictures()): DocumentReader
{
    return { ready: () => maker.ready().ready, program: () => "Codex", read };
}

/** The line that starts one run of the importer, which writes in its folder: on Windows with a sandbox of its own, the player's never read (D-589 (3)). */
export function readingLine(program: string, platform: NodeJS.Platform): string
{
    // --ignore-user-config drops [windows] sandbox too, and without it Codex runs workspace-write as read-only, refusing every command (Elena, 26 November).
    const sandbox = platform === "win32" ? " -c windows.sandbox=unelevated" : "";
    // The folder is the working one, never in the line: the shell would read a title's $(…) or %…% (Matteo's review, D-489).
    return `${program} exec --ephemeral --skip-git-repo-check -s workspace-write${sandbox} -c shell_environment_policy.inherit=core ${offTheWeb} -o .last.txt --ignore-user-config --ignore-rules -`;
}

/** The line that makes one picture in `folder`, its last words in `last`: the image tool alone, with no shell, no look at the computer's pictures and no web. */
export function paintingLine(program: string, folder: string, last: string): string
{
    return `${program} exec --ephemeral --skip-git-repo-check -s read-only ${closed} -C "${folder}" --json -o "${last}" --ignore-user-config --ignore-rules -c model_reasoning_effort="low" -`;
}

/** The line that writes one brief's answer in `folder`, in `last`: no tool at all of those that reach the computer or the web; Codex's own model unless given. */
export function writingLine(program: string, folder: string, last: string, model?: string): string
{
    const chosen = model === undefined ? "" : ` -m "${model}"`;
    return `${program} exec --ephemeral --skip-git-repo-check -s read-only ${closed} -C "${folder}" -o "${last}" --ignore-user-config --ignore-rules${chosen} -c model_reasoning_effort="low" -`;
}

// A helper off the web (D-589 (3)): no search, and its commands with no network, as its sandbox has by default; and one that needs no command, closed whole,
// as its shell would read the whole computer, which a sandbox lets it.
const offTheWeb = '-c web_search="disabled" -c sandbox_workspace_write.network_access=false';
const closed = `-c features.shell_tool=false -c features.view_image=false ${offTheWeb}`;

/** Whether Codex is there and logged in with ChatGPT: asked in about a second, without spending anything. */
function codexReady(): PicturesReady
{
    const { state, line } = helperState("codex");
    codex = line ?? "codex";

    if (state === "missing") {
        return { ready: false, ...codexSays.missing };
    }

    if (state === "logged out") {
        return { ready: false, ...codexSays.loggedOut };
    }

    return state === "ready" ? { ready: true, maker: "Codex" } : { ready: false, ...codexSays.apiKey };
}

/** One picture: Codex in an empty folder of its own, the painted brief on its input, its events read for its thread; the picture from its own folder. */
function make(subject: PictureSubject): Promise<MadePicture | { refused: string; onlyThis?: true; }>
{
    const folder = mkdtempSync(join(tmpdir(), "rpg-picture-"));
    const last = join(folder, "last.txt");
    const line = paintingLine(codex, folder, last);

    return new Promise((done) => {
        const child = spawn(line, { shell: true, detached: ownGroup, windowsHide: true, cwd: folder, env: helperEnvironment("codex"), stdio: ["pipe", "pipe", "pipe"] });
        const ending = endingOf(child);
        let output = "";
        let errors = "";
        // Out of time, it ends gently first (T-301).
        const timer = setTimeout(() => void stopGently(ending), longest);
        child.stdout.on("data", (chunk: Buffer) => (output += chunk.toString()));
        child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
        child.stdin.on("error", () => undefined);
        child.on("error", () => undefined);
        child.on("close", () => {
            clearTimeout(timer);
            const events = output.split("\n").flatMap((line): Record<string, unknown>[] => {
                try {
                    return [JSON.parse(line) as Record<string, unknown>];
                } catch {
                    return [];
                }
            });
            const thread = events.find((event) => event.type === "thread.started")?.thread_id;
            const pictures = typeof thread === "string" ? join(process.env.CODEX_HOME || join(homedir(), ".codex"), "generated_images", thread) : undefined;
            const file = pictures === undefined || !existsSync(pictures) ? undefined : readdirSync(pictures).find((name) => name.toLowerCase().endsWith(".png"));

            const clean = (): void => {
                rmSync(folder, { recursive: true, force: true });

                if (pictures !== undefined) {
                    rmSync(pictures, { recursive: true, force: true });
                }
            };

            if (pictures !== undefined && file !== undefined) {
                done({ file: join(pictures, file), done: clean });
                return;
            }

            const failed = events.find((event) => event.type === "turn.failed");
            const said = existsSync(last) ? lastLine(last) : "";
            clean();
            const onlyThis = /moderation_blocked/.test(errors) || (failed === undefined && said === "");
            done({ refused: refusal(errors, failed, said), ...(onlyThis ? { onlyThis: true as const } : {}) });
        });
        child.stdin.end(paintedBrief(subject));
    });
}

/** Codex's answer to a brief, in an empty folder of its own, as its last message; none when it gave none in time. */
function write(brief: string, model?: string): Promise<string | undefined>
{
    const folder = mkdtempSync(join(tmpdir(), "rpg-writing-"));
    const last = join(folder, "last.txt");
    const line = writingLine(codex, folder, last, model);

    return new Promise((done) => {
        const child = spawn(line, { shell: true, detached: ownGroup, windowsHide: true, cwd: folder, env: helperEnvironment("codex"), stdio: ["pipe", "ignore", "ignore"] });
        const ending = endingOf(child);
        const timer = setTimeout(() => void stopGently(ending), longest);
        child.stdin.on("error", () => undefined);
        child.on("error", () => undefined);
        child.on("close", () => {
            clearTimeout(timer);
            const said = existsSync(last) ? readFileSync(last, "utf8").trim() : "";
            rmSync(folder, { recursive: true, force: true });
            done(said === "" ? undefined : said);
        });
        child.stdin.end(brief);
    });
}

/** One run of the importer: Codex in the import's folder, which its sandbox lets it write in and nowhere else (D-489 (1)); its last words, or why it stopped. */
function read(folder: string, brief: string, _writable: string[], signal?: AbortSignal): Promise<{ said: string; } | { failed: string; }>
{
    const last = join(folder, ".last.txt");
    const line = readingLine(codex, process.platform);

    return new Promise((done) => {
        const child = spawn(line, { shell: true, detached: ownGroup, windowsHide: true, cwd: folder, env: helperEnvironment("codex"), stdio: ["pipe", "ignore", "pipe"] });
        // Dropped while it runs, or out of time: the helper ends with all it started, gently first (T-301).
        const ending = endingOf(child);
        const stop = (): void => void stopGently(ending);
        signal?.addEventListener("abort", stop, { once: true });
        let errors = "";
        const timer = setTimeout(stop, longestReading);
        child.stderr.on("data", (chunk: Buffer) => (errors += chunk.toString()));
        child.stdin.on("error", () => undefined);
        child.on("error", () => undefined);
        child.on("close", (code) => {
            clearTimeout(timer);
            signal?.removeEventListener("abort", stop);
            const said = existsSync(last) ? readFileSync(last, "utf8").trim() : "";
            rmSync(last, { force: true });
            const stopped = errors.trim().split("\n").at(-1)?.trim() ?? "";
            done(code === 0 && said !== "" ? { said } : { failed: stopped === "" ? "Codex stopped without an answer" : `Codex said: ${stopped}` });
        });
        child.stdin.end(brief);
    });
}

/** Why no picture came: the generator's safety check, a failed turn, what Codex said, or the time that ran out. */
function refusal(errors: string, failed: Record<string, unknown> | undefined, said: string): string
{
    if (/moderation_blocked/.test(errors)) {
        return "the generator's safety check refused it: describe the place, never a victim or wounds";
    }

    if (failed !== undefined) {
        const error = failed.error as { message?: unknown; } | undefined;
        return `Codex failed: ${String(error?.message ?? "no reason given")}`;
    }

    return said === "" ? "no picture came in three minutes" : `Codex said: ${said}`;
}

/** The last line Codex wrote as its answer; nothing when it wrote none. */
function lastLine(file: string): string
{
    try {
        return readFileSync(file, "utf8").trim().split("\n").at(-1)?.trim() ?? "";
    } catch {
        return "";
    }
}
