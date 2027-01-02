// What the Packages page reads: what is here, the catalog of npm and GitHub, the campaign's library and the engine with npm's latest, each when it changes.
import { useEffect, useRef, useState } from "preact/hooks";
import { type Catalog, type EngineView, type LibraryView, type PackagesView, readCatalog, readEngine, readLibrary, readPackages, readSuggested } from "./api.ts";
import { type EngineUpdated, keepUpdate, keptUpdate } from "./engine.tsx";
import { libraryReading } from "./library.tsx";
import type { Suggested } from "./suggested.tsx";

export interface Readings
{
    view: PackagesView | undefined;
    problem: string | undefined;
    catalog: { asking: boolean; read?: Catalog; error?: string; };
    library: LibraryView | undefined;
    libraryProblem: string | undefined;
    engine: { asking: boolean; read?: EngineView; hidden?: boolean; };
    /** The engine installed here that this page is not served by yet. */
    updated: EngineUpdated | undefined;
    read(): void;
    askCatalog(fresh: boolean): void;
    askEngine(): void;
    engineUpdated(to: EngineUpdated): void;
    /** What the campaign's adventures suggest, told; nothing while it is read. */
    suggested: (Suggested & { by: string; })[] | undefined;
}

/** Read again each time the game changes (`version`). */
export function useReadings(version: number): Readings
{
    const [view, setView] = useState<PackagesView>();
    const [problem, setProblem] = useState<string>();
    const [catalog, setCatalog] = useState<Readings["catalog"]>({ asking: true });
    const [library, setLibrary] = useState<LibraryView>();
    const [libraryProblem, setLibraryProblem] = useState<string>();
    const [engine, setEngine] = useState<Readings["engine"]>({ asking: true });
    const [updated, setUpdated] = useState<EngineUpdated | undefined>(keptUpdate);
    const [suggested, setSuggested] = useState<Readings["suggested"]>();
    const reads = useRef(0);
    const catalogReads = useRef(0);
    const libraryBusy = library?.entries.some((entry) => entry.reading > 0) ?? false;

    // Only the last reading counts, as after a change made here and the one the game sends.
    const read = (): void => {
        const reading = ++reads.current;
        void readPackages().then(
            (read) => {
                if (reading === reads.current) {
                    setView(read);
                    setProblem(undefined);
                }
            },
            (error: unknown) => setProblem(error instanceof Error ? error.message : String(error)),
        );
    };

    // npm and GitHub, slower: what is here does not wait for them.
    const askCatalog = (fresh: boolean): void => {
        const reading = ++catalogReads.current;
        setCatalog((was) => ({ ...was, asking: true }));
        void readCatalog(fresh).then(
            (read) => reading === catalogReads.current && setCatalog({ asking: false, read }),
            (error: unknown) => reading === catalogReads.current && setCatalog({ asking: false, error: error instanceof Error ? error.message : String(error) }),
        );
    };

    const readShelves = (): void => {
        void readLibrary().then(
            (read) => {
                setLibrary(read);
                setLibraryProblem(undefined);
            },
            (error: unknown) => setLibraryProblem(error instanceof Error ? error.message : String(error)),
        );
    };

    // The engine and npm's latest, once: npm is asked each time. Only the game's own server has it; elsewhere its card is not shown.
    const askEngine = (): void => {
        void readEngine().then(
            (read) => {
                setEngine({ asking: false, ...(read === undefined ? { hidden: true } : { read }) });

                // A new chat brought the engine installed here: the way to it is said no more.
                if (read !== undefined && read.version === updated?.to) {
                    keepUpdate(undefined);
                    setUpdated(undefined);
                }
            },
            () => setEngine({ asking: false, hidden: true }),
        );
    };

    useEffect(read, [version]);
    useEffect(readShelves, [version]);
    useEffect(() => void readSuggested().then(setSuggested, () => setSuggested([])), [version]);
    useEffect(() => askCatalog(false), []);

    // GitHub asked to wait: the catalog is asked again once it answers, a second after its time.
    const githubAgain = catalog.read?.failed.githubAgain;

    useEffect(() => {
        if (githubAgain === undefined) {
            return undefined;
        }

        const timer = setTimeout(() => askCatalog(true), Math.max(githubAgain - Date.now(), 0) + 1000);
        return () => clearTimeout(timer);
    }, [githubAgain]);
    useEffect(askEngine, []);

    // While books are being read in their own process, their counts are read again now and then.
    useEffect(() => {
        if (!libraryBusy) {
            return;
        }

        const timer = window.setInterval(readShelves, libraryReading);
        return () => window.clearInterval(timer);
    }, [libraryBusy]);

    return { view, problem, catalog, library, libraryProblem, engine, updated, read, askCatalog, askEngine, engineUpdated: setUpdated, suggested };
}
