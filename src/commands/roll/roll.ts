import { z } from "zod";
import { readTextSetting, requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { fieldsRead, numberOf } from "../../core/formula.ts";
import { appendLogEntry, readLog } from "../../core/log.ts";
import { defineCommand } from "../../core/registry.ts";
import { comparableText, sameName, valueNamed } from "../../core/text.ts";
import { readCounter } from "../../counters/index.ts";
import {
    askOracle,
    checkTargetDice,
    DiceError,
    diceProblem,
    type DiceRoll,
    type FaceSource,
    type OracleYes,
    outcomeText,
    parseNotation,
    readTarget,
    rollDice,
    sha256,
    type Target,
    type TargetOutcome,
    targetOutcome,
    type ThrownDie,
    tossCoins,
} from "../../dice/index.ts";
import { declaredKind, findPage, isPlayerCharacter, type Page, pagesWithName, type World, writePage } from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { firstInChat } from "../shared/campaign/parts.ts";
import { campaignSystem, campaignSystemWords, campaignWorld, missingSystemHint, systemWordsOf } from "../shared/campaign/world.ts";
import { packagesRolled, packagesRollName } from "../shared/packages/hooks.ts";
import { moveOnMapNote } from "../shared/places/index.ts";
import { systemNamed } from "../shared/scene/effects.ts";
import { behindTheScreen, namesNoOne, ofTheParty, screenNote, screenUp, sealHiddenRoll } from "../shared/scene/master-rolls.ts";
import { ownTurnNote } from "../shared/scene/reminders.ts";
import { copyPage, readOpenScene } from "../shared/scene/scene.ts";
import { effectiveFields, effectsOf } from "../shared/sheet/effect-layer.ts";
import { knowledgeNote } from "../shared/sheet/sheet.ts";
import { itemList } from "../shared/sheet/system-fields.ts";
import { workedFields } from "../shared/sheet/worked-out.ts";
import { signedText } from "../shared/sheet/worked-text.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { rollPageTable } from "./tables.ts";

// Faces arrive as "14,7" or "14 7" from a shell (PowerShell turns 14,7 into "14 7"), or as an array.
export const faceValues = z.preprocess(
    (value) => (typeof value === "string" ? value.split(/[\s,;]+/).filter(Boolean).map(Number) : value),
    z.array(z.number()),
);

// A name in a notation, at the start of a term: a field of the sheet of who rolls, such as athletics or sleight-of-hand (DAT-8). A hyphen inside a name is the
// name's, as in formulas (FOR-2); a die such as d20 or dF is no name.
const namePattern = /(^|[+-])(\s*)(\p{L}[\p{L}0-9]*(?:-[\p{L}0-9]+)*)/gu;
const diePattern = /^\d*d(\d+|%|F)/i;

/** What target takes, in roll and in ask (ASK-16). */
export const targetDescription = 'what the roll must reach to succeed: ">= 10" at least, "> 10" more than, "< 10" less than, "<= 10" at most; a field of who rolls in place of the number; '
    + 'after a comma, a natural face of the one die that decides alone, such as ">= 10, natural 1 fails"; the engine says whether it succeeded';

type RollOutput =
    | {
        kind: "roll";
        id: string;
        text: string;
        total: number;
        /** How the roll went against the target given (ASK-16). */
        target?: LoggedTarget;
        why?: string;
        who?: string;
        check?: string;
        physical: boolean;
        hidden: boolean;
        screened?: true;
        stranger?: true;
        fingerprint?: string;
        note?: string;
        kept?: string;
        real?: string;
        /** Rolled in the table's own chat, whose page draws a shown roll where the master marks it. */
        atTable?: true;
    }
    | { kind: "reveal"; id: string; text: string; proof: string; sha256: string; fingerprint: string; };

export const roll = defineCommand({
    name: "roll",
    description: "Roll dice and log the roll. "
        + "Give why and, if it belongs to someone, who; a roll the player sees needs check, what it is for them, while why stays yours. "
        + "With physical dice, pass the player's faces as values. hidden when the player must not see the result; left out, master-rolls decides for who is outside the party. "
        + "Instead of a notation: table, oracle or toss, in any game; keep stores dice for later, use spends one. "
        + "Give target when the roll succeeds or fails against a number: the engine says which. "
        + 'Example: notation {{roll}}, why "notice the trap", who Lena, check Notice, target ">= 10"; table "Colli di Vallerana#Incontri", why "a night on the hills", check Incontri; oracle likely, why "is the ferryman awake?"; '
        + 'toss 2, why "does the rope hold?", who Lena.',
    group: "game",
    playOnly: true,
    positionals: ["notation"],
    input: z.object({
        notation: z.string().optional().describe(
            "dice to roll: 1d20+5, 2d20kh1 (keep the highest), 4d6dl1 (drop the lowest), 2d6ro<=2 (reroll once), 1d6! (exploding), 1d10!oio (explode and implode once), 6d10>=8 (count successes), 4dF, d%; "
                + "with who, a field of their sheet stands for its value, such as {{roll}}",
        ),
        why: z.string().optional().describe("what the roll is for"),
        target: z.string().optional().describe(targetDescription),
        check: z.string().optional().describe("what the roll is, as the player sees it in the dashboard's rolls, such as Bite, Bite damage or Stealth: never what only you know"),
        who: z.string().optional().describe("character the roll belongs to, or a copy in the open scene, the damage and heals they deal too, never who takes them; leave it out only for a roll that is no one's, such as an oracle"),
        values: faceValues.optional().describe("faces rolled by the player with physical dice, separated by commas; on the command line write --values=-1,0,1 for negative faces"),
        hidden: z.boolean().optional().describe(
            "only the master sees the result; its fingerprint goes to the player only if they ask for it; left out, the master-rolls setting decides for who outside the party",
        ),
        reveal: z.string().optional().describe("id of a hidden roll whose proof to show, later"),
        keep: z.string().optional().describe("a field of who that keeps rolls for later, such as omens: the dice rolled go there, in place of what it held"),
        use: z.string().optional().describe("a kept roll to use instead of the die, as field=value, such as omens=3: the notation has one die"),
        from: z.string().optional().describe("who keeps the roll that use takes, when it is not who rolls"),
        double: z.boolean().optional().describe("roll twice the dice, never the numbers added, as a critical hit's damage: 1d8+3 rolls 2d8+3"),
        table: z.string().optional().describe(
            "a random table to roll on, as Page#Section: the first table under that heading, its die in the first header cell (d8, 2d6, d100, d66) or as big as its highest row",
        ),
        oracle: z.string().optional().describe("odds of a yes/no question, on a d100: almost certain, likely, 50/50, unlikely or small chance; why is the question asked; a double makes the answer extreme"),
        toss: z.preprocess((value) => (typeof value === "string" && /^\s*\d+\s*$/.test(value) ? Number(value) : value), z.number().int()).optional().describe(
            "how many coins to toss, 1 to 20, each heads or tails, in their order; why is the question; with physical dice, values gives 1 for heads and 2 for tails",
        ),
        tray: z.boolean().optional().describe(
            "for a shown roll, true to throw it in the dice tray of the player's dashboard too, landing on its faces; false for the list of rolls alone; left out, coins fly and dice do not",
        ),
    }),

    run(input, context): RollOutput
    {
        const root = requireCampaign(context.folder);

        if (input.reveal !== undefined) {
            if (input.notation !== undefined || input.table !== undefined || input.oracle !== undefined || input.toss !== undefined) {
                throw new Error("Give either the dice to roll, a table, the oracle or coins to toss, or the id of a hidden roll to reveal, not both.");
            }

            return revealHiddenRoll(input.reveal, root, context);
        }

        if ([input.notation, input.table, input.oracle, input.toss].filter((given) => given !== undefined).length > 1) {
            throw new Error("Give one of the dice to roll, table, oracle or toss, not more: each is a roll of its own. Nothing rolled.");
        }

        if (input.notation === undefined && input.table === undefined && input.oracle === undefined && input.toss === undefined) {
            throw new Error(
                `Give the dice to roll, for example ${sheetDiceOf(campaignSystem(root, context))}+2; or table, for a random table; oracle, for a yes/no question; or toss, for coins.`,
            );
        }

        if (input.values && input.hidden) {
            throw new Error("Physical dice are rolled by the player, so they cannot be hidden.");
        }

        if (input.notation === undefined) {
            if (input.target !== undefined) {
                throw new Error("target goes with dice to roll, not with a table, the oracle or coins: their row, answer or faces are yours to read. Nothing rolled.");
            }

            return answerRoll(input, root, context);
        }

        if (input.use !== undefined && (input.keep !== undefined || input.values !== undefined || input.hidden === true)) {
            throw new Error("A kept roll takes the place of the die: give use without keep or values, and not hidden.");
        }

        const physical = input.values !== undefined;
        // Left out, hidden follows the master-rolls setting for anyone outside the party (D-287); never for the player's dice, nor a kept roll used.
        const screened = input.hidden === undefined && !physical && input.use === undefined && behindTheScreen(root, context, input.who);
        const hidden = input.hidden === true || screened;
        const system = campaignSystem(root, context);
        const roller = rollerOf(root, context, input.who, hasNames(input.notation) || targetNames(input.target));
        // The notation as it is rolled, twice the dice for a critical hit (D-449).
        const rolled = input.double === true ? doubledDice(input.notation) : input.notation;
        const named = withSheetValues(rolled, roller, input.who, system);
        const target = input.target === undefined ? undefined : targetOf(input.target, named.notation, roller, input.who, system);
        const keeper = input.keep === undefined ? undefined : keptField(root, context, input.who, input.keep);
        const used = input.use === undefined ? undefined : keptRoll(root, context, input.from ?? input.who, input.use);
        const diceRoll = rollWith(named.notation, used, input.values ? { values: input.values } : { random: context.random });
        const check = shownCheck(input.check, hidden || physical, () => engineCheck(root, context, system, input.who, input.notation ?? "", Object.keys(named.taken)));
        const outcome = target === undefined ? undefined : targetOutcome(target, diceRoll);
        // The notation as it was given, with the values its names took from the sheet (DAT-8).
        const taken = Object.entries(named.taken).map(([field, value]) => `${field} ${roller === undefined ? value : signedText(roller.world, field, value)}`);
        const text = taken.length === 0 ? diceRoll.text : `${rolled}${diceRoll.text.slice(diceRoll.notation.length)} (${taken.join(", ")})`;
        const sheet = taken.length === 0 ? {} : { sheet: named.taken };
        const keeping = keeper === undefined ? {} : { kept: { field: keeper.field, values: diceRoll.faces } };
        const using = used === undefined ? {} : { used: { from: used.page.name, field: used.field, value: used.value } };
        const checked = check === undefined ? {} : { check };
        const reached = outcome === undefined ? {} : { target: loggedTarget(root, outcome) };
        const data = { notation: input.notation, total: diceRoll.total, result: text, ...reached, ...sheet, why: input.why, who: input.who, ...checked, physical, ...keeping, ...using, ...trayOf(input), dice: diceRoll.dice };
        const entry = newDatedLogEntry(root, context, "roll", hidden ? "hidden" : "public", data);
        const shownFingerprint = hidden ? sealHiddenRoll(entry, text, context) : undefined;

        // The page first: a page that cannot be written leaves no line in the log saying it was (KEP-2, KEP-3).
        const kept = keeper !== undefined ? keepFaces(keeper, diceRoll.faces) : used !== undefined ? takeKept(used) : undefined;
        appendLogEntry(root, entry);
        // A roll of a dying party member is their death save, which the engine writes (DIE-4, D-460).
        // A hidden roll writes nothing the player would see (review of 17 October).
        const said = input.who === undefined || hidden
            ? { lines: [], added: [] }
            : packagesRolled(root, context, {
                who: input.who,
                notation: diceRoll.notation,
                total: diceRoll.total,
                faces: diceRoll.faces,
                dice: diceRoll.dice,
                text,
                id: entry.id,
                ...checked,
                ...(input.why === undefined ? {} : { why: input.why }),
                ...reached,
            });
        const own = said.lines.length > 0 ? said.lines.join("\n") : roller === undefined ? undefined : rollerNote(roller.world, system, roller.page, campaignSystemWords(root, context), Object.keys(named.taken));
        // The system's lines take the place of the engine's note, as a death save does; the extensions' come after it (D-514).
        // A check of what the player character knows is told as knowledge (sheet-knowledge).
        const knowledge = roller !== undefined && isPlayerCharacter(roller.page) ? knowledgeNote(system, Object.keys(named.taken)) : undefined;
        const moved = hidden ? undefined : turnMoveNote(root, context, input.who);
        const turn = ownTurnNote(campaignWorld(root, context), readOpenScene(root).scene, system, campaignSystemWords(root, context), input.who);
        const note = [own, knowledge, ...said.added, said.problem, moved, turn].filter((line) => line !== undefined && line !== "").join("\n") || undefined;
        const shown = { kind: "roll" as const, id: entry.id, text, total: diceRoll.total, ...reached, why: input.why, who: input.who, check: input.check, physical, hidden, fingerprint: shownFingerprint, note, kept };
        // A who of no page may be a party member named wrongly: the master is told how to undo the screen (review of 25 October).
        const stranger = screened && input.who !== undefined && namesNoOne(root, context, input.who) ? { stranger: true as const } : {};
        return withRealNote(context, screened ? { ...shown, screened: true, ...stranger } : shown);
    },

    format(output)
    {
        if (output.kind === "reveal") {
            const tell = "Tell the player what it was for and what came out, in the story's words; give the proof only if they ask how to check it.";
            return `Hidden roll ${output.id} revealed: ${output.text}. ${tell}\nProof: ${output.proof}\nSHA-256 of the proof: ${output.sha256} (it starts with the fingerprint ${output.fingerprint})`;
        }

        const note = [output.kept, output.note, output.real].filter((line) => line !== undefined).map((line) => `\n${line}`).join("");
        const reached = output.target === undefined ? "" : `; ${targetLine(output.target, output.hidden)}`;

        if (output.hidden) {
            const screen = output.screened === true ? `. ${screenNote}` : "";
            const stranger = output.stranger === true
                ? `\n${output.who} names no page nor copy in the scene: hidden as a stranger's. If ${output.who} is of the party, roll --reveal ${output.id}, and give who as their page's name.`
                : "";
            return `Hidden roll ${output.id}, only for the master: ${output.text}${reached}${screen}${stranger}\nIts fingerprint, only if the player asks for it: ${output.fingerprint}${note}`;
        }

        const label = [output.who, output.check, output.why].filter(Boolean).join(", ");
        // The player's own dice for their character come back here, as an asked roll does through ask.
        const stake = output.physical && output.who !== undefined ? `\n${stakeNote()}` : "";
        const mark = output.atTable === true ? `\n${rollMarkNote(output.id)}` : "";
        return `${output.id} ${label ? label + ": " : ""}${output.text}${output.physical ? " (physical dice)" : ""}${reached}${stake}${mark}${note}`;
    },
});

/** A roll of who has the turn, on the map of the scene's place: to move them there first where the story moves them, the player's character too (T-333). */
function turnMoveNote(root: string, context: Context, who: string | undefined): string | undefined
{
    const { scene } = readOpenScene(root);

    if (who === undefined || scene?.turn === undefined || sameName([scene.turn], who) === undefined) {
        return undefined;
    }

    return moveOnMapNote(campaignWorld(root, context), scene, scene.turn);
}

/** The stake stated before the player's roll, which holds whatever the master rolls after it: echoed where an asked roll comes back, said where physical dice do. */
export function stakeNote(stake?: string): string
{
    const holds = "nothing you tell later undoes it, and a later roll of yours decides only what it leaves open.";
    return stake === undefined
        ? `The stake you stated before this roll holds once the outcome is known: ${holds}`
        : `The stake you stated: «${stake}». Once the outcome is known it holds as stated: ${holds}`;
}

/** At the table, what the master writes for a roll the player sees: its mark, where the page draws it. */
export function rollMarkNote(id: string): string
{
    return `In the story write [roll ${id}] where it decides: the page shows the roll there, so never write its numbers yourself.`;
}

/** The dice a game system rolls a number of its sheet with, for an example: that field's, else its first; 2d6 without them (D-280, D-514). */
export function sheetDiceOf(system: GameSystem | undefined, field?: string): string
{
    const dice = Object.entries(system?.sheetDice ?? {});
    const own = field === undefined ? undefined : dice.find(([listed]) => comparableText(listed) === comparableText(field))?.[1];
    return own ?? dice[0]?.[1] ?? "2d6";
}

/**
 * The page of who rolls, a character or a copy in the open scene, with its world; undefined when who names neither, as a free label does. Without names to
 * read, a name two pages share is a label too: the roll needs no sheet.
 */
export function rollerOf(root: string, context: Context, who: string | undefined, readsSheet: boolean): { world: World; page: Page; } | undefined
{
    if (who === undefined) {
        return undefined;
    }

    const world = campaignWorld(root, context);
    const named = pagesWithName(world, who);
    const page = readsSheet ? findPage(world, who) : named.length === 1 ? named[0] : undefined;

    if (page !== undefined) {
        return { world, page };
    }

    const { scene } = readOpenScene(root);
    const copy = scene === undefined ? undefined : sameName(Object.keys(scene.copies), who);
    return scene === undefined || copy === undefined ? undefined : { world, page: copyPage(copy, scene.copies[copy]) };
}

/** Whether a notation names a field, such as athletics in 1d20+athletics (DAT-8). */
export function hasNames(notation: string): boolean
{
    return [...notation.matchAll(namePattern)].some((match) => !diePattern.test(notation.slice((match.index ?? 0) + match[1].length + match[2].length)));
}

/** The notation with each name of a field as 0, to tell whether it is dice before a sheet is read: 1d20+athletics as 1d20+0. */
export function namesAsZero(notation: string): string
{
    return notation.replace(namePattern, (whole: string, sign: string, space: string, name: string, offset: number) => (diePattern.test(notation.slice(offset + sign.length + space.length)) ? whole : whole.replace(name, "0")));
}

/** The notation with each name of a field replaced by its value on the sheet of who rolls, effects and formulas included, and the values taken (DAT-8). */
export function withSheetValues(notation: string, roller: { world: World; page: Page; } | undefined, who: string | undefined, system: GameSystem | undefined): { notation: string; taken: Record<string, number>; }
{
    const taken: Record<string, number> = {};
    const fields = roller === undefined ? undefined : effectiveFields(roller.world, roller.page);
    const replaced = notation.replace(namePattern, (whole: string, sign: string, space: string, name: string, offset: number) => {
        if (diePattern.test(notation.slice(offset + sign.length + space.length))) {
            return whole;
        }

        // "sleight of hand": a name of several words, which a notation cannot hold.
        const words = /^\s+[A-Za-z]/.test(notation.slice(offset + whole.length));
        checkNotScore(roller, system, fields, name);
        checkSheetDice(roller, system, notation, name);
        const value = sheetValue(roller, fields, name, who, words, system);
        taken[name] = value;
        const negative = (sign === "-") !== (value < 0);
        return `${negative ? "-" : sign === "" ? "" : "+"}${Math.abs(value)}`;
    });
    return { notation: replaced, taken };
}

/** How a roll went against its target, as the log keeps it: screened when the player may see the outcome but not the number (ASK-16, D-287). */
export type LoggedTarget = TargetOutcome & { screened?: true; };

/** The outcome to log: its number behind the screen unless master-rolls says in view, or it is a number of who rolls' own sheet (ASK-16, D-287). */
export function loggedTarget(root: string, outcome: TargetOutcome): LoggedTarget
{
    return screenUp(root) && outcome.field === undefined ? { ...outcome, screened: true } : outcome;
}

/** A target as the page may see it before the roll: only that there is one behind the screen, as loggedTarget decides (ASK-16, D-287). */
export function targetBeforeRoll(root: string, target: Target): { screened: true; } | Target
{
    return screenUp(root) && target.field === undefined ? { screened: true } : target;
}

/**
 * "target >= 15: failed (the player sees only that it failed)": how a roll went, for the master, with what the player sees of it; of a hidden roll nothing,
 * as its line in the log is hidden: only the master's story tells it (T-502).
 */
export function targetLine(target: LoggedTarget, hidden = false): string
{
    const seen = hidden ? " (the player sees nothing of it but what you tell)" : ` (the player sees only that it ${target.met ? "succeeded" : "failed"}, never the number)`;
    return `${outcomeText(target)}${hidden || target.screened === true ? seen : ""}`;
}

/** Whether a target names a field of who rolls in place of its number, as "<= dex". */
export function targetNames(target: string | undefined): boolean
{
    return target !== undefined && /\p{L}/u.test(target.split(",")[0]);
}

/** The target a roll must reach (ASK-16): its number, or a field of who rolls read as the notation reads one; refused with how to write it. Nothing rolled yet. */
export function targetOf(text: string, notation: string, roller: { world: World; page: Page; } | undefined, who: string | undefined, system: GameSystem | undefined): Target
{
    const valueOf = (name: string): number => {
        if (roller === undefined) {
            throw new Error(`target "${text}" names ${name}: give who rolls, whose sheet holds it, or the number. Nothing rolled.`);
        }

        return sheetValue(roller, effectiveFields(roller.world, roller.page), name, who, false, system);
    };

    try {
        const target = readTarget(text, valueOf);
        checkTargetDice(target, notation);
        return target;
    } catch (error) {
        throw error instanceof DiceError ? new Error(`${error.message} Nothing rolled.`) : error;
    }
}

/**
 * A roll with whether it was rolled at the table, and what to say when the player asks whether a roll was real, once in a chat, as the core's rule left the
 * instructions for it (D-530).
 */
function withRealNote(context: Context, given: Extract<RollOutput, { kind: "roll"; }>): RollOutput
{
    const output = context.chat?.atTable === true ? { ...given, atTable: true as const } : given;
    return firstInChat(context, "roll-real")
        ? { ...output, real: "Asked whether a roll was real: for a shown one, its numbers and reason; for a hidden one, its fingerprint. Never claim physical dice you did not roll." }
        : output;
}

/**
 * A roll on a page's random table, of the oracle (D-503) or of coins (COIN-1): logged as any roll, hidden or shown as any roll; the row, the answer or the faces
 * are for the master to tell.
 */
function answerRoll(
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

/** Whether a shown roll flies in the dashboard's tray, kept in the log only when the master says it (VIEW-13). */
function trayOf(input: { tray?: boolean; }): { tray?: boolean; }
{
    return input.tray === undefined ? {} : { tray: input.tray };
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

/** A field that keeps rolls for later on a page (KEP-1): what keep writes to, or use takes from. */
interface KeptField
{
    world: World;
    page: Page;
    field: string;
    values: number[];
}

/** A notation with twice its dice and the same numbers, as a critical hit's damage (D-449): 1d8+3 is 2d8+3, d6+1d4 is 2d6+2d4. */
function doubledDice(notation: string): string
{
    // Any case, as the dice read: 1D8 is 1d8.
    return notation.replace(/(^|[^\w-])(\d*)(d)(\d+|%|F)/gi, (_whole, before: string, count: string, d: string, faces: string) => `${before}${(count === "" ? 1 : Number(count)) * 2}${d}${faces}`);
}

/** The field of who rolls that keep writes to (KEP-2): a page's, declared as kept rolls. */
function keptField(root: string, context: Context, who: string | undefined, field: string): KeptField
{
    if (who === undefined) {
        throw new Error(`Give who rolls, whose ${field} keeps the dice, such as who Elara. Nothing rolled.`);
    }

    return keptOn(campaignWorld(root, context), who, field);
}

/** The kept roll that use names, such as portent=3, on who keeps it (KEP-3); refused, with the numbers the field holds, when it holds no such number. */
function keptRoll(root: string, context: Context, holder: string | undefined, use: string): KeptField & { value: number; }
{
    const match = /^\s*([^=]+?)\s*=\s*([+-]?\d+)\s*$/.exec(use);

    if (match === null) {
        throw new Error(`Give use as the field and the kept number, such as ${keptExample(campaignWorld(root, context))}=3, not "${use}". Nothing rolled.`);
    }

    if (holder === undefined) {
        throw new Error(`Give who keeps the roll, with from or who, such as from Elara. Nothing rolled.`);
    }

    const world = campaignWorld(root, context);
    const kept = keptOn(world, holder, match[1]);
    const value = Number(match[2]);

    if (!kept.values.includes(value)) {
        throw new Error(`${kept.page.name} keeps no ${value} in ${kept.field}: it keeps ${kept.values.length === 0 ? "none" : kept.values.join(", ")}.${otherKeepers(world, kept, value)} Nothing rolled.`);
    }

    return { ...kept, value };
}

/**
 * A page's field of kept rolls, with the numbers it holds; refused for a copy in the scene, for a field the system does not declare as kept rolls, and for one
 * that holds something other than numbers.
 */
function keptOn(world: World, name: string, field: string): KeptField
{
    const page = findPage(world, name);

    if (page === undefined) {
        throw new Error(`There is no page named ${name} to keep rolls: kept rolls go on a character's page, not on a copy in the scene. Nothing rolled.`);
    }

    const written = Object.entries(effectiveFields(world, page)).find(([key]) => comparableText(key) === comparableText(field));

    if (declaredKind(world, field) !== "rolls") {
        throw new Error(`${notRollsText(world, field, written?.[1])} Nothing rolled.`);
    }

    const items = Array.isArray(written?.[1]) ? written[1] : written?.[1] === undefined ? [] : [written[1]];
    const wrong = items.find((item) => !Number.isFinite(numberOf(item)));

    if (wrong !== undefined) {
        throw new Error(`${field} on ${page.name} holds ${JSON.stringify(wrong)}, which is no roll: write its numbers only, such as ${field}=[14, 3]. Nothing rolled.`);
    }

    return { world, page, field: written?.[0] ?? field, values: items.map((item) => numberOf(item) as number) };
}

/** Why a field keeps no rolls: a counter or another field of the system is something else; a field of no system must first be declared as kept rolls (KEP-1). */
function notRollsText(world: World, field: string, value: unknown): string
{
    if (world.system === undefined) {
        return `${field} keeps no rolls, and the campaign has no installed game system to declare it in.${missingSystemHint(world)}`;
    }

    const kind = declaredKind(world, field) ?? (readCounter(value) === undefined ? undefined : "counter");
    return kind === undefined
        ? `${field} keeps no rolls: declare it so first, such as config, setting fields, value "${field}: rolls".`
        : `${field} is ${kind === "counter" ? "a counter" : `a field of kind ${kind}`}, not kept rolls: keep and use take a field declared as rolls${rollsExample(world)}.`;
}

/** ", such as omen": a field the system or the campaign declares as kept rolls; how to declare one when none is. */
function rollsExample(world: World): string
{
    const declared = declaredRolls(world);
    return declared === undefined ? ', which config declares, such as setting fields, value "luck: rolls"' : `, such as ${declared}`;
}

/** A field of kept rolls for an example: one the system or the campaign declares, else a neutral name (D-514). */
function keptExample(world: World): string
{
    return declaredRolls(world) ?? "omens";
}

function declaredRolls(world: World): string | undefined
{
    return Object.keys(world.system?.fields ?? {}).find((name) => declaredKind(world, name) === "rolls");
}

/** " Elara keeps 3, 4 in portent: give from Elara.": the characters whose field holds the number use asked for, when the page asked does not (KEP-3). */
function otherKeepers(world: World, kept: KeptField, value: number): string
{
    const others = world.pages.filter((page) => page !== kept.page && page.system === undefined).flatMap((page) => {
        const written = valueNamed(page.fields, kept.field);
        const values = (Array.isArray(written) ? written : written === undefined ? [] : [written]).map(numberOf).filter((number) => number !== undefined);
        return values.includes(value) ? [`${page.name} keeps ${values.join(", ")} in ${kept.field}: give from ${page.name}.`] : [];
    });
    return others.length === 0 ? "" : ` ${others.join(" ")}`;
}

/** The roll, with a kept number in place of its one die when use gives one (KEP-3). */
function rollWith(notation: string, used: { value: number; } | undefined, source: { values: number[]; } | { random(sides: number): number; }): DiceRoll
{
    if (used === undefined) {
        return rollDice(notation, source);
    }

    try {
        return rollDice(notation, { values: [used.value] });
    } catch (error) {
        // A kept number is not a face rolled now: there is nothing to roll again.
        const why = (error instanceof DiceError ? error.message : String(error)).replace(/: ask the player to roll it again\.$/, "");
        // The example with the notation's own die, as 1d6+2 for 2d6+2.
        const die = /d(\d+|%|F)/i.exec(notation)?.[1] ?? "6";
        throw new Error(`A kept roll takes the place of one die, of the kind it was rolled with: give a notation with that one die, such as 1d${die}+2 (${why}). Nothing rolled.`);
    }
}

/** Writes the dice rolled in the field of kept rolls, in place of what it held (KEP-2), and says so. */
function keepFaces(kept: KeptField, faces: number[]): string
{
    writePage(kept.world, kept.page.name, undefined, { set: { [kept.field]: faces } });
    return `${kept.page.name} keeps in ${kept.field}: ${faces.join(", ")}${kept.values.length === 0 ? "" : `, in place of ${kept.values.join(", ")}`}.`;
}

/** Takes the kept number used from its field (KEP-3), and says what is left. */
function takeKept(kept: KeptField & { value: number; }): string
{
    const left = [...kept.values];
    left.splice(left.indexOf(kept.value), 1);
    writePage(kept.world, kept.page.name, undefined, left.length === 0 ? { unset: [kept.field] } : { set: { [kept.field]: left } });
    return `${kept.value} from ${kept.page.name}'s ${kept.field} took the place of the die; ${left.length === 0 ? "none is left" : `left: ${left.join(", ")}`}.`;
}

/** Refuses a score the system shows with a modifier beside it, such as str with str-mod (DAT-2): a roll adds the modifier, and 1d20+str would add the score. */
function checkNotScore(roller: { world: World; page: Page; } | undefined, system: GameSystem | undefined, fields: Record<string, unknown> | undefined, name: string): void
{
    // Only a score with its modifier beside it, as str with str-mod; not a speed with the one written beside it (SPD-1).
    const entry = system?.sheet.flatMap((group) => group.entries).find((candidate) =>
        candidate.beside !== undefined && comparableText(candidate.field) === comparableText(name) && roller !== undefined && declaredKind(roller.world, candidate.beside) === "modifier"
    );
    const read = (field: string): unknown => Object.entries(fields ?? {}).find(([key]) => comparableText(key) === comparableText(field))?.[1];
    const modifier = entry?.beside === undefined ? undefined : numberOf(read(entry.beside));

    if (roller !== undefined && entry?.beside !== undefined && modifier !== undefined) {
        const worked = `${entry.beside} ${signedText(roller.world, entry.beside, modifier)}`;
        throw new Error(`${name} ${String(read(name))} is a score: the system ${system?.name ?? ""} works out ${worked} from it, which is what a roll adds, such as ${sheetDiceOf(system, entry.beside)}+${entry.beside}. Nothing rolled.`);
    }
}

/**
 * Refuses a number of the sheet rolled with the dice the system gives others of it, as an initiative on a plain die rolled with the dice of a check (DAT-8): a
 * slip between two of the sheet's own dice. Dice the system gives no number, as those a rule changes, pass.
 */
function checkSheetDice(roller: { page: Page; } | undefined, system: GameSystem | undefined, notation: string, name: string): void
{
    const dice = Object.entries(system?.sheetDice ?? {}).map(([field, text]) => ({ field: comparableText(field), text, key: diceKey(text) }));
    const own = dice.find((entry) => entry.field === comparableText(name));
    const thrown = own === undefined || diceProblem(namesAsZero(notation)) !== undefined ? undefined : diceKey(namesAsZero(notation));

    if (roller === undefined || own === undefined || thrown === undefined || thrown === own.key) {
        return;
    }

    const others = dice.find((entry) => entry.key === thrown && diceSidesOf(entry.text) === diceSidesOf(own.text));
    // Two numbers of different dice in one roll: whose they are is the master's to say.
    const mixed = [...notation.matchAll(namePattern)].some((match) => dice.some((entry) => entry.key === thrown && entry.field === comparableText(match[3])));

    if (others !== undefined && !mixed) {
        throw new Error(
            `The sheet of the system ${
                system?.name ?? ""
            } rolls ${name} with ${own.text}, not with ${others.text}, the dice of its other numbers: roll it with ${own.text}, the rest as it is. Where a rule changes its dice this time, give the number in place of its name. Nothing rolled.`,
        );
    }
}

/** The dice of a notation, without its numbers, to tell whether two throw the same. */
export function diceKey(notation: string): string
{
    return JSON.stringify(parseNotation(notation).filter((term) => term.kind === "dice"));
}

/** How many dice, of how many sides, the terms of a notation throw. */
function diceSidesOf(notation: string): string
{
    return parseNotation(notation).flatMap((term) => (term.kind === "dice" ? [`${term.count}d${term.sides}`] : [])).join("+");
}

/** The whole number a field holds on the sheet of who rolls; refused, with the numbers it has, when there is no sheet or it holds none. */
function sheetValue(roller: { world: World; page: Page; } | undefined, fields: Record<string, unknown> | undefined, name: string, who: string | undefined, words: boolean, system: GameSystem | undefined): number
{
    const page = roller?.page;

    if (roller === undefined || fields === undefined || page === undefined) {
        throw new Error(
            who === undefined
                ? `"${name}" is no die: to take it from a sheet, give who rolls, such as who Bruna; or give the number, such as ${sheetDiceOf(system)}+2.`
                : `There is no page named ${who}, nor a copy of that name in the open scene, to take ${name} from: give who as the name of a character, or the number in the notation.`,
        );
    }

    const value = valueNamed(fields, name);
    const number = numberOf(value);

    if (value === undefined) {
        // Only numbers: a class's martial-arts 1d6 or its features are no bonus (PRO-2).
        const numbers = workedFields(roller.world, fields).filter((worked) => numberOf(worked.value) !== undefined).map((worked) => `${worked.field} ${signedText(roller.world, worked.field, worked.value)}`);
        const has = numbers.length === 0 ? "" : ` Its numbers: ${numbers.join(", ")}.`;
        // The master's own field in the example, as athletics - 1 for athletics-1.
        const subtracted = /^(.+)-(\d+)$/.exec(name);
        const subtraction = subtracted === null ? "" : ` To subtract, put spaces around the minus, such as ${sheetDiceOf(system, subtracted[1])}+${subtracted[1]} - ${subtracted[2]}.`;
        const hyphens = words ? " A name of several words is written with hyphens, such as sleight-of-hand." : "";
        throw new Error(`${page.name} has no ${name}.${has} Give one of them, or the number, such as ${sheetDiceOf(system)}+2.${subtraction}${hyphens}${missingSystemHint(roller.world)}`);
    }

    // One value for each item of a list, as the attacks of two weapons (PRO-5): the roll takes the number of the one used.
    const list = itemList(roller.world, name);
    const first = typeof value === "string" ? /[+-]\d+/.exec(value)?.[0] : undefined;

    if (number === undefined && list !== undefined && first !== undefined) {
        throw new Error(`${name} on ${page.name} is ${JSON.stringify(value)}, one for each item in its ${list}: give the number of the one used, such as ${sheetDiceOf(system, name)}${first}.`);
    }

    if (number === undefined || !Number.isInteger(number)) {
        throw new Error(`${name} on ${page.name} is ${JSON.stringify(value)}, not a whole number: give the number in the notation.`);
    }

    return number;
}

/**
 * "Lena has Poisoned, Bless, exhaustion 1: see whether they change this roll.": the effects on who rolls that are not already in their numbers, being no more
 * than a name, and the conditions, maybe in the campaign's language (DAT-6, D-403); then the fields of their line written with ?, when they are not at zero,
 * but pools and what the roll read (DAT-8).
 */
function rollerNote(world: World, system: GameSystem | undefined, page: Page, words: Record<string, string> | undefined, taken: string[]): string | undefined
{
    const fields = effectiveFields(world, page);
    const effects = effectsOf(page).filter((effect) => effect.values.length === 0 || systemNamed(system?.conditions ?? [], effect.name, words) !== undefined);
    const read = readByRoll(system, taken);
    // Kept rolls are no number that changes a roll: use takes them; nor is a pool, as armor points, nor what the roll already holds.
    const changesRolls = (field: string): boolean => declaredKind(world, field) !== "rolls" && !isPool(system, field) && !read.has(comparableText(field));
    const marked = (system?.statusLine ?? []).filter((entry) => entry.whenSet && changesRolls(entry.field)).flatMap((entry) => {
        const value = valueNamed(fields, entry.field);
        const number = readCounter(value)?.value ?? numberOf(value);
        return number === undefined || number === 0 ? [] : [`${entry.field} ${number}`];
    });
    const all = [...effects.map((effect) => effect.name), ...marked];
    return all.length === 0
        ? undefined
        : `${page.name} has ${all.join(", ")}: if they change this roll, complete it: roll only what they add, such as one more die, and keep this one; never roll it again; a reroll of one die rolls that die alone and keeps the rest.`;
}

/** Whether a counter is a pool spent and filled again, as armor points or temporary hit points: one with a maximum, a refill or a counter it shields. */
function isPool(system: GameSystem | undefined, field: string): boolean
{
    const limits = Object.entries(system?.formulas.counters ?? {}).find(([name]) => comparableText(name) === comparableText(field))?.[1];
    const shields = Object.keys(system?.shields ?? {}).some((name) => comparableText(name) === comparableText(field));
    return shields || limits?.max !== undefined || limits?.refill !== undefined;
}

/** The fields a roll read, in its notation and through the formulas of the computed fields it named, each once, as comparable text. */
function readByRoll(system: GameSystem | undefined, taken: string[]): Set<string>
{
    const computed = new Map((system?.formulas.computed ?? []).map(([name, formula]) => [comparableText(name), formula]));
    const read = new Set<string>();
    const queue = taken.map(comparableText);

    while (queue.length > 0) {
        const field = queue.pop() as string;

        if (read.has(field)) {
            continue;
        }

        read.add(field);
        const formula = computed.get(field);
        queue.push(...(formula === undefined ? [] : fieldsRead(formula).map(comparableText)));
    }

    return read;
}

/**
 * What a roll of the master's the player sees is for their page, as check: given, or the name the engine works out; refused when nothing names it, as their page
 * never shows why, and whose alone leaves a bare number, as "Lucia 19". The player's own dice, or a hidden roll, need none.
 */
function shownCheck(check: string | undefined, unseen: boolean, named: () => string | undefined): string | undefined
{
    if (unseen || nonBlank(check)) {
        return check;
    }

    const name = named();

    if (name === undefined) {
        throw new Error("A roll the player sees needs check, what it is in the player's words beside the result: their page never shows why, and who alone leaves them a bare number. Nothing rolled.");
    }

    return name;
}

/**
 * The name the engine gives a roll without check: the packages' code that knows it, as the 5e's death save; else the first field of the sheet it reads, as the
 * player's sheet names it.
 */
function engineCheck(root: string, context: Context, system: GameSystem | undefined, who: string | undefined, notation: string, fields: string[]): string | undefined
{
    const known = who === undefined ? undefined : packagesRollName(root, context, who, notation);

    if (known !== undefined || fields.length === 0) {
        return known;
    }

    const language = readTextSetting(root, "language") ?? system?.language ?? "en";
    const words = system === undefined ? undefined : systemWordsOf(root, system, language, context)?.fields;
    const named = words === undefined ? undefined : valueNamed(words, fields[0]);
    return typeof named === "string" && named.trim() !== "" ? named : fields[0];
}

/** A table's heading, the section of Page#Section. */
function tableHeading(table: string): string
{
    return table.slice(table.lastIndexOf("#") + 1).trim();
}

/** Whether a text was given, not blank. */
export function nonBlank(text: string | undefined): boolean
{
    return text !== undefined && text.trim() !== "";
}

function revealHiddenRoll(rollId: string, root: string, context: Context): RollOutput
{
    const log = readLog(root);
    const hiddenRoll = log.find((entry) => entry.id === rollId && entry.type === "roll" && entry.visibility === "hidden");

    if (!hiddenRoll) {
        throw new Error(`There is no hidden roll with id ${rollId}.`);
    }

    const proof = String(hiddenRoll.data.proof);
    const alreadyRevealed = log.some((entry) => entry.type === "roll-revealed" && entry.data.roll === rollId);

    if (!alreadyRevealed) {
        appendLogEntry(root, newDatedLogEntry(root, context, "roll-revealed", "public", { roll: rollId, proof }));
    }

    return { kind: "reveal", id: rollId, text: String(hiddenRoll.data.result), proof, sha256: sha256(proof), fingerprint: String(hiddenRoll.data.fingerprint) };
}
