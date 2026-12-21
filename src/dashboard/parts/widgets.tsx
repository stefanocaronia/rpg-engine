// The widgets of a value (D-273, D-284): pips, a bar, a track centred on zero, a number's progress, chips or a list of sentences; each says its value in words
// for a screen reader.
import { useContext } from "preact/hooks";
import { thingKey } from "../acts/acts.ts";
import { ActName, ThingVerbsContext, usePlayerActs } from "../acts/names.tsx";
import type { Member, SheetValue } from "../data.ts";
import { numberText, systemWord, t } from "../text.ts";
import { ChangedMark, isChanged } from "./changed.tsx";
import { Coins } from "./coins.tsx";
import { besideLabel, burnsLabel, effectEndLabel, effectLabel, effectName } from "./game-words.ts";
import { itemLabel, phraseLabel, shownText } from "./labels.ts";
import { fewMarks, mostMarks, progressShare, trackPlaces, widgetOf } from "./layout.ts";

// Below this share of its maximum a bar is low: hatched, not only red.
const low = 0.25;

// A list with an item of so many words is of sentences, as "advantage on saving throws against poison": lines, not chips.
const sentenceWords = 5;

/** A value drawn by its kind, with its text beside it when the drawing alone does not say it. */
export function ValueDrawing({ value, label, fields }: { value: SheetValue; label: string; fields?: ReadonlySet<string>; })
{
    switch (widgetOf(value)) {
        case "pips":
            return <Pips value={value} label={label} />;
        case "bar":
            return <Bar value={value} label={label} />;
        case "track":
            return <Track value={value} label={label} />;
        case "progress":
            return <Progress value={value} label={label} />;
        case "list":
            return <Chips value={value} fields={fields} />;
        default:
            // Money as its coins (D-431).
            return value.coins !== undefined && value.coins.length > 0 ? <Coins coins={value.coins} /> : <span class={value.text.length > 40 ? "text" : "num"}>{shownText(value.text, value.kind)}</span>;
    }
}

/** A counter as marks, one for each; past a few, its number after them, as a bar's. */
export function Pips({ value, label }: { value: SheetValue; label: string; })
{
    const { value: current, max = 0 } = value.counter ?? { value: 0 };
    const pips = (
        <span class="pips" role="img" aria-label={`${label}: ${t("{value} of {max}", { value: current, max })}`}>
            {Array.from({ length: Math.min(max, mostMarks) }, (_, index) => <span key={index} class={index < current ? "pip on" : "pip"} />)}
        </span>
    );
    return max <= fewMarks ? pips : (
        <span class="bar-line marks-line">
            {pips}
            <span class="num" aria-hidden="true">{shownText(value.text, value.kind)}</span>
        </span>
    );
}

/**
 * A counter as a bar, its number after it. The counter a fight follows has a notch where each threshold of the system starts on it, with its rule in the
 * tooltip, and once it is no longer full its state in the system's words, as hurt, in the danger's colour past their half.
 */
export function Bar({ value, label }: { value: SheetValue; label: string; })
{
    const { value: current, max = 0 } = value.counter ?? { value: 0 };
    const share = max === 0 ? 0 : Math.min(1, Math.max(0, current / max));
    // A threshold at an end of the bar, as 0, is no place on it: its rule is said all the same.
    const thresholds = value.thresholds ?? [];
    const notches = thresholds.filter((threshold) => threshold.value > 0 && threshold.value < max);
    const rules = thresholds.map((threshold) => t("{rule} at {value}", { rule: systemWord("words", threshold.rule) ?? threshold.rule, value: numberText(threshold.value) }));
    const state = value.state === undefined || current >= max ? undefined : { ...value.state, word: phraseLabel(itemLabel(value.state.word)) };
    const spoken = [value.text, state?.word, ...rules].filter((part) => part !== undefined).join(", ");
    return (
        <span class="bar-line" data-tip={rules.length === 0 ? undefined : rules.join("\n")}>
            <span class={share < low ? "bar low" : "bar"} role="meter" aria-label={label} aria-valuemin={0} aria-valuemax={max} aria-valuenow={current} aria-valuetext={spoken}>
                <span class="fill" style={{ "--fill": String(share) }} />
                {notches.map((threshold) => <span key={threshold.rule} class="bar-notch" style={{ "--at": String(threshold.value / max) }} />)}
            </span>
            <span class="num">{shownText(value.text, value.kind)}</span>
            {state !== undefined && <span class={state.wound === undefined ? "bar-state" : `bar-state ${state.wound}`} aria-hidden="true">{state.word}</span>}
        </span>
    );
}

/** A number on its way to the next mark, as the experience toward the next level: the number, what the next mark needs, a bar under them (D-284). */
export function Progress({ value, label }: { value: SheetValue; label: string; })
{
    return (
        <span class="progress-line">
            <span class="progress-first">
                <span class="num">{shownText(value.text, value.kind)}</span>
                {besideLabel(value) !== undefined && <span class="progress-next">{shownText(besideLabel(value) ?? "")}</span>}
            </span>
            <ProgressBar value={value} label={label} />
        </span>
    );
}

/** The bar of a number's progress, in the accent, never low: it is no resource that runs out. */
export function ProgressBar({ value, label }: { value: SheetValue; label: string; })
{
    const progress = value.progress ?? { value: 0, from: 0, to: 0 };
    const said = [value.text, besideLabel(value)].filter((part) => part !== undefined).join(", ");
    return (
        <span class="bar progress" role="progressbar" aria-label={label} aria-valuemin={progress.from} aria-valuemax={progress.to} aria-valuenow={progress.value} aria-valuetext={said}>
            <span class="fill" style={{ "--fill": String(progressShare(progress)) }} />
        </span>
    );
}

