// An adventure's sign in the launcher's list, where a campaign has its d20: a book drawn flat in the d20's manner, its cover in the adventures' violet, a gold
// compass star on it, its pages curling round the spine and a gold ribbon hanging out of them. Seen, never heard: the card says what it is.

export function AdventureBook()
{
    return (
        <span class="launcher-die launcher-book" aria-hidden="true">
            <BookDrawing />
        </span>
    );
}

/** The book alone, as the adventures' heading shows it too. */
export function BookDrawing()
{
    return (
        <svg viewBox="0 0 100 100" focusable="false" aria-hidden="true">
            <path class="book-ribbon" d={ribbon} />
            <path class="book-cover" d={cover} />
            <path class="book-pages" d={pages} />
            <path class="book-lines" d={lines} />
            <path class="book-star" d={star} />
        </svg>
    );
}

// The book standing, seen face on: its cover with the spine at the start, the block of its pages along the bottom, curled round the spine; the ribbon under
// the pages, its notched end out of them; the spine's fold and a leaf line; a four-pointed star in the cover's middle.
const cover = "M18 74V14A10 10 0 0 1 28 4H84V64H30A12 10 0 0 0 18 74Z";
const pages = "M84 64H30A12 10 0 0 0 30 84H84Z";
const ribbon = "M63 78V97L71 92.5L79 97V78Z";
const lines = "M30 4V64 M34 74H84";
const star = "M57 17L62 29L74 34L62 39L57 51L52 39L40 34L52 29Z";
