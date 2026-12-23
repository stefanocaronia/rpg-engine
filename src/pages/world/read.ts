import { basename, join, relative, resolve, sep } from "node:path";
import { isReservedName } from "../../core/archive-paths.ts";
import { frozen } from "../../core/frozen.ts";
import { files } from "../../core/store.ts";
import { comparableText } from "../../core/text.ts";
import { readFields, splitPageFile } from "../file.ts";
import { links } from "../markdown.ts";
import { type PageType, typeOfFolder, worldFolderName } from "../types.ts";
import type { Page } from "./types.ts";

/** Reads one page file of the campaign in `root`, once in a call (D-194). */
export function readPage(root: string, fullPath: string): Page
{
    const page = files().read(fullPath, `page ${resolve(root)}`, (text) => pageOf(root, fullPath, text));

    if (page === undefined) {
        throw new Error(`ENOENT: no such file or directory, open '${fullPath}'`);
    }

    return page;
}

/** The page a file's text would make at a path from the campaign's folder, as world/items/Name.md: for pages still to write, as an adventure's (CON-13). */
export function pageFromText(path: string, text: string): Page
{
    const parts = path.split("/");
    const file = splitPageFile(text);
    return {
        name: basename(path).replace(/\.md$/i, "").normalize("NFC"),
        type: parts.length > 2 ? typeOfFolder(parts[1]) : undefined,
        path,
        fields: readFields(file.frontmatter, path),
        body: file.body,
    };
}

/** Page names become file names and link targets, so some characters are not allowed. */
export function checkPageName(name: string): void
{
    if (name === "" || name.length > longestName || name.trim() !== name || name.endsWith(".") || forbiddenCharacters.test(name)) {
        throw new Error(`"${name}" cannot be a page name. Names become file names and links: at most ${longestName} characters, without \\ / : * ? " < > | # ^ [ ], line breaks, spaces at the ends or a final dot.`);
    }

    if (isReservedName(name)) {
        throw new Error(`"${name}" cannot be a page name: Windows keeps it for a device, as CON, NUL or COM1. Give it another name, as "${name} (place)".`);
    }

    // A name that ends as a file does, as Bruna.md or Mappa.png, makes a page no link reaches (LNK-1).
    if (links(`[[${name}]]`)[0]?.page !== name) {
        const ending = /\.[a-z0-9]+$/i.test(name);
        const remedy = ending ? `Give the name without its file ending, as "${name.replace(/\.[a-z0-9]+$/i, "")}".` : "Give the name without ` or %%, which make code and comments.";
        throw new Error(`"${name}" cannot be a page name: a link to it would not reach it. ${remedy}`);
    }
}

/** The page whose file in a folder's world/ is named `name`, with the type its folder gives, found by the file's name alone without reading the pages: enough to say that a page is there. */
export function pageFileNamed(root: string, name: string): { name: string; type?: PageType; } | undefined
{
    const worldPath = join(root, worldFolderName);
    const wanted = comparableText(name.trim());
    const file = files().files(worldPath, (candidate) => /\.md$/i.test(candidate) && comparableText(candidate.slice(0, -3)) === wanted)[0];
    return file === undefined ? undefined : { name: basename(file).slice(0, -3), type: typeOfFolder(relative(worldPath, file).split(sep)[0]) };
}

/** The pages of a folder's world/, each marked with the game system it comes from, if any; a file that cannot be read is a problem, and the others still work. */
export function readPages(root: string, system?: string): { pages: Page[]; problems: string[]; }
{
    const pages: Page[] = [];
    const problems: string[] = [];

    for (const file of files().files(join(root, worldFolderName), (name) => /\.md$/i.test(name))) {
        try {
            const page = readPage(root, file);
            pages.push(system === undefined ? page : frozen({ ...page, system }));
        } catch (error) {
            const message = error instanceof Error ? error.message : String(error);
            problems.push(system === undefined ? message : `The system ${system}: ${message}`);
        }
    }

    pages.sort((first, second) => (first.path < second.path ? -1 : 1));
    return { pages, problems };
}

/** The page that the text of a file in `root` writes. */
function pageOf(root: string, fullPath: string, text: string): Page
{
    return pageFromText(relative(root, fullPath).split(sep).join("/"), text);
}

const longestName = 120;

const forbiddenCharacters = /[\\/:*?"<>|#^[\]\u0000-\u001f]/;
