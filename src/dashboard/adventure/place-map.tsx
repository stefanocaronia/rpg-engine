// A place's map in the Places chapter (T-439): drawn where its page's block stands, as its author sees it, hidden things too. Read once it comes near the
// screen, and again as the adventure changes, so that a document of many places asks only for the maps being read.
import { useEffect, useRef, useState } from "preact/hooks";
import { readLook } from "../api.ts";
import type { PlaceEntry, ShownGrid } from "../data.ts";
import { PlacePlan } from "../place/plan.tsx";

export function EntryMap({ place }: { place: PlaceEntry; })
{
    const box = useRef<HTMLDivElement>(null);
    const [near, setNear] = useState(false);
    const [map, setMap] = useState<ShownGrid>();

    useEffect(() => {
        const watch = new IntersectionObserver((seen) => setNear(seen.some((one) => one.isIntersecting)), { rootMargin: "300px" });

        if (box.current !== null) {
            watch.observe(box.current);
        }

        return () => watch.disconnect();
    }, []);

    // The entry is another object at each reading of the document, as after a change.
    useEffect(() => {
        let live = true;

        if (near) {
            // One that cannot be read, as while its page is being written, leaves the map as it was.
            readLook(place.name).then((read) => live && read?.map !== undefined && setMap(read.map), () => undefined);
        }

        return () => void (live = false);
    }, [near, place]);

    return <div ref={box} class="adventure-map">{map !== undefined && <PlacePlan map={map} place={place.name} />}</div>;
}
