// Whether something installed has an update, for the dot on Packages in the side bar and the phone's menu: RPG Engine and the campaign's packages, npm asked at
// most once a day and the versions here read now, as the page opens and never waited for; the Packages page, which reads its catalog, says its own count once it has it.
import { useEffect, useRef, useState } from "preact/hooks";
import { type EngineView, readEngine, readPackageUpdates } from "../api.ts";
import { t } from "../text.ts";
import { keptUpdate } from "./engine.tsx";

/** What the page knows of updates: RPG Engine as its card reads it, how many updates there are, and how the Packages page says its own count. */
export interface PackageUpdates
{
    engine: EngineView | undefined;
    count: number;
    onCount(count: number): void;
}

export function usePackageUpdates(): PackageUpdates
{
    const [engine, setEngine] = useState<EngineView>();
    const [count, setCount] = useState(0);
    // Once the Packages page said its count, what was read as the page opened is old.
    const said = useRef(false);

    useEffect(() => {
        const asked = Promise.all([
            readEngine().catch(() => undefined),
            readPackageUpdates().then((newer) => newer.length, () => 0),
        ]);
        void asked.then(([read, packages]) => {
            setEngine(read);

            if (!said.current) {
                setCount(packages + (engineUpdate(read) === undefined ? 0 : 1));
            }
        });
    }, []);

    const onCount = (counted: number): void => {
        said.current = true;
        setCount(counted);
    };

    return { engine, count, onCount };
}

/** The updates in words, for a screen reader, beside the section's name. */
export function updatesText(count: number): string
{
    return count === 1 ? t("an update available") : t("{count} updates available", { count });
}

/** The newer RPG Engine this page installs, as its card offers it: none for a development link or another install, nor once installed here. */
function engineUpdate(engine: EngineView | undefined): string | undefined
{
    return engine?.update === true && engine.install === "global" && engine.latest !== keptUpdate()?.to ? engine.latest : undefined;
}
