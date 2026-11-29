// A link that leaves the page for the web, in a new tab: the arrow out after its words, bound to the last of them, and the same said to a screen reader. In
// words it is the page's link, in the accent and underlined (`.out-link`); with a class of its own, as `.button`, it keeps that shape and takes the arrow alone.
import type { ComponentChildren } from "preact";
import { t } from "../text.ts";
import { Icon } from "./icons.tsx";

/**
 * A link to an address of the web, opened in a new tab; `class` for one drawn as a button or a chip, whose words are not the page's text; `address` for one whose
 * words are an address, written left to right whatever the page's language, its arrow with it.
 */
export function OutLink({ href, class: shape, address = false, label, describedBy, children }: {
    href: string;
    class?: string;
    address?: boolean;
    label?: string;
    describedBy?: string;
    children: ComponentChildren;
})
{
    return (
        <a class={shape ?? "out-link"} href={href} target="_blank" rel="noopener noreferrer" dir={address ? "ltr" : undefined} aria-label={label} aria-describedby={describedBy}>
            {children}
            <span class="out-mark">
                {/* A word joiner: the arrow never goes to a line of its own. */}
                {"\u2060"}
                <Icon name="external" />
                <span class="visually-hidden">{` ${t("(opens in a new tab)")}`}</span>
            </span>
        </a>
    );
}
