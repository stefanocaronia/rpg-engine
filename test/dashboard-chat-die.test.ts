// The master's die in the chat (T-403): its motion by what the master does, each standing its time, the roll settling before the next; the waiting die's
// hops, three then one now and then, on the ground between them; a d20 that shows its front faces and turns without changing its shape.
import { describe, expect, it } from "vitest";
import { turnMotion } from "../src/dashboard/chat/chat.ts";
import { faces, grounded, hopAt, landingTime, motionHold, nextMotion, restingTurn, turnBy } from "../src/dashboard/chat/die/motion.ts";
import type { MasterShown } from "../src/dashboard/data.ts";

const inTurn = (more: Partial<NonNullable<MasterShown["chat"]>> = {}): MasterShown["chat"] => ({ host: "claudeCode", model: "sonnet", state: "turn", ...more });

describe("the master's die", () => {
    it("moves by what the master does, as the words say it", () => {
        expect(turnMotion(inTurn({ writes: false }))).toBe("think");
        expect(turnMotion(inTurn())).toBe("write");
        expect(turnMotion(inTurn({ tool: "mcp__rpg__rules" }))).toBe("read");
        expect(turnMotion(inTurn({ tool: "change" }))).toBe("note");
        expect(turnMotion(inTurn({ tool: "scene" }))).toBe("story");
        expect(turnMotion(inTurn({ tool: "roll" }))).toBe("roll");
        expect(turnMotion(inTurn({ tool: "ask" }))).toBe("wait");
        expect(turnMotion(inTurn(), true)).toBe("wait");
        expect(turnMotion(inTurn({ tool: "image" }))).toBe("draw");
        expect(turnMotion(inTurn({ tool: "mcp__rpg__image", toolKind: "rpg" }))).toBe("draw");
        expect(turnMotion(inTurn({ tool: "generate_image", toolKind: "image" }))).toBe("draw");
        expect(turnMotion(inTurn({ tool: "WebSearch", toolKind: "web" }))).toBe("read");
        expect(turnMotion(inTurn({ tool: "Task", toolKind: "agent" }))).toBe("think");
        expect(turnMotion(inTurn({ tool: "anything-else" }))).toBe("think");
        expect(turnMotion(inTurn({ state: "idle", tool: "roll" }))).toBeUndefined();
        expect(turnMotion(undefined)).toBeUndefined();
    });

    it("keeps each motion its time, settles a roll before the next, and leaves waiting at once", () => {
        expect(nextMotion("read", "note", motionHold - 1)).toBe("read");
        expect(nextMotion("read", "note", motionHold)).toBe("note");
        expect(nextMotion("roll", "write", motionHold - 1)).toBe("roll");
        expect(nextMotion("roll", "write", motionHold)).toBe("landed");
        expect(nextMotion("landed", "write", landingTime - 1)).toBe("landed");
        expect(nextMotion("landed", "write", landingTime)).toBe("write");
        expect(nextMotion("wait", "think", 0)).toBe("think");
        expect(nextMotion("think", "think", 0)).toBe("think");
        expect([nextMotion("write", "draw", motionHold - 1), nextMotion("write", "draw", motionHold), nextMotion("draw", "write", motionHold)]).toEqual(["write", "draw", "write"]);
    });

    it("hops three times, then once in a while, each a high hop and a low one, on the ground between hops and before they start", () => {
        const airborne = (from: number, to: number): number => {
            let count = 0;
            let up = false;

            for (let time = from; time < to; time += 10) {
                const high = (hopAt(time) ?? 0) > 3;
                count += high && !up ? 1 : 0;
                up = high;
            }

            return count;
        };

        expect(hopAt(-500)).toBeUndefined();
        expect(airborne(0, 7800)).toBe(3);
        expect(airborne(7800, 7800 + 8000 * 2)).toBe(2);
        expect(grounded(-1)).toBe(true);
        expect(grounded(400)).toBe(false);
        expect(grounded(1500)).toBe(true);
        expect(grounded(7800 + 4000)).toBe(true);
    });

    it("draws the d20's front faces and turns it without changing its shape", () => {
        const front = faces(restingTurn).match(/<polygon class="face"/g) ?? [];
        expect(front.length).toBeGreaterThanOrEqual(8);
        expect(front.length).toBeLessThanOrEqual(12);
        // Solid faces, never see-through: each its shade under its colour, and no inline style, which the page does not allow.
        expect(faces(restingTurn).match(/<polygon class="shade"/g)).toHaveLength(front.length);
        expect(faces(restingTurn)).not.toContain("style=");

        for (const motion of ["think", "read", "note", "story", "roll", "landed", "write", "draw", "wait"] as const) {
            const turn = turnBy(motion, 300, 1700);
            // A rotation keeps lengths: each row of unit length.
            turn.forEach((row) => expect(Math.hypot(...row)).toBeCloseTo(1, 9));
        }
    });
});
