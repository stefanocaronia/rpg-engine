// A group of the launcher's list, the campaigns or the adventures being written (D-632): its heading with its sign and how many it holds is the button that
// folds it, its chevron saying which way; folded or not as the player left it, in this browser. A group with nothing to fold has its heading alone.
import type { ComponentChildren, RefObject } from "preact";
import { useEffect } from "preact/hooks";
import { useKeptText } from "../shell/prefs.ts";
import { t } from "../text.ts";

export function LauncherGroup({ id, title, sign, count, reveal, focus, children }: {
    /** The heading's id; its body's is this with `-body`, and where the browser keeps whether it is folded. */
    id: string;
    title: string;
    /** The group's drawing, beside its title. */
    sign: ComponentChildren;
    /** How many it lists: none while there is nothing to fold, as when it says it is empty. */
    count: number | undefined;
    /** Something in it the player must see, as what went wrong with one of its rows: it opens. */
    reveal: boolean;
    /** What takes the focus when a row of the group is gone: the button that folds it, else its heading. */
    focus: RefObject<HTMLElement | null>;
    children: ComponentChildren;
})
{
    const [kept, keep] = useKeptText(`rpg-engine.${id}`);
    const folds = count !== undefined;
    const open = !folds || kept !== "closed";

    useEffect(() => {
        if (reveal && !open) {
            keep("open");
        }
    }, [reveal]);

    return (
        <section class="launcher-group" aria-labelledby={id}>
            {folds
                ? (
                    <h2 id={id}>
                        <button
                            ref={focus as RefObject<HTMLButtonElement | null>}
                            type="button"
                            class="launcher-fold"
                            aria-expanded={open}
                            aria-controls={`${id}-body`}
                            onClick={() => keep(open ? "closed" : "open")}
                        >
                            <span class="launcher-sign">{sign}</span>
                            {title}
                            <span class="launcher-count num">{count}</span>
                            <span class="chevron-tip tip-left" aria-hidden="true" data-tip={open ? t("Close") : t("Open")}>
                                <svg class="chevron" viewBox="0 0 24 24" aria-hidden="true">
                                    <path d="M6 9.5l6 6 6-6" />
                                </svg>
                            </span>
                        </button>
                    </h2>
                )
                : (
                    <h2 id={id} ref={focus as RefObject<HTMLHeadingElement | null>} tabIndex={-1}>
                        <span class="launcher-sign">{sign}</span>
                        {title}
                    </h2>
                )}
            <div id={`${id}-body`} class="launcher-group-body" hidden={!open}>
                {children}
            </div>
        </section>
    );
}
