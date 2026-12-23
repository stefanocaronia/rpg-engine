// The files of the chat with the master (D-589 (4)): those attached to the words not sent yet, over the field, each with its small copy or its kind and
// what takes it off; and those the player sent, under their words in their bubble, by name.
import type { RefObject } from "preact";
import { useLayoutEffect, useRef } from "preact/hooks";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";
import { type Attached, attachedAccept, chosenFolders, type FolderFile, isFolder, isPicture, shownName } from "./attach.ts";

/** The files attached to the words not sent yet, in a row over the field; while they go, what takes one off waits. */
export function AttachedFiles({ files, sending, onDetach }: { files: Attached[]; sending: boolean; onDetach(id: number): void; })
{
    if (files.length === 0) {
        return null;
    }

    return (
        <ul class="chat-attached" aria-label={t("Attached files")}>
            {files.map((one) => (
                <li key={one.id} class="chat-file">
                    {one.kind === "folder" || one.thumb === undefined ? <Icon name={one.kind === "picture" ? "picture" : one.kind === "folder" ? "folder" : "file"} /> : <Thumb picture={one.thumb} />}
                    <span class="chat-file-name" dir="auto" title={one.name}>{one.name}</span>
                    {one.kind === "folder" && one.files.length > 1 && <span class="chat-file-count">{t("{count} files", { count: String(one.files.length) })}</span>}
                    <button
                        type="button"
                        class="icon-button chat-file-off"
                        aria-label={t("Remove {name}", { name: one.name })}
                        aria-disabled={sending}
                        onClick={() => !sending && onDetach(one.id)}
                    >
                        <Icon name="close" />
                    </button>
                </li>
            ))}
        </ul>
    );
}

/** The windows where the player chooses files, or a whole folder, which the buttons by the field open. */
export function FilePickers({ files, folders, onAttach, onAttachFolders }: {
    files: RefObject<HTMLInputElement | null>;
    folders: RefObject<HTMLInputElement | null>;
    onAttach(files: File[]): void;
    onAttachFolders(folders: { name: string; files: FolderFile[]; }[]): void;
})
{
    // Emptied, so that chosen again the same file comes again.
    const taken = (input: HTMLInputElement): File[] => {
        const chosen = [...(input.files ?? [])];
        input.value = "";
        return chosen;
    };

    const hidden = { type: "file", class: "chat-picker", tabIndex: -1, "aria-hidden": "true" } as const;
    return (
        <>
            <input
                ref={files}
                {...hidden}
                multiple
                accept={attachedAccept}
                onChange={(event) => {
                    const chosen = taken(event.currentTarget);

                    if (chosen.length > 0) {
                        onAttach(chosen);
                    }
                }}
            />
            {/* webkitdirectory true, never "": Preact sets the property, where "" is false and the picker would pick files. */}
            <input
                ref={folders}
                {...hidden}
                {...{ webkitdirectory: true }}
                onChange={(event) => {
                    const chosen = chosenFolders(taken(event.currentTarget));

                    if (chosen.length > 0) {
                        onAttachFolders(chosen);
                    }
                }}
            />
        </>
    );
}

/** The files the player sent with their words, by name, each with its kind. */
export function SaidFiles({ files }: { files: string[]; })
{
    return (
        <ul class="chat-said-files" aria-label={t("Attached files")}>
            {files.map((file) => (
                <li key={file} class="chat-said-file">
                    <Icon name={isFolder(file) ? "folder" : isPicture(file) ? "picture" : "file"} />
                    <bdi class="chat-file-name">{shownName(file)}</bdi>
                </li>
            ))}
        </ul>
    );
}

/** A picture's small copy, drawn: the page shows no picture from elsewhere, and this one is the player's own, not yet anywhere. */
function Thumb({ picture }: { picture: ImageBitmap; })
{
    const canvas = useRef<HTMLCanvasElement>(null);

    useLayoutEffect(() => {
        canvas.current?.getContext("2d")?.drawImage(picture, 0, 0, picture.width, picture.height);
    }, [picture]);

    return <canvas ref={canvas} class="chat-file-thumb" width={picture.width} height={picture.height} aria-hidden="true" />;
}
