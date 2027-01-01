import { appendFileSync, chmodSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { scene } from "../src/commands/scene/scene.ts";
import type { Context } from "../src/core/context.ts";
import { fightGuidance, inPlay, makeTempFolder, noMapText, pcTold, playerStop, playerTold, playerTurn, readLogFile, removeFolder, shownAtOnceText, systemPageCount, testContext, toldTurn, travelGuidance } from "./support.ts";

let folder: string;
let context: Context;
// What the first order of a fight says of its end (T-319).
const fightOver = "No one is hostile now: the fight is over, and its turns ended. Close the scene once its question is settled, or go on with it as another kind, with scene now and type, such as type social.";
const fightEnd = "When the fight ends, with no foe left to act in the round, end its turns with `scene order` naming no one: the scene goes on; close it only when the story moves to another place or time.";

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
    inPlay(folder);
    await rpg("write", "Ennio", "--type", "character", "--set", "role=pc", "--set", "grit=12/12", "--add", "inventory=[[Rushlight]] 18");
    await rpg("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "grit=7/7");
    await rpg("write", "Varro", "--type", "character", "--set", "role=npc");
    await rpg("write", "Livia", "--type", "character", "--set", "role=npc", "--set", "status=dead");
    await rpg("write", "Ossario", "--type", "place", "--add", "contains=[[Ennio]]", "--add", "contains=[[Lena]]");
    await rpg("write", "Cripta", "--type", "place", "--add", "contains=[[Ossario]]");
    await rpg("write", "Annegato", "--type", "creature", "--set", "grit=22/22", "--set", "uses=1/1");
    await rpg("write", "Lupo", "--type", "creature", "--set", "grit=11/11");
    await rpg("write", "Fuoco fatuo", "--type", "creature", "--text", "Una luce che inganna.");
});

afterEach(() => removeFolder(folder));

function rpg(...args: string[])
{
    return runCommandLine(args, context);
}

async function ok(...args: string[]): Promise<string>
{
    const result = await rpg(...args);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

function stateFile(): string
{
    return readFileSync(join(folder, "state.yaml"), "utf8");
}

describe("rpg scene, a challenge", () => {
    it("asks for its clocks where none is on the table, and names those there, which may be another matter's (T-426)", async () => {
        const wanted = "No clock is on the table: before the first round write this challenge's goal and its pressure";
        await ok("write", "La piena", "--type", "event", "--set", "clock=0/4");
        await ok("write", "Il crollo", "--type", "event", "--set", "clock=4/4", "--set", "clock-name=Il soffitto cede", "--set", "status=happened");
        expect(await ok("scene", "open", "--title", "Fuga", "--type", "challenge")).toContain(wanted);
        await ok("scene", "close", "--summary", "Fuori.");
        await ok("write", "La piena", "--set", "clock-name=L'acqua sale");
        const opened = await ok("scene", "open", "--title", "Fuga", "--type", "challenge");
        expect(opened).not.toContain("No clock is on the table");
        expect(opened).toContain("On the table already: La piena. Unless they are this challenge's own, before the first round write this challenge's goal and its pressure");
        await ok("scene", "close", "--summary", "Fuori.");
        await ok("write", "La piena", "--set", "status=cancelled");
        expect(await ok("scene", "open", "--title", "Ossario", "--type", "exploration")).not.toContain(wanted);
    });
});

describe("rpg scene, the story the player reads (D-656)", () => {
    it("SCN-6: hands the player's character the turn with what happened since their last turn, as the log has it, six at most, and never before a first turn of theirs (T-502)", async () => {
        await ok("write", "Varro#Il patto", "--secret", "--text", "Ha venduto la cripta.");
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--with", "[[Ennio]]", "--with", "[[Lena]]", "--creatures", "Annegato=2");
        await ok("reveal", "Varro", "--to", "Ennio");
        const first = await ok("scene", "order", "--order", "Ennio", "--order", "Annegato 1", "--order", "Lena", "--order", "Annegato 2");
        expect(first).not.toContain("Since Ennio's last turn");
        await ok("scene", "next");
        await ok("reveal", "Varro#Il patto", "--to", "Ennio");
        await ok("reveal", "Varro#Il patto", "--to", "Lena");

        for (const name of ["Ferita", "Paura", "Fango", "Freddo", "Buio"]) {
            await ok("effect", "add", "Lena", name);
        }

        await ok("scene", "next");
        await ok("scene", "leave", "--who", "Annegato 2");
        expect(await ok("scene", "next")).toContain(
            "Since Ennio's last turn: Ennio learned Varro#Il patto · Annegato 2 left the scene · Lena: Ferita · Lena: Paura · Lena: Fango · Lena: Freddo, and 1 more. "
                + "Tell each one Ennio saw or heard, if your story has not yet.",
        );
        await ok("scene", "next");
        expect(await ok("scene", "next")).not.toContain("Since Ennio's last turn");
    });

    it("SCN-6: on the turn of one the player knows by the words of seen, tells the master how to change them that works for it (T-502)", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=1", "--seen", "Annegato=ombra nell'acqua");
        await ok("scene", "add", "--creatures", "Annegato=1", "--seen", "Annegato=mano dal fango");
        const knows = (copy: string, words: string): string =>
            `The player knows ${copy} only as "${words}". If this turn shows more of them, give it before scene next with scene add seen ${copy}=<what Ennio now sees>, or reveal Annegato, which names every Annegato.`;
        expect(await ok("scene", "order", "--order", "Annegato 1", "--order", "Ennio", "--order", "Annegato 2")).toContain(knows("Annegato 1", "ombra nell'acqua"));
        expect(await ok("scene", "next")).not.toContain("only as");
        expect(await ok("scene", "next")).toContain(knows("Annegato 2", "mano dal fango"));
        // What the reminder asks works: the copy by its own name, the others untouched (VIEW-4).
        expect(await ok("scene", "add", "--seen", "Annegato 2=annegato col forcone")).toBe("Seen: Annegato 2 as annegato col forcone. The story calls them so, never by name, until the character learns it and you reveal them.");
        expect(await ok("scene", "next")).toContain(knows("Annegato 1", "ombra nell'acqua"));
        await ok("scene", "next");
        expect(await ok("scene", "next")).toContain(knows("Annegato 2", "annegato col forcone"));
        await ok("reveal", "Annegato");
        expect(await ok("scene", "next")).not.toContain("only as");
    });

    it("VIEW-4: says copies that enter with no words of their own show by their creature's, and how to give them theirs", async () => {
        // At open as at add, the story calls by the words of seen who the player knows only so (D-657).
        expect(await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=1", "--seen", "Annegato=ombra nell'acqua")).toContain(
            "\nSeen: Annegato as ombra nell'acqua. The story calls them so, never by name, until the character learns it and you reveal them.",
        );
        expect(await ok("scene", "add", "--creatures", "Annegato=2")).toContain(
            'Annegato 2, Annegato 3 show as "ombra nell\'acqua", as Annegato does: give each words of their own with scene add seen Annegato 2=<what the character sees>.',
        );
        expect(await ok("scene", "add", "--creatures", "Annegato=1", "--seen", "Annegato=mano dal fango")).not.toContain("show as");
        expect((await runCommandLine(["scene", "add", "--seen", "Annegato 9=ombra"], context)).output).toContain("there is no character or creature of that name in the scene");
    });

    it("REV-3: reminds the player's character knows what reveal records only once the master told it; never for another who learns it (T-502)", async () => {
        const tell = "Ennio knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Ennio learns it.";
        expect(await ok("reveal", "Varro")).toBe(`Ennio now knows Varro. ${tell}`);
        expect(await ok("reveal", "Varro", "--to", "Lena")).toBe("Lena now knows Varro.");
        expect(await ok("reveal", "Varro")).toBe("Nothing new to record. Already known: Ennio: Varro.");
    });
});

