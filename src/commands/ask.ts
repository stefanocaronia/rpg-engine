import { z } from "zod";
import { campaignKind, readSettings, requireCampaign } from "../campaign/index.ts";
import type { CardAsked, Context, Player, Points, PointsAsked, Rows, Said, SpendAsked, Spending } from "../core/context.ts";
import { appendLogEntry } from "../core/log.ts";
import { defineCommand } from "../core/registry.ts";
import { comparableText, valueNamed } from "../core/text.ts";
import { readCounter } from "../counters/index.ts";
import { diceProblem, mostCoins, rollDice, type Target, targetOutcome, targetText, tossCoins } from "../dice/index.ts";
import { closedSquare, readSquare } from "../grid/index.ts";
import { findPage, livingPlayers, loadWorld, locate, type Page, playerCharacters, type World } from "../pages/index.ts";
import { rollName } from "../systems/index.ts";
import { change } from "./change/change.ts";
import { placeOnMap } from "./move.ts";
import { campaignSystem, campaignSystemWords, campaignWorld, systemWordsOf } from "./shared/campaign/world.ts";
import { stakeNote } from "./shared/dice/notes.ts";
import { diceKey, hasNames, namesAsZero, rollerOf, sheetDiceOf, withSheetValues } from "./shared/dice/sheet-numbers.ts";
import { type LoggedTarget, loggedTarget, targetBeforeRoll, targetDescription, targetLine, targetNames, targetOf } from "./shared/dice/target.ts";
import { textList } from "./shared/inputs.ts";
import { allSaid, type Asker, packagesAsking, packagesRolled } from "./shared/packages/hooks.ts";
import { placeGrid } from "./shared/places/index.ts";
import { ownTurnNote } from "./shared/scene/reminders.ts";
import { readOpenScene } from "./shared/scene/scene.ts";
import { refuseSeenNamed } from "./shared/scene/seen.ts";
import { effectiveFields } from "./shared/sheet/effect-layer.ts";
import { knowledgeNote } from "./shared/sheet/shown/index.ts";
import { type RestDice, restDice, spendDice } from "./shared/time/dice-pool.ts";
import { recipeNamed } from "./shared/time/recipes.ts";
import { newDatedLogEntry } from "./shared/time/time.ts";

// The words of the buttons, in the campaign's language, as the dashboard's languages (playtest 15); English for the others (ASK-7). A toss's for one coin and for
// more (ASK-15).
const buttonWords: Record<string, { roll: string; change: string; choice: string; square: string; rest: string; done: string; toss: string; tosses: string; }> = {
    en: { roll: "Roll", change: "Change my mind", choice: "Choice", square: "Move", rest: "Rest", done: "Done", toss: "Toss the coin", tosses: "Toss {count} coins" },
    it: { roll: "Tiro", change: "Cambio idea", choice: "Scelta", square: "Movimento", rest: "Riposo", done: "Ho finito", toss: "Lancia la moneta", tosses: "Lancia {count} monete" },
    ar: { roll: "رمية", change: "غيّرت رأيي", choice: "اختيار", square: "حركة", rest: "استراحة", done: "انتهيت", toss: "ارمِ العملة", tosses: "ارمِ {count} عملات" },
    cs: { roll: "Hod", change: "Rozmyslet si to", choice: "Volba", square: "Pohyb", rest: "Odpočinek", done: "Hotovo", toss: "Hodit mincí", tosses: "Hodit {count} mincemi" },
    da: { roll: "Slag", change: "Jeg fortryder", choice: "Valg", square: "Bevægelse", rest: "Hvile", done: "Færdig", toss: "Kast mønten", tosses: "Kast {count} mønter" },
    de: { roll: "Wurf", change: "Ich überlege es mir anders", choice: "Wahl", square: "Bewegung", rest: "Rast", done: "Fertig", toss: "Münze werfen", tosses: "{count} Münzen werfen" },
    el: { roll: "Ζαριά", change: "Άλλαξα γνώμη", choice: "Επιλογή", square: "Κίνηση", rest: "Ανάπαυση", done: "Τελείωσα", toss: "Στρίψε το νόμισμα", tosses: "Στρίψε {count} νομίσματα" },
    es: { roll: "Tirada", change: "Cambio de idea", choice: "Elección", square: "Movimiento", rest: "Descanso", done: "He terminado", toss: "Lanzar la moneda", tosses: "Lanzar {count} monedas" },
    fi: { roll: "Heitto", change: "Muutan mieleni", choice: "Valinta", square: "Liike", rest: "Lepo", done: "Valmis", toss: "Heitä kolikkoa", tosses: "Heitä {count} kolikkoa" },
    fr: { roll: "Jet", change: "Je change d'avis", choice: "Choix", square: "Déplacement", rest: "Repos", done: "J'ai fini", toss: "Lancer la pièce", tosses: "Lancer {count} pièces" },
    he: { roll: "הטלה", change: "שיניתי את דעתי", choice: "בחירה", square: "תנועה", rest: "מנוחה", done: "סיימתי", toss: "להטיל את המטבע", tosses: "להטיל {count} מטבעות" },
    hi: { roll: "पासा", change: "मैंने मन बदल लिया", choice: "चुनाव", square: "चाल", rest: "विश्राम", done: "हो गया", toss: "सिक्का उछालें", tosses: "{count} सिक्के उछालें" },
    hu: { roll: "Dobás", change: "Meggondoltam magam", choice: "Választás", square: "Mozgás", rest: "Pihenő", done: "Kész", toss: "Érme feldobása", tosses: "{count} érme feldobása" },
    is: { roll: "Kast", change: "Ég skipti um skoðun", choice: "Val", square: "Hreyfing", rest: "Hvíld", done: "Búið", toss: "Kasta myntinni", tosses: "Kasta {count} myntum" },
    ja: { roll: "判定", change: "やっぱりやめる", choice: "選択", square: "移動", rest: "休息", done: "終わり", toss: "コインを投げる", tosses: "コインを{count}枚投げる" },
    ko: { roll: "굴림", change: "마음을 바꿀게요", choice: "선택", square: "이동", rest: "휴식", done: "다 했어요", toss: "동전 던지기", tosses: "동전 {count}개 던지기" },
    nb: { roll: "Kast", change: "Jeg ombestemmer meg", choice: "Valg", square: "Forflytning", rest: "Hvile", done: "Ferdig", toss: "Kast mynten", tosses: "Kast {count} mynter" },
    nl: { roll: "Worp", change: "Ik bedenk me", choice: "Keuze", square: "Verplaatsen", rest: "Rust", done: "Klaar", toss: "Munt opgooien", tosses: "{count} munten opgooien" },
    pl: { roll: "Rzut", change: "Zmieniam zdanie", choice: "Wybór", square: "Ruch", rest: "Odpoczynek", done: "Gotowe", toss: "Rzuć monetą", tosses: "Rzuć {count} monetami" },
    pt: { roll: "Rolagem", change: "Mudei de ideia", choice: "Escolha", square: "Movimento", rest: "Descanso", done: "Terminei", toss: "Lançar a moeda", tosses: "Lançar {count} moedas" },
    ro: { roll: "Aruncare", change: "M-am răzgândit", choice: "Alegere", square: "Mișcare", rest: "Odihnă", done: "Am terminat", toss: "Aruncă moneda", tosses: "Aruncă {count} monede" },
    ru: { roll: "Бросок", change: "Передумать", choice: "Выбор", square: "Перемещение", rest: "Отдых", done: "Готово", toss: "Бросить монету", tosses: "Бросить {count} монеты" },
    sv: { roll: "Slag", change: "Jag ångrar mig", choice: "Val", square: "Förflyttning", rest: "Vila", done: "Klar", toss: "Singla slant", tosses: "Singla {count} mynt" },
    tr: { roll: "Zar", change: "Fikrimi değiştirdim", choice: "Seçim", square: "Hareket", rest: "Dinlenme", done: "Bitirdim", toss: "Parayı at", tosses: "{count} para at" },
    uk: { roll: "Кидок", change: "Передумати", choice: "Вибір", square: "Переміщення", rest: "Відпочинок", done: "Готово", toss: "Кинути монету", tosses: "Кинути {count} монети" },
    zh: { roll: "掷骰", change: "我改主意了", choice: "选择", square: "移动", rest: "休息", done: "完成", toss: "抛硬币", tosses: "抛{count}枚硬币" },
};

