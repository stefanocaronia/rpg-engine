// The first question of a new campaign (T-735): a story of its own, which the master makes up with the player, or an adventure someone wrote. What follows
// fits the answer: the form at once, or the adventure first.
import type { ComponentChildren, Ref } from "preact";
import { useEffect, useRef } from "preact/hooks";
import { t } from "../text.ts";
import { BookDrawing } from "./book.tsx";
import { DieDrawing } from "./die.tsx";

export function AskStory({ back, onNew, onWritten, onBack }: {
    /** The answer the player comes back from, which takes the focus again; none as the question comes. */
    back: "new" | "written" | undefined;
    onNew(): void;
    onWritten(): void;
    onBack(): void;
})
{
    const title = useRef<HTMLHeadingElement>(null);
    const fresh = useRef<HTMLButtonElement>(null);
    const written = useRef<HTMLButtonElement>(null);

    useEffect(() => (back === "new" ? fresh : back === "written" ? written : title).current?.focus(), []);

    return (
        <div class="launcher-form" onKeyDown={(event) => event.key === "Escape" && onBack()}>
            <h2 id="launcher-new" ref={title} tabIndex={-1}>{t("New campaign")}</h2>
            <p id="launcher-asks" class="launcher-asks">{t("Which story do you want to play?")}</p>
            <div class="setup-choices" role="group" aria-labelledby="launcher-asks">
                <Answer
                    button={fresh}
                    drawing={<DieDrawing />}
                    name={t("A new story")}
                    about={t("You say what you like, and the master makes up the world around you as you play.")}
                    onChoose={onNew}
                />
                <Answer
                    button={written}
                    drawing={<BookDrawing />}
                    name={t("An adventure already written")}
                    about={t("Someone prepared its places, its people and its secrets: you choose which one, and the master runs it for you.")}
                    onChoose={onWritten}
                />
            </div>
            <div class="launcher-buttons">
                <button type="button" class="button" onClick={onBack}>{t("Back")}</button>
            </div>
        </div>
    );
}

/** An answer, large: its drawing, its name and what it means. */
function Answer({ button, drawing, name, about, onChoose }: { button: Ref<HTMLButtonElement>; drawing: ComponentChildren; name: string; about: string; onChoose(): void; })
{
    return (
        <button ref={button} type="button" class="setup-choice launcher-answer" onClick={onChoose}>
            <span class="launcher-drawing" aria-hidden="true">{drawing}</span>
            <strong>{name}</strong>
            <span>{about}</span>
        </button>
    );
}
