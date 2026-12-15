import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { makeTempFolder, readLogFile, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(() => {
    folder = makeTempFolder();
    context = testContext(folder);
    // A bare campaign, so that the first roll gets the id id1.
    writeFileSync(join(folder, "campaign.yaml"), "name: Test\n");
});

afterEach(() => removeFolder(folder));

const stakeHolds = "The stake you stated before this roll holds once the outcome is known: nothing you tell later undoes it, and a later roll of yours decides only what it leaves open.";

function loggedEvents()
{
    return readLogFile(folder);
}

describe("rpg roll", () => {
    it("rolls digital dice and logs the roll", async () => {
        writeFileSync(join(folder, "campaign.yaml"), "name: Test\nmaster-rolls: in view\n");
        const result = await runCommandLine(["roll", "2d6+1", "--why", "damage", "--who", "Lena", "--check", "Sword damage"], context);
        expect(result).toEqual({ exitCode: 0, output: "id1 Lena, Sword damage, damage: 2d6+1 = 9 [4, 4] + 1" });
        expect(loggedEvents()).toEqual([
            {
                id: "id1",
                at: "2026-10-02T10:00:00.000Z",
                type: "roll",
                by: "master",
                visibility: "public",
                data: { notation: "2d6+1", total: 9, result: "2d6+1 = 9 [4, 4] + 1", why: "damage", who: "Lena", check: "Sword damage", physical: false, dice: [{ sides: 6, value: 4 }, { sides: 6, value: 4 }] },
            },
        ]);
    });

    it("rolls twice the dice and the same numbers with double, as a critical hit's damage (D-449)", async () => {
        const result = await runCommandLine(["roll", "1d8+d6+3", "--double", "--values", "5,7,2,6"], context);
        expect(result.output).toBe("id1 2d8+2d6+3 = 23 [5, 7] + [2, 6] + 3 (physical dice)");
        const upper = await runCommandLine(["roll", "1D8+3", "--double", "--values", "4,6"], context);
        expect(upper.output).toBe("id2 2D8+3 = 13 [4, 6] + 3 (physical dice)");
    });

    it("says that the stake holds when the player's own dice come back for their character, the coins too; never for the master's dice", async () => {
        const check = await runCommandLine(["roll", "1d20+5", "--values", "14", "--who", "Lena", "--why", "il muro: se fallisci cadi"], context);
        expect(check.output).toBe(`id1 Lena, il muro: se fallisci cadi: 1d20+5 = 19 [14] + 5 (physical dice)\n${stakeHolds}`);
        expect((await runCommandLine(["roll", "--toss", "1", "--values", "1", "--who", "Lena"], context)).output).toContain(stakeHolds);
        expect((await runCommandLine(["roll", "1d20+5", "--who", "Lena", "--check", "Climb"], context)).output).not.toContain("stake");
    });

    it("uses the faces of physical dice and refuses impossible ones", async () => {
        const good = await runCommandLine(["roll", "1d20+5", "--values", "14"], context);
        expect(good.output).toBe("id1 1d20+5 = 19 [14] + 5 (physical dice)");

        const impossible = await runCommandLine(["roll", "1d6", "--values", "9"], context);
        expect(impossible.exitCode).toBe(1);
        expect(impossible.output).toContain("Impossible value 9 on a d6");

        // PowerShell passes 14,7 as "14 7"
        const spaced = await runCommandLine(["roll", "2d20kh1", "--values", "14 7"], context);
        expect(spaced.output).toBe("id2 2d20kh1 = 14 [14, (7)] (physical dice)");

        expect(loggedEvents()).toHaveLength(2);
    });

    it("hides a roll behind a fingerprint and reveals it", async () => {
        const hidden = await runCommandLine(["roll", "1d20", "--hidden", "--why", "ambush"], context);
        expect(hidden.output).toContain("only for the master: 1d20 = 4 [4]");
        const shownFingerprint = /asks for it: ([0-9a-f]{16})/.exec(hidden.output)![1];

        const revealed = await runCommandLine(["roll", "--reveal", "id1"], context);
        expect(revealed.output).toContain("revealed: 1d20 = 4 [4]. Tell the player what it was for and what came out, in the story's words; give the proof only if they ask how to check it.");
        const proof = /Proof: (.*)/.exec(revealed.output)![1];
        expect(proof).toBe("id1|1d20 = 4 [4]|salt");
        expect(createHash("sha256").update(proof).digest("hex").startsWith(shownFingerprint)).toBe(true);

        await runCommandLine(["roll", "--reveal", "id1"], context);
        expect(loggedEvents().map((event) => [event.type, event.visibility])).toEqual([
            ["roll", "hidden"],
            ["roll-revealed", "public"],
        ]);
    });

    it("refuses to hide physical dice or reveal unknown rolls", async () => {
        expect((await runCommandLine(["roll", "1d20", "--hidden", "--values", "3"], context)).exitCode).toBe(1);
        expect((await runCommandLine(["roll", "--reveal", "nope"], context)).output).toContain("no hidden roll with id nope");
    });

    it("asks for the dice, or for either dice or a reveal", async () => {
        expect((await runCommandLine(["roll"], context)).output).toContain("Give the dice to roll");
        expect((await runCommandLine(["roll", "1d6", "--reveal", "id1"], context)).output).toContain("not both");
    });

    it("prints JSON on request", async () => {
        const result = await runCommandLine(["roll", "1d4", "--check", "Danni", "--json"], context);
        expect(JSON.parse(result.output)).toMatchObject({ kind: "roll", id: "id1", total: 4 });
    });
});

describe("the master's rolls behind the screen (D-287)", () => {
    const screen = "Behind the screen, as master-rolls says: tell in the story, or in the told of your next call, what comes of it, never the number.";

    async function rolled(...args: string[]): Promise<string>
    {
        const result = await runCommandLine(["roll", ...args], context);
        expect(result.exitCode, result.output).toBe(0);
        return result.output;
    }

    beforeEach(async () => {
        writeFileSync(join(folder, "state.yaml"), "mode: play\n");

        for (const [name, role] of [["Kira", "pc"], ["Bran", "companion"], ["Varro", "npc"]]) {
            await runCommandLine(["write", name, "--type", "character", "--set", `role=${role}`], context);
        }

        await runCommandLine(["write", "Lupo", "--type", "creature"], context);
    });

    it("hides by itself a roll for an NPC, a foe's copy in the scene or a name of no page, while the setting is unset or behind the screen", async () => {
        const npc = await rolled("1d20+4", "--who", "Varro", "--why", "mente");
        expect(npc).toMatch(new RegExp(`^Hidden roll (\\S+), only for the master: 1d20\\+4 = 8 \\[4\\] \\+ 4\\. ${screen.replace(/[.:]/g, "\\$&")}\\nIts fingerprint, only if the player asks for it: [0-9a-f]{16}$`));
        await runCommandLine(["scene", "open", "--title", "Nel bosco", "--type", "combat", "--creatures", "Lupo=1"], context);
        expect(await rolled("1d20+3", "--who", "Lupo 1")).toContain(screen);
        await runCommandLine(["config", "master-rolls", "behind the screen"], context);
        expect(await rolled("1d6", "--who", "la guardia")).toContain(screen);
        // A who of no page may be a party member named wrongly: the master is told how to undo it.
        expect(await rolled("1d6", "--who", "Kir")).toMatch(/\nKir names no page nor copy in the scene: hidden as a stranger's\. If Kir is of the party, roll --reveal \S+, and give who/);
        expect(await rolled("1d20+3", "--who", "Lupo 1")).not.toContain("names no page");
        expect(loggedEvents().filter((event) => event.type === "roll").map((event) => [event.data.who, event.visibility, typeof event.data.fingerprint])).toEqual([
            ["Varro", "hidden", "string"],
            ["Lupo 1", "hidden", "string"],
            ["la guardia", "hidden", "string"],
            ["Kir", "hidden", "string"],
            ["Lupo 1", "hidden", "string"],
        ]);
        const id = /^Hidden roll (\S+),/.exec(npc)?.[1] ?? "";
        expect(await rolled("--reveal", id)).toContain(`Hidden roll ${id} revealed: 1d20+4 = 8 [4] + 4.`);
        // Its line in the log is hidden: the player sees nothing of it, not even how it went, but what the master tells (T-502).
        expect(await rolled("1d20", "--who", "Varro", "--target", ">= 3")).toContain("target >= 3: succeeded (the player sees nothing of it but what you tell)");
    });

    it("never hides by itself the rolls of the player character and the companions, nor one of no one, nor the player's physical dice", async () => {
        expect(await rolled("1d20+2", "--who", "Kira", "--check", "Climb")).toBe("id5 Kira, Climb: 1d20+2 = 6 [4] + 2");
        expect(await rolled("1d20", "--who", "Bran", "--check", "Climb")).toBe("id6 Bran, Climb: 1d20 = 4 [4]");
        expect(await rolled("1d6", "--why", "oracolo", "--check", "Presagio")).toBe("id7 Presagio, oracolo: 1d6 = 4 [4]");
        expect(await rolled("1d20", "--who", "Varro", "--values", "12")).toBe(`id8 Varro: 1d20 = 12 [12] (physical dice)\n${stakeHolds}`);
        expect(loggedEvents().filter((event) => event.type === "roll").every((event) => event.visibility === "public")).toBe(true);
    });

    it("shows a roll for an NPC in view, and an explicit hidden wins both ways", async () => {
        expect(await rolled("1d20", "--who", "Varro", "--check", "Lie", "--no-hidden")).toBe("id5 Varro, Lie: 1d20 = 4 [4]");
        expect(await rolled("1d20", "--who", "Kira", "--hidden")).toMatch(/^Hidden roll id6, only for the master: 1d20 = 4 \[4\]\nIts fingerprint/);
        await runCommandLine(["config", "master-rolls", "in view"], context);
        expect(await rolled("1d20", "--who", "Varro", "--check", "Lie")).toBe("id8 Varro, Lie: 1d20 = 4 [4]");
        expect(await rolled("1d20", "--who", "Varro", "--hidden")).not.toContain(screen);
        expect(loggedEvents().filter((event) => event.type === "roll").map((event) => event.visibility)).toEqual(["public", "hidden", "public", "hidden"]);
    });

    it("is asked in the setup, suggested behind the screen, never in play, and the player changes it in the Settings", async () => {
        writeFileSync(join(folder, "state.yaml"), "mode: setup\n");
        expect((await runCommandLine(["status"], context)).output).toContain("master-rolls (your rolls for foes and NPCs: behind the screen, in view; suggest behind the screen)");
        const setup = JSON.parse((await runCommandLine(["view", "--setup", "--json"], context)).output) as { questions: { name: string; value?: string; suggested?: string; }[]; };
        expect(setup.questions.find((question) => question.name === "master-rolls")).toMatchObject({ suggested: "behind the screen" });
        expect(setup.questions.find((question) => question.name === "master-rolls")).not.toHaveProperty("value");
        const settings = JSON.parse((await runCommandLine(["view", "--settings", "--json"], context)).output) as { settings: { name: string; value?: string; }[]; };
        expect(settings.settings.find((setting) => setting.name === "master-rolls")).toMatchObject({ value: "behind the screen" });
        writeFileSync(join(folder, "state.yaml"), "mode: play\n");
        expect((await runCommandLine(["status"], context)).output).not.toContain("master-rolls");
        expect((await runCommandLine(["config", "master-rolls", "in view"], { ...context, actor: "player" })).exitCode).toBe(0);
        expect((await runCommandLine(["config", "master-rolls", "aperti"], context)).exitCode).toBe(1);
    });
});

describe("rpg", () => {
    it("lists the commands and explains each one", async () => {
        expect((await runCommandLine([], context)).output).toContain("roll");
        expect((await runCommandLine(["roll", "--help"], context)).output).toContain("--hidden");
    });

    it("rejects unknown commands and options", async () => {
        expect((await runCommandLine(["fly"], context)).exitCode).toBe(1);
        expect((await runCommandLine(["roll", "1d6", "--loud"], context)).exitCode).toBe(1);
    });
});

describe("rpg roll at the table's own chat", () => {
    const atTable = (): Context => ({ ...context, chat: { calls: 0, atTable: true } });

    it("has the master write a shown roll's mark, never its numbers; a hidden roll and a roll elsewhere get no such words", async () => {
        writeFileSync(join(folder, "campaign.yaml"), "name: Test\nmaster-rolls: in view\n");
        const shown = await runCommandLine(["roll", "2d6+1", "--why", "damage", "--who", "Lena", "--check", "Sword damage"], atTable());
        expect(shown.output.split("\n").slice(0, 2)).toEqual([
            "id1 Lena, Sword damage, damage: 2d6+1 = 9 [4, 4] + 1",
            "In the story write [roll id1] where it decides: the page shows the roll there, so never write its numbers yourself.",
        ]);
        const coins = await runCommandLine(["roll", "--toss", "1", "--why", "does the rope hold?", "--who", "Lena"], atTable());
        expect(coins.output).toMatch(/^(\S+) .*\nIn the story write \[roll \1\] where it decides/);
        expect((await runCommandLine(["roll", "1d20", "--why", "notice", "--hidden"], atTable())).output).not.toContain("[roll ");
        expect((await runCommandLine(["roll", "2d6", "--why", "damage", "--who", "Lena", "--check", "Sword damage"], context)).output).not.toContain("[roll ");
    });
});

describe("a roll against a target (ASK-16)", () => {
    it("says whether it succeeded, in the output and in the log, and behind the screen that the player sees no number; a roll without one stays as it was", async () => {
        const met = await runCommandLine(["roll", "1d20+5", "--why", "the wall", "--check", "Climb", "--target", ">= 9"], context);
        expect(met.output).toBe("id1 Climb, the wall: 1d20+5 = 9 [4] + 5; target >= 9: succeeded (the player sees only that it succeeded, never the number)");
        expect(loggedEvents()[0].data.target).toEqual({ operator: ">=", value: 9, faces: [], met: true, screened: true });
        const missed = await runCommandLine(["roll", "1d20+5", "--check", "Climb", "--target", "> 9"], context);
        expect(missed.output).toBe("id2 Climb: 1d20+5 = 9 [4] + 5; target > 9: failed (the player sees only that it failed, never the number)");
        const natural = await runCommandLine(["roll", "1d20+30", "--values", "1", "--target", ">= 10, natural 1 fails"], context);
        expect(natural.output).toContain("id3 1d20+30 = 31 [1] + 30 (physical dice); target >= 10, natural 1 fails: failed, on a natural 1 (the player sees");
        expect(loggedEvents()[2].data.target).toEqual({ operator: ">=", value: 10, faces: [{ face: 1, succeeds: false }], met: false, natural: 1, screened: true });
        const hidden = await runCommandLine(["roll", "1d20", "--hidden", "--target", "<= 4"], context);
        expect(hidden.output).toContain("only for the master: 1d20 = 4 [4]; target <= 4: succeeded");
        expect((await runCommandLine(["roll", "1d20", "--check", "Climb"], context)).output).toBe("id5 Climb: 1d20 = 4 [4]");
        expect(loggedEvents()[4].data).not.toHaveProperty("target");
        writeFileSync(join(folder, "campaign.yaml"), "name: Test\nmaster-rolls: in view\n");
        expect((await runCommandLine(["roll", "1d20+5", "--check", "Climb", "--target", ">= 9"], context)).output).toBe("id6 Climb: 1d20+5 = 9 [4] + 5; target >= 9: succeeded");
        expect(loggedEvents()[5].data.target).toEqual({ operator: ">=", value: 9, faces: [], met: true });
    });

    it("gives the page the outcome, the number only in view or from the sheet of who rolls, and nothing for a target a hand wrote wrong in the log (D-287)", async () => {
        mkdirSync(join(folder, "world", "characters"), { recursive: true });
        writeFileSync(join(folder, "world", "characters", "Lena.md"), "---\nrole: pc\nbody: 6\n---\n");
        // Behind the screen, as when master-rolls is not set: the outcome and the natural face that decided, never the number.
        await runCommandLine(["roll", "1d20", "--values", "1", "--who", "Lena", "--target", ">= 37, natural 1 fails"], context);
        await runCommandLine(["roll", "1d20", "--who", "Lena", "--check", "Body", "--target", "< 37"], context);
        // A number of Lena's own sheet is hers to see.
        expect((await runCommandLine(["roll", "1d20", "--who", "Lena", "--check", "Body", "--target", "< body"], context)).output).toBe("id3 Lena, Body: 1d20 = 4 [4]; target < body (6): succeeded");
        writeFileSync(join(folder, "campaign.yaml"), "name: Test\nmaster-rolls: in view\n");
        await runCommandLine(["roll", "1d20", "--who", "Lena", "--check", "Body", "--target", "< 5"], context);
        const log = join(folder, "log.jsonl");
        const lines = readFileSync(log, "utf8").trim().split("\n");
        writeFileSync(log, [...lines, lines[3].replace('"id4"', '"id5"').replace('"operator":"<"', '"operator":"="')].join("\n") + "\n");
        const view = (await runCommandLine(["view", "--json"], context)).output;
        expect(view).not.toContain("37");
        expect((JSON.parse(view) as { rolls: Record<string, unknown>[]; }).rolls.map((roll) => roll.target)).toEqual([
            { met: false, natural: 1, screened: true },
            { met: true, screened: true },
            { met: true, operator: "<", value: 6, faces: [], field: "body" },
            { met: true, operator: "<", value: 5, faces: [] },
            undefined,
        ]);
    });

    it("refuses a target it cannot read, natural faces of several dice, a field without who, and a target for a table, the oracle or coins, rolling nothing", async () => {
        const refused = async (...args: string[]): Promise<string> => {
            const result = await runCommandLine(["roll", ...args], context);
            expect(result.exitCode, result.output).toBe(1);
            return result.output;
        };

        expect(await refused("1d20", "--target", "15")).toContain('"15" is no target: give target as a comparison and a number');
        expect(await refused("3d6", "--target", "<= 10, natural 18 fails")).toContain("3d6 keeps 3: leave out the natural faces, and say them in the story. Nothing rolled.");
        expect(await refused("1d20", "--target", "<= dex")).toBe('target "<= dex" names dex: give who rolls, whose sheet holds it, or the number. Nothing rolled.');
        expect(await refused("--toss", "1", "--why", "the rope", "--target", ">= 1")).toContain("target goes with dice to roll, not with a table, the oracle or coins");
        expect(existsSync(join(folder, "log.jsonl"))).toBe(false);
    });
});
