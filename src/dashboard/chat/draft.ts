// The player's words to the master as they write them, kept while the chat changes place in the page: a key draws again only what reads them, never the page.
import { useEffect, useState } from "preact/hooks";

export interface Draft
{
    read(): string;
    write(text: string): void;
    /** Tells `reader` of each change, until the function it returns is called. */
    follow(reader: () => void): () => void;
}

export function makeDraft(): Draft
{
    const readers = new Set<() => void>();
    let words = "";
    return {
        read: () => words,
        write: (text) => {
            words = text;
            readers.forEach((reader) => reader());
        },
        follow: (reader) => {
            readers.add(reader);
            return () => readers.delete(reader);
        },
    };
}

/** What the draft reads, by what `of` takes of it, drawn again as that changes. */
export function useDraft<Read>(draft: Draft, of: (words: string) => Read): Read
{
    const [read, setRead] = useState(() => of(draft.read()));

    useEffect(() => {
        const follow = (): void => setRead(() => of(draft.read()));
        follow();
        return draft.follow(follow);
    }, [draft]);

    return read;
}
