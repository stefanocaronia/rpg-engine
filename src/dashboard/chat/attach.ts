// What the player attaches to their words in the chat with the master (D-589 (4)): a picture or a document of their computer, made ready on the page and
// sent to the campaign's inbox with the words. A picture too big for the master to see is made smaller first, as the AI apps take a picture of about 2000
// pixels a side; its small copy is drawn for the tray, as the page shows no picture from elsewhere.
import { largestAttached } from "../api.ts";
import { t } from "../text.ts";

/** A file attached to the words not sent yet: what goes, under which name, and, for a picture the page could read, its small copy. */
export interface Attached
{
    id: number;
    name: string;
    kind: "picture" | "document";
    file: Blob;
    thumb?: ImageBitmap;
}

/** The most files the player attaches to one message, as the table takes them. */
export const mostAttached = 10;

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
export async function attachable(file: File, id: number): Promise<Attached | string>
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
