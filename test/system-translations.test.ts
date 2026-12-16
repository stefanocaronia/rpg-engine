// A game system's text in the campaign's language (D-542): the pages and the rules a system translates, read in their place where the campaign plays in that
// language; their fields, and the names they are found by, stay the system's.
import { cpSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { makeTempFolder, testContext, testSystemFolders } from "./support.ts";

let folder: string;
let context: Context;
let systems: string;

beforeEach(() => {
    systems = makeTempFolder();
    cpSync(join(testSystemFolders[1], "fake"), join(systems, "fake"), { recursive: true });
    translate(systems, "world/topics/Scout.md", "---\nname: Esploratore\n---\n\n**L'esploratore** cammina avanti e torna a dire cosa c'è.\n");
    translate(systems, "world/creatures/Bog Hound.md", "---\nname: Segugio di palude\n---\n\nUn lungo cane delle paludi, grigio come le canne.\n\n## Morso\n\nDue dadi e tre, a chi gli sta accanto.\n");
    writeFileSync(join(systems, "fake", "rules", "Endings.md"), "# Endings\n\n## Last Breath\n\nOne roll more, then the dark.\n\n## Sudden End\n\nA blow twice the grit ends it.\n");
    translate(systems, "rules/Endings.md", "# Finali\n\n## Ultimo respiro\n\nUn tiro ancora, poi il buio.\n\n## Fine improvvisa\n\nUn colpo pari al doppio della tempra la chiude.\n");
    // A chapter whose translation adds a section: only its title still finds it.
    writeFileSync(join(systems, "fake", "rules", "Growing.md"), "# Growing\n\nOne grows by deeds.\n\n## Renown\n\nRenown counts the deeds.\n");
    translate(systems, "rules/Growing.md", "# Crescere\n\nSi cresce con le imprese.\n\n## Fama\n\nLa fama conta le imprese.\n\n## Esempio\n\nTre imprese, un livello.\n");
    translate(systems, "rules/Basics.md", "# Basi\n\n## Cadere\n\nA 0 di tempra si cade.\n\n## Bloccato\n\nChi è bloccato non può muoversi finché non si libera.\n");
    folder = makeTempFolder();
    context = { ...testContext(folder), systemFolders: [systems, ...testSystemFolders] };
});

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

function translate(systems: string, path: string, text: string): void
{
    const file = join(systems, "fake", "translations", "it", path);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, text);
}