describe("rpg scene", () => {
    it("says that the title of a closed scene is no page when show is given it, and gives the open one's log (SCN-10)", async () => {
        await ok("scene", "open", "--title", "Al molo", "--type", "exploration");
        expect(await ok("show", "Al molo")).toBe([
            "Al molo (exploration, open) at Ossario: what happened since it opened, from the log.",
            "Nothing yet.",
            "Where each one stands is not kept: leave it out of a recap, and ask the player only when it matters to their next move.",
        ].join("\n"));
        expect((await rpg("show", "Al molo#Il pontile")).output).toContain("Al molo is the open scene, not a page: show it without a section for what happened so far.");
        await ok("scene", "close", "--summary", "Arrivati al molo.");
        expect((await rpg("show", "al molo")).output).toBe("There is no page named al molo. Al molo is a scene that closed, not a page (exploration): Arrivati al molo.");
        expect((await rpg("show", "Altrove")).output).toBe("There is no page named Altrove. Look for it with the find command.");
    });

    it("never takes the scene away when its close cannot find a page: the close stops with the scene still open", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Lupo=1");
        writeFileSync(join(folder, "world", "Lena.md"), "Un'altra Lena.\n");
        expect((await rpg("scene", "close", "--summary", "Fine.")).exitCode).toBe(1);
        expect(stateFile()).toContain("scene:");
    });

    it("opens a scene where the character is, with the party there and numbered copies with the creature's counters", async () => {
        await ok("advance", "--to", "day 2, 14:10");
        expect(await ok("scene", "open", "--title", "Scontro all'ossario", "--type", "combat", "--creatures", "Annegato=2")).toBe(
            `Scene opened, day 2, 14:10: Scontro all'ossario (combat) at Ossario. In it: Ennio: grit 12/12; Lena: grit 7/7; Annegato 1: grit 22/22 · uses 1/1; Annegato 2: grit 22/22 · uses 1/1.\n${noMapText("Ossario")}\n${
                shownAtOnceText(["Annegato 1", "Annegato 2"])
            }\n${fightGuidance}`,
        );
        expect(stateFile()).toContain(
            'scene:\n  title: Scontro all\'ossario\n  type: combat\n  place: "[[Ossario]]"\n  opened: day 2, 14:10\n  with:\n    - "[[Ennio]]"\n    - "[[Lena]]"\n  copies:\n    Annegato 1:\n      creature: "[[Annegato]]"\n    Annegato 2:\n      creature: "[[Annegato]]"\n',
        );
        const [opened, copies] = readLogFile(folder).slice(-2);
        expect(opened).toMatchObject({ type: "scene-opened", visibility: "public", data: { title: "Scontro all'ossario", type: "combat", place: "[[Ossario]]", with: ["[[Ennio]]", "[[Lena]]"] } });
        expect(opened.data.copies).toBeUndefined();
        expect(copies).toMatchObject({ type: "scene-changed", visibility: "hidden", data: { copies: { "Annegato 1": { creature: "[[Annegato]]" } } } });
        expect((copies.data.copies as Record<string, Record<string, unknown>>)["Annegato 1"].grit).toBeUndefined();
    });

    it("runs the turns, changes a copy's counters with change, and closes with a summary that keeps the enemies' numbers hidden", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=2");
        expect(await ok("scene", "order", "--order", "lena", "--order", "Annegato 1", "--order", "[[Ennio]]", "--order", "Annegato 2")).toBe(
            `Order: Lena · Annegato 1 · Ennio · Annegato 2.\nRound 1 · now Lena (then Annegato 1).\n${toldTurn("Lena", "Ennio")}\n${fightEnd}\n${noMapText("Ossario")}`,
        );
        expect(await ok("scene", "next")).toBe(`Round 1 · now Annegato 1 (then Ennio).\n${toldTurn("Annegato 1", "Ennio")}`);
        await ok("scene", "next");
        await ok("scene", "next");
        expect(await ok("scene", "next")).toBe(`Round 2 · now Lena (then Annegato 1).\n${toldTurn("Lena", "Ennio")}`);

        expect(await ok("change", "annegato 1", "grit", "--by=-9", "--why", "freccia")).toBe("Annegato 1: grit 22/22 → 13/22.");
        expect(await ok("change", "Annegato 2", "grit", "--by=-30")).toBe("Annegato 2: grit 22/22 → 0/22: at 0, 8 beyond.");
        expect(await ok("change", "Lena", "grit", "--by=-2")).toBe("Lena: grit 7/7 → 5/7.");
        expect(readLogFile(folder).filter((entry) => entry.type === "counter-changed").map((entry) => [entry.data.page, entry.visibility, entry.data.copy])).toEqual([["Annegato 1", "hidden", true], ["Annegato 2", "hidden", true], [
            "Lena",
            "public",
            undefined,
        ]]);
        expect(readFileSync(join(folder, "world", "creatures", "Annegato.md"), "utf8")).toContain("grit: 22/22");
        expect(await ok("status")).toContain("Scene: Ossario (combat) at Ossario, with Ennio, Lena; round 2, Lena's turn; copies: Annegato 1: grit 13/22 · uses 1/1; Annegato 2: grit 0/22 · uses 1/1");

        expect(await ok("scene", "close", "--summary", "Gli annegati cadono; Lena è ferita.")).toBe(
            "Scene closed after 2 rounds: Ossario. Copies gone: Annegato 1: grit 13/22 · uses 1/1; Annegato 2: grit 0/22 · uses 1/1. Advance any time it took that you have not advanced yet; write on their pages what it changed for good, such as a fire put out or a door broken, and put right there what is no longer true of who was in it."
                // Closed on Lena's turn, the foe after her still to act, never the fallen one (T-564).
                + "\nAnnegato 1 had not acted yet in round 2: tell what they do, rolled first where it can fail, or why they do not act."
                // Who fell, by their creature, and that what they carried is there for the player to take (D-530).
                + "\nFallen here: Annegato 2 (show Annegato). What they carried lies where they fell: tell what the party sees, and let the player say what is taken, and by whom."
                // A creature of the campaign written without its experience points is named, not left out in silence (DAT-11).
                + "\nrenown: Annegato 2 counts nothing, with no renown-value on Annegato: write it, such as write Annegato, set renown-value=…, and share it. Leave out what the party summoned; "
                + "count those overcome another way and what the story rewards, as you judge, and tell the player only what each gained."
                // The scene is a chapter of the book, for the master to write (T-227).
                + "\nThe book: scene 1 waits for the next chapter; if the story turned here (a goal reached or lost, a place left, a night passed), write it now with book, while the scenes are fresh; else at a later scene's end."
                + "\nSaved: 1 - Ossario.",
        );
        expect(stateFile()).not.toContain("scene:");
        // The close, then the save it makes (SAV-3).
        const [copies, closed, saved] = readLogFile(folder).slice(-3);
        expect(copies).toMatchObject({ type: "scene-changed", visibility: "hidden", data: { copies: { "Annegato 1": { grit: "13/22" } } } });
        expect(closed).toMatchObject({ type: "scene-closed", visibility: "public", data: { title: "Ossario", type: "combat", rounds: 2, summary: "Gli annegati cadono; Lena è ferita." } });
        expect(saved).toMatchObject({ type: "saved", visibility: "public", data: { save: 1, label: "Ossario", why: "scene closed" } });
        expect(closed.data.copies).toBeUndefined();
        expect((await rpg("change", "Annegato 1", "grit", "--by=-1")).output).toBe("There is no page named Annegato 1. Look for it with the find command.");
    });

    it("tells the master at the table's chat that the page writes whose turn it was above each told, and only there (D-586, SCN-12)", async () => {
        const atTable = { ...context, chat: { calls: 0, atTable: true } };
        const table = async (...args: string[]): Promise<string> => (await runCommandLine(args, atTable)).output;
        const mark = "The page writes whose turn it was above each told: never write the order or whose turn it is yourself.";
        const told = ["--told", "Lena leaps the fallen beam, her blade flashing in the torchlight."];
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=1");
        expect(await table("scene", "order", "--order", "Lena", "--order", "Annegato 1", "--order", "Ennio")).toBe(
            `Order: Lena · Annegato 1 · Ennio.\nRound 1 · now Lena (then Annegato 1).\n${mark}\n${toldTurn("Lena", "Ennio")}\n${fightEnd}\n${noMapText("Ossario")}`,
        );
        expect(await table("scene", "next", ...told)).toBe(`Round 1 · now Annegato 1 (then Ennio).\n${mark}\n${toldTurn("Annegato 1", "Ennio")}`);
        expect(await ok("scene", "next")).not.toContain(mark);
        // The turns ended, nothing to show.
        expect(await table("scene", "order", "--order", "")).not.toContain(mark);
    });

    it("SCN-12: at the table passes a turn only told, the player's character's too, and hands told to the page before the turn passes, shown once it has: never for a pass that cannot be written, told once by the next (T-658)", async () => {
        const handed: [string, string, string][] = [];
        const turn = (): string => /^ {2}turn: (.*)$/m.exec(stateFile())?.[1] ?? "";
        const page = {
            choose: async () => undefined,
            turnTold: (told: string) => {
                const before = turn();
                return () => void handed.push([told, before, turn()]);
            },
        };
        const atTable = { ...context, chat: { calls: 0, atTable: true }, page };
        const next = async (...told: string[]): Promise<string> => (await runCommandLine(["scene", "next", ...told], atTable)).output;
        const ask = "The player reads told and nothing of your thinking. Call scene next again with it.";
        await ok("write", "Ennio", "--type", "character", "--set", "role=pc");
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=1");
        await ok("scene", "order", "--order", "Ennio", "--order", "Annegato 1");
        expect(await next()).toBe(
            `Not passed: scene next takes told, the turn that ends told to the player: what Ennio's action did, after any dice, as they live it, never their words again, whole, as a great game master tells it. ${ask}`,
        );
        expect(await next("--told", "[turns] It falls.")).toContain("Not passed");
        expect(stateFile()).toMatch(/^ {2}turn: Ennio$/m);
        chmodSync(join(folder, "log.jsonl"), 0o444);
        expect(await next("--told", "Ennio's spear finds the drowned man's throat, and black water pours from the wound.")).toMatch(/Nothing changed\.$/);
        chmodSync(join(folder, "log.jsonl"), 0o644);
        expect(handed).toEqual([]);
        expect(await next("--told", "Ennio's spear finds the drowned man's throat, and black water pours from the wound.")).toContain("now Annegato 1");
        expect(await next()).toBe(
            `Not passed: scene next takes told, the turn that ends told to the player: Annegato 1's turn, what they do and how it ends, as Ennio sees and hears it, whole, as a great game master tells it. ${ask}`,
        );
        expect(handed).toEqual([["Ennio's spear finds the drowned man's throat, and black water pours from the wound.", "Ennio", "Annegato 1"]]);
    });

    it("SCN-12: at the table shows a turn told after the turns ended, as when the last foe fled, and passes none", async () => {
        const shown: string[] = [];
        const page = { choose: async () => undefined, askTold: (told: string) => shown.push(told) };
        const atTable = { ...context, chat: { calls: 0, atTable: true }, page };
        const told = "The last drowned man slides back into the black water, and the ossuary falls silent.";
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=1");
        expect((await runCommandLine(["scene", "next", "--told", told], atTable)).output).toBe(
            "No turns run in Ossario, so no turn passed: the player has already read what you told, as your words: tell none of it again, and go on from where it ends; "
                + "if the fight is over, close the scene once its question is settled, or go on with it as another kind, with scene now and type.",
        );
        expect(shown).toEqual([told]);
        // Without words of story, or away from the table, it is refused as before.
        expect((await runCommandLine(["scene", "next", "--told", "Done."], atTable)).output).toContain("The scene has no order of turns");
        expect((await runCommandLine(["scene", "next", "--told", told], context)).output).toContain("The scene has no order of turns");
    });

    it("SCN-12: on the command line, with no page and no chat (D-658), takes told without asking for it", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=1");
        await ok("scene", "order", "--order", "Lena", "--order", "Annegato 1");
        expect(await ok("scene", "next", "--told", "Lena leaps the fallen beam, her blade flashing in the torchlight.")).toBe(
            `Round 1 · now Annegato 1 (then Lena).\n${toldTurn("Annegato 1", "Ennio")}`,
        );
        expect(await ok("scene", "next")).toMatch(/^Round 2 · now Lena \(then Annegato 1\)\./);
    });

    it("tells the master who enters as someone for the player, met before only by sight, until words or a name are given (T-623)", async () => {
        await ok("write", "Ennio", "--type", "character", "--set", "role=pc");
        await ok("scene", "open", "--title", "Al guado", "--type", "social", "--with", "Ennio", "--with", "Varro", "--seen", "Varro=un uomo col cappuccio");
        await ok("scene", "close", "--summary", "Passa oltre.");
        const note = 'The player reads "someone" for Varro, never named to their character: scene add, seen Varro=<what the character sees>, or reveal Varro once they know who it is.';
        expect(await ok("scene", "open", "--title", "Alla locanda", "--type", "social", "--with", "Ennio", "--with", "Varro")).toContain(note);
        const people = async (): Promise<string[]> => (JSON.parse(await ok("view", "--json")) as { openScene: { who: { name: string; }[]; }; }).openScene.who.map((one) => one.name);
        expect(await people()).toContain("someone");
        expect(await ok("scene", "add", "--seen", "Varro=l'uomo del guado")).not.toContain("someone");
        expect(await people()).toContain("l'uomo del guado");
        await ok("scene", "close", "--summary", "Se ne va.");
        await ok("scene", "open", "--title", "Per strada", "--type", "social", "--with", "Ennio");
        expect(await ok("scene", "add", "--with", "Varro")).toContain(note);
        await ok("scene", "close", "--summary", "Si salutano.");
        await ok("reveal", "Varro");
        expect(await ok("scene", "open", "--title", "Al mulino", "--type", "social", "--with", "Ennio", "--with", "Varro")).not.toContain("someone");
    });

    it("plays a scene without turns, as in a game without initiative, and status remembers the last scenes", async () => {
        for (const [title, type] of [["Al guado", "social"], ["La palude", "travel"], ["Dal mugnaio", "social"], ["Il lupo", "combat"]]) {
            await ok("scene", "open", "--title", title, "--type", type);
            await ok("scene", "close", "--summary", `Finisce ${title}.`);
        }

        const status = await ok("status");
        expect(status).toContain("Last scenes: Il lupo (combat): Finisce Il lupo. · Dal mugnaio (social): Finisce Dal mugnaio. · La palude (travel): Finisce La palude.");
        expect(status).toContain("Scenes so far: 2 social, 1 combat, 1 travel");
        expect(await ok("scene", "open", "--title", "Sola", "--type", "rest", "--with", "Varro", "--place", "[[Cripta]]")).toBe("Scene opened: Sola (rest) at Cripta. In it: Varro.");
    });

    it("adds characters and creatures, numbering copies after those there, and puts newcomers last in the order", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lena", "--order", "Annegato 1");
        expect(await ok("scene", "add", "--creatures", "Annegato=2", "--creatures", "[[Lupo]]", "--with", "Varro")).toBe(
            "Added to Ossario: Varro; Annegato 2: grit 22/22 · uses 1/1; Annegato 3: grit 22/22 · uses 1/1; Lupo 1: grit 11/11. They take their turns last: change the order with scene order if needed.",
        );
        expect(stateFile()).toContain("order:\n    - Ennio\n    - Lena\n    - Annegato 1\n    - Varro\n    - Annegato 2\n    - Annegato 3\n    - Lupo 1");
    });

    it("keeps the round and the turn when the order changes in a running scene, and leaves out who takes no turn", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=2");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lena", "--order", "Annegato 1", "--order", "Annegato 2");

        for (let turn = 0; turn < 5; turn++) {
            await ok("scene", "next");
        }

        await ok("change", "Annegato 2", "grit", "--to", "0");
        expect(await ok("scene", "order", "--order", "Annegato 1", "--order", "Lena", "--order", "Ennio")).toBe(
            "Order: Annegato 1 · Lena · Ennio. No turn: Annegato 2. Who has a will at stake, a companion, an ally or someone with an aim of their own, takes a turn; only who just watches stays out.\nRound 2 · now Lena (then Annegato 1).",
        );
        // Ennio acted in round 2 already, Annegato 1 not yet: the new order goes on from who has not (SCN-6, T-564).
        expect(await ok("scene", "next")).toBe(`Round 2 · now Annegato 1.\n${toldTurn("Annegato 1", "Ennio")}`);
        expect(await ok("scene", "next")).toBe(`Round 3 · now Annegato 1 (then Lena).\n${toldTurn("Annegato 1", "Ennio")}`);
        await ok("scene", "next");
        // At the hand-back, once a round, who of the scene still has no turn (T-502, SCN-6).
        expect(await ok("scene", "next")).toBe(
            `Round 3 · now Ennio${playerTurn} (then Annegato 1)${playerStop}${
                playerTold("Ennio")
            } No turn: Annegato 2. Who has a will at stake, a companion, an ally or someone with an aim of their own, takes a turn; only who just watches stays out.\nMark with scene use what Ennio uses of the turn, as it happens: move, deed, parry. ${
                pcTold("Ennio")
            }`,
        );
        expect(await ok("scene", "next")).toBe(`Round 4 · now Annegato 1 (then Lena).\n${toldTurn("Annegato 1", "Ennio")}`);
    });

    it("reads from the creature what a copy did not change, even a counter written after the copy entered, and refuses to change the creature while its copies fight", async () => {
        await ok("scene", "open", "--title", "Palude", "--type", "combat", "--creatures", "Fuoco fatuo", "--creatures", "Annegato");
        expect((await rpg("change", "Fuoco fatuo 1", "grit", "--by=-1")).output).toBe(
            'Fuoco fatuo 1 has no field "grit". It has no counters. To add one to Fuoco fatuo 1 alone, use write, such as set grit=12/12. To give it to every Fuoco fatuo, write it on Fuoco fatuo once the scene is closed.',
        );
        expect((await rpg("write", "Fuoco fatuo", "--set", "grit=5/5")).output).toBe(
            "Fuoco fatuo has copies in the open scene, which read from it what they do not change: Fuoco fatuo 1. Change a copy; to change Fuoco fatuo for all, close the scene first. Nothing changed.",
        );
        writeFileSync(join(folder, "world", "creatures", "Fuoco fatuo.md"), "---\ngrit: 5/5\ndifesa: 12\n---\n\nUna luce che inganna.\n");
        expect(await ok("change", "Fuoco fatuo 1", "grit", "--by=-2")).toBe("Fuoco fatuo 1: grit 5/5 → 3/5.");
        expect(await ok("change", "Fuoco fatuo 1", "difesa", "--by=-2")).toBe("Fuoco fatuo 1: difesa 12 → 10.");
        expect(stateFile()).toContain('    Fuoco fatuo 1:\n      creature: "[[Fuoco fatuo]]"\n      grit: 3/5\n      difesa: 10\n');
        expect(await ok("status")).toContain("copies: Fuoco fatuo 1: grit 3/5 · difesa 10; Annegato 1: grit 22/22 · uses 1/1");

        const creature = await rpg("change", "Annegato", "grit", "--by=-3");
        expect(creature.exitCode).toBe(1);
        expect(creature.output).toBe(
            "Annegato has copies in the open scene, which read from it what they do not change: Annegato 1 (grit 22/22 · uses 1/1). Change a copy; to change Annegato for all, close the scene first. Nothing changed.",
        );
        expect(await ok("change", "Lupo", "grit", "--by=-1")).toBe("Lupo: grit 11/11 → 10/11.");
    });

    it("takes a single text or an object where it takes a list, as an MCP client may send them", async () => {
        const opened = await scene.run(scene.input.parse({ action: "open", title: "Ossario", type: "combat", with: "Lena", creatures: { Lupo: 2 } }), context);
        expect(scene.format(opened)).toBe(`Scene opened: Ossario (combat) at Ossario. In it: Lena: grit 7/7; Lupo 1: grit 11/11; Lupo 2: grit 11/11.\n${noMapText("Ossario")}\n${shownAtOnceText(["Lupo 1", "Lupo 2"])}\n${fightGuidance}`);
        expect(scene.format(await scene.run(scene.input.parse({ action: "order", order: "Lena" }), context))).toBe(
            `Order: Lena. No turn: Lupo 1, Lupo 2. Who has a will at stake, a companion, an ally or someone with an aim of their own, takes a turn; only who just watches stays out.\nRound 1 · now Lena.\n${
                toldTurn("Lena", "Ennio")
            }\n${fightEnd}\n${noMapText("Ossario")}`,
        );
        expect(scene.format(await scene.run(scene.input.parse({ action: "close", summary: "Fuggono.", creatures: {}, with: [] }), context))).toContain("Scene closed after 1 round: Ossario.");
    });

    it("takes links separated by commas in one text as their list, as a model may send them (SCN-8)", async () => {
        const opened = await scene.run(scene.input.parse({ action: "open", title: "Al molo", type: "social", with: "[[Ennio]], [[Lena]], [[Varro]]" }), context);
        expect(scene.format(opened)).toContain("In it: Ennio: grit 12/12; Lena: grit 7/7; Varro.");
        expect(await ok("scene", "order", "--order", "[[Varro]], [[Ennio]]")).toContain("Order: Varro · Ennio. No turn: Lena.");
        expect(await ok("scene", "leave", "--who", "[[Lena]],[[Varro]]")).toContain("Lena, Varro left the scene.");
    });

    it("gives in the open scene's log why a page was written, and keeps it for a copy too", async () => {
        await ok("scene", "open", "--title", "Al molo", "--type", "combat", "--creatures", "Lupo=1");
        await ok("write", "Varro", "--set", "attitude=wary", "--why", "ha visto il lupo");
        await ok("write", "Lupo 1", "--set", "frightened=true", "--why", "il fuoco");
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "page-updated", visibility: "hidden", data: { page: "Lupo 1", copy: true, why: "il fuoco" } });
        expect(await ok("show", "Al molo")).toContain("wrote Varro (ha visto il lupo)");
    });

    it("says what is wrong, and how to fix it", async () => {
        const refusals: [string[], string][] = [
            [["scene", "next"], "No scene is open: open one with scene open, giving its title and type."],
            [["scene", "close", "--summary", "x"], "No scene is open: there is nothing to close."],
            [["scene", "open", "--title", "X"], "Give the scene a title and a type: combat, social, exploration, travel, rest, challenge, other."],
            [["scene", "open", "--title", "X", "--type", "fight"], 'Invalid input for "scene"'],
            [["scene", "open", "--title", "X", "--type", "combat", "--summary", "y"], "scene open does not take summary: it takes title, type, place, with, creatures, now, seen."],
            [
                ["scene", "open", "--title", "X", "--type", "combat", "--creatures", "Annegati=2"],
                `There is no creature named Annegati. The campaign's creatures are: Annegato, Fuoco fatuo, Lupo. The system fake has ${systemPageCount("fake", "creatures")} creatures, named in English`,
            ],
            [["scene", "open", "--title", "X", "--type", "combat", "--creatures", "Varro"], "Varro is a character, not a creature: characters enter with with."],
            [["scene", "open", "--title", "X", "--type", "combat", "--creatures", "Annegato=0"], "Give how many Annegato enter as a whole number from 1 to 50, such as Annegato=2."],
            [["scene", "open", "--title", "X", "--type", "combat", "--creatures", "Annegato=due"], "Give how many Annegato enter"],
            [["scene", "open", "--title", "X", "--type", "combat", "--creatures", "Annegato=30", "--creatures", "Annegato=30"], "A scene takes at most 50 copies of Annegato; it has 0."],
            [
                ["scene", "open", "--title", "X", "--type", "combat", "--with", "Livia"],
                "Livia is dead (status dead): leave them out and tell the body as part of the place, then reveal Livia, status, once the character knows who it was. If they rise, set their status first.",
            ],
            [["scene", "open", "--title", "X", "--type", "combat", "--with", "Annegato"], "Annegato is a creature, not a character: creatures enter as copies, with creatures, such as Annegato=1."],
            [["scene", "open", "--title", "X", "--type", "combat", "--with", "Nessuno"], "There is no page named Nessuno."],
            [["scene", "open", "--title", "X", "--type", "combat", "--place", "Ennio"], "Ennio is a character, not a place."],
        ];

        for (const [args, message] of refusals) {
            const result = await rpg(...args);
            expect(result.exitCode, args.join(" ")).toBe(1);
            expect(result.output, args.join(" ")).toContain(message);
        }

        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato");
        const open: [string[], string][] = [
            [["scene", "open", "--title", "Altra", "--type", "social"], "A scene is open: Ossario. Close it first with scene close and a summary."],
            [["scene", "next"], "The scene has no order of turns: set it with scene order, after rolling for it if the game does."],
            [["scene", "order", "--order", "Ennio", "--order", "Varro"], "Varro is not in the scene. In it: Ennio, Lena, Annegato 1."],
            [["scene", "order", "--order", "Ennio", "--order", "ennio"], "Ennio is in the order twice: give each one once."],
            [["scene", "add", "--with", "Lena"], "Lena is already in the scene."],
            [["scene", "add"], "Give who enters the scene: with (characters) or creatures (such as Annegato=1); or seen, what the character sees of who is already in it."],
            [["scene", "close"], "Give the scene a summary of one or two sentences: what happened, as the player saw it."],
            [["change", "Annegato 1", "creature", "--by=1"], "creature is the creature Annegato 1 copies, not a counter."],
            [["change", "Annegato 1", "mana", "--by=1"], 'Annegato 1 has no field "mana". Its counters: grit 22/22, uses 1/1.'],
        ];

        for (const [args, message] of open) {
            const result = await rpg(...args);
            expect(result.exitCode, args.join(" ")).toBe(1);
            expect(result.output, args.join(" ")).toContain(message);
        }
    });

    it("numbers copies past the pages that carry their names, such as a copy written as a character", async () => {
        await ok("write", "Annegato 1", "--type", "character", "--set", "creature=[[Annegato]]");
        expect(await ok("scene", "open", "--title", "X", "--type", "combat", "--creatures", "Annegato=2")).toContain("Annegato 2: grit 22/22 · uses 1/1; Annegato 3: grit 22/22 · uses 1/1.");
    });

    it("keeps comments and keys written by hand in the scene, and closes a scene that cannot be read", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato");
        writeFileSync(join(folder, "state.yaml"), stateFile().replace("  copies:", "  # il capo è il primo\n  note: Annegato 1 è il capo\n  copies:"));
        await ok("change", "Annegato 1", "grit", "--by=-1");
        expect(stateFile()).toContain("  # il capo è il primo\n  note: Annegato 1 è il capo\n  copies:");
        expect(stateFile()).toContain("grit: 21/22");

        writeFileSync(join(folder, "state.yaml"), "scene:\n  type: duel\n");
        expect(await ok("validate")).toContain("- state.yaml: The open scene in state.yaml is not valid: title: Invalid input");
        expect((await rpg("scene", "next")).output).toContain("To fix it, close it with scene close and a summary, then open it again.");
        expect((await rpg("change", "Annegato 1", "grit", "--by=-1")).output).toContain("The open scene in state.yaml cannot be read: validate shows how to fix it.");
        expect(await ok("change", "Lena", "grit", "--by=-1")).toBe("Lena: grit 7/7 → 6/7.");
        expect(await ok("scene", "close", "--summary", "Si interrompe.")).toContain("The open scene could not be read (");
        expect(stateFile()).not.toContain("scene:");

        writeFileSync(join(folder, "state.yaml"), 'scene: ""\n');
        expect(await ok("scene", "open", "--title", "Y", "--type", "social")).toContain("Scene opened: Y (social)");
        writeFileSync(join(folder, "state.yaml"), 'scene:\n  title: X\n  type: combat\n  with: ["[[Nessuno]]"]\n');
        expect(await ok("validate")).toBe("1 problem:\n- state.yaml: The open scene links to [[Nessuno]], which does not exist. Fix: create that page, or close the scene and open it again.");
    });

    it("leaves out log lines written wrongly by hand, which validate reports", async () => {
        appendFileSync(join(folder, "log.jsonl"), '{"id":"x1","at":"2026-10-03T00:00:00Z","type":"scene-closed"}\n{"id":"x2","at":"2026-10-03T00:00:00Z","type":"scene-closed","data":{"title":"Vecchia"}}\n');
        const status = await ok("status");
        expect(status).not.toContain("Last scenes");
        expect(status).toContain("1 problem in the campaign");
        expect(await ok("validate")).toContain("- log.jsonl: line 11 is not an entry: it needs id, at, type and data.");
    });
});

