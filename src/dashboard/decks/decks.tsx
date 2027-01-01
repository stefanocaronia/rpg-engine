// The decks of cards (D-670): a tab for each the player sees, where a game or a reading goes on; the cards the master asks for are touched there (ASK-19); and
// out of play the player has fun with the deck, on the page alone, and has its back drawn again, which is the picture of its page.
import { useEffect, useMemo, useRef, useState } from "preact/hooks";
import { readDecks } from "../api.ts";
import type { Asked, CardsAsked, ShownDeck } from "../data.ts";
import { Icon } from "../parts/icons.tsx";
import { PictureButton } from "../parts/picture.tsx";
import { type Answering, useAnswering } from "../play/answers.tsx";
import { OwnWords } from "../play/own-words.tsx";
import { CardsWay } from "../play/ways.tsx";
import { SmallRobot } from "../shell/master.tsx";
import { PageHead } from "../shell/pages.tsx";
import { PageTabs } from "../shell/tabs.tsx";
import { t } from "../text.ts";
import { Felt } from "./felt.tsx";
import { canPlayAlone, drawn, type Fun, shuffled, withFun } from "./fun.ts";
import { deckAsked, deckOfQuestion, passing, placesPicked } from "./lying.ts";

// How long what passes over the table stays to be seen, its cards' flight included.
const passingTime = 2000;

/** What the section was given last, together: the decks as read, and what the master asked then, so that the cards of an answer never blink out before they move. */
interface Read
{
    decks: ShownDeck[];
    asked: Asked | undefined;
}

export function DecksView({ version, deck, asked, live, phone, who, ownWords, onAnswered }: {
    version: number;
    deck?: string | undefined;
    asked?: Asked | undefined;
    live: boolean;
    phone: boolean;
    who?: string | undefined;
    ownWords: boolean;
    onAnswered(): void;
})
{
    const { read, problem } = useDecks(version, live && asked?.pick !== undefined ? asked : undefined);
    const chosen = read?.decks.find((one) => one.id === deck) ?? read?.decks[0];
    return (
        <section class="deck-page" aria-labelledby="decks-title">
            <PageHead section="decks" id="decks-title" />
            {read !== undefined && read.decks.length > 1 && <PageTabs section="decks" label={t("Decks")} chosen={chosen?.id ?? ""} tabs={read.decks.map((one) => ({ key: one.id, name: one.name, ...tabMark(one, read.asked) }))} />}
            {/* What the master asks of another deck: the way to its tab. */}
            {read?.asked?.pick !== undefined && read.asked.pick.id !== chosen?.id && <CardsWay asked={read.asked} pick={read.asked.pick} />}
            {chosen === undefined || read === undefined
                ? <p class="browse-none">{problem ?? (read === undefined ? t("Reading…") : t("No deck of cards yet: the master brings one when there is a game to play or a fate to read."))}</p>
                : (
                    <DeckTable
                        key={chosen.id}
                        deck={chosen}
                        asked={read.asked?.pick?.id === chosen.id ? read.asked : undefined}
                        phone={phone}
                        who={who}
                        ownWords={ownWords}
                        onAnswered={onAnswered}
                    />
                )}
        </section>
    );
}

// What answers nothing, while nothing is asked of the deck.
const notAsked: Asked = { id: "", question: "", title: "", labels: [] };

