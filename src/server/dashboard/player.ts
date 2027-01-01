// The player through the page (D-279): the master's question on every page open, the click, the words or the square that settle it, and the pages it
// waits on, seen or not (D-455).
import { randomUUID } from "node:crypto";
import type { IncomingMessage, ServerResponse } from "node:http";
import { z } from "zod";
import { findCampaign, readTextSetting } from "../../campaign/index.ts";
import { campaignSystem } from "../../commands/shared/campaign/world.ts";
import { type CardAsked, type CardsAsked, type Picked, type PickedCards, type Player, playerWait, type Points, type PointsAsked, type Rows, type Said, type SpendAsked, type Spending } from "../../core/context.ts";
import { withFiles } from "../../core/store.ts";
import { rollName } from "../../systems/index.ts";
import { readBody, securityHeaders, sendJson } from "../page/index.ts";
import { mostSaid } from "./files.ts";
import type { Served } from "./index.ts";
import { fromPhone } from "./phone/index.ts";

/** A question of ask on the page: its buttons, whether it asks for a square of the map (ASK-11) or for cards of a deck (ASK-19), and what settles it: a click, a stop or a timeout, or the pages gone. */
export interface Asked
{
    id: string;
    question: string;
    title: string;
    labels: string[];
    square?: true;
    pick?: CardsAsked;
    /** Whose sheet the checks read and the field of each, for the page to light its row (ASK-12). */
    rows?: Rows;
    /** The dice of a rest the player spends one at a time, until its one button (ASK-14). */
    spending?: Spending;
    /** The card it is asked in, as it shows before the dice, once its package's widget answers (D-507). */
    card?: ShownCard;
    settle(choice: Answered): void;
}

/** How a question on the page ends: a button by its place, the player's words, a square or cards; undefined with no answer, "absent" with no page to give one. */
type Answered = number | Said | Picked | PickedCards | undefined | "absent";

/** A package's card as the page draws it (D-507): its widget, the attempt, what it shows; ended, once the call that asked in it is over. */
export interface ShownCard
{
    widget: string;
    key: string;
    shows?: unknown;
    /** Once its call ended, the first question of its attempt, for a page opened since. */
    question?: string;
    ended?: true;
}

/** The card a call left (D-507): as the page draws it, and its widget, read again as the game changes. */
export interface LeftCard
{
    shown: ShownCard;
    widget: CardAsked;
}

/**
 * The player through the page (D-279): the question shows on every page open, and the first click settles it; with no page open, "absent", so that ask turns to
 * the form or to words. A stop of the call takes the question away and nothing is logged (ASK-9).
 */
