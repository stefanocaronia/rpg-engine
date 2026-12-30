// The project's site on GitHub Pages: the README as its home, the player's guide, the guides to make packages and the reference, from the files of this
// repository, never copied by hand. It writes a Jekyll source in tmp/site, which the site's workflow builds with the just-the-docs theme; a link to a file
// that is no page of the site goes to it on GitHub, and a link that leads nowhere fails the build.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { placeServerAddress, placeServerDocument } from "../../src/campaign/servers.ts";
import { clientDocument, clientDocumentAddress } from "../../src/helpers/elevenlabs/client.ts";

/** A page of the site: the file it comes from, where it goes, and its place in the menu. */
interface SitePage
{
    from?: string;
    to: string;
    title: string;
    order: number;
    parent?: string;
    /** The parent's parent, which the menu needs for a page two levels down. */
    grandParent?: string;
    children?: true;
    /** A page made here, a list of links to its children, when no file holds it. */
    text?: string;
}

const repository = "https://github.com/stefanocaronia/rpg-engine";
/** Where the site is published: the README links its pages there, so that they work on GitHub and npm too. */
export const siteAddress = "https://stefanocaronia.github.io/rpg-engine/";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

// The two sections, by who reads them: who plays, and who makes a package of any kind; and inside Build, how the engine itself is made.
const play = "Play";
const build = "Build";
const inside = "Inside the engine";

/** Every page of the site, in the order of its menu. */
export const sitePages: SitePage[] = [
    { from: "README.md", to: "index.md", title: "Home", order: 1 },
    { to: "play.md", title: play, order: 2, children: true, text: "How to install RPG Engine and play, and what works in each AI app." },
    { from: "src/dashboard/guide/en.md", to: "guide.md", title: "The guide", order: 1, parent: play },
    { from: "docs/hosts.md", to: "hosts.md", title: "What works in each AI app", order: 2, parent: play },
    { from: "docs/guides/README.md", to: "guides/index.md", title: build, order: 3, children: true },
    { from: "docs/guides/system.md", to: "guides/system.md", title: "A game system", order: 1, parent: build },
    { from: "docs/guides/extension.md", to: "guides/extension.md", title: "An extension", order: 2, parent: build },
    { from: "docs/guides/adventure.md", to: "guides/adventure.md", title: "An adventure", order: 3, parent: build },
    { from: "docs/guides/theme.md", to: "guides/theme.md", title: "A theme", order: 4, parent: build },
    { from: "docs/guides/avatar.md", to: "guides/avatar.md", title: "An avatar", order: 5, parent: build },
    { from: "docs/guides/language.md", to: "guides/language.md", title: "A language", order: 6, parent: build },
    { from: "docs/game-systems.md", to: "game-systems.md", title: "Reference: game systems", order: 7, parent: build },
    { from: "docs/extensions.md", to: "extensions.md", title: "Reference: extensions and code", order: 8, parent: build },
    { from: "docs/commands.md", to: "commands.md", title: "Reference: commands", order: 9, parent: build },
    { from: "docs/decks.md", to: "decks.md", title: "Reference: decks of cards", order: 10, parent: build },
    { to: "inside.md", title: inside, order: 11, parent: build, children: true, text: "How RPG Engine itself is made, for whoever reads its code." },
    { from: "docs/architecture.md", to: "architecture.md", title: "Architecture", order: 1, parent: inside, grandParent: build },
    { from: "docs/structure.md", to: "structure.md", title: "Structure", order: 2, parent: inside, grandParent: build },
    { from: "docs/dashboard-style.md", to: "dashboard-style.md", title: "Dashboard style", order: 3, parent: inside, grandParent: build },
];

// Files the pages show, copied as they are.
const assets = ["docs/logo.png", "docs/screenshots"];