/** A deck with its table: what the master asks of it over it, and what the player does with it out of play under it. */
function DeckTable({ deck, asked, phone, who, ownWords, onAnswered }: { deck: ShownDeck; asked: Asked | undefined; phone: boolean; who: string | undefined; ownWords: boolean; onAnswered(): void; })
{
    const answering = useAnswering(asked ?? notAsked, false, onAnswered);
    const [picked, setPicked] = useState<number[]>([]);
    const [raised, setRaised] = useState<number>();
    const [fun, setFun] = useState<Fun>();
    const [shuffles, setShuffles] = useState(0);
    const pick = asked?.pick;
    const isFree = pick === undefined && canPlayAlone(deck);
    const playing = isFree ? fun : undefined;
    const shown = useMemo(() => (playing === undefined ? deck : withFun(deck, playing)), [deck, playing]);

    useEffect(() => {
        setPicked([]);
        setRaised(undefined);
    }, [asked?.id]);

    // The game takes the deck up again: the cards drawn for fun are over.
    useEffect(() => {
        if (!isFree) {
            setFun(undefined);
        }
    }, [isFree]);

    const send = (places: number[]): void => {
        if (pick !== undefined && !answering.gone) {
            void answering.reply({ cards: placesPicked(pick, places) });
        }
    };

    // The cards asked go as the last is touched, or touched again where a finger may have taken the one beside; only when the player says how many, by Done.
    const onPick = (place: number, isUnsure: boolean): void => {
        if (pick === undefined || answering.gone) {
            return;
        }

        const { least, most } = pick;
        const isAgain = picked.includes(place) && !(least === 1 && most === 1);
        const next = isAgain ? picked.filter((one) => one !== place) : most === 1 ? [place] : picked.length < most ? [...picked, place] : picked;
        const isLast = least === most && next.length === most;

        if (isLast && isUnsure && raised !== place) {
            setRaised(place);
            return;
        }

        setRaised(undefined);
        setPicked(next);

        if (isLast) {
            send(next);
        }
    };

    const start = (): Fun => shuffled(deck, Math.random);
    const onDraw = pick !== undefined && deckAsked(deck, pick) === "pile"
        ? () => onPick(picked.length, false)
        : isFree && (playing === undefined || playing.left.length > 0)
        ? () => setFun(drawn(playing ?? start()))
        : undefined;
    const focus = useKeptFocus();
    return (
        <div class="deck-table" {...focus}>
            {asked !== undefined && pick !== undefined && (
                <AskedCards
                    asked={asked}
                    answering={answering}
                    picked={picked}
                    isRaised={raised !== undefined}
                    isPile={deckAsked(deck, pick) === "pile"}
                    who={who}
                    ownWords={ownWords}
                    onDone={() => send(picked)}
                />
            )}
            <Felt
                shuffles={shuffles}
                deck={shown}
                phone={phone}
                touch={{ asked: pick, picked, raised, onPick, onDraw: answering.gone ? undefined : onDraw }}
                controls={isFree && (playing?.drawn.length ?? 0) === 0 && deck.page !== undefined && <PictureButton page={deck.page} has={deck.back !== undefined} icon />}
            />
            {isFree && (
                <FunButtons
                    onDraw={onDraw}
                    onShuffle={() => {
                        setFun(start());
                        setShuffles(shuffles + 1);
                    }}
                    onGather={(playing?.drawn.length ?? 0) > 0 ? () => setFun(undefined) : undefined}
                />
            )}
        </div>
    );
}

/** What the player does with the deck out of play: draws a card while there is one, shuffles, gathers up those drawn. */
function FunButtons({ onDraw, onShuffle, onGather }: { onDraw: (() => void) | undefined; onShuffle(): void; onGather: (() => void) | undefined; })
{
    return (
        <div class="deck-fun">
            <button type="button" class="button gold" aria-disabled={onDraw === undefined ? "true" : undefined} onClick={onDraw}>
                <Icon name="draw" />
                {t("Draw")}
            </button>
            <button type="button" class="button quiet" onClick={onShuffle}>
                <Icon name="shuffle" />
                {t("Shuffle")}
            </button>
            {onGather !== undefined && (
                <button type="button" class="button quiet" onClick={onGather}>
                    <Icon name="gather" />
                    {t("Gather up")}
                </button>
            )}
            <p class="deck-fun-note">{t("For fun: in the game the deck stays as it is.")}</p>
        </div>
    );
}

/** What the master asks of the deck, over its table: the question, what to touch or how many cards are picked, and the change of mind. */
function AskedCards({ asked, answering, picked, isRaised, isPile, who, ownWords, onDone }: {
    asked: Asked;
    answering: Answering;
    picked: number[];
    isRaised: boolean;
    isPile: boolean;
    who: string | undefined;
    ownWords: boolean;
    onDone(): void;
})
{
    const pick = asked.pick;

    if (pick === undefined) {
        return null;
    }

    const { least, most } = pick;
    return (
        <section class={answering.gone ? "asked asked-cards sent" : "asked asked-cards"} aria-labelledby={`asked-${asked.id}`}>
            <SmallRobot className="asked-robot" />
            <div class="asked-body">
                {who !== undefined && <p class="eyebrow asked-turn">{t("For {name}", { name: who })}</p>}
                <p id={`asked-${asked.id}`} class="asked-question" dir="auto" role="alert">{asked.question}</p>
                <div class="asked-cards-line">
                    <span class="asked-cards-count" role="status">{isRaised ? t("Touch it again to choose it") : picked.length === 0 ? whatToTouch(pick, isPile) : countOf(pick, picked.length)}</span>
                    {least !== most && (
                        <button type="button" class="button gold" disabled={answering.gone || picked.length < least} onClick={onDone}>
                            <Icon name="check" />
                            {t("Done")}
                        </button>
                    )}
                    {asked.labels.map((label, index) => (
                        <button key={label} type="button" class="button quiet" disabled={answering.gone} onClick={() => void answering.reply(index)}>
                            <Icon name="undo" />
                            {label}
                        </button>
                    ))}
                </div>
                {ownWords && <OwnWords id={asked.id} answering={answering} />}
                {answering.problem !== undefined && <p class="asked-problem" role="alert">{answering.problem}</p>}
            </div>
        </section>
    );
}