export function pagePlayer(served: Served): Player
{
    // The card the last question on the page was asked in, which the call that asked it leaves as it ends, with its attempt's first question, and how many
    // were put (D-507).
    let cardKey: string | undefined;
    let cardQuestion: string | undefined;
    let questions = 0;

    const put = (question: string, title: string, labels: string[], signal?: AbortSignal, more: Pick<Asked, "square" | "pick" | "rows" | "spending"> = {}): Promise<Answered> => {
        if (served.pages.size === 0) {
            return Promise.resolve("absent");
        }

        // A call stopped before its question was put on the page asks nothing (ASK-9).
        if (signal?.aborted === true) {
            return Promise.resolve(undefined);
        }

        // A question asked again, as after a summary, takes the place of the one before; and of a card left from before.
        served.asked?.settle(undefined);
        served.card = undefined;
        return new Promise((done) => {
            const timer = setTimeout(() => settle(undefined), playerWait).unref();
            let settled = false;

            const settle = (choice: Answered): void => {
                clearTimeout(timer);
                signal?.removeEventListener("abort", stop);

                if (served.asked?.id === asked.id) {
                    served.asked = undefined;
                    served.notify();
                }

                // The table's chat hears once how it ended.
                if (!settled) {
                    settled = true;
                    served.master?.askEnds(asked.id, answerWords(choice, asked));
                }

                done(choice);
            };

            const stop = (): void => settle(undefined);
            const asked: Asked = { id: randomUUID(), question, title, labels, ...more, settle };
            served.asked = asked;
            // The table's chat keeps it too; the player's words said there answer it as the bar's own, unless it takes none: the dice of a rest (ASK-14), and
            // a roll that must be made, whose card offers no words either.
            const words = more.spending === undefined && more.rows?.forced !== true
                ? (said: string): void => {
                    if (served.asked === asked) {
                        settle({ said });
                    }
                }
                : undefined;
            served.master?.askBegins({ id: asked.id, text: question, ...(title === "" ? {} : { title }), options: labels }, words);
            questions += 1;
            const key = more.rows?.card?.key;

            if (key !== undefined && key !== cardKey) {
                cardQuestion = question;
            }

            cardKey = key ?? cardKey;
            readCard(more.rows?.card, (card) => {
                if (served.asked === asked) {
                    asked.card = card;
                    served.notify();
                }
            });
            signal?.addEventListener("abort", stop);
            served.notify();
            watchHidden(served);
        });
    };

    return {
        asking: () => served.asked !== undefined,
        cardEnded(card)
        {
            // Only a card its questions were asked in on the page.
            if (card.key !== cardKey) {
                return;
            }

            const at = questions;
            readCard(card, (read) => {
                // Only while no other question came meanwhile, answered or not.
                if (served.asked === undefined && questions === at) {
                    served.card = { shown: { ...read, ...(cardQuestion === undefined ? {} : { question: cardQuestion }), ended: true }, widget: card };
                    served.notify();
                }
            });
        },
        async choose(question, title, labels, signal, rows)
        {
            const chosen = await put(question, title, labels, signal, rows === undefined ? {} : { rows });
            return typeof chosen === "object" && !("said" in chosen) ? undefined : chosen;
        },
        async chooseSquare(question, title, change, who, signal)
        {
            // Whose move it is, for the page to show the map of where they stand (D-480 (7)).
            const chosen = await put(question, title, [change], signal, { square: true, rows: { who, fields: [] } });
            return chosen === 0 || chosen === "absent" || (typeof chosen === "object" && !("cards" in chosen)) ? chosen : undefined;
        },
        async chooseCards(question, title, change, who, pick, signal)
        {
            const chosen = await put(question, title, [change], signal, { pick, rows: { who, fields: [] } });
            return chosen === 0 || chosen === "absent" || (typeof chosen === "object" && !("square" in chosen)) ? chosen : undefined;
        },
        async spendDice(question, title, done, spending, signal, card)
        {
            const chosen = await put(question, title, [done], signal, { spending, ...(card === undefined ? {} : { rows: { who: spending.shown().who, fields: [], card } }) });
            // The call stopped, its answer never goes: the dice spent reach the master at the next one, as the player's other news (ASK-14).
            const told = signal?.aborted === true ? spending.spent() : undefined;

            if (told !== undefined) {
                served.events.push(told);
            }

            return chosen === 0 || chosen === "absent" ? chosen : undefined;
        },
        untold: (told) => served.master?.untold?.(told),
        unseen: () => served.master?.unseen?.() === true,
        storyTold: (told) => served.master?.storyTold?.(told) ?? true,
        owed: (id) => served.master?.owed?.(id),
        turnTold: (told) => served.master?.turnTold?.(told) ?? (() => undefined),
        askTold: (told) => served.master?.askTold?.(told),
        wentBack: (save) => served.master?.wentBack?.(save) === true,
        goesOnSince: () => served.master?.goesOnSince?.(),
    };
}

/** By button, the name the campaign's game gives its roll, in the campaign's language (D-399): a check's dice of one kind, as (2d20kh1+5); else null. */
export function rollNamesOf(labels: string[], served: Served): (string | null)[]
{
    return withFiles(served.session, () => {
        const root = findCampaign(served.context.folder);
        const system = root === undefined ? undefined : campaignSystem(root, served.context);
        const language = (root === undefined ? undefined : readTextSetting(root, "language")) ?? system?.language ?? "en";
        return labels.map((label) => {
            const dice = (/\(([^()]+)\)$/.exec(label)?.[1] ?? "").split(/[+-]/).filter((term) => /d/i.test(term));
            return system === undefined || dice.length !== 1 ? null : (rollName(system, dice[0] ?? "", language) ?? null);
        });
    });
}

/** The dice of a rest as the page draws them now (ASK-14); undefined when the campaign does not read, as the question then waits for nothing to show. */
export function spendShown(spending: Spending, served: Served): SpendAsked | undefined
{
    try {
        return withFiles(served.session, () => spending.shown());
    } catch {
        return undefined;
    }
}

/**
 * The page's answer to what the master asks: which button, by its place, or the player's own words (ASK-10); refused for a question no longer asked, so that a
 * late click counts for nothing.
 */
