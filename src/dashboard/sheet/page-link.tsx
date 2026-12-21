// A card of the sheet that leads to one of the game system's own pages (T-573): a link with the page's icon and title, to the page asked for whom the sheet
// shows, as #/pkg/<package>/<page>/<who>. None while the system's module comes, once it broke, or when it has no such page.
import { useContext } from "preact/hooks";
import { packagePageAddress } from "../address.ts";
import type { SheetCards } from "../data.ts";
import { codeOfModule, ModulesContext, ownPageIn, usePageModule } from "../packages/page-code.tsx";
import { Drawn } from "../packages/widgets.tsx";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";

/** The system's page a group's card links to, as the system's sheet-cards says, by the group's name as the sheet has it. */
export function linkedPage(cards: SheetCards | undefined, group: string): string | undefined
{
    return cards?.pages[group];
}

/** The link to the system's page, for whom; nothing until the page is there. */
export function PageLink({ page, who }: { page: string; who: string; })
{
    const system = useContext(ModulesContext).find((module) => module.kind === "system");
    const owner = system === undefined ? undefined : codeOfModule(system);
    const own = ownPageIn(usePageModule(owner), page);

    if (owner === undefined || own === undefined || own instanceof Error) {
        return null;
    }

    return (
        <a class="group-page" href={packagePageAddress(owner.extension, page, who)} aria-label={t("Open in {section} ({who})", { section: own.title, who })}>
            {own.icon === undefined ? <Icon name="packages" /> : <Drawn path={own.icon} kind="icon" />}
            <span class="group-page-words" dir="auto">{t("Open in {section}", { section: own.title })}</span>
            <Icon name="fold" />
        </a>
    );
}