/** Where the player puts their finger, before any card is picked. */
function whatToTouch({ least, most }: CardsAsked, isPile: boolean): string
{
    if (isPile) {
        return t("Touch the deck");
    }

    return most === 1 ? t("Touch a card") : least === most ? t("Touch {count} cards", { count: most }) : t("Touch up to {count} cards", { count: most });
}

function countOf({ least, most }: CardsAsked, count: number): string
{
    return least === most ? t("{count} of {most}", { count, most }) : t("{count} of up to {most}", { count, most });
}

/**
 * Keeps the keyboard's place on the table: when what had the focus goes, as a button once pressed, it passes to the card that came, else to the deck's own
 * buttons out of play, else to the table; never to the page's start.
 */
function useKeptFocus(): { ref: { current: HTMLDivElement | null; }; onFocusIn(event: FocusEvent): void; }
{
    const ref = useRef<HTMLDivElement>(null);
    const last = useRef<HTMLElement | undefined>(undefined);

    useEffect(() => {
        const felt = ref.current?.querySelector<HTMLElement>(".deck-felt") ?? undefined;
        const isGone = last.current !== undefined && (!last.current.isConnected || (last.current instanceof HTMLButtonElement && last.current.disabled));

        // Left on the table while the answer went, the focus follows the card once it comes.
        if (document.activeElement === document.body ? isGone : document.activeElement === felt) {
            (ref.current?.querySelector<HTMLElement>(".deck-card.came:enabled, .deck-fun .button.gold") ?? felt)?.focus({ preventScroll: true });
        }
    });

    return { ref, onFocusIn: ({ target }) => void (last.current = target instanceof HTMLElement ? target : undefined) };
}

/** The decks read again whenever the game changes, with what is asked by then; the deck asked first and those in play, as the section opened. */
function useDecks(version: number, asked: Asked | undefined): { read: Read | undefined; problem: string | undefined; }
{
    const [read, setRead] = useState<Read>();
    const [problem, setProblem] = useState<string>();
    const reads = useRef(0);
    const order = useRef<string[]>([]);
    const show = useInTurn(setRead);

    useEffect(() => {
        const reading = ++reads.current;
        readDecks().then((decks) => {
            if (reading !== reads.current) {
                return;
            }

            const pick = asked?.pick;
            const all = pick === undefined || decks.some((one) => one.id === pick.id) ? decks : [...decks, deckOfQuestion(pick)];
            // Tabs never change places under the player: the order is that of the first reading, a new deck after the others.
            const first = all.toSorted((one, other) => rank(one, asked) - rank(other, asked)).map((one) => one.id);
            order.current = [...order.current, ...first.filter((id) => !order.current.includes(id))];
            show({ decks: all.toSorted((one, other) => order.current.indexOf(one.id) - order.current.indexOf(other.id)), asked });
            setProblem(undefined);
        }, (error: unknown) => reading === reads.current && setProblem(error instanceof Error ? error.message : String(error)));
    }, [version, asked?.id]);

    return { read, problem };
}

/** Shows each reading after what passed over the table before it, each for the time to see it: a trick is seen whole before it is taken, and what the master asks comes once it is. */
function useInTurn(setRead: (read: Read) => void): (read: Read) => void
{
    const waiting = useRef<{ next: Read[]; timer: number | undefined; last: Read | undefined; }>({ next: [], timer: undefined, last: undefined });
    useEffect(() => () => window.clearTimeout(waiting.current.timer), []);

    const step = (): void => {
        const now = waiting.current;
        const read = now.next.shift();
        now.timer = now.next.length > 0 ? window.setTimeout(step, passingTime) : undefined;

        if (read !== undefined) {
            setRead(read);
        }
    };

    return (read) => {
        const now = waiting.current;
        const before = now.last;
        now.last = read;
        // The reading that waited behind what passes is old: the new one comes in its place.
        now.next = [...now.next.slice(0, -1), ...(before === undefined ? [] : passing(before.decks, read.decks).map((decks) => ({ decks, asked: undefined }))), read];

        if (now.timer === undefined) {
            step();
        }
    };
}

function rank(deck: ShownDeck, asked: Asked | undefined): number
{
    return asked?.pick?.id === deck.id ? 0 : isInPlay(deck) ? 1 : 2;
}

function isInPlay(deck: ShownDeck): boolean
{
    return deck.table.length + deck.hands.length + deck.piles.length + deck.discard.length + deck.across.length > 0;
}

/** The mark of a deck in play on its tab, and its words. */
function tabMark(deck: ShownDeck, asked: Asked | undefined): { label?: string; marks?: preact.JSX.Element; }
{
    const isAsked = asked?.pick?.id === deck.id;
    const said = isAsked ? t("{deck}, the master asks for a card", { deck: deck.name }) : isInPlay(deck) ? t("{deck}, in play", { deck: deck.name }) : undefined;
    return said === undefined ? {} : { label: said, marks: <span class={isAsked ? "deck-live asks" : "deck-live"} aria-hidden="true" /> };
}