export async function answerAsked(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const body = await readBody(request);
    const parsed = z.union([
        z.object({ asked: z.string(), choice: z.number().int().min(0) }).strict(),
        z.object({ asked: z.string(), text: z.string().trim().min(1).max(mostSaid) }).strict(),
        z.object({ asked: z.string(), square: z.string().regex(/^[A-Za-z]{1,3}\d{1,3}$/) }).strict(),
        z.object({ asked: z.string(), cards: z.array(z.number().int().min(0)) }).strict(),
        z.object({ asked: z.string(), spend: z.string().trim().min(1).max(100) }).strict(),
        z.object({ asked: z.string(), points: z.number().int().min(0).max(1000) }).strict(),
    ]).safeParse(body);
    const asked = served.asked;

    if (!parsed.success) {
        sendJson(response, 400, {
            error:
                `Send which button was clicked, { asked, choice }, the player's words, { asked, text }, up to ${mostSaid} characters, a square of the map, { asked, square }, the places of the cards picked, { asked, cards }, a die of a rest to spend, { asked, spend }, or how many points to spend on the roll, { asked, points }.`,
        });
    } else if ("spend" in parsed.data) {
        await spendOne(response, served, parsed.data.asked, parsed.data.spend);
    } else if ("points" in parsed.data) {
        givePoints(response, served, parsed.data.asked, parsed.data.points);
    } else if (
        asked === undefined || asked.id !== parsed.data.asked || ("choice" in parsed.data && parsed.data.choice >= asked.labels.length) || ("square" in parsed.data && asked.square !== true)
        || ("cards" in parsed.data && asked.pick === undefined)
        // The dice of a rest take no words, which the master would never hear (ASK-14).
        || ("text" in parsed.data && asked.spending !== undefined)
    ) {
        sendJson(response, 409, { error: "The master no longer asks this." });
    } else if ("cards" in parsed.data && asked.pick !== undefined && !canPick(asked.pick, parsed.data.cards)) {
        sendJson(response, 400, { error: `Pick ${asked.pick.least === asked.pick.most ? "" : `${asked.pick.least} to `}${asked.pick.most} of the ${asked.pick.cards.length} cards, each once, by its place from 0.` });
    } else {
        asked.settle(answerIn(parsed.data));
        sendJson(response, 202, {});
    }
}

/** Whether these are cards the question lets the player pick: as many as it asks, each one of them, once. */
function canPick({ least, most, cards }: CardsAsked, picked: number[]): boolean
{
    return picked.length >= least && picked.length <= most && new Set(picked).size === picked.length && picked.every((at) => at < cards.length);
}

/** The answer in what the page sent. */
function answerIn(sent: { choice: number; } | { text: string; } | { square: string; } | { cards: number[]; }): Answered
{
    if ("choice" in sent) {
        return sent.choice;
    }

    return "square" in sent ? { square: sent.square.toUpperCase() } : "cards" in sent ? { cards: sent.cards } : { said: sent.text };
}

/** The player closed a package's card that its call left (D-507): it is gone on every page and every device, and after a reload. */
export async function closeCard(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ close: z.string().min(1).max(200) }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send the key of the card to close: { close }." });
        return;
    }

    if (served.card?.shown.key === parsed.data.close) {
        served.card = undefined;
        served.notify();
    }

    sendJson(response, 202, {});
}

/** Whether a page is seen now, as it says when it comes in sight or goes out of it (D-455): a question on pages no one sees goes to the chat. */
export async function pageSeen(request: IncomingMessage, response: ServerResponse, served: Served): Promise<void>
{
    const parsed = z.object({ page: z.string().min(1).max(64), seen: z.boolean() }).strict().safeParse(await readBody(request));

    if (!parsed.success) {
        sendJson(response, 400, { error: "Send the page's id and whether it is seen: { page, seen }." });
        return;
    }

    served.seen.set(parsed.data.page, parsed.data.seen);
    watchHidden(served);
    sendJson(response, 202, {});
}

/**
 * Keeps the page's request open, to tell it "changed" whenever a file of the campaign changes; the page reads again, and comes back by itself after a pause.
 * When the last page closes while the master asks and none comes back soon, the question goes to the form or to words (ASK-1).
 */
export function listenForChanges(request: IncomingMessage, response: ServerResponse, served: Served): void
{
    response.writeHead(200, { ...securityHeaders, "Content-Type": "text/event-stream; charset=utf-8", "Cache-Control": "no-store" });
    response.write("retry: 2000\n\n");
    served.pages.add(response);

    if (fromPhone(request, served)) {
        served.phonePages.add(response);
    }

    const id = new URL(request.url ?? "/", "http://localhost").searchParams.get("page");

    if (id !== null && id !== "") {
        served.pageIds.set(response, id);
    }

    clearTimeout(served.returning);
    request.on("close", () => {
        served.pages.delete(response);
        served.phonePages.delete(response);
        served.pageIds.delete(response);
        served.seen.delete(id ?? "");
        watchHidden(served);
        const asked = served.asked;

        if (served.pages.size === 0 && asked !== undefined) {
            clearTimeout(served.returning);
            served.returning = setTimeout(() => served.pages.size === 0 && served.asked === asked && asked.settle("absent"), served.pageReturn).unref();
        }
    });
    // The table's chat takes up the campaign's last one as its first page comes.
    served.master?.listened?.();
}

