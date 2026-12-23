import { useEffect } from "preact/hooks";

/** The product's name, as the pages write it: here only (D-276). */
export const productName = "RPG Engine";

/** The tab's title: the campaign's name and the product's; a question that waits marks it, to be seen from another tab (D-455). */
export function usePageTitle(campaign: string | undefined, asked: { id: string; title: string; } | undefined): void
{
    useEffect(() => {
        const name = campaign === undefined ? productName : `${campaign} · ${productName}`;
        document.title = asked === undefined ? name : `● ${asked.title} · ${name}`;
    }, [campaign, asked?.id]);
}

/** The name of the page's own look, with no theme, as Settings offers it beside the installed themes. */
export const defaultThemeName = "Lantern";
