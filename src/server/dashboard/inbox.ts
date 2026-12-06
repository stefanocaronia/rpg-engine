// What the player attaches in the chat with the master (D-589 (2), (4)): each file sent from the page goes into the campaign's inbox, a picture or a
// document the engine reads; the words that go with them then name them, for the master to look at them with inbox.
import type { IncomingMessage, ServerResponse } from "node:http";
import { extname } from "node:path";
import { requireCampaign } from "../../campaign/index.ts";
import { attachedKinds, type InboxFile, inboxFile, inboxFolderFiles, inboxKind, inboxNames, keepInInbox, largestAttached } from "../../commands/shared/campaign/inbox.ts";
import { Refusal, refusalBody } from "../../core/refusal.ts";
import { withFiles } from "../../core/store.ts";
import { imageOfBytes, largestImage } from "../../images/index.ts";
import { decoded, readBytes, sendJson } from "../page/index.ts";
import type { Served } from "./index.ts";

/** The most files the player attaches to one message. */
export const mostAttached = 10;

/**
 * Keeps the file in the request's body in the campaign's inbox, under the name the page gives with it: a picture as its bytes say, or a document by its
 * extension; a body over the largest file is refused by its declared length before it is read, or as soon as it passes it. Answers with its name there.
 */
export async function attachFile(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const name = (decoded(String(request.headers["x-file-name"] ?? "")) ?? "").trim();
    const size = String(largestAttached / 1024 / 1024);
    const tooBig = { error: `${name} is more than ${size} MB: attach a smaller file.`, code: "attach-big", values: { name, size } };

    if (name === "" || name.length > 300) {
        sendJson(response, 400, { error: "Send the file as the body, with its name in X-File-Name." });
        return;
    }

    if (!attachedKinds.includes(extname(name).toLowerCase())) {
        sendJson(response, 400, {
            error: `${name} is neither a picture nor a document the master can read: attach a PNG, JPEG, WebP or SVG picture, or a PDF, Word, OpenDocument, EPUB, HTML, RTF, text or markdown file.`,
            code: "attach-kind",
            values: { name },
        });
        return;
    }

    // The connection closes after the refusal: the rest of the body is never read.
    if (Number(request.headers["content-length"] ?? 0) > largestAttached) {
        response.setHeader("Connection", "close");
        sendJson(response, 413, tooBig);
        return;
    }

    const bytes = await readBytes(request, largestAttached);

    if (bytes === undefined) {
        response.setHeader("Connection", "close");
        sendJson(response, 413, tooBig);
        return;
    }

    try {
        await served.session.ready();
        const kept = withFiles(served.session, () => {
            const root = requireCampaign(served.context.folder);
            const picture = inboxKind(name) === "picture" ? imageOfBytes(bytes, name) : undefined;

            // A picture as big as image refuses, or one whose bytes are no picture: the page makes the player's smaller before.
            if (picture !== undefined && "problem" in picture) {
                const big = bytes.length > largestImage;
                throw new Refusal(picture.problem, big ? "picture-big" : "not-picture", big ? { size: String(largestImage / 1024 / 1024) } : { name });
            }

            return keepInInbox(root, name, bytes);
        });
        sendJson(response, 200, { file: kept });
    } catch (error) {
        sendJson(response, 400, refusalBody(error));
    }
}

/** What the player attached, as the inbox holds it: a file, or a folder attached whole with its files. */
export type Sent = InboxFile | { name: string; folder: InboxFile[]; };

/**
 * The files and folders of the inbox the player's words name, as the page sent them; refused, with the first that is not there any more, as one the master
 * removed meanwhile.
 */
export function attachedFiles(served: Served, names: string[]): Sent[]
{
    return withFiles(served.session, () => {
        const root = requireCampaign(served.context.folder);
        const found = names.map((name): Sent => {
            try {
                return inboxFile(root, name);
            } catch {
                const folder = inboxFolderFiles(root, name);

                if (folder.length > 0) {
                    return { name: `inbox/${name.replace(/^inbox\//, "")}`, folder };
                }

                throw new Refusal(`${name} is no longer in the campaign's inbox: attach it again.`, "attach-gone", { name: name.replace(/^inbox\//, "") });
            }
        });
        // The same file attached twice, which the inbox kept once, goes once.
        return found.filter((file, index) => found.findIndex((other) => other.name === file.name) === index);
    });
}

/** The player's words as the master reads them, with the files attached named after them: what each is, and how to look at it. */
export function wordsWithFiles(words: string, attached: Sent[]): string
{
    if (attached.length === 0) {
        return words;
    }

    const what = (file: Sent): string => ("folder" in file ? `a folder of ${String(file.folder.length)} files: ${inboxNames(file.folder)}` : file.kind === "picture" ? "a picture" : "a document");
    const named = attached.map((file) => `${file.name} (${what(file)})`).join(", ");
    const said = words === "" ? `The player attached, without a word: ${named}.` : `The player attached: ${named}.`;
    const how = `Look at ${attached.length === 1 ? "it" : "each"} with inbox and its name, or import a book or an adventure from there${words === "" ? "; then ask what it is for" : ""}.`;
    return [words, `${said} ${how}`].filter((part) => part !== "").join("\n\n");
}