describe("a fight that breaks out in a scene of another type (D-593)", () => {
    it("reads who and the order written as one text with commas as the members they name (T-357)", async () => {
        await ok("scene", "open", "--title", "Cena da Bertoldo", "--type", "social", "--creatures", "Lupo=2");
        expect(await ok("scene", "hostile", "--who", "Lupo 1, Lupo 2")).toContain("Marked hostile: Lupo 1, Lupo 2.");
        expect(await ok("scene", "order", "--order", "Lupo 1, Ennio, Lupo 2")).toContain("Order: Lupo 1 · Ennio · Lupo 2.");
        // A name that is no member stays as given, and is refused as before.
        expect((await runCommandLine(["scene", "calm", "--who", "Lupo 1, Bertoldo"], context)).output).toContain("Lupo 1, Bertoldo is not in the scene");
    });

    it("says how to end the turns and go on when the last foe leaves with turns on (T-319)", async () => {
        await ok("scene", "open", "--title", "Cena da Bertoldo", "--type", "social", "--creatures", "Lupo");
        await ok("scene", "hostile", "--who", "Lupo 1");
        await ok("scene", "order", "--order", "Lupo 1", "--order", "Ennio");
        expect(await ok("scene", "leave", "--who", "Lupo 1")).toBe(`Lupo 1 (grit 11/11) left the scene.\n${fightOver}`);
        expect(stateFile()).not.toMatch(/order:|round:|turn:/);
        expect(await ok("show", "Cena da Bertoldo")).toContain("- turns ended");
        // The scene goes on as another kind, its line kept (SCN-11).
        expect(await ok("scene", "now", "--type", "social")).toBe(
            "Cena da Bertoldo, with Ennio, Lena. It goes on as a social scene. If the story has cut to another place or time, close this scene and open the next; a fight breaking out here stays in it, with turns by `scene order`.",
        );
        expect(stateFile()).toMatch(/^ {2}type: social$/m);
    });

    it("SCN-5: ends the turns when the last foe leaves, as many as they were, and only when the scene had one", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Lupo=2");
        await ok("scene", "order", "--order", "Lupo 1", "--order", "Ennio", "--order", "Lupo 2");
        expect(await ok("scene", "leave", "--who", "Lupo 1")).not.toContain("fight is over");
        await ok("scene", "hostile", "--who", "Lupo 2");
        expect(await ok("scene", "leave", "--who", "Lupo 2")).toContain(fightOver);
        expect(stateFile()).not.toMatch(/order:|round:|turn:/);
        // The master ends the turns the engine already ended: nothing to do, and no error (SCN-6, T-502).
        const logged = readLogFile(folder).length;
        expect(await ok("scene", "order")).toBe("No turns run in Ossario: nothing to end, and the scene goes on. To start turns, give who takes them, in order. In the scene: Ennio, Lena.");
        expect(readLogFile(folder)).toHaveLength(logged);
    });

    it("marks who is hostile, gives how a fight is told at the first order, and ends the turns with the scene still open", async () => {
        await ok("scene", "open", "--title", "Cena da Bertoldo", "--type", "social", "--creatures", "Lupo");
        expect(await ok("scene", "hostile", "--who", "Lupo 1")).toBe(`Marked hostile: Lupo 1. Hostile now: Lupo 1. ${noMapText("Ossario")}`);
        const first = await ok("scene", "order", "--order", "Lupo 1", "--order", "Ennio");
        expect(first.startsWith("Order: Lupo 1 · Ennio. No turn: Lena. Who has a will at stake, a companion, an ally or someone with an aim of their own, takes a turn; only who just watches stays out.\nRound 1 · now Lupo 1 (then Ennio)."))
            .toBe(true);
        expect(first.endsWith(`\n${fightGuidance}`)).toBe(true);
        // Rounds exist only with turns: what is counted in them ends with them (EFF-9).
        await ok("effect", "add", "Ennio", "Benedizione", "--for", "10 rounds");
        expect(await ok("scene", "order", "--order", "Ennio", "--order", "Lupo 1")).not.toContain(fightGuidance);
        await ok("scene", "next");
        await ok("scene", "use", "--who", "Ennio", "--uses", "deed");
        // The last foe calmed with turns on, as by surrender or a parley: the fight is over and its turns end (SCN-6).
        expect(await ok("scene", "calm", "--who", "Lupo 1")).toBe(
            `Calm: Lupo 1. ${fightOver} If the fight breaks out again, mark who attacks with scene hostile and set the turns with scene order.\nEnded: Benedizione on Ennio.`,
        );
        expect(stateFile()).not.toMatch(/order:|round:|turn:|used:/);
        expect(await ok("status")).toContain("Cena da Bertoldo");
        // Ennio had not acted in round 1 when the order changed in Lupo 1's turn: his turn comes in it (SCN-6, T-564).
        expect(await ok("show", "Cena da Bertoldo")).toContain("- order: Ennio · Lupo 1\n- Ennio used deed\n");
        // A new fight in the same scene starts again at round 1, its log too.
        await ok("scene", "hostile", "--who", "Lupo 1");
        expect(await ok("scene", "order", "--order", "Lupo 1")).toContain("Round 1 · now Lupo 1.");
        expect(await ok("show", "Cena da Bertoldo")).toContain("- turns ended\n- Ennio: Benedizione ended (turns ended)\n");
        // Ended by hand with someone still hostile, the scene goes on.
        expect(await ok("scene", "order")).toBe(
            "Turns ended in Cena da Bertoldo: the scene goes on, until its question is settled or the story cuts to another place or time. Still hostile: Lupo 1, until calm takes the mark off.\nLupo 1 had not acted yet in round 1: tell what they do, rolled first where it can fail, or why they do not act.",
        );
    });

    it("names who takes turns outside the party unmarked while someone is hostile, at the order and when the fight ends by itself (T-515)", async () => {
        await ok("scene", "open", "--title", "Banchina", "--type", "combat", "--creatures", "Lupo=2");
        await ok("scene", "hostile", "--who", "Lupo 1");
        const order = await ok("scene", "order", "--order", "Lupo 1", "--order", "Lupo 2", "--order", "Ennio");
        expect(order).toContain("Not marked hostile: Lupo 2. The turns end by themselves once no one is hostile: mark with scene hostile whoever of them attacks the party.");
        expect(order).not.toContain("Not marked hostile: Lupo 2, Ennio");
        // Lupo 2 still has his gun up when the last one marked is calmed: the master is told whom to mark before setting the turns again.
        expect(await ok("scene", "calm", "--who", "Lupo 1")).toBe(
            `Calm: Lupo 1. ${fightOver} Lupo 2 had turns and is not marked hostile: if they still fight, mark them with scene hostile and set the turns again with scene order.`,
        );
        // Marked, nothing to say.
        await ok("scene", "hostile", "--who", "Lupo 1", "--who", "Lupo 2");
        expect(await ok("scene", "order", "--order", "Lupo 1", "--order", "Lupo 2", "--order", "Ennio")).not.toContain("Not marked hostile");
    });

    it("gives the combat part once in a chat that keeps what it told, and never again at the first order of a combat scene", async () => {
        const chat: Context = { ...context, told: new Set() };
        const run = async (input: Record<string, unknown>): Promise<string> => scene.format(await scene.run(scene.input.parse(input), chat));
        await run({ action: "open", title: "Cena da Bertoldo", type: "social", creatures: { Lupo: 1 } });
        expect(await run({ action: "order", order: ["Lupo 1", "Ennio"] })).toContain(fightGuidance);
        await run({ action: "order" });
        expect(await run({ action: "order", order: ["Lupo 1", "Ennio"] })).not.toContain(fightGuidance);
        await run({ action: "close", summary: "Il lupo fugge." });
        await run({ action: "open", title: "Ossario", type: "combat", creatures: { Lupo: 1 } });
        expect(await ok("scene", "order", "--order", "Lupo 1", "--order", "Ennio")).not.toContain(fightGuidance);
    });
});

