// Someone's or something's numbers in the print, whole, as its sheet gives them: what it is in words first, then each number with its name, then the scores
// that carry a second number beside them, in a grid.
import type { ComponentChildren } from "preact";
import type { SheetGroup, SheetValue } from "../data.ts";
import { fieldLabel, itemLabel, phraseLabel, shownText } from "../parts/labels.ts";

/** A block of numbers; `children`, what goes under its name. */
export function Numbers({ sheet, children }: { sheet: SheetGroup[]; children?: ComponentChildren; })
{
    const values = sheet.flatMap((group) => group.values).filter((value) => valueWords(value) !== "");
    const scores = values.filter((value) => value.beside !== undefined);
    const firstNumber = values.findIndex((value) => value.kind !== "text");
    const words = values.slice(0, Math.max(firstNumber, 0));
    const others = values.filter((value) => !words.includes(value) && !scores.includes(value));
    return (
        <>
            {words.length > 0 && <p class="print-kind">{words.map(valueWords).join(", ")}</p>}
            {children}
            {others.length > 0 && (
                <dl class="print-values">
                    {others.map((value) => (
                        <div key={value.field}>
                            <dt>{phraseLabel(fieldLabel(value.field))}</dt>
                            <dd class="num" dir="auto">{valueWords(value)}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {scores.length > 0 && (
                <dl class="print-scores" style={{ "--print-scores": String(Math.min(scores.length, 6)) }}>
                    {scores.map((value) => (
                        <div key={value.field}>
                            <dt>{fieldLabel(value.field)}</dt>
                            <dd class="num">
                                {shownText(value.text)} <span>({shownText(value.beside ?? "")})</span>
                            </dd>
                        </div>
                    ))}
                </dl>
            )}
        </>
    );
}

/** A value as the book says it: a list as its items, a counter as the most it holds, any other as its sheet shows it. */
export function valueWords(value: SheetValue): string
{
    if (value.items !== undefined) {
        return value.items.map((item) => itemLabel(item)).join(", ");
    }

    return value.counter?.max !== undefined ? shownText(String(value.counter.max)) : shownText(value.text, value.kind);
}