/** One button: a check with its dice and the field of the sheet it rolls, when it names one; or an answer. */
export interface Option
{
    label: string;
    notation?: string;
    field?: string;
}

// What the call asked, for the master to ask it again in words: the player has not seen it.
type InWords = { kind: "unanswered" | "unavailable" | "absent" | "physical" | "dice in words"; asked: string; };

/** What the player answered, or the question to ask them in words; told where no page shows it (ASK-17). */
export type AskResult = Asked;

type Asked =
    | { kind: "roll"; id: string; who: string; check: string; stake: string; text: string; total: number; faces: number[]; target?: LoggedTarget; knowledge?: string; notes?: string[]; atTable?: true; }
    | { kind: "changed"; }
    | { kind: "chose"; answer: string; }
    // An author's answer while an adventure is written, already in the co-author's words (D-632).
    | { kind: "authored"; text: string; }
    | { kind: "said"; words: string; }
    | { kind: "moved"; text: string; }
    | { kind: "stays"; }
    | { kind: "spent"; text: string; }
    | InWords;

export const ask = defineCommand({
    name: "ask",
    description: "Ask the player with buttons: every roll of the player's character, and every choice that is truly theirs to make. "
        + "The call returns when the player clicks: for a check, the engine rolls it, logs it as the player's roll, and gives you the result. "
        + "For a roll: the question says what is at stake either way, in about 100 characters (apps may cut it); give the checks that fit, each with its dice, "
        + "naming the sheet's numbers by their fields as roll does: the engine works them out, and only then the player's sheet lights that row; the player may also change their mind. "
        + "With target, the number the roll must reach, the engine tells you and the player whether it succeeded. "
        + "In a fight, each roll the player's character makes is its own ask, in the order the game's rules give them. "
        + "For a choice the rules or the story force (a reaction, a fork): give the answers; never to offer actions, which are the player's to say. "
        + "square, without options, once the player says their character moves on the map of its place but not to which square: the engine moves them to the square the player touches and gives you the way. "
        + "recipe, without options, when change with a rest's recipe says so: the player spends their character's dice one at a time, and you get what they gave. "
        + "toss, without options, for one to twenty coins the player tosses, as roll's toss: the engine tosses them at the click, logs them as the player's roll, and gives you the faces. "
        + "Before the question, tell in told only story the player has not read yet, what just happened and how things stand, never the stakes: the question carries them, once, "
        + "and the story goes on after the click. "
        + 'Example: question "Scavalcare il muro prima della ronda: se fallisci, cadi e ti sentono", options ["{{check}}", "{{otherCheck}}"], who Bruna, target ">= 10".',
    writingDescription: "Ask the author with buttons: a question in one line and two to four answers, such as the proposals you just made, for a choice that is clear-cut; "
        + "ask in words what needs the author's own words. Never a roll: nothing is played while an adventure is written. "
        + "The call returns when the author clicks, with the answer chosen. Give only question and options. "
        + 'Example: question "Who opens the adventure at the ford?", options ["Bruna, the ferry keeper", "A stranger soaked to the bone"].',
    group: "game",
    needsPlayer: true,
    input: z.object({
        question: z.string().describe("what is at stake either way, or the choice, in one line, in the player's language"),
        options: textList.optional().describe("for a roll, the checks that fit with their dice, such as {{check}}; for a choice, the answers, such as Sì and No; from 1 to 4"),
        who: z.string().optional().describe("for a roll or a square, the player's character, such as Bruna; the only one there is, if left out"),
        square: z.boolean().optional().describe("true to ask where the player's character moves on its place's map"),
        recipe: z.string().optional().describe("the rest's recipe that change named"),
        toss: z.preprocess((value) => (typeof value === "string" && /^\s*\d+\s*$/.test(value) ? Number(value) : value), z.number().int()).optional().describe(
            "how many coins the player tosses, 1 to 20, each heads or tails; the question says what is at stake",
        ),
        target: z.string().optional().describe(`for a roll, ${targetDescription}`),
        told: z.string().optional().describe(
            "what the player's character sees and hears that leads to the question, told as a great game master tells it, briefly: of a party member what they see, think and do; "
                + "of a foe or an ally what they do, as the character sees and hears it; never the stakes. The player reads this and nothing of your thinking: "
                + "it shows right before the question, and a question with no story since the player's words, here or in your message, is refused",
        ),
    }),

    async run(input, context): Promise<AskResult>
    {
        const root = requireCampaign(context.folder);

        if (context.player === undefined && context.page === undefined) {
            throw new Error("The player cannot be asked with buttons here: ask them in words, without a word about buttons, and stop.");
        }

        const question = input.question.trim();
        const words = buttonWordsOf(root);

        if (question === "") {
            throw new Error("Give the question: for a roll, what is at stake either way; for a choice, what the player chooses.");
        }

        // While an adventure is written, the author chooses among answers, and nothing is rolled (AUT-2, D-632).
        if (campaignKind(root) === "writing") {
            return authorChoice(root, context, question, input, words);
        }

        refuseWhileUnseen(context);
        const told = toldAtTable(root, context, input.told);
        refuseWhileUntold(context, told);
        refuseWithoutStory(context, told);
        // The story is shown only with the question: a call refused shows nothing, and the master's next call tells it once (T-565).
        const telling = tellingFirst(context, told);
        const result = await asked(root, telling.context, question, input, words);
        telling.tell();
        return result;
    },

    format(result)
    {
        return answered(result);
    },
});

