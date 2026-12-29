// The names of the print: where each page of the adventure and of the game system stands in the book, and a name in a text with the number of its page, the
// first time an entry says it. The numbers come once the pages are counted (pages.ts).
import { type ComponentChildren, createContext } from "preact";
import { useContext } from "preact/hooks";
import type { AdventurePrint } from "../data.ts";
import { systemNameLabel } from "../parts/labels.ts";
import { InlineText, Markdown, type TextPieces } from "../parts/markdown.tsx";
import { foldedText, numberText, t } from "../text.ts";

/** Where things stand in the book, each by the id its place has. */
export interface BookNames
{
    /** A page of the adventure or of the system it uses, by its name. */
    of(name: string): string | undefined;
    /** A secret, by its page and its name; those of a page, in their order. */
    secret(page: string, name: string): string | undefined;
    secretsOf(page: string): string[];
    /** Whether a name is a page of the game system, whose words are the system's in the page's language. */
    isSystem(name: string): boolean;
}

export const Names = createContext<BookNames>({ of: () => undefined, secret: () => undefined, secretsOf: () => [], isSystem: () => false });

/** The page each id stands on, from 1; empty until they are counted. */
export const PageNumbers = createContext<ReadonlyMap<string, number>>(new Map());

/** The names of a print, each thing with the id of its place: an adventure's own page wins over the system's of the same name. */
export function bookNames({ chapters, used, secrets }: Pick<AdventurePrint, "chapters" | "used" | "secrets">): BookNames
{
    const byName = (names: string[], idOf: (index: number) => string): Map<string, string> => new Map(names.map((name, index): [string, string] => [foldedText(name), idOf(index)]).reverse());
    const own = byName(chapters.flatMap((chapter) => chapter.entries).map((entry) => entry.name), entryId);
    const system = byName(used.map((one) => one.name), systemId);
    const hidden = secrets.map((secret, index) => ({ page: foldedText(secret.page), name: foldedText(secret.name), id: `secret-${index + 1}` }));
    return {
        of: (name) => own.get(foldedText(name)) ?? system.get(foldedText(name)),
        secret: (page, name) => hidden.find((one) => one.page === foldedText(page) && one.name === foldedText(name))?.id,
        secretsOf: (page) => hidden.filter((one) => one.page === foldedText(page)).map((one) => one.id),
        isSystem: (name) => !own.has(foldedText(name)) && system.has(foldedText(name)),
    };
}

/** The ids of the adventure's entries, counted through all the chapters, and of the game system's pages. */
export function entryId(index: number): string
{
    return `entry-${index + 1}`;
}

export function systemId(index: number): string
{
    return `system-${index + 1}`;
}

/** The number of the page something stands on, leading there: in brackets with its word beside a name, alone at the end of the line of what is `listed`. */
export function PageNumber({ to, listed }: { to: string; listed?: string; })
{
    const page = useContext(PageNumbers).get(to);
    // As wide as a number until the pages are counted, so that counting them moves little.
    const number = page === undefined ? "00" : numberText(page);
    const words = t("p. {page}", { page: number });
    return listed === undefined
        ? <a class="print-page" href={`#${to}`}>{`(${words})`}</a>
        : <a class="print-page bare" href={`#${to}`} aria-label={`${listed}, ${words}`}>{number}</a>;
}

/** The words of a page's name: the system's own in the page's language. */
export function nameWords(name: string, names: BookNames): string
{
    return names.isSystem(name) ? systemNameLabel(name) : name;
}

/**
 * How an entry's texts are drawn, its facts and its page's text in their order: each name with its page the first time the entry says it, never its own; each
 * secret in a box, a place of its own; the page's `map` where its block stands.
 */
export function usePieces(self: string, map?: () => ComponentChildren): TextPieces
{
    const names = useContext(Names);
    const said = new Set([foldedText(self)]);
    const secrets = names.secretsOf(self);
    return {
        link: (target, words) => {
            const [name = "", part] = target.split("#").map((piece) => piece.trim());
            const to = (part === undefined ? undefined : names.secret(name, part)) ?? names.of(name);
            const shown = foldedText(words) === foldedText(name) ? nameWords(name, names) : words;
            const key = foldedText(target);

            if (to === undefined || said.has(key)) {
                return <bdi>{shown}</bdi>;
            }

            said.add(key);
            return (
                <>
                    <bdi>{shown}</bdi> <PageNumber to={to} />
                </>
            );
        },
        ...(map === undefined ? {} : { map }),
        secret: (title, body) => (
            <div class="print-secret-place">
                <aside class="print-secret">
                    <p class="print-secret-head" id={secrets.shift()} dir="auto">
                        <Lock />
                        <b>{title === "" ? t("For the game master alone") : title}</b>
                    </p>
                    {body}
                </aside>
            </div>
        ),
    };
}

/** A page's text in the book. */
export function BookText({ text, pieces }: { text: string; pieces: TextPieces; })
{
    return text.trim() === "" ? null : <Markdown text={text} pieces={pieces} />;
}

/** A line of an entry's own data: what it is, then its words, each with its links; nothing without them. */
export function Fact({ name, values, pieces }: { name: string; values: string[] | undefined; pieces: TextPieces; })
{
    const said = (values ?? []).filter((value) => value.trim() !== "").map(countedFirst);
    return said.length === 0 ? null : (
        <p class="print-fact">
            <b>{name}</b>{" "}
            <span dir="auto">
                <InlineText text={said.join("; ")} pieces={pieces} />
            </span>
        </p>
    );
}

/** An item of a list as it is read, how many before what: 2 × Torch, where the page writes [[Torch]] 2. */
export function countedFirst(item: string): string
{
    return item.trim().replace(/^(\[\[[^\]]+\]\])\s+(\d+)$/, "$2 × $1");
}

/** The lock of what the game master alone reads: its box is told apart in black and white too. */
export function Lock()
{
    return (
        <svg class="print-lock" viewBox="0 0 24 24" aria-hidden="true">
            <path d="M6 11V8a6 6 0 0 1 12 0v3M5 11h14v9H5Z" />
        </svg>
    );
}
