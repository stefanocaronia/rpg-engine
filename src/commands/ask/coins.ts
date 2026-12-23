import { readSettings } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { mostCoins, tossCoins } from "../../dice/index.ts";
import { loadWorld } from "../../pages/index.ts";
import { atTable, chooseAnswer, isSaid, logAnswer, said } from "../shared/asking/buttons.ts";
import { playerCharacter } from "../shared/asking/characters.ts";
import type { AskResult } from "../shared/asking/types.ts";
import { buttonWords } from "../shared/asking/words.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";

/**
 * Coins the player tosses (ASK-15): their button and a change of mind; at the click the engine tosses them as roll's toss and logs them as the player's roll,
 * outside the packages' hooks (COIN-2). With physical dice they are asked in words.
 */
export async function coinsTossed(root: string, context: Context, question: string, count: number, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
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