describe("a system's text in the campaign's language (D-542)", () => {
    it("shows a page's text and its name in the campaign's language, keeping its fields and the name it is found by", async () => {
        await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        const shown = await ok("show", "Scout");
        expect(shown).toContain("Named in the campaign's language: Esploratore.");
        expect(shown).toContain("**L'esploratore** cammina avanti");
        expect(shown).not.toContain("walks ahead");
        expect(shown).toContain("stamina-die: d4");
        expect(await ok("find", "Scout")).toContain("Scout «Esploratore» (topic, system fake)");
        // A page the system has not translated stays as it is.
        expect(await ok("show", "Warden")).not.toContain("Named in the campaign's language");
    });

    it("gives the player a companion's text from its creature in the campaign's language, and the creature's name there for the dashboard", async () => {
        await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
        await ok("write", "Fumo", "--type", "character", "--set", "role=companion", "--set", "creature=[[Bog Hound]]");
        const seen = await ok("view", "Fumo");
        expect(seen).toContain("Un lungo cane delle paludi");
        expect(seen).toContain("Due dadi e tre, a chi gli sta accanto.");
        expect(seen).not.toContain("hunts in pairs");
        const words = (JSON.parse(await ok("view", "--json")) as { words: { words: Record<string, string>; }; }).words.words;
        expect(words["Bog Hound"]).toBe("Segugio di palude");
    });

    it("gives the player what a creature inherits in the campaign's language, though the creature writes a section of the same name itself (T-331)", async () => {
        writeFileSync(join(systems, "fake", "world", "creatures", "Fen Beast.md"), "A beast of the fens.\n\n## Traits\n\n### Thick Hide\n\nBlows glance off it.\n");
        translate(systems, "world/creatures/Fen Beast.md", "---\nname: Bestia di palude\n---\n\nUna bestia delle paludi.\n\n## Tratti\n\n### Pelle spessa\n\nI colpi le scivolano addosso.\n");
        writeFileSync(join(systems, "fake", "world", "creatures", "Old Fen Beast.md"), '---\ncreature: "[[Fen Beast]]"\n---\n\nAn old one.\n\n## Traits\n\n### Slow\n\nIt moves last.\n');
        await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
        await ok("write", "Fumo", "--type", "character", "--set", "role=companion", "--set", "creature=[[Old Fen Beast]]");
        const seen = await ok("view", "Fumo");
        expect(seen).toContain("I colpi le scivolano addosso.");
        expect(seen).not.toContain("Blows glance off it.");
    });

    it("lists a creature the campaign changed that the character does not know by its name and its name in the campaign's language alone (SYS-11)", async () => {
        await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
        await ok("write", "Bog Hound", "--layer", "--set", "grit=12/12", "--text", "Un cane più grosso.");
        const shown = JSON.parse(await ok("view", "--json")) as { layers: unknown[]; };
        expect(shown.layers).toEqual([{ name: "Bog Hound", title: "Segugio di palude", fields: [], sections: [] }]);
        // Once a companion derives from it, the player reads it, with what the system gave.
        await ok("write", "Fumo", "--type", "character", "--set", "role=companion", "--set", "creature=[[Bog Hound]]");
        const known = JSON.parse(await ok("view", "--json")) as { layers: unknown[]; };
        expect(known.layers).toEqual([{ name: "Bog Hound", title: "Segugio di palude", type: "creature", fields: [{ field: "grit", system: "9/9", campaign: "12/12" }], sections: [], introduction: true }]);
    });

    it("reads the rules in the campaign's language, found by the system's words or the campaign's, and the condition's rule by its word there", async () => {
        await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        expect(await ok("rules", "cadere")).toContain("A 0 di tempra si cade.");
        const falling = await ok("rules", "Falling");
        expect(falling).toContain("A 0 di tempra si cade.");
        expect(falling).not.toContain("At 0 grit one falls.");
        // A chapter translated section by section is found by the system's own titles too, as its outputs name them.
        expect(await ok("rules", "Sudden End")).toContain("Un colpo pari al doppio della tempra la chiude.");
        expect(await ok("rules", "Endings › Last Breath")).toContain("Un tiro ancora, poi il buio.");
        expect(await ok("rules", "Growing")).toContain("Si cresce con le imprese.");
        // No note that the rules are in English.
        expect(await ok("rules")).not.toContain(", in English");
        await ok("write", "Ettore", "--type", "character", "--set", "role=pc");
        expect(await ok("effect", "add", "Ettore", "Pinned")).toContain("Chi è bloccato non può muoversi");
        // A precedent written by the rule's English name goes with it in the campaign's language too.
        await ok("config", "precedents", "--add", "Pinned: one pinned may still shout");
        expect(await ok("rules", "bloccato")).toContain("Pinned: one pinned may still shout");
    });

    it("finds a translated section by its English title though the translation orders it otherwise among its siblings, and by order the rest (D-542)", async () => {
        const wordsFile = join(systems, "fake", "words", "it.yaml");
        writeFileSync(wordsFile, readFileSync(wordsFile, "utf8").replace(/^words:\r?\n/m, "words:\n  Stealth: Furtività\n  Sleight of Hand: Rapidità di mano\n  Tumbling: Acrobazia\n"));
        writeFileSync(
            join(systems, "fake", "rules", "Skills.md"),
            "# Skills\n\n## Deftness\n\nWhat hands do.\n\n### Sleight of Hand\n\nA coin is gone.\n\n### Stealth\n\nNo one hears.\n\n### Tumbling\n\nOne rolls away.\n\n## Lore\n\nWhat one knows.\n\n## Wounds\n\n### Bruises\n\nThey ache.\n\n### Burns\n\nThey sting.\n\n### Cuts\n\nThey bleed.\n\n## Arms\n\n### Axe\n\nIt cleaves.\n\n### Bow\n\nIt shoots.\n\n### Club\n\nIt thumps.\n\n### Dagger\n\nIt pricks.\n\n### Spear\n\nIt thrusts.\n\n### Mending\n\nArms are mended at a forge.\n",
        );
        // The skills sorted by their Italian names; the wounds and the arms too, which no word names; Tumbling named otherwise than its word.
        translate(
            systems,
            "rules/Skills.md",
            "# Abilità\n\n## Destrezza\n\nCiò che fanno le mani.\n\n### Furtività\n\nNessuno sente.\n\n### Rapidità di mano\n\nUna moneta sparisce.\n\n### Capriole\n\nCi si rotola via.\n\n## Sapere\n\nCiò che si sa.\n\n## Ferite\n\n### Bruciature\n\nBruciano.\n\n### Contusioni\n\nFanno male.\n\n### Tagli\n\nSanguinano.\n\n## Armi\n\n### Arco\n\nScocca.\n\n### Ascia\n\nFende.\n\n### Clava\n\nPercuote.\n\n### Lancia\n\nAffonda.\n\n### Pugnale\n\nPunge.\n\n### Riparare\n\nLe armi si riparano alla forgia.\n",
        );
        await ok("init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        expect(await ok("rules", "Skills › Deftness › Stealth")).toMatch(/^Nessuno sente\./m);
        expect(await ok("rules", "Skills › Deftness › Sleight of Hand")).toMatch(/^Una moneta sparisce\./m);
        expect(await ok("rules", "Skills › Lore")).toContain("Ciò che si sa.");
        expect(await ok("rules", "Skills › Deftness")).toContain("Ciò che fanno le mani.");
        // A section its word names otherwise, and a list sorted by name in both languages, are found only by their words.
        expect(await ok("rules", "Skills › Deftness › Tumbling")).not.toContain("Ci si rotola via.");
        expect(await ok("rules", "Skills › Wounds › Bruises")).not.toContain("Bruciano.");
        // So too a list sorted by name in both languages but for a heading after it, as a table's rows and the rule that follows them.
        expect(await ok("rules", "Skills › Arms › Axe")).not.toContain("Scocca.");
    });

    it("keeps the system's own text for a campaign in another language", async () => {
        await ok("init", "--name", "Darkford", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        expect(await ok("show", "Scout")).toContain("walks ahead");
        expect(await ok("rules", "Falling")).toContain("At 0 grit one falls.");
    });
});
