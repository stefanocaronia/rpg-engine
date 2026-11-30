// What a roll must reach and how it went (ASK-16, D-600): the comparison and its number, in signs as ≥ 15 and in words as at least 15; the outcome, success or
// failure, with the face that decided alone; behind the master's screen only that there is a target, and then the outcome alone. Never the colour alone: an
// outcome has its sign and its word.
import type { AskedTarget, RollTarget } from "../data.ts";
import { numberText, t } from "../text.ts";
import { Icon } from "./icons.tsx";
import { fieldLabel } from "./labels.ts";

/** A target whose number the player sees: its comparison, its number, the faces that decide alone, and the field of who rolls it was read from. */
export type SeenTarget = Exclude<AskedTarget, { screened: true; }>;

const signs: Record<SeenTarget["operator"], string> = { ">=": "≥", ">": ">", "<": "<", "<=": "≤" };

/** The target the player may see, when the number is theirs to see; none behind the screen. */
export function seenTarget(target: AskedTarget | RollTarget | undefined): SeenTarget | undefined
{
    return target === undefined || "screened" in target ? undefined : target;
}

/** A target in signs, as ≥ 15. */
export function targetSigns(target: SeenTarget): string
{
    return `${signs[target.operator]} ${numberText(target.value)}`;
}

/** A target in words, as "at least 15", or "at most 13 (Dexterity)" for a number read from the sheet of who rolls. */
export function targetWords(target: SeenTarget): string
{
    const value = numberText(target.value);
    const words = target.operator === ">="
        ? t("at least {value}", { value })
        : target.operator === ">"
        ? t("more than {value}", { value })
        : target.operator === "<"
        ? t("less than {value}", { value })
        : t("at most {value}", { value });
    return target.field === undefined ? words : `${words} (${fieldLabel(target.field)})`;
}

/** How a roll went, in words: "Success", "Failure · natural 1" when a face decided alone. */
export function outcomeWords(target: RollTarget): string
{
    return [target.met ? t("Success") : t("Failure"), target.natural === undefined ? undefined : t("natural {value}", { value: target.natural })].filter((part) => part !== undefined)
        .join(" · ");
}

/** Before the roll, what it must reach, in a line: "Target: at least 15 · a natural 20 succeeds", or that the master keeps it hidden. */
export function askedTargetWords(target: AskedTarget): string
{
    const seen = seenTarget(target);

    if (seen === undefined) {
        return t("Against a target the master keeps hidden");
    }

    const faces = seen.faces.map((face) => (face.succeeds ? t("a natural {value} succeeds", { value: face.face }) : t("a natural {value} fails", { value: face.face })));
    return [t("Target: {target}", { target: targetWords(seen) }), ...faces].join(" · ");
}

/**
 * The target before a roll, under the question: its signs and its field, with the faces that decide alone; the words for a screen reader and the tooltip. Behind
 * the screen, that the master keeps it hidden.
 */
export function AskedTargetLine({ target }: { target: AskedTarget; })
{
    const seen = seenTarget(target);
    const words = askedTargetWords(target);
    return (
        <p class="asked-target" title={words}>
            <Icon name="target" />
            <span aria-hidden="true">
                {seen === undefined ? words : (
                    <>
                        <span class="target-signs" dir="ltr">{targetSigns(seen)}</span>
                        {seen.field !== undefined && <span class="target-field">{fieldLabel(seen.field)}</span>}
                        {seen.faces.map((face) => (
                            <span key={face.face} class={face.succeeds ? "target-face met" : "target-face missed"}>
                                {face.succeeds ? t("a natural {value} succeeds", { value: face.face }) : t("a natural {value} fails", { value: face.face })}
                            </span>
                        ))}
                    </>
                )}
            </span>
            <span class="visually-hidden">{words}</span>
        </p>
    );
}

/**
 * The outcome of a roll as a mark: a tick and Success in the party's colour, a cross and Failure in the danger's; the face that decided in the tooltip. Hidden
 * from a screen reader, as whoever draws it says the outcome in its own words.
 */
export function OutcomeMark({ target, className }: { target: RollTarget; className?: string; })
{
    const words = outcomeWords(target);
    return (
        <span class={[className ?? "outcome", target.met ? "met" : "missed"].join(" ")} title={words} aria-hidden="true">
            <Icon name={target.met ? "check" : "close"} />
            {target.met ? t("Success") : t("Failure")}
        </span>
    );
}
