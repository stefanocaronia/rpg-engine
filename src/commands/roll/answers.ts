import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { askOracle, DiceError, type FaceSource, type OracleYes, type ThrownDie, tossCoins } from "../../dice/index.ts";
import { firstInChat } from "../shared/campaign/parts.ts";
import { campaignSystem } from "../shared/campaign/world.ts";
import { nonBlank } from "../shared/dice/input.ts";
import { ofTheParty, screenUp, sealHiddenRoll } from "../shared/scene/master-rolls.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import type { RollOutput } from "./output.ts";
import { rollPageTable } from "./tables.ts";

/**
 * A roll on a page's random table, of the oracle (D-503) or of coins (COIN-1): logged as any roll, hidden or shown as any roll; the row, the answer or the faces
 * are for the master to tell.
 */
export function answerRoll(
    input: {
        table?: string;
        oracle?: string;
        toss?: number;
        why?: string;
        who?: string;
        check?: string;
        values?: number[];
        hidden?: boolean;
        keep?: string;
        use?: string;
        double?: boolean;
        tray?: boolean;
    },
    root: string,
    context: Context,
): RollOutput
{
    if (input.keep !== undefined || input.use !== undefined || input.double === true) {
        throw new Error("keep, use and double go with dice to roll, not with a table, the oracle or coins. Nothing rolled.");
    }

    if (input.oracle !== undefined && (input.why === undefined || input.why.trim() === "")) {
        throw new Error('Give the question asked as why, such as oracle likely, why "is the ferryman awake?". Nothing rolled.');
    }

    const physical = input.values !== undefined;
    const source = input.values ? { values: input.values } : { random: context.random };
    const answer = input.table !== undefined ? tableAnswer(root, context, input.table, source) : input.toss !== undefined ? tossAnswer(input.toss, source) : oracleAnswer(input.oracle ?? "", source, campaignSystem(root, context)?.oracleYes);
    // A table or the oracle is the master's own roll, behind the screen as master-rolls says, but for a party member's (D-287); a secret's table is never shown.
    const masters = input.who === undefined || !ofTheParty(root, context, input.who);
    const screened = answer.secret || (input.hidden === undefined && !physical && masters && screenUp(root));
    const hidden = input.hidden === true || screened;
    // The oracle and coins name themselves on the page, by its word and their faces; a table's row shows as a bare number.
    // A table names itself by its heading, as the master wrote it.
    const check = input.table === undefined || hidden || physical || nonBlank(input.check) ? input.check : tableHeading(input.table);
    const checked = check === undefined ? {} : { check };
    const data = { notation: answer.notation, total: answer.total, result: answer.text, ...answer.data, why: input.why, who: input.who, ...checked, physical, ...trayOf(input), dice: answer.dice };
    const entry = newDatedLogEntry(root, context, "roll", hidden ? "hidden" : "public", data);
    const shownFingerprint = hidden ? sealHiddenRoll(entry, answer.text, context) : undefined;
    appendLogEntry(root, entry);
    // The oracle says whether something comes, never how it ends: a yes the rules decide, as an attack, is rolled next (T-499).
    const yes = input.oracle !== undefined && String(answer.data.answer).endsWith("yes");
    const note = yes ? "If what comes is an attack or a harm the rules decide, roll it next as they say: the oracle never says whether it lands." : undefined;
    const shown = { kind: "roll" as const, id: entry.id, text: answer.text, total: answer.total, why: input.why, who: input.who, check: input.check, physical, hidden, fingerprint: shownFingerprint, note };
    return withRealNote(context, screened ? { ...shown, screened: true } : shown);
}

/** A roll that answers: its die, the number read, its text, the dice thrown and what the log keeps of the table or the oracle. */
interface Answer
{
    /** It comes from a secret block, the master's alone. */
    secret: boolean;
    notation: string;
    total: number;
    text: string;
    dice: ThrownDie[];
    data: Record<string, unknown>;
}

/** Whether a shown roll flies in the dashboard's tray, kept in the log only when the master says it (VIEW-13). */
export function trayOf(input: { tray?: boolean; }): { tray?: boolean; }
{
    return input.tray === undefined ? {} : { tray: input.tray };
}

/**
 * A roll with whether it was rolled at the table, and what to say when the player asks whether a roll was real, once in a chat, as the core's rule left the
 * instructions for it (D-530).
 */
export function withRealNote(context: Context, given: Extract<RollOutput, { kind: "roll"; }>): RollOutput
{
    const output = context.chat?.atTable === true ? { ...given, atTable: true as const } : given;
    return firstInChat(context, "roll-real")
        ? { ...output, real: "Asked whether a roll was real: for a shown one, its numbers and reason; for a hidden one, its fingerprint. Never claim physical dice you did not roll." }
        : output;
}

/** The row of a page's table that the roll lands on, with the table and the row for the log. */
function tableAnswer(root: string, context: Context, table: string, source: FaceSource): Answer
{
    const rolled = rollPageTable(root, context, table, source);
    return { secret: rolled.secret, notation: rolled.die, total: rolled.result, text: rolled.text, dice: rolled.roll.dice, data: { table: rolled.table, row: rolled.row.label } };
}

/** The oracle's answer, read where the game system says a d100 says yes, with its odds and the answer for the log. */
function oracleAnswer(odds: string, source: FaceSource, yesOn?: OracleYes): Answer
{
    try {
        const asked = askOracle(odds, source, yesOn);
        return { secret: false, notation: "d100", total: asked.roll.total, text: asked.text, dice: asked.roll.dice, data: { oracle: asked.odds, odds: asked.chance, answer: `${asked.extreme ? "extreme " : ""}${asked.yes ? "yes" : "no"}` } };
    } catch (error) {
        throw error instanceof DiceError ? new Error(`${error.message} Nothing rolled.`) : error;
    }
}

/** The coins tossed, each face in order and the heads as the total (COIN-3). */
function tossAnswer(count: number, source: FaceSource): Answer
{
    try {
        const toss = tossCoins(count, source);
        return { secret: false, notation: toss.roll.notation, total: toss.heads, text: toss.text, dice: toss.roll.dice, data: { toss: toss.sides } };
    } catch (error) {
        throw error instanceof DiceError ? new Error(`${error.message} Nothing rolled.`) : error;
    }
}

/** A table's heading, the section of Page#Section. */
function tableHeading(table: string): string
{
    return table.slice(table.lastIndexOf("#") + 1).trim();
}
