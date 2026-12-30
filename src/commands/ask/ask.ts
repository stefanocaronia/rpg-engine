import { z } from "zod";
import { campaignKind, requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { defineCommand } from "../../core/registry.ts";
import { refuseWhileUnseen } from "../shared/asking/buttons.ts";
import { diceAtTheEnd, readOptions } from "../shared/asking/options.ts";
import { askedRoll } from "../shared/asking/roll.ts";
import type { AskResult } from "../shared/asking/types.ts";
import { buttonWords, buttonWordsOf } from "../shared/asking/words.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { stakeNote } from "../shared/dice/notes.ts";
import { sheetDiceOf } from "../shared/dice/sheet-numbers.ts";
import { targetDescription, targetLine } from "../shared/dice/target.ts";
import { objectsInText, textList } from "../shared/inputs.ts";
import { answer, type AskInput, authorChoice } from "./choice.ts";
import { coinsTossed } from "./coins.ts";
import { cardsPicked, pickInput } from "./pick.ts";
import { diceSpent } from "./rest-dice.ts";
import { squareChosen } from "./square.ts";
import { refuseWhileUntold, refuseWithoutStory, tellingFirst, toldAtTable } from "./story.ts";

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
        + "pick, without options, when the player's character takes, plays or turns a card of a deck and they have not said which: they touch it on their page, "
        + "the engine moves it and tells you what you may see; a card they name, move with cards. "
        + "recipe, without options, when change with a rest's recipe says so: the player spends their character's dice one at a time, and you get what they gave. "
        + "toss, without options, for one to twenty coins the player tosses, as roll's toss: the engine tosses them at the click, logs them as the player's roll, and gives you the faces. "
        + "Before the question, tell in told only story the player has not read yet, what just happened and how things stand, never the stakes: the question carries them, once, "
        + "and the story goes on after the click. "
        + 'Example: question "Scavalcare il muro prima della ronda: se fallisci, cadi e ti sentono", options ["{{check}}", "{{otherCheck}}"], who Bruna, target ">= 10".',
    writingDescription: "Ask the author with buttons: a question in one line and two to four answers, such as your proposals, for a choice that is clear-cut; "
        + "ask in words what needs the author's own words. Never a roll: nothing is played while an adventure is written. "
        + "The call returns when the author clicks, with the answer chosen. Give question, options and told: what the author reads before choosing, each proposal in full, "
        + "as what you write before a call never reaches them. "
        + 'Example: question "Who opens the adventure at the ford?", options ["Bruna, the ferry keeper", "A stranger soaked to the bone"].',
    group: "game",
    needsPlayer: true,
    input: z.object({
        question: z.string().describe("what is at stake either way, or the choice, in one line, in the player's language"),
        options: textList.optional().describe("for a roll, the checks that fit with their dice, such as {{check}}; for a choice, the answers, such as Sì and No; from 1 to 4"),
        who: z.string().optional().describe("for a roll, a square or cards, the player's character, such as Bruna; the only one there is, if left out"),
        square: z.boolean().optional().describe("true to ask where the player's character moves on its place's map"),
        pick: z.preprocess(objectsInText, pickInput).optional().describe(
            "a move as cards takes it, for the player to touch its cards. count: how many, 1 if left out; most: up to so many, or none; "
                + "among: only these slots of the table, as the one where you laid a fan face down. From the deck they get its top cards. "
                + 'Such as {deck: "Worn Deck", from: "Bruna", to: "table", up: true}',
        ),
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

/** The question asked as the call gives it, once the story before it is told: coins, a rest's dice, a square, cards, a choice or a roll. */
async function asked(root: string, context: Context, question: string, input: AskInput, words: typeof buttonWords.en): Promise<AskResult>
{
    if (input.target !== undefined && (input.toss !== undefined || input.recipe !== undefined || input.square === true || input.pick !== undefined)) {
        throw new Error("Give target only with checks to roll: coins, a rest's dice, a square and cards reach no number.");
    }

    if (input.pick !== undefined) {
        if (input.options !== undefined || input.square === true || input.recipe !== undefined || input.toss !== undefined) {
            throw new Error("Give pick without options, square, recipe or toss: the player touches the cards, and changing their mind has its own button.");
        }

        return cardsPicked(root, context, question, input.pick, input.who, words);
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
        case "picked":
            return result.text;
        case "no cards":
            return "The player changed their mind: no card moved. Ask what they do instead, and stop.";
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

/** How the master tells the player's roll: with its mark, where the page draws it, before anything else is asked. */
function tellRoll(result: { id: string; }): string
{
    return `Tell the outcome in the story now, before you ask anything else, with [roll ${result.id}] right after the moment it decides, in your message or in the told of your next call: the page shows the roll there, so never write its numbers yourself.`;
}