/** The question asked as the call gives it, once the story before it is told: coins, a rest's dice, a square, a choice or a roll. */
async function asked(root: string, context: Context, question: string, input: AskInput, words: typeof buttonWords.en): Promise<AskResult>
{
    if (input.target !== undefined && (input.toss !== undefined || input.recipe !== undefined || input.square === true)) {
        throw new Error("Give target only with checks to roll: coins, a rest's dice and a square reach no number.");
    }

    if (input.toss !== undefined) {
        if (input.options !== undefined || input.square === true || input.recipe !== undefined) {
            throw new Error("Give toss without options, square or recipe: the player tosses the coins, and changing their mind has its own button.");
        }

        return coinsTossed(root, context, question, input.toss, input.who, words);
    }

    if (input.recipe !== undefined) {
        if (input.options !== undefined || input.square === true) {
            throw new Error("Give recipe without options or square: the player spends the dice the recipe lets their character spend, one at a time, and says when they are done.");
        }

        return diceSpent(root, context, question, input.recipe, input.who, words);
    }

    if (input.square === true) {
        if (input.options !== undefined) {
            throw new Error("Give square without options: the player touches a square of the map, and the engine moves their character there.");
        }

        return squareChosen(root, context, question, input.who, words);
    }

    const options = readOptions(input.options ?? []);
    const checks = options.filter((option) => option.notation !== undefined);

    // One answer alone is no choice: a roll whose dice are not at the end would become one, and nothing would be rolled (ASK-2, D-266).
    if (checks.length === 0 && options.length === 1) {
        throw new Error(`"${options[0].label}" alone is no choice: a roll ends with its dice, such as ${diceAtTheEnd(options[0].label)}; a choice gives two answers or more.`);
    }

    if (checks.length === 0) {
        if (input.target !== undefined) {
            throw new Error("Give target only with checks to roll, each ending with its dice: a choice reaches no number.");
        }

        return answer(root, context, question, options, words);
    }

    if (checks.length < options.length) {
        throw new Error(
            `Give every check its dice, such as Atletica ${
                sheetDiceOf(campaignSystem(root, context))
            }+5; for a choice, give only the answers, such as Sì and No. A roll already has its button to change one's mind (${words.change}): leave out an answer such as No.`,
        );
    }

    return askedRoll(root, context, question, checks, input.who, undefined, input.target);
}

/** What the player answered, for the master. */
function answered(result: AskResult): string
{
    switch (result.kind) {
        case "roll":
            return `${result.id} ${result.who}, ${result.check}: ${result.text}, rolled by the player${result.target === undefined ? "" : `; ${targetLine(result.target)}`}. ${stakeNote(result.stake)} ${tellRoll(result)}${
                [result.knowledge, ...(result.notes ?? [])].filter((line) => line !== undefined).map((line) => `\n${line}`).join("")
            }`;
        case "changed":
            return "The player changed their mind: no roll. Ask what they do instead, and stop.";
        case "chose":
            return `The player chose: ${result.answer}.`;
        case "authored":
            return result.text;
        case "said":
            return `The player answered in their own words, without a button: «${result.words}». Take it as what they do, as if they had written it in the chat; nothing was rolled.`;
        case "moved":
            return `The player chose where to go: ${result.text}`;
        case "stays":
            return "The player changed their mind: their character does not move. Ask what they do instead, and stop.";
        case "unavailable":
            return `The player saw no buttons: ask them what the call held, which they have not seen: ${result.asked}. Ask with your app's own tool for questions with options, if it has one: each check an option, and a change of mind; then roll the chosen check with roll. Else in words. No word about buttons; then stop. From now on, the same way.`;
        case "absent":
            return `The player has no buttons open now: ask them this time what the call held, which they have not seen: ${result.asked}. Ask with your app's own tool for questions with options, if it has one: each check an option, and a change of mind; then roll the chosen check with roll. Else in words. No word about buttons; then stop.`;
        case "physical":
            return `The player rolls their own dice: tell first in the story what happened before this roll, such as the blow that calls for it, then ask it in words, with what is at stake and the checks: ${result.asked}. Then stop; they will tell the values.`;
        case "spent":
            return result.text;
        case "dice in words":
            return `Ask the player in words, without a word about buttons: ${result.asked}. Then stop.`;
        default:
            return `No answer from the buttons: ask the player in words what the call held: ${result.asked}. Then stop.`;
    }
}

/**
 * A roll of the player's character asked with buttons (ASK-3, ASK-8, ASK-12): for ask, and for an extension's code (D-505). With physical dice it is the question
 * to ask in words; a call stopped logs nothing (ASK-9).
 */
export async function askedRoll(
    root: string,
    context: Context,
    question: string,
    checks: { label: string; notation?: string; }[],
    given: string | undefined,
    told?: Told,
    targetGiven?: string,
): Promise<AskResult>
{
    refuseWhileUnseen(context);
    const who = playerCharacter(loadWorld(root), given);
    const worked = sheetChecks(root, context, checks, who);
    const target = targetGiven === undefined ? undefined : askedTarget(root, context, targetGiven, worked, who);

    // The player rolls their own dice: a roll is asked in words, and they tell the values (ASK-8).
    if (readSettings(root).dice === "physical") {
        return { kind: "physical", asked: askedText(question, "checks", worked, target) };
    }

    return rollWorded(root, context, question, worked, who, told, target);
}

/** The target of an asked roll (ASK-16), read once and checked against the dice of every check, before the player sees a button. */
function askedTarget(root: string, context: Context, text: string, checks: Option[], who: string): Target
{
    const roller = targetNames(text) ? rollerOf(root, context, who, true) : undefined;
    const system = campaignSystem(root, context);
    return checks.map((check) => targetOf(text, check.notation ?? "", roller, who, system))[0];
}

/** What a package's roll asked tells in its own words (D-505, D-507): the button that turns it down, and what the faces mean, logged in place of the total. */
export interface Told
{
    /** The roll's button in place of the core's words, with a note under it. */
    roll?: Button;
    /** The button that turns it down, renamed; false for none, when the roll is forced (D-507). */
    decline?: Button | false;
    /** The rule under the buttons, in a line. */
    rule?: string;
    /** The card of a widget the page asks it in (D-507). */
    card?: CardAsked;
    says?: (faces: number[]) => string;
    /** How each die turned out, by its face in order: kept in the roll's line only when there is one for each, good, bad or none. */
    tones?: (faces: number[]) => unknown[];
    /** The package whose game.ask asked it, for its rolled hook alone to know it. */
    asker?: Asker;
}

/** A button's name, and the note under it. */
export interface Button
{
    name: string;
    note?: string;
}

/** How the dice turned out, for the roll's line: one for each face, good, bad or none; nothing for any other list, which a package gave wrong. */
export function tonesOf(given: unknown[] | undefined, faces: number[]): { tones?: ("good" | "bad" | null)[]; }
{
    const known = (tone: unknown): boolean => tone === "good" || tone === "bad" || tone === undefined || tone === null;
    return given === undefined || !Array.isArray(given) || given.length !== faces.length || !given.every(known) || given.every((tone) => tone === undefined || tone === null)
        ? {}
        : { tones: given.map((tone) => (tone === "good" || tone === "bad" ? tone : null)) };
}

/** How the master tells the player's roll: with its mark, where the page draws it, before anything else is asked. */
function tellRoll(result: { id: string; }): string
{
    return `Tell the outcome in the story now, before you ask anything else, with [roll ${result.id}] right after the moment it decides, in your message or in the told of your next call: the page shows the roll there, so never write its numbers yourself.`;
}

/**
 * The author's choice while an adventure is written (AUT-2, D-632): a question and two to four answers, as the game's choice; any form of a roll refused with
 * one sentence, as nothing is played there.
 */
async function authorChoice(root: string, context: Context, question: string, input: AskInput, words: typeof buttonWords.en): Promise<AskResult>
{
    const refusal = "Nothing is rolled while an adventure is written: there ask takes a question and two to four answers for the author to choose from.";
    const given = input.options === undefined ? [] : (typeof input.options === "string" ? [input.options] : input.options).filter((text) => text.trim() !== "");
    const rolled = [input.who, input.square, input.recipe, input.toss, input.target].some((one) => one !== undefined);

    if (rolled || given.length < 2 || given.length > 4) {
        throw new Error(refusal);
    }

    const options = readOptions(given);

    if (options.some((option) => option.notation !== undefined)) {
        throw new Error(refusal);
    }

    if (context.page?.unseen?.() === true) {
        throw new Error("This turn is not shown to the author: write the adventure's pages, do not ask.");
    }

    if (context.page?.storyTold?.() === false) {
        throw new Error(
            "Not asked: the author has seen neither this question nor its answers, as only what you write reaches them. Write the question and each answer in your "
                + "message, then call ask again; never point to them as above.",
        );
    }

    return { kind: "authored", text: authorWords(await answer(root, context, question, options, words)) };
}

