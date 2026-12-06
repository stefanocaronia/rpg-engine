// What the player attaches to their words in the chat with the master (D-589 (4)): a picture or a document of their computer, made ready on the page and
// sent to the campaign's inbox with the words. A picture too big for the master to see is made smaller first, as the AI apps take a picture of about 2000
// pixels a side; its small copy is drawn for the tray, as the page shows no picture from elsewhere.
import { largestAttached } from "../api.ts";
import { t } from "../text.ts";

/** What is attached to the words not sent yet: a file, or a folder of them. */
export type Attached = AttachedFile | AttachedFolder;

/** A file attached: what goes, under which name, and, for a picture the page could read, its small copy. */
export interface AttachedFile
{
    id: number;
    name: string;
    kind: "picture" | "document";
    file: Blob;
    thumb?: ImageBitmap;
}

/** A folder attached whole, as the player's material for an adventure: its name, and its files the engine reads, each by its path in it. */
export interface AttachedFolder
{
    id: number;
    name: string;
    kind: "folder";
    files: FolderFile[];
}

/** A file of a folder, by its path in it, as maps/ground.jpg. */
export interface FolderFile
{
    path: string;
    file: File;
}

/** The most files the player attaches to one message, as the table takes them: a folder counts as one. */
export const mostAttached = 10;
/** The most files a folder brings, past which the rest stays out. */
export const mostInFolder = 200;

/** The kinds of file the player attaches, by their extension, and what the file picker offers: pictures and the documents the engine reads. */
export const attachedKinds = [".png", ".jpg", ".jpeg", ".webp", ".svg", ".pdf", ".docx", ".odt", ".epub", ".html", ".htm", ".xhtml", ".rtf", ".txt", ".md"];
export const attachedAccept = [...attachedKinds, "image/png", "image/jpeg", "image/webp"].join(",");

// The pictures the page reads and makes smaller; an SVG goes as it is.
const rasterKinds = [".png", ".jpg", ".jpeg", ".webp"];
// The longest side of a picture the master sees, and its largest file, about 5 MB once the app encodes it.
const longestSide = 2000;
const largestShown = 3.5 * 1024 * 1024;
// The side of the small copy, drawn at twice the size it shows.
const thumbSide = 72;

/** A file the player chose made ready to attach; why not in the page's words, as one the engine reads nothing of, or one too big. */
export async function attachable(file: File, id: number): Promise<AttachedFile | string>
{
    const kind = extensionOf(file.name);

    if (!attachedKinds.includes(kind)) {
        return t("{name} cannot be attached: attach a picture or a document, such as a PDF.", { name: file.name });
    }

    if (file.size > largestAttached) {
        return t("{name} is more than {size} MB: attach a smaller file.", { name: file.name, size: String(largestAttached / 1024 / 1024) });
    }

    if (!rasterKinds.includes(kind)) {
        return { id, name: file.name, kind: kind === ".svg" ? "picture" : "document", file };
    }

    const bitmap = await createImageBitmap(file).catch(() => undefined);

    // A picture the browser cannot read goes as it is: the engine says what it is.
    if (bitmap === undefined) {
        return { id, name: file.name, kind: "picture", file };
    }

    const thumb = await thumbOf(bitmap);
    const smaller = Math.max(bitmap.width, bitmap.height) > longestSide || file.size > largestShown ? await smallerPicture(bitmap) : undefined;
    bitmap.close();
    return smaller === undefined
        ? { id, name: file.name, kind: "picture", file, ...(thumb === undefined ? {} : { thumb }) }
        : { id, name: renamed(file.name, smaller.type), kind: "picture", file: smaller, ...(thumb === undefined ? {} : { thumb }) };
}

/**
 * A folder made ready to attach: its files the engine reads, never a hidden one, the first `mostInFolder` of them, each with its path in it; why not, in the
 * page's words, where it holds none.
 */
export function attachableFolder(name: string, files: FolderFile[], id: number): AttachedFolder | string
{
    const read = files.filter(({ path, file }) => attachedKinds.includes(extensionOf(path)) && file.size <= largestAttached && !path.split("/").some((part) => part.startsWith(".")));
    return read.length === 0 ? t("{name} holds no picture or document to attach.", { name }) : { id, name, kind: "folder", files: read.slice(0, mostInFolder) };
}

/** The folders a folder picker chose, from the path of each file in them, as Gemma/maps/ground.jpg. */
export function chosenFolders(chosen: File[]): { name: string; files: FolderFile[]; }[]
{
    const folders = new Map<string, FolderFile[]>();

    for (const file of chosen) {
        const [name, ...rest] = (file.webkitRelativePath || file.name).split("/");
        const path = rest.length === 0 ? name : rest.join("/");
        folders.set(name, [...(folders.get(name) ?? []), { path, file }]);
    }

    return [...folders].map(([name, files]) => ({ name, files }));
}

