// Files and folders dragged over the open chat, which a drop attaches to the player's words (D-589 (4)).
import { useState } from "preact/hooks";
import { dragsFiles, droppedEntries, folderFiles } from "./attach.ts";
import type { MasterChat } from "./sending.ts";

/** Whether files are over the chat now, and what its box listens to. */
export function useFileDrop(chat: Pick<MasterChat, "attach" | "attachFolders">)
{
    const [dropping, setDropping] = useState(false);
    const dropTarget = {
        onDragOver: (event: DragEvent) => {
            if (dragsFiles(event.dataTransfer)) {
                event.preventDefault();
                setDropping(true);
            }
        },
        onDragLeave: (event: DragEvent) => {
            if (!(event.relatedTarget instanceof Node && (event.currentTarget as HTMLElement).contains(event.relatedTarget))) {
                setDropping(false);
            }
        },
        // A folder dropped goes whole; its entries are read while the drop is there, their files after.
        onDrop: (event: DragEvent) => {
            const dropped = droppedEntries(event.dataTransfer);
            setDropping(false);

            if (dropped.files.length > 0 || dropped.folders.length > 0) {
                event.preventDefault();
            }

            if (dropped.files.length > 0) {
                void chat.attach(dropped.files);
            }

            if (dropped.folders.length > 0) {
                void Promise.all(dropped.folders.map(async (folder) => ({ name: folder.name, files: await folderFiles(folder) }))).then((folders) => chat.attachFolders(folders));
            }
        },
    };
    return { dropping, dropTarget };
}
