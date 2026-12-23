import { readTextSetting } from "../../../../campaign/index.ts";
import type { Context } from "../../../../core/context.ts";
import type { Asking, ButtonWords, WidgetText, WidgetValue } from "../../../../core/packages/api.ts";
import { type CodePackage, type ExtensionWords, wordIn } from "../../../../extensions/index.ts";
import type { Button, Told } from "../../asking/told.ts";
import { packageWords } from "../extensions.ts";
import { widgetCard } from "../widgets.ts";
import { packageLabel } from "./package.ts";

/**
 * How a package's code words a roll it asks (D-507): its buttons and its rule translated, what its faces mean and how they turned out, and the card of its
 * widget, read for its key and whose roll it is, refused when the package has no widget by that name.
 */
export function toldOf(root: string, context: Context, code: CodePackage, wanted: Asking, who?: string): Told
{
    const words = (text: WidgetText): string => packageText(root, code, text);
    const button = (given: ButtonWords): Button => (typeof given === "object" && "label" in given ? { name: words(given.label), note: words(given.note) } : { name: words(given) });
    const { roll, decline, rule, card, says, tones } = wanted;

    if (card !== undefined && !code.widgets.some((widget) => widget.name === card.widget)) {
        const its = code.widgets.length === 0 ? "it declares none" : `its own are ${code.widgets.map((widget) => widget.name).join(", ")}`;
        throw new Error(`The ${packageLabel(code)} asks in the card of a widget ${card.widget} it does not have: ${its}. Nothing was asked.`);
    }

    return {
        ...(roll === undefined ? {} : { roll: button(roll) }),
        ...(decline === undefined ? {} : { decline: decline === false ? false : button(decline) }),
        ...(rule === undefined ? {} : { rule: words(rule) }),
        ...(card === undefined ? {} : { card: { widget: `${code.name}.${card.widget}`, key: card.key, shows: () => widgetCard(root, context, code, card.widget, card.key, who) } }),
        ...(says === undefined ? {} : { says: (faces: number[]) => words(says(faces)) }),
        ...(tones === undefined ? {} : { tones }),
    };
}

/** The name a package's code gives a roll it would ask, as the player sees it: its roll button's words, else the title of the widget whose card asks it. */
export function askedName(root: string, code: CodePackage, wanted: Asking): string | undefined
{
    if (wanted.roll !== undefined) {
        return packageText(root, code, typeof wanted.roll === "object" && "label" in wanted.roll ? wanted.roll.label : wanted.roll);
    }

    const widget = wanted.card === undefined ? undefined : code.widgets.find((one) => one.name === wanted.card?.widget);
    return widget === undefined ? undefined : packageText(root, code, widget.title);
}

/** Words of a package in the campaign's language, by its words as a widget's are, with their {names} filled; as written where its words lack them. */
export function packageText(root: string, code: CodePackage, text: WidgetText): string
{
    let words: ExtensionWords | undefined;

    try {
        words = packageWords(code, readTextSetting(root, "language") ?? code.language);
    } catch {
        // Words that do not read leave the text as written, as validate says.
    }

    const { text: written, values } = typeof text === "string" ? { text, values: {} as Record<string, WidgetValue> } : text;
    return wordIn(words, written).replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(values, name) ? valueText(values[name]) : whole));
}

/** A package's lines for the master, cut at the most it may say in one call, with a line that says so. */
export function cappedLines(code: CodePackage, lines: string[]): string[]
{
    const kept: string[] = [];
    let length = 0;

    for (const line of lines) {
        if (kept.length === mostLines || length + line.length > mostCharacters) {
            return [...kept, `The ${packageLabel(code)} said more: cut.`];
        }

        kept.push(line);
        length += line.length;
    }

    return kept;
}

/** A value as plain text in a line of the log. */
function valueText(value: WidgetValue): string
{
    const unit = (given: string | undefined): string => (given === undefined ? "" : ` ${given}`);
    return typeof value === "number" || typeof value === "string" ? String(value) : "number" in value ? `${value.number}${unit(value.unit)}` : `${value.from}–${value.to}${unit(value.unit)}`;
}

/** The most a package says in one call, after the engine's writes or as time passes, in lines and in characters; what is more is cut, with a line. */
const mostLines = 5;

const mostCharacters = 600;
