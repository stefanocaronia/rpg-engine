// What the player writes or pastes in a field that takes a link.

/** A link as the player means it: a path copied with its quotes without them; an address copied without its scheme, as github.com/someone/an-adventure, as https, and http too. */
export function givenLink(written: string): string
{
    return written.trim().replace(/^"(.*)"$/, "$1").replace(/^http:\/\//i, "https://").replace(/^(?=[\w-]+(?:\.[\w-]+)+\/)/, "https://");
}
