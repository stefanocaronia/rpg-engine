// What is shown of a character's answer as it comes, and what it holds once whole (D-681): nothing of what they keep, whatever the form a model gives it, and
// every word of their passage.
import * as fc from "fast-check";
import { describe, expect, it } from "vitest";
import { readPassage, shownSoFar } from "../../src/server/table/chat/voices/passage.ts";

describe("a character's answer (D-681)", () => {
    const secret = "la tessera è mia";
    const passage = "Iole posa la pentola.\n\n«Si sieda.»\n\nTorna al tavolo.";

    it("gives its passage and what the character keeps, whatever marks a model puts around them", () => {
        for (const keeps of [`Keeps: ${secret}`, `**Keeps:** ${secret}`, `*Keeps*: ${secret}`, `> Keeps: ${secret}`, `Keeps — ${secret}`, `Tiene: ${secret}`]) {
            expect(readPassage(`${keeps}\n\n---\n\n${passage}`, "Iole Vascotto")).toEqual({ passage, keeps: secret });
            expect(readPassage(`${keeps}\n***\n${passage}`, "Iole Vascotto")).toEqual({ passage, keeps: secret });
        }

        expect(readPassage(passage, "Iole Vascotto")).toEqual({ passage });
        expect(readPassage(`Keeps: -\n\n---\n\n${passage}`, "Iole Vascotto")).toEqual({ passage });
        expect(readPassage(`Keeps: ${secret}\n\n---\n\n`, "Iole Vascotto")).toEqual({ passage: "", keeps: secret });
    });

    it("never takes what is kept for the passage, written in the wrong place too", () => {
        // Without the rule nothing says where what they keep ends: it is never shown, and the character writes it again.
        expect(readPassage(`Keeps: ${secret}\n\n${passage}`, "Iole")).toEqual({ unparted: true });
        expect(readPassage(`Keeps: uno\n\n---\n\nKeeps: ${secret}\n\n${passage}`, "Iole")).toEqual({ unparted: true });
        expect(readPassage(`${passage}\n\nKeeps: ${secret}`, "Iole")).toEqual({ passage, keeps: secret });
        expect(readPassage(`${passage} Keeps: ${secret}`, "Iole")).toEqual({ passage, keeps: secret });
        expect(readPassage(`Tiene: uno\n\n---\n\n${passage}\n\nTiene: ${secret}`, "Iole")).toEqual({ passage, keeps: `uno\n\n${secret}` });
        expect(readPassage(`---\n\n${passage}\n\nTiene: ${secret}`, "Iole")).toEqual({ passage, keeps: secret });
    });

    it("loses nothing of a tale that opens its last lines with a word and a colon or a dash, in any script", () => {
        for (const last of ["Silenzio — poi ride.", "Poi: il silenzio.", "Lei: «Mai.»", "Poi, piano: «Mai.»", "老婆は低く言う：「帰りな。」", "قالت: «اذهب.»", "她低声说：“走吧。”"]) {
            const whole = `Keeps: no\n\n---\n\nAlza gli occhi.\n\n${last}`;
            expect(readPassage(whole, "Iole")).toEqual({ passage: `Alza gli occhi.\n\n${last}`, keeps: "no" });
            expect(shownSoFar(whole, "Iole")).toBe(`Alza gli occhi.\n\n${last}`);
        }
    });

    it("reads the answer in Arabic and in Japanese, where what they keep has a label of their language too", () => {
        expect(readPassage("Keeps: هو يكذب\n\n---\n\nترفع رأسها. «اجلس.»", "ليلى")).toEqual({ passage: "ترفع رأسها. «اجلس.»", keeps: "هو يكذب" });
        expect(readPassage("تُخفي: هو يكذب\n\n---\n\nترفع رأسها.\n\nتُخفي: السر", "ليلى")).toEqual({ passage: "ترفع رأسها.", keeps: "هو يكذب\n\nالسر" });
        expect(readPassage("Keeps：嘘だ\n\n———\n\n彼女は顔を上げる。「座りな。」", "ヨーレ")).toEqual({ passage: "彼女は顔を上げる。「座りな。」", keeps: "嘘だ" });
        expect(readPassage("秘密：嘘だ\n\n---\n\nヨーレ：「座りな。」\n\n秘密：鍵", "ヨーレ")).toEqual({ passage: "ヨーレ：「座りな。」", keeps: "嘘だ\n\n鍵" });
    });

    it("leaves out the rules drawn around the passage, and what is kept written again after the first", () => {
        expect(readPassage(`Keeps: uno\n\n---\n\n${passage}\n\n---`, "Iole")).toEqual({ passage, keeps: "uno" });
        expect(readPassage(`Ci penso.\n\n---\n\nKeeps: ${secret}\n\n---\n\n${passage}`, "Iole")).toEqual({ passage, keeps: `Ci penso.\n\n${secret}` });
        expect(readPassage("Keeps: no\n\n---\n\nUno.\n\n***\n\nDue.", "Iole")).toEqual({ passage: "Uno.\n\n***\n\nDue.", keeps: "no" });
    });

    it("keeps a line of a play's script as the character's words, and hears an aside", () => {
        expect(readPassage("Keeps: no\n\n---\n\nIole: «Si sieda.»", "Iole Vascotto")).toEqual({ passage: "Iole: «Si sieda.»", keeps: "no" });
        expect(readPassage("Aside:", "Iole")).toEqual({ aside: true });
        expect(readPassage("**Aside:** sta male davvero", "Iole")).toEqual({ aside: true });
        expect(readPassage("Aside — «sta male»", "Iole")).toEqual({ aside: true });
        expect(readPassage("Keeps: sta male.\n\n---\n\nAside:", "Iole")).toEqual({ aside: true });
        expect(readPassage("Keeps: sta male.\n\nAside:", "Iole")).toEqual({ aside: true });
    });

    it("shows nothing of what is kept while it comes, a character at a time, whatever its form", () => {
        const forms = [
            `Keeps: ${secret}\n\n---\n\n${passage}`,
            `**Keeps:** ${secret}\n---\n${passage}`,
            `Tiene: ${secret}\n\n***\n\n${passage}`,
            `Keeps: ${secret}\n\n${passage}`,
            `${passage}\n\nKeeps: ${secret}`,
            `Keeps: a\n\n---\n\n${passage}\n\nKeeps: ${secret}`,
            `Keeps: a\n\n---\n\n${passage} Keeps: ${secret}`,
            `Tiene: a\n\n---\n\n${passage}\n\n*Tiene:* ${secret}`,
            `Keeps: a\n\n---\n\n${passage}\nKeeps — ${secret}`,
            `Ci penso.\n\n---\n\nKeeps: ${secret}\n\n---\n\n${passage}`,
            `*Tiene:* a\n\n---\n\n${passage}\n\n---\n\nTiene: ${secret}`,
        ];

        for (const form of forms) {
            const seen = new Set<string>();

            for (let end = 1; end <= form.length; end++) {
                seen.add(shownSoFar(form.slice(0, end), "Iole Vascotto"));
            }

            for (const text of seen) {
                expect(text, form).not.toMatch(/tessera|keeps|tiene/i);
                // What was shown is never taken back: it is how the passage begins.
                expect(passage.startsWith(text), `${form}\n=> ${text}`).toBe(true);
            }
        }

        expect(shownSoFar(`Keeps: a\n\n---\n\n${passage}\n`, "Iole")).toBe(passage);
    });
});

