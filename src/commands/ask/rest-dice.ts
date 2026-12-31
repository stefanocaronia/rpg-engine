import { readSettings } from "../../campaign/index.ts";
import type { Context, SpendAsked, Spending } from "../../core/context.ts";
import { allOrNothing } from "../../core/store.ts";
import { comparableText, valueNamed } from "../../core/text.ts";
import { logAnswer } from "../shared/asking/buttons.ts";
import { counterOn, pageNamed, playerCharacter } from "../shared/asking/characters.ts";
import type { AskResult } from "../shared/asking/types.ts";
import { buttonWords } from "../shared/asking/words.ts";
import { campaignSystem, campaignWorld, systemWordsOf } from "../shared/campaign/world.ts";
import { packagesAsking } from "../shared/packages/hooks.ts";
import { type RestDice, restDice, spendDice } from "../shared/time/dice-pool.ts";
import { recipeNamed } from "../shared/time/recipes.ts";

/**
 * The dice a rest lets the player's character spend, one at a time (ASK-14): only the page shows them. Each click spends one as change with spend and recipe,
 * as the player's roll, and the question stays with the numbers as they are now, until the button that ends it; the master gets what the dice gave.
 */
export async function diceSpent(root: string, context: Context, question: string, recipeName: string, given: string | undefined, words: typeof buttonWords.en): Promise<AskResult>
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

                const how = { why: `${label(field)}: ${question}`, check: label(field) };
                const spent = allOrNothing(() => spendDice(root, { ...context, actor: "player" }, now, spending, who, field, 1, how));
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