/** What a drop brings, read while the drop is there: the files, and the folders, read after with `folderFiles`. */
export function droppedEntries(data: DataTransfer | null): { files: File[]; folders: FileSystemDirectoryEntry[]; }
{
    const items = data === null ? [] : [...data.items].filter((item) => item.kind === "file").map((item) => ({ item, entry: item.webkitGetAsEntry() }));
    const folders = items.flatMap(({ entry }) => (entry?.isDirectory === true ? [entry as FileSystemDirectoryEntry] : []));
    const files = items.flatMap(({ item, entry }) => (entry?.isDirectory === true ? [] : [item.getAsFile()].filter((file) => file !== null)));
    return { files, folders };
}

/** The files of a folder dropped and of the folders in it, each by its path in it, the first `mostInFolder`. */
export async function folderFiles(folder: FileSystemDirectoryEntry, within = ""): Promise<FolderFile[]>
{
    const found: FolderFile[] = [];

    for (const entry of await entriesOf(folder)) {
        if (found.length >= mostInFolder) {
            break;
        }

        const path = within === "" ? entry.name : `${within}/${entry.name}`;

        if (entry.isDirectory) {
            found.push(...await folderFiles(entry as FileSystemDirectoryEntry, path));
        } else {
            const file = await new Promise<File | undefined>((done) => (entry as FileSystemFileEntry).file(done, () => done(undefined)));
            found.push(...(file === undefined ? [] : [{ path, file }]));
        }
    }

    return found.slice(0, mostInFolder);
}

/** The files a drop or a paste brings: none where it brings words or a link alone. */
export function droppedFiles(data: DataTransfer | null): File[]
{
    return data === null ? [] : [...data.files];
}

/** Whether what is dragged over the chat holds files. */
export function dragsFiles(data: DataTransfer | null): boolean
{
    return data !== null && [...data.types].includes("Files");
}

/** Whether a name of the inbox is a folder's: a file attached always has an extension. */
export function isFolder(file: string): boolean
{
    return extensionOf(file.slice(file.lastIndexOf("/") + 1)) === "";
}

/** A file's name as the chat shows it, from its name in the inbox: inbox/map.png is map.png. */
export function shownName(file: string): string
{
    return file.replace(/^inbox\//, "");
}

/** Whether a file of the inbox is a picture, by its extension. */
export function isPicture(file: string): boolean
{
    return [...rasterKinds, ".svg"].includes(extensionOf(file));
}

/** Every entry of a folder: the browser gives them a batch at a time. */
async function entriesOf(folder: FileSystemDirectoryEntry): Promise<FileSystemEntry[]>
{
    const reader = folder.createReader();
    const all: FileSystemEntry[] = [];

    for (;;) {
        const batch = await new Promise<FileSystemEntry[]>((done) => reader.readEntries(done, () => done([])));

        if (batch.length === 0 || all.length >= mostInFolder) {
            return all;
        }

        all.push(...batch);
    }
}

function extensionOf(name: string): string
{
    const dot = name.lastIndexOf(".");
    return dot < 0 ? "" : name.slice(dot).toLowerCase();
}

/** The picture at its longest side, as WebP where the browser writes it, else JPEG; undefined where it cannot. */
async function smallerPicture(bitmap: ImageBitmap): Promise<Blob | undefined>
{
    const scale = Math.min(1, longestSide / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    canvas.getContext("2d")?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const written = (type: string, quality: number): Promise<Blob | null> => new Promise((done) => canvas.toBlob(done, type, quality));
    const webp = await written("image/webp", 0.9);
    return webp?.type === "image/webp" ? webp : (await written("image/jpeg", 0.88)) ?? undefined;
}

/** The small copy of a picture, its middle square filled. */
async function thumbOf(bitmap: ImageBitmap): Promise<ImageBitmap | undefined>
{
    const side = Math.min(bitmap.width, bitmap.height);
    return createImageBitmap(bitmap, (bitmap.width - side) / 2, (bitmap.height - side) / 2, side, side, { resizeWidth: thumbSide, resizeHeight: thumbSide, resizeQuality: "medium" })
        .catch(() => undefined);
}

/** A picture's name with the extension of the format it was written in. */
function renamed(name: string, type: string): string
{
    const dot = name.lastIndexOf(".");
    return `${dot < 0 ? name : name.slice(0, dot)}.${type === "image/webp" ? "webp" : "jpg"}`;
}
