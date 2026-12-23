// What the packages show on the page, read beside the game: their widgets (D-502) and their page modules, for their cards in the pages and their own pages
// (D-511). They show as they come, so that a slow hook never holds the page back, and stay as they were when a reading of them fails.
import { useRef, useState } from "preact/hooks";
import { readModules, readWidgets } from "../api.ts";
import type { ShownModule, ShownWidget } from "../data.ts";
import { codeOfModule, preloadModules } from "./page-code.tsx";

export interface PackagesShown
{
    widgets: ShownWidget[];
    modules: ShownModule[];
    /** Whether the page modules were read once: before, a package's page cannot yet be told missing. */
    modulesRead: boolean;
    /**
     * Reads both again; the widgets wait while `hold` says a card's dice fly, as the rest of what the roll changed: a panel on the party never tells the
     * outcome of a death save before its die (D-461).
     */
    read(hold: () => boolean): void;
    /** The widgets that waited show: the dice have landed. */
    letGo(): void;
}

/** What the packages show now; what it does never changes, for a reading that lives as long as the page. */
export function usePackagesShown(): PackagesShown
{
    const [widgets, setWidgets] = useState<ShownWidget[]>([]);
    const [modules, setModules] = useState<ShownModule[]>([]);
    const [modulesRead, setModulesRead] = useState(false);
    const held = useRef<ShownWidget[] | undefined>(undefined);
    // An answer older than one shown is left out.
    const widgetReading = useRef({ asked: 0, shown: 0 });
    const moduleReading = useRef({ asked: 0, shown: 0 });

    const read = (hold: () => boolean): void => {
        const widgetsAsked = ++widgetReading.current.asked;
        void readWidgets().then((read) => {
            if (widgetsAsked <= widgetReading.current.shown) {
                return;
            }

            widgetReading.current.shown = widgetsAsked;
            // Their extensions' page code comes before a card of a roll needs it (D-510).
            preloadModules(read);

            if (hold()) {
                held.current = read;
            } else {
                held.current = undefined;
                // The same ones read again, as at most changes of the game, draw nothing anew.
                setWidgets((before) => (JSON.stringify(before) === JSON.stringify(read) ? before : read));
            }
        }, () => undefined);
        const modulesAsked = ++moduleReading.current.asked;
        void readModules().then((read) => {
            if (modulesAsked <= moduleReading.current.shown) {
                return;
            }

            moduleReading.current.shown = modulesAsked;
            preloadModules(read.map(codeOfModule));
            setModules((before) => (JSON.stringify(before) === JSON.stringify(read) ? before : read));
            setModulesRead(true);
        }, () => undefined);
    };

    const letGo = (): void => {
        const kept = held.current;
        held.current = undefined;

        if (kept !== undefined) {
            setWidgets(kept);
        }
    };

    return { widgets, modules, modulesRead, read, letGo };
}
