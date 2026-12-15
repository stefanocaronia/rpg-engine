// The pages' head, their section's icon and name in the accent (D-409), unseen where a lit tab names the page (T-490) or the pane's head does (D-654); the
// pane's head, the section's name and its tabs; and About: the product with its links, the game system, then small the licences, the credits and how it was
// made, and the copyright, which the page has no foot for (D-654).
import type { ComponentChildren } from "preact";
import { useEffect, useState } from "preact/hooks";
import { type Section, sectionLabel } from "../address.ts";
import { readEngine } from "../api.ts";
import { CardHeader } from "../parts/card.tsx";
import { Icon, iconPath } from "../parts/icons.tsx";
import { systemNameLabel, systemTitleLabel } from "../parts/labels.ts";
import { OutLink } from "../parts/out-link.tsx";
import { t } from "../text.ts";

/**
 * The head of the section's pane, out of a phone (D-654): one line, the section's icon and name, small and bold, then its tabs, which the section draws in
 * #pane-tabs (tabs.tsx), and what the place has at its end. Seen alone: the section's own head, unseen, names it for a screen reader.
 */
export function PaneHead({ name, icon, children }: { name: string; icon: ComponentChildren; children?: ComponentChildren; })
{
    return (
        <div class="pane-head">
            <span class="pane-name" aria-hidden="true">
                {icon}
                <span dir="auto">{name}</span>
            </span>
            <div class="pane-tabs" id="pane-tabs" />
            {children}
        </div>
    );
}

/** Who made the product and where it lives, and how to support it. */
const footLinks = {
    author: "https://stefanocaronia.it",
    github: "https://github.com/stefanocaronia/rpg-engine",
    npm: "https://www.npmjs.com/package/rpg-engine",
    support: "https://www.paypal.com/paypalme/stefanocaronia",
};

/**
 * A page's head, out of Party and Scene: its section's icon and its title, both in the accent (D-409). In a section it is a screen reader's alone while the
 * section's link is lit in the row, which says where the page is (T-490): `.named`, page.css. `shown` where the page is no section, as the chat beside it.
 */
export function PageHead({ section, id, title, shown = false }: { section: Exclude<Section, "choices">; id: string; title?: string; shown?: boolean; })
{
    return (
        <div class={shown ? "page-head" : "page-head named"}>
            <span class="page-mark">
                <Icon name={section} />
            </span>
            <h2 id={id}>{title ?? sectionLabel(section)}</h2>
        </div>
    );
}

/**
 * What the page is (D-409): a card of the product, with the robot and its links; a card of the game system the campaign plays; a card of how it was made, with
 * Stefano's motto, as in the READMEs; a card of the licences and the system's credits; then, out of the cards and small, the copyright. The version that
 * runs is the Packages card's, said under the name as every app's About says it; its line is kept while it comes, so that nothing moves.
 */
export function About({ product, system }: { product: string; system?: { name: string; title: string; attribution?: string; }; })
{
    const [version, setVersion] = useState<string>();

    useEffect(() => {
        void readEngine().then((read) => setVersion(read?.version), () => undefined);
    }, []);

    return (
        <section class="page-stack about" aria-labelledby="about-title">
            <PageHead section="about" id="about-title" />
            <article class="about-hero">
                <img src="/assets/icon-180.png" alt="" />
                <div>
                    <h3>{product}</h3>
                    <p class="about-version">{version === undefined ? "" : t("Version {version}", { version })}</p>
                    <p>{t("Play a role-playing game with an AI as your game master")}</p>
                    <p class="about-links">
                        <OutLink class="about-link" href={footLinks.github}>
                            <Icon name="github" />
                            GitHub
                        </OutLink>
                        <OutLink class="about-link" href={footLinks.npm}>
                            <Icon name="npm" />
                            npm
                        </OutLink>
                        <OutLink class="about-link" href={footLinks.support}>
                            <Icon name="heart" />
                            {t("Support {product}", { product })}
                        </OutLink>
                    </p>
                </div>
            </article>
            {system && (
                <details class="group about-card about-system" open>
                    <CardHeader icon={iconPath("dice")} title={<h3>{t("Game system")}</h3>} open onToggle={() => undefined} fixed />
                    <p>
                        <span class="system-chip">{systemNameLabel(system.name)}</span>
                        {systemTitleLabel(system.title)}
                    </p>
                </details>
            )}
            <details class="group about-card" open>
                <CardHeader icon={iconPath("pencil")} title={<h3>{t("Development notes")}</h3>} open onToggle={() => undefined} fixed />
                <p>{t("Developed with the help of AI coding agents. Everything is designed, reviewed and tested by the project's human maintainer.")}</p>
                {/* Stefano's motto, as in his READMEs. */}
                <p class="about-motto">
                    <strong>{t("We encourage everyone to use AI for their own purposes.")}</strong>
                    <br />
                    {t("The means of production should belong to the people.")}
                    <br />
                    {t("Fight corporate control of technology, not our right to use it.")}
                </p>
            </details>
            <details class="group about-card" open>
                <CardHeader icon={iconPath("licence")} title={<h3>{t("Licence")}</h3>} open onToggle={() => undefined} fixed />
                <div class="about-licence">
                    <Icon name="github" />
                    <div>
                        <h4>{product}</h4>
                        <p>{t("Open source, under the MIT licence.")}</p>
                        <OutLink class="about-link" href={mitLicence}>
                            <Icon name="licence" />
                            {t("Read the MIT licence")}
                        </OutLink>
                    </div>
                </div>
                {system?.attribution && (
                    <div class="about-licence">
                        <Icon name="dice" />
                        <div>
                            <h4>{`${t("Credits")} · ${systemNameLabel(system.name)}`}</h4>
                            <p class="about-credits">{withLinks(system.attribution)}</p>
                        </div>
                    </div>
                )}
                <div class="about-licence">
                    <Icon name="journal" />
                    <div>
                        <h4>{t("Your game")}</h4>
                        <p>
                            {t(
                                "{product} ships only original or open-licensed content. Anything else that appears in your game is written by your AI or by you, as pages of your campaign on your computer: it is not part of {product}, and we do not distribute it.",
                                { product },
                            )}
                        </p>
                    </div>
                </div>
            </details>
            <p class="about-copyright">
                {"© 2026 "}
                <OutLink href={footLinks.author}>Stefano Caronia</OutLink>
                {` · ${product}`}
            </p>
        </section>
    );
}

/** The MIT licence's text, where it is read. */
const mitLicence = "https://opensource.org/license/mit";

/** A credit's text with its addresses as links, the full stop after one left out of it. */
function withLinks(text: string)
{
    return text.split(/(https?:\/\/[^\s]*[^\s.,;)])/).map((part, index) => (index % 2 === 1 ? <OutLink key={index} href={part}>{part}</OutLink> : part));
}