/** An author's answer as the co-author hears it (D-632): what they chose, what they said in their own words, or to ask in words where no button showed. */
function authorWords(result: AskResult): string
{
    if (result.kind === "chose") {
        return `The author chose: ${result.answer}.`;
    }

    if (result.kind === "said") {
        return `The author answered in their own words, without a button: «${result.words}». Take it as their answer, as if they had written it in the chat.`;
    }

    const asked = "asked" in result ? `: ${result.asked}` : "";
    return `The author saw no buttons: ask them in words what the call held, which they have not seen${asked}. No word about buttons; then stop.`;
}

/** What ask is given, as the author's choice reads it. */
interface AskInput
{
    options?: string | string[];
    who?: string;
    square?: boolean;
    recipe?: string;
    toss?: number;
    target?: string;
}

/** Refused in a turn the player never sees, as the master's last before a new chat: no one would answer, and the turn would wait. */
function refuseWhileUnseen(context: Context): void
{
    if (context.page?.unseen?.() === true) {
        throw new Error("This turn is not shown to the player: write into the campaign, do not ask.");
    }
}

/** What leads to the question, told (ASK-17), at the table's own chat only: refused when it names one known only by sight; nothing elsewhere or when empty. */
function toldAtTable(root: string, context: Context, told: string | undefined): string | undefined
{
    if (told === undefined || told.trim() === "" || context.chat?.atTable !== true) {
        return undefined;
    }

    // Who the player knows only by sight is told so, never by name (D-657, T-533).
    refuseSeenNamed(campaignWorld(root, context), readOpenScene(root).scene, told);
    return told;
}

/**
 * The context the question is asked in, whose page shows `told` right before the first question it shows (ASK-17); `tell` shows it where none was shown,
 * as for physical dice. Nothing is shown when the call is refused first.
 */
function tellingFirst(context: Context, told: string | undefined): { context: Context; tell: () => void; }
{
    const page = context.page;

    if (told === undefined || page === undefined) {
        return { context, tell: () => undefined };
    }

    let shown = false;

    const tell = (): void => {
        if (!shown) {
            shown = true;
            page.askTold?.(told);
        }
    };

    const square = page.chooseSquare?.bind(page);
    const dice = page.spendDice?.bind(page);
    const showing: Partial<Player> = {
        choose: (...given) => {
            tell();
            return page.choose(...given);
        },
        ...(square === undefined ? {} : {
            chooseSquare: (...given) => {
                tell();
                return square(...given);
            },
        }),
        ...(dice === undefined ? {} : {
            spendDice: (...given) => {
                tell();
                return dice(...given);
            },
        }),
    };
    // The page as it is, but for the three ways it shows a question.
    return { context: { ...context, page: Object.assign(Object.create(page) as Player, showing) }, tell };
}

/** Refused where the page knows no story was told since the player's words, in messages or in told: the player would answer what they were never shown. */
function refuseWithoutStory(context: Context, told: string | undefined): void
{
    if (context.page?.storyTold?.(told) === false) {
        throw new Error(
            "Not asked. Nothing the player has read since their words tells the story yet: give it in told, what their character sees and hears that leads to "
                + "this question, as a great game master tells it. The player reads told and nothing of your thinking. Call ask again with it.",
        );
    }
}

/** Refused while a roll of the player's waits for the master to tell it, where the page knows: a new question would leave it untold. */
function refuseWhileUntold(context: Context, told: string | undefined): void
{
    const untold = context.page?.untold?.(told);

    if (untold === undefined) {
        return;
    }

    const what = untold.check === undefined ? "what their last roll decided" : `what ${untold.check} decided`;
    // Told without its mark, the player read it: only the mark is missing, never the story again (T-286).
    throw new Error(
        `Not asked. Nothing the player has read holds [roll ${untold.id}] yet. `
            + `If you already told ${what}, give in told one short sentence of the story that holds [roll ${untold.id}], without telling it again; `
            + `else tell it in told, with [roll ${untold.id}] right after the moment it decides. Call ask again with it.`,
    );
}

/** Whether a text is the dice of a check, as 1d20+5 or 1d20+athletics (ASK-2, ASK-12). */
export function isCheckDice(text: string): boolean
{
    return diceProblem(namesAsZero(text)) === undefined;
}

/**
 * A label with its dice in the middle written as a check, for a refusal: words after the dice go before them, as Danni radianti 1d8; a number in brackets, as
 * (CD 13), goes in target, other words in brackets in the question (D-518, ASK-16). A label without dice gets an example.
 */
function diceAtTheEnd(label: string): string
{
    const found = /^(.*?)\s*(\d*d(?:\d+|%|F)\S*)\s+(.+)$/i.exec(label.trim());

    if (found === null) {
        return "Danni 1d8";
    }

    const [, name, dice, after] = found;
    const named = (...parts: string[]): string => parts.filter((part) => part !== "").join(" ");
    // A number in brackets is what the roll must reach: target says it (ASK-16).
    const number = /\d+/.exec(after)?.[0];
    const bracket = number === undefined ? `${after} goes in the question` : `what it must reach goes in target, such as target ">= ${number}"`;
    return after.startsWith("(") ? `${named(name, dice)}, and ${bracket}` : named(name, after, dice);
}

/** The words of the buttons in the campaign's language (ASK-7). */
function buttonWordsOf(root: string): typeof buttonWords.en
{
    return buttonWords[(readSettings(root).language ?? "en").split("-")[0]] ?? buttonWords.en;
}

/**
 * A roll asked in a package's words: a package's own ask in its own (D-505), the core's in the game system's, when its code words it (D-507, D-514); the
 * system's card as it is after the last dice, once the call ends, however it ends.
 */
async function rollWorded(root: string, context: Context, question: string, checks: Option[], who: string, given: Told | undefined, target: Target | undefined): Promise<AskResult>
{
    // A package that words the roll knows its target, and whether the player may see its number (ASK-16).
    const reach = target === undefined ? {} : { target: { ...target, ...("screened" in targetBeforeRoll(root, target) ? { screened: true as const } : {}) } };
    const asking = { who, checks: checks.map((check) => check.label), notations: checks.map((check) => check.notation ?? ""), ...reach };
    const told = given ?? packagesAsking(root, context, asking) ?? {};

    try {
        return await rollChosen(root, context, question, checks, who, buttonWordsOf(root), told, target);
    } finally {
        if (given === undefined && told.card !== undefined) {
            context.page?.cardEnded?.(told.card);
        }
    }
}

/**
 * The buttons of a roll: the checks and a change of mind (ASK-3, ASK-4); a forced roll, as a death save, only its checks, as no one turns it down (D-460,
 * D-507). The chosen check is rolled with the engine's dice and logged as the player's roll.
 */
