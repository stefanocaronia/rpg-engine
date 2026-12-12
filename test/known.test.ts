// Places, things and strangers as the player characters know them (MECCANICHE, VIEW-14, VIEW-15; T-505), and a death learned later with reveal's status
// (REV-2, REV-3): what view gives the dashboard, never the chat.
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { readLog } from "../src/core/log.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await runCommandLine(["init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
    inPlay(folder);
    await ok("write", "Kira", "--type", "character", "--set", "role=pc", "--text", "Una cacciatrice.");
    await ok("write", "Bran", "--type", "character", "--set", "role=companion", "--text", "Un cane da pastore.");
    await ok("write", "Guado", "--type", "place", "--text", "Un villaggio sul fiume.", "--add", "contains=[[Kira]]", "--add", "contains=[[Bran]]");
    await ok("write", "Sala", "--type", "place", "--text", "Una sala alta.");
    await ok("write", "Cripta", "--type", "place", "--text", "Sotto la sala.");
    await ok("write", "Castello", "--type", "place", "--text", "Mura nere.", "--add", "contains=[[Sala]]", "--add", "contains=[[Cripta]]");
    await ok("write", "Varro", "--type", "character", "--set", "role=npc", "--text", "Il mugnaio.");
    await ok("write", "Strega", "--type", "character", "--set", "role=npc", "--text", "Vive nel bosco.");
    await ok("write", "Kira", "--add", "knows=[[Castello]]", "--add", "knows=[[Sala]]", "--add", "knows=[[Varro]]");
});

afterEach(() => removeFolder(folder));

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function fails(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).not.toBe(0);
    return result.output;
}

async function known(name: string, kind: "person" | "place" | "thing"): Promise<Record<string, unknown> | undefined>
{
    return (JSON.parse(await ok("view", name, "--json")) as Record<string, Record<string, unknown> | undefined>)[kind];
}

async function strangers(): Promise<Record<string, unknown>[] | undefined>
{
    return (JSON.parse(await ok("view", "--world", "--json")) as { strangers?: Record<string, unknown>[]; }).strangers;
}

async function scene(title: string, place: string, ...rest: string[]): Promise<void>
{
    await ok("scene", "open", "--title", title, "--type", "social", "--place", place, "--with", "Kira", ...rest);
    await ok("scene", "close", "--summary", `${title}.`);
}

describe("a place as the player characters know it (VIEW-14)", () => {
    it("gives the scenes held there or inside it, the inner place as they know it, and whom they know by name they were with there", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        await scene("Il portone", "Castello", "--with", "Varro");
        await ok("advance", "--to", "day 1, 09:00");
        await scene("Nella sala", "Sala", "--with", "Varro");
        await ok("advance", "--to", "day 1, 10:00");
        // Strega is only seen there, unknown by name: she is met nowhere.
        await scene("Nella cripta", "Cripta", "--with", "Strega", "--seen", "Strega=ombra");
        // Varro in the open scene is never met there.
        await ok("scene", "open", "--title", "Ancora", "--type", "social", "--place", "Sala", "--with", "Kira", "--with", "Strega", "--with", "Varro");
        expect(await known("Castello", "place")).toEqual({
            since: { before: true },
            parts: [{ secret: false, text: "Mura nere." }],
            quests: [],
            scenes: [
                { number: 1, title: "Il portone", type: "social", date: "day 1, 08:00", place: "Castello", summary: "Il portone." },
                { number: 2, title: "Nella sala", type: "social", date: "day 1, 09:00", place: "Sala", summary: "Nella sala.", inside: "Sala" },
                // A scene there makes the place known (VIEW-2): an inner place they do not know is one no scene of theirs was held in.
                { number: 3, title: "Nella cripta", type: "social", date: "day 1, 10:00", place: "Cripta", summary: "Nella cripta.", inside: "Cripta" },
                { number: 4, title: "Ancora", type: "social", date: "day 1, 10:00", place: "Sala", open: true, inside: "Sala" },
            ],
            met: [{ name: "Varro", scene: 2 }],
        });
        // The chat reads the place as before.
        expect(await ok("view", "Castello")).toBe("Castello (place)\n\nMura nere.");
    });

    it("knows a place since the first scene there, or the first time the track has one of them there, and gives the quests that have it as their place", async () => {
        await ok("write", "Torre", "--type", "place", "--text", "Una torre.");
        await ok("write", "La torre", "--type", "quest", "--set", "status=open", "--set", "place=[[Torre]]", "--text", "Salire.");
        await ok("write", "Kira", "--add", "knows=[[La torre]]");
        // Play begins with the first scene; the tower is no part of it.
        await scene("Il portone", "Castello");
        await ok("advance", "--to", "day 2, 08:00");
        await ok("move", "Kira", "--to", "Torre");
        expect(await known("Torre", "place")).toMatchObject({ since: { date: "day 2, 08:00" }, scenes: [], quests: [{ name: "La torre", status: "open", goals: { done: 0, all: 0 } }] });
        expect(await known("Torre", "place")).not.toHaveProperty("quests.0.gave");
    });
});

