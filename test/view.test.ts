// The player's view (MECCANICHE, VIEW-1–VIEW-6; D-249, D-250): what the player character knows, a page as it knows it, and the diary; a law on pages made at
// random: no secret it did not discover ever shows, and every public part of a page it knows does.
import * as fc from "fast-check";
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { type Knowledge, knownText } from "../src/commands/shared/characters/knowledge.ts";
import { healthInWords } from "../src/commands/view/place/index.ts";
import type { Context } from "../src/core/context.ts";
import type { Page, World } from "../src/pages/index.ts";
import { inPlay, makeTempFolder, noMapText, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await runCommandLine(["init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
    inPlay(folder);
    await ok("write", "Kira", "--type", "character", "--set", "role=pc", "--text", "Una cacciatrice.");
    await ok("write", "Bran", "--type", "character", "--set", "role=companion");
    await ok("write", "Guado", "--type", "place", "--text", "Un villaggio sul fiume.", "--add", "contains=[[Kira]]", "--add", "contains=[[Bran]]");
    await ok("write", "Valle", "--type", "place", "--add", "contains=[[Guado]]");
    await ok("write", "Zaino", "--type", "item", "--text", "Uno zaino di cuoio.");
    await ok("write", "Kira", "--add", "inventory=[[Zaino]]");
    await ok("write", "Varro", "--type", "character", "--set", "role=npc", "--text", "Il mugnaio.");
    await ok("write", "Varro#Passato", "--text", "Era un soldato.");
    await ok("write", "Varro#Colpa", "--secret", "--text", "Ha ucciso il fratello.");
    await ok("write", "Varro#Paura", "--secret", "--text", "Teme il fiume.");
    await ok("write", "Mulino", "--type", "place", "--text", "Una ruota che gira.");
    await ok("write", "Strega", "--type", "character", "--set", "role=npc", "--text", "Vive nel bosco.");
    await ok("write", "Coppa", "--type", "item", "--text", "Una coppa d'argento.");
    await ok("write", "Coppa#Veleno", "--secret", "--text", "Il vino è avvelenato.");
    await ok("write", "Lupo nero", "--type", "creature", "--set", "creature=[[Reed Cutter]]", "--text", "Un lupo enorme.");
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

// The table of what the player character knows (VIEW-2, D-250), before and after a scene with Varro at the mill, which brings Kira there from Guado, and a secret
// of the cup discovered: Valle, around her before, stays known, as she was in it (D-316).
const known: [string, "before" | "after" | "always" | "never"][] = [
    ["Kira", "always"],
    ["Bran", "always"],
    ["Zaino", "always"],
    ["Guado", "always"],
    ["Valle", "always"],
    ["Lantern", "always"],
    ["Varro", "after"],
    ["Mulino", "after"],
    ["Coppa", "after"],
    ["Strega", "never"],
    ["Lupo nero", "never"],
    ["Reed Cutter", "never"],
    ["Nessuno", "never"],
];

describe("the player's view", () => {
    it("VIEW-2: knows itself, the companions, what it carries, the places around it, the system's pages but its creatures; then the scenes it was in and its knows", async () => {
        const knows = async (): Promise<string[]> => {
            const found: string[] = [];

            for (const [name] of known) {
                if (!(await ok("view", name)).startsWith("Kira does not know")) {
                    found.push(name);
                }
            }

            return found;
        };

        expect(await knows()).toEqual(known.filter(([, when]) => when === "always" || when === "before").map(([name]) => name));
        await ok("scene", "open", "--title", "Al mulino", "--type", "social", "--place", "Mulino", "--with", "Kira", "--with", "Varro");
        await ok("scene", "close", "--summary", "Kira parla con Varro.");
        await ok("reveal", "Coppa#Veleno", "--to", "Kira");
        expect(await knows()).toEqual(known.filter(([, when]) => when === "always" || when === "after").map(([name]) => name));
        // A page it does not know reads as one that does not exist.
        expect(await ok("view", "Strega")).toBe("Kira does not know Strega.");
        expect(await ok("view", "Nessuno")).toBe("Kira does not know Nessuno.");
    });

    it("VIEW-3: shows a page's introduction and public sections, of someone not of the party once revealed, and only the secrets discovered, whole or one at a time", async () => {
        await ok("reveal", "Varro", "Varro#Paura", "--to", "Kira");
        // Of someone not of the party the player reads the introduction; a section is the master's until revealed, as a secret (D-657).
        expect(await ok("view", "Varro")).toBe("Varro (character)\n\nIl mugnaio.\n\n> [!secret] Paura\n> Teme il fiume.");
        expect(await ok("view", "Varro#Passato")).toBe("Kira knows nothing of Varro called Passato.");
        await ok("reveal", "Varro#Passato", "--to", "Kira");
        expect(await ok("view", "Varro")).toBe("Varro (character)\n\nIl mugnaio.\n\n## Passato\n\nEra un soldato.\n\n> [!secret] Paura\n> Teme il fiume.");
        expect(await ok("view", "Varro#Paura")).toBe("Varro#Paura\n\n> [!secret] Paura\n> Teme il fiume.");
        // The secrets written after a section are in it, as show reads it: the one discovered shows with it.
        expect(await ok("view", "Varro#Passato")).toBe("Varro#Passato\n\n## Passato\n\nEra un soldato.\n\n> [!secret] Paura\n> Teme il fiume.");
        expect(await ok("view", "Varro#Colpa")).toBe("Kira knows nothing of Varro called Colpa.");
        expect(await ok("view", "Strega#Bosco")).toBe("Kira does not know Strega.");
    });

    it("VIEW-3: shows the text of a base only when the character knows it, never a creature's, and a secret of a base as discovered by the base's link (REV-2)", async () => {
        await ok("write", "Mugnaio", "--type", "creature", "--text", "Chi macina il grano.");
        await ok("write", "Mugnaio#Mestiere", "--text", "Lavora all'alba.");
        await ok("write", "Mugnaio#Debito", "--secret", "--text", "Deve soldi al conte.");
        await ok("write", "Dario", "--type", "character", "--set", "role=npc", "--set", "creature=[[Mugnaio]]");
        await ok("reveal", "Dario", "--to", "Kira");
        // Mugnaio is a creature: its text is the master's (D-254).
        expect(await ok("view", "Dario")).toBe("Dario (character)");
        await ok("reveal", "Dario#Debito", "--to", "Kira");
        expect(await ok("view", "Dario")).toBe("Dario (character)\n\n> [!secret] Debito\n> Deve soldi al conte.");
        // The secret is known, the creature that writes it is not.
        expect(await ok("view", "Mugnaio")).toBe("Kira does not know Mugnaio.");
        // An item of the campaign shows the text of the system's item it derives from, which anyone may know.
        await ok("write", "Spada di Kira", "--type", "item", "--set", "item=[[Ember Charm]]");
        await ok("write", "Kira", "--add", "inventory=[[Spada di Kira]]");
        expect(await ok("view", "Spada di Kira")).toMatch(/^Spada di Kira \(item\)\n\n\S/);
    });

    it("VIEW-4: gives the party, the open quests, the open scene and the diary of the public facts, without the master's reasons", async () => {
        await ok("write", "La lanterna", "--type", "quest", "--set", "status=open");
        await ok("write", "Il segreto del conte", "--type", "quest");
        await ok("advance", "--to", "day 1, 18:00", "--why", "il conte trama");
        await ok("scene", "open", "--title", "Al mulino", "--type", "social", "--place", "Mulino", "--with", "Kira", "--with", "Varro");
        await ok("roll", "1d20+2", "--who", "Kira", "--why", "convincere Varro del segreto", "--check", "Persuasione");
        await ok("roll", "1d20", "--hidden", "--why", "la strega osserva");
        await ok("write", "Kira", "--set", "grit=10/12");
        await ok("change", "Kira", "grit", "--by=-3", "--why", "colpita dalla strega nascosta");
        await ok("write", "Varro", "--set", "umore=5");
        await ok("change", "Varro", "umore", "--to", "3");
        expect(await ok("view")).toBe(
            [
                "Kira, in Mulino: grit 7/12",
                // Kira knows Guado, where she came from, and Valle around it, where she was too (VIEW-2, D-316).
                "Bran (companion), in Guado › Valle",
                "",
                "Open quests: La lanterna",
                "",
                "Scene: Al mulino (social), at Mulino, with Kira and Varro",
                "",
                "Diary:",
                // A quest the character takes is a fact of the story (D-369).
                "- Quest taken: La lanterna",
                "- day 1, 18:00 · The story starts on day 1, 18:00",
                "- day 1, 18:00 · Kira to Mulino",
                "- day 1, 18:00 · Scene opened: Al mulino (social)",
                "- day 1, 18:00 · Kira: 1d20+2 = 6 [4] + 2",
                "- day 1, 18:00 · Kira: grit 10/12 → 7/12",
            ].join("\n"),
        );
        const view = await ok("view", "--diary", "all");
        expect(view).not.toMatch(/conte trama|segreto|strega|umore/);
        expect(await ok("view", "--diary", "1")).toContain("Diary (the last 1 of 6: view, diary all gives every one):\n- day 1, 18:00 · Kira: grit 10/12 → 7/12");
        expect((await rpg("view", "--diary", "0")).output).toBe('"0" is not how many lines of the diary: give a whole number from 1, or all.');
        expect((await rpg("view", "Varro", "--diary", "2")).output).toBe("Give page or diary, not both: diary goes with the whole view.");
    });

    it("VIEW-2: knows the quests the player took, and a known page by its aliases, never an unknown one", async () => {
        for (const [name, status] of [["Presa", "open"], ["Finita", "done"], ["Persa", "failed"], ["Futura", "planned"]]) {
            await ok("write", name, "--type", "quest", "--set", `status=${status}`, "--text", `La missione ${name}.`);
        }

        await ok("write", "Presa#Mandante", "--secret", "--text", "La manda il conte.");
        expect(await ok("view", "Presa")).toBe("Presa (quest)\n\nLa missione Presa.");
        expect(await ok("view", "Finita")).toContain("La missione Finita.");
        expect(await ok("view", "Persa")).toContain("La missione Persa.");
        expect(await ok("view", "Futura")).toBe("Kira does not know Futura.");

        await ok("write", "Varro", "--add", "aliases=il Grasso");
        await ok("write", "Strega", "--add", "aliases=la Vecchia");
        expect(await ok("view", "il Grasso")).toBe("Kira does not know il Grasso.");
        await ok("reveal", "Varro", "--to", "Kira");
        expect(await ok("view", "il Grasso")).toMatch(/^Varro \(character\)\n\nIl mugnaio\./);
        expect(await ok("view", "la Vecchia")).toBe("Kira does not know la Vecchia.");
    });

    it("VIEW-1: says there is no view before there is a player character, and shows the whole sheet of the party", async () => {
        writeFileSync(join(folder, "world", "characters", "Kira.md"), "---\nrole: npc\n---\n");
        expect(await ok("view")).toBe("There is no player character yet: the player's view starts with one.");
        writeFileSync(join(folder, "world", "characters", "Kira.md"), '---\nrole: pc\nvocations: ["[[Warden]] 1"]\nmight: 5\ngrace: 3\nwit: 4\ngrit: 12/12\n---\nUna cacciatrice.\n');
        expect(await ok("view", "Kira")).toMatch(/^Kira \(character\)\n\n.*might 5 \(\+1\)/s);
        // A group of the sheet, as show gives it (DAT-2).
        expect(await ok("view", "Kira#Traits")).toMatch(/^Kira#Traits\n\n.*might 5 \(\+1\)/s);
    });
});

describe("the player's view, after a review", () => {
    it("D-254: names only who and what the character knows: copies and strangers by the words of the page, unknown places elsewhere", async () => {
        await ok("write", "Lupo mannaro", "--type", "creature", "--text", "Un uomo che diventa lupo.");
        await ok("write", "Covo segreto", "--type", "place");
        // A scene Kira is not in: Bran with the witch, whom Kira never met.
        await ok("scene", "open", "--title", "Nel bosco", "--type", "combat", "--place", "Guado", "--with", "Bran", "--with", "Strega", "--creatures", "Lupo mannaro=2");
        await ok("roll", "1d20+4", "--who", "Lupo mannaro 1", "--check", "Morso", "--no-hidden");
        await ok("move", "Zaino", "--to", "Strega");
        await ok("move", "Bran", "--to", "Covo segreto");
        const view = await ok("view");
        // The scene went with Bran to a place Kira does not know (CON-6): it has no place she can name.
        expect(view).toContain("Scene: Nel bosco (combat), with Bran, someone, creature 1 and creature 2");
        expect(view).toContain("Bran (companion), elsewhere");
        expect(view).toContain("- A creature: 1d20+4 = 8 [4] + 4");
        expect(view).toContain("- Bran to somewhere");
        expect(view).not.toMatch(/Lupo mannaro|Strega|Covo segreto|Zaino/);
        // A name is written as it is, without a capital that is not its own (D-403).
        await ok("write", "al-Mansur", "--type", "character");
        await ok("write", "Kira", "--add", "knows=[[al-Mansur]]");
        await ok("roll", "1d20", "--who", "al-Mansur", "--check", "Furtività", "--no-hidden");
        expect(await ok("view", "--diary", "1")).toMatch(/- al-Mansur: 1d20 = /);
    });

    it("VIEW-1, VIEW-12: is the view of the player characters, the living first, and what the dead one knew stays", async () => {
        await ok("write", "Kira", "--set", "status=dead");
        await ok("write", "Lia", "--type", "character", "--set", "role=pc");
        expect(await ok("view")).toMatch(/^Lia\nKira \(dead\), in Guado › Valle\n/);
        expect(await ok("view", "Lia")).toBe("Lia (character)");
        expect(await ok("view", "Guado")).toMatch(/^Guado \(place\)/);
    });

    it("VIEW-3: leaves out comments and undiscovered secrets a few spaces in, gives a section whole, and a group of the party's sheet", async () => {
        writeFileSync(
            join(folder, "world", "characters", "Varro.md"),
            "---\nrole: npc\n---\nIl mugnaio. %% master: è il fratello del conte %%\n<!-- tradirà Kira -->\n\n%%\n> [!secret] Piano\n> Fuggire.\n%%\n\n## Casa\n\nUna casa sul fiume.\n\n### Cantina\n\nUmida.\n\n- Nota\n  > [!secret] Botola\n  > Sotto il tavolo.\n",
        );
        // Of someone not of the party, a section revealed brings its subsections (D-657).
        await ok("reveal", "Varro", "Varro#Casa", "--to", "Kira");
        const varro = await ok("view", "Varro");
        expect(varro).toBe("Varro (character)\n\nIl mugnaio.\n\n## Casa\n\nUna casa sul fiume.\n\n### Cantina\n\nUmida.\n\n- Nota");
        expect(await ok("view", "Varro#Casa")).toBe("Varro#Casa\n\n## Casa\n\nUna casa sul fiume.\n\n### Cantina\n\nUmida.\n\n- Nota");
        expect(await ok("view", "Varro#Botola")).toBe("Kira knows nothing of Varro called Botola.");
        writeFileSync(join(folder, "world", "places", "Mulino.md"), "---\n---\nUna ruota.\n\n    > [!secret] Troppo dentro\n    > Non letto.\n");
        expect(await ok("validate")).toContain('Mulino marks a secret that is read as public text: "> [!secret] Troppo dentro".');
        // Read as public text, still hidden from the player: in doubt, the secret stays the master's.
        await ok("reveal", "Mulino", "--to", "Kira");
        expect(await ok("view", "Mulino")).toBe("Mulino (place)\n\nUna ruota.");
        writeFileSync(join(folder, "world", "places", "Mulino.md"), "---\n---\nUna ruota.\n\n> [!note] Nota\n> > [!secret] Annidato\n> > Non letto.\n> Detto a tutti.\n");
        expect(await ok("view", "Mulino")).toBe("Mulino (place)\n\nUna ruota.\n\n> [!note] Nota\n> Detto a tutti.");
    });

    it("VIEW-3: writes a link to a secret not discovered, or to a section that tells nothing but its title, as its words, so that its name tells nothing", async () => {
        await ok("write", "Varro#Sogni", "--text", "> [!secret]\n> Sogna il mare.");
        await ok("write", "Locanda", "--type", "place", "--text", "Si parla di [[Varro#Paura|una paura]], di [[Varro#Passato]] e di [[Varro#Sogni|sogni]].");
        await ok("reveal", "Varro", "Locanda", "--to", "Kira");
        // A section of someone not of the party reads as a secret does, until revealed (D-657).
        expect(await ok("view", "Locanda")).toBe("Locanda (place)\n\nSi parla di una paura, di Varro e di sogni.");
        await ok("reveal", "Varro#Paura", "--to", "Kira");
        expect(await ok("view", "Locanda")).toBe("Locanda (place)\n\nSi parla di [[Varro#Paura|una paura]], di Varro e di sogni.");
        await ok("reveal", "Varro#Passato", "--to", "Kira");
        expect(await ok("view", "Locanda")).toBe("Locanda (place)\n\nSi parla di [[Varro#Paura|una paura]], di [[Varro#Passato]] e di sogni.");
    });

    it("VIEW-2: of two pages with one name, gives the one the character knows, and tells nothing of the other", async () => {
        await ok("reveal", "Strega", "--to", "Kira");
        // Pages written by hand with the name of another: validate reports them, the view never tells them.
        writeFileSync(join(folder, "world", "places", "Strega.md"), "---\n---\nUna rupe.\n");
        writeFileSync(join(folder, "world", "places", "Coppa.md"), "---\n---\nUna conca.\n");
        expect(await ok("view", "Strega")).toBe("Strega (character)\n\nVive nel bosco.");
        expect(await ok("view", "Coppa")).toBe("Kira does not know Coppa.");
    });
});

describe("the view of another character, for the character agent voicing them (VIEW-10, D-490)", () => {
    it("knows the party and the quests only when it is of the party; an NPC knows itself, where it is and what it lived", async () => {
        await ok("write", "La lanterna", "--type", "quest", "--set", "status=open");
        await ok("write", "Mulino", "--add", "contains=[[Varro]]");
        expect(await ok("view", "Kira", "--as", "Bran")).toMatch(/^Kira \(character\)/);
        expect(await ok("view", "La lanterna", "--as", "Bran")).toBe("La lanterna (quest)");
        expect(await ok("view", "Kira", "--as", "Varro")).toBe("Varro does not know Kira.");
        expect(await ok("view", "La lanterna", "--as", "Varro")).toBe("Varro does not know La lanterna.");
        expect(await ok("view", "Mulino", "--as", "Varro")).toBe("Mulino (place)\n\nUna ruota che gira.");
        await ok("scene", "open", "--title", "Al mulino", "--type", "social", "--place", "Mulino", "--with", "Kira", "--with", "Varro");
        await ok("scene", "close", "--summary", "Kira parla con Varro.");
        // Met in a scene, Kira is known, but her sheet is the party's.
        expect(await ok("view", "Kira", "--as", "Varro")).toBe("Kira (character)\n\nUna cacciatrice.");
    });

    it("gives alone their page, now, the pages they know in a line, the secrets discovered and the scenes lived; their own secrets only from their knows", async () => {
        await ok("write", "Mulino", "--add", "contains=[[Varro]]");
        await ok("advance", "--to", "day 1, 18:00");
        await ok("scene", "open", "--title", "Al mulino", "--type", "social", "--place", "Mulino", "--with", "Kira", "--with", "Varro");
        await ok("scene", "close", "--summary", "Kira parla con Varro.");
        await ok("reveal", "Coppa#Veleno", "Varro#Colpa", "--to", "Varro");
        await ok("scene", "open", "--title", "Di nuovo", "--type", "social", "--place", "Mulino", "--with", "Kira", "--with", "Varro", "--with", "Strega", "--seen", "Strega=vecchia");
        expect(await ok("view", "--as", "Varro")).toBe(
            [
                "Varro (character)",
                // Colpa is in his knows, Paura is the master's.
                "Il mugnaio.\n\n## Passato\n\nEra un soldato.\n\n> [!secret] Colpa\n> Ha ucciso il fratello.",
                "Now: day 1, 18:00, in Mulino",
                "Scene: Di nuovo (social), at Mulino, with Kira and vecchia",
                "Known:\n- Coppa (item): Una coppa d'argento.\n- Mulino (place): Una ruota che gira.\n- Kira (character): Una cacciatrice.",
                "Discovered:\n- Coppa#Veleno: Il vino è avvelenato.",
                "Lived:\n- day 1, 18:00 · Al mulino: Kira parla con Varro.",
                // His diary, which only he and the master read (DIA-3, D-566).
                "Your diary: nothing yet. When you write in it: first an image that stayed with you, then how you took what you lived, even what you would show no one: no one reads it but you; "
                + "whom you trust or fear, what you mean to do, only if it weighs; never what happened (Lived keeps it), nor a secret or a plan your page already holds.",
            ].join("\n\n"),
        );
        // The player's view is as it was: no secret of Varro's.
        expect(await ok("view", "Varro")).not.toContain("Colpa");
    });

    it("gives a companion's memory with the party and the quests, and a secret once discovered; the player character knows the other ones of the party", async () => {
        await ok("write", "La lanterna", "--type", "quest", "--set", "status=open");
        const before = await ok("view", "--as", "Bran");
        expect(before).toContain("Known:\n- Kira (character): Una cacciatrice.\n- La lanterna (quest)");
        expect(before).not.toContain("Discovered");
        await ok("reveal", "Coppa#Veleno", "--to", "Bran");
        expect(await ok("view", "--as", "Bran")).toContain("Discovered:\n- Coppa#Veleno: Il vino è avvelenato.");
        // Another player character is of the party: Kira knows her, with her whole sheet (VIEW-2, VIEW-3).
        await ok("write", "Lia", "--type", "character", "--set", "role=pc", "--set", "might=5", "--set", "vocations=[[Warden]] 1");
        expect(await ok("view", "Lia")).toMatch(/^Lia \(character\)\n\n.*might 5 \(\+1\)/s);
    });

    it("reads a secret of knows on the page that writes it: by an alias, of two pages by one name, in any case; once, when it is its own creature's", async () => {
        await ok("write", "Coppa", "--add", "aliases=Calice");
        writeFileSync(join(folder, "world", "characters", "Varro.md"), '---\nrole: npc\nknows: ["[[Calice#Veleno]]"]\n---\nIl mugnaio.\n');
        expect(await ok("view", "Coppa", "--as", "Varro")).toBe("Coppa (item)\n\nUna coppa d'argento.\n\n> [!secret] Veleno\n> Il vino è avvelenato.");
        writeFileSync(join(folder, "world", "characters", "Varro.md"), '---\nrole: npc\nknows: ["[[coppa#VELENO]]"]\n---\nIl mugnaio.\n');
        expect(await ok("view", "--as", "Varro")).toContain("Discovered:\n- Coppa#Veleno: Il vino è avvelenato.");
        // An innkeeper written by hand with the cup's name: the view gives the cup, which writes the secret.
        await ok("reveal", "Coppa#Veleno", "--to", "Kira");
        writeFileSync(join(folder, "world", "characters", "Coppa.md"), "---\nrole: npc\n---\nUn oste.\n");
        expect(await ok("view", "Coppa")).toBe("Coppa (item)\n\nUna coppa d'argento.\n\n> [!secret] Veleno\n> Il vino è avvelenato.");
        expect(await ok("view", "--as", "Varro")).toContain("- Coppa (item): Una coppa d'argento.");
        await ok("write", "Bandito", "--type", "creature", "--text", "Un bandito.");
        await ok("write", "Bandito#Covo", "--secret", "--text", "Nella grotta.");
        await ok("write", "Ugo", "--type", "character", "--set", "role=npc", "--set", "creature=[[Bandito]]", "--add", "knows=[[Bandito#Covo]]");
        const ugo = await ok("view", "--as", "Ugo");
        expect(ugo.match(/Nella grotta/g)).toHaveLength(1);
        expect(ugo).not.toContain("Discovered");
    });

    it("takes only a character, alone or with page", async () => {
        expect((await rpg("view", "--as", " ")).output).toBe("Give as the name of a character's page, such as as Varro: whose view it is.");
        expect((await rpg("view", "--as", "Mulino")).output).toBe("Mulino is a place: as takes a character, whose view it is.");
        expect((await rpg("view", "--as", "Nessuno")).output).toBe("There is no character named Nessuno: give as the name of a character's page, such as as Varro.");
        expect((await rpg("view", "--as", "Varro", "--diary", "3")).output).toContain("Give as alone or with page");
        expect((await rpg("view", "--as", "Varro", "--map")).output).toContain("Give as alone or with page");
    });
});

// Pages made at random: an introduction, public sections, secrets with a name or not, from the page or from its base; knows that lists some of them.
// Names are unique in each page; a secret without a name may come more than once.
const parts = fc.uniqueArray(fc.record({ name: fc.constantFrom("Uno", "Due", "Tre", "Quattro", ""), secret: fc.boolean(), base: fc.boolean(), id: fc.nat() }), {
    maxLength: 6,
    selector: (part) => (part.name === "" ? `${part.id}` : `${part.base} ${part.name}`),
});

describe("the laws of the player's view, on pages made at random", () => {
    it("VIEW-3: a known page shows its public parts, those of its base when the character knows the base, and every secret discovered, and no other secret", async () => {
        await fc.assert(
            fc.property(parts, fc.array(fc.tuple(fc.constantFrom("Pagina", "Base"), fc.constantFrom("Uno", "Due", "Tre", "Quattro")), { maxLength: 4 }), fc.boolean(), (made, discovered, baseKnown) => {
                const write = (holder: string): string =>
                    made.filter((part) => part.base === (holder === "Base") && (part.secret || part.name !== "")).map((part, index) => {
                        const text = `Testo ${holder} ${part.name} ${index}.`;
                        return part.secret ? `> [!secret] ${part.name}\n> ${text}` : `## ${part.name}\n\n${text}`;
                    }).join("\n\n");
                const base: Page = { name: "Base", type: "creature", path: "world/creatures/Base.md", fields: {}, body: write("Base") };
                const page: Page = { name: "Pagina", type: "character", path: "world/characters/Pagina.md", fields: { creature: "[[Base]]" }, body: write("Pagina") };
                const world: World = { root: "", problems: [], pages: [page, base] };
                const secrets = new Set(discovered.map(([holder, name]) => `${holder.toLowerCase()}#${name.toLowerCase()}`));
                // A creature is known only when knows lists it (D-254).
                const knowledge: Knowledge = { pc: page, pages: new Set(baseKnown ? [page, base] : [page]), secrets };
                const shown = knownText(world, knowledge, page);
                const own = new Set(made.filter((part) => !part.base && part.name !== "").map((part) => part.name));

                made.forEach((part, index) => {
                    const holder = part.base ? "Base" : "Pagina";
                    const text = `Testo ${holder} ${part.name} ${made.filter((other) => other.base === part.base && (other.secret || other.name !== "")).indexOf(part)}.`;
                    // A part of the base that the page writes by the same name is the page's (INH-13).
                    const hidden = part.base && part.name !== "" && own.has(part.name);

                    if (!part.secret && part.name !== "") {
                        expect(shown.includes(text), `${index}`).toBe(!hidden && (!part.base || baseKnown));
                    }

                    if (part.secret) {
                        const known = part.name !== "" && secrets.has(`${holder.toLowerCase()}#${part.name.toLowerCase()}`) && !hidden;
                        expect(shown.includes(text), `${index} ${JSON.stringify(made)}`).toBe(known);
                    }
                });
            }),
            { numRuns: 1000 },
        );
    });

    it("VIEW-3, REV-1 (D-657): of someone not of the party a section shows as a secret does, only revealed, by the page that writes it", async () => {
        await fc.assert(
            fc.property(parts, fc.array(fc.tuple(fc.constantFrom("Pagina", "Base"), fc.constantFrom("Uno", "Due", "Tre", "Quattro")), { maxLength: 6 }), fc.boolean(), (made, revealed, baseKnown) => {
                const write = (holder: string): string =>
                    made.filter((part) => part.base === (holder === "Base") && (part.secret || part.name !== "")).map((part, index) => {
                        const text = `Testo ${holder} ${part.name} ${index}.`;
                        return part.secret ? `> [!secret] ${part.name}\n> ${text}` : `## ${part.name}\n\n${text}`;
                    }).join("\n\n");
                const base: Page = { name: "Base", type: "creature", path: "world/creatures/Base.md", fields: {}, body: write("Base") };
                const page: Page = { name: "Pagina", type: "character", path: "world/characters/Pagina.md", fields: { role: "npc", creature: "[[Base]]" }, body: `Chi è.\n\n${write("Pagina")}` };
                const pc: Page = { name: "Io", type: "character", path: "world/characters/Io.md", fields: { role: "pc" }, body: "" };
                const world: World = { root: "", problems: [], pages: [pc, page, base] };
                const secrets = new Set(revealed.map(([holder, name]) => `${holder.toLowerCase()}#${name.toLowerCase()}`));
                const knowledge: Knowledge = { pc, pages: new Set(baseKnown ? [pc, page, base] : [pc, page]), secrets };
                const shown = knownText(world, knowledge, page);
                const own = new Set(made.filter((part) => !part.base && part.name !== "").map((part) => part.name));
                expect(shown.startsWith("Chi è.")).toBe(true);

                made.forEach((part, index) => {
                    const holder = part.base ? "Base" : "Pagina";
                    const text = `Testo ${holder} ${part.name} ${made.filter((other) => other.base === part.base && (other.secret || other.name !== "")).indexOf(part)}.`;
                    const hidden = part.base && part.name !== "" && own.has(part.name);
                    const learned = part.name !== "" && secrets.has(`${holder.toLowerCase()}#${part.name.toLowerCase()}`) && !hidden;

                    if (part.secret || part.name !== "") {
                        expect(shown.includes(text), `${index} ${JSON.stringify(made)}`).toBe(learned && (part.secret || !part.base || baseKnown));
                    }
                });
            }),
            { numRuns: 1000 },
        );
    });
});

describe("the sections of someone not of the party (VIEW-3, REV-1, D-657)", () => {
    // Each kind of page, known to Kira, with an introduction and a section: the player reads the section only of the party, a place, an item, and the creature a
    // companion derives from.
    const kinds: [string, boolean][] = [
        ["Varro", false],
        ["Strega", false],
        ["Lupo nero", false],
        ["Bran", true],
        ["Lupo grigio", true],
        ["Mulino", true],
        ["Coppa", true],
    ];

    it.each(kinds)("VIEW-3: of %s the player reads the section: %s", async (name, shown) => {
        await ok("write", "Lupo grigio", "--type", "creature", "--text", "Un lupo.");
        await ok("write", "Bran", "--set", "creature=[[Lupo grigio]]");
        await ok("write", `${name}#Cosa vuole`, "--text", "Vuole la valle.");
        await ok("write", "Kira", "--add", `knows=[[${name}]]`);
        const page = await ok("view", name);
        expect(page.includes("Vuole la valle."), page).toBe(shown);
        expect((await ok("view", `${name}#Cosa vuole`)).includes("Vuole la valle.")).toBe(shown);
    });

    it("REV-2: a section revealed shows to who learned it, never to another player character, as a secret discovered (VIEW-12)", async () => {
        await ok("write", "Lia", "--type", "character", "--set", "role=pc");
        await ok("write", "Varro#Cosa vuole", "--text", "Vuole il mulino.\n\n### Perché\n\nPer suo padre.");
        await ok("reveal", "Varro", "--to", "Kira", "--to", "Lia");
        expect(await ok("reveal", "Varro#Cosa vuole", "--to", "Kira")).toBe(
            "Kira now knows Varro#Cosa vuole. Kira knows it only once you tell it: tell the player now, in the story or in the told of your next call, how Kira learns it.",
        );
        // Of the party, what any of them knows, and who: the subsection with its section.
        expect(await ok("view", "Varro")).toContain("## Cosa vuole\n\nVuole il mulino.\n\n### Perché\n\nPer suo padre.");
        expect(await ok("view", "Varro#Cosa vuole")).toContain("Known to Kira alone.");
        // Another character's view is theirs alone.
        expect(await ok("view", "Varro", "--as", "Lia")).toBe("Varro (character)\n\nIl mugnaio.");
        expect(await ok("view", "Varro", "--as", "Kira")).toContain("Vuole il mulino.");
    });

    it("VIEW-10: a companion reads someone's section only once it learned it, and finds it among what it discovered; the one voiced reads its own whole", async () => {
        expect(await ok("view", "Varro", "--as", "Bran")).toBe("Bran does not know Varro.");
        await ok("reveal", "Varro", "--to", "Bran");
        expect(await ok("view", "Varro", "--as", "Bran")).toBe("Varro (character)\n\nIl mugnaio.");
        await ok("reveal", "Varro#Passato", "--to", "Bran");
        expect(await ok("view", "Varro", "--as", "Bran")).toBe("Varro (character)\n\nIl mugnaio.\n\n## Passato\n\nEra un soldato.");
        expect(await ok("view", "--as", "Bran")).toContain("Varro#Passato: Era un soldato.");
        // The one voiced knows its own sections, never its secrets unless its knows names them (VIEW-10).
        expect(await ok("view", "Varro", "--as", "Varro")).toBe("Varro (character)\n\nIl mugnaio.\n\n## Passato\n\nEra un soldato.");
    });

    it("VIEW-3, REV-1: a title and a secret of one name are revealed together; links in knows written before the rule hold", async () => {
        writeFileSync(
            join(folder, "world", "characters", "Varro.md"),
            "---\nrole: npc\n---\nIl mugnaio.\n\n## Paura\n\nLo dice a tutti.\n\n> [!secret] Paura\n> Teme il fiume.\n\n## Passato\n\nEra un soldato.\n",
        );
        writeFileSync(join(folder, "world", "characters", "Kira.md"), '---\nrole: pc\nknows: ["[[Varro]]", "[[Varro#Passato]]"]\n---\nUna cacciatrice.\n');
        expect(await ok("view", "Varro")).toBe("Varro (character)\n\nIl mugnaio.\n\n## Passato\n\nEra un soldato.");
        // The knows written before holds, unreported; validate tells the two parts of one name apart already.
        expect(await ok("validate")).toBe(
            '1 problem:\n- world/characters/Varro.md: Varro has two sections or secrets named "Paura". Fix: rename one of them by hand, so that Varro#Paura finds one place.',
        );
        await ok("reveal", "Varro#Paura");
        expect(await ok("view", "Varro")).toContain("Lo dice a tutti.");
        expect(await ok("view", "Varro")).toContain("Teme il fiume.");
    });

    it("VIEW-11: the World section gives someone's introduction alone, as the search of its list reads it", async () => {
        await ok("reveal", "Varro", "--to", "Kira");
        const world = await ok("view", "--world", "--json");
        expect(JSON.parse(world).known.find((entry: { name: string; }) => entry.name === "Varro")).toMatchObject({ summary: "Il mugnaio." });
        expect(world).not.toContain("Era un soldato");
    });

    it("write tells the master that a section of someone not of the party stays behind the screen, and how to reveal it; of the party, nothing", async () => {
        expect(await ok("write", "Strega#Cosa vuole", "--text", "Il bosco.")).toContain(
            '"Cosa vuole" stays behind your screen: of Strega, not of the party, the player reads only the introduction until your story tells it and you reveal Strega#Cosa vuole.',
        );
        expect(await ok("write", "Strega#Patto", "--secret", "--text", "Col diavolo.")).not.toContain("behind your screen");
        expect(await ok("write", "Bran#Cosa vuole", "--text", "Tornare.")).not.toContain("behind your screen");
    });
});

describe("the place and the scene for the dashboard (VIEW-6, D-310)", () => {
    it("gives where the character is as it knows it: the places around, what holds there, the party and whom it knows, never a stranger", async () => {
        await ok("write", "Guado", "--add", "environment=light: dim", "--add", "contains=[[Varro]]", "--add", "contains=[[Strega]]");
        let place = JSON.parse(await ok("view", "--json")).place;
        expect(place).toMatchObject({ name: "Guado", within: ["Valle"], around: [{ name: "light", value: "dim", place: "Guado" }], text: "Un villaggio sul fiume." });
        // Varro and the witch are there, but Kira knows neither: none of them shows, not even as someone.
        expect(place.here.map((person: { name: string; role: string; }) => `${person.name} ${person.role}`)).toEqual(["Kira pc", "Bran companion"]);
        await ok("write", "Kira", "--add", "knows=[[Varro]]");
        place = JSON.parse(await ok("view", "--json")).place;
        expect(place.here.map((person: { name: string; }) => person.name)).toEqual(["Kira", "Bran", "Varro"]);
    });

    it("in a wide place, as a town or a quarter, leaves out whom it knows somewhere in it, but not in an inn with its rooms nor in a scene there", async () => {
        const here = async (): Promise<string[]> => JSON.parse(await ok("view", "--json")).place.here.map((person: { name: string; }) => person.name);
        await ok("write", "Kira", "--add", "knows=[[Varro]]");
        await ok("write", "Guado", "--add", "contains=[[Varro]]", "--set", "kind=village");
        // A village with nothing in it is all in sight.
        expect(await here()).toEqual(["Kira", "Bran", "Varro"]);
        await ok("write", "Bottega", "--type", "place", "--in", "Guado");
        expect(await here()).toEqual(["Kira", "Bran"]);
        await ok("scene", "open", "--title", "In piazza", "--type", "social", "--place", "Guado", "--with", "Kira", "--with", "Varro");
        expect(await here()).toEqual(["Kira", "Bran", "Varro"]);
        await ok("scene", "close", "--summary", "Due parole.");
        expect(await here()).toEqual(["Kira", "Bran"]);
        await ok("write", "Guado", "--set", "kind=inn");
        expect(await here()).toEqual(["Kira", "Bran", "Varro"]);
        // With no kind written, a place is wide once it holds many.
        await ok("write", "Guado", "--unset", "kind");
        expect(await here()).toEqual(["Kira", "Bran", "Varro"]);
        await ok("write", "Stalla", "--type", "place", "--in", "Guado");
        await ok("write", "Pozzo", "--type", "place", "--in", "Guado");
        expect(await here()).toEqual(["Kira", "Bran"]);
    });

    it("VIEW-3: leaves out an entry of the environment that is only a link the character cannot read, and writes such a link among other words as its words", async () => {
        await ok("write", "Guado#Patto col barone", "--secret", "--text", "Il villaggio paga il barone.");
        await ok("write", "Guado#Incontri", "--text", "> [!secret]\n> Un orso nei lecci.");
        await ok(
            "write",
            "Guado",
            "--add",
            "environment=patto: [[Guado#Patto col barone]]",
            "--add",
            "environment=incontri: [[Guado#Incontri]]",
            "--add",
            "environment=voci: si parla di [[Guado#Patto col barone|un patto]]",
            "--add",
            "environment=fiume: [[Varro#Passato]]",
        );
        const around = async (): Promise<string[]> => JSON.parse(await ok("view", "--json")).place.around.map((entry: { name: string; value: string; }) => `${entry.name}: ${entry.value}`);
        expect(await around()).toEqual(["voci: si parla di un patto"]);
        await ok("reveal", "Varro", "Guado#Patto col barone", "--to", "Kira");
        // A secret without a name is never known (VIEW-3): the encounters stay out, until their section tells something more.
        expect(await around()).toEqual(["patto: [[Guado#Patto col barone]]", "voci: si parla di [[Guado#Patto col barone|un patto]]"]);
        // A section of someone not of the party, once revealed (D-657).
        await ok("reveal", "Varro#Passato", "--to", "Kira");
        expect(await around()).toEqual(["patto: [[Guado#Patto col barone]]", "voci: si parla di [[Guado#Patto col barone|un patto]]", "fiume: [[Varro#Passato]]"]);
        await ok("write", "Guado#Incontri", "--append", "--text", "Di notte, lupi.");
        expect(await around()).toContain("incontri: [[Guado#Incontri]]");
    });

    it("marks who attacks the party only when the master says so; who stops or leaves is calm again (D-415)", async () => {
        await ok("scene", "open", "--title", "Nel bosco", "--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Bran", "--creatures", "Lupo nero=2");

        const hostile = async (): Promise<string[]> => {
            const overview = JSON.parse(await ok("view", "--json"));
            return overview.openScene.fighters.filter((one: { hostile?: true; }) => one.hostile === true).map((one: { name: string; }) => one.name);
        };

        expect(await hostile()).toEqual([]);
        expect(await ok("scene", "hostile", "--who", "Lupo nero 1")).toBe(`Marked hostile: Lupo nero 1. Hostile now: Lupo nero 1. ${noMapText("Guado")}`);
        expect(await hostile()).toEqual(["creature 1"]);
        expect(await ok("scene", "calm", "--who", "lupo nero 1")).toBe("Calm: Lupo nero 1. No one is hostile now.");
        expect(await hostile()).toEqual([]);
        await ok("scene", "hostile", "--who", "Lupo nero 2");
        await ok("scene", "leave", "--who", "Lupo nero 2");
        expect(JSON.parse(await ok("view", "--json")).openScene.fighters.some((one: { hostile?: true; }) => one.hostile)).toBe(false);
        expect((await rpg("scene", "hostile", "--who", "Oste")).output).toContain("Oste is not in the scene.");
        await ok("scene", "close", "--summary", "I lupi fuggono.");
    });

    it("shows a fight that breaks out in a scene of another type, from the first hostile mark or order to the last (D-593)", async () => {
        await ok("scene", "open", "--title", "Al guado", "--type", "social", "--place", "Guado", "--with", "Kira", "--creatures", "Lupo nero=1");
        const scene = async (): Promise<{ type: string; fighters?: { name: string; hostile?: true; }[]; }> => JSON.parse(await ok("view", "--json")).openScene;
        expect((await scene()).fighters).toBeUndefined();
        expect(await ok("scene", "hostile", "--who", "Lupo nero 1")).toBe(`Marked hostile: Lupo nero 1. Hostile now: Lupo nero 1. ${noMapText("Guado")}`);
        expect((await scene()).fighters?.filter((one) => one.hostile === true).map((one) => one.name)).toEqual(["creature 1"]);
        await ok("scene", "calm", "--who", "Lupo nero 1");
        expect((await scene()).fighters).toBeUndefined();
        await ok("scene", "order", "--order", "Lupo nero 1", "--order", "Kira");
        expect((await scene()).fighters?.length).toBe(2);
        await ok("scene", "order");
        const after = await scene();
        expect([after.type, after.fighters]).toEqual(["social", undefined]);
    });

    it("numbers two strangers seen alike as copies are, and marks whose turn it is among the fighters", async () => {
        await ok("write", "Sgherro", "--type", "character", "--text", "Un sicario.");
        await ok("write", "Bravo", "--type", "character", "--text", "Un altro sicario.");
        await ok("scene", "open", "--title", "Agguato", "--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Sgherro", "--with", "Bravo", "--seen", "Sgherro=uomo incappucciato", "--seen", "Bravo=uomo incappucciato");
        await ok("scene", "order", "--order", "Sgherro", "--order", "Kira", "--order", "Bravo");
        await ok("scene", "next");
        await ok("scene", "next");
        const fighters = JSON.parse(await ok("view", "--json")).openScene.fighters as { name: string; acting?: true; }[];
        expect(fighters.map((one) => [one.name, one.acting === true])).toEqual([["uomo incappucciato 1", false], ["Kira", false], ["uomo incappucciato 2", true]]);
        expect(JSON.parse(await ok("view", "--json")).openScene.turn).toBe("uomo incappucciato 2");
    });

    it("marks who comes next as the engine does, after an order set again in the middle of a round (SCN-6, T-564)", async () => {
        await ok("write", "Sgherro", "--type", "character", "--text", "Un sicario.");
        await ok("write", "Bravo", "--type", "character", "--text", "Un altro sicario.");
        await ok("scene", "open", "--title", "Agguato", "--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Sgherro", "--with", "Bravo");
        await ok("scene", "order", "--order", "Kira", "--order", "Sgherro", "--order", "Bravo");
        await ok("scene", "next");
        // Kira acted; set again in Sgherro's turn with Kira last, Bravo comes next, not Kira, who is after Sgherro in the new order.
        const told = await ok("scene", "order", "--order", "Sgherro", "--order", "Kira", "--order", "Bravo");
        const fighters = JSON.parse(await ok("view", "--json")).openScene.fighters as { name: string; next?: true; }[];
        expect(fighters.filter((one) => one.next === true).map((one) => one.name)).toEqual(["Bravo"]);
        expect(told).toContain("now Sgherro (then Bravo)");
    });

    it("calls who the character does not know by what it sees of them, as the master said, until it learns their name (D-416)", async () => {
        await ok("write", "Brunilde", "--type", "character", "--text", "Una donna del bosco.");
        await ok(
            "scene",
            "open",
            "--title",
            "Nel bosco",
            "--type",
            "combat",
            "--place",
            "Guado",
            "--with",
            "Kira",
            "--with",
            "Brunilde",
            "--creatures",
            "Lupo nero=2",
            "--seen",
            "Lupo nero=lupo dagli occhi gialli",
            "--seen",
            "Brunilde=donna incappucciata",
        );
        const names = async (): Promise<string[]> => JSON.parse(await ok("view", "--json")).openScene.fighters.map((one: { name: string; }) => one.name);
        expect(await names()).toEqual(["Kira", "donna incappucciata", "lupo dagli occhi gialli 1", "lupo dagli occhi gialli 2"]);
        // Being in the scene does not make her known, not even once it closes.
        expect(JSON.stringify(JSON.parse(await ok("view", "--json")))).not.toContain("Brunilde");
        // A copy's own name gives words to it alone, as a master wrote it in the dashboard's playtest (VIEW-4).
        expect(await ok("scene", "add", "--seen", "Lupo nero 1=lupo grigio")).toBe("Seen: Lupo nero 1 as lupo grigio. The story calls them so, never by name, until the character learns it and you reveal them.");
        expect(await names()).toEqual(["Kira", "donna incappucciata", "lupo grigio", "lupo dagli occhi gialli 2"]);
        // Their rolls, in view, are named as the scene named them, and stay so once it closes (D-421).
        await ok("config", "master-rolls", "in view");
        await ok("roll", "1d20+3", "--who", "Lupo nero 1", "--check", "Morso");
        await ok("roll", "1d20", "--who", "Brunilde", "--check", "Furtività");
        const rollers = async (): Promise<string[]> => JSON.parse(await ok("view", "--json")).rolls.map((roll: { who?: string; }) => roll.who);
        expect((await rollers()).slice(-2)).toEqual(["lupo grigio", "donna incappucciata"]);
        await ok("scene", "close", "--summary", "La donna sparisce nel bosco.");
        expect((await rollers()).slice(-2)).toEqual(["lupo grigio", "donna incappucciata"]);
        expect(await ok("view", "--json")).not.toContain("Brunilde");
        expect(JSON.parse(await ok("view", "Brunilde", "--json")).kind).toBe("unknown");
        await ok("scene", "open", "--title", "Ancora nel bosco", "--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Brunilde", "--seen", "Brunilde=donna incappucciata");
        // Her name written in knows does not take her out of seen while the scene keeps her (D-568); reveal does.
        await ok("write", "Kira", "--add", "knows=[[Brunilde]]");
        expect((await names())[1]).toBe("donna incappucciata");
        await ok("reveal", "Brunilde");
        expect((await names())[1]).toBe("Brunilde");
        expect((await rpg("scene", "add", "--seen", "Oste=oste")).output).toContain("seen Oste: there is no character or creature of that name in the scene. In it: Kira, Brunilde.");
    });

    it("gives what is seen of a creature to the copies entering with it, those already in the scene keeping theirs, until reveal names them all (D-416)", async () => {
        await ok("scene", "open", "--title", "Sul ponte", "--type", "combat", "--place", "Guado", "--with", "Kira", "--creatures", "Lupo nero=2", "--seen", "Lupo nero=lupo grigio");
        await ok("scene", "add", "--creatures", "Lupo nero=1", "--seen", "Lupo nero=lupo nero come la pece");
        const scene = async (): Promise<{ fighters: { name: string; }[]; who: { name: string; count?: number; }[]; }> => JSON.parse(await ok("view", "--json")).openScene;
        expect((await scene()).fighters.map((one) => one.name)).toEqual(["Kira", "lupo grigio 1", "lupo grigio 2", "lupo nero come la pece"]);
        expect((await scene()).who.slice(1).map((one) => [one.name, one.count])).toEqual([["lupo grigio", 2], ["lupo nero come la pece", 1]]);
        await ok("config", "master-rolls", "in view");
        await ok("roll", "1d20", "--who", "Lupo nero 3", "--check", "Morso");
        expect(JSON.parse(await ok("view", "--json")).rolls.at(-1).who).toBe("lupo nero come la pece");
        // Two copies by the same words keep their numbers, to be told apart (VIEW-4).
        await ok("scene", "add", "--seen", "Lupo nero 1=lupo nero come la pece");
        expect((await scene()).fighters.map((one) => one.name)).toEqual(["Kira", "lupo nero come la pece 1", "lupo grigio 2", "lupo nero come la pece 3"]);
        await ok("reveal", "Lupo nero");
        expect((await scene()).fighters.map((one) => one.name)).toEqual(["Kira", "Lupo nero 1", "Lupo nero 2", "Lupo nero 3"]);
    });

    it("keeps one given only by what the character sees of them unknown in every scene after, until knows names them (D-416, VIEW-2)", async () => {
        await ok("scene", "open", "--title", "Uno", "--type", "social", "--place", "Guado", "--with", "Kira", "--with", "Varro", "--seen", "Varro=uomo incappucciato");
        expect(await ok("view")).toContain("Scene: Uno (social), at Guado, with Kira and uomo incappucciato");
        await ok("scene", "close", "--summary", "Un incappucciato passa.");
        await ok("scene", "open", "--title", "Due", "--type", "social", "--place", "Guado", "--with", "Kira", "--with", "Varro");
        expect(JSON.parse(await ok("view", "Varro", "--json")).kind).toBe("unknown");
        expect(await ok("scene", "add", "--seen", "Varro=uomo incappucciato")).toBe("Seen: Varro as uomo incappucciato. The story calls them so, never by name, until the character learns it and you reveal them.");
        expect((await rpg("scene", "add", "--seen", "Kira=una cacciatrice")).output).toBe(
            "seen Kira: Kira is of the party, whom the character knows by name. Give seen only for those it does not know, such as a stranger or a creature.",
        );
        await ok("scene", "close", "--summary", "Ancora lui.");
        expect(JSON.parse(await ok("view", "Varro", "--json")).kind).toBe("unknown");
        await ok("write", "Kira", "--add", "knows=[[Varro]]");
        expect(await ok("view", "Varro")).toContain("Il mugnaio.");
    });

    it("gives by what is seen one the party knows by name while the scene keeps them so, until it closes or reveal names them (D-568, VIEW-4, VIEW-6, REV-2)", async () => {
        await ok("write", "Kira", "--add", "knows=[[Varro]]", "--add", "knows=[[Lupo nero]]");
        await ok("write", "Guado", "--add", "contains=[[Varro]]");
        await ok("config", "master-rolls", "in view");
        await ok("roll", "1d6", "--who", "Varro", "--check", "Prima");
        const open = ["--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Varro", "--creatures", "Lupo nero=1", "--seen", "Varro=figura alta", "--seen", "Lupo nero=ombra"];
        await ok("scene", "open", "--title", "Agguato", ...open);
        await ok("roll", "1d20", "--who", "Varro", "--check", "Furtività");
        await ok("roll", "1d20", "--who", "Lupo nero 1", "--check", "Morso");
        const name = (one: { name: string; }): string => one.name;
        const during = JSON.parse(await ok("view", "--json"));
        expect(during.openScene.who.map(name)).toEqual(["Kira", "figura alta", "ombra"]);
        expect(during.openScene.fighters.map(name)).toEqual(["Kira", "figura alta", "ombra 1"]);
        expect(during.scene).toBe("Agguato (combat), at Guado, with Kira, figura alta and ombra 1");
        // At the place he is in the scene alone, as one the character does not know; a roll before the scene keeps his name, those in it what is seen.
        expect(during.place.here.map(name)).toEqual(["Kira", "Bran"]);
        expect(during.rolls.map((roll: { who?: string; stranger?: true; }) => [roll.who, roll.stranger === true])).toEqual([["Varro", false], ["figura alta", true], ["ombra 1", true]]);
        await ok("scene", "close", "--summary", "La figura sparisce.");
        const after = JSON.parse(await ok("view", "--json"));
        expect(after.rolls.map((roll: { who?: string; }) => roll.who)).toEqual(["Varro", "Varro", "Lupo nero 1"]);
        expect(after.place.here.map(name)).toEqual(["Kira", "Bran", "Varro"]);

        // reveal, for one already known, gives the name back while the scene is still open, and says so.
        await ok("scene", "open", "--title", "Ancora", ...open);
        expect(await ok("reveal", "Varro")).toBe("Already known: Kira: Varro. The open scene now gives Varro by name: the player sees it, no longer what the character saw.");
        expect(JSON.parse(await ok("view", "--json")).openScene.fighters.map(name)).toEqual(["Kira", "Varro", "ombra 1"]);
        expect(await ok("show", "Ancora")).toContain("named: Varro");
    });

    it("gives a fight's fighters in the order of the turns: the party's counter as numbers, a foe's in words, who does not act, who is down (D-314, D-516)", async () => {
        await ok("write", "Kira", "--set", "grit=0/12", "--set", "gender=female");
        await ok("scene", "open", "--title", "Nel bosco", "--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Bran", "--creatures", "Lupo nero=2");
        await ok("scene", "order", "--order", "Lupo nero 1", "--order", "Kira", "--order", "Lupo nero 2", "--order", "Bran");
        // The cutter's 7 grit, 1 left: half or less.
        await ok("change", "Lupo nero 1", "grit", "--by=-6");
        await ok("effect", "add", "Lupo nero 2", "Asleep");
        await ok("effect", "add", "Lupo nero 2", "Maledizione");
        // At the first cutter's turn: the blessing ends at its turn in the next round.
        await ok("effect", "add", "Bran", "Benedizione", "--for", "1 round");
        const overview = JSON.parse(await ok("view", "--json"));
        const fighters = overview.openScene.fighters;
        expect(fighters.map((fighter: { name: string; }) => fighter.name)).toEqual(["creature 1", "Kira", "creature 2", "Bran"]);
        expect(fighters[0]).toEqual({ name: "creature 1", role: "other", stranger: true, acting: true, health: "reeling", wound: "low", effects: [] });
        // Of a foe only the conditions anyone sees, by name; a stunned one does not act. The party's effects as their line gives them, with the end, at the turn
        // of a creature the character does not know by its number (VIEW-4).
        expect(fighters[2]).toMatchObject({ health: "steady", effects: [{ name: "Asleep", text: "Asleep" }], inactive: true });
        expect(fighters[3].effects).toEqual([{ name: "Benedizione", end: { round: 2, turn: "creature 1" }, text: "Benedizione until round 2, creature 1" }]);
        expect(overview.party[1].effects).toEqual(fighters[3].effects);
        // At the down point, with no counters for the panel: the system's widget on her draws them (D-514).
        expect(fighters[1]).toMatchObject({ role: "pc", health: "0/12", down: true });
        // The same in the band of her sheet (D-310 (7)); none for Bran, who has no hit points at 0.
        expect(overview.party[0].down).toBe(true);
        expect(overview.party[1].down).toBeUndefined();
        // Her gender, as her page says it, for what a system draws of her; none for Bran, whose page does not say.
        expect([overview.party[0].gender, overview.party[1].gender]).toEqual(["female", undefined]);
        // Nowhere the copies' names, of a creature the character does not know: in the diary the end is at a creature's turn.
        expect(JSON.stringify(overview)).not.toContain("Lupo nero");
        expect(overview.diary).toContain("Bran: Benedizione until round 2, a creature");

        // The system's four words at equal shares of the 7 grit: more than half shaken, half or less reeling, 0 down (D-465).
        const heard = async (): Promise<unknown> => {
            const { health, wound } = JSON.parse(await ok("view", "--json")).openScene.fighters[2];
            return { health, wound };
        };

        await ok("change", "Lupo nero 2", "grit", "--by=-2");
        expect(await heard()).toEqual({ health: "shaken" });
        await ok("change", "Lupo nero 2", "grit", "--by=-2");
        expect(await heard()).toEqual({ health: "reeling", wound: "low" });
        await ok("change", "Lupo nero 2", "grit", "--to=0");
        expect(await heard()).toEqual({ health: "down", wound: "down" });
    });

    it("hears a kind the system picks by a formula in its own words, with its own down mark, a foe and one of the party alike (combat in-words-for, VIEW-6)", async () => {
        await ok("write", "Golem", "--type", "creature", "--set", "creature=[[Reed Cutter]]", "--set", "category=Construct");
        await ok("write", "Kira", "--set", "category=Construct");
        await ok("scene", "open", "--title", "Officina", "--type", "combat", "--place", "Guado", "--with", "Kira", "--creatures", "Golem=1", "--creatures", "Lupo nero=1");
        await ok("scene", "order", "--order", "Kira", "--order", "Golem 1", "--order", "Lupo nero 1");
        const fighter = async (at: number): Promise<Record<string, unknown>> => JSON.parse(await ok("view", "--json")).openScene.fighters[at];
        // Three words at the 7 grit: more than 0 sparking; the wolf in the system's own.
        await ok("change", "Golem 1", "grit", "--by=-1");
        expect(await fighter(1)).toMatchObject({ health: "sparking" });
        expect((await fighter(1)).downMark).toBeUndefined();
        await ok("change", "Golem 1", "grit", "--to=0");
        await ok("change", "Lupo nero 1", "grit", "--to=0");
        expect(await fighter(1)).toMatchObject({ health: "broken", wound: "down", downMark: { word: "broken", icon: "M4 12h16" } });
        const wolf = await fighter(2);
        expect(wolf).toMatchObject({ health: "down", wound: "down" });
        expect(wolf.downMark).toBeUndefined();
        // Kira at her down point: numbers in the order, her kind's word on her bar and her down mark.
        await ok("write", "Kira", "--set", "grit=0/12");
        const overview = JSON.parse(await ok("view", "--json"));
        expect(overview.openScene.fighters[0]).toMatchObject({ health: "0/12", down: true, downMark: { word: "broken", icon: "M4 12h16" } });
        expect(overview.openScene.who.find((one: { name: string; }) => one.name === "Kira")).toMatchObject({ down: true, downMark: { word: "broken" } });
        const grit = overview.party[0].counters.find((value: { field: string; }) => value.field === "grit");
        expect(grit.state).toEqual({ word: "broken", wound: "down" });
    });

    it("gives the state of each one at the place, in the scene and on the map: the party's effects, of the others the conditions anyone sees; none for someone (D-419)", async () => {
        await ok("write", "Radura", "--type", "place", "--text", "```map\n#######\n#.....#\n#.....#\n#######\n```");

        for (const [who, square] of [["Kira", "B2"], ["Bran", "C2"], ["Varro", "D2"], ["Strega", "E2"]]) {
            await ok("move", who, "--to", "Radura", "--at", square);
        }

        // The witch, seen once only as an old woman, stays unknown: in a scene where the master gives no words, she is someone (D-416).
        await ok("scene", "open", "--title", "Prima", "--type", "social", "--place", "Radura", "--with", "Kira", "--with", "Strega", "--seen", "Strega=vecchia");
        await ok("scene", "close", "--summary", "Una vecchia passa.");
        await ok("write", "Kira", "--set", "grit=0/12");
        const args = ["--with", "Kira", "--with", "Bran", "--with", "Varro", "--with", "Strega", "--creatures", "Lupo nero=1", "--creatures", "Reed Cutter=2", "--seen", "Varro=uomo incappucciato"];
        await ok("scene", "open", "--title", "Radura", "--type", "combat", "--place", "Radura", ...args);
        await ok("move", "Lupo nero 1", "--at", "B3");
        await ok("move", "Reed Cutter 1", "--at", "C3");
        await ok("move", "Reed Cutter 2", "--at", "D3");
        await ok("effect", "add", "Bran", "Pinned");
        await ok("effect", "add", "Bran", "Benedizione");
        await ok("effect", "add", "Varro", "Asleep");
        await ok("effect", "add", "Varro", "Maledizione");
        await ok("effect", "add", "Strega", "Pinned");
        await ok("change", "Lupo nero 1", "grit", "--to=0");
        await ok("effect", "add", "Lupo nero 1", "pinned");
        await ok("effect", "add", "Reed Cutter 1", "Pinned");
        // Each condition with its drawing, as the 5e gives one (condition-icons).
        const drawn = expect.any(String) as unknown as string;
        const prone = { name: "Pinned", text: "Pinned", condition: true, icon: drawn };
        const bran = { effects: [prone, { name: "Benedizione", text: "Benedizione" }] };
        const varro = { effects: [{ name: "Asleep", text: "Asleep", condition: true, icon: drawn }], inactive: true };
        const state = ({ effects, inactive, down, dead }: Record<string, unknown>): Record<string, unknown> => JSON.parse(JSON.stringify({ effects, inactive, down, dead }));
        const states = (people: Record<string, unknown>[]): Record<string, unknown> => Object.fromEntries(people.map((one) => [one.name, state(one)]));
        let overview = JSON.parse(await ok("view", "--json"));
        // Kira at 0; Bran's blessing too, which is no condition; the hooded man by the conditions anyone sees, one keeping him from acting; the witch nothing.
        expect(states(overview.place.here)).toEqual({ Kira: { down: true }, Bran: bran });
        const atZero = { effects: [{ name: "pinned", text: "pinned", condition: true, icon: drawn }], down: true };
        // A kind of one copy shows its copy's state, the name as written; a kind of two none, each its own on the map.
        expect(states(overview.openScene.who)).toEqual({ Kira: { down: true }, Bran: bran, "uomo incappucciato": varro, someone: {}, "creature A": atZero, "creature B": {} });
        expect(states(overview.place.map.at)).toEqual({ Kira: { down: true }, Bran: bran, "uomo incappucciato": varro, someone: {}, "creature A1": atZero, "creature B1": { effects: [prone] }, "creature B2": {} });
        // The same marks in Combat.
        expect(overview.openScene.fighters.find((one: { name: string; }) => one.name === "Bran").effects).toEqual(bran.effects);
        // The master names him (D-568).
        await ok("reveal", "Varro");
        await ok("write", "Bran", "--set", "status=dead");
        overview = JSON.parse(await ok("view", "--json"));
        expect(states(overview.place.here)).toEqual({ Kira: { down: true }, Varro: varro });
        expect(states(overview.openScene.who)).toMatchObject({ Bran: { ...bran, dead: true }, Varro: varro });
    });

    it("knows a condition named in the campaign's language by the system's words, its drawing and whether it keeps from acting (D-419, D-516)", async () => {
        // Bloccato is the fake's Pinned in Italian, A terra its Down; the campaign's own drawing of a name of its language comes before the system's.
        await ok("effect", "add", "Bran", "Bloccato");
        await ok("effect", "add", "Kira", "A terra");
        await ok("config", "condition-icons", "A terra: M1 1h22");
        const here = JSON.parse(await ok("view", "--json")).place.here as { name: string; effects?: unknown[]; inactive?: true; }[];
        expect(here.find((one) => one.name === "Bran")?.effects).toEqual([{ name: "Bloccato", text: "Bloccato", condition: true, icon: "M5 5l14 14 M19 5 5 19" }]);
        expect(here.find((one) => one.name === "Kira")).toMatchObject({ effects: [{ name: "A terra", condition: true, icon: "M1 1h22" }], inactive: true });
    });

    it("gives someone of the party at the down point, outside a fight too; never the dead (D-310 (7), D-516)", async () => {
        await ok("write", "Bran", "--set", "grit=0/9", "--set", "fading=2");
        // Its widget on him draws what he marked (D-514).
        expect(JSON.parse(await ok("view", "--json")).party[1].down).toBe(true);
        await ok("change", "Bran", "grit", "--to=1");
        expect(JSON.parse(await ok("view", "--json")).party[1].down).toBeUndefined();
        await ok("change", "Bran", "grit", "--to=0");
        await ok("write", "Bran", "--set", "status=dead");
        expect(JSON.parse(await ok("view", "--json")).party[1]).toMatchObject({ dead: true });
        expect(JSON.parse(await ok("view", "--json")).party[1].down).toBeUndefined();
    });

    it("gives the open scene as data: whom it meets there by name (VIEW-2), the copies counted, the turns as the character knows them", async () => {
        await ok("scene", "open", "--title", "Nel bosco", "--type", "combat", "--place", "Guado", "--with", "Kira", "--with", "Strega", "--creatures", "Lupo nero=2");
        await ok("scene", "order", "--order", "Kira", "--order", "Lupo nero 1", "--order", "Strega");
        const scene = JSON.parse(await ok("view", "--json")).openScene;
        expect(scene).toMatchObject({ title: "Nel bosco", type: "combat", place: "Guado", order: ["Kira", "creature 1", "Strega"], turn: "Kira", round: 1 });
        // The witch, met in the scene, is known by name (VIEW-2); the copies of a creature Kira was never told of are counted, never named (D-254).
        expect(scene.who).toEqual([
            expect.objectContaining({ name: "Kira", role: "pc" }),
            { name: "Strega", role: "other" },
            { name: "creature", role: "other", stranger: true, count: 2 },
        ]);
        expect(JSON.stringify(scene)).not.toContain("Lupo nero");
    });
});

describe("a counter in a fight heard in words (combat in-words, in-words-below)", () => {
    const words = ["unhurt", "hurt", "badly hurt", "down"];

    it.each([
        [40, false, "unhurt"],
        [21, false, "hurt"],
        [20, false, "badly hurt"],
        [20, true, "hurt"],
        [19, true, "badly hurt"],
        [1, true, "badly hurt"],
        [0, true, "down"],
    ])("at %i of 40, below %s, is %s", (value, below, word) => {
        expect(healthInWords(words, value, 40, below).word).toBe(word);
    });

    it("keeps the odd most's half below its mark: 20 of 41 is less than half", () => {
        expect(healthInWords(words, 21, 41, true).word).toBe("hurt");
        expect(healthInWords(words, 20, 41, true).word).toBe("badly hurt");
    });
});
