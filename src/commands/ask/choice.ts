import type { Context } from "../../core/context.ts";
import { chooseAnswer, isSaid, logAnswer, said } from "../shared/asking/buttons.ts";
import { readOptions } from "../shared/asking/options.ts";
import type { AskResult, Option } from "../shared/asking/types.ts";
import { askedText, buttonWords } from "../shared/asking/words.ts";

/** What ask is given, as the author's choice reads it. */
export interface AskInput
{
    options?: string | string[];
    who?: string;
    square?: boolean;
    recipe?: string;
    toss?: number;
    target?: string;
}

/** The buttons of a forced choice: the answers as given (ASK-5). */
export async function answer(root: string, context: Context, question: string, options: Option[], words: typeof buttonWords.en): Promise<AskResult>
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

/**
 * The author's choice while an adventure is written (AUT-2, D-632): a question and two to four answers, as the game's choice; any form of a roll refused with
 * one sentence, as nothing is played there.
 */
export async function authorChoice(root: string, context: Context, question: string, input: AskInput, words: typeof buttonWords.en): Promise<AskResult>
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