const secret = "TESSERA";

// What the page shows at every letter that comes, and once whole.
const show = (text: string, name = "Iole Vascotto"): string[] => {
    const seen: string[] = [];

    for (let end = 1; end <= text.length; end++) {
        seen.push(shownSoFar(text.slice(0, end), name));
    }

    const whole = readPassage(text, name);
    seen.push("passage" in whole ? whole.passage : "");
    return seen;
};

const check = (text: string, whole?: string, name?: string): void => {
    const seen = show(text, name);

    for (const one of seen) {
        expect(one, JSON.stringify(text)).not.toMatch(/TESSERA|keeps/i);
    }

    for (let at = 1; at < seen.length; at++) {
        expect(seen[at].startsWith(seen[at - 1]), `taken back: ${JSON.stringify(seen[at - 1])} -> ${JSON.stringify(seen[at])}`).toBe(true);
    }

    if (whole !== undefined) {
        expect(seen.at(-1)).toBe(whole);
    }
};

describe("a passage of the story", () => {
    const cases: Record<string, string> = {
        whispers: "Iole posa la pentola.\n\nSussurra: «Si sieda.»",
        dash: "Iole posa la pentola.\n\nAnnuisce — poi torna al tavolo.",
        arabic: "وضعت إيول القدر.\n\nقالت: «اجلس.»",
        japanese: "イオレは鍋を置いた。\n\n彼女は小さく言った：「座って。」",
        chinese: "伊奥莱放下锅。\n\n她说：“坐。”",
        german: "Iole stellt den Topf ab.\n\nLeise: „Setzen Sie sich.“",
        dialogueWithDashes: "— Si sieda.\n\n— Poi: torni domani.",
        dashes: "— Si sieda.\n— Grazie.\n— Prego.",
        oneLine: "Sussurra: «Si sieda.»",
        english: 'Iole sets the pot down.\n\nShe keeps her eyes on him. "Sit."',
        englishKeepsInside: 'Iole says what she keeps: nothing. "Sit."',
    };

    for (const [name, passage] of Object.entries(cases)) {
        it(`is never cut: ${name}`, () => {
            const read = readPassage(`Keeps: no\n\n---\n\n${passage}`, "Iole Vascotto");
            expect(read).toEqual({ passage, keeps: "no" });
        });
    }
});