/** How the player answered a question, in words: the button's label, their own words, the square or how many cards; none when it ended without an answer. */
function answerWords(choice: Answered, { title, labels }: Asked): string | undefined
{
    if (typeof choice === "number") {
        return labels[choice];
    }

    if (typeof choice !== "object") {
        return undefined;
    }

    // Never which cards: the master may read the chat again.
    return "said" in choice ? choice.said : "square" in choice ? choice.square : `${title}: ${choice.cards.length}`;
}

/** Reads what a package's card shows, never in the way of its question: given once it answers, with nothing to show when it fails or is late (D-507). */
function readCard(card: CardAsked | undefined, read: (card: ShownCard) => void): void
{
    if (card === undefined) {
        return;
    }

    void card.shows().then((shows) => read({ widget: card.widget, key: card.key, ...(shows === undefined ? {} : { shows }) }), () => read({ widget: card.widget, key: card.key }));
}

/**
 * The game changed (D-507): the card a call left stays only while its widget shows what it showed after the last dice, the moment it is about, as a death
 * save while its character is down; shown otherwise, or not at all, it goes, whatever the package. A widget that cannot be read leaves it.
 */
export function checkLeftCard(served: Served): void
{
    const left = served.card;

    if (left === undefined) {
        return;
    }

    void served.session.ready().then(() => withFiles(served.session, () => left.widget.shows())).then((shows) => {
        if (served.card === left && JSON.stringify(shows) !== JSON.stringify(left.shown.shows)) {
            served.card = undefined;
            served.notify();
        }
    }, () => undefined);
}

/** A die of a rest spent from the page (ASK-14): the engine rolls it and the question stays, read again; refused for a question that asks no dice, or no longer. */
async function spendOne(response: ServerResponse, served: Served, id: string, field: string): Promise<void>
{
    const asked = served.asked;

    if (asked?.spending === undefined || asked.id !== id) {
        sendJson(response, 409, { error: "The master no longer asks this." });
        return;
    }

    await served.session.ready();

    // The question may have ended while the files were read again, as with the button that ends it from another page.
    if (served.asked !== asked) {
        sendJson(response, 409, { error: "The master no longer asks this." });
        return;
    }

    const refused = withFiles(served.session, () => asked.spending?.spend(field));
    served.notify();

    if (refused === undefined) {
        sendJson(response, 202, {});
    } else {
        sendJson(response, 409, { error: refused });
    }
}

/** How many points the player spends on the roll (ASK-18): kept with the question, which stays, and taken off once a check is chosen. */
function givePoints(response: ServerResponse, served: Served, id: string, count: number): void
{
    const points = served.asked?.id === id ? served.asked.rows?.points : undefined;

    if (points === undefined) {
        sendJson(response, 409, { error: "The master no longer asks this." });
        return;
    }

    points.give(count);
    served.notify();
    sendJson(response, 202, {});
}

/** The points a roll takes as they are now (ASK-18); none when the campaign does not read, as the question then waits for nothing to show. */
export function pointsShown(points: Points, served: Served): PointsAsked | undefined
{
    try {
        return withFiles(served.session, () => points.shown());
    } catch {
        return undefined;
    }
}

/**
 * While a question waits and every open page says no one sees it, as in a tab behind, it goes to the form or to words after a short while (D-455); a page
 * seen again, or one that says nothing of itself, keeps it on the page.
 */
function watchHidden(served: Served): void
{
    const asked = served.asked;
    const unseen = served.pages.size > 0 && [...served.pages].every((page) => served.seen.get(served.pageIds.get(page) ?? "") === false);

    if (asked === undefined || !unseen) {
        clearTimeout(served.hiding);
        served.hiding = undefined;
        return;
    }

    served.hiding ??= setTimeout(() => {
        served.hiding = undefined;
        const still = served.pages.size > 0 && [...served.pages].every((page) => served.seen.get(served.pageIds.get(page) ?? "") === false);

        if (still && served.asked === asked) {
            asked.settle("absent");
        }
    }, served.pageHidden).unref();
}
