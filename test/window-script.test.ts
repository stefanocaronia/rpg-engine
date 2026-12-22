// The script that places a window on Windows, run for real as the engine runs it, with a browser of the test's own (test/desktop/fake-browser.cs, compiled
// here): small windows that take no focus and close by themselves within seconds. Never a real browser, never a window of the player's.
import { execFile, spawn } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, rmSync } from "node:fs";
import { join } from "node:path";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { lookUntil } from "../src/core/wait.ts";
import { bringToFront, heldTitle, type HeldWindow, placeCommand, readPlaced, readStuck, realSystem, stuckCommand, type StuckProfile, type WindowKind, type WindowPlace, type WindowsIdentity, windowTitles } from "../src/desktop/index.ts";
import { makeTempFolder } from "./support.ts";

// Its windows show on the screen in use: run in CI, and on a desk only when asked (RPG_REAL_WINDOW=1).
const windowsShown = process.platform === "win32" && (process.env.CI !== undefined || process.env.RPG_REAL_WINDOW === "1");
const systemRoot = process.env.SystemRoot ?? "C:\\Windows";
const compiler = ["Framework64", "Framework"].map((folder) => join(systemRoot, "Microsoft.NET", folder, "v4.0.30319", "csc.exe")).find((path) => existsSync(path));
const address = "http://127.0.0.1:5750/";
let browser = "";
let browserFolder = "";

beforeAll(async () => {
    if (!windowsShown) {
        return;
    }

    browserFolder = makeTempFolder();
    const folder = join(browserFolder, "Fake Browser");
    mkdirSync(folder);
    browser = join(folder, "fake-browser.exe");
    const compiled = await run(compiler ?? "csc.exe", ["/nologo", "/target:winexe", `/out:${browser}`, join(import.meta.dirname, "desktop", "fake-browser.cs")]);
    expect(existsSync(browser), compiled).toBe(true);
}, 60_000);

// The last browsers end as their logs are written: Windows holds their program a moment after, and an antivirus may too, so its folder goes with a few tries.
afterAll(() => {
    if (browserFolder !== "") {
        rmSync(browserFolder, { recursive: true, force: true, maxRetries: 20, retryDelay: 100 });
    }
});

describe.runIf(windowsShown)("the window script on Windows, with a browser of the test's own", () => {
    it("compiles and runs, and says it opened a window it did not place where the browser shows none", async () => {
        expect(await place("launcher", ["--life=300"], 1500)).toBe("opened");
    }, 60_000);

    it("places the window with a title of ours, and leaves where it is one with another title that the browser shows first", async () => {
        const log = join(makeTempFolder(), "log.txt");
        const placed = await place("launcher", [`--log=${log}`, "--title=RPG Engine", "--delay=1200", "--other=200:Downloads", "--life=5000"]);
        const windows = await windowsIn(log);

        expect(placed).toEqual(expect.objectContaining({ width: expect.any(Number) }));
        expect(windows["RPG Engine"]).toEqual(placed);
        expect(windows.Downloads).not.toEqual(placed);
        expect(windows.Downloads?.width).toBeLessThan(500);
        // The window of ours carries the engine's id on the taskbar, as its shortcut does: pinned, it keeps the engine's icon (T-476); the other is left as it is.
        const said = await logged(log);
        expect(said).toContain("taskbar RpgEngine.RpgEngine RPG Engine\n");
        expect(said).toContain("taskbar - Downloads\n");
    }, 60_000);

    it("shows a held window only once its page is drawn, and closes the splash as it takes its place", async () => {
        const log = join(makeTempFolder(), "log.txt");
        const held = { drawn: "RPG Engine", splash: "RPG Engine splash" };
        const started = Date.now();
        const placed = await place("launcher", [`--log=${log}`, `--title=${heldTitle}`, "--drawn=2500:RPG Engine", "--other=100:RPG Engine splash", "--life=6000"], undefined, undefined, held);
        const took = Date.now() - started;
        const windows = await windowsIn(log);

        expect(placed).toEqual(windows[heldTitle]);
        expect(took).toBeGreaterThan(2500);
        // Closed, the splash has no place any more.
        expect(windows["RPG Engine splash"]).toMatchObject({ width: 0, height: 0 });
    }, 60_000);

    it("gives the window the command and picture that open the engine again, and the id alone where the command is too long for Windows", async () => {
        const short = { id: "RpgEngine.RpgEngine", relaunch: '"C:\\Windows\\System32\\conhost.exe" --headless C:\\node\\node.exe C:\\rpg\\cli.js open', icon: "C:\\rpg\\icon.ico" };
        const logs = [join(makeTempFolder(), "short.txt"), join(makeTempFolder(), "long.txt")];
        await place("launcher", [`--log=${logs[0]}`, "--title=RPG Engine", "--life=3000"], 20_000, short);
        await place("launcher", [`--log=${logs[1]}`, "--title=RPG Engine", "--life=3000"], 20_000, { ...short, relaunch: `${short.relaunch} ${"x".repeat(300)}` });

        expect(await logged(logs[0] ?? "")).toContain(`relaunch ${short.relaunch} | C:\\rpg\\icon.ico,0 | RPG Engine\n`);
        const long = await logged(logs[1] ?? "");
        expect(long).toContain("taskbar RpgEngine.RpgEngine RPG Engine\n");
        expect(long).toContain("relaunch - | - | RPG Engine\n");
    }, 60_000);

    it("knows a window by its address while its page loads, and not by an address of another port that begins the same", async () => {
        const log = join(makeTempFolder(), "log.txt");
        const placed = await place("campaign", [`--log=${log}`, "--title=127.0.0.1:5750/", "--delay=1200", "--other=200:127.0.0.1:57501/", "--life=5000"]);
        const windows = await windowsIn(log);

        expect(windows["127.0.0.1:5750/"]).toEqual(placed);
        expect(windows["127.0.0.1:57501/"]).not.toEqual(placed);
    }, 60_000);

    it("brings a window open already to the front by its exact title, and says so; none where no window has it (T-477)", async () => {
        const title = `RPG Engine front ${String(process.pid)}`;
        await place("launcher", [`--title=${title}`, "--life=8000"], 1500);

        expect(await bringToFront(title, systemRoot)).toBe(true);
        expect(await bringToFront(`${title} gone`, systemRoot)).toBe(false);
    }, 60_000);

    it("places each window of two scripts started together, each its own", async () => {
        const logs = [join(makeTempFolder(), "launcher.txt"), join(makeTempFolder(), "campaign.txt")];
        const [launcher, campaign] = await Promise.all([
            place("launcher", [`--log=${logs[0]}`, "--title=RPG Engine", "--delay=600", "--life=7000"]),
            place("campaign", [`--log=${logs[1]}`, "--title=Rocca · RPG Engine", "--delay=600", "--life=7000"]),
        ]);

        expect((await windowsIn(logs[0] ?? ""))["RPG Engine"]).toEqual(launcher);
        expect((await windowsIn(logs[1] ?? ""))["Rocca · RPG Engine"]).toEqual(campaign);
        expect(launcher).not.toEqual(campaign);
    }, 60_000);
});