async function rollChosen(root: string, context: Context, question: string, checks: Option[], who: string, words: typeof buttonWords.en, told: Told, target: Target | undefined): Promise<AskResult>
{
    const system = campaignSystem(root, context);
    const decline = told.decline === false ? undefined : told.decline?.name ?? words.change;
    const change = decline === undefined ? [] : [decline];
    const labels = [...checks.map((check) => `${words.roll}: ${check.label} (${check.notation})`), ...change];
    const language = readSettings(root).language ?? system?.language ?? "en";
    const formed = (check: Option): string => told.roll?.name ?? formLabel(check, (dice) => (system === undefined ? undefined : rollName(system, dice, language)));
    const shown = [...checks.map(formed), ...change];
    // A package's words for its buttons, its rule and its card, for the page (D-507).
    const buttons = told.roll === undefined && typeof told.decline !== "object" ? {} : { buttons: [...checks.map(() => told.roll ?? null), ...change.map(() => (typeof told.decline === "object" ? told.decline : null))] };
    const own = { ...buttons, ...(told.rule === undefined ? {} : { rule: told.rule }), ...(told.card === undefined ? {} : { card: told.card }), ...(decline === undefined ? { forced: true as const } : {}) };
    // A package's card draws its own attempt, and has no place for them.
    const points = told.card === undefined ? pointsFor(root, context, who, checks, target) : undefined;
    const reach = target === undefined ? {} : { target: targetBeforeRoll(root, target) };
    const rows = { who, fields: [...checks.map((check) => check.field ?? null), ...change.map(() => null)], ...own, ...reach, ...(points === undefined ? {} : { points: points.page }) };
    const chosen = await chooseAnswer(context, question, words.roll, labels, rows, shown);

    const asked = askedText(question, "checks", checks, target);

    // A call the user stopped logs nothing (ASK-9).
    if (chosen === "absent" || context.signal?.aborted === true) {
        return { kind: chosen === "absent" ? "absent" : "unanswered", asked };
    }

    if (isSaid(chosen)) {
        return said(root, context, question, labels, chosen);
    }

    if (chosen === "unavailable") {
        logAnswer(root, context, question, labels, undefined);
        return { kind: "unavailable", asked };
    }

    const check = chosen === undefined ? undefined : checks[chosen];

    if (check?.notation === undefined) {
        logAnswer(root, context, question, labels, chosen === checks.length ? decline : undefined);
        return chosen === checks.length ? { kind: "changed" } : { kind: "unanswered", asked };
    }

    // The points come off before the dice are rolled, as the player gave them before (ASK-18).
    const boost = points?.spend(checks.indexOf(check), `${check.label}: ${question}`);
    const diceRoll = rollDice(boost === undefined ? check.notation : `${check.notation}+${boost.spent}`, { random: context.random });
    const says = told.says === undefined ? {} : { says: told.says(diceRoll.faces) };
    const tones = tonesOf(told.tones?.(diceRoll.faces), diceRoll.faces);
    const reached = target === undefined ? {} : { target: loggedTarget(root, targetOutcome(target, diceRoll)) };
    const data = { notation: diceRoll.notation, total: diceRoll.total, result: diceRoll.text, ...reached, ...says, ...tones, why: `${check.label}: ${question}`, check: check.label, who, physical: false, dice: diceRoll.dice };
    const entry = newDatedLogEntry(root, { ...context, actor: "player" }, "roll", "public", data);
    appendLogEntry(root, entry);
    // What the packages' code makes of the roll, as the 5e's death save (D-448).
    const rolled = { who, notation: diceRoll.notation, total: diceRoll.total, faces: diceRoll.faces, dice: diceRoll.dice, text: diceRoll.text, id: entry.id };
    const turn = ownTurnNote(campaignWorld(root, context), readOpenScene(root).scene, system, campaignSystemWords(root, context), who);
    const notes = [boost?.said ?? "", ...allSaid(packagesRolled(root, context, { ...rolled, check: check.label, why: question, ...reached }, told.asker)), boost?.said.includes(turn) === true ? "" : turn].filter((line) => line !== "");
    // A check of what the character knows is told as knowledge (sheet-knowledge).
    const knowledge = knowledgeNote(campaignSystem(root, context), check.field === undefined ? [] : [check.field]);
    return {
        kind: "roll",
        id: entry.id,
        who,
        check: check.label,
        stake: question,
        text: diceRoll.text,
        total: diceRoll.total,
        faces: diceRoll.faces,
        ...reached,
        ...(knowledge === undefined ? {} : { knowledge }),
        ...(notes.length === 0 ? {} : { notes }),
        ...atTable(context, entry.id),
    };
}

/**
 * The points the player may spend on a roll before the dice (ASK-18): those of the first counter of the system that boosts one of the checks and has some
 * left; what the page is given, and what spends them once a check is chosen. Undefined when there is none, or when a roll must stay low, which they would harm.
 */
function pointsFor(root: string, context: Context, who: string, checks: Option[], target: Target | undefined): { page: Points; spend(index: number, why: string): { spent: number; said: string; } | undefined; } | undefined
{
    if (target?.operator.startsWith("<") === true) {
        return undefined;
    }

    const world = campaignWorld(root, context);
    const boosts = campaignSystem(root, context)?.boosts ?? {};
    const counters = Object.entries(boosts).map(([field, dice]) => ({ field, adds: checks.map((check) => dice.some((one) => takesPoints(check.notation ?? "", one))) }));
    const found = counters.find(({ field, adds }) => adds.includes(true) && (counterOn(world, who, field)?.value ?? 0) > 0);

    if (found === undefined) {
        return undefined;
    }

    const { field, adds } = found;
    let given = 0;

    const shown = (): PointsAsked | undefined => {
        const counter = counterOn(campaignWorld(root, context), who, field);
        return counter === undefined || counter.value <= 0
            ? undefined
            : { field, value: counter.value, ...(counter.max === undefined ? {} : { max: counter.max }), given: Math.min(given, counter.value), adds };
    };

    return {
        page: {
            shown,
            give: (count) => {
                given = count;
            },
        },
        spend: (index, why) => {
            const spent = adds[index] === true ? shown()?.given ?? 0 : 0;

            if (spent === 0) {
                return undefined;
            }

            const changed = change.run({ page: who, field, spend: spent, why }, { ...context, actor: "player" });

            if (changed instanceof Promise) {
                throw new Error(`The points of ${field} were not spent: ask again.`);
            }

            return { spent, said: `The player spent ${spent} of ${field} before the dice, already in the total and taken off: do not take it off again. ${change.format(changed)}` };
        },
    };
}

/** Whether a check rolls these dice, whatever it adds to them, as 1d10+8 rolls 1d10, and has room for one number more. */
function takesPoints(notation: string, dice: string): boolean
{
    return diceProblem(`${notation}+1`) === undefined && diceKey(notation) === diceKey(dice);
}

/** Whether the call came from the table's own chat, whose page draws the player's roll where the master marks it; there, the roll's mark is owed. */
function atTable(context: Context, id: string): { atTable?: true; }
{
    if (context.chat?.atTable !== true) {
        return {};
    }

    context.page?.owed?.(id);
    return { atTable: true };
}

/**
 * Coins the player tosses (ASK-15): their button and a change of mind; at the click the engine tosses them as roll's toss and logs them as the player's roll,
 * outside the packages' hooks (COIN-2). With physical dice they are asked in words.
 */