/** Writes the site's source into a folder, and gives the links that lead nowhere: none, or the build fails. */
export function buildSite(target: string): string[]
{
    rmSync(target, { recursive: true, force: true });
    mkdirSync(target, { recursive: true });
    const broken: string[] = [];

    for (const page of sitePages) {
        if (page.from !== undefined && !existsSync(join(root, page.from))) {
            broken.push(`${page.to}: its file ${page.from} is not in the repository`);
            continue;
        }

        const body = page.from === undefined ? childList(page) : siteText(page, broken);
        writeOut(join(target, page.to), `${frontMatter(page)}{% raw %}\n${body}\n{% endraw %}\n`);
    }

    for (const asset of assets) {
        cpSync(join(root, asset), join(target, asset.replace(/^docs\//, "")), { recursive: true });
    }

    // RPG Engine's document as an OAuth client (D-645): its address is its id, where ElevenLabs reads it at the player's sign-in.
    writeOut(join(target, clientDocumentAddress.replace(siteAddress, "")), `${JSON.stringify(clientDocument, null, 2)}\n`);
    // The geocoder the engine asks by default (CIT-13): changed here, it changes for every installed engine within a day, with no update.
    writeOut(join(target, placeServerAddress.replace(siteAddress, "")), `${JSON.stringify(placeServerDocument, null, 2)}\n`);
    writeOut(join(target, "_config.yml"), siteConfig);
    writeOut(join(target, "_includes", "head_custom.html"), headCustom);
    writeOut(join(target, "_includes", "components", "aux_nav.html"), auxNav);
    return broken;
}

// The theme, light or dark: the reader's choice, kept in this browser, else the system's; set before the page is drawn, so it never flashes.
const headCustom = `<script>
(function () {
    var base = "{{ '/assets/css/just-the-docs-' | relative_url }}";
    var key = "rpg-engine-theme";

    function wanted() {
        try {
            var saved = localStorage.getItem(key);

            if (saved === "dark" || saved === "light") {
                return saved;
            }
        } catch (error) {}

        return window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : "light";
    }

    function apply(theme) {
        var sheet = document.querySelector('link[rel="stylesheet"]');

        if (sheet) {
            sheet.href = base + theme + ".css";
        }

        document.documentElement.setAttribute("data-theme", theme);
        var button = document.getElementById("rpg-theme");

        if (button) {
            button.setAttribute("aria-pressed", theme === "dark" ? "true" : "false");
        }
    }

    apply(wanted());

    window.rpgToggleTheme = function () {
        var next = document.documentElement.getAttribute("data-theme") === "dark" ? "light" : "dark";

        try {
            localStorage.setItem(key, next);
        } catch (error) {}

        apply(next);
    };

    document.addEventListener("DOMContentLoaded", function () {
        apply(document.documentElement.getAttribute("data-theme"));
    });
})();
</script>
<style>
.aux-nav .site-button { display: inline-flex; align-items: center; gap: 0.4em; }
.aux-nav svg { width: 1.1em; height: 1.1em; flex: none; }
.rpg-theme { border: 0; background: none; color: inherit; font: inherit; cursor: pointer; }
.rpg-theme .rpg-sun, [data-theme="dark"] .rpg-theme .rpg-moon { display: none; }
[data-theme="dark"] .rpg-theme .rpg-sun { display: inline; }
</style>
`;

// The links at the top, with their icons, and the button that switches the theme.
const auxNav = `<nav aria-label="Auxiliary" class="aux-nav">
  <ul class="aux-nav-list">
    <li class="aux-nav-list-item">
      <button type="button" id="rpg-theme" class="site-button rpg-theme" aria-pressed="false" aria-label="Dark theme" title="Dark theme" onclick="rpgToggleTheme()">
        <svg class="rpg-moon" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
        <svg class="rpg-sun" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2M12 20v2M4.93 4.93l1.41 1.41M17.66 17.66l1.41 1.41M2 12h2M20 12h2M4.93 19.07l1.41-1.41M17.66 6.34l1.41-1.41"/></svg>
      </button>
    </li>
    <li class="aux-nav-list-item">
      <a href="${repository}" class="site-button">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 .3a12 12 0 0 0-3.8 23.38c.6.12.82-.26.82-.57v-2.02c-3.34.73-4.04-1.61-4.04-1.61-.55-1.39-1.34-1.76-1.34-1.76-1.09-.74.08-.73.08-.73 1.2.09 1.84 1.24 1.84 1.24 1.07 1.83 2.81 1.3 3.5 1 .1-.78.42-1.3.76-1.6-2.67-.31-5.47-1.34-5.47-5.94 0-1.31.47-2.38 1.24-3.22-.14-.3-.54-1.52.1-3.18 0 0 1.01-.32 3.3 1.23a11.5 11.5 0 0 1 6 0c2.28-1.55 3.29-1.23 3.29-1.23.64 1.66.24 2.88.12 3.18a4.65 4.65 0 0 1 1.23 3.22c0 4.61-2.8 5.63-5.48 5.92.42.36.81 1.1.81 2.22v3.29c0 .32.22.7.83.58A12 12 0 0 0 12 .3"/></svg>
        GitHub
      </a>
    </li>
    <li class="aux-nav-list-item">
      <a href="https://www.npmjs.com/package/rpg-engine" class="site-button">
        <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M1.76 0A1.76 1.76 0 0 0 0 1.76v20.48C0 23.21.79 24 1.76 24h20.48c.97 0 1.76-.79 1.76-1.76V1.76C24 .79 23.21 0 22.24 0zm3.37 5.32 13.84.02-.01 13.84h-3.46l.01-10.39h-3.46l-.01 10.39H5.11z"/></svg>
        npm
      </a>
    </li>
  </ul>
</nav>
`;

// The site's Jekyll settings: the just-the-docs theme as it is, with search; Markdown as GitHub reads it.
const siteConfig = `title: RPG Engine
description: Play a tabletop role-playing game with an AI as your game master.
url: https://stefanocaronia.github.io
baseurl: /rpg-engine
remote_theme: just-the-docs/just-the-docs@v0.10.1
plugins:
  - jekyll-remote-theme
markdown: kramdown
kramdown:
  input: GFM
  hard_wrap: false
search_enabled: true
heading_anchors: true
logo: /logo.png
aux_links:
  GitHub: ${repository}
  npm: https://www.npmjs.com/package/rpg-engine
footer_content: "© 2026 Stefano Caronia · code under the MIT license"
gh_edit_link: false
`;

function frontMatter(page: SitePage): string
{
    const lines = [`title: ${JSON.stringify(page.title)}`, `nav_order: ${page.order}`];

    if (page.parent !== undefined) {
        lines.push(`parent: ${JSON.stringify(page.parent)}`);
    }

    if (page.grandParent !== undefined) {
        lines.push(`grand_parent: ${JSON.stringify(page.grandParent)}`);
    }

    if (page.children === true) {
        lines.push("has_children: true");
    }

    return `---\n${lines.join("\n")}\n---\n`;
}

/** A page made here: its line, then its children, each a link. */
function childList(page: SitePage): string
{
    const children = sitePages.filter((one) => one.parent === page.title).map((one) => `- [${one.title}](${posix.relative(posix.dirname(page.to), one.to).replace(/\.md$/, ".html")})`);
    return `# ${page.title}\n\n${page.text ?? ""}\n\n${children.join("\n")}`;
}

/** The mark of a line of a doc that the site leaves out. */
export const notOnSite = "<!-- not on the site -->";

/** A page's text with each link made to work on the site: to a page of the site, an asset of it, or the file on GitHub. */
function siteText(page: SitePage, broken: string[]): string
{
    const from = page.from ?? "";
    let fenced = false;

    // A line that leads to the site itself, as the README's links at its top, stays off it.
    const lines = readFileSync(join(root, from), "utf8").replace(/\r\n/g, "\n").split("\n").filter((line) => !line.includes(notOnSite));

    return lines.map((line) => {
        if (/^\s*(```|~~~)/.test(line)) {
            fenced = !fenced;
            return line;
        }

        return fenced ? line : line.replace(/\]\(([^)\s]+)\)/g, (whole, link: string) => `](${siteLink(page, link, broken)})`);
    }).join("\n");
}

/** Where a link of a page leads on the site; a target that is not there is noted as broken and left as it was. */
function siteLink(page: SitePage, link: string, broken: string[]): string
{
    const from = page.from ?? "";
    const [path, anchor] = splitAnchor(link);
    const ours = new RegExp(`^${repository}/(?:blob|tree)/main/(.+)$`).exec(path);

    if (path === "") {
        checkAnchor(from, anchor, page, link, broken);
        return link;
    }

    if (path.startsWith(siteAddress)) {
        return publishedLink(page, path.slice(siteAddress.length), anchor, link, broken);
    }

    if (/^[a-z]+:/i.test(path) && ours === null) {
        return link;
    }

    const target = ours === null ? posix.normalize(posix.join(posix.dirname(from), path)) : ours[1];

    if (target.startsWith("..") || !existsSync(join(root, target))) {
        broken.push(`${from}: ${link} leads to ${target}, which is not in the repository`);
        return link;
    }

    const onSite = sitePages.find((one) => one.from === target);
    const hash = anchor === undefined ? "" : `#${anchor}`;

    if (onSite !== undefined) {
        checkAnchor(target, anchor, page, link, broken);
        return `${posix.relative(posix.dirname(page.to), onSite.to).replace(/\.md$/, ".html") || "./"}${hash}`;
    }

    const asset = assets.find((one) => target === one || target.startsWith(`${one}/`));

    if (asset !== undefined) {
        return `${posix.relative(posix.dirname(page.to), target.replace(/^docs\//, ""))}${hash}`;
    }

    const kind = statSync(join(root, target)).isDirectory() ? "tree" : "blob";
    return `${repository}/${kind}/main/${target.replace(/\/$/, "")}${hash}`;
}

/** A link to a page of the published site, as `guides/system.html`, made relative; one to no page of the site is noted as broken. */
function publishedLink(page: SitePage, address: string, anchor: string | undefined, link: string, broken: string[]): string
{
    const file = address === "" || address.endsWith("/") ? `${address}index.md` : address.replace(/\.html$/, ".md");
    const onSite = sitePages.find((one) => one.to === file);

    if (onSite === undefined) {
        broken.push(`${page.from ?? page.to}: ${link} leads to no page of the site`);
        return link;
    }

    if (onSite.from !== undefined) {
        checkAnchor(onSite.from, anchor, page, link, broken);
    }

    return `${posix.relative(posix.dirname(page.to), onSite.to).replace(/\.md$/, ".html") || "./"}${anchor === undefined ? "" : `#${anchor}`}`;
}

function splitAnchor(link: string): [string, string | undefined]
{
    const at = link.indexOf("#");
    return at === -1 ? [link, undefined] : [link.slice(0, at), link.slice(at + 1)];
}

/** Notes an anchor that no heading of its Markdown file gives, as GitHub and the site name their headings. */
function checkAnchor(file: string, anchor: string | undefined, page: SitePage, link: string, broken: string[]): void
{
    if (anchor === undefined || !file.endsWith(".md")) {
        return;
    }

    const text = readFileSync(join(root, file), "utf8");
    const named = new Set<string>();
    const seen = new Map<string, number>();
    let fenced = false;

    for (const line of text.split(/\r?\n/)) {
        if (/^\s*(```|~~~)/.test(line)) {
            fenced = !fenced;
            continue;
        }

        const heading = fenced ? null : /^#{1,6}\s+(.+?)\s*#*\s*$/.exec(line);

        if (heading !== null) {
            const slug = headingSlug(heading[1]);
            const times = seen.get(slug) ?? 0;
            named.add(times === 0 ? slug : `${slug}-${times}`);
            seen.set(slug, times + 1);
        }
    }

    for (const id of text.matchAll(/<a (?:id|name)="([^"]+)"/g)) {
        named.add(id[1]);
    }

    if (!named.has(decodeURIComponent(anchor))) {
        broken.push(`${page.from ?? page.to}: ${link} names #${anchor}, which no heading of ${file} gives`);
    }
}

/** A heading's anchor as GitHub makes it: lower case, its marks and punctuation gone, each space a hyphen. */
export function headingSlug(heading: string): string
{
    const text = heading.replace(/`([^`]*)`/g, "$1").replace(/\[([^\]]*)\]\([^)]*\)/g, "$1").replace(/<[^>]+>/g, "");
    return text.trim().toLowerCase().replace(/[^\p{L}\p{N}\s_-]/gu, "").replace(/\s/g, "-");
}

function writeOut(path: string, text: string): void
{
    mkdirSync(dirname(path), { recursive: true });
    writeFileSync(path, text);
}

// Run as a script: npm run site writes tmp/site, and fails on a broken link.
if (process.argv[1] !== undefined && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
    const target = join(root, "tmp", "site");
    const broken = buildSite(target);

    if (broken.length > 0) {
        console.error(`The site has links that lead nowhere:\n${broken.map((line) => `- ${line}`).join("\n")}`);
        process.exit(1);
    }

    console.log(`The site's source is in ${relative(root, target)}: ${sitePages.length} pages.`);
}