describe("rpg scene now (SCN-11, D-310)", () => {
    it("keeps the line of what is happening now, given at open or with now, for the player's view, logged in public and out of the diary", async () => {
        await ok("scene", "open", "--title", "Nell'ossario", "--type", "combat", "--now", "Gli annegati escono dall'acqua", "--creatures", "Annegato=1");
        expect(JSON.parse(await ok("view", "--json")).openScene.now).toBe("Gli annegati escono dall'acqua");
        // Who is in it, and a scene the story has left to close (playtest 19).
        const told = await ok("scene", "now", "--now", "  Lena è a terra  ");
        expect(told).toMatch(/^Nell'ossario, with .*Annegato 1: the player's dashboard now shows "Lena è a terra"\. If the story has cut to another place or time, close this scene and open the next; a fight breaking out here stays in it/);
        expect(JSON.parse(await ok("view", "--json")).openScene.now).toBe("Lena è a terra");
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "scene-now", visibility: "public", data: { title: "Nell'ossario", now: "Lena è a terra" } });
        expect(JSON.parse(await ok("view", "--json")).diary.join(" ")).not.toContain("Lena è a terra");
        expect(await ok("show", "Nell'ossario")).toContain("now: Lena è a terra");
    });

    it("refuses now without its line, and on the other actions", async () => {
        await ok("scene", "open", "--title", "Nell'ossario", "--type", "social");
        expect((await rpg("scene", "now")).output).toContain("Give now");
        expect((await rpg("scene", "next", "--now", "x")).output).toContain("does not take now");
    });
});

