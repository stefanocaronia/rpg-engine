// The mark of the process that does a piece of work alone (LIB-3), as reading the library or running an import: taken once, refused while another live
// process holds it, taken over from one that is gone.
import { spawn } from "node:child_process";
import { readdirSync, readFileSync, renameSync, utimesSync, writeFileSync } from "node:fs";
import { uptime } from "node:os";
import { dirname, join } from "node:path";
import { Worker } from "node:worker_threads";
import { describe, expect, it } from "vitest";
import { claimMark, dropProof, isWriterAlive, markHolder, passMark, proveAlive, releaseMark } from "../src/core/process-mark.ts";
import { makeTempFolder } from "./support.ts";

describe("the mark of a process", () => {
    it("is taken, held again by the same process, and let go", () => {
        const file = join(makeTempFolder(), "work", ".running");
        expect(claimMark(file)).toBe(true);
        expect(claimMark(file)).toBe(true);
        expect(markHolder(file)).toBe(process.pid);
        releaseMark(file);
        expect(markHolder(file)).toBeUndefined();
    });

    it("is refused while another live process holds it, and taken over from one that is gone", () => {
        const file = join(makeTempFolder(), ".running");
        writeFileSync(file, String(process.ppid));
        expect(claimMark(file)).toBe(false);
        releaseMark(file);
        expect(readFileSync(file, "utf8")).toBe(String(process.ppid));
        // A process number no process has.
        writeFileSync(file, "2147483646");
        expect(claimMark(file)).toBe(true);
        expect(markHolder(file)).toBe(process.pid);
        releaseMark(file);
    });

    it("takes over a mark from before the computer started, whose number may be another program's by now", () => {
        const file = join(makeTempFolder(), "mark");
        // The process that runs these tests' own parent, alive, and no holder of it.
        writeFileSync(file, String(process.ppid));
        expect(markHolder(file)).toBe(process.ppid);
        const before = new Date(Date.now() - uptime() * 1000 - 5 * 60_000);
        utimesSync(file, before, before);
        expect(markHolder(file)).toBeUndefined();
        expect(claimMark(file)).toBe(true);
        expect(markHolder(file)).toBe(process.pid);
        releaseMark(file);
    });

    it.runIf(process.platform === "win32")("on Windows is nobody's once its process let go the proof beside it, whoever has its number now (T-686)", async () => {
        const file = join(makeTempFolder(), "mark");
        const engine = `const { claimMark } = await import(${JSON.stringify(new URL("../src/core/process-mark.ts", import.meta.url).href)});
            console.log(claimMark(${JSON.stringify(file)})); setInterval(() => undefined, 1000);`;
        const holder = spawn(process.execPath, ["--no-warnings", "--input-type=module", "-e", engine], { stdio: ["ignore", "pipe", "ignore"] });
        await new Promise((done) => holder.stdout.once("data", done));
        expect(markHolder(file)).toBe(holder.pid);
        expect(claimMark(file)).toBe(false);
        // It ends as in a power cut, and another program gets its number: this test's own parent.
        const ended = new Promise((done) => holder.once("exit", done));
        holder.kill("SIGKILL");
        await ended;
        renameSync(`${file}.${holder.pid}.alive`, `${file}.${process.ppid}.alive`);
        writeFileSync(file, String(process.ppid));
        expect(markHolder(file)).toBeUndefined();
        expect(claimMark(file)).toBe(true);
        expect(readdirSync(dirname(file)).sort()).toEqual(["mark", `mark.${process.pid}.alive`]);
        // Passed to one whose number left a proof before: that one goes, and until its own it is believed by its number.
        writeFileSync(`${file}.${process.ppid}.alive`, "");
        passMark(file, process.ppid);
        expect(markHolder(file)).toBe(process.ppid);
        expect(readdirSync(dirname(file))).toEqual(["mark"]);
    });

    it("says the same of any file that names its writer, which proves it is there and takes the proof away", () => {
        const file = join(makeTempFolder(), "state.yaml");
        writeFileSync(file, `pid: ${process.pid}`);
        proveAlive(file);
        proveAlive(file);
        expect(isWriterAlive(file, process.pid)).toBe(true);
        expect(isWriterAlive(file, process.ppid)).toBe(true);
        expect(isWriterAlive(file, 2147483646)).toBe(false);
        dropProof(file);
        dropProof(file);
        expect(readdirSync(dirname(file))).toEqual(["state.yaml"]);
    });

    it("is passed to another process at once, never seen as nobody's meanwhile", async () => {
        const file = join(makeTempFolder(), "mark");
        claimMark(file);
        const reader = new Worker(
            'const { readFileSync } = require("node:fs"); const { parentPort, workerData } = require("node:worker_threads"); let empty = 0; let read = 0;'
                + 'const end = Date.now() + 400; parentPort.postMessage("reading");'
                + 'while (Date.now() < end) { try { read++; if (readFileSync(workerData, "utf8") === "") { empty++; } } catch { empty++; } } parentPort.postMessage({ read, empty });',
            { eval: true, workerData: file },
        );
        const told: unknown[] = [];
        reader.on("message", (said) => told.push(said));

        while (told.length < 2) {
            if (told.length === 1) {
                for (let times = 0; times < 20; times++) {
                    passMark(file, process.pid);
                }
            }

            await new Promise((done) => setImmediate(done));
        }

        expect(told[1]).toMatchObject({ empty: 0 });
        passMark(file, process.ppid);
        expect(markHolder(file)).toBe(process.ppid);
        // Another's now: neither passed again nor let go.
        passMark(file, process.pid);
        releaseMark(file);
        expect(markHolder(file)).toBe(process.ppid);
        expect(readdirSync(dirname(file))).toEqual(["mark"]);
    });
});
