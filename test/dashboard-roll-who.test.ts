// Whom a roll on the page is for, by name and token (D-286).
import { describe, expect, it } from "vitest";
import type { Member, ShownRoll } from "../src/dashboard/data.ts";
import { rollWho } from "../src/dashboard/play/rolls.tsx";

const party = [{ name: "Lia", role: "pc" }, { name: "Spillo", role: "companion" }] as Member[];
const roll = (given: Partial<ShownRoll>): ShownRoll => ({ by: "player", ...given }) as ShownRoll;

describe("whom a roll is for", () => {
    it("keeps the name and the face of who threw it once they are the player's no more, never the new character's (T-652)", () => {
        expect(rollWho(roll({ who: "Zinco", image: { file: "images/zinco.png", version: 1 } }), party, false)).toMatchObject({ name: "Zinco", token: { name: "Zinco", role: "other", image: { file: "images/zinco.png" } } });
        expect(rollWho(roll({ who: "Lia" }), party, false)).toMatchObject({ name: "Lia", token: { name: "Lia", role: "pc" } });
    });

    it("gives the player's character a roll of theirs that names no one", () => {
        expect(rollWho(roll({}), party, false).token).toMatchObject({ name: "Lia" });
    });
});