describe("rpg scene, after the second review", () => {
    it("passes the turn on when its owner leaves the order, and starts a new round when no one after them is left", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=2");
        await ok("scene", "order", "--order", "Ennio", "--order", "Annegato 1", "--order", "Lena", "--order", "Annegato 2");
        await ok("scene", "next");
        expect(await ok("scene", "order", "--order", "Ennio", "--order", "Lena", "--order", "Annegato 2")).toBe(
            `Order: Ennio · Lena · Annegato 2. No turn: Annegato 1. Who has a will at stake, a companion, an ally or someone with an aim of their own, takes a turn; only who just watches stays out.\nRound 1 · now Lena (then Annegato 2).\n${
                toldTurn("Lena", "Ennio")
            }`,
        );
        await ok("scene", "next");
        expect(await ok("scene", "order", "--order", "Ennio", "--order", "Lena")).toBe(
            `Order: Ennio · Lena. No turn: Annegato 1, Annegato 2. Who has a will at stake, a companion, an ally or someone with an aim of their own, takes a turn; only who just watches stays out.\nRound 2 · now Ennio${playerTurn} (then Lena)${playerStop}\nMark with scene use what Ennio uses of the turn, as it happens: move, deed, parry. ${
                pcTold("Ennio")
            }`,
        );
    });

    it("keeps the scene when the game date cannot be read, and writes state.yaml in blocks", async () => {
        await ok("scene", "open", "--title", "Guado", "--type", "exploration");
        expect(stateFile()).not.toContain("{");
        await ok("scene", "add", "--creatures", "Lupo=2");
        expect(stateFile()).toContain('  copies:\n    Lupo 1:\n      creature: "[[Lupo]]"\n    Lupo 2:\n      creature: "[[Lupo]]"\n');

        writeFileSync(join(folder, "state.yaml"), stateFile() + "date: 3\n");
        expect(await ok("status")).toContain("Scene: Guado (exploration)");
        const again = await rpg("scene", "open", "--title", "Nuova", "--type", "social");
        expect(again.output).toBe("A scene is open: Guado. Close it first with scene close and a summary.");

        writeFileSync(join(folder, "state.yaml"), "date: day 1, 18:00\n");
        await ok("scene", "open", "--title", "Breve", "--type", "rest");
        await ok("scene", "close", "--summary", "Riposano.");
        await ok("scene", "open", "--title", "Dopo", "--type", "social");
        expect(stateFile()).toContain("scene:\n  title: Dopo\n");
    });

    it("counts empty texts, lists and objects from MCP as left out", async () => {
        const opened = await scene.run(scene.input.parse({ action: "open", title: "Ossario", type: "combat", with: [], creatures: "", order: "" }), context);
        expect(scene.format(opened)).toBe(`Scene opened: Ossario (combat) at Ossario. In it: Ennio: grit 12/12; Lena: grit 7/7.\n${noMapText("Ossario")}\n${fightGuidance}`);
        expect(() => scene.run(scene.input.parse({ action: "next", title: "", with: "", creatures: "", order: "", summary: "" }), context)).toThrow("The scene has no order of turns");
    });

    it("asks for a map of the place only where it has none and where everyone stands matters: a fight, an exploration, turns that start (D-606)", async () => {
        const opened = await scene.run(scene.input.parse({ action: "open", title: "All'ossario", type: "social" }), context);
        expect(scene.format(opened)).not.toContain("has no map");
        expect(scene.format(await scene.run(scene.input.parse({ action: "order", order: "Lena" }), context))).toContain(noMapText("Ossario"));
        expect(scene.format(await scene.run(scene.input.parse({ action: "next" }), context))).not.toContain("has no map");
    });

    it("guards the creature, and closes with a title, when the scene cannot be read", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato");
        writeFileSync(join(folder, "state.yaml"), stateFile().replace("type: combat", "type: duel"));
        expect((await rpg("change", "Annegato", "grit", "--by=-1")).output).toContain("Annegato is a creature, and the open scene, which may hold its copies, cannot be read:");
        await ok("scene", "close", "--summary", "Finita.");
        expect(readLogFile(folder).at(-2)).toMatchObject({ type: "scene-closed", data: { title: "Ossario", type: "other", summary: "Finita." } });
        expect(await ok("status")).toContain("Last scenes: Ossario (other): Finita.");
    });

    it("says how to write creatures on the command line, and refuses a name that is both a copy and a page", async () => {
        expect((await rpg("scene", "open", "--title", "A", "--type", "combat", "--creatures", '{"Annegato": 2}')).output).toBe('Write creatures as Name=count, such as Annegato=2: an object such as {"Annegato": 2} works only through MCP.');

        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=2");
        expect((await rpg("write", "Annegato 2", "--type", "character", "--set", "role=npc")).output).toBe(
            "Annegato 2 is a copy of [[Annegato]] in the open scene, not a page: leave out type to write its fields, or give the new page another name.",
        );
        writeFileSync(join(folder, "world", "characters", "Annegato 2.md"), "---\nrole: npc\ngrit: 7/7\n---\n");
        const clash = "Annegato 2 is both a copy in the open scene and a page, so it is not clear which one is meant. Close the scene, which removes the copy, or rename the page. Nothing changed.";
        expect((await rpg("change", "Annegato 2", "grit", "--by=-1")).output).toBe(clash);
        expect((await rpg("write", "Annegato 2", "--set", "nota=x")).output).toBe(clash);
        expect(await ok("show", "Annegato 2")).toContain("Annegato 2 is also a copy in the open scene: change and write refuse both until the scene closes, which removes the copy, or the page is renamed.");
        expect(await ok("validate")).toContain("- state.yaml: Annegato 2 is both a copy in the open scene and a page, so change cannot tell which one is meant. Fix: close the scene, which removes the copy, or rename the page.");
    });
});

