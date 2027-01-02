// Where the player's yes is asked in a window of their computer (D-478), which may hide behind the browser: a frame in the accent, the window drawn.
import type { ComponentChildren } from "preact";
import { t } from "../text.ts";
import { Icon } from "./icons.tsx";

/** The note, with what the window asks; `named`, whose work asks it, said first. */
export function WindowNote({ asks, named }: { asks: string; named?: ComponentChildren; })
{
    return (
        <div class="package-window" role="status">
            <Icon name="window" />
            <span>
                {named}
                <strong>{t("Answer in the window of your computer.")}</strong> {asks}
            </span>
        </div>
    );
}

/** What the window asks of a package's code. */
export function asksForCode(): string
{
    return t("It asks whether code that RPG Engine did not publish may run here. Can't see it? It is behind the browser.");
}
