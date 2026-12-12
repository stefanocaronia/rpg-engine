// A pace shared by the processes of a computer (core/pace.ts, CIT-13): the time of the next request in a file, written under a lock before it goes; the clock
// and the waits given, another process played by what the test writes in the files while this one waits.
import { existsSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { keepPace, type PaceClock } from "../src/core/pace.ts";
import { makeTempFolder, removeFolder } from "./support.ts";

let folder: string;
let file: string;
let time: number;
let pauses: number[];

/** A clock that moves as this process waits, when `moves`, and does `meanwhile` at each wait, as another process would. */
function clock(meanwhile: (count: number) => void = () => undefined, moves = true): PaceClock
{
    return {
        now: () => time,
        pause: async (milliseconds) => {
            pauses.push(milliseconds);
            meanwhile(pauses.length);
            time += moves ? milliseconds : 0;
        },
    };
}

beforeEach(() => {
    folder = makeTempFolder();
    file = join(folder, "data", "last-place-search");
    time = 1_000_000;
    pauses = [];
});

afterEach(() => removeFolder(folder));

describe("a pace kept by every process (CIT-13)", () => {
    it("goes at once the first time, its time written, its lock let go", async () => {
        await keepPace(file, 1000, clock());
        expect(pauses).toEqual([]);
        expect(Number(readFileSync(file, "utf8"))).toBe(1_000_000);
        expect(existsSync(`${file}.lock`)).toBe(false);
    });

    it("waits the rest of the gap after the request before, and only the rest", async () => {
        await keepPace(file, 1000, clock());
        time += 300;
        await keepPace(file, 1000, clock());
        expect(pauses).toEqual([700]);
        time += 5000;
        await keepPace(file, 1000, clock());
        expect(pauses).toEqual([700]);
    });

    it("writes each request's turn before it waits: of three in the same instant, one goes now, one a second later, one two", async () => {
        const frozen = clock(undefined, false);
        await keepPace(file, 1000, frozen);
        await keepPace(file, 1000, frozen);
        await keepPace(file, 1000, frozen);
        expect(pauses).toEqual([1000, 2000]);
        expect(Number(readFileSync(file, "utf8"))).toBe(1_002_000);
    });

    it("waits while another process holds the lock, then goes a gap after the time that process wrote: a race lost waits again", async () => {
        await keepPace(file, 1000, clock());
        time += 5000;
        writeFileSync(`${file}.lock`, "4242 another");
        await keepPace(
            file,
            1000,
            clock((count) => {
                if (count === 3) {
                    writeFileSync(file, String(time));
                    rmSync(`${file}.lock`);
                }
            }),
        );
        expect(pauses).toEqual([20, 20, 20, 980]);
    });

    it("takes over a lock left by a process that ended holding it, after two seconds of tries", async () => {
        await keepPace(file, 1000, clock());
        time += 5000;
        writeFileSync(`${file}.lock`, "4242 gone");
        await keepPace(file, 1000, clock());
        expect(pauses).toHaveLength(99);
        expect(pauses.every((pause) => pause === 20)).toBe(true);
        expect(existsSync(`${file}.lock`)).toBe(false);
        expect(Number(readFileSync(file, "utf8"))).toBe(time);
    });

    it("never waits for a time far ahead, as of a clock set back", async () => {
        await keepPace(file, 1000, clock());
        writeFileSync(file, String(time + 3_600_000));
        await keepPace(file, 1000, clock());
        expect(pauses).toEqual([]);
    });

    it("never fails where its folder cannot be written: it goes, keeping no pace", async () => {
        const blocked = join(folder, "a-file");
        writeFileSync(blocked, "");
        await keepPace(join(blocked, "last-place-search"), 1000, clock());
        await keepPace(join(blocked, "last-place-search"), 1000, clock());
        expect(pauses).toEqual([]);
    });
});
