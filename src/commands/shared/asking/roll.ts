import { readSettings } from "../../../campaign/index.ts";
import type { Context } from "../../../core/context.ts";
import { appendLogEntry } from "../../../core/log.ts";
import { rollDice, type Target, targetOutcome } from "../../../dice/index.ts";
import { loadWorld } from "../../../pages/index.ts";
import { rollName } from "../../../systems/index.ts";
import { campaignSystem, campaignSystemWords, campaignWorld } from "../campaign/world.ts";
import { hasNames, rollerOf, withSheetValues } from "../dice/sheet-numbers.ts";
import { loggedTarget, targetBeforeRoll, targetNames, targetOf } from "../dice/target.ts";
import { allSaid, packagesAsking, packagesRolled } from "../packages/hooks.ts";
import { ownTurnNote } from "../scene/reminders.ts";
import { readOpenScene } from "../scene/scene.ts";
import { knowledgeNote } from "../sheet/shown/index.ts";
import { newDatedLogEntry } from "../time/time.ts";
import { atTable, chooseAnswer, isSaid, logAnswer, refuseWhileUnseen, said } from "./buttons.ts";
import { playerCharacter } from "./characters.ts";
import { pointsFor } from "./points.ts";
import { type Told, tonesOf } from "./told.ts";
import type { AskResult, Option } from "./types.ts";
import { askedText, buttonWords, buttonWordsOf, formLabel } from "./words.ts";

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
