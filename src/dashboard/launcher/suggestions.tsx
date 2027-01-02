// The extensions the author of an adventure suggests (ADV-11, D-682): in sight over the form, each a switch, off at first, with why it is suggested, what it
// installs and what to know of it. One that cannot be had, or whose package was not read yet, has its switch off and says so.
import { Origin } from "../packages/rows.tsx";
import { type Suggested, suggestedProblem, SuggestedWords } from "../packages/suggested.tsx";
import { t } from "../text.ts";
import type { AdventureShown } from "./api.ts";
import { extensionName } from "./extras.tsx";

export function Suggestions({ suggests, told, system, chosen, waits, onChoose, onAgain }: {
    suggests: AdventureShown["suggests"];
    /** What each does; nothing while it is read. */
    told: Suggested[] | undefined;
    /** The game system chosen. */
    system: string;
    chosen: string[];
    waits: boolean;
    onChoose(chosen: string[]): void;
    /** Reads again what could not be read. */
    onAgain(): void;
})
{
    return (
        <section class="launcher-suggested" aria-labelledby="launcher-suggested">
            <h3 id="launcher-suggested" class="eyebrow">{t("Its author suggests")}</h3>
            <ul>
                {(told ?? suggests.map((one): Suggested => ({ ...one, title: one.name, sets: [], says: [] }))).map((one) => {
                    const problem = told === undefined ? t("Reading what it does…") : suggestedProblem(one, system);
                    const { source } = one;
                    const off = problem !== undefined || source === undefined;
                    const id = `launcher-suggested-${one.name.replace(/[^\w-]/g, "-")}`;
                    return (
                        <li key={one.name}>
                            <label class={off ? "launcher-extra needed" : "launcher-extra"}>
                                <input
                                    type="checkbox"
                                    role="switch"
                                    checked={source !== undefined && chosen.includes(source)}
                                    aria-disabled={off || waits}
                                    aria-labelledby={`${id}-name`}
                                    aria-describedby={id}
                                    onClick={(event) => (off || waits) && event.preventDefault()}
                                    onChange={(event) => source !== undefined && onChoose(event.currentTarget.checked ? [...chosen, source] : chosen.filter((other) => other !== source))}
                                />
                                <span class="launcher-extra-name">
                                    <strong id={`${id}-name`}>
                                        <bdi>{extensionName(one.title)}</bdi>
                                    </strong>
                                    {one.from !== undefined && <Origin from={one.from} author={one.author} />}
                                </span>
                                <span id={id} class="launcher-hint">
                                    <SuggestedWords told={one} problem={problem} />
                                </span>
                            </label>
                        </li>
                    );
                })}
            </ul>
            {told?.some((one) => one.problem?.code === "away") === true && <button type="button" class="button quiet" onClick={onAgain}>{t("Try again")}</button>}
        </section>
    );
}
