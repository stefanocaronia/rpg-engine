// The player's character's own turn and what the story says of others (T-537, T-533): what to mark of it, a told that names one known only by sight
// (D-657, VIEW-4), and the damage dice change rolls at the table with their mark.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { ask } from "../src/commands/ask/ask.ts";
import type { Context, Player } from "../src/core/context.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ennio", "--type", "character", "--set", "role=pc", "--set", "grit=12/12", "--set", "focus=2/2");
    await ok("write", "Lena", "--type", "character", "--set", "role=companion", "--set", "grit=7/7");
    await ok("write", "Rosa", "--type", "character", "--set", "role=npc");
    await ok("write", "Annegato", "--type", "creature", "--set", "grit=22/22");
    await ok("write", "Lupo", "--type", "creature", "--set", "grit=11/11");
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

const mark = "Mark with scene use what Ennio uses of the turn: move, deed, parry.";
const only = "Tell only what Ennio does and meets: the others act in their own turns, after their dice.";

describe("the player's character's own turn (TRN-1, T-537)", () => {
    it("reminds roll, ask and a spend on it what to mark while nothing is, and to tell only its part; never out of it, nor for a companion", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--with", "[[Ennio]]", "--with", "[[Lena]]", "--creatures", "Annegato=1");
        await ok("scene", "order", "--order", "Ennio", "--order", "Lena", "--order", "Annegato 1");
        expect(await ok("roll", "1d20", "--who", "Ennio", "--check", "Lancia")).toContain(`\n${mark} ${only}`);
        const asked = await ask.run(ask.input.parse({ question: "Colpire l'annegato", options: "Lancia 1d20+2", who: "Ennio" }), { ...context, player: { choose: async () => 0 } });
        expect(ask.format(asked)).toContain(`\n${mark} ${only}`);
        expect(await ok("change", "Ennio", "focus", "--spend", "1")).toContain(`${mark} ${only}`);
        // Once a use is marked, only the second sentence.
        await ok("scene", "use", "--who", "Ennio", "--uses", "deed");
        const marked = await ok("roll", "1d20", "--who", "Ennio", "--check", "Lancia");
        expect(marked).toContain(only);
        expect(marked).not.toContain("Mark with scene use");
        // Lena's turn: neither for her, a companion, nor for Ennio, whose turn it is not.
        await ok("scene", "next");
        expect(await ok("roll", "1d20", "--who", "Lena", "--check", "Spada")).not.toMatch(/Mark with scene use|Tell only what/);
        expect(await ok("roll", "1d20", "--who", "Ennio", "--check", "Schivata")).not.toMatch(/Mark with scene use|Tell only what/);
        // A change with no spend is no use of the turn.
        await ok("scene", "next");
        await ok("scene", "next");
        expect(await ok("change", "Ennio", "grit", "--by=-1")).not.toContain("Tell only what");
    });

    it("leaves out what to mark for one who cannot act, as one Down, and says nothing in a scene without turns", async () => {
        await ok("scene", "open", "--title", "Ossario", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=1");
        expect(await ok("roll", "1d20", "--who", "Ennio", "--check", "Lancia")).not.toContain("Tell only what");
        await ok("scene", "order", "--order", "Ennio", "--order", "Annegato 1");
        await ok("effect", "add", "Ennio", "Down");
        const down = await ok("roll", "1d20", "--who", "Ennio", "--check", "Respiro");
        expect(down).toContain(only);
        expect(down).not.toContain("Mark with scene use");
    });
});