async function coinsTossed(root: string, context: Context, question: string, count: number, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
{
    if (!Number.isInteger(count) || count < 1 || count > mostCoins) {
        throw new Error(`Toss from 1 to ${mostCoins} coins, not ${count}.`);
    }

    const who = playerCharacter(loadWorld(root), given);
    const label = count === 1 ? words.toss : words.tosses.replace("{count}", String(count));
    const notation = `${count}d2`;
    const asked = `${question} (the coins: ${count}, each heads or tails; then roll with toss ${count} and values, 1 for heads and 2 for tails)`;

    if (readSettings(root).dice === "physical") {
        return { kind: "physical", asked };
    }

    const labels = [`${words.roll}: ${label} (${notation})`, words.change];
    const chosen = await chooseAnswer(context, question, words.roll, labels, { who, fields: [null, null], toss: true }, [label, words.change]);

    // A call the user stopped logs nothing (ASK-9).
    if (chosen === "absent" || context.signal?.aborted === true) {
        return { kind: chosen === "absent" ? "absent" : "unanswered", asked };
    }

    if (isSaid(chosen)) {
        return said(root, context, question, labels, chosen);
    }

    if (chosen === "unavailable") {
        logAnswer(root, context, question, labels, undefined);
        return { kind: "unavailable", asked };
    }

    if (chosen !== 0) {
        logAnswer(root, context, question, labels, chosen === 1 ? words.change : undefined);
        return chosen === 1 ? { kind: "changed" } : { kind: "unanswered", asked };
    }

    const toss = tossCoins(count, { random: context.random });
    const data = { notation: toss.roll.notation, total: toss.heads, result: toss.text, toss: toss.sides, why: `${label}: ${question}`, check: label, who, physical: false, dice: toss.roll.dice };
    const entry = newDatedLogEntry(root, { ...context, actor: "player" }, "roll", "public", data);
    appendLogEntry(root, entry);
    return { kind: "roll", id: entry.id, who, check: label, stake: question, text: toss.text, total: toss.heads, faces: toss.roll.faces, ...atTable(context, entry.id) };
}

/**
 * Where the player's character moves on the map of its place (ASK-11): only the page can show the map; the square touched moves it, as move with at, and the
 * master gets what move says. Refused when it stands on no map.
 */
async function squareChosen(root: string, context: Context, question: string, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
{
    const world = loadWorld(root);
    const who = playerCharacter(world, given);
    const { place, map } = standingOn(world, who);

    if (place === undefined || map === undefined) {
        throw new Error(`${who} stands in no place with a map: ask in words where they go, and stop.`);
    }

    // Without a page no map is in sight: the master asks where in the story's words, and puts them on the square that fits.
    const asked = `${question} (where their character goes in ${place.name}, in the story's words; then move them with move and at to the square that fits)`;
    const chosen = context.page?.chooseSquare === undefined ? "absent" : await context.page.chooseSquare(question, words.square, words.change, who, context.signal);

    // A call the user stopped logs nothing (ASK-9).
    if (chosen === "absent" || context.signal?.aborted === true) {
        return { kind: chosen === "absent" ? "absent" : "unanswered", asked };
    }

    if (isSaid(chosen)) {
        return said(root, context, question, [words.change], chosen);
    }

    if (chosen === undefined || chosen === 0) {
        logAnswer(root, context, question, [words.change], chosen === 0 ? words.change : undefined);
        return chosen === 0 ? { kind: "stays" } : { kind: "unanswered", asked };
    }

    // The world may have changed while the player chose: the square counts only on the map they were shown, as it is now.
    const now = standingOn(loadWorld(root), who);

    if (now.place?.name !== place.name || now.map === undefined) {
        throw new Error(`${who} is no longer in ${place.name}, on whose map the player chose ${chosen.square}: nothing moved. Ask again where they go, and stop.`);
    }

    const square = readSquare(chosen.square);
    const closed = square === undefined ? `${chosen.square} is no square of the map` : closedSquare(now.map.grid, square);

    // A square no one stands on, as one a hidden thing blocks, moves no one and logs nothing.
    if (closed !== undefined) {
        throw new Error(`The player chose ${chosen.square}, but ${closed}: ${who} cannot stand there, and nothing moved. Ask again where they go, and stop.`);
    }

    logAnswer(root, context, question, [words.change], chosen.square);
    return { kind: "moved", text: placeOnMap(root, context, who, chosen.square) };
}

/**
 * The dice a rest lets the player's character spend, one at a time (ASK-14): only the page shows them. Each click spends one as change with spend and recipe,
 * as the player's roll, and the question stays with the numbers as they are now, until the button that ends it; the master gets what the dice gave.
 */
async function diceSpent(root: string, context: Context, question: string, recipeName: string, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
{
    const world = campaignWorld(root, context);
    const who = playerCharacter(world, given);
    const spending = recipeNamed(campaignSystem(root, context), recipeName);
    const { system, recipe } = spending;

    if (Object.keys(recipe.spend).length === 0) {
        throw new Error(`${recipe.name} lets one spend no dice: there is nothing to ask.`);
    }

    const before = restDice(world, recipe, pageNamed(world, who));
    const left = before.filter((dice) => dice.value > 0);
    const settings = readSettings(root);

    if (left.length === 0) {
        throw new Error(`${who} has no dice left that ${recipe.name} lets one spend${before.length === 0 ? "" : ` (${before.map(diceText).join(", ")})`}: there is nothing to ask.`);
    }

    const gives = left[0].gives;
    const offered = `the dice of ${who}: ${left.map((dice) => `${diceText(dice)}, each 1d${dice.sides}${signedText(dice.adds)}`).join("; ")}; they give ${gives}`;
    const inWords = `${question} (${offered}; then change with page ${who}, the dice's counter, spend and recipe "${recipe.name}", which rolls them)`;

    // The page shows one counter the dice give to: dice that give to several are spent in words (D-230).
    if (left.some((dice) => comparableText(dice.gives) !== comparableText(gives))) {
        const each = left.map((dice) => `${dice.field} to ${dice.gives}`).join(", ");
        throw new Error(`${recipe.name} lets ${who} spend dice that give to more than one counter (${each}): ask in words, then change with spend and recipe.`);
    }

    // The player rolls their own dice: asked in words, and the master writes what each gives (ASK-8).
    if (settings.dice === "physical") {
        return { kind: "dice in words", asked: `${question} (${offered}; they roll them with their own dice: then change with page ${who}, the dice's counter, spend, recipe "${recipe.name}" and values, the faces they tell)` };
    }

    if (context.page?.spendDice === undefined) {
        return { kind: "dice in words", asked: inWords };
    }

    // The packages may word the dice of a rest, as a roll: the rule under them, the card of a widget they are spent in (D-514).
    const told = packagesAsking(root, context, { who, checks: left.map((dice) => dice.field), notations: left.map((dice) => `1d${dice.sides}`), recipe: recipe.name }) ?? {};
    const worded = told.rule === undefined ? {} : { rule: told.rule };
    const fieldWords = systemWordsOf(root, system, settings.language ?? system.language ?? "en", context)?.fields ?? {};
    const label = (field: string): string => String(valueNamed(fieldWords, field) ?? field);
    const from = counterOn(world, who, gives)?.value ?? 0;
    const rolls: SpendAsked["rolls"] = [];
    const notes: string[] = [];
    // The dice as last read: what the page and the master are told when the campaign does not read for a moment, as while a page is rewritten.
    let last: SpendAsked = { who, dice: before.map(shownDice), gives: { field: gives, from, value: from }, rolls: [], ...worded };

    const page: Spending = {
        shown: () => {
            try {
                const now = campaignWorld(root, context);
                const target = counterOn(now, who, gives);
                const dice = restDice(now, recipe, pageNamed(now, who)).map(shownDice);
                last = { who, dice, gives: { field: gives, from, value: target?.value ?? 0, ...(target?.max === undefined ? {} : { max: target.max }) }, rolls: [...rolls], ...worded };
            } catch {
                last = { ...last, rolls: [...rolls] };
            }

            return last;
        },
        spend: (asked) => {
            try {
                const now = campaignWorld(root, context);
                const field = restDice(now, recipe, pageNamed(now, who)).find((dice) => comparableText(dice.field) === comparableText(asked))?.field;

                if (field === undefined) {
                    return `${who} has no ${asked} that ${recipe.name} lets one spend.`;
                }

                const spent = spendDice(root, { ...context, actor: "player" }, now, spending, who, field, 1, { why: `${label(field)}: ${question}`, check: label(field) });
                rolls.push({ id: spent.id, field, face: spent.faces[0] ?? 0, adds: spent.adds, total: spent.total });
                notes.push(...spent.notes.filter((note) => !notes.includes(note)));
                return undefined;
            } catch (error) {
                return error instanceof Error ? error.message : String(error);
            }
        },
        // A call stopped after some dice: what they gave reaches the master at the next one (ASK-14).
        spent: () => (rolls.length === 0 ? undefined : [`While your ask was stopped, ${spentText(before, page.shown())}`, ...notes].join("\n")),
    };

    const done = await context.page.spendDice(question, words.rest, words.done, page, context.signal, told.card)
        .finally(() => (told.card === undefined ? undefined : context.page?.cardEnded?.(told.card)));

    if (done === 0) {
        logAnswer(root, context, question, [words.done], words.done);
    }

    const now = page.shown();

    if (rolls.length === 0) {
        const kept = now.dice.filter((dice) => dice.value > 0).map(diceText).join(", ");
        return done === 0 ? { kind: "spent", text: `The player spends none of ${who}'s dice (${kept === "" ? "none left" : kept}).` } : { kind: "dice in words", asked: inWords };
    }

    // A page closed before the button that ends it, with dice left: what was spent stays, and the master asks in words whether there is more (ASK-14).
    const more = done === 0 || now.dice.every((dice) => dice.value <= 0)
        ? ""
        : ` The player closed the page before they were done: ask in words whether they spend more, then change with page ${who}, the dice's counter, spend and recipe "${recipe.name}".`;
    const spent = spentText(before, now);
    return { kind: "spent", text: [`${spent.charAt(0).toUpperCase()}${spent.slice(1)}${more}`, ...notes].join("\n") };
}

/** "the player spent 2 of Bruna's dice: hit-dice-d10 4 + 2 = 6, …; hp 5/26 → 17/26; hit-dice-d10 3/3 → 1/3. Already written: tell it in the story." */
function spentText(before: RestDice[], now: SpendAsked): string
{
    const max = now.gives.max === undefined ? "" : `/${now.gives.max}`;
    const counters = before.filter((dice) => now.rolls.some((roll) => roll.field === dice.field)).map((dice) => {
        const after = now.dice.find((counter) => counter.field === dice.field)?.value ?? dice.value;
        return `${dice.field} ${dice.value}/${dice.max} → ${after}/${dice.max}`;
    });
    const faces = now.rolls.map((roll) => `${roll.field} ${roll.face}${roll.adds === 0 ? "" : ` ${roll.adds > 0 ? "+" : "-"} ${Math.abs(roll.adds)}`} = ${roll.total}`).join(", ");
    return `the player spent ${now.rolls.length} of ${now.who}'s dice: ${faces}; ${[`${now.gives.field} ${now.gives.from}${max} → ${now.gives.value}${max}`, ...counters].join("; ")}. Already written: tell it in the story.`;
}

/** A counter of dice as the page shows it, without the counter it gives to. */
function shownDice({ field, sides, value, max, adds }: RestDice): SpendAsked["dice"][number]
{
    return { field, sides, value, max, adds };
}

/** "hit-dice-d8 2/3": a counter of dice as it stands. */
function diceText(dice: { field: string; value: number; max: number; }): string
{
    return `${dice.field} ${dice.value}/${dice.max}`;
}

/** What a die adds, as written after it: "+2", "-1", or nothing. */
function signedText(adds: number): string
{
    return adds === 0 ? "" : `${adds > 0 ? "+" : "-"}${Math.abs(adds)}`;
}

/** A counter of a page as the page reads it, effects included. */
function counterOn(world: World, name: string, field: string): { value: number; max?: number; } | undefined
{
    return readCounter(valueNamed(effectiveFields(world, pageNamed(world, name)), field));
}

/** The page of the player's character, which ask has found. */
function pageNamed(world: World, name: string): Page
{
    const page = findPage(world, name);

    if (page === undefined) {
        throw new Error(`There is no page named ${name}. Nothing changed.`);
    }

    return page;
}

/** The place the character is right in, with its map, as the world is. */
function standingOn(world: World, who: string): { place?: Page; map?: ReturnType<typeof placeGrid>; }
{
    const page = findPage(world, who);
    const place = page === undefined ? undefined : locate(world, page).chain[0];
    return place === undefined ? {} : { place, map: placeGrid(place) };
}

/** The buttons of a forced choice: the answers as given (ASK-5). */
async function answer(root: string, context: Context, question: string, options: Option[], words: typeof buttonWords.en): Promise<AskResult>
{
    const labels = options.map((option) => option.label);
    const chosen = await chooseAnswer(context, question, words.choice, labels);
    const asked = askedText(question, "answers", options);

    if (chosen === "absent" || context.signal?.aborted === true) {
        return { kind: chosen === "absent" ? "absent" : "unanswered", asked };
    }

    if (isSaid(chosen)) {
        return said(root, context, question, labels, chosen);
    }

    const answered = chosen === undefined || chosen === "unavailable" ? undefined : labels[chosen];
    logAnswer(root, context, question, labels, answered);

    if (chosen === "unavailable") {
        return { kind: "unavailable", asked };
    }

    return answered === undefined ? { kind: "unanswered", asked } : { kind: "chose", answer: answered };
}

/** The player's own words in place of a button (ASK-10): no roll, a public line with them as the answer, and the master takes them as what the player does. */
function said(root: string, context: Context, question: string, labels: string[], words: Said): AskResult
{
    logAnswer(root, context, question, labels, words.said);
    return { kind: "said", words: words.said };
}

function isSaid(chosen: unknown): chosen is Said
{
    return typeof chosen === "object" && chosen !== null && "said" in chosen;
}

/** "Scavalcare il muro… (the checks: Atletica 1d20+5, Acrobazia 1d20-1; target >= 15)": the call as the master gave it, to ask in words. */
function askedText(question: string, what: "checks" | "answers", options: Option[], target?: Target): string
{
    const reach = target === undefined ? "" : `; target ${targetText(target)}, which roll takes too`;
    return `${question} (the ${what}: ${options.map((option) => (option.notation === undefined ? option.label : `${option.label} ${option.notation}`)).join(", ")}${reach})`;
}

/**
 * A check as a form shows it, in words as the dashboard's button shows it in pictures (D-297, D-399): "Furtività · d20 +5, con vantaggio", "Spada corta · d6 +3",
 * the dice the game names as one die and the name; `named` gives the name a game has for some dice.
 */
function formLabel(check: Option, named: (dice: string) => string | undefined): string
{
    const terms = (check.notation ?? "").replace(/\s+/g, "").split(/(?=[+-])/).filter((term) => term !== "");
    const dice = terms.filter((term) => /d/i.test(term));
    const modifier = terms.filter((term) => !/d/i.test(term)).reduce((sum, term) => sum + Number(term), 0);
    const name = dice.length === 1 ? named(dice[0].replace(/^\+/, "")) : undefined;
    const shown = dice.map((term, index) => {
        const sign = term.startsWith("-") ? "−" : "+";
        const body = name === undefined ? term.replace(/^[+-]/, "").replace(/^1(?=d)/i, "") : keptDice(term.replace(/^[+-]/, ""));
        return index === 0 && sign === "+" ? body : `${sign} ${body}`;
    });
    const added = modifier === 0 ? "" : ` ${modifier < 0 ? "−" : "+"}${Math.abs(modifier)}`;
    return `${check.label} · ${shown.join(" ")}${added}${name === undefined ? "" : `, ${name}`}`;
}

/** The dice a named roll keeps, as its name says the rest: 2d20kh1 is d20, 3d6kh2 is 2d6, 4d6dl1 is 3d6. */
function keptDice(term: string): string
{
    const match = /^(\d*)(d(?:\d+|%))([kd][hl])(\d*)/i.exec(term);

    if (match === null) {
        return term.replace(/^\d*(d(?:\d+|%)).*$/i, "$1");
    }

    const [, count, die, rule, number] = match;
    const told = Number(number === "" ? 1 : number);
    const kept = rule.toLowerCase().startsWith("k") ? told : Number(count === "" ? 1 : count) - told;
    return `${kept === 1 ? "" : kept}${die}`;
}

/**
 * The player's answer, on the dashboard's page and in the host's form at once, where both are (ASK-13, D-455): the first answer wins and takes the other
 * away; one that never showed, a page not open or a form the host does not show, leaves the other to answer. Neither shown is absent: the master asks in words.
 * A form shows `shown` in place of the labels, when they are as many and each its own.
 */
async function chooseAnswer(context: Context, question: string, title: string, labels: string[], rows?: Rows, shown?: string[]): Promise<Answer>
{
    const formLabels = shown?.length === labels.length && new Set(shown).size === shown.length ? shown : labels;
    const { page, player } = context;

    if (page === undefined && player === undefined) {
        return "absent";
    }

    // One stop for both: the call's own, and the first answer's (ASK-9).
    const stop = new AbortController();
    const outer = context.signal;
    const cancel = (): void => stop.abort();
    outer?.addEventListener("abort", cancel);

    if (outer?.aborted === true) {
        stop.abort();
    }

    // The app's form shows no points: a check clicked there spends none given on the page before (ASK-18).
    const formed = async (): Promise<Answer> => {
        const answer = await player?.choose(question, title, formLabels, stop.signal);

        if (typeof answer === "number") {
            rows?.points?.give(0);
        }

        return answer;
    };

    const ways = [...(page === undefined ? [] : [page.choose(question, title, labels, stop.signal, rows)]), ...(player === undefined ? [] : [formed()])];
    const answer = await firstAnswer(ways, page === undefined ? "unavailable" : "absent");
    outer?.removeEventListener("abort", cancel);
    stop.abort();
    return answer;
}

type Answer = number | Said | undefined | "unavailable" | "absent";

/** The first of the ways that showed and settled, a click or nothing; when none showed, `none` says why: no page open, or no form at all. */
function firstAnswer(ways: Promise<Answer>[], none: "unavailable" | "absent"): Promise<Answer>
{
    return new Promise((done) => {
        let left = ways.length;

        for (const way of ways) {
            void way.then((answer) => {
                left -= 1;

                if (answer !== "absent" && answer !== "unavailable") {
                    done(answer);
                } else if (left === 0) {
                    done(none);
                }
            });
        }
    });
}

/** A public line for what the player answered, or that no one did (ASK-6); a roll has its own line instead. */
function logAnswer(root: string, context: Context, question: string, labels: string[], answered: string | undefined): void
{
    appendLogEntry(root, newDatedLogEntry(root, { ...context, actor: answered === undefined ? context.actor : "player" }, "asked", "public", { question, options: labels, answer: answered ?? null }));
}

/** The options as buttons: a check ends with its dice, such as Atletica 1d20+5; anything else is an answer (ASK-2). */
function readOptions(given: string | string[]): Option[]
{
    const options = (typeof given === "string" ? [given] : given).map((text) => text.trim()).filter((text) => text !== "").map(readOption);

    if (options.length === 0 || options.length > 4) {
        throw new Error(`Give from 1 to 4 options; ${options.length === 0 ? "none was given" : `${options.length} were given`}.`);
    }

    const repeated = options.find((option, index) => options.findIndex((other) => other.label.toLowerCase() === option.label.toLowerCase()) !== index);

    if (repeated !== undefined) {
        throw new Error(`${repeated.label} is given twice: each button needs its own words.`);
    }

    return options;
}

/** A button's words, as a check with its dice at the end, or an answer: Atletica 1d20+5 is a check, Sì an answer. */
export function readOption(text: string): Option
{
    // The dice from the first word that is a die, so that 1d20+athletics - 1 and 1d20 + athletics are dice too; else the last word.
    const spaced = /^(.+?)\s+(\d*d(?:\d+|%|F)\S*(?:\s*[+-]\s*\S+)*)$/i.exec(text);
    const last = /^(.+?)\s+(\S+)$/.exec(text);
    const match = [spaced, last].find((candidate) => candidate !== null && isCheckDice(candidate[2]));
    return match === undefined || match === null ? { label: text } : { label: match[1].trim(), notation: match[2] };
}

/**
 * The checks with the numbers of who's sheet their dice name worked out, effects included, as roll does (ASK-12, DAT-8); each with the field it rolls when it
 * names one alone, whose row of the sheet the page lights.
 */
function sheetChecks(root: string, context: Context, checks: Option[], who: string): Option[]
{
    const named = checks.filter((check) => check.notation !== undefined && hasNames(check.notation));
    const roller = named.length === 0 ? undefined : rollerOf(root, context, who, true);
    const system = named.length === 0 ? undefined : campaignSystem(root, context);
    return checks.map((check) => {
        if (!named.includes(check) || check.notation === undefined) {
            return check;
        }

        const { notation, taken } = withSheetValues(check.notation, roller, who, system);
        const fields = Object.keys(taken);
        return { ...check, notation: notation.replace(/\s+/g, ""), ...(fields.length === 1 ? { field: fields[0] } : {}) };
    });
}

/** The player's character the roll belongs to: the one named, or the only one there is (ASK-2). */
function playerCharacter(world: World, who: string | undefined): string
{
    // A dead one rolls nothing, beside the living (VIEW-12).
    const all = playerCharacters(world);
    const living = livingPlayers(world);
    const players = living.length > 0 ? living : all;

    if (who === undefined || who.trim() === "") {
        if (players.length !== 1) {
            throw new Error(
                players.length === 0
                    ? "There is no player character yet, and ask rolls only theirs: write their page first, type character and role pc, even with no more than that, then ask again."
                    : `Give who rolls: ${players.map((page) => page.name).join(" or ")}.`,
            );
        }

        return players[0].name;
    }

    const page = findPage(world, who);

    if (page === undefined || !players.includes(page)) {
        throw new Error(`${who.trim()} is not the player's character (role pc): ask rolls only theirs; roll for the others with roll.`);
    }

    return page.name;
}
