// The table of a deck's page (D-670): its cards where they lie, each going to its new place as the deck changes, one after another; the deck, the hands and the
// discards; and the player's touch, on the cards the master asks for, on the deck to draw, or on a card to look at it closer. Left to right in every language,
// as the maps and the dice.
import type { ComponentChildren } from "preact";
import { useEffect, useLayoutEffect, useMemo, useRef, useState } from "preact/hooks";
import type { CardsAsked, SeenCard, ShownDeck, ShownHand } from "../data.ts";
import { strangerLabel } from "../parts/labels.ts";
import { capitalized, t } from "../text.ts";
import { CardBack, CardFace, cardLabel, LargeCard } from "./card.tsx";
import { isNamedSlot, isTight, type Label, layCards, type Room, type Spot } from "./laying.ts";
import { deckAsked, lookedGroup, type Lying, lyingCards } from "./lying.ts";
import { matched, type Sprite } from "./sprites.ts";

// How many backs the fan spreads, out of a phone and on one.
const fanBacks = { wide: 21, phone: 13 };
// How many of the cards that go back at once are drawn as they go: more would only darken one another.
const mostGone = 6;
// How long a card that goes back in the deck is still drawn, as --flight says; and how long each waits for the one before, as --turn-wait.
const leaving = 450;
const waitEach = 320;
// The table is never turned, whichever way the page is read: right is the next card.
const steps: Record<string, number> = { ArrowRight: 1, ArrowDown: 1, ArrowLeft: -1, ArrowUp: -1, Home: -1000, End: 1000 };

/** What the player touches: the cards asked, by their place in the question, or the deck itself, to draw. */
export interface Touch
{
    asked: CardsAsked | undefined;
    picked: number[];
    /** The card raised by a first touch, that waits for the second. */
    raised: number | undefined;
    /** A touch on a card asked; unsure, when a finger may have taken the one beside. */
    onPick(place: number, isUnsure: boolean): void;
    /** A touch on the deck: a card drawn for fun, or one more of those the master asks from it. */
    onDraw?: (() => void) | undefined;
}

