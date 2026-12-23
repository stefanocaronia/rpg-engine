// What a thing's card says of it: its page read once, as data and as text, with the packages' cards about it (API 23).
import { useEffect, useState } from "preact/hooks";
import { readView } from "../api.ts";
import type { SheetValue } from "../data.ts";
import { PackageCards } from "../packages/widgets.tsx";
import { fieldLabel, phraseLabel, shownText } from "../parts/labels.ts";
import { Markdown } from "../parts/markdown.tsx";
import { t } from "../text.ts";

/** What the character knows of a thing, or of someone, from their page. */
export interface ThingPage
{
    /** The page's text, empty for a page of data alone, null when the character knows no page of it. */
    text: string | null;
    /** What the page says of the thing as data, as damage and weight, or a spell's range (D-573, D-581). */
    data: SheetValue[];
    /** Whether it has a page of its own, which its card opens in the World's lore. */
    own: boolean;
    /** The page as the view gives it, for the packages' cards about the thing, as its page in Lore has them. */
    view?: unknown;
}

const nothingKnown: ThingPage = { text: null, data: [], own: false };

/** The page of a thing, or of someone, read once as its card opens: none until it comes. `unknown`, one known only by sight, is never asked for (T-503). */
export function useThingPage(name: string, isSomeone: boolean, unknown: boolean): ThingPage | undefined
{
    const [page, setPage] = useState<ThingPage>();

    useEffect(() => {
        if (unknown) {
            setPage(nothingKnown);
            return;
        }

        let live = true;
        readThing(name, isSomeone).then((read) => live && setPage(read), () => live && setPage(nothingKnown));

        return () => {
            live = false;
        };
    }, []);

    return page;
}

/** What the card says between its head and its verbs, which scrolls as one; `about` is the page the packages' cards are about. */
export function ThingAbout({ page, about, unknown }: { page: ThingPage | undefined; about: string; unknown: boolean; })
{
    return (
        <div class="act-body">
            {/* The packages' cards about the thing, under its head and before its data, as a weapon's silhouette. */}
            {page?.view !== undefined && <PackageCards page="item" who={about} view={page.view} />}
            {page !== undefined && page.data.length > 0 && (
                <dl class="act-data">
                    {page.data.map((value) => (
                        <div key={value.field}>
                            <dt class="eyebrow">{fieldLabel(value.field)}</dt>
                            <dd>{dataText(value)}</dd>
                        </div>
                    ))}
                </dl>
            )}
            {/* A page of data alone, as a weapon's, says no more than its data; neither, that the master said no more: the sheet's things are the character's. */}
            {page !== undefined && (hasText(page) || page.data.length === 0) && (
                <div class="act-about">
                    {hasText(page)
                        ? <Markdown text={page.text} />
                        : <p class="browse-none">{unknown ? t("You know no more of them than what you see.") : t("The master has said nothing more about it yet.")}</p>}
                </div>
            )}
        </div>
    );
}

async function readThing(name: string, isSomeone: boolean): Promise<ThingPage>
{
    const page = await readView(name);

    if (page.kind === "section") {
        // A section, as a class's feature, without its heading: the card's title names it (SYS-14).
        return { ...nothingKnown, text: page.text.replace(/^#+ [^\n]*\n/, "").trim() };
    }

    if (page.kind !== "page") {
        return nothingKnown;
    }

    const text = page.text.trim();

    // Someone known by their line alone, as a companion by their concept, is told by it; their numbers are their sheet's, in the party or in Lore.
    return isSomeone
        ? { text: text === "" ? page.headline ?? "" : text, data: [], own: true }
        : { text, data: page.sheet.flatMap((group) => group.values), own: text !== "", view: page };
}

function hasText(page: ThingPage): page is ThingPage & { text: string; }
{
    return page.text !== null && page.text !== "";
}

/** A value of a thing's data as its card reads it: yes or no for true and false, else its text with a capital. */
function dataText(value: SheetValue): string
{
    const text = value.text.trim().toLowerCase();
    return text === "true" ? t("Yes") : text === "false" ? t("No") : phraseLabel(shownText(value.text, value.kind));
}
