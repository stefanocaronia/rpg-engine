// A person as the player characters know them (MECCANICHE, VIEW-14; T-505): what view gives the dashboard's page of someone outside them, from the log, the
// book and the pages; never where they are now, a field of their page, nor a section not revealed; and the chat's text as VIEW-3 has it.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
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
    await ok("write", "Mulino", "--type", "place", "--text", "Una ruota che gira.");
    await ok("write", "Grotta", "--type", "place", "--text", "Buia e umida.");
    await ok("write", "Coppa", "--type", "item", "--text", "Una coppa d'argento.");
    await ok("write", "Varro", "--type", "character", "--set", "role=npc", "--set", "attitude=ostile", "--text", "Il mugnaio.", "--add", "inventory=[[Coppa]]");
    await ok("write", "Varro#Passato", "--text", "Era un soldato.");
    await ok("write", "Varro#Cosa pensa di Kira", "--text", "La crede una ladra.");
    await ok("write", "Varro#Colpa", "--secret", "--text", "Ha ucciso il fratello.");
    await ok("write", "Varro#Paura", "--secret", "--text", "Teme il fiume.");
    // What Kira knows before play: Varro by name, and the Grotta.
    await ok("write", "Kira", "--add", "knows=[[Varro]]", "--add", "knows=[[Grotta]]", "--add", "knows=[[Varro#Passato]]");
});

afterEach(() => removeFolder(folder));

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

async function person(name: string): Promise<Record<string, unknown> | undefined>
{
    return (JSON.parse(await ok("view", name, "--json")) as { person?: Record<string, unknown>; }).person;
}

async function scene(title: string, summary: string, ...rest: string[]): Promise<void>
{
    await ok("scene", "open", "--title", title, "--type", "social", "--place", "Mulino", "--with", "Kira", ...rest);
    await ok("scene", "close", "--summary", summary);
}

