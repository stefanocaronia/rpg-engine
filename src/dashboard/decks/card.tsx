// One card as the page draws it: its back and its face, the picture its deck gives, or drawn by the page until it has one; and the card enlarged, to be looked at.
import { useEffect, useRef } from "preact/hooks";
import type { SeenCard } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { t } from "../text.ts";

/** The back of a deck's cards: its picture, else a plain one. */
export function CardBack({ back }: { back?: string | undefined; })
{
    return back === undefined ? <span class="card-plain" /> : <img src={`/images/${back}`} alt="" draggable={false} />;
}

/** The face of a card: its picture, else its value over its name, as on a card still to be drawn. */
export function CardFace({ card }: { card: SeenCard; })
{
    if (card.picture !== undefined) {
        return <img src={`/images/${card.picture}`} alt="" draggable={false} />;
    }

    return (
        <span class="card-drawn" aria-hidden="true">
            {card.value !== undefined && <span class="card-value num">{card.value}</span>}
            <span class="card-title" dir="auto">{card.title}</span>
        </span>
    );
}

/** A card's name as a screen reader says it, upside down too. */
export function cardLabel({ title = "", reversed }: SeenCard): string
{
    return reversed === true ? t("{card}, upside down", { card: title }) : title;
}

/** A card enlarged over the page, with its name and where it lies: Esc, its button and a touch close it, and the focus goes back to the card. */
export function LargeCard({ card, where, onClose }: { card: SeenCard; where: string | undefined; onClose(): void; })
{
    const dialog = useRef<HTMLDialogElement>(null);

    useEffect(() => dialog.current?.showModal(), []);

    const close = (): void => dialog.current?.close();
    return (
        <dialog ref={dialog} class="card-large" aria-label={cardLabel(card)} onClose={onClose} onClick={close}>
            <span class={card.reversed === true ? "card-large-face reversed" : "card-large-face"}>
                <CardFace card={card} />
            </span>
            <p class="card-large-name" dir="auto">
                {card.title}
                {card.reversed === true && <i>{t("upside down")}</i>}
                {where !== undefined && <span class="card-large-where">{where}</span>}
            </p>
            <button type="button" class="icon-button tonal" aria-label={t("Close")} onClick={close}>
                <Icon name="close" />
            </button>
        </dialog>
    );
}
