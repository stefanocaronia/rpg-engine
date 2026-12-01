// The project's site on GitHub Pages: the README as its home, the player's guide, the guides to make packages and the reference, from the files of this
// repository, never copied by hand. It writes a Jekyll source in tmp/site, which the site's workflow builds with the just-the-docs theme; a link to a file
// that is no page of the site goes to it on GitHub, and a link that leads nowhere fails the build.
import { cpSync, existsSync, mkdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, posix, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

/** A page of the site: the file it comes from, where it goes, and its place in the menu. */
interface SitePage
{
    from?: string;
    to: string;
    title: string;
    order: number;
    parent?: string;
    children?: true;
    /** A page made here, a list of links to its children, when no file holds it. */
    text?: string;
}

const repository = "https://github.com/stefanocaronia/rpg-engine";
const root = resolve(dirname(fileURLToPath(import.meta.url)), "../..");

const players = "For players";
const authors = "Make a package";
const developers = "For developers";

/** Every page of the site, in the order of its menu. */
export const sitePages: SitePage[] = [
    { from: "README.md", to: "index.md", title: "Home", order: 1 },
    { to: "players.md", title: players, order: 2, children: true, text: "How to install RPG Engine and play, and what works in each AI app." },
    { from: "src/dashboard/guide/en.md", to: "guide.md", title: "The guide", order: 1, parent: players },
    { from: "docs/hosts.md", to: "hosts.md", title: "What works in each AI app", order: 2, parent: players },
    { from: "docs/guides/README.md", to: "guides/index.md", title: authors, order: 3, children: true },
    { from: "docs/guides/system.md", to: "guides/system.md", title: "A game system", order: 1, parent: authors },
    { from: "docs/guides/extension.md", to: "guides/extension.md", title: "An extension", order: 2, parent: authors },
    { from: "docs/guides/adventure.md", to: "guides/adventure.md", title: "An adventure", order: 3, parent: authors },
    { from: "docs/guides/theme.md", to: "guides/theme.md", title: "A theme", order: 4, parent: authors },
    { from: "docs/guides/language.md", to: "guides/language.md", title: "A language", order: 5, parent: authors },
    { from: "docs/game-systems.md", to: "game-systems.md", title: "Reference: game systems", order: 6, parent: authors },
    { from: "docs/extensions.md", to: "extensions.md", title: "Reference: extensions and packages", order: 7, parent: authors },
    { to: "developers.md", title: developers, order: 4, children: true, text: "How RPG Engine is made, for whoever reads its code." },
    { from: "docs/architecture.md", to: "architecture.md", title: "Architecture", order: 1, parent: developers },
    { from: "docs/structure.md", to: "structure.md", title: "Structure", order: 2, parent: developers },
    { from: "docs/commands.md", to: "commands.md", title: "Commands", order: 3, parent: developers },
    { from: "docs/dashboard-style.md", to: "dashboard-style.md", title: "Dashboard style", order: 4, parent: developers },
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

    writeOut(join(target, "_config.yml"), siteConfig);
    return broken;
}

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

/** A page's text with each link made to work on the site: to a page of the site, an asset of it, or the file on GitHub. */
function siteText(page: SitePage, broken: string[]): string
{
    const from = page.from ?? "";
    let fenced = false;

    return readFileSync(join(root, from), "utf8").replace(/\r\n/g, "\n").split("\n").map((line) => {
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