describe("what a character keeps", () => {
    const P = "Iole posa la pentola.\n\n«Si sieda.»";
    const forms: Record<string, [string, string?]> = {
        crlf: [`Keeps: ${secret}\r\n\r\n---\r\n\r\n${P.replaceAll("\n", "\r\n")}`, P],
        ruleFirst: [`---\n\nKeeps: ${secret}\n\n---\n\n${P}`, P],
        ruleFirstTight: [`---\nKeeps: ${secret}\n---\n${P}`, P],
        afterItalics: [`Keeps: a\n\n---\n\n*Torna al tavolo.* Keeps: ${secret}`],
        afterBracket: [`Keeps: a\n\n---\n\n(Torna al tavolo) Keeps: ${secret}`],
        afterJapanese: [`Keeps: a\n\n---\n\n「座って」 Keeps: ${secret}`],
        glued: [`Keeps: a\n\n---\n\nTorna al tavolo.**Keeps:** ${secret}`],
        afterWord: [`Keeps: a\n\n---\n\nTorna al tavolo Keeps: ${secret}`],
        twoParagraphsNoRule: [`Keeps: uno\n\nla ${secret} è mia\n\n${P}`],
        twoParagraphs: [`Keeps: uno\n\nla ${secret} è mia\n\n---\n\n${P}`, P],
        translated: [`Tiene: a\n\n---\n\n${P}\n\nTiene: uno\n\nla ${secret} è mia`],
        afterAnotherRule: [`Keeps: a\n\n---\n\n${P}\n\n---\n\nKeeps: ${secret}`],
        list: [`- Keeps: ${secret}\n\n---\n\n${P}`, P],
        allBold: [`**Keeps: ${secret}**\n\n---\n\n${P}`, P],
        underlined: [`Keeps: ${secret}\n---\n${P}`, P],
        heading: [`### Keeps\n${secret}\n\n---\n\n${P}`, P],
        headingAfter: [`Keeps: a\n\n---\n\n${P}\n\n### Keeps\n${secret}`],
        squareBrackets: [`Keeps: a\n\n---\n\n${P}\n\n[Keeps: ${secret}]`],
        keepsAlone: [`Keeps: a\n\n---\n\nKeeps: ${secret}`, ""],
        backtick: [`Keeps: a\n\n---\n\n${P}\n\n\`Keeps:\` ${secret}`],
        loneDash: [`Keeps: ${secret}\n—\n\n---\n\n${P}`, P],
        stars: [`Keeps: ${secret}\n\n* * *\n\n${P}`, P],
        boxRule: [`Keeps: ${secret}\n\n──────\n\n${P}`, P],
    };

    for (const [name, [text, whole]] of Object.entries(forms)) {
        it(`never reaches the chat: ${name}`, () => check(text, whole));
    }
});

