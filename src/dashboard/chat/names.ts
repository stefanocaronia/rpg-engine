// The names of the campaign's pages in the co-author's words, made links (AUT-6): each written as its page has it, a whole word, the longest first, as
// [[Locanda del Guado]] before [[Guado]]. What stands in brackets, the engine's marks and links among them, and code are left as written.
import type { LinkTo } from "../parts/markdown.tsx";

/** What the chat links in the co-author's words: the names of the pages, and where each leads. */
export interface ChatLinks
{
    names: string[];
    to: LinkTo;
}

// Code, and anything in square brackets: a link, an engine's mark as [clock Rapitori], a story's words in brackets.
const kept = /```[\s\S]*?```|`[^`\n]*`|\[\[[^\]]*\]\]|\[[^\]\n]*\]/g;

/** The text with every name of `names` it holds, as a whole word with its page's case, written as a link; a name under three letters is left as words. */
export function namesLinked(text: string, names: readonly string[]): string
{
    const pattern = namesPattern(names);

    if (pattern === undefined) {
        return text;
    }

    let linked = "";
    let at = 0;

    for (const found of text.matchAll(kept)) {
        linked += text.slice(at, found.index).replace(pattern, "[[$&]]") + found[0];
        at = found.index + found[0].length;
    }

    return linked + text.slice(at).replace(pattern, "[[$&]]");
}

/** One pattern for all the names, the longest first, each a whole word; none without a name to find. */
function namesPattern(names: readonly string[]): RegExp | undefined
{
    // A name a link cannot hold, with a bracket, a bar or a hash, stays words.
    const usable = [...new Set(names.map((name) => name.trim()))].filter((name) => [...name].length >= 3 && !/[[\]|#]/.test(name)).sort((first, second) => second.length - first.length);
    return usable.length === 0 ? undefined : new RegExp(`(?<![\\p{L}\\p{N}_])(?:${usable.map(escaped).join("|")})(?![\\p{L}\\p{N}_])`, "gu");
}

function escaped(name: string): string
{
    return name.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