describe("a told that names one known only by sight (D-657, VIEW-4, T-533)", () => {
    const told: string[] = [];
    const page: Player = { choose: async () => undefined, turnTold: (text: string) => () => void told.push(text), askTold: (text: string) => told.push(text) };
    const atTable = (): Context => ({ ...context, chat: { calls: 0, atTable: true }, page });
    const next = async (story: string): Promise<string> => (await runCommandLine(["scene", "next", "--told", story], atTable())).output;
    const refusal = (name: string, said: string, page = name): string =>
        `Not passed: told names ${name}, whom Ennio knows only as «${said}». Tell it with those words, or reveal ${page} first if Ennio now knows what it is; then call again.`;

    beforeEach(() => {
        told.length = 0;
    });

    it("refuses the creature of copies all seen, in any case, and passes once revealed (t313: «l'ogre»)", async () => {
        await ok("scene", "open", "--title", "Guado", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=2", "--seen", "Annegato 1=mano dal fango", "--seen", "Annegato 2=ombra nell'acqua");
        await ok("scene", "order", "--order", "Annegato 1", "--order", "Ennio");
        expect(await next("L'annegato emerge dal fango e afferra la caviglia di Ennio.")).toBe(refusal("Annegato", "mano dal fango"));
        expect(await next("ANNEGATO 1 emerge dal fango e afferra la caviglia di Ennio.")).toBe(refusal("Annegato 1", "mano dal fango", "Annegato"));
        expect(told).toEqual([]);
        await ok("reveal", "Annegato", "--to", "Ennio");
        expect(await next("L'annegato emerge dal fango e afferra la caviglia di Ennio.")).toContain("now Ennio");
    });

    it("refuses a copy seen by its words while another copy of its creature shows by name, but never the creature or the other copy", async () => {
        await ok("scene", "open", "--title", "Guado", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=2", "--seen", "Annegato 1=mano dal fango");
        await ok("scene", "order", "--order", "Annegato 2", "--order", "Ennio");
        expect(await next("Annegato 1 trascina Ennio verso il fondo, nell'acqua nera.")).toBe(refusal("Annegato 1", "mano dal fango", "Annegato"));
        expect(await next("L'annegato 2 si getta su Ennio con le dita aperte e gonfie.")).toContain("now Ennio");
    });

    it("passes a name the seen words hold, and one only inside a longer word", async () => {
        await ok("scene", "open", "--title", "Bosco", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Lupo=1", "--seen", "Lupo=lupo grigio");
        await ok("scene", "order", "--order", "Lupo 1", "--order", "Ennio");
        expect(await next("Il lupo grigio ringhia e gira attorno a Ennio, basso tra le felci.")).toContain("now Ennio");
        await ok("scene", "add", "--seen", "Lupo=ombra fra gli alberi");
        await ok("scene", "next", "--told", "Ennio colpisce l'ombra e la sente guaire fra gli alberi.");
        expect(await next("Un lupone di pietra veglia sul sentiero mentre l'ombra si ritira.")).toContain("now Ennio");
        expect(await next("Il lupo si ritira fra gli alberi, gli occhi gialli fissi su Ennio.")).toBe(refusal("Lupo", "ombra fra gli alberi"));
    });

    it("refuses a character's name only as a name is written, capitalized: «rosa» the colour passes", async () => {
        await ok("scene", "open", "--title", "Cripta", "--type", "combat", "--with", "[[Ennio]]", "--with", "[[Rosa]]", "--seen", "Rosa=donna velata");
        await ok("scene", "order", "--order", "Rosa", "--order", "Ennio");
        expect(await next("Rosa alza il pugnale e la donna velata scivola verso Ennio.")).toBe(refusal("Rosa", "donna velata"));
        expect(await next("Una luce rosa filtra dalla grata mentre la donna velata avanza verso Ennio.")).toContain("now Ennio");
    });

    it("refuses ask's told at the table the same, and asks nothing", async () => {
        await ok("scene", "open", "--title", "Guado", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=1", "--seen", "Annegato=mano dal fango");
        const asked: string[] = [];
        const player = { choose: async (question: string) => (asked.push(question), 0) };
        const input = ask.input.parse({ question: "Liberarsi dalla presa", options: "Forza 1d20+2", who: "Ennio", told: "L'annegato stringe la caviglia di Ennio e lo tira sotto." });
        await expect(ask.run(input, { ...atTable(), player })).rejects.toThrow(refusal("Annegato", "mano dal fango"));
        expect([asked, told]).toEqual([[], []]);
    });
});

describe("damage dice change rolls at the table (T-533)", () => {
    it("gives a shown roll its id and its mark at the table, as roll does, and neither elsewhere", async () => {
        await ok("scene", "open", "--title", "Guado", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=1");
        const table = (await runCommandLine(["change", "Annegato 1", "grit", "--by=-(1d6)", "--check", "Lancia di Ennio"], { ...context, chat: { calls: 0, atTable: true } })).output;
        const id = /^Rolled 1d6 = \d+ \[\d\] \(roll (\w+)\)\.$/m.exec(table)?.[1];
        expect(id, table).toBeDefined();
        expect(table).toContain(`In the story write [roll ${id}] where it decides: the page shows the roll there, so never write its numbers yourself.`);
        expect(await ok("change", "Annegato 1", "grit", "--by=-(1d6)", "--check", "Lancia di Ennio")).toMatch(/^Rolled 1d6 = \d+ \[\d\]\.$/m);
    });
});

describe("what one keeps alive, on the page (D-568)", () => {
    it("names who holds it as the rows do, by what is seen, never the copy's creature", async () => {
        await ok("scene", "open", "--title", "Guado", "--type", "combat", "--with", "[[Ennio]]", "--creatures", "Annegato=1", "--seen", "Annegato 1=mano dal fango");
        await ok("effect", "add", "Annegato 1", "Pinned", "--by", "[[Ennio]]");
        const fighters = JSON.parse(await ok("view", "--json")).openScene.fighters as { name: string; keeps?: string[]; stranger?: true; }[];
        const copy = fighters.find((fighter) => fighter.stranger === true)?.name;
        expect(copy).toContain("mano dal fango");
        expect(fighters.find((fighter) => fighter.name === "Ennio")?.keeps).toEqual([`Bloccato (${copy})`]);
    });
});