describe("the foes still to act in a round (SCN-5, SCN-6, T-564)", () => {
    const unacted = (names: string): string => {
        const who = names.includes(",") ? "each does" : "they do";
        return `${names} had not acted yet in round 1: tell what ${who}, rolled first where it can fail, or why ${who} not act.`;
    };

    it("SCN-6: turns ended by hand name the foes whose turn of the round never came, the one whose turn it is too, never the fallen", async () => {
        await ok("scene", "open", "--title", "Banchina", "--type", "combat", "--creatures", "Lupo=3");
        await ok("scene", "hostile", "--who", "Lupo 1", "--who", "Lupo 2", "--who", "Lupo 3");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lupo 1", "--order", "Lena", "--order", "Lupo 2", "--order", "Lupo 3");
        await ok("scene", "next");
        await ok("scene", "next");
        await ok("change", "Lupo 3", "grit", "--by=-11");
        expect(await ok("scene", "order")).toBe(
            `Turns ended in Banchina: the scene goes on, until its question is settled or the story cuts to another place or time. Still hostile: Lupo 1, Lupo 2, Lupo 3, until calm takes the mark off.\n${unacted("Lupo 2")}`,
        );
        // On a foe's own turn, never told: that one too.
        await ok("scene", "order", "--order", "Ennio", "--order", "Lupo 1", "--order", "Lupo 2");
        await ok("scene", "next");
        expect(await ok("scene", "order")).toContain(`\n${unacted("Lupo 1, Lupo 2")}`);
    });

    it("SCN-6: says nothing once the round's foes have acted, with no foe in the order, or with no turns", async () => {
        await ok("scene", "open", "--title", "Banchina", "--type", "combat", "--creatures", "Lupo=1");
        await ok("scene", "order", "--order", "Lupo 1", "--order", "Ennio");
        await ok("scene", "next");
        expect(await ok("scene", "order")).not.toContain("had not acted");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lena");
        expect(await ok("scene", "order")).not.toContain("had not acted");
        expect(await ok("scene", "order")).toContain("No turns run in Banchina");
        await ok("scene", "close", "--summary", "Il lupo scappa.");
        // A scene that is no fight, with no one hostile: no foes.
        await ok("scene", "open", "--title", "Cena", "--type", "social", "--with", "[[Ennio]]", "--with", "[[Varro]]");
        await ok("scene", "order", "--order", "Ennio", "--order", "Varro");
        expect(await ok("scene", "order")).not.toContain("had not acted");
    });

    it("SCN-7: a scene closed in the middle of a round names its foes still to act, as turns ended by hand do; nothing once they acted, fell or had no turns", async () => {
        await ok("scene", "open", "--title", "Banchina", "--type", "combat", "--creatures", "Lupo=2");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lupo 1", "--order", "Lena", "--order", "Lupo 2");
        await ok("scene", "next");
        expect(await ok("scene", "close", "--summary", "Scappano dal molo.")).toContain(
            `any time it took that you have not advanced yet; write on their pages what it changed for good, such as a fire put out or a door broken, and put right there what is no longer true of who was in it.\n${
                unacted("Lupo 1, Lupo 2")
            }`,
        );
        // The round over: the foe acted, the player's character has the turn.
        await ok("scene", "open", "--title", "Banchina", "--type", "combat", "--creatures", "Lupo=1");
        await ok("scene", "order", "--order", "Lupo 1", "--order", "Ennio");
        await ok("scene", "next");
        expect(await ok("scene", "close", "--summary", "Il lupo morde e scappa.")).not.toContain("had not acted");
        // No foe left to act: the one after the turn has fallen.
        await ok("scene", "open", "--title", "Banchina", "--type", "combat", "--creatures", "Lupo=1");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lupo 1");
        await ok("change", "Lupo 1", "grit", "--by=-11");
        expect(await ok("scene", "close", "--summary", "Il lupo cade.")).not.toContain("had not acted");
        // No turns at all.
        await ok("scene", "open", "--title", "Banchina", "--type", "combat", "--creatures", "Lupo=1");
        expect(await ok("scene", "close", "--summary", "Il lupo se ne va.")).not.toContain("had not acted");
    });

    it("SCN-5: whoever of the order leaves before their turn of the round is named, a friend too, as the fight ends too; not one leaving on their turn, a fallen one, nor without turns", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=3");
        await ok("scene", "order", "--order", "Ennio", "--order", "Annegato 1", "--order", "Lena", "--order", "Annegato 2", "--order", "Annegato 3");
        expect(await ok("scene", "leave", "--who", "Annegato 2")).toContain(`left the scene.\n${unacted("Annegato 2")}\nRound 1 · now Ennio`);
        await ok("change", "Annegato 3", "grit", "--by=-22");
        // Lena, a companion, drives off before her turn (T-564): named; the fallen one is not.
        expect(await ok("scene", "leave", "--who", "Annegato 3", "--who", "Lena")).toContain(`Lena left the scene.\n${unacted("Lena")}\nRound 1 · now Ennio`);
        await ok("scene", "next");
        // Annegato 1 leaves on its own turn, the last foe: the fight is over, with no turn lost.
        expect(await ok("scene", "leave", "--who", "Annegato 1")).toBe(`Annegato 1 (grit 22/22 · uses 1/1) left the scene.\n${fightOver}`);
        await ok("scene", "close", "--summary", "Gli annegati tornano in acqua.");
        await ok("scene", "open", "--title", "Cena", "--type", "social", "--with", "[[Ennio]]", "--with", "[[Varro]]");
        expect(await ok("scene", "leave", "--who", "Varro")).toBe("Varro left the scene.");
    });

    it("SCN-6: a new order in the middle of a round keeps who acted done: the turns go on from who has not, and a new round when none is (T-564)", async () => {
        await ok("scene", "open", "--title", "Pesa", "--type", "combat", "--creatures", "Lupo=1");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lena", "--order", "Lupo 1");
        await ok("scene", "next");
        await ok("scene", "next");
        // Two arrive in Lupo 1's turn, the last of round 1, and the master puts one in the middle, as in the playtest.
        await ok("scene", "add", "--creatures", "Lupo=1");
        expect(await ok("scene", "order", "--order", "Ennio", "--order", "Lupo 1", "--order", "Lena", "--order", "Lupo 2")).toContain("Round 1 · now Lupo 1 (then Lupo 2).");
        // Lena acted in round 1, though after Lupo 1 now: an effect until her turn lasts to round 2 (EFF-4).
        expect(await ok("effect", "add", "Ennio", "Schivata", "--until", "Lena")).toBe("Ennio: Schivata until round 2, Lena.");
        expect(await ok("scene", "next")).toContain("Round 1 · now Lupo 2 (then Ennio).");
        expect(await ok("scene", "next")).toContain("Round 2 · now Ennio");
        // A new round: everyone acts again.
        expect(await ok("scene", "next")).toContain("Round 2 · now Lupo 1 (then Lena).");
        // The one whose turn it is left out: the first of the new order who has not acted.
        expect(await ok("scene", "order", "--order", "Lupo 2", "--order", "Ennio", "--order", "Lena")).toContain("Round 2 · now Lupo 2 (then Lena).");
        expect(await ok("scene", "next")).toContain("Round 2 · now Lena (then Lupo 2).");
        expect(await ok("scene", "next")).toContain("Round 3 · now Lupo 2 (then Ennio).");
        // Turns ended and set again start a new count.
        await ok("scene", "order");
        expect(await ok("scene", "order", "--order", "Lena", "--order", "Ennio")).toContain("Round 1 · now Lena (then Ennio).");
        expect(stateFile()).not.toContain("acted:");
    });
});

