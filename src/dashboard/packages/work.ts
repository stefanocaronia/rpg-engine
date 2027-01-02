// The work on the packages: one at a time, shown where it was asked while it lasts, then what came of it, and what is here read again.
import { useEffect, useRef, useState } from "preact/hooks";
import { writing } from "../kind.ts";
import { t } from "../text.ts";
import { addFile, addSource, type CatalogEntry, changeLibrary, changePackage, type PackageAction, type PackageKind, type PackageOutcome, type PackageWork, updateEngine } from "./api.ts";
import type { Asking } from "./asking.tsx";
import { keepUpdate } from "./engine.tsx";
import { plainName } from "./find.tsx";
import { addedText, doneText, engineFailure, failure } from "./outcomes.tsx";
import { rowKeys, workPlace } from "./places.ts";
import type { Readings } from "./readings.ts";
import type { Said } from "./rows.tsx";
import { setAsSuggested } from "./suggested.tsx";

/** A package's work as this page started it, before the server says it: with where it was asked. */
export type Sending = PackageWork & { at: string; };

export interface Work
{
    /** What goes on, started here or elsewhere, and what came of the last. */
    now: Sending | undefined;
    said: Said | undefined;
    /** The rows new since the last addition. */
    fresh: string[];
    add(at: string, source: string): void;
    addTheFile(file: File): void;
    change(at: string, action: PackageAction, name: string, label: string): void;
    update(at: string, name: string, label: string, entry: CatalogEntry | undefined): void;
    addToLibrary(path: string): void;
    useInCampaign(path: string, use: boolean, away: boolean): void;
    updateTheEngine(): void;
    /** Does what the player said yes to. */
    confirmed(asked: Asking): void;
}

