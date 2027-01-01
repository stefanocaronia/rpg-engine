// The page follows the server's notices one reading at a time: src/dashboard/game/following.ts.
import { describe, expect, it } from "vitest";
import { oneAtATime } from "../src/dashboard/game/following.ts";

/** A page whose readings last until told, each left out when a newer one started, as the game's are. */
function page()
{
    const under: (() => void)[] = [];
    const shown: number[] = [];
    let started = 0;

    const follow = oneAtATime(async () => {
        const number = ++started;
        await new Promise<void>((done) => under.push(done));

        if (number === started) {
            shown.push(number);
        }
    });

    return {
        follow,
        shown,
        started: () => started,
        end: async () => {
            under.shift()?.();
            await new Promise((done) => setImmediate(done));
        },
    };
}

describe("the page that follows the game", () => {
    it("shows each reading it ends, though notices come faster than it reads", async () => {
        const { follow, shown, started, end } = page();

        for (let notice = 0; notice < 5; notice++) {
            follow();
            follow();
            await end();
        }

        expect(shown).toEqual([1, 2, 3, 4, 5]);
        expect(started()).toBe(6);
    });

    it("reads once more for all the notices that came during a reading, then rests until the next", async () => {
        const { follow, shown, started, end } = page();
        expect(follow()).toBe(true);
        expect(follow()).toBe(false);
        expect(follow()).toBe(false);
        expect(started()).toBe(1);
        await end();
        expect(started()).toBe(2);
        await end();
        expect(started()).toBe(2);
        expect(shown).toEqual([1, 2]);
        follow();
        expect(started()).toBe(3);
    });

    it("waits no more for a reading that never ends", async () => {
        let started = 0;
        const follow = oneAtATime(() => {
            started++;
            return new Promise(() => undefined);
        }, 20);
        follow();
        follow();
        expect(started).toBe(1);
        await expect.poll(() => started).toBe(2);
    });

    it("goes on following after a reading that fails", async () => {
        let started = 0;
        const follow = oneAtATime(() => {
            started++;
            return Promise.reject(new Error("the game went away"));
        });
        follow();
        await new Promise((done) => setImmediate(done));
        follow();
        expect(started).toBe(2);
    });
});
