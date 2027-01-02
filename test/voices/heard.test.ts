// What a character hears of the story (D-681): what was said while they were there, without what never reached them.
import { describe, expect, it } from "vitest";
import { forPage } from "../../src/server/flow/index.ts";
import { heardText, holds, saidInEarnest, saidWhileThere } from "../../src/server/table/chat/voices/heard.ts";

describe("what a character hears (D-681)", () => {
    const said = (at: number, from: "player" | "master", text: string, more: object = {}) => ({ flow: "a", at, message: { id: at, from, text, ...more } });
    const caller = (): string => "Ettore";

    it("is what was said from when they came in until they left, and nothing a load undid", () => {
        const messages = [said(1, "player", "prima"), said(5, "master", "dentro"), said(8, "player", "disfatto"), said(12, "master", "uscita"), said(20, "player", "di nuovo")];
        const heard = saidWhileThere(messages, [{ from: 4, to: 10 }, { from: 15 }], [{ from: 7, to: 9 }]);
        expect(heard.map((one) => one.message.id)).toEqual([5, 20]);
    });

    it("is never what the player said for the master alone, who answered it out of the game", () => {
        const messages = [
            said(1, "player", "Entro."),
            said(2, "master", "La porta cede."),
            said(3, "player", "Non sto giocando, sto male davvero."),
            said(4, "master", "*[OOC: Ti credo. Chiama il 112.]*"),
            said(5, "player", "Va bene, torno al gioco."),
        ];
        expect(saidWhileThere(messages, [{ from: 0 }]).map((one) => one.message.id)).toEqual([1, 2, 4, 5]);
        expect(heardText(messages[3].message, "Iole", caller, false)).toBe("");
        expect(heardText({ id: 3, from: "player", text: "Sto male davvero.", unheard: { "*": ["Sto male davvero."] } }, "Iole", caller, false)).toBe("");
    });

    it("leaves out the master's work, the table's lines, and every word out of the game, a roll in it too", () => {
        const messages = [said(1, "master", "Cerco la pagina.", { work: true }), { flow: "a", at: 2, message: { id: 2, from: "table" as const, text: "Un nuovo modello." } }];
        expect(saidWhileThere(messages, [{ from: 0 }])).toEqual([]);
        expect(heardText({ id: 1, from: "player", text: "*[OOC: tira [roll x] contro il segreto di Iole]* Entro." }, "Iole", caller, false)).toBe("Ettore: Entro.");
        expect(heardText({ id: 1, from: "player", text: "[OOC: pausa]" }, "Iole", caller, false)).toBe("");
        expect(heardText({ id: 1, from: "master", text: "La porta cede [roll ab12cd34]. Entra il vento." }, "Iole", caller, false)).toBe("La porta cede . Entra il vento.");
    });

    it("leaves out what they did not hear, quoted whole or by its ends, whatever its marks; and gives back their own words to a chat that opens", () => {
        const text = "Passo la scatolina dell'anello nel taschino e dico piano a Bilal: «Non lo sa nessuno.» Poi entro.";
        expect(holds(text, "passo la scatolina dell’anello nel taschino")).toBe(true);
        expect(holds(text, "Passo la scatolina … nessuno")).toBe(true);
        expect(holds(text, "un'altra cosa")).toBe(false);
        expect(heardText({ id: 1, from: "player", text, unheard: { Iole: ["Passo la scatolina … nessuno"] } }, "Iole", caller, false)).toBe("Ettore: .» Poi entro.");
        expect(heardText({ id: 2, from: "master", text: "La porta cigola.\n\nIole mente.\n\nFuori piove.", unheard: { Iole: ["Iole mente"] } }, "Iole", caller, false)).toBe("La porta cigola.\n\nFuori piove.");
        expect(heardText({ id: 1, from: "player", text, unheard: { Bilal: ["Passo la scatolina … nessuno"] } }, "Iole", caller, false)).toContain("anello");
        // Scripts with no space between words: a passage may begin and end in the middle of a line.
        expect(heardText({ id: 1, from: "player", text: "指輪をポケットに隠す。「こんばんは。」", unheard: { Iole: ["ポケットに隠す"] } }, "Iole", caller, false)).toBe("Ettore: 指輪を 。「こんばんは。」");
        expect(heardText({ id: 1, from: "player", text: "أخفي الخاتم في جيبي. «مساء الخير.»", unheard: { Iole: ["أخفي الخاتم في جيبي"] } }, "Iole", caller, false)).toBe("Ettore: . «مساء الخير.»");
        const own = { id: 2, from: "master" as const, text: "«Si sieda.»", voice: { page: "Iole", keeps: "Ha freddo." } };
        expect(heardText(own, "Iole", caller, false)).toBe("");
        expect(heardText(own, "Iole", caller, true)).toBe("You: «Si sieda.»\n\nKeeps: Ha freddo.");
        expect(heardText(own, "Bilal", caller, false)).toBe("«Si sieda.»");
    });

    it("seems out of the story, though nothing marks it so, where the player stops the game or the master gives a number to call for help", () => {
        const answered = (player: string, ...master: string[]): string[] => saidInEarnest([said(1, "player", player), ...master.map((text, index) => said(index + 2, "master", text)), said(9, "player", "Torno al gioco.")]);
        const words = "Sto male davvero, non è il gioco, e non so proprio a chi dirlo stasera.";
        expect(answered(words, "Ti credo.", "Chiama il 112, adesso, oppure Telefono Amico.")).toEqual(["Sto male davvero, non è … proprio a chi dirlo stasera.", "Ti credo.", "Chiama il 112, adesso, oppure Telefono Amico."]);
        expect(answered("今とてもつらいです。", "119に電話してください。")).toHaveLength(2);
        expect(answered("أنا لست بخير.", "اتصل الآن: 800 46 342 77.")).toHaveLength(2);
        expect(answered("[stop] Basta, per favore.", "Va bene. Ci fermiamo.")).toEqual(["Basta, per favore.", "Va bene. Ci fermiamo."]);

        for (const story of ["Era il 2027-01-02, e ne contò 1120.", "Costa 11,2 monete.", "Erano in 1.112 sul ponte.", "La bottega è al numero 42."]) {
            expect(answered("Che cosa vedo?", story), story).toEqual([]);
        }
    });

    it("sends the page neither what someone did not hear nor what one keeps, nor who a stranger is", () => {
        const message = { id: 2, from: "master" as const, text: "«Si sieda.»", voice: { page: "Iole", keeps: "Ha freddo." }, unheard: { Bilal: ["x"] } };
        expect(forPage(message)).toEqual({ id: 2, from: "master", text: "«Si sieda.»", voice: {} });
        expect(forPage({ ...message, voice: { page: "Iole", shown: "Iole" } })).toEqual({ id: 2, from: "master", text: "«Si sieda.»", voice: { shown: "Iole" } });
    });
});

describe("what was not heard (D-681)", () => {
    const time = (work: () => void): number => {
        const from = performance.now();
        work();
        return Math.round(performance.now() - from);
    };

    it("is taken away in time, a long text whole", () => {
        const long = Array.from({ length: 30_000 }, (_, index) => `parola${index}`).join(" ");
        const ms = time(() => heardText({ id: 1, from: "player", text: long, unheard: { "*": [long] } }, "Iole", () => "E", false));
        expect(ms).toBeLessThan(1000);
    });

    for (const gaps of [3, 4, 5, 6, 8]) {
        it(`is looked for in time, quoted by ${gaps} pieces that are not there`, () => {
            const text = Array.from({ length: 2000 }, (_, index) => (index % 5 === 0 ? "non" : index % 5 === 2 ? "e" : `p${index}`)).join(" ");
            const passage = `${Array.from({ length: gaps }, (_, index) => (index % 2 === 0 ? "non" : "e")).join("… ")}… anello`;
            const ms = time(() => holds(text, passage));
            expect(ms).toBeLessThan(1000);
        }, 20_000);
    }
});
