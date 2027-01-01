// The page's words in the campaign's language (D-394): every phrase of the page has its translation in each language the package ships, none is left over,
// each keeps the names it fills; the page reads a language's file once, by its code or its base language, and falls back to English.
import { mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { beforeAll, describe, expect, it, vi } from "vitest";
import { type CampaignSettings, unansweredSettings } from "../src/campaign/index.ts";
import { runCommandLine } from "../src/cli/command-line.ts";
import { playerSettingNames } from "../src/commands/config/words.ts";
import { readSettings, readView } from "../src/dashboard/api.ts";
import { effectEndLabel, effectName, factLabel, fromLabel, gameDateLabel, levelNeedLabel, notationLabel } from "../src/dashboard/parts/game-words.ts";
import { itemLabel, readableIds, rollText, settingLabel, shownText } from "../src/dashboard/parts/labels.ts";
import { refusalText } from "../src/dashboard/parts/refusals.ts";
import { environmentEntry } from "../src/dashboard/play/environment.ts";
import { arrowStep, browserLanguage, pageDirection, pageLanguageOf, pageTranslation, setLanguage, setSystemWords, shippedLanguages, t, tParts } from "../src/dashboard/text.ts";
import { lengthText } from "../src/dashboard/world/map/view.ts";
import { pageFolder, pagePhrases, phraseNames } from "./i18n/phrases.ts";
import { typeset } from "./i18n/typography.ts";
import { makeTempFolder, testContext } from "./support.ts";

const i18nFolder = join(pageFolder, "i18n");

/** A shipped language's phrases, from its file. */
function phrasesOf(language: string): Record<string, string>
{
    return JSON.parse(readFileSync(join(i18nFolder, `${language}.json`), "utf8")) as Record<string, string>;
}

describe("the page's words (D-394)", () => {
    let phrases: Set<string>;
    // The overview the page reads first, before there is a player character.
    let overview: unknown;

    beforeAll(async () => {
        phrases = await pagePhrases();
        const campaign = join(makeTempFolder(), "campaign");
        mkdirSync(campaign);
        const context = { ...testContext(campaign), folder: campaign };
        await runCommandLine(["init", "--language", "it", "--system", "fake"], context);
        overview = JSON.parse((await runCommandLine(["view", "--json"], context)).output);
    });

    it("gives the page the campaign's language, even before there is a player character", () => {
        expect(overview).toMatchObject({ kind: "none", language: "it" });
    });

    it("names in the page's words every setting the player answers, and every one the setup leaves to the chat (T-680)", async () => {
        await setLanguage("it", () => Promise.resolve(phrasesOf("it")));
        const asked = [...playerSettingNames, ...unansweredSettings({} as CampaignSettings, false)];
        // The parts of a custom difficulty or rigor show under their setting, never by their own name.
        const shown = [...new Set<string>(asked)].filter((name) => !name.startsWith("custom-"));
        const own = new Set(Object.values(phrasesOf("it")));
        expect(shown).toContain("calendar-start");
        expect(shown.filter((name) => !own.has(settingLabel(name)))).toEqual([]);
    });

    it("gives the page the system's words before there is a player character, as in the setup: its own questions read in the campaign's language", async () => {
        const campaign = join(makeTempFolder(), "free");
        mkdirSync(campaign);
        const context = { ...testContext(campaign), folder: campaign };
        await runCommandLine(["init", "--language", "it", "--system", "free"], context);
        const setup = JSON.parse((await runCommandLine(["view", "--json"], context)).output) as { kind: string; words?: Parameters<typeof setSystemWords>[0]; };
        expect(setup.kind).toBe("none");
        setSystemWords(setup.words);
        expect([settingLabel("outcomes"), settingLabel("die")]).toEqual(["Come si decide cosa succede", "Dado"]);
        setSystemWords(undefined);
    });

    it("ships a file for each language it names, and names each file it ships", () => {
        const files = readdirSync(i18nFolder).filter((file) => file.endsWith(".json")).map((file) => file.replace(/\.json$/, "")).sort();
        expect(files).toEqual([...shippedLanguages].sort());
    });

    it.each(shippedLanguages)("has in %s a phrase for every phrase of the page, and no other", (language) => {
        const own = phrasesOf(language);
        expect([...phrases].filter((phrase) => !(phrase in own)), `phrases with no translation: npm run translate -- --only ${language}`).toEqual([]);
        expect(Object.keys(own).filter((phrase) => !phrases.has(phrase)), `phrases the page no longer has: npm run translate -- --only ${language}`).toEqual([]);
    });

    it.each(shippedLanguages)("keeps in every %s phrase the names it fills, and leaves none empty", (language) => {
        const own = Object.entries(phrasesOf(language));
        expect(own.filter(([english, translated]) => phraseNames(english).join() !== phraseNames(translated).join() || translated.trim() === "").map(([english]) => english)).toEqual([]);
    });

    it.each(shippedLanguages)("spaces every %s phrase, and the words of free play, as the language's typography wants", (language) => {
        const words = readFileSync(new URL(`../systems/free/words/${language}.yaml`, import.meta.url), "utf8").split("\n");
        expect([...Object.values(phrasesOf(language)), ...words].filter((text) => typeset(language, text) !== text)).toEqual([]);
    });

    it("sets the French spaces that do not break, and leaves other languages and signs with no space as they are", () => {
        expect(typeset("fr", "« {title} » est lu : on joue ? Oui ; à 10:30 !")).toBe("«\u00a0{title}\u00a0» est lu\u00a0: on joue\u00a0? Oui\u00a0; à 10:30\u00a0!");
        expect(typeset("it", "«{title}» : sì ?")).toBe("«{title}» : sì ?");
    });

    it("writes a phrase in the language set, by its code or its base language, fills its names, and keeps English where a language has none", async () => {
        const read = (language: string): Promise<Record<string, string>> => Promise.resolve(phrasesOf(language));
        await setLanguage("it", read);
        expect(t("Your turn")).toBe("Tocca a te");
        expect(t("Round {round}", { round: 3 })).toBe("Round 3");
        expect(tParts("Roll {checks} yourself, on {sheet} or with the dice.", { checks: 1, sheet: 2 })).toEqual(["Tira tu ", 1, ", dalla ", 2, " o con i dadi."]);
        expect(pageLanguageOf("it-CH")).toBe("it");
        expect(pageLanguageOf("no")).toBe("nb");
        expect(pageLanguageOf("tlh")).toBe("en");
        // Traditional Chinese never falls to zh, which is simplified.
        expect(pageLanguageOf("zh-CN")).toBe("zh");
        expect(pageLanguageOf("zh-HK")).toBe("en");
        expect(pageLanguageOf("zh-Hant-TW")).toBe("en");

        // Before the setup sets the campaign's language, the browser's, where it is shipped (D-500).
        try {
            vi.stubGlobal("navigator", { language: "it-IT" });
            expect(browserLanguage()).toBe("it");
            vi.stubGlobal("navigator", { language: "tlh" });
            expect(browserLanguage()).toBeUndefined();
        } finally {
            vi.unstubAllGlobals();
        }

        await setLanguage("tlh", read);
        expect(t("Your turn")).toBe("Your turn");
        // A file that arrives after another language was asked is not shown.
        const slow = setLanguage("de", (language) => new Promise((done) => setTimeout(() => done(phrasesOf(language)), 20)));
        await setLanguage("it", read);
        await slow;
        expect(t("Your turn")).toBe("Tocca a te");
        expect(t("A phrase no language has, {name}", { name: "Ada" })).toBe("A phrase no language has, Ada");
    });

    it("says the engine's refusals by their codes in the language set, and the engine's words for a code it does not know (T-162)", async () => {
        await setLanguage("it", (language) => Promise.resolve(phrasesOf(language)));
        const other = { error: "lockpicking is installed on this computer, but it is for the game system 5e…", code: "other-system", values: { name: "lockpicking", system: "5e", plays: "free" } };
        expect(refusalText(other, "")).toBe("lockpicking è per 5e, e questa campagna gioca con free: non lo usa.");
        expect(refusalText({ ...other, values: { ...other.values, plays: "" } }, "")).toBe("lockpicking è per 5e, e questa campagna non ha ancora un sistema di gioco.");
        expect(refusalText({ error: "A scene is being played…", code: "scene-open", values: { page: "Lupo" } }, "")).toBe("Si ripristina quando la scena in corso è finita.");
        expect(refusalText({ error: "The campaign changes no page…", code: "no-layer", values: { page: "Lupo" } }, "")).toBe("Lupo non ha più modifiche in questa campagna: non c'è niente da ripristinare.");
        expect(refusalText({ error: "Il Guado cannot be installed now: its layers change…", code: "adventure-copies", values: { name: "Il Guado" } }, ""))
            .toBe("Il Guado cambia qualcosa del sistema di gioco che è nella scena che si sta giocando: riprova a scena finita.");
        expect(refusalText({ error: "Il Guado cannot be installed: its layer over Goblin writes name…", code: "adventure-layers", values: { name: "Il Guado", layers: "its layer over Goblin writes name" } }, ""))
            .toBe("Il Guado porta modifiche al sistema di gioco che non si possono usare come sono scritte: deve correggerle chi l'ha fatta.");
        expect(refusalText({ error: "Something new.", code: "tomorrow's", values: {} }, "")).toBe("Something new.");
        expect(refusalText({ code: "constructor" }, "Non è arrivato al gioco.")).toBe("Non è arrivato al gioco.");
    });

    it("writes the engine's data in the language set: game dates, ends, where a place is with the language's numbers, the levels, dice in words (D-403)", async () => {
        await setLanguage("it", (language) => Promise.resolve(phrasesOf(language)));
        expect([gameDateLabel("day 3, 06:00"), gameDateLabel("day 12"), gameDateLabel("tomorrow")]).toEqual(["giorno 3, 06:00", "giorno 12", "tomorrow"]);
        expect(effectEndLabel({ date: "day 1, 18:01" })).toBe("fino al giorno 1, 18:01");
        expect(fromLabel({ km: 12.4, direction: "north-east" }, (km) => lengthText(km, { name: "km", km: 1 }))).toBe("12,4 km a nord-est");
        expect(levelNeedLabel({ needs: 1200, level: 4 })).toBe("mancano 1200 al livello 4");
        expect(notationLabel([{ dice: "2d20", keep: { which: "highest", count: 1 } }, { add: "+5" }])).toBe("2d20, tieni il più alto, +5");
        expect(notationLabel([{ dice: "1d10", explode: { condition: { operator: "=", value: 10 }, compound: true, once: true }, implodeOnce: { operator: "=", value: 1 } }]))
            .toBe("1d10, somma un dado in più, una volta, con 10, togli un dado in più, una volta, con 1");
        // The sheet's measures: a decimal with the language's comma, a duration field in words, a length written by hand as 9m never read as minutes; dice and versions untouched.
        const duration = (text: string): string => shownText(text, "duration");
        expect([shownText("4.2 m"), duration("3m"), duration("1h 30m"), duration("30s"), shownText("9m", "length"), shownText("1d6+2"), shownText("SRD 5.1.2")]).toEqual([
            "4,2 m",
            "3 minuti",
            "1 ora 30 minuti",
            "30 secondi",
            "9m",
            "1d6+2",
            "SRD 5.1.2",
        ]);
        // A thousand written by hand stays a thousand, and a decimal keeps its digits.
        expect([shownText("1.000 mo"), shownText("2.50 mo")]).toEqual(["1.000 mo", "2,50 mo"]);
        await setLanguage("en");
        expect([shownText("4.2 m"), duration("3m"), duration("1h 30m"), duration("30 m"), duration("2m 1h")]).toEqual(["4.2 m", "3 minutes", "1 hour 30 minutes", "30 m", "2m 1h"]);
    });

    it("writes a place's states by their picture in the language set, the master's names in English or in it, and the engine's own values (T-480)", async () => {
        await setLanguage("it", (language) => Promise.resolve(phrasesOf(language)));
        expect(environmentEntry("LIGHT", "dim")).toEqual({ icon: "sun", name: "luce", value: "fioca" });
        expect(environmentEntry("luce", "buio")).toEqual({ icon: "moon", name: "luce", value: "buio" });
        expect(environmentEntry("weather", "pioggerella intermittente")).toEqual({ icon: "weather", name: "tempo", value: "pioggerella intermittente" });
        expect(environmentEntry("fabric", "dense")).toEqual({ icon: "town", name: "tipo di quartiere", value: "Case fitte" });
        expect(environmentEntry("biome", "plains")).toEqual({ name: "bioma", value: "pianure" });
        // A name no game shares stays as the master wrote it.
        expect(environmentEntry("odore", "salmastro")).toEqual({ name: "odore", value: "salmastro" });
        await setLanguage("en", () => Promise.resolve({}));
    });

    it("writes Arabic and Hebrew from right to left, each value of a phrase isolated in its own order, as +2 or 1d20+5 (D-394)", async () => {
        const read = (language: string): Promise<Record<string, string>> => Promise.resolve(phrasesOf(language));
        await setLanguage("ar", read);
        expect(pageDirection()).toBe("rtl");
        expect(t("{points} to level {level}", { points: 1200, level: 4 })).toContain("⁨1200⁩");
        await setLanguage("he", read);
        expect(pageDirection()).toBe("rtl");
        expect([arrowStep("ArrowLeft"), arrowStep("ArrowRight"), arrowStep("ArrowDown"), arrowStep("ArrowDown", true)]).toEqual([1, -1, 1, 0]);
        // One translated on the fly, written with its region, as Persian of Iran.
        await setLanguage("fa-IR", () => Promise.resolve({}), () => Promise.resolve({ phrases: { "Your turn": "نوبت شما" }, translating: false, can: true, missing: 0 }));
        expect(pageDirection()).toBe("rtl");
        await setLanguage("it", read);
        expect([pageDirection(), t("{points} to level {level}", { points: 1200, level: 4 })]).toEqual(["ltr", "mancano 1200 al livello 4"]);
        // An effect that ends at the turn of a copy the character does not know by name, as the scene names it.
        expect(effectEndLabel({ round: 3, turn: "creature B2" })).toBe("fino al turno di Creatura B2 nel round 3");
        expect([arrowStep("ArrowLeft"), arrowStep("ArrowRight")]).toEqual([-1, 1]);
        await setLanguage("en");
    });

    it("writes a language the package does not ship as this computer has translated it so far, English where it lacks a phrase (D-406)", async () => {
        const words = { phrases: { "Your turn": "Đến lượt bạn" }, translating: true, can: true, missing: 600 };
        await setLanguage("vi", () => Promise.resolve({}), () => Promise.resolve(words));
        expect([t("Your turn"), t("Settings"), pageTranslation()]).toEqual(["Đến lượt bạn", "Settings", { language: "vi", state: "translating" }]);
        await setLanguage("vi", () => Promise.resolve({}), () => Promise.resolve({ ...words, translating: false, missing: 0 }));
        expect(pageTranslation()).toEqual({ language: "vi", state: "ready" });
        await setLanguage("vi", () => Promise.resolve({}), () => Promise.resolve({ phrases: {}, translating: false, can: false, missing: 600 }));
        expect([t("Your turn"), pageTranslation()]).toEqual(["Your turn", { language: "vi", state: "unable" }]);
        await setLanguage("en");
        expect(pageTranslation()).toBeUndefined();
    });

    it("writes a game system's words where it has them, as they are, and in capitals only the short names of fields it lacks (D-403)", () => {
        setSystemWords({ groups: {}, fields: { wis: "SAG" }, words: { insight: "Intuizione", advancement: "Avanzamento", "until long rest": "fino al riposo lungo" }, names: { cha: "Carisma" } });
        expect([itemLabel("insight"), itemLabel("wis", new Set(["wis"])), itemLabel("cha", new Set(["cha"])), itemLabel("light hammer")]).toEqual(["Intuizione", "SAG", "CHA", "Light hammer"]);
        expect([settingLabel("advancement"), effectEndLabel({ occasion: "long rest" })]).toEqual(["Avanzamento", "fino al riposo lungo"]);
        setSystemWords(undefined);
    });

    it("writes the fields a number is made of by their names, a one-word field only where the sheet has it", () => {
        setSystemWords({ groups: {}, fields: { handgun: "Pistole", "precision-bonus": "Bonus di precisione" }, words: {} });
        expect(readableIds("handgun 8, precision-bonus 0, in hand", new Set(["handgun"]))).toBe("Pistole 8, Bonus di precisione 0, in hand");
        expect(readableIds("handgun 8")).toBe("handgun 8");
        setSystemWords(undefined);
    });

    it("writes a value in the system's words part by part, its length where the language wants it", async () => {
        await setLanguage("it", (code) => Promise.resolve(phrasesOf(code)));
        setSystemWords({
            groups: {},
            fields: { stealth: "Furtività" },
            words: {
                gp: "mo",
                common: "comune",
                telepathy: "telepatia",
                Thrown: "da lancio",
                range: "gittata",
                hover: "fluttuare",
                "Self ({length} cone)": "Incantatore (cono di {length})",
                versatile: "versatile",
                mile: "miglio",
                miles: "miglia",
                "Self ({length} radius)": "Incantatore (raggio di {length})",
                "{length}, climb {length} in bear form": "{length}, scalare {length} in forma di orso",
            },
        });
        expect([itemLabel("Stealth +4"), itemLabel("Stealth -1"), itemLabel("telepathy 36 m"), itemLabel("thrown (range 6/18 m)")]).toEqual(["Furtività +4", "Furtività −1", "telepatia 36 m", "da lancio (gittata 6/18 m)"]);
        expect([shownText("50 gp (common)"), shownText("12 m (hover)"), shownText("Self (4.5 m cone)"), shownText("Self (15-foot cone)")]).toEqual([
            "50 mo (comune)",
            "12 m (fluttuare)",
            "Incantatore (cono di 4,5 m)",
            "Incantatore (cono di 15 ft)",
        ]);
        // More lengths each in its place, a mile by its word, and a word its language writes the same, as versatile.
        expect([shownText("9 m (12 m, climb 9 m in bear form)"), shownText("Self (5-mile radius)"), shownText("Self (1/2-mile radius)"), itemLabel("versatile (1d10)")]).toEqual([
            "9 m (12 m, scalare 9 m in forma di orso)",
            "Incantatore (raggio di 5 miglia)",
            "Incantatore (raggio di 1/2 miglio)",
            "versatile (1d10)",
        ]);
        // A part without its word leaves the whole as written.
        expect([shownText("50 gp (a rough guess)"), itemLabel("telepathy 36 m with rats")]).toEqual(["50 gp (a rough guess)", "Telepathy 36 m with rats"]);
        // From right to left, each number keeps its own order, its sign before it, and the whole the language's.
        await setLanguage("ar", (code) => Promise.resolve(phrasesOf(code)));
        setSystemWords({ groups: {}, fields: { stealth: "التسلل" }, words: { gp: "ذه" } });
        expect([itemLabel("Stealth +7"), itemLabel("Stealth -1"), shownText("50 gp")]).toEqual(["\u2068التسلل \u2068+7\u2069\u2069", "\u2068التسلل \u2068−1\u2069\u2069", "\u2068\u206850\u2069 ذه\u2069"]);
        await setLanguage("en", (code) => Promise.resolve(phrasesOf(code)));
        setSystemWords(undefined);
    });

    it("writes a name with its number and the fields a roll adds in the system's words (playtest 19)", () => {
        setSystemWords({ groups: {}, fields: { stealth: "Furtività", "con-save": "TS Costituzione" }, words: { Cleric: "Chierico" } });
        expect([itemLabel("Cleric 3"), itemLabel("Bard 2"), itemLabel("Dice set")]).toEqual(["Chierico 3", "Bard 2", "Dice set"]);
        expect(rollText("1d20+con-save = 19 [16] + 3 (con-save +3)")).toBe("1d20+TS Costituzione = 19 [16] + 3 (TS Costituzione +3)");
        expect([rollText("2d20kh1+stealth"), rollText("d% = 42 [42]"), rollText("4dF+wits")]).toEqual(["2d20kh1+Furtività", "d% = 42 [42]", "4dF+wits"]);
        setSystemWords(undefined);
    });

    it("writes an effect in the system's words whatever its capitals, when it is put on and when it ends", () => {
        setSystemWords({ groups: {}, fields: {}, words: { Unconscious: "Privo di sensi", Prone: "Prono" } });
        expect([effectName("Unconscious"), effectName("prone"), effectName("Benedizione")]).toEqual(["Privo di sensi", "Prono", "Benedizione"]);
        expect([factLabel({ kind: "effect", who: "Ettore", name: "Unconscious", text: "Unconscious" }), factLabel({ kind: "effect-ended", who: "Ettore", effect: "Unconscious" })]).toEqual([
            "Ettore: Privo di sensi",
            "Ettore: Privo di sensi ended",
        ]);
        setSystemWords(undefined);
    });

    it("says the game could not be reached in the page's words, never the browser's, and what the server said went wrong as it said it", async () => {
        vi.stubGlobal("fetch", () => Promise.reject(new TypeError("Failed to fetch")));
        await expect(readView()).rejects.toThrow("It did not reach the game: try again.");
        vi.stubGlobal("fetch", () => Promise.resolve(new Response(JSON.stringify({ error: "No campaign here." }))));
        await expect(readSettings()).rejects.toThrow("No campaign here.");
        vi.unstubAllGlobals();
    });
});
