// The game stopped (D-613): a package the campaign names cannot be used as it is, and no command of the game runs until it is fixed. In place of the game
// the page shows each one, what is wrong in the player's words, and what fixes it, done here or, for RPG Engine, on its card in Packages; the engine's words,
// written for the master, only for one fixed by hand, whose files they point into. Packages, Settings and Help stay open. Once none is left the game goes on by itself, at the next reading.
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { addSource, changePackage, type PackageOutcome, type PackageWork, readPackages } from "../api.ts";
import type { ShownStop } from "../data.ts";
import { writing } from "../kind.ts";
import { CardHead } from "../parts/card.tsx";
import { Icon, iconPath } from "../parts/icons.tsx";
import { t } from "../text.ts";
import { wishEngine } from "./engine.tsx";
import { addedText, doneText, failure } from "./outcomes.tsx";
import { PackageRow, type Said, SaidNote, WorkNote } from "./rows.tsx";

/** The stop screen: the packages that stop the game (`version`, the game as last read), and what reads the game again once one is fixed. */
export function StopScreen({ stops, version, onChanged }: { stops: ShownStop[]; version: number; onChanged(): void; })
{
    const [work, setWork] = useState<PackageWork>();
    const [said, setSaid] = useState<Said>();
    const screen = useRef<HTMLElement>(null);
    const count = useRef(stops.length);
    // Whether the player is in the screen: only then does its going move the focus.
    const inside = useRef(false);

    // While a fix goes on, whether it waits for the player's yes in a window of their computer, as the Packages page says it.
    useEffect(() => {
        if (work === undefined) {
            return;
        }

        void readPackages().then((read) => {
            const phase = read.working?.phase;

            if (phase !== undefined) {
                setWork((now) => (now === undefined || now.phase === phase ? now : { ...now, phase }));
            }
        }, () => undefined);
    }, [version]);

    // A row fixed goes; the focus it had goes to the screen's title. The screen gone, the game goes on: the focus to the section shown.
    useEffect(() => {
        const fewer = stops.length < count.current;
        count.current = stops.length;

        if (fewer && document.activeElement === document.body) {
            screen.current?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
        }
    }, [stops.length]);

    useEffect(() => () => {
        window.setTimeout(() => {
            if (inside.current && document.activeElement === document.body) {
                document.querySelector<HTMLElement>('.main-nav [aria-current="page"]')?.focus({ preventScroll: true });
            }
        });
    }, []);

    const fix = async (stop: ShownStop): Promise<void> => {
        const action = workOf(stop);

        if (work !== undefined || action === undefined) {
            return;
        }

        setSaid(undefined);
        setWork({ name: stop.package, action, phase: "working" });
        const outcome: PackageOutcome = action === "add" ? await addSource(stop.package) : await changePackage(action, stop.package);
        setWork(undefined);
        setSaid(outcome.done ? { at: stop.package, problem: false, text: `✓ ${action === "add" ? addedText(outcome.kind) : doneText(action, stop.package)}` } : failure(stop.package, action, stop.package, outcome));
        onChanged();
    };

    return (
        <section
            ref={screen}
            class="page-stack game-stopped"
            aria-labelledby="stopped-title"
            onFocusIn={() => (inside.current = true)}
            // A control fixed and gone takes the focus nowhere: the player is still here.
            onFocusOut={(event) => (inside.current = !(event.relatedTarget instanceof Node) || screen.current?.contains(event.relatedTarget) === true)}
        >
            <div class="page-head">
                <span class="page-mark">
                    <Icon name="alert" />
                </span>
                <h2 id="stopped-title" tabIndex={-1}>{t("The game is stopped")}</h2>
            </div>
            <p class="packages-lead">
                {writing()
                    ? t("Some packages of this adventure cannot be used as they are. Writing waits until you fix them, then goes on by itself.")
                    : t("Some packages of this campaign cannot be used as they are. The game waits until you fix them, then goes on by itself.")}
            </p>
            <section class="card" aria-labelledby="stopped-packages">
                <CardHead icon={iconPath("packages")} title={<h3 id="stopped-packages">{t("Packages")}</h3>} note={String(stops.length)} />
                <div class="card-body package-body">
                    <ul class="package-list">
                        {stops.map((stop) => (
                            <PackageRow
                                key={stop.package}
                                tile={stop.kind === "system" ? "dice" : "packages"}
                                tone="broken"
                                name={<bdi>{stop.package}</bdi>}
                                about={<span class="package-red">{problemText(stop)}</span>}
                                meta={stop.byHand === true ? <bdi class="package-why">{stop.problem}</bdi> : undefined}
                                actions={<StopAction stop={stop} busy={work !== undefined} onFix={() => void fix(stop)} />}
                            >
                                {work?.name === stop.package && <WorkNote work={work} />}
                                {said?.at === stop.package && <SaidNote said={said} />}
                            </PackageRow>
                        ))}
                    </ul>
                </div>
            </section>
            <p class="package-note">{t("Packages, Settings and Help work as always meanwhile.")}</p>
        </section>
    );
}

/** What fixes a package: RPG Engine updated on its card in Packages, a link; the package updated, installed, installed again or taken out, a button; by hand, none. */
function StopAction({ stop, busy, onFix }: { stop: ShownStop; busy: boolean; onFix(): void; })
{
    const name = stop.package;

    if (stop.byHand === true) {
        return null;
    }

    if (stop.remedy === "update-engine") {
        return (
            <a class="button package-button accent" href={sectionAddress("packages")} onClick={wishEngine}>
                <Icon name="update" />
                {t("Update RPG Engine")}
            </a>
        );
    }

    const [label, named, icon] = stop.remedy === "update-package"
        ? [t("Update"), t("Update {name}", { name }), "update" as const]
        : stop.remedy === "install"
        ? [t("Install"), t("Install {name}", { name }), "download" as const]
        : stop.remedy === "reinstall"
        ? [t("Install it again"), t("Install {name} again", { name }), "update" as const]
        : [t("Take out"), writing() ? t("Take {name} out of this adventure", { name }) : t("Take {name} out of this campaign", { name }), "minus" as const];
    return (
        <button type="button" class="button package-button accent" aria-label={named} aria-disabled={busy} onClick={() => !busy && onFix()}>
            <Icon name={icon} />
            {label}
        </button>
    );
}

/** What is wrong with a package that stops the game, in the player's words. */
function problemText(stop: ShownStop): string
{
    if (stop.byHand === true) {
        return t("Its files have a mistake: fix them by hand, in its own folder.");
    }

    switch (stop.remedy) {
        case "update-engine":
            return t("It is made for a newer RPG Engine.");
        case "update-package":
            return t("It was made for an older RPG Engine: it needs a newer version.");
        case "install":
            return t("It is not on this computer.");
        case "reinstall":
            return t("It does not read: install it again.");
        case "remove":
            return (writing() ? t("It does not fit this adventure as it is.") : t("It does not fit this campaign as it is."));
    }
}

/** The work of the Packages page that fixes a package: added from npm, updated, which installs it again, or taken out of the campaign. */
function workOf(stop: ShownStop): Extract<PackageWork["action"], "add" | "update" | "remove"> | undefined
{
    const works = { "install": "add", "update-package": "update", "reinstall": "update", "remove": "remove", "update-engine": undefined } as const;
    return stop.byHand === true ? undefined : works[stop.remedy];
}
