import { z } from "zod";
import { requireCampaign } from "../../campaign/index.ts";
import type { Context } from "../../core/context.ts";
import { appendLogEntry, readLog } from "../../core/log.ts";
import { defineCommand } from "../../core/registry.ts";
import { sameName } from "../../core/text.ts";
import { DiceError, type DiceRoll, rollDice, sha256, targetOutcome } from "../../dice/index.ts";
import { isPlayerCharacter } from "../../pages/index.ts";
import { campaignSystem, campaignSystemWords, campaignWorld } from "../shared/campaign/world.ts";
import { faceValues } from "../shared/dice/input.ts";
import { rollMarkNote, stakeNote } from "../shared/dice/notes.ts";
import { hasNames, rollerOf, sheetDiceOf, withSheetValues } from "../shared/dice/sheet-numbers.ts";
import { loggedTarget, targetDescription, targetLine, targetNames, targetOf } from "../shared/dice/target.ts";
import { packagesRolled } from "../shared/packages/hooks.ts";
import { moveOnMapNote } from "../shared/places/index.ts";
import { behindTheScreen, namesNoOne, screenNote, sealHiddenRoll } from "../shared/scene/master-rolls.ts";
import { ownTurnNote } from "../shared/scene/reminders.ts";
import { readOpenScene } from "../shared/scene/scene.ts";
import { knowledgeNote } from "../shared/sheet/shown/index.ts";
import { signedText } from "../shared/sheet/worked-text.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { answerRoll, trayOf, withRealNote } from "./answers.ts";
import { engineCheck, shownCheck } from "./check.ts";
import { keepFaces, keptField, keptRoll, takeKept } from "./kept.ts";
import type { RollOutput } from "./output.ts";
import { rollerNote } from "./roller-note.ts";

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
    allOrNothing: true,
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

/** A notation with twice its dice and the same numbers, as a critical hit's damage (D-449): 1d8+3 is 2d8+3, d6+1d4 is 2d6+2d4. */
function doubledDice(notation: string): string
{
    // Any case, as the dice read: 1D8 is 1d8.
    return notation.replace(/(^|[^\w-])(\d*)(d)(\d+|%|F)/gi, (_whole, before: string, count: string, d: string, faces: string) => `${before}${(count === "" ? 1 : Number(count)) * 2}${d}${faces}`);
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