describe("a person as the player characters know them (VIEW-14)", () => {
    it("gives the parts read with when each was learned, since when they know them, the scenes together with their chapter, and the words of a scene they were only seen in", async () => {
        await ok("advance", "--to", "day 1, 08:00");
        await scene("Al mulino", "Kira parla con Varro.", "--with", "Varro");
        await ok("reveal", "Varro#Colpa", "--to", "Kira");
        await ok("book", "--title", "Il mulino", "--text", "Kira salì al mulino.");
        await ok("advance", "--to", "day 2, 09:30");
        await scene("Nella nebbia", "Un uomo incappucciato osserva Kira.", "--with", "Varro", "--seen", "Varro=uomo incappucciato");
        await ok("advance", "--to", "day 3, 10:00");
        await ok("scene", "open", "--title", "Di nuovo", "--type", "social", "--place", "Mulino", "--with", "Kira", "--with", "Varro");

        expect(await person("Varro")).toEqual({
            since: { before: true },
            parts: [
                { secret: false, text: "Il mugnaio." },
                { name: "Passato", secret: false, text: "Era un soldato.", learned: { before: true } },
                { name: "Colpa", secret: true, text: "Ha ucciso il fratello.", learned: { date: "day 1, 08:00" } },
            ],
            quests: [],
            scenes: [
                { number: 1, title: "Al mulino", type: "social", date: "day 1, 08:00", place: "Mulino", summary: "Kira parla con Varro.", chapter: { number: 1, title: "Il mulino" } },
                { number: 2, title: "Nella nebbia", type: "social", date: "day 2, 09:30", place: "Mulino", summary: "Un uomo incappucciato osserva Kira.", seenAs: "uomo incappucciato" },
                { number: 3, title: "Di nuovo", type: "social", date: "day 3, 10:00", place: "Mulino", open: true },
            ],
            fromThem: [],
            // The stranger he was in the fog, for the notes written then (VIEW-15).
            strangers: ["seen-2-1"],
        });
    });

    it("never says where they are now, a field of their page, nor a section not revealed; the chat reads the page as before", async () => {
        await scene("Al mulino", "Kira parla con Varro.", "--with", "Varro");
        await ok("write", "Grotta", "--add", "contains=[[Varro]]");
        const told = JSON.stringify(await person("Varro"));
        expect(told).not.toContain("Grotta");
        expect(told).not.toContain("ostile");
        expect(told).not.toContain("ladra");
        expect(told).not.toContain("Cosa pensa");
        expect(told).not.toContain("Paura");
        // The master's text is VIEW-3's alone: no scene, no date.
        expect(await ok("view", "Varro")).toBe("Varro (character)\n\nIl mugnaio.\n\n## Passato\n\nEra un soldato.");
    });

    it("tells their death only when a player character was with them as it was written, and when they were known from a scene alone", async () => {
        await ok("write", "Strega", "--type", "character", "--set", "role=npc", "--text", "Vive nel bosco.");
        await ok("advance", "--to", "day 1, 08:00");
        await ok("scene", "open", "--title", "La caduta", "--type", "combat", "--place", "Mulino", "--with", "Kira", "--with", "Varro", "--with", "Strega");
        await ok("advance", "--to", "day 1, 08:10");
        await ok("write", "Varro", "--set", "status=dead");
        await ok("scene", "close", "--summary", "Varro cade nella ruota.");
        // Strega dies away from the party: her death stays the master's.
        await ok("write", "Strega", "--set", "status=dead");
        expect(await person("Varro")).toMatchObject({ death: { date: "day 1, 08:10", place: "Mulino" } });
        const strega = await person("Strega");
        expect(strega).not.toHaveProperty("death");
        expect(strega).toMatchObject({ since: { date: "day 1, 08:00" } });
    });

    it("counts a scene they were only seen in once a later scene together has them by name: until then the stranger lived nothing with them, nor died", async () => {
        await ok("write", "Strega", "--type", "character", "--set", "role=npc", "--text", "Vive nel bosco.");
        await ok("write", "Kira", "--add", "knows=[[Strega]]");
        await ok("advance", "--to", "day 1, 08:00");
        await ok("scene", "open", "--title", "Il bosco", "--type", "combat", "--place", "Mulino", "--with", "Kira", "--with", "Strega", "--with", "Varro", "--seen", "Strega=vecchia velata", "--seen", "Varro=uomo incappucciato");
        await ok("write", "Strega", "--set", "status=dead");
        await ok("scene", "close", "--summary", "Una vecchia velata cade.");
        // Known by name from hearsay, seen only as a veiled old woman: the page tells neither that scene nor that the one who fell was her.
        expect(await person("Strega")).toMatchObject({ since: { before: true }, scenes: [] });
        expect(await person("Strega")).not.toHaveProperty("death");
        expect(await person("Varro")).toMatchObject({ scenes: [] });
        await ok("advance", "--to", "day 2, 08:00");
        await scene("Alla luce", "Varro si toglie il cappuccio.", "--with", "Varro");
        expect(await person("Varro")).toMatchObject({
            scenes: [{ number: 1, title: "Il bosco", seenAs: "uomo incappucciato" }, { number: 2, title: "Alla luce" }],
        });
    });

    it("gives the quests they gave or that name them, with goals and when they closed, and what the party took from them", async () => {
        await ok("write", "Il vecchio grano", "--type", "quest", "--set", "status=done", "--set", "giver=[[Varro]]", "--text", "Fatto prima.");
        await ok("write", "Il grano", "--type", "quest", "--set", "status=open", "--set", "giver=[[Varro]]", "--text", "Portare il grano.\n\n- [x] Caricare il carro\n- [ ] Pagare il dazio");
        await ok("write", "La ruota", "--type", "quest", "--set", "status=open", "--text", "Aggiustare la ruota di [[Varro]].");
        await ok("write", "Altro", "--type", "quest", "--set", "status=open", "--text", "Niente di lui.");
        await ok("advance", "--to", "day 2, 12:00");
        await ok("scene", "open", "--title", "Il dono", "--type", "social", "--place", "Mulino", "--with", "Kira", "--with", "Varro");
        await ok("write", "La ruota", "--set", "status=done");
        await ok("move", "Coppa", "--to", "Kira");
        expect(await person("Varro")).toMatchObject({
            quests: [
                { name: "Il grano", status: "open", gave: true, goals: { done: 1, all: 2 } },
                { name: "Il vecchio grano", status: "done", gave: true, goals: { done: 0, all: 0 }, closed: { before: true } },
                { name: "La ruota", status: "done", gave: false, goals: { done: 0, all: 0 }, closed: { date: "day 2, 12:00" } },
            ],
            fromThem: [{ name: "Coppa", date: "day 2, 12:00" }],
        });
    });

    it("gives a companion since when they are of the party, before play or at the line that made them one", async () => {
        expect(await person("Bran")).toMatchObject({ joined: { before: true }, since: { before: true } });
        await ok("write", "Lupa", "--type", "character", "--set", "role=npc", "--text", "Una lupa grigia.");
        await ok("advance", "--to", "day 1, 08:00");
        await scene("Il bosco", "Kira incontra Lupa.", "--with", "Lupa");
        await ok("advance", "--to", "day 2, 07:00");
        await ok("write", "Lupa", "--set", "role=companion");
        expect(await person("Lupa")).toMatchObject({ joined: { date: "day 2, 07:00" }, since: { date: "day 1, 08:00" } });
        // The player's own character is no person of this page.
        expect(await person("Kira")).toBeUndefined();
    });
});