describe("a thing as the player characters know it (VIEW-14)", () => {
    it("gives who of the party holds it and since the last move that brought it in, and its public moves with the places they know", async () => {
        await ok("write", "Coppa", "--type", "item", "--text", "Una coppa d'argento.");
        await ok("write", "Strega", "--add", "inventory=[[Coppa]]");
        await scene("Il portone", "Castello");
        await ok("advance", "--to", "day 1, 08:00");
        await ok("move", "Coppa", "--to", "Kira");
        await ok("write", "Kira", "--add", "knows=[[Coppa]]");
        await ok("advance", "--to", "day 2, 08:00");
        await ok("move", "Coppa", "--to", "Varro");
        expect(await known("Coppa", "thing")).not.toHaveProperty("held");
        await ok("advance", "--to", "day 3, 08:00");
        await ok("move", "Coppa", "--to", "Bran");
        // Passed within the party: still held since it came back.
        await ok("advance", "--to", "day 4, 08:00");
        await ok("move", "Coppa", "--to", "Kira");
        expect(await known("Coppa", "thing")).toEqual({
            since: { date: "day 1, 08:00" },
            parts: [{ secret: false, text: "Una coppa d'argento." }],
            quests: [],
            held: { by: "Kira", since: { date: "day 3, 08:00" } },
            // Strega is no one they know: her name is left out.
            moves: [
                { date: "day 1, 08:00", to: "Kira" },
                { date: "day 2, 08:00", from: "Kira", to: "Varro" },
                { date: "day 3, 08:00", from: "Varro", to: "Bran" },
                { date: "day 4, 08:00", from: "Bran", to: "Kira" },
            ],
        });
    });

    it("gives a kind of stack no holder and no moves: it is nowhere (STK-3)", async () => {
        await ok("write", "Torcia", "--type", "item", "--text", "Un bastone con la pece.");
        await scene("Il portone", "Castello", "--with", "Varro");
        // Moved once whole, before it became a kind that is counted: that move is no story of a kind.
        await ok("advance", "--to", "day 1, 08:00");
        await ok("move", "Torcia", "--to", "Kira");
        await ok("write", "Kira", "--remove", "inventory=[[Torcia]]");
        await ok("advance", "--to", "day 2, 08:00");
        await ok("write", "Kira", "--add", "inventory=[[Torcia]] 5", "--add", "knows=[[Torcia]]");
        await ok("move", "Torcia", "--from", "Kira", "--to", "Varro", "--count", "2");
        expect(await known("Torcia", "thing")).toEqual({ since: { date: "day 2, 08:00" }, parts: [{ secret: false, text: "Un bastone con la pece." }], quests: [], moves: [] });
    });
});

