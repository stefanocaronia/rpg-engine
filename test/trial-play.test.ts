// A trial's turns (D-638), through the trial module's API: a table and a player the test drives, no program and no table started.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { askToStop, type Choose, type MasterTurn, mostTurns, newTrial, playTrial, readTrial, transcriptFile, type Trial, type TrialPlayer, type TrialTable } from "../src/trial/index.ts";
import { makeTempFolder } from "./support.ts";

let root: string;
let trial: Trial;
let briefs: string[];
let sent: { text: string; quiet: boolean; }[];
let closedAfter: number;

beforeEach(() => {
    root = makeTempFolder();
    trial = newTrial(root, {
        part: "the night at the mill",
        at: "Old mill",
        party: "a party of 3, level 2",
        master: { host: "codex", model: "gpt-5", effort: "low" },
        player: { host: "claudeCode", model: "haiku" },
        copy: join(root, "copy"),
        phase: "copy",
        turn: 0,
        started: "2026-12-07T10:00:00.000Z",
    });
    briefs = [];
    sent = [];
    closedAfter = Number.POSITIVE_INFINITY;
});

/** A table whose master answers each message with its number, and closes the part after `closedAfter` of the player's messages. */
function table(answer: (text: string, choose: Choose) => Promise<MasterTurn> = plainAnswer): TrialTable
{
    return {
        turn: (text, quiet, choose) => {
            sent.push({ text, quiet });
            return answer(text, choose);
        },
        closed: () => sent.filter((one) => !one.quiet).length >= closedAfter,
        characters: () => "Ilaria (Fighter 2), a valley guard",
    };
}

function plainAnswer(): Promise<MasterTurn>
{
    return Promise.resolve({ said: `Master's words ${sent.length}.`, lines: [], tools: ["scene open"], asked: [] });
}

function player(says: (brief: string) => string | undefined = () => `Ilaria: "Turn ${briefs.length}."`): TrialPlayer
{
    return {
        write: (brief) => {
            briefs.push(brief);
            return Promise.resolve(says(brief));
        },
    };
}

async function play(at: TrialTable, plays: TrialPlayer = player()): ReturnType<typeof playTrial>
{
    return await playTrial({ folder: trial.folder, state: trial.state, table: at, player: plays, language: "Italian", tableLine: "The adventure is written for a party of 3.", now: () => new Date("2026-12-07T11:00:00Z") });
}