export function usePackageWork({ view, catalog, engine, suggested, read, askCatalog, askEngine, engineUpdated }: Readings): Work
{
    const [sending, setSending] = useState<Sending>();
    const [said, setSaid] = useState<Said>();
    const before = useRef<PackageWork | undefined>(undefined);
    const mine = useRef(0);
    // The rows here before the last addition: those not among them are new.
    const known = useRef<Set<string> | undefined>(undefined);
    const work: Sending | undefined = sending ?? (view?.working === undefined ? undefined : { ...view.working, at: workPlace(view.working, view, catalog.read) });
    const busy = work !== undefined;

    // A work another page started, or this one before a reload, changes what is here: the catalog says it again once it ends.
    useEffect(() => {
        if (before.current !== undefined && view?.working === undefined && sending === undefined && Date.now() - mine.current > 3000) {
            askCatalog(true);
        }

        before.current = view?.working;
    }, [view?.working]);

    const fresh = known.current === undefined || view === undefined ? [] : rowKeys(view).filter((key) => !known.current?.has(key));

    /** One change, from where it was asked: the work shown there while it lasts, then what came of it; what is here read again, and the catalog when it changed. */
    const run = async (at: string, action: PackageWork["action"], name: string, call: () => Promise<PackageOutcome>, done: (kind?: PackageKind) => string, after?: string): Promise<void> => {
        if (busy) {
            return;
        }

        setSaid(undefined);
        setSending({ name, action, phase: "working", at });
        known.current = view === undefined ? undefined : new Set(rowKeys(view));
        const outcome = await call();
        setSending(undefined);
        const place = outcome.done && after !== undefined ? after : at;
        const added = outcome.done && action === "add" && outcome.kind !== undefined ? { added: outcome.kind } : {};
        const set = outcome.done ? setAsSuggested(suggested?.find((one) => one.source === name || plainName(one.name) === plainName(name)), outcome.suggested) : "";
        setSaid(outcome.done ? { at: place, problem: false, text: [`✓ ${done(outcome.kind)}`, set].filter((one) => one !== "").join(" "), ...added } : failure(at, action, name, outcome));
        read();

        if (outcome.done) {
            mine.current = Date.now();
            askCatalog(true);
        }
    };

    /**
     * npm's latest engine installed, as it was installed: the work said in its card while it lasts; then how a new chat, or the app opened again, takes it, kept
     * in this tab until the engine the page is served by is that one.
     */
    const updateTheEngine = async (): Promise<void> => {
        const from = engine.read?.version;

        if (busy || from === undefined) {
            return;
        }

        setSaid(undefined);
        setSending({ name: "rpg-engine", action: "engine", phase: "working", at: "engine" });
        const outcome = await updateEngine();
        setSending(undefined);

        if (outcome.done) {
            const done = { from, to: outcome.version, restart: outcome.restart };
            keepUpdate(done);
            engineUpdated({ ...done, now: true });
        } else {
            setSaid({ at: "engine", problem: true, ...engineFailure(outcome) });
            askEngine();
        }

        read();
    };

    const add = (at: string, source: string): Promise<void> => run(at, "add", source, () => addSource(source), addedText);
    const addTheFile = (file: File): Promise<void> => run("add", "add", file.name, () => addFile(file), addedText);
    const change = (at: string, action: PackageAction, name: string, label: string, after?: string): Promise<void> => run(at, action, name, () => changePackage(action, name), () => doneText(action, label), after);
    // One of data alone from GitHub, a theme or a language, is updated by adding it again from its link, in the place of the one here; npm's by npm.
    const update = (at: string, name: string, label: string, entry: CatalogEntry | undefined): Promise<void> =>
        entry !== undefined && /^https?:\/\//i.test(entry.source)
            ? run(at, "update", entry.source, () => addSource(entry.source), () => doneText("update", label))
            : change(at, "update", name, label);
    const addToLibrary = (path: string): Promise<void> =>
        run(
            "library",
            "library",
            path,
            () => changeLibrary("add", path),
            () => (writing()
                ? t("The folder is on this computer and in this adventure: its books are read now, then the co-author searches them.")
                : t("The folder is on this computer and in this campaign: its books are read now, then the master searches them.")),
        );
    // One the computer has not leaves the list once taken out: what came of it is said under the field.
    const useInCampaign = (path: string, use: boolean, away: boolean): Promise<void> =>
        run(
            `library:${path}`,
            "library",
            path,
            () => changeLibrary(use ? "add" : "remove", path),
            () => (use
                ? (writing() ? t("In this adventure: the co-author searches its books.") : t("In this campaign: the master searches its books."))
                : away
                ? (writing() ? t("{name} is out of the adventure.", { name: path }) : t("{name} is out of the campaign.", { name: path }))
                : (writing() ? t("Off in this adventure: it stays on this computer.") : t("Off in this campaign: it stays on this computer."))),
            away && !use ? "library" : undefined,
        );

    const confirmed = (asked: Asking): void => {
        if (asked.kind === "adventure") {
            void run(
                `adventure:${asked.title}`,
                "remove",
                asked.title,
                () => changePackage("remove", asked.title),
                () => (writing() ? t("{name} is out of the adventure.", { name: asked.title }) : t("{name} is out of the campaign.", { name: asked.title })),
                "adventures",
            );
        } else if (asked.kind === "library") {
            void run(
                `library:${asked.path}`,
                "library",
                asked.path,
                () => changeLibrary("forget", asked.path),
                () => t("Off this computer: the text RPG Engine read of its books is deleted; the books stay where they are."),
                "library",
            );
        } else {
            void change(asked.at, "uninstall", asked.target, asked.name, `${asked.what}s`);
        }
    };

    return {
        now: work,
        said,
        fresh,
        add: (at, source) => void add(at, source),
        addTheFile: (file) => void addTheFile(file),
        change: (at, action, name, label) => void change(at, action, name, label),
        update: (at, name, label, entry) => void update(at, name, label, entry),
        addToLibrary: (path) => void addToLibrary(path),
        useInCampaign: (path, use, away) => void useInCampaign(path, use, away),
        updateTheEngine: () => void updateTheEngine(),
        confirmed,
    };
}