describe("strangers: whom they know only by sight (VIEW-15)", () => {
    it("makes one stranger of a page and its words: the same words twice are one, other words another, and two people with the same words two", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        await scene("Nebbia", "Castello", "--with", "Strega", "--with", "Varro", "--seen", "Strega=figura velata", "--seen", "Varro=figura velata");
        await ok("advance", "--to", "day 2, 08:00");
        await scene("Ancora nebbia", "Sala", "--with", "Strega", "--seen", "Strega=Figura velata");
        await scene("Al buio", "Cripta", "--with", "Strega", "--seen", "Strega=voce roca");
        // A scene whose words the log no longer keeps makes no stranger.
        await scene("Muta", "Cripta", "--with", "Varro", "--seen", "Varro=ombra muta");
        const lines = readFileSync(join(folder, "log.jsonl"), "utf8").split("\n");
        writeFileSync(join(folder, "log.jsonl"), lines.filter((line) => !line.includes("ombra muta")).join("\n"));
        expect(await strangers()).toEqual([
            {
                id: "seen-1-1",
                words: "figura velata",
                scenes: [
                    { number: 1, title: "Nebbia", type: "social", date: "day 1, 08:00", place: "Castello", summary: "Nebbia." },
                    { number: 2, title: "Ancora nebbia", type: "social", date: "day 2, 08:00", place: "Sala", summary: "Ancora nebbia." },
                ],
            },
            { id: "seen-1-2", words: "figura velata", scenes: [{ number: 1, title: "Nebbia", type: "social", date: "day 1, 08:00", place: "Castello", summary: "Nebbia." }] },
            { id: "seen-3-1", words: "voce roca", scenes: [{ number: 3, title: "Al buio", type: "social", date: "day 2, 08:00", place: "Cripta", summary: "Al buio." }] },
        ]);
        // Never the name.
        expect(JSON.stringify(await strangers())).not.toMatch(/Strega|Varro/);
    });

    it("drops a stranger once a scene gives them their name, and their page keeps the opaque names for the notes written then", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        await scene("Nebbia", "Castello", "--with", "Strega", "--seen", "Strega=figura velata");
        expect(await strangers()).toMatchObject([{ id: "seen-1-1" }]);
        await ok("advance", "--to", "day 2, 08:00");
        await scene("Il nome", "Sala", "--with", "Strega");
        // In that scene they were still someone (VIEW-2): a stranger until the character knows their page.
        expect(await strangers()).toMatchObject([{ id: "seen-1-1", scenes: [{ number: 1 }] }]);
        await ok("write", "Kira", "--add", "knows=[[Strega]]");
        expect(await strangers()).toBeUndefined();
        expect(await known("Strega", "person")).toMatchObject({ strangers: ["seen-1-1"], scenes: [{ number: 1, seenAs: "figura velata" }, { number: 2 }] });
    });

    it("marks a scene they were only seen in as such on their page even where the log kept no words", async () => {
        await scene("Muta", "Cripta", "--with", "Varro", "--seen", "Varro=ombra muta");
        const lines = readFileSync(join(folder, "log.jsonl"), "utf8").split("\n");
        writeFileSync(join(folder, "log.jsonl"), lines.filter((line) => !line.includes("ombra muta")).join("\n"));
        await scene("Il nome", "Sala", "--with", "Varro");
        expect(await known("Varro", "person")).toMatchObject({ scenes: [{ number: 1, seenAs: "" }, { number: 2 }] });
    });

    it("keeps someone known by name from hearsay and seen without a name two things apart, and tells a stranger's death in their scene", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        await ok("scene", "open", "--title", "Agguato", "--type", "combat", "--place", "Castello", "--with", "Kira", "--with", "Varro", "--seen", "Varro=uomo incappucciato");
        await ok("advance", "--to", "day 1, 08:05");
        await ok("write", "Varro", "--set", "status=dead");
        await ok("scene", "close", "--summary", "Un uomo cade.");
        expect(await strangers()).toMatchObject([{ id: "seen-1-1", words: "uomo incappucciato", death: { date: "day 1, 08:05", place: "Castello" } }]);
        expect(await known("Varro", "person")).not.toHaveProperty("death");
        expect(await known("Varro", "person")).toMatchObject({ scenes: [] });
        expect(await known("Varro", "person")).not.toHaveProperty("strangers");
    });

    it("makes no stranger of a creature's copies, nor of one who joins the party", async () => {
        await ok("write", "Lupo", "--type", "creature", "--text", "Un lupo grigio.");
        await ok("scene", "open", "--title", "Ululati", "--type", "combat", "--place", "Castello", "--with", "Kira", "--with", "Strega", "--creatures", "Lupo=2", "--seen", "Lupo=occhi gialli", "--seen", "Strega=donna nel buio");
        await ok("scene", "close", "--summary", "Lupi e una donna.");
        expect(await strangers()).toMatchObject([{ id: "seen-1-2", words: "donna nel buio" }]);
        await ok("write", "Strega", "--set", "role=companion");
        expect(await strangers()).toBeUndefined();
    });
});

