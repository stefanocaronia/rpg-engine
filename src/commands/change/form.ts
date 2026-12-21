// A form at 0 of the system's down counter (DIE-8): change ends it and takes what went past from the page's own counter
import type { Context } from "../../core/context.ts";
import { appendLogEntry } from "../../core/log.ts";
import { comparableText, valueNamed } from "../../core/text.ts";
import { readCounterText } from "../../counters/index.ts";
import type { World } from "../../pages/index.ts";
import type { GameSystem } from "../../systems/index.ts";
import { campaignWorld } from "../shared/campaign/world.ts";
import { saveEffects } from "../shared/scene/effects.ts";
import { effectiveFields, effectsOf, formField, formOf, valuesChanged, withEffects } from "../shared/sheet/effect-layer.ts";
import { counterLimits } from "../shared/sheet/worked-out.ts";
import { newDatedLogEntry } from "../shared/time/time.ts";
import { counterStep } from "./amounts.ts";
import { applyStep, type CounterHolder, holderNamed, stepNotes, type StepOutcome } from "./holder.ts";

/** What ending a form did: its lines, and the change to the page's own counter when something went past 0. */
export interface FormEnded
{
    lines: string[];
    carried?: { holder: CounterHolder; fields: Record<string, unknown>; outcome: StepOutcome; lost: number; };
}

/**
 * After a change on a form (DIE-8): where the system declares forms and the change left the form's down counter at 0, ends the form and takes what went past
 * from the page's own counter, as a druid's beast at 0 hit points. Undefined when the change left no form at 0.
 */
export function endFormAtZero(root: string, context: Context, name: string, field: string, outcome: StepOutcome, why: string | undefined, system: GameSystem | undefined): FormEnded | undefined
{
    const world = campaignWorld(root, context);
    const forms = formField(world);

    if (outcome.effect === undefined || forms === undefined || comparableText(forms) !== comparableText(field) || readCounterText(outcome.after)?.value !== 0) {
        return undefined;
    }

    const holder = holderNamed(root, world, name, field);
    const form = formOf(world, holder.page);

    if (form === undefined || form.name !== outcome.effect) {
        return undefined;
    }

    const remaining = effectsOf(holder.page).filter((effect) => effect.name !== form.name);
    const values = valuesChanged(world, holder.page, withEffects(holder.page, remaining), form);
    saveEffects(root, context, world, { page: holder.page, copy: holder.kind === "copy" }, remaining);
    const data = { page: holder.page.name, copy: holder.kind === "copy" ? true : undefined, effect: form.name, why: `${field} 0 in ${form.name}` };
    appendLogEntry(root, newDatedLogEntry(root, context, "effect-ended", holder.visibility, data));
    const ended = `${holder.page.name}: ${form.name} ended at 0 ${field}${values.length === 0 ? "" : `; ${values.join(", ")}`}.`;
    const beyond = outcome.beyond ?? 0;

    if (beyond === 0) {
        return { lines: [ended] };
    }

    const carried = carryOver(root, context, campaignWorld(root, context), { name, field, beyond, why, system });
    const line = `${holder.page.name}: ${field} ${carried.outcome.before} → ${carried.outcome.after}: ${beyond} went past 0 in ${form.name}.`;
    return { lines: [ended, line, ...stepNotes(carried.outcome)], carried };
}

/** What went past 0 in the form, taken from the page's own counter as damage is: its thresholds and its down point follow (DIE-1). */
function carryOver(
    root: string,
    context: Context,
    world: World,
    past: { name: string; field: string; beyond: number; why: string | undefined; system: GameSystem | undefined; },
): NonNullable<FormEnded["carried"]>
{
    const { name, field, beyond, why, system } = past;
    const holder = holderNamed(root, world, name, field);
    const fields = effectiveFields(world, holder.page);
    const step = counterStep({ by: -beyond }, valueNamed(fields, field), holder.page.name, field, undefined, counterLimits(world, fields, field));
    const outcome = applyStep(root, context, world, holder, field, step, why, system).outcome;
    return { holder, fields, outcome, lost: beyond };
}