/** A counter that goes below zero, such as momentum: a track from its minimum to its maximum, filled from zero to its value. */
export function Track({ value, label }: { value: SheetValue; label: string; })
{
    const counter = value.counter ?? { value: 0 };
    const places = trackPlaces(counter);
    const style = { "--from": String(Math.min(places.zero, places.value)), "--to": String(Math.max(places.zero, places.value)), "--zero": String(places.zero) };
    return (
        <span class="bar-line">
            <span class="num limit">{shownText(String(counter.min ?? 0))}</span>
            <span class="track" role="meter" aria-label={label} aria-valuemin={counter.min} aria-valuemax={counter.max} aria-valuenow={counter.value} aria-valuetext={value.text} style={style}>
                <span class="fill" />
                <span class="zero" />
            </span>
            <span class="num">{shownText(value.text, value.kind)}</span>
        </span>
    );
}

/** A list as chips, or as lines when it is of sentences; what the character's parts add to it apart, with where it comes from (PRO-7). */
export function Chips({ value, fields }: { value: SheetValue; fields?: ReadonlySet<string>; })
{
    return (
        <span class="chips-block">
            <Items items={value.items ?? []} icons={value.icons} pages={value.pages} field={value.field} fields={fields} />
            {value.always && (
                <span class="always">
                    <span class="always-from">{t("Always, from {sources}", { sources: value.always.from.map((source) => itemLabel(source)).join(` ${t("and")} `) })}</span>
                    <Items items={value.always.items} pages={value.always.pages} field={value.field} fields={fields} />
                </span>
            )}
        </span>
    );
}

/**
 * A list's items, each a button that acts when the system names verbs for its field (D-495), or, in a list of pages, that opens its page to read (SYS-14);
 * a thing with the icon of its kind before its name.
 */
function Items({ items, icons, pages, field, fields }: { items: string[]; icons?: string[] | undefined; pages?: string[] | undefined; field: string; fields?: ReadonlySet<string>; })
{
    const acts = usePlayerActs();
    const verbs = acts?.actions[field];
    // A thing's verbs are the same wherever the sheet has it (D-581 (D)); outside a sheet, those of the list.
    const verbsOf = useContext(ThingVerbsContext);
    const acting = verbs !== undefined && verbs.length > 0;
    const sentences = items.some((item) => item.trim().split(/\s+/).length >= sentenceWords);
    return (
        <ul class={[sentences ? "notes" : "chips", acting ? "acting" : ""].filter((name) => name !== "").join(" ")}>
            {items.map((item, index) => {
                const label = itemLabel(item, fields);
                const page = pages?.[index] === "" ? undefined : pages?.[index];
                // An item is only a name: one of a page of the game system the campaign changed has the asterisk after it (D-564).
                const icon = icons?.[index] === "" ? undefined : icons?.[index];
                const named = (
                    <>
                        {icon !== undefined && <KindIcon path={icon} />}
                        {label}
                    </>
                );
                return (
                    <li key={item}>
                        {acting
                            ? <ActName verbs={verbsOf?.get(thingKey(item)) ?? verbs} item={label} page={page ?? item} icon={icon}>{named}</ActName>
                            : page !== undefined && acts !== undefined
                            ? <ActName verbs={[]} item={label} page={page} icon={icon}>{named}</ActName>
                            : named}
                        {isChanged(item) && <ChangedMark />}
                    </li>
                );
            })}
        </ul>
    );
}

/** Someone's effects as tags, each with its end; past `most`, how many more. */
export function Effects({ effects, most }: { effects: Member["effects"]; most?: number; })
{
    const shown = most === undefined ? effects : effects.slice(0, most);
    const others = effects.slice(shown.length).map((effect) => effectLabel(effect)).join(", ");
    // Where few fit (`most`), one with a drawing is its icon alone, its words in its tooltip and for a screen reader (D-516); else its icon before its words.
    return effects.length === 0 ? null : (
        <span class="effects">
            {shown.map((effect) =>
                effect.icon !== undefined && most !== undefined
                    ? (
                        <span key={effect.text} class="effect icon-only" role="img" aria-label={effectLabel(effect)} data-tip={effectLabel(effect)}>
                            <EffectIcon path={effect.icon} />
                        </span>
                    )
                    : (
                        <span key={effect.text} class={effect.icon === undefined ? "effect" : "effect with-icon"} title={effectLabel(effect)}>
                            {effect.icon !== undefined && <EffectIcon path={effect.icon} />}
                            {effectName(effect.name)}
                            {effect.end && most === undefined ? <span class="end">{`· ${effectEndLabel(effect.end)}`}</span> : null}
                            {/* What burns says how many of what it spends are left, as torches. */}
                            {effect.burns && most === undefined ? <span class="end">{`· ${burnsLabel(effect.name, effect.burns)}`}</span> : null}
                        </span>
                    )
            )}
            {/* How many more, +1 in a page written from right to left too, the others' words in its tooltip and its name. */}
            {effects.length > shown.length && <span class="effect more" dir="ltr" role="img" aria-label={others} data-tip={others}>{`+${numberText(effects.length - shown.length)}`}</span>}
        </span>
    );
}

/** The drawing of an effect, a path on a grid of 24 stroked as the page's icons. */
/** The icon of a thing's kind, before its name, by the system's value-icons: the words' colour, as the plain one of a carried thing. */
export function KindIcon({ path }: { path: string; })
{
    return (
        <svg class="icon kind-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d={path} />
        </svg>
    );
}

function EffectIcon({ path }: { path: string; })
{
    return (
        <svg class="effect-icon" viewBox="0 0 24 24" aria-hidden="true">
            <path d={path} />
        </svg>
    );
}