/** The table of a deck; `controls` stand on the deck, as those of its picture; `shuffles`, how many times it was shuffled for fun, which it shows each time. */
export function Felt({ deck, phone, touch, shuffles, controls }: { deck: ShownDeck; phone: boolean; touch: Touch; shuffles: number; controls?: ComponentChildren; })
{
    const felt = useRef<HTMLDivElement>(null);
    const room = useRoom(felt, phone);
    const [large, setLarge] = useState<{ card: SeenCard; where: string | undefined; }>();
    const [reached, setReached] = useState<number>();
    const { asked, picked, raised } = touch;
    const lying = lyingCards(deck, asked, phone ? fanBacks.phone : fanBacks.wide);
    const { sprites, gone, isFirst } = useSprites(lying, picked);
    const how = deckAsked(deck, asked);
    const hasPile = how !== "fan" && (deck.count > deck.across.length || how === "pile");
    const layout = room === undefined ? undefined : layCards(sprites.map((sprite) => sprite.lying), { pile: hasPile, empty: how === "fan" && asked?.toTable === true ? Math.min(asked.most, 5) : 0 }, room);
    const home = layout?.pile ?? { x: (room?.width ?? 0) / 2, y: room?.height ?? 0, width: 80, turn: 0 };
    const tight = layout !== undefined && room !== undefined && isTight(sprites.map((sprite) => sprite.lying), layout.cards, room);
    // The one stop of Tab: the card last reached, else the first the master asks for, else the first that is a button.
    const firstAsked = sprites.findIndex((sprite) => sprite.lying.touch !== undefined);
    const stop = reached !== undefined && sprites[reached] !== undefined && isTouchable(sprites[reached].lying)
        ? reached
        : firstAsked !== -1
        ? firstAsked
        : sprites.findIndex((sprite) => isTouchable(sprite.lying));
    const came = sprites.filter(({ nth, lying: { open, zone } }) => nth > 0 && open && (zone === "table" || zone === "across")).map(({ lying: { card } }) => cardLabel(card));

    // A new question starts from its own cards, wherever the last one left the player.
    const question = JSON.stringify(asked);
    useEffect(() => setReached(undefined), [question]);

    // One stop of Tab for all the cards; the arrows go from one to the next, as they lie.
    const move = (event: KeyboardEvent): void => {
        const step = steps[event.key] ?? 0;
        const cards = [...felt.current?.querySelectorAll<HTMLElement>(".deck-card:enabled") ?? []].sort((one, other) => Number(one.dataset.at) - Number(other.dataset.at));
        const at = cards.indexOf(event.target as HTMLElement);

        if (step !== 0 && at !== -1) {
            event.preventDefault();
            cards[Math.max(0, Math.min(cards.length - 1, at + step))].focus();
        }
    };

    return (
        <div
            ref={felt}
            class={isFirst ? "deck-felt still" : "deck-felt"}
            dir="ltr"
            role="group"
            aria-label={deck.name}
            aria-owns={sprites.map((sprite) => `deck-card-${sprite.key}`).join(" ")}
            tabIndex={-1}
            onKeyDown={move}
        >
            <p class="visually-hidden" role="status">{isFirst ? "" : came.join("; ")}</p>
            {layout !== undefined && (
                <>
                    {layout.empty.map((spot, index) => <span key={index} class={index < picked.length ? "deck-empty taken" : "deck-empty"} style={placed(spot)} aria-hidden="true">{index + 1}</span>)}
                    {layout.labels.map((label) => <GroupLabel key={`${label.zone} ${label.group}`} label={label} deck={deck} />)}
                    {layout.pile !== undefined && <Pile key={shuffles} spot={layout.pile} deck={deck} shuffled={shuffles > 0} asked={how === "pile"} picked={picked.length} onDraw={touch.onDraw}>{controls}</Pile>}
                    {/* In the order of their keys: a card that moved in the page's own tree would lose its flight. */}
                    {sprites.map((sprite, at) => ({ sprite, at })).sort((one, other) => one.sprite.key - other.sprite.key).map(({ sprite, at }) => (
                        <TableCard
                            key={sprite.key}
                            sprite={sprite}
                            at={at}
                            spot={layout.cards[at]}
                            home={home}
                            back={deck.back}
                            where={whereOf(sprite.lying, deck)}
                            nthThere={sprites.slice(0, at + 1).filter(({ lying: other }) => isTogether(other, sprite.lying)).length}
                            count={sprites.filter(({ lying: other }) => isTogether(other, sprite.lying)).length}
                            isPicked={sprite.lying.touch !== undefined && picked.includes(sprite.lying.touch)}
                            isRaised={sprite.lying.touch !== undefined && sprite.lying.touch === raised}
                            isStop={at === stop}
                            onFocus={() => setReached(at)}
                            onPick={(place, isByHand) => touch.onPick(place, tight && isByHand)}
                            onLook={(card) => setLarge({ card, where: whereOf(sprite.lying, deck) })}
                        />
                    ))}
                    {gone.slice(0, mostGone).map((sprite) => (
                        <span key={sprite.key} class="deck-card gone" style={placed(home)} aria-hidden="true">
                            <Turning back={deck.back} />
                        </span>
                    ))}
                </>
            )}
            {large !== undefined && <LargeCard card={large.card} where={large.where} onClose={() => setLarge(undefined)} />}
        </div>
    );
}

/** Whether a card can be pressed: one asked for, or known, to look at it closer; not in a pile, which is counted, not read. */
function isTouchable({ touch, card, zone }: Lying): boolean
{
    return touch !== undefined || (card.title !== undefined && zone !== "pile");
}

/**
 * A card on the table: a button that can be pressed where it is asked for or looked at closer, else one that only says how it lies; the same element wherever it
 * goes, so that it flies from where it was.
 */