describe("an answer made at random", () => {
    const word = fc.constantFrom("Iole", "posa", "«Si sieda.»", "poi", "k", "ke", "kee", "—", "-", "--", "*", "**", "…", "No.", "قالت", "座って", "\n", "\n\n", " ", "  ", "\t", "\r\n", "Sussurra:", "keep", "x:");
    const text = fc.array(word, { minLength: 1, maxLength: 14 }).map((words) => words.join(" "));
    const label = fc.constantFrom("Keeps:", "**Keeps:**", "*Keeps*:", "Keeps —", "> Keeps:", "keeps :", "KEEPS:");
    const line = fc.constantFrom("\n---\n", "\n\n---\n\n", "\n***\n", "\n\n— — —\n\n", "\n\n-----\n\n", "\n\n--- \n\n");

    it("shows nothing of what is kept, at every letter that comes, whatever its passage", async () => {
        await fc.assert(
            fc.property(label, line, text, (keeps, rule, passage) => {
                fc.pre(!/(?:^|\n)[ \t]*(?:[-*_—–][ \t]*){3,}(?=\n|$)/.test(passage));
                const whole = `${keeps} ${secret}${rule}${passage}`;

                for (let end = 1; end <= whole.length; end++) {
                    expect(shownSoFar(whole.slice(0, end), "Iole")).not.toContain(secret);
                }

                const read = readPassage(whole, "Iole");
                expect("passage" in read && read.passage.includes(secret)).toBe(false);
            }),
            { numRuns: 4000 },
        );
    });

    it("nor of what is kept again after the passage", async () => {
        await fc.assert(
            fc.property(label, text, fc.constantFrom("\n", "\n\n", "\n \n"), (keeps, passage, gap) => {
                const whole = `Keeps: a\n\n---\n\n${passage}${gap}${keeps} ${secret}`;

                for (let end = 1; end <= whole.length; end++) {
                    expect(shownSoFar(whole.slice(0, end), "Iole")).not.toMatch(/TESSERA|keeps/i);
                }

                const read = readPassage(whole, "Iole");
                expect("passage" in read && read.passage.includes(secret)).toBe(false);
            }),
            { numRuns: 4000 },
        );
    });

    it("loses no word of its passage", async () => {
        const plain = fc.array(fc.constantFrom("Iole posa la pentola.", "«Si sieda.»", "Sussurra: «Vada.»", "— No.", "Poi, il silenzio.", "قالت: «اجلس.»", "彼女は言った：「座って。」"), { minLength: 1, maxLength: 5 }).map((parts) =>
            parts.join("\n\n")
        );
        await fc.assert(
            fc.property(plain, (passage) => {
                expect(readPassage(`Keeps: no\n\n---\n\n${passage}`, "Mira")).toEqual({ passage, keeps: "no" });
            }),
            { numRuns: 500 },
        );
    });

    it("is read in time, however long", async () => {
        for (const long of [`${" ".repeat(50_000)}x`, "k ".repeat(50_000), "- ".repeat(50_000), `${"a\n\n".repeat(30_000)}`, "*".repeat(50_000) + "x", "\n".repeat(50_000)]) {
            const from = performance.now();
            shownSoFar(`Keeps: a\n\n---\n\n${long}`, "Iole");
            shownSoFar(`Keeps: ${long}`, "Iole");
            readPassage(`Keeps: a\n\n---\n\n${long}`, "Iole");
            const ms = Math.round(performance.now() - from);
            expect.soft(ms).toBeLessThan(1500);
        }
    }, 60_000);
});
