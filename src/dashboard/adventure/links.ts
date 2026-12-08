// Where the co-author's words lead (AUT-6): each name of the adventure's document to its entry in the document, as #/adventure/people/Bertoldo, for the
// chat of a campaign for writing to link the pages it names.
import { useEffect, useRef, useState } from "preact/hooks";
import { sectionAddress } from "../address.ts";
import { readAdventure } from "../api.ts";
import type { ChatLinks } from "../chat/names.ts";
import type { AdventureDocument } from "../data.ts";
import { foldedText } from "../text.ts";

/** Each page of the document by its name, to its entry in its chapter; the secrets' chapter only repeats the pages, and leads nowhere of its own. */
export function entryLinks(document: AdventureDocument): ChatLinks
{
    const addresses = new Map<string, string>();
    const names: string[] = [];

    for (const chapter of document.chapters) {
        for (const entry of chapter.id === "secrets" ? [] : chapter.entries) {
            if (!addresses.has(foldedText(entry.name))) {
                addresses.set(foldedText(entry.name), sectionAddress("adventure", chapter.id, entry.name));
                names.push(entry.name);
            }
        }
    }

    return { names, to: (name) => addresses.get(foldedText(name)) };
}

/** The document's links, read again whenever the game changes (`version`), only while `on`, as in a campaign for writing; none before the first reading. */
export function useEntryLinks(version: number, on: boolean): ChatLinks | undefined
{
    const [links, setLinks] = useState<ChatLinks>();
    const reads = useRef(0);

    useEffect(() => {
        const reading = ++reads.current;

        if (!on) {
            setLinks(undefined);
            return;
        }

        // A reading that fails keeps the links last read: the chat's words stay as they are.
        readAdventure().then((document) => reading === reads.current && document !== undefined && setLinks(entryLinks(document)), () => undefined);
    }, [version, on]);

    return links;
}