describe.runIf(windowsShown)("the check of a browser of the engine's own profile left stuck, with the test's own browser (T-481)", () => {
    it("ends the processes of that profile alone where none shows a window that answers; leaves one that does, and says when none ran before", async () => {
        const profiles = makeTempFolder();
        const stuck = join(profiles, "fake-campaign");
        const alive = join(profiles, "fake-launcher");
        const started = [
            spawn(browser, [`--user-data-dir=${stuck}`, "--life=20000"]),
            spawn(browser, [`--user-data-dir=${stuck}-old`, "--life=20000"]),
            spawn(browser, [`--user-data-dir=${alive}`, "--title=RPG Engine", "--life=20000"]),
        ];

        try {
            await new Promise((done) => setTimeout(done, 1500));
            const since = Date.now();
            expect(await check(stuck, since)).toBe("ended");
            expect(started[0]?.exitCode).not.toBeNull();
            // Another folder whose name only begins with the profile's is never taken for it.
            expect(started[1]?.exitCode).toBeNull();
            expect(await check(alive, since)).toBe("alive");
            expect(started[2]?.exitCode).toBeNull();
            expect(await check(join(profiles, "fake-none"), since)).toBe("fresh");
        } finally {
            started.forEach((process) => process.kill());
        }
    }, 60_000);
});

/** The engine's check of a profile's browser, run as the engine runs it, the fake browser in place of the browser. */
async function check(profile: string, since: number): Promise<StuckProfile | undefined>
{
    const command = stuckCommand(browser, profile, since, systemRoot);
    return readStuck((await realSystem.run(command.file, command.args, command.env, command.input)).printed);
}

/**
 * The engine's script run as the engine runs it, the fake browser in place of the browser, for a window of a kind at the address of a launcher. Its turn is
 * the whole computer's: a launcher opening a window holds it while it waits for its browser, eight seconds at most, and another run of these tests a few;
 * a wait of eight seconds, the engine's, would fail the test then.
 */
async function place(kind: WindowKind, args: string[], wait = 20_000, identity?: WindowsIdentity, held?: HeldWindow): Promise<WindowPlace | "found" | "opened" | undefined>
{
    const command = placeCommand(browser, args, kind, systemRoot, windowTitles(kind, address), identity, held);
    const ran = await realSystem.run(command.file, command.args, { ...command.env, RPG_WINDOW_WAIT: String(wait) }, command.input);
    return readPlaced(ran.printed);
}

/** Where each window of the fake browser was at its end, by its title, as its log says once it closed. */
async function windowsIn(log: string): Promise<Record<string, WindowPlace>>
{
    const text = await logged(log);
    const windows: Record<string, WindowPlace> = {};

    for (const line of text.split("\n")) {
        const read = /^window (\d+)x(\d+) at (-?\d+),(-?\d+) (.*)$/.exec(line);

        if (read !== null) {
            windows[read[5] ?? ""] = { width: Number(read[1]), height: Number(read[2]), left: Number(read[3]), top: Number(read[4]) };
        }
    }

    return windows;
}

/** What the fake browser wrote, once it closed. */
function logged(log: string): Promise<string>
{
    return lookUntil(async () => (existsSync(log) ? readFileSync(log, "utf8") : undefined), () => "", { within: 20_000, every: 100 });
}

/** What a program printed, run hidden. */
function run(file: string, args: string[]): Promise<string>
{
    return new Promise((done) => {
        execFile(file, args, { windowsHide: true, timeout: 60_000 }, (error, printed, stderr) => done(`${String(printed)}${String(stderr)}${error === null ? "" : error.message}`));
    });
}
