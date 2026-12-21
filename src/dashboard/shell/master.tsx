// The master's avatar (D-274, D-662): the one the player keeps for the campaign, the robot until they choose another (shell/avatars.ts), drawn by
// shell/avatar.tsx. It shows the master's mood (D-305), a moment's face for a little while when one comes, a face for a click on it, its eyes closed while
// the master is away. The co-author of a campaign for writing (D-627) and the launcher's robot are always the engine's own, its picture inline as before.
import { useEffect, useRef, useState } from "preact/hooks";
import type { Moment, Mood } from "../data.ts";
import { writing } from "../kind.ts";
import { moodLabel } from "../parts/mood.tsx";
import { t } from "../text.ts";
import { AvatarView } from "./avatar.tsx";
import { useChosenAvatar } from "./avatars.ts";

// A blink of the inline robot lasts this long, every few seconds: the eyes close and open again, each in the style sheet's --quick.
const blinkLength = 200;
const blinkEvery = { least: 3500, most: 7000 };

// A moment's face shows this long; one that came longer ago than its freshness was missed, and is not shown late.
const momentLength = 2200;
const momentFreshness = 10_000;

/**
 * The master: their mood; a moment, shown once when its id is new; a face for a poke; asleep while the game is away. `own`, the engine's robot whatever the
 * campaign chose, as the launcher shows it, where no campaign is.
 */
export function Master({ mood = "neutral", moment, poke, asleep = false, own = false }: { mood?: Mood; moment?: Moment; poke?: Moment; asleep?: boolean; own?: boolean; })
{
    const flash = useMoment(moment, asleep);
    // A face for a click on the master, which wakes it for a moment too.
    const poked = useMoment(poke, false);
    const shown = poked ?? (asleep ? "neutral" : flash ?? mood);
    const chosen = useChosenAvatar();
    const classes = ["master", asleep ? "asleep" : "", flash === undefined ? "" : "moment"].filter((name) => name !== "").join(" ");
    // The co-author of a campaign for writing is the same robot, by its name there (D-627).
    const label = writing()
        ? asleep ? t("The co-author, away") : mood === "neutral" ? t("The co-author") : t("The co-author, {mood}", { mood: moodLabel(mood) })
        : asleep
        ? t("The game master, away")
        : mood === "neutral"
        ? t("The game master")
        : t("The game master, {mood}", { mood: moodLabel(mood) });

    if (own || writing()) {
        return <InlineRobot shown={shown} asleep={asleep} classes={classes} label={label} />;
    }

    // Until the server says which avatars there are, an empty box as large as the master's.
    return chosen === undefined
        ? <span class="master" aria-hidden="true" />
        : <AvatarView avatar={chosen} mood={shown} asleep={asleep} moment={flash !== undefined} className={classes} label={label} />;
}

/** The small master of a question or a roll of the master's: the chosen avatar's small one, still; hidden, as the words beside it say who. */
export function SmallRobot({ className }: { className: string; })
{
    const chosen = useChosenAvatar();
    // Until the server says which avatars there are, an empty box as large as the class makes it.
    return chosen === undefined ? <span class={`avatar ${className}`} aria-hidden="true" /> : <AvatarView avatar={chosen} small className={className} />;
}

/**
 * The engine's robot inline, as the launcher and the co-author show it: the co-author holding a book and its quill where the master holds its screen
 * (D-627). One mood shows; asleep its eyes stay shut; awake, unless the player asked for less motion, it blinks now and then. The page's style sheet moves it.
 */
function InlineRobot({ shown, asleep, classes, label }: { shown: Mood; asleep: boolean; classes: string; label: string; })
{
    const holder = useRef<HTMLSpanElement>(null);
    const [markup, setMarkup] = useState<string>();
    const picture = writing() ? "/assets/master-writing.svg" : "/assets/master.svg";

    useEffect(() => {
        fetch(picture).then((response) => (response.ok ? response.text() : undefined)).then(setMarkup, () => undefined);
    }, [picture]);

    // One mood shows, the one asked for, or the neutral one when the picture has no such mood.
    useEffect(() => {
        const moods = holder.current?.querySelectorAll(".robot-mood") ?? [];
        const wanted = holder.current?.querySelector(`.robot-mood-${CSS.escape(shown)}`) ?? holder.current?.querySelector(".robot-mood-neutral");
        moods.forEach((group) => group.classList.toggle("shown", group === wanted));
        holder.current?.setAttribute("data-mood", wanted === undefined || wanted === null ? "neutral" : shown);
    }, [markup, shown]);

    // Asleep, the eyes stay shut; awake, they blink now and then.
    useEffect(() => {
        let timer: number | undefined;

        if (asleep) {
            holder.current?.classList.add("blink");
            return () => holder.current?.classList.remove("blink");
        }

        // Blinking is the one motion that never stops: none when the player asked for less.
        if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
            return;
        }

        const blink = (): void => {
            holder.current?.classList.add("blink");
            window.setTimeout(() => holder.current?.classList.remove("blink"), blinkLength);
            timer = window.setTimeout(blink, blinkEvery.least + Math.random() * (blinkEvery.most - blinkEvery.least));
        };

        timer = window.setTimeout(blink, blinkEvery.least);
        return () => window.clearTimeout(timer);
    }, [asleep, markup]);

    return markup === undefined
        ? <span class="master" aria-hidden="true" />
        : <span ref={holder} class={classes} role="img" aria-label={label} dangerouslySetInnerHTML={{ __html: markup }} />;
}

/** The face of a moment while it shows: a new one, by its id, that is not stale, and never while asleep. */
function useMoment(moment: Moment | undefined, asleep: boolean): Mood | undefined
{
    const [flash, setFlash] = useState<Mood>();

    useEffect(() => {
        const stale = moment?.at !== undefined && Date.now() - Date.parse(moment.at) > momentFreshness;

        if (moment === undefined || stale || asleep) {
            return;
        }

        setFlash(moment.mood);
        const timer = window.setTimeout(() => setFlash(undefined), momentLength);
        return () => window.clearTimeout(timer);
    }, [moment?.id]);

    return flash;
}