describe("a trial's turns", () => {
    it("open with the master's quiet opening, which the player never reads, and end once the master closes the part's scene", async () => {
        closedAfter = 2;
        const ended = await play(table());
        expect(ended).toMatchObject({ phase: "done", end: "closed", turn: 2, ended: "2026-12-07T11:00:00.000Z" });
        expect(readTrial(trial.folder)).toEqual(ended);
        expect(sent[0].quiet).toBe(true);
        expect(sent[0].text).toContain('Play only the part "the night at the mill", which starts at [[Old mill]]');
        expect(sent[0].text).toContain("at this strength: a party of 3, level 2");
        expect(sent.slice(1)).toEqual([{ text: 'Ilaria: "Turn 1."', quiet: false }, { text: 'Ilaria: "Turn 2."', quiet: false }]);

        // The player knows the party, the language and the table, and what the master said: never the opening.
        expect(briefs[0]).toContain("You play in Italian.");
        expect(briefs[0]).toContain("Your characters: Ilaria (Fighter 2), a valley guard. You play them all, as one player plays a whole party. The adventure is written for a party of 3.");
        expect(briefs[0]).toContain("Master: Master's words 1.");
        expect(briefs.join("\n")).not.toContain("Play only the part");
        expect(briefs[1]).toContain('You: Ilaria: "Turn 1."');

        const transcript = readFileSync(transcriptFile(trial.folder), "utf8");
        expect(transcript).toContain("## Turn 0 · Master\n\nMaster's words 1.\n\n> Tools: scene open");
        expect(transcript).toContain('## Turn 2 · Player\n\nIlaria: "Turn 2."');
        expect(transcript).toContain("## Turn 2 · Master\n\nMaster's words 3.");
    });

    it("end once the player's turns ran out, the master's answer to the last one kept", async () => {
        const ended = await play(table());
        expect(ended).toMatchObject({ phase: "done", end: "turns", turn: mostTurns });
        expect(sent.length).toBe(mostTurns + 1);
        expect(readFileSync(transcriptFile(trial.folder), "utf8")).toContain(`## Turn ${mostTurns} · Master`);
    });

    it("end where someone asked to stop, before the player's next words reach the master", async () => {
        const stopping = table(async () => {
            if (sent.length === 2) {
                askToStop(trial.folder);
            }

            return await plainAnswer();
        });
        expect(await play(stopping)).toMatchObject({ end: "stopped", turn: 1 });
        expect(sent.length).toBe(2);
    });

    it("end failed where the master's turn failed, with the words of what failed, or the player said nothing", async () => {
        const failing = table(() => Promise.resolve({ failed: { error: "Codex said: quota reached", code: "host-said", values: { host: "Codex", why: "quota reached" } } }));
        expect(await play(failing)).toMatchObject({ end: "failed", why: "Codex said: quota reached", code: "host-said", values: { host: "Codex", why: "quota reached" }, turn: 0 });

        trial = newTrial(root, { ...trial.state, phase: "copy", turn: 0 });
        sent = [];
        expect(await play(table(), player(() => "  "))).toMatchObject({
            end: "failed",
            why: "the player's app, Claude Code with haiku, gave no answer",
            code: "trial-player-silent",
            values: { host: "Claude Code", model: "haiku" },
            turn: 0,
        });
        expect(trial.folder.endsWith("2")).toBe(true);
    });

    it("have the player choose among the master's buttons by number, the first where the answer names none, and say the choice in the dialogue", async () => {
        closedAfter = 1;
        const asking = table(async (_text, choose) => {
            const sofar = { said: "Two doors, a draught under the blue one.", lines: ["Roll: 14"], asked: [{ question: "Knock?", chose: "Yes" }] };
            const chosen = await choose("Which door?", ["The red one", "The blue one", "Neither"], sofar);
            return { said: "The door opens.", lines: ["Roll: 14"], tools: [], asked: [{ question: "Which door?", chose: ["The red one", "The blue one", "Neither"][chosen] ?? "" }] };
        });
        const ended = await play(asking, player((brief) => (brief.includes("## The master asks") ? (briefs.length === 1 ? "I pick 1" : "none") : 'Ilaria: "Go."')));
        expect(ended.end).toBe("closed");
        // What the turn has shown so far comes before the question: the player never chooses blind.
        expect(briefs[0]).toContain("The master asked: Knock?\nYou chose: Yes\n\nTable: Roll: 14\n\nMaster: Two doors, a draught under the blue one.\n\n## The master asks");
        expect(briefs[0]).toContain("## The master asks\n\nWhich door?\n\n0: The red one\n1: The blue one\n2: Neither\n\nAnswer with the number of your choice alone.");
        const transcript = readFileSync(transcriptFile(trial.folder), "utf8");
        expect(transcript).toContain("> Asked: Which door? · chosen: The blue one");
        expect(transcript).toContain("> Asked: Which door? · chosen: The red one");
        expect(transcript).toContain("> Table: Roll: 14");
        expect(briefs.at(-1) ?? "").toContain("The master asked: Which door?\nYou chose: The blue one");
    });

    it("keep each trial in a folder of its own, numbered, out of any repository", () => {
        const second = newTrial(root, { ...trial.state, phase: "copy" });
        expect(second.state.number).toBe(2);
        expect(readFileSync(join(root, ".trials", ".gitignore"), "utf8")).toBe("*\n");
        expect(existsSync(join(root, ".trials", "2", "state.yaml"))).toBe(true);
    });
});
