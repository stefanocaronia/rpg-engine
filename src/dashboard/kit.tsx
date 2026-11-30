// rpg-engine/page (D-510): what an extension's page code draws with, so that it looks as the page does. The page's own parts, its types and the shapes of what
// it gives each drawing; the page's tokens reach a drawing as CSS variables, and its style sheet's parts by their classes. Its types for the extensions are
// in src/page.ts, which declares these.
import type { ComponentChildren } from "preact";
import { useContext } from "preact/hooks";
import type { SheetValue, WidgetText } from "./data.ts";
import { PeopleContext } from "./packages/people.ts";
import { Drawn, Text } from "./packages/widgets.tsx";
import { NotationIcons } from "./parts/icons.tsx";
import { rollLabel } from "./parts/labels.ts";
import { Bar, Pips, ValueDrawing } from "./parts/widgets.tsx";
import { sideOf, Token } from "./sheet/party.tsx";

export { Choices } from "./packages/ask-card.tsx";
export { cardPages } from "./packages/page-code.tsx";
export { Text, Track, Value, Who } from "./packages/widgets.tsx";
export { statusIcons } from "./parts/icons.tsx";

/** A button of words, as the page's: gold for the one main action, quiet for a secondary one, danger for one that loses something. */
export function Button({ children, onClick, kind, disabled, tip }: {
    children: ComponentChildren;
    onClick(): void;
    kind?: "gold" | "quiet" | "danger" | undefined;
    /** Waiting, as while what it asked goes: it keeps the focus, and a press does nothing. */
    disabled?: boolean | undefined;
    tip?: string | undefined;
})
{
    return (
        <button
            type="button"
            class={kind === undefined ? "button" : `button ${kind}`}
            aria-disabled={disabled === true ? "true" : undefined}
            aria-description={tip}
            data-tip={tip}
            onClick={() => disabled !== true && onClick()}
        >
            {children}
        </button>
    );
}

/** A button of an icon, named by its words, which its tooltip shows. */
export function IconButton({ path, label, onClick }: { path: string; label: string; onClick(): void; })
{
    return (
        <button type="button" class="icon-button" aria-label={label} data-tip={label} onClick={onClick}>
            <Drawn path={path} kind="icon" />
        </button>
    );
}

/** An icon, a path on a grid of 24 stroked in the accent as the page's own. */
export function Icon({ path }: { path: string; })
{
    return <Drawn path={path} kind="icon" />;
}

/** The dice of a notation as the page draws them, as a d20 for 1d20+5. */
export function Dice({ notation }: { notation: string; })
{
    return <NotationIcons notation={notation} />;
}

/** Things of a list, as the page's chips. */
export function Chips({ items }: { items: WidgetText[]; })
{
    return (
        <ul class="chips">
            {items.map((item, index) => (
                <li key={index} dir="auto">
                    <Text text={item} />
                </li>
            ))}
        </ul>
    );
}

/**
 * A counter as the page's own sheet draws it, in the shape the theme gives its bars and marks: a bar with its number, a notch where each threshold starts
 * and its state in words; marks for a short one; a track for one that goes below zero. `as` asks for the bar or the marks whatever its size. The value is
 * one of a sheet, as a group's `values` and `value(field)` give it, or one made by hand: its field, its text, its counter. Named by `label`, else by its field.
 */
export function Counter({ value, label, as }: { value: SheetValue; label?: string | undefined; as?: "bar" | "marks" | undefined; })
{
    const named = label ?? rollLabel(value.field);
    // In the room it has: its bar as wide as the place given, its marks wrapping there.
    return <span class="kit-counter">{as === "bar" ? <Bar value={value} label={named} /> : as === "marks" ? <Pips value={value} label={named} /> : <ValueDrawing value={value} label={named} />}</span>;
}

/** Someone's portrait as the page draws it, the party and those at the place known by name, else their initials; large as in a sheet. */
export function Portrait({ name, large }: { name: string; large?: boolean | undefined; })
{
    const person = useContext(PeopleContext).find((one) => one.name === name) ?? { name, role: "other" as const };
    const side = sideOf(person.role);
    return <Token member={person} large={large === true} {...(side === undefined ? {} : { side })} />;
}
