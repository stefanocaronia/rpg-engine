import { stringify } from "yaml";
import type { CardAsked, Context } from "../../../../core/context.ts";
import { appendLogEntry } from "../../../../core/log.ts";
import type { Asked, Game, Rolled, RollFor, WidgetText } from "../../../../core/packages/api.ts";
import { files } from "../../../../core/store.ts";
import { rollDice } from "../../../../dice/index.ts";
import type { CodePackage } from "../../../../extensions/index.ts";
import { change } from "../../../change/change.ts";
import { isCheckDice } from "../../asking/options.ts";
import { askedRoll } from "../../asking/roll.ts";
import { tonesOf } from "../../asking/told.ts";
import type { AskResult } from "../../asking/types.ts";
import { playedOnly } from "../../campaign/play-only.ts";
import { behindTheScreen, sealHiddenRoll } from "../../scene/master-rolls.ts";
import { newDatedLogEntry } from "../../time/time.ts";
import { addEffect, endEffect, setPackageFields } from "./changes.ts";
import { createPackagePage } from "./create.ts";
import { statePath } from "./state.ts";
import { packageText, toldOf } from "./texts.ts";
import { gameViewOf } from "./view.ts";

/**
 * The game as a package's code reaches it (D-436, D-505, D-514): what a widget reads, the dice, asking the player, its own state, the fields it may write and
 * the log; nothing else is written. A command's or time's game writes nothing once the call is stopped (ASK-9); a hook's finishes what the engine began.
 */
export function gameOf(root: string, context: Context, code: CodePackage, options: { asked?: AskedInCommand; hook?: boolean; } = {}): Game
{
    const view = gameViewOf(root, context, code);
    const asked = options.asked ?? {};

    const live = (): void => {
        if (options.hook !== true && context.signal?.aborted === true) {
            throw new Error("The call was stopped: nothing more is written.");
        }
    };

    return {
        ...view,
        roll: (notation, by) => {
            if (by !== undefined) {
                live();
                return rollFor(root, context, notation, by, (text) => packageText(root, code, text));
            }

            const rolled = rollDice(notation, { random: context.random });
            return { notation: rolled.notation, total: rolled.total, faces: rolled.faces, dice: rolled.dice, text: rolled.text };
        },
        set: (page, values, why) => {
            live();
            setPackageFields(root, context, code, page, values, why);
        },
        create: (page, why) => {
            live();
            return createPackagePage(root, context, page, why);
        },
        addEffect: (page, effect, why) => {
            live();
            return addEffect(root, context, page, effect, why);
        },
        endEffect: (page, effect, why) => {
            live();
            return endEffect(root, context, page, effect, why);
        },
        change: (page, field, amount, why) => {
            live();
            // By, to or spend alone, as the kit's types say: never a recipe or faces, which code written by hand could slip in.
            const { by, to, spend } = amount as { by?: unknown; to?: unknown; spend?: unknown; };
            const result = playedOnly(change).run(change.input.parse({ page, field, by, to, spend, why }), context);

            if (result instanceof Promise) {
                throw new Error("game.change changes a counter or money at once: give it by, to or spend. Nothing changed.");
            }

            return change.format(result);
        },
        ask: (wanted) => {
            // Refused at once, never as a promise a hook lets go.
            if (options.hook === true) {
                throw new Error("ask waits for the player, and a hook is called at once, never waiting: ask from a command of the package instead.");
            }

            return (async () => {
                live();
                const { who, question, check, notation, target } = wanted;
                const told = toldOf(root, context, code, wanted, who);
                asked.card = told.card ?? asked.card;
                const checks = [{ label: packageText(root, code, check.trim()), notation }];
                // Its own rolled hook knows the roll by its check as written here (D-505).
                const mine = { ...told, asker: { package: code.package, check } };
                const result = await askedRoll(root, context, askedQuestion(packageText(root, code, question), check, notation), checks, who, mine, target);

                // What the core's ask would tell the master after the roll, the hooks' lines too, for the command's text.
                if (result.kind === "roll") {
                    asked.notes = [...(asked.notes ?? []), ...[result.knowledge, ...(result.notes ?? [])].filter((line) => line !== undefined)];
                }

                return askedOf(result);
            })();
        },
        state: {
            read: view.state.read,
            write: (value) => {
                live();
                files().write(statePath(root, code), `# The state of the ${code.kind === "system" ? "game system" : "extension"} ${code.package}, kept by its code.\n${stringify(value, { lineWidth: 0 })}`);
            },
        },
        log: (text, visibility = "hidden") => {
            live();
            // An extension's line as it always was; a system's of its own kind.
            const entry = code.kind === "system" ? newDatedLogEntry(root, context, "system", visibility, { system: code.name, text }) : newDatedLogEntry(root, context, "extension", visibility, { extension: code.name, text });
            appendLogEntry(root, entry);
        },
    };
}

/** What a command's game.ask left for after it: the card of its last question, and the lines the core's ask would add after each roll. */
export interface AskedInCommand
{
    card?: CardAsked;
    notes?: string[];
}

/**
 * A roll for who, as the master's for them (D-287, D-505): a line in the log, in view for the party and behind the screen for anyone else as master-rolls says;
 * the player's physical dice, given as their faces, always in view.
 */
function rollFor(root: string, context: Context, notation: string, by: RollFor, words: (text: WidgetText) => string): Rolled
{
    const rolled = rollDice(notation, by.values === undefined ? { random: context.random } : { values: by.values });
    const physical = by.values !== undefined;
    const hidden = !physical && behindTheScreen(root, context, by.who);
    const checked = by.check === undefined ? {} : { check: by.check };
    const says = by.says === undefined ? {} : { says: words(by.says(rolled.faces)) };
    const tones = tonesOf(by.tones?.(rolled.faces), rolled.faces);
    const entry = newDatedLogEntry(root, context, "roll", hidden ? "hidden" : "public", {
        notation: rolled.notation,
        total: rolled.total,
        result: rolled.text,
        ...says,
        ...tones,
        why: by.why,
        who: by.who,
        ...checked,
        physical,
        dice: rolled.dice,
    });

    if (hidden) {
        sealHiddenRoll(entry, rolled.text, context);
    }

    appendLogEntry(root, entry);
    return { notation: rolled.notation, total: rolled.total, faces: rolled.faces, dice: rolled.dice, text: rolled.text, id: entry.id, hidden };
}

/** The question of a roll asked, refused without words, a check's name or dice (ASK-2). */
function askedQuestion(question: string, check: string, notation: string): string
{
    if (question.trim() === "" || check.trim() === "" || !isCheckDice(notation)) {
        const dice = isCheckDice(notation) ? "" : `: ${notation} are no dice`;
        throw new Error(`Give ask the question, what is at stake either way, the check's name, such as Stealth, and its dice, such as 2d6+1${dice}. Nothing was asked.`);
    }

    return question.trim();
}

/** What ask answered, as a package's code gets it. */
function askedOf(result: AskResult): Asked
{
    switch (result.kind) {
        case "roll": {
            // How it went against the target given, when one was (ASK-16).
            const reached = result.target === undefined ? {} : { met: result.target.met, ...(result.target.natural === undefined ? {} : { natural: result.target.natural }) };
            return { rolled: { id: result.id, total: result.total, faces: result.faces, text: result.text, ...reached } };
        }

        case "changed":
            return { declined: true };
        case "said":
            return { said: result.words };
        default:
            return { inWords: "asked" in result ? result.asked : "", physical: result.kind === "physical" || result.kind === "dice in words" };
    }
}
