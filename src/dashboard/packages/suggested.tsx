// What an extension an adventure suggests says to the player before they take it (ADV-11, D-682): its author's why, what the package does and what comes of how it is
// set, in the package's own words; or why it cannot be had. On the form of a new campaign and on the Packages page alike.
import { phraseLabel, systemNameLabel } from "../parts/labels.ts";
import { isolated, t } from "../text.ts";
import type { ShownOrigin } from "./api.ts";

/** Why a suggested extension cannot be added. */
type SuggestedProblem = { code: "away" | "missing" | "engine" | "unread"; } | { code: "old"; version: string; has: string; };

/** A suggested extension as the server tells it, in the page's language where the package has it. */
export interface Suggested extends Partial<ShownOrigin>
{
    name: string;
    title: string;
    why: string;
    note?: string;
    /** What it is added by, at the version told. */
    source?: string;
    about?: string;
    system?: string;
    asks?: true;
    /** How it comes set, each value as the reader reads it. */
    sets: { setting: string; value: string; shown: string; }[];
    /** What the package says to the player of those values. */
    says: string[];
    problem?: SuggestedProblem;
}

/** Why it cannot be added to a game of this system; undefined where it can. */
export function suggestedProblem({ problem, system }: Suggested, plays: string | undefined): string | undefined
{
    if (problem !== undefined) {
        return problem.code === "old"
            ? t("The adventure asks for its version {version}, and there is only {has}: it cannot be added.", { version: problem.version, has: problem.has })
            : {
                away: t("What it does cannot be read now, so it cannot be added: check that this computer is online, then try again."),
                missing: t("There is no extension of this name: it cannot be added."),
                engine: t("It needs a newer RPG Engine: it cannot be added."),
                unread: t("It does not say what it does in a way RPG Engine reads: it cannot be added."),
            }[problem.code];
    }

    return system !== undefined && plays !== undefined && system.toLowerCase() !== plays.toLowerCase() ? t("It is for {system}: it cannot be added to this game.", { system: systemNameLabel(system) }) : undefined;
}

/** The lines that tell it, each a line of its own: the why first, then what it installs, how it comes set, what to know of it. */
export function SuggestedWords({ told, problem }: { told: Suggested; problem?: string | undefined; })
{
    const lines = problem !== undefined ? [problem] : [
        ...(told.about === undefined ? [] : [t("It installs a package: {about}.", { about: isolated(told.about.replace(/\.$/, "")) })]),
        ...(told.sets.length === 0 ? [] : [t("Already set: {values}.", { values: told.sets.map((one) => isolated(phraseLabel(one.shown))).join(", ") })]),
        ...told.says.map(sentence),
        ...(told.note === undefined ? [] : [told.note]),
        ...(told.asks === true ? [t("RPG Engine did not publish it: a window of your computer asks for your yes first.")] : []),
    ];
    return (
        <>
            <span class="suggested-why">
                <bdi>{told.why}</bdi>
            </span>
            {lines.map((line) => (
                <span class="suggested-line" key={line}>
                    <bdi>{line}</bdi>
                </span>
            ))}
        </>
    );
}

/** On the Packages page, under an extension an adventure of the campaign suggests and it has not: who suggests it, and what to know before adding it. */
export function SuggestedNote({ told, plays }: { told: Suggested & { by: string; }; plays: string | undefined; })
{
    return (
        <span class="package-suggested">
            <strong>{t("{adventure} suggests it", { adventure: isolated(told.by) })}</strong>
            <SuggestedWords told={told} problem={suggestedProblem(told, plays)} />
        </span>
    );
}

/** How an extension just added was set, as the adventure suggests; nothing where the player had chosen already. */
export function setAsSuggested(told: Suggested | undefined, done: { by: string; set: string[]; } | undefined): string
{
    const set = told === undefined || done === undefined ? [] : told.sets.filter((one) => done.set.includes(`${one.setting} ${one.value}`));
    return set.length === 0 || done === undefined
        ? ""
        : t("It is set as {adventure} suggests: {values}. You can change it in Settings.", { adventure: isolated(done.by), values: set.map((one) => isolated(phraseLabel(one.shown))).join(", ") });
}

/** A package's words as a sentence: a capital first and a period at the end. */
function sentence(words: string): string
{
    return `${phraseLabel(words)}${/[.!?]$/.test(words) ? "" : "."}`;
}