describe("rpg scene leave, and the reminder in advance", () => {
    it("takes out a copy with its numbers and a character, and passes on the turn of who leaves", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato=2");
        await ok("scene", "order", "--order", "Ennio", "--order", "Annegato 1", "--order", "Lena", "--order", "Annegato 2");
        await ok("scene", "next");
        await ok("change", "Annegato 1", "grit", "--by=-18");
        expect(await ok("scene", "leave", "--who", "annegato 1")).toBe(
            `Annegato 1 (grit 4/22 · uses 1/1) left the scene.\nRound 1 · now Lena (then Annegato 2).\n${toldTurn("Lena", "Ennio")}`,
        );
        // Out of the copies, kept as it left for what overcoming it gives at the close (DAT-11).
        expect(stateFile()).not.toMatch(/ {2}copies:\n(?: {4}.*\n| {6}.*\n)* {4}Annegato 1:/);
        expect(stateFile()).toContain("  left:\n    - Annegato 1\n  gone:\n    Annegato 1:\n");
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "scene-changed", visibility: "hidden", data: { left: ["Annegato 1"], copies: { "Annegato 1": { grit: "4/22" } } } });

        // The last foe gone, the fight is over and its turns end by themselves (SCN-5).
        expect(await ok("scene", "leave", "--who", "[[Lena]]", "--who", "Annegato 2")).toBe(
            `Lena, Annegato 2 (grit 22/22 · uses 1/1) left the scene.\nAnnegato 2 had not acted yet in round 1: tell what they do, rolled first where it can fail, or why they do not act.\n${fightOver}`,
        );
        expect(stateFile()).not.toMatch(/order:|round:|turn:/);
        expect(stateFile()).not.toContain("copies:");
        expect(stateFile()).toContain('with:\n    - "[[Ennio]]"\n');
        expect(readFileSync(join(folder, "world", "places", "Ossario.md"), "utf8")).toContain("[[Lena]]");
        expect(await ok("scene", "leave", "--who", "Ennio")).toBe("Ennio left the scene.");
        // The copies that left end with the scene, with their wounds said, so that one that may come back gets a page (D-246).
        expect(await ok("scene", "close", "--summary", "Fuggiti.")).toContain(
            "\nLeft during the scene: Annegato 1: grit 4/22 · uses 1/1; Annegato 2: grit 22/22 · uses 1/1. A copy ends with its scene: if one may come back, give it a page now, with its wounds.",
        );
    });

    it("says who is not in the scene", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "social");
        const refusals: [string[], string][] = [
            [["scene", "leave"], 'Give who leaves the scene, such as who "Annegato 2".'],
            [["scene", "leave", "--who", "Varro"], "Varro is not in the scene. In it: Ennio, Lena."],
            [["scene", "add", "--who", "Varro"], "scene add does not take who: it takes with, creatures, seen."],
        ];

        for (const [args, message] of refusals) {
            const result = await rpg(...args);
            expect(result.exitCode, args.join(" ")).toBe(1);
            expect(result.output, args.join(" ")).toContain(message);
        }
    });

    it("reminds of an open scene when an hour or more passes, and only then", async () => {
        await ok("advance", "--to", "day 1, 18:00");
        await ok("scene", "open", "--title", "Alla locanda", "--type", "social");
        expect(await ok("advance", "--by", "30m")).toBe("day 1, 18:00 → day 1, 18:30.");
        // A companion in the open scene has lived something new: their diary is due on the new day (DIA-2).
        expect(await ok("advance", "--by", "8h")).toBe([
            "day 1, 18:30 → day 2, 02:30.",
            "A scene is still open: Alla locanda (since day 1, 18:00). Close it if this time ends it.",
            "Diary: Lena's is due: at this pause, before the story goes on, have them write a few lines, an image that stayed with them and how they took what they lived, "
            + "in the way their page says they keep a diary (none yet: add it there, one line): write it yourself in their voice, with thoughts.",
        ].join("\n"));
        // Its moment, written before the night, comes with it: the master writes it again once it is no longer so (T-565).
        await ok("scene", "now", "--now", "L'oste spegne le lanterne");
        expect(await ok("advance", "--by", "8h")).toContain(
            "A scene is still open: Alla locanda (since day 1, 18:00). Close it if this time ends it. If it goes on, its moment still says «L'oste spegne le lanterne»: "
                + "once that is no longer so, write what happens now with scene now.",
        );
        await ok("scene", "close", "--summary", "Ennio dorme.");
        expect(await ok("advance", "--by", "2h")).toBe("day 2, 10:30 → day 2, 12:30.");
    });
});

