// What starts the player's action (D-495): a thing's name of the sheet, or someone's (T-503), as a button that opens its card where the page has the player's
// actions; else as it was.
import { type ComponentChildren, createContext } from "preact";
import { useContext } from "preact/hooks";
import type { ActVerb, ShownPerson } from "../data.ts";
import { statusMarks } from "../parts/status.tsx";
import { t } from "../text.ts";
import { type ActStart, type SheetActions, type SomeoneStart, verbLabel } from "./acts.ts";

/** What the page lets the player do with the sheet and the people (D-495): the verbs of the sheet's lists, and how an action starts. */
export interface PlayerActs
{
    actions: SheetActions;
    start(act: ActStart, opener: HTMLElement | SVGElement): void;
}

/** The player's actions where the page has them: none for a system that names none, and the page is as it was. */
export const PlayerActsContext = createContext<PlayerActs | undefined>(undefined);

/** The verbs of each thing of the sheet shown, by thingVerbs (D-581 (D)): none outside a sheet, where a name keeps the verbs of its own list. */
export const ThingVerbsContext = createContext<ReadonlyMap<string, ActVerb[]> | undefined>(undefined);

/** The player's actions, when the page has them. */
export function usePlayerActs(): PlayerActs | undefined
{
    return useContext(PlayerActsContext);
}

/**
 * A thing's name that opens its card (D-495): what it is, then its verbs; with none, only what it is. Its tooltip names its verbs; `page`, the thing's page
 * when the name shown is another; `facts`, what the sheet says of it; `icon`, its kind's, at its card's head; `said`, what a screen reader hears after it.
 */
export function ActName({ verbs, item, page, facts, document, image, icon, said = "", children }: {
    verbs: ActVerb[];
    item: string;
    page?: string;
    facts?: string[];
    document?: true;
    image?: { file: string; version: number; } | undefined;
    /** The icon of the thing's kind, by the system's value-icons. */
    icon?: string | undefined;
    said?: string;
    children: ComponentChildren;
})
{
    const acts = usePlayerActs();
    // The click opens the card: the tooltip names what can be done there, a screen reader the thing and what the sheet says of it.
    const title = verbs.length === 0 ? undefined : verbs.map(verbLabel).join(" · ");
    const start = {
        verbs,
        item,
        ...(page === undefined ? {} : { page }),
        ...(facts === undefined ? {} : { facts }),
        ...(document === undefined ? {} : { document }),
        ...(image === undefined ? {} : { image }),
        ...(icon === undefined ? {} : { icon }),
    };
    return (
        <button type="button" class={verbs.length === 0 ? "act reads" : "act"} data-tip={title} aria-label={`${item}${said}`} onClick={(event) => acts?.start(start, event.currentTarget)}>
            {children}
        </button>
    );
}

/** Someone as the page shows them where their name is: their side, token and what is seen on them; the name itself goes apart, as the page writes it. */
export type SomeoneShown = Pick<ShownPerson, "role" | "image" | "icon" | "hostile" | "stranger" | "effects" | "inactive" | "down" | "downMark" | "dead">;

/**
 * Someone's name that opens their card (T-503), where the page has the player's actions: who they are, what the character knows of them, and their
 * page; else the name as it is. `name`, as the page shows them, a stranger's by what is seen.
 */
export function SomeoneName({ name, person, children }: { name: string; person: SomeoneShown; children: ComponentChildren; })
{
    const acts = usePlayerActs();

    if (acts === undefined) {
        return <>{children}</>;
    }

    const title = t("Open {name}'s card", { name });
    return (
        <button
            type="button"
            class="act someone"
            data-name={name}
            data-tip={title}
            aria-label={title}
            aria-haspopup="dialog"
            onClick={(event) => acts.start(someoneStart(name, person), event.currentTarget)}
        >
            {children}
        </button>
    );
}

/** What someone's card starts from: their name as shown, their token, and what is seen of them as words, their side and the marks of their state. */
export function someoneStart(name: string, person: SomeoneShown): SomeoneStart
{
    const side = person.role === "companion" ? [t("Companion")] : person.hostile === true ? [t("Hostile")] : [];
    const marks = statusMarks({ effects: person.effects, inactive: person.inactive, down: person.down, dead: person.dead, downMark: person.downMark }, true);
    return {
        someone: name,
        role: person.role,
        ...(person.image === undefined ? {} : { image: person.image }),
        ...(person.icon === undefined ? {} : { icon: person.icon }),
        ...(person.hostile === true ? { hostile: true } : {}),
        ...(person.stranger === true ? { stranger: true } : {}),
        facts: [...side, ...marks.map((mark) => mark.label)],
    };
}
