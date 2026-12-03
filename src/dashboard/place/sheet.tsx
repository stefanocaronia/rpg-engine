// Where the player's character goes when the master asks (D-332, ASK-11): the map of the place over the whole page, its squares at least 44 px, those the
// character can still reach in gold; a square touched is chosen, then sent. A square can also be written, such as E4, from the keyboard.
import { useEffect, useRef, useState } from "preact/hooks";
import type { ShownGrid } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";
import { isStandable, squareName, squareOf } from "./map.ts";
import { PlaceMap } from "./view.tsx";

export function MapSheet({ map, place, question, onPick, onClose }: { map: ShownGrid; place: string; question: string; onPick(square: string): void; onClose(): void; })
{
    const [selected, setSelected] = useState<string>();
    const [typed, setTyped] = useState("");
    const dialog = useRef<HTMLDialogElement>(null);
    const written = typed.trim().toUpperCase();
    const chosen = written !== "" ? written : selected;
    const square = chosen === undefined ? undefined : squareOf(chosen);
    const standable = square !== undefined && isStandable(map, square);

    // A modal dialog lies over everything on the page, the bars and the dice too, and closes with Escape by itself.
    useEffect(() => {
        dialog.current?.showModal();
    }, []);

    const pick = (name: string): void => {
        setSelected(name);
        setTyped("");
    };

    const send = (event: Event): void => {
        event.preventDefault();

        // As the map names it, A1 for a01 or A0001, which the master reads and the engine takes.
        if (square !== undefined && standable) {
            onPick(squareName(square));
        }
    };

    return (
        <dialog ref={dialog} class="map-sheet" aria-labelledby="map-sheet-title" onClose={onClose}>
            <header class="map-sheet-head">
                <h2 id="map-sheet-title">{question}</h2>
                <button type="button" class="icon-button tip-left" aria-label={t("Close")} data-tip={t("Close")} onClick={() => dialog.current?.close()}>
                    <Icon name="close" />
                </button>
            </header>
            <div class="map-sheet-body">
                <PlaceMap map={map} place={place} picking={{ selected: written === "" ? selected : undefined, onSelect: pick }} />
            </div>
            <form class="map-sheet-bar" onSubmit={send}>
                <input type="text" value={typed} maxLength={5} placeholder={selected ?? "E4"} aria-label={t("The square, such as E4")} onInput={(event) => setTyped(event.currentTarget.value)} />
                {/* The move changes where the character stands: Cancel, quiet, before it; the question stays for later. */}
                <button type="button" class="act-cancel" onClick={() => dialog.current?.close()}>{t("Cancel")}</button>
                <button type="submit" class="map-sheet-go" disabled={!standable}>
                    {chosen === undefined ? t("Touch a square") : standable ? t("Move to {square}", { square: chosen }) : t("{square}: no one stands there", { square: chosen })}
                </button>
            </form>
        </dialog>
    );
}