describe("rpg scene, numbers and the log after leave", () => {
    it("never gives a number twice in a scene, and the log keeps who left: the characters in the public line, the copies in a hidden one", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--creatures", "Annegato");
        await ok("scene", "leave", "--who", "Annegato 1");
        expect(readLogFile(folder).at(-1)).toMatchObject({ type: "scene-changed", visibility: "hidden", data: { left: ["Annegato 1"] } });
        expect(await ok("scene", "add", "--creatures", "Annegato")).toBe("Added to Ossario: Annegato 2: grit 22/22 · uses 1/1.");
        await ok("scene", "leave", "--who", "Lena");
        await ok("scene", "close", "--summary", "Fuggono.");
        const closed = readLogFile(folder).at(-2);
        expect(closed).toMatchObject({ type: "scene-closed", visibility: "public", data: { with: ["[[Ennio]]"], left: ["Lena"] } });
        expect(JSON.stringify(closed)).not.toContain("Annegato 1");
    });
});

describe("the party where the scene is (D-152, CON-6)", () => {
    it("brings into the scene's place the party with the character, on open and on add, and the conditions on the place fire", async () => {
        await ok("write", "Mulino", "--type", "place", "--add", "environment=light: dim");
        await ok("write", "I dormienti si alzano", "--type", "event", "--set", "when=party in [[Mulino]]");
        const opened = await ok("scene", "open", "--title", "Il mulino", "--type", "exploration", "--place", "[[Mulino]]");
        expect(opened).toContain("Scene opened: Il mulino (exploration) at Mulino. In it: Ennio: grit 12/12; Lena: grit 7/7.\nMoved into Mulino: Ennio, Lena.\nNow due: I dormienti si alzano");
        expect(opened).toContain("\nHere: light: dim (Mulino).");
        expect(await ok("show", "Ennio")).toContain("Is in: Mulino");
        expect(readFileSync(join(folder, "world", "places", "Ossario.md"), "utf8")).not.toContain("Ennio");
        expect(readLogFile(folder).find((entry) => entry.type === "moved")).toMatchObject({ visibility: "public", data: { pages: ["Ennio", "Lena"], from: { Ennio: "Ossario", Lena: "Ossario" }, to: "Mulino" } });
        expect(await ok("status")).not.toContain("in the files");

        await ok("scene", "close", "--summary", "Niente.");
        await ok("scene", "open", "--title", "All'ossario", "--type", "social", "--place", "Ossario", "--with", "Varro");
        expect(await ok("scene", "add", "--with", "Ennio")).toBe("Added to All'ossario: Ennio: grit 12/12.\nMoved into Ossario: Ennio.");
        expect(await ok("show", "Ennio")).toContain("Is in: Ossario › Cripta");
        expect(await ok("show", "Lena")).toContain("Is in: Mulino");
    });

    it("CON-6: names who is not of the party and still stands elsewhere by their page, on open and on add, and moves them nowhere (T-584)", async () => {
        await ok("write", "Mulino", "--type", "place");
        await ok("write", "Bosco", "--type", "place");
        await ok("write", "Mugnaio", "--type", "character");
        await ok("write", "Guardia", "--type", "character");
        await ok("move", "Mugnaio", "--to", "Bosco");
        await ok("move", "Guardia", "--to", "Bosco");
        const opened = await ok("scene", "open", "--title", "Il mulino", "--type", "social", "--place", "Mulino", "--with", "Ennio", "--with", "Mugnaio");
        expect(opened).toContain("Moved into Mulino: Ennio.\nStill elsewhere by their pages: Mugnaio in Bosco. If they are here in the story, bring them in with move, to Mulino.");
        expect(await ok("show", "Mugnaio")).toContain("Is in: Bosco");
        expect(await ok("scene", "add", "--with", "Guardia")).toContain("Still elsewhere by their pages: Guardia in Bosco.");
        await ok("scene", "close", "--summary", "Niente.");
        await ok("move", "Mugnaio", "--to", "Mulino");
        expect(await ok("scene", "open", "--title", "Ancora", "--type", "social", "--place", "Mulino", "--with", "Mugnaio")).not.toContain("Still elsewhere");
    });

    it("moves no one in a travel scene, and status gives the calls when a change by hand put the party elsewhere", async () => {
        await ok("write", "Strada", "--type", "place");
        expect(await ok("scene", "open", "--title", "In viaggio", "--type", "travel", "--place", "Strada")).toBe(`Scene opened: In viaggio (travel) at Strada. In it: Ennio: grit 12/12; Lena: grit 7/7.\n${travelGuidance}`);
        expect(await ok("show", "Ennio")).toContain("Is in: Ossario");
        expect(await ok("status")).not.toContain("in the files");
        await ok("scene", "close", "--summary", "In marcia.");

        await ok("scene", "open", "--title", "All'ossario", "--type", "exploration");
        writeFileSync(join(folder, "world", "places", "Ossario.md"), '---\ncontains: ["[[Lena]]"]\n---\n');
        writeFileSync(join(folder, "world", "places", "Strada.md"), '---\ncontains: ["[[Ennio]]"]\n---\n');
        expect(await ok("status")).toContain(
            "Scene: All'ossario (exploration) at Ossario, with Ennio, Lena; in the files Ennio is in Strada: if they are in Ossario, move, page Ennio, to Ossario; if they left the scene, scene leave, who Ennio",
        );
    });
});