function TableCard({ sprite, at, spot, home, back, where, nthThere, count, isPicked, isRaised, isStop, onFocus, onPick, onLook }: {
    sprite: Sprite;
    at: number;
    spot: Spot;
    home: Spot;
    back: string | undefined;
    where: string | undefined;
    nthThere: number;
    count: number;
    isPicked: boolean;
    isRaised: boolean;
    isStop: boolean;
    onFocus(): void;
    onPick(place: number, isByHand: boolean): void;
    onLook(card: SeenCard): void;
})
{
    const { lying: { card, open, touch }, nth } = sprite;
    const isPile = sprite.lying.zone === "pile";
    const isOn = isTouchable(sprite.lying);
    const classes = [
        "deck-card",
        open && "open",
        sprite.lying.zone === "fan" && "of-fan",
        card.reversed === true && "reversed",
        touch !== undefined && "asked-card",
        isPicked && "picked",
        isRaised && "raised",
        !open && card.title !== undefined && !isPile && "known",
        nth === 1 && "came",
        spot.covered === true && "covered",
    ].filter(Boolean).join(" ");
    const style = { ...placed(spot), "--home": flown(home), "--nth": String(isPile ? nth * 0.3 : nth), zIndex: sprite.lying.zone === "across" ? Math.max(0, 5 - nthThere) : 10 + at };
    const known = card.title !== undefined;
    const name = known ? (open ? cardLabel(card) : t("{card}, face down", { card: card.title ?? "" })) : t("Card {n} of {count}, face down", { n: nthThere, count });
    const label = where === undefined ? name : `${where}: ${name}`;

    return (
        <button
            type="button"
            id={`deck-card-${sprite.key}`}
            class={classes}
            style={style}
            data-at={at}
            disabled={!isOn}
            aria-hidden={isPile ? "true" : undefined}
            data-tip={isPile ? where : !known ? undefined : sprite.lying.zone === "table" ? label : name}
            aria-label={label}
            aria-pressed={touch === undefined ? undefined : isPicked}
            tabIndex={isStop ? 0 : -1}
            onFocus={onFocus}
            // A press of the keyboard, which has no detail, is on the card that has the focus: always sure.
            onClick={({ detail }) => (touch === undefined ? onLook(card) : onPick(touch, detail > 0))}
        >
            <Turning card={card} back={back} />
        </button>
    );
}

/** The two sides of a card, which turns from one to the other. */
function Turning({ card, back }: { card?: SeenCard; back: string | undefined; })
{
    return (
        <span class="card-sides">
            <span class="card-back">
                <CardBack back={back} />
            </span>
            {card?.title !== undefined && (
                <span class="card-face">
                    <CardFace card={card} />
                </span>
            )}
        </span>
    );
}

/** The deck on the table, with how many cards it has; a button where the player draws from it. */
function Pile({ spot, deck, shuffled, asked, picked, onDraw, children }: { spot: Spot; deck: ShownDeck; shuffled: boolean; asked: boolean; picked: number; onDraw: (() => void) | undefined; children?: ComponentChildren; })
{
    const count = cardsCount(deck.count);
    const cards = <CardBack back={deck.back} />;
    const classes = ["deck-pile picture-host", asked && "asked-card", shuffled && "shuffled"].filter(Boolean).join(" ");
    return (
        <div class={classes} style={placed(spot)}>
            {onDraw === undefined
                ? <span class="pile-cards" role="img" aria-label={`${deck.name}: ${count}`}>{cards}</span>
                : <button type="button" class="pile-cards" aria-label={t("Draw a card")} aria-description={count} onClick={onDraw}>{cards}</button>}
            {children}
            <span class="pile-count num" aria-hidden="true">{asked && picked > 0 ? `+${picked}` : deck.count}</span>
        </div>
    );
}

/** Whose hand it is, with how many cards, or how many the discards or a pile are: where each lies says the rest. */
function GroupLabel({ label, deck }: { label: Label; deck: ShownDeck; })
{
    const style = { left: `${label.x}px`, top: `${label.y}px`, width: `${label.width}px` };

    if (label.zone === "pile" || label.zone === "discard") {
        const count = label.zone === "discard" ? deck.discard.length : deck.piles[Number(label.group)]?.cards.length ?? 0;
        const where = label.zone === "discard" ? t("Discards") : t("{name}'s pile", { name: holderName(deck.piles[Number(label.group)]) });
        return <span class="deck-label num" style={style} role="img" aria-label={`${where}: ${cardsCount(count)}`} data-tip={where}>{count}</span>;
    }

    const hand = deck.hands[Number(label.group)];
    return (
        <span class="deck-label named" style={style} dir="auto">
            <span>{holderName(hand)}</span>
            {label.zone === "other" && hand !== undefined && <span class="num">{` · ${hand.cards.length}`}</span>}
        </span>
    );
}

