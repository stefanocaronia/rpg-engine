// The second step of a thing's card (D-573): on whom a verb is done, as chips and on the place's map, by a click; its button then says the whole action.
import type { ComponentChildren } from "preact";
import { useEffect, useRef, useState } from "preact/hooks";
import type { ShownGrid, ShownPlace, ShownScene } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { PlaceMap } from "../place/view.tsx";
import { t } from "../text.ts";
import { actPeople, type ActTarget, withoutFullStop } from "./acts.ts";

/** `map` is the place's, where it has one; `sentence` the action on a target, as its button says it; `onTell` sends it, or says why not. */
export function OnWhom({ place, map, scene, companions, self, sending, sentence, onTell, onClose }: {
    place?: ShownPlace | undefined;
    map: ShownGrid | undefined;
    scene?: ShownScene | undefined;
    companions: string[];
    self?: string | undefined;
    sending: boolean;
    sentence(target: ActTarget): string;
    onTell(target: ActTarget): Promise<string | undefined>;
    onClose(): void;
})
{
    const list = useRef<HTMLFieldSetElement>(null);
    const go = useRef<HTMLButtonElement>(null);
    const [target, setTarget] = useState<ActTarget | "square">();
    const [square, setSquare] = useState("");
    const [problem, setProblem] = useState<string>();
    const chosen = chosenTarget(target, square);
    const people = actPeople(place, scene, companions, self);
    const personChosen = typeof target === "object" && "person" in target ? target.person : undefined;

    // On whom is the next choice: the focus on the first of the list.
    useEffect(() => list.current?.querySelector<HTMLInputElement>("input[type=radio]")?.focus(), []);

    const choose = (one: ActTarget | "square"): void => {
        setTarget(one);
        setProblem(undefined);
    };

    const submit = async (event: Event): Promise<void> => {
        event.preventDefault();

        if (chosen !== undefined && !sending) {
            const failed = await onTell(chosen);

            if (failed !== undefined) {
                setProblem(failed);
                requestAnimationFrame(() => go.current?.focus());
            }
        }
    };

    // Enter on a choice of the list takes the player to the button that sends.
    const toButton = (event: KeyboardEvent): void => {
        if (event.key === "Enter") {
            event.preventDefault();
            go.current?.focus();
        }
    };

    const option = (key: string, one: ActTarget | "square", label: ComponentChildren, kind = "") => (
        <label key={key} class={["act-who-one", kind].filter((name) => name !== "").join(" ")}>
            <input type="radio" name="act-who" checked={sameTarget(target, one)} onChange={() => choose(one)} onKeyDown={toButton} />
            {label}
        </label>
    );

    return (
        <>
            <div class="act-body">
                <fieldset ref={list} class="act-who">
                    <legend class="eyebrow">{t("On whom")}</legend>
                    {people.map((person, index) =>
                        option(
                            `person ${index}`,
                            { person: person.name },
                            <>
                                <span class="act-who-name">
                                    {person.name}
                                    {person.count !== undefined && <span class="count">{` ×${person.count}`}</span>}
                                </span>
                                {person.square !== undefined && <span class="lm-key-square">{person.square}</span>}
                            </>,
                            [person.role, person.hostile === true ? "hostile" : ""].filter((name) => name !== "").join(" "),
                        )
                    )}
                    {option("self", "self", <span class="act-who-name">{t("Myself")}</span>, "plain")}
                    {option("none", "none", <span class="act-who-name">{t("No one in particular")}</span>, "plain")}
                    {map !== undefined && option("square", "square", <span class="act-who-name">{t("A square…")}</span>, "plain")}
                    {target === "square" && map !== undefined && (
                        <input
                            type="text"
                            class="act-square"
                            value={square}
                            maxLength={5}
                            placeholder="E4"
                            aria-label={t("The square, such as E4")}
                            onInput={(event) => setSquare(event.currentTarget.value)}
                            onKeyDown={toButton}
                        />
                    )}
                </fieldset>
                {map !== undefined && (
                    <PlaceMap
                        map={map}
                        place={place?.name ?? ""}
                        bare
                        self={self}
                        choosing={{ selected: personChosen, onChoose: (name) => choose(name === undefined ? "self" : { person: name }) }}
                        {...(target === "square" ? { picking: { selected: square.trim().toUpperCase(), onSelect: setSquare } } : {})}
                    />
                )}
            </div>
            <form class="act-bar" onSubmit={(event) => void submit(event)}>
                {problem !== undefined && <p class="act-problem" role="alert">{problem}</p>}
                <div class="act-buttons">
                    <button type="button" class="act-cancel" onClick={onClose}>{t("Cancel")}</button>
                    <button ref={go} type="submit" class="map-sheet-go act-go says" disabled={sending || chosen === undefined}>
                        {chosen === undefined ? t("Choose on whom") : withoutFullStop(sentence(chosen))}
                        {chosen !== undefined && <Icon name="send" />}
                    </button>
                </div>
            </form>
        </>
    );
}

/** On whom the player chose: undefined while nothing is, or a square not yet written. */
function chosenTarget(target: ActTarget | "square" | undefined, square: string): ActTarget | undefined
{
    if (target !== "square") {
        return target;
    }

    return square.trim() === "" ? undefined : { square: square.trim().toUpperCase() };
}

/** Whether two choices of the list are the same. */
function sameTarget(target: ActTarget | "square" | undefined, other: ActTarget | "square"): boolean
{
    if (typeof target === "object" && typeof other === "object") {
        return "person" in target && "person" in other && target.person === other.person;
    }

    return target === other;
}