describe("a death learned later (REV-2, VIEW-14)", () => {
    it("teaches how a page stands with status, skips it once known, and the story tells it", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        const note = await ok("write", "Varro", "--set", "status=dead");
        expect(note).toContain("reveal Varro, status");
        // One they do not know dies with no word to the master.
        expect(await ok("write", "Strega", "--set", "status=dead")).not.toContain("reveal Strega");
        expect(await known("Varro", "person")).not.toHaveProperty("death");
        await ok("advance", "--to", "day 2, 08:00");
        const told = await ok("reveal", "Varro", "--to", "Kira", "--status");
        expect(told).toContain("how Varro stands: dead");
        const line = readLog(folder).findLast((entry) => entry.type === "learned");
        expect(line).toMatchObject({ visibility: "public", data: { page: "Kira", status: { Varro: "dead" } } });
        expect(line?.data).not.toHaveProperty("knows");
        expect(await known("Varro", "person")).toMatchObject({ death: { told: true, date: "day 2, 08:00" } });
        // Known already: skipped, and said.
        const again = await ok("reveal", "Varro", "--to", "Kira", "--status");
        expect(again).toMatch(/already/i);
        expect(readLog(folder).filter((entry) => entry.type === "learned")).toHaveLength(1);
        expect(await ok("view", "--diary", "all")).toContain("Kira learned: Varro is dead");
    });

    it("teaches the page with its status, and learns it anew once the status is written again", async () => {
        await ok("write", "Varro", "--set", "status=dead");
        await ok("write", "Strega", "--set", "status=dead");
        await ok("reveal", "Strega", "--to", "Kira", "--status");
        expect(readLog(folder).findLast((entry) => entry.type === "learned")?.data).toEqual({ page: "Kira", knows: ["[[Strega]]"], status: { Strega: "dead" } });
        await ok("reveal", "Varro", "--to", "Kira", "--status");
        await ok("write", "Varro", "--set", "status=alive");
        await ok("write", "Varro", "--set", "status=dead");
        await ok("reveal", "Varro", "--to", "Kira", "--status");
        expect(readLog(folder).filter((entry) => entry.type === "learned" && JSON.stringify(entry.data.status ?? {}).includes("Varro"))).toHaveLength(2);
    });

    it("records a companion's line public only when a player character knows how the page stands too", async () => {
        await ok("write", "Varro", "--set", "status=dead");
        await ok("reveal", "Varro", "--to", "Bran", "--status");
        expect(readLog(folder).findLast((entry) => entry.type === "learned")).toMatchObject({ visibility: "hidden", data: { page: "Bran", status: { Varro: "dead" } } });
        await ok("write", "Varro", "--set", "status=alive");
        await ok("write", "Varro", "--set", "status=dead");
        await ok("reveal", "Varro", "--to", "Kira", "--to", "Bran", "--status");
        expect(readLog(folder).filter((entry) => entry.type === "learned").slice(-2).map((entry) => entry.visibility)).toEqual(["public", "public"]);
    });

    it("refuses a secret, a map, a place and a page without status, saying what to do", async () => {
        await ok("write", "Varro#Colpa", "--secret", "--text", "Ha ucciso.");
        expect(await fails("reveal", "Varro#Colpa", "--to", "Kira", "--status")).toContain("without #Colpa");
        expect(await fails("reveal", "Castello", "--to", "Kira", "--status")).toContain("Reveal it without status");
        expect(await fails("reveal", "Varro", "--to", "Kira", "--status")).toContain("set status=dead");
        await ok("write", "Varro", "--set", "status=dead");
        expect(await fails("reveal", "Varro", "--to", "Kira", "--status", "--map")).toContain("not both");
        expect(readLog(folder).filter((entry) => entry.type === "learned")).toHaveLength(0);
    });

    it("lets a death lived in a scene win over one learned, and says nothing of a death where a player character was", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        await ok("write", "Varro", "--set", "status=dead");
        await ok("reveal", "Varro", "--to", "Kira", "--status");
        await ok("write", "Varro", "--set", "status=alive");
        await ok("advance", "--to", "day 2, 08:00");
        await ok("scene", "open", "--title", "Il ritorno", "--type", "combat", "--place", "Castello", "--with", "Kira", "--with", "Varro");
        const note = await ok("write", "Varro", "--set", "status=dead");
        expect(note).not.toContain("reveal Varro, status");
        await ok("scene", "close", "--summary", "Varro cade davvero.");
        await ok("advance", "--to", "day 3, 08:00");
        await ok("reveal", "Varro", "--to", "Kira", "--status");
        expect(await known("Varro", "person")).toMatchObject({ death: { date: "day 2, 08:00", place: "Castello" } });
        expect(await known("Varro", "person")).not.toHaveProperty("death.told");
    });
});