function cardsCount(count: number): string
{
    return count === 1 ? t("1 card") : t("{count} cards", { count });
}

/** Where a card lies, in words: its slot, whose hand holds it, or the discards; none for the fan and a slot without a name. */
function whereOf({ zone, group }: Lying, deck: ShownDeck): string | undefined
{
    if (zone === "table") {
        return isNamedSlot(group) ? slotName(group) : undefined;
    }

    if (zone === "across" || zone === "pile") {
        return group === "deck" ? t("Under the deck") : t("{name}'s pile", { name: holderName(deck.piles[Number(group)]) });
    }

    return zone === "discard" ? t("Discards") : zone === "fan" ? undefined : t("{name}'s hand", { name: holderName(deck.hands[Number(group)]) });
}

function slotName(group: string): string
{
    return group === lookedGroup ? t("Seen in the deck") : capitalized(group);
}

function holderName(hand: ShownHand | undefined): string
{
    return hand === undefined ? "" : hand.stranger === true ? strangerLabel(hand.who) : hand.who;
}

function isTogether(one: Lying, other: Lying): boolean
{
    return one.zone === other.zone && one.group === other.group;
}

/** The cards drawn, kept from one drawing to the next, those that leave for a moment more, and whether they are the table's first, which come to no flight. */
function useSprites(lying: Lying[], picked: number[]): { sprites: Sprite[]; gone: Sprite[]; isFirst: boolean; }
{
    const kept = useRef<{ sprites: Sprite[]; gone: Sprite[]; next: number; times: number; }>({ sprites: [], gone: [], next: 1, times: 0 });
    const [, drawAgain] = useState(0);
    const lies = JSON.stringify(lying);
    const drawn = useMemo(() => {
        const { sprites, next, times } = kept.current;
        // Those the player picked go first where the cards picked go.
        const rank = ({ lying: { touch } }: Sprite): number => (touch !== undefined && picked.includes(touch) ? picked.indexOf(touch) : picked.length);
        const before = sprites.toSorted((one, other) => rank(one) - rank(other));
        const now = matched(before, lying, next);
        const keys = new Set(now.map((sprite) => sprite.key));
        kept.current = { sprites: now, gone: before.filter((sprite) => !keys.has(sprite.key)), next: Math.max(next, ...now.map((sprite) => sprite.key + 1)), times: times + 1 };
        return kept.current;
    }, [lies]);

    useEffect(() => {
        // Once all have gone where they go, none waits its turn any more: the table resized moves them together.
        const last = Math.max(0, ...drawn.sprites.map((sprite) => sprite.nth));
        const timer = window.setTimeout(() => {
            kept.current = { ...kept.current, gone: [], sprites: kept.current.sprites.map((sprite) => ({ ...sprite, nth: 0 })) };
            drawAgain((times) => times + 1);
        }, leaving + last * waitEach + 700);
        return () => window.clearTimeout(timer);
    }, [drawn]);

    return { sprites: kept.current.sprites, gone: kept.current.gone, isFirst: drawn.times === 1 };
}

/** The table's box, as it is and as it changes; none before it is measured. */
function useRoom(felt: { current: HTMLDivElement | null; }, phone: boolean): Room | undefined
{
    const [room, setRoom] = useState<Room>();

    useLayoutEffect(() => {
        const box = felt.current;

        if (box === null) {
            return undefined;
        }

        const measure = (): void => setRoom({ width: box.clientWidth, height: box.clientHeight, phone });
        const watch = new ResizeObserver(measure);
        measure();
        watch.observe(box);
        return () => watch.disconnect();
    }, [phone]);

    return room;
}

function placed(spot: Spot): Record<string, string>
{
    return { "--card": `${spot.width.toFixed(1)}px`, "--at": flown(spot) };
}

function flown({ x, y, width, turn }: Spot): string
{
    return `translate(${(x - width / 2).toFixed(1)}px, ${(y - (width * 5) / 6).toFixed(1)}px) rotate(${turn.toFixed(2)}deg)`;
}
