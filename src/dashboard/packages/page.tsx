// A package's own pages (D-511): at #/pkg/<package>/<name>, the page's head with its title and icon, its whole inside drawn by the package's page code, told
// whom its address asks it for; and the links to them in the package's row of Packages, by their titles.
import { useContext, useEffect, useRef } from "preact/hooks";
import { packagePageAddress, sectionAddress } from "../address.ts";
import type { ShownModule } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { codeOfModule, ExtensionRoot, ModulesContext, ownPageIn, ownPageMissing, pagePropsOf, usePageModule, useWidgetData } from "./page-code.tsx";
import { Drawn, WidgetsContext } from "./widgets.tsx";

// Whether the player moved in the page since it loaded: a package's page opened then takes the focus to its title.
let moved = false;

if (typeof window !== "undefined") {
    window.addEventListener("hashchange", () => {
        moved = true;
    }, { once: true });
}

/**
 * A package's page by its package and name, once its module came, for whom its address names; the focus on its title as it opens. Nothing while its module
 * comes; a module that did not load says so in the page, with its error and whose it is. An address of a page no package has, once the modules are read,
 * opens Packages in its place.
 */
export function PackagePage({ name, page, who, modulesRead }: { name: string | undefined; page: string | undefined; who: string | undefined; modulesRead: boolean; })
{
    const module = useContext(ModulesContext).find((one) => one.package === name);
    const owner = module === undefined ? undefined : codeOfModule(module);
    const loaded = usePageModule(owner);
    const title = useRef<HTMLHeadingElement>(null);
    const found = page === undefined ? undefined : ownPageIn(loaded, page);
    const own = found instanceof Error ? undefined : found;
    const data = useWidgetData(module?.package ?? "", own?.widget, who, useContext(WidgetsContext), true);
    const missing = ownPageMissing(page, modulesRead, module, loaded);

    // In place of the address, so that Back never returns to it.
    useEffect(() => {
        if (missing) {
            window.location.replace(sectionAddress("packages"));
        }
    }, [missing]);

    // Opened from the page, as by a tab or a menu, the focus goes to its title; loaded by its address, the focus stays at the page's start, as any page's,
    // and its title has no ring.
    useEffect(() => {
        if (moved) {
            title.current?.focus({ preventScroll: true });
        }
    }, [own === undefined, name, page]);

    if (owner === undefined || page === undefined || found === undefined) {
        return null;
    }

    const Drawing = own?.draw;
    // Another chosen in the page takes the place of whom the address names, with no step in the history: Back leaves the page.
    const choose = (next: string): void => window.location.replace(packagePageAddress(owner.extension, page, next));
    return (
        <section class="page-stack package-page" aria-labelledby="package-page-title">
            {/* A screen reader's alone while its tab, or the packages' icon, is lit in the row (T-490). */}
            <div class="page-head named">
                <span class="page-mark">{own?.icon === undefined ? <Icon name="packages" /> : <Drawn path={own.icon} kind="icon" />}</span>
                <h2 id="package-page-title" ref={title} tabIndex={-1} dir="auto">{own?.title ?? page}</h2>
            </div>
            <ExtensionRoot
                widget={owner}
                loaded={loaded}
                kind="ext-page"
                draw={() => (Drawing === undefined ? null : <Drawing {...pagePropsOf(owner)} name={page} {...(data === undefined ? {} : { data })} {...(who === undefined ? {} : { who })} choose={choose} />)}
            />
        </section>
    );
}

/** The links to a package's own pages, by their titles, after the meta of its row in Packages; nothing for a package without any. */
export function OwnPageLinks({ name }: { name: string | undefined; })
{
    const module = useContext(ModulesContext).find((one) => one.package === name);
    return module === undefined ? null : <ModulePageLinks module={module} />;
}

function ModulePageLinks({ module }: { module: ShownModule; })
{
    const loaded = usePageModule(codeOfModule(module));
    const pages = loaded === undefined || loaded instanceof Error ? [] : Object.entries(loaded.pages ?? {});
    return (
        <>
            {pages.map(([page, own]) => (
                <span key={page}>
                    <span class="package-report-gap">{" · "}</span>
                    <a class="package-report" href={sectionAddress("pkg", module.package, page)} dir="auto">{own.title}</a>
                </span>
            ))}
        </>
    );
}
