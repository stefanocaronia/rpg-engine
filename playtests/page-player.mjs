// The player's dashboard in a playtest (D-658): the page the campaign's table serves, in the Chrome installed, where the AI player opens the chat with the
// master and writes in it as a person does. What the player reads of each turn is the chat as the page shows it; what the master asks there the player
// answers, and the answer is clicked on the real page; the scenario's moments are done on it; after each master turn, what the page showed is kept. How to
// run it: README.md in this folder.
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { basename, dirname, join, resolve } from "node:path";
import { chromium } from "playwright-core";
import { parse } from "yaml";
import { notYetRead } from "./one-answer.mjs";

// How often the question the master asks is looked for, and the chat's state, while the master plays its turn, in milliseconds.
const askedPoll = 250;
const statePoll = 500;
// How long a question may take to show on the page before the run answers it through the page's own request and says so.
const bannerWait = 10_000;
// How long the page is given to draw a section after its address changes.
const drawWait = 1200;
// How long the page's controls may take to show, a chat to open, and the table to take the player's words.
const controlWait = 30_000;
const openWait = 120_000;
const sayWait = 10_000;
// How long the turns of a fight the page holds back are let through at their own pace before the player shows them all.
const heldWait = 60_000;
// The attribute the run leaves on the chat's last message before the player's words (chatText reads it by name, in the page).
const chatMark = "data-playtest-mark";
// How many screenshots the player sees in an evening: a chat holds at most 100 images, and the dialogue's own turns need room.
const sightLimit = 60;

/**
 * The scenario's moments on the page (--moments): before the player's message `before`, a setting changed, a note written, a library folder turned on, someone
 * talked to, a tab looked at (`look`, with what `ask` asks of it), a file attached to the player's next words with the chat's paperclip (`attach`, from the
 * moments' folder), and what the player is told.
 */
export function readMoments(file)
{
    const moments = file === undefined ? [] : parse(readFileSync(file, "utf8")) ?? [];

    if (!Array.isArray(moments) || moments.some((moment) => !(Number.isInteger(moment?.before) && moment.before > 1))) {
        throw new Error(`${file}: write a list of moments, each with before, the number of a player's message from 2, and a setting, a note, a library folder, talk, look, attach or tell.`);
    }

    const attached = moments.filter((moment) => moment.attach !== undefined).map((moment) => ({ moment, path: resolve(dirname(file), String(moment.attach)) }));
    const missing = attached.filter((one) => !existsSync(one.path)).map((one) => one.path);

    if (missing.length > 0) {
        throw new Error(`${file}: no file to attach at ${missing.join(", ")}.`);
    }

    return moments.map((moment) => (moment.attach === undefined ? moment : { ...moment, attach: attached.find((one) => one.moment === moment).path }));
}

/**
 * The page and its player for one session: `askPlayer(prompt, schema)` is a turn of the player's chat, answered as `schema` says. Everything it does goes to
 * the session's dialogue and to page/.
 */
export function pagePlayer({ folder, askPlayer, moments })
{
    const pageFolder = join(folder, "page");
    mkdirSync(pageFolder, { recursive: true });
    // seen: the screenshots of the last master turn not yet shown to the player;
    // shown: each section's last accessibility tree the player saw, to send only what changed.
    // attaching: the files a moment attaches to the player's next words.
    const state = { link: undefined, browser: undefined, page: undefined, answered: new Set(), busy: false, timer: undefined, turn: 0, seen: [], shown: new Map(), sent: 0, said: false, attaching: [] };

    const note = (line) => appendFileSync(join(pageFolder, "console.txt"), `M${state.turn} ${line}\n`);

    const chatNow = async () => (await getJson(`${state.link}api/master`).catch(() => undefined))?.chat ?? { state: "none" };

    // The chat in sight: beside the page where the window has room for it, else its own section.
    const chatInSight = async () => {
        const chat = state.page.locator(".chat-page").first();

        if (!(await chat.waitFor({ state: "visible", timeout: drawWait * 4 }).then(() => true, () => false))) {
            await show("chat");
            await chat.waitFor({ state: "visible", timeout: controlWait });
        }
    };

    // The chat's messages since the player's last words, as text, as the player reads them: the master's, the rolls, the table's lines, the questions; what
    // the page says only to a screen reader left out. `waiting` keeps a question that waits, which the run gives the player apart.
    const chatSince = (waiting) => state.page.evaluate(chatText, { waiting });

    // Marks the chat's last message on the page, before the player's words: what comes after it is the turn's. A count would not do, as the chat keeps only
    // its last messages and stops growing.
    const markChat = () =>
        state.page.evaluate((mark) => {
            document.querySelectorAll(`.chat-log .chat-message[${mark}]`).forEach((item) => item.removeAttribute(mark));
            // The line of a trial that runs stays last whatever is said after it: no mark on it.
            [...document.querySelectorAll(".chat-log .chat-message:not(.chat-trial)")].at(-1)?.setAttribute(mark, "");
        }, chatMark);

    const poll = async () => {
        if (state.busy || state.page === undefined) {
            return;
        }

        state.busy = true;

        try {
            const asked = (await getJson(`${state.link}api/asked`))?.asked;

            if (asked && !state.answered.has(asked.id)) {
                state.answered.add(asked.id);
                await answer(asked, Date.now());
            }
        } catch (error) {
            note(`run: ${error.message}`);
        } finally {
            state.busy = false;
        }
    };

    // A question the run cannot play as the player would is still answered, through the page's request and said, so that the master's turn never waits half
    // an hour: with the player's reply, or the first button when the player gave none.
    const answer = async (asked, seen) => {
        // Cards are touched on their deck's page, where the question is (ASK-19).
        if (asked.pick !== undefined) {
            await pickCards(asked, seen);
            return;
        }

        // A question waits among the chat's messages; where the chat is not in sight, in the banner over the page; a death save of the player's character, on
        // the heartbeat card with its one button (D-461). Turns of a fight held back are let through first, as the question may be among them.
        await releaseHeld();
        const banner = state.page.locator("li.chat-message.from-asked.waiting.here, section.asked:not(.leaving), section:has(button.dying-roll)").first();
        const shown = await banner.waitFor({ state: "visible", timeout: bannerWait }).then(() => Date.now()).catch(() => undefined);

        if (shown === undefined) {
            note(`run: the question "${asked.question}" did not show on the page within ${bannerWait / 1000} s`);
        } else {
            // The page while it asks, as the player sees it before answering.
            await keep(`M${state.turn}-asked-${asked.id.slice(0, 8)}`).catch((error) => note(`run: the question not kept: ${error.message}`));
        }

        // The dice of a rest only the page shows (ASK-14): the player says how many, and they are rolled one at a time.
        if (asked.spend !== undefined) {
            await spendDice(asked, seen);
            return;
        }

        const reply = await (asked.square ? pickSquare(asked) : pickButton(asked))
            .catch((error) => {
                note(`run: the player gave no answer (${error.message}); the first button instead`);
                return { index: 0, label: asked.labels[0], fallback: true };
            });
        const clicked = shown === undefined ? await answerWithoutBanner(asked, reply) : await click(banner, asked, reply).catch((error) => {
            note(`run: the click failed (${error.message})`);
            return answerWithoutBanner(asked, reply);
        });
        const timing = { asked: asked.id, title: asked.title, question: asked.question, labels: asked.labels, square: asked.square === true, reply, shownMs: shown === undefined ? null : shown - seen, answeredMs: Date.now() - seen, clicked };
        appendFileSync(join(pageFolder, "asked.jsonl"), JSON.stringify(timing) + "\n");
        const choices = asked.labels.join(" · ") + (asked.square ? " · a square of the map" : "");
        // What reached the master: a click, an answer sent around the page, or one the server refused, as when the question had already changed.
        const how = clicked === true ? "" : clicked === false ? " (not on the page: see page/console.txt)" : ` (not delivered: ${clicked}; the master got another answer or none)`;
        record(folder, "Page", `(${asked.title}: ${asked.question})\n\n${choices} → ${reply.square ?? reply.label ?? `«${reply.words}»`}${reply.points === undefined ? "" : ` (+${reply.points} ${asked.points.field})`}${how}`);
    };

    // The cards the master asks for, on the page of their deck: the player reads the words so far and the table as the page says it, then touches theirs there,
    // takes the question back by its button, or writes what they do. A card drawn from the deck itself is one touch with nothing to choose.
    const pickCards = async (asked, seen) => {
        const { pick } = asked;
        const notice = state.page.locator(".asked-notice").first();
        const table = state.page.locator(".asked-cards").first();
        await state.page.locator(".asked-notice, .asked-cards").first().waitFor({ state: "visible", timeout: bannerWait }).catch(() => undefined);

        if (!(await table.isVisible()) && await notice.isVisible()) {
            await notice.click();
        }

        const isShown = await table.waitFor({ state: "visible", timeout: bannerWait }).then(() => true, () => false);
        const shownMs = Date.now() - seen;
        const cards = state.page.locator(".deck-felt .deck-card.asked-card");
        const pile = state.page.locator(".deck-pile button.pile-cards");
        // The trick before is seen whole, then taken, and the cards asked for come after it: a person waits for them too.
        await cards.or(pile).first().waitFor({ state: "visible", timeout: bannerWait }).catch(() => undefined);
        await state.page.waitForTimeout(drawWait);
        const count = await cards.count();

        if (!isShown || (count === 0 && await pile.count() === 0)) {
            note(`run: the cards of "${asked.question}" did not show on the page; its first button instead`);
            await post("/api/answer", { asked: asked.id, choice: 0 });
            return;
        }

        const name = `M${state.turn}-cards-${asked.id.slice(0, 8)}`;
        await keep(`${name}-asked`);
        // As they lie, from the left: the order of the keyboard's steps.
        const order = await cards.evaluateAll((all) => all.map((card, index) => ({ index, at: Number(card.dataset.at), label: card.getAttribute("aria-label") })).sort((one, other) => one.at - other.at));
        const others = await state.page.locator(".deck-felt").evaluate((felt) => {
            const lying = [...felt.querySelectorAll(".deck-card:not(.asked-card):not([aria-hidden=true])")].map((card) => card.getAttribute("aria-label"));
            const counts = [...felt.querySelectorAll(".deck-label, .pile-cards")].map((label) => label.getAttribute("aria-label") ?? label.textContent);
            return [...counts, ...lying].filter(Boolean).join(" · ");
        });
        const line = await state.page.locator(".asked-cards-count").first().innerText().catch(() => "");
        const many = pick.least === pick.most ? `${pick.most}` : `from ${pick.least} to ${pick.most}`;
        const prompt = [
            notYetRead(folder, await chatSince(false)),
            `(The page of the cards shows the master's question: «${asked.question}», and under it: «${line}». On the table of «${pick.deck}»: ${others || "nothing else"}. ${
                count === 0 ? `You draw from the deck itself: ${many} to draw; give as many numbers as you draw, 1 for the first.` : `The cards you may touch, from the left: ${order.map(({ label }, index) => `${index + 1}. ${label}`).join(" · ")}. Touch ${many}: give their numbers.`
            } Or leave cards empty and, in words, write what you do instead${asked.labels.length === 0 ? "" : `, or give a button's text exactly: ${asked.labels.join(" · ")}`}.)`,
        ].filter(Boolean).join("\n\n");
        const schema = {
            type: "object",
            required: ["cards"],
            properties: { cards: { type: "array", items: { type: "integer", minimum: 1 }, description: "the numbers of the cards you touch, in order" }, words: { type: "string", description: "only when you touch no card: a button's text, or what you do or say instead" } },
        };
        const given = await askPlayer(prompt, schema).catch((error) => {
            note(`run: the player gave no answer (${error.message}); the first cards instead`);
            return { cards: Array.from({ length: Math.max(1, pick.least) }, (_, index) => index + 1) };
        });
        const wanted = [...new Set(given.cards)].filter((number) => count === 0 || number <= count).slice(0, pick.most);
        const said = given.words?.trim() ?? "";
        const button = asked.labels.findIndex((label) => label.trim() === said);
        const answeredFrom = Date.now();
        let what;

        if (wanted.length < pick.least || (wanted.length === 0 && said !== "")) {
            what = said === "" ? "nothing that could be touched: the first button" : `«${said}»`;

            if (button >= 0 || said === "") {
                await table.locator(".asked-cards-line button.quiet").nth(Math.max(0, button)).click();
            } else {
                await writeAndSend(said);
            }
        } else {
            what = count === 0 ? `${wanted.length} from the deck` : wanted.map((number) => order[number - 1].label).join(" · ");

            for (const number of wanted) {
                await (count === 0 ? pile.click() : touchCard(cards.nth(order[number - 1].index)));
                await state.page.waitForTimeout(200);
            }

            if (pick.least !== pick.most) {
                await table.locator(".button.gold").click();
            }
        }

        const isTaken = await until(async () => (await getJson(`${state.link}api/asked`))?.asked?.id !== asked.id, sayWait);

        if (!isTaken) {
            note(`run: "${asked.question}" still waits after ${what}; its first button instead`);
            await post("/api/answer", { asked: asked.id, choice: 0 });
        }

        // The cards fly to their places before the page is kept.
        await state.page.waitForTimeout(drawWait * 2);
        sight("decks", await keep(`${name}-moved`));
        appendFileSync(join(pageFolder, "asked.jsonl"), JSON.stringify({ asked: asked.id, title: asked.title, question: asked.question, pick: { deck: pick.deck, from: pick.from, least: pick.least, most: pick.most, of: count }, reply: what, shownMs, seenAt: seen, answeredFrom, taken: isTaken }) + "\n");
        record(folder, "Page", `(Cards: ${asked.question})\n\n${what}${isTaken ? "" : " (not taken: see page/console.txt)"}`);
    };

    // A card is touched near its left corner, that no other covers, however it is turned.
    const touchCard = async (card) => {
        const at = await card.evaluate((element) => {
            const felt = element.offsetParent.getBoundingClientRect();
            const [width, height] = [element.offsetWidth, element.offsetHeight];
            const corner = new DOMMatrix(getComputedStyle(element).transform).transformPoint(new DOMPoint(6 - width / 2, 0));
            return { x: felt.left + 1 + width / 2 + corner.x, y: felt.top + 1 + height / 2 + corner.y };
        });
        await state.page.mouse.click(at.x, at.y);
    };

    // The buttons, as the chat shows them: the player reads the master's words so far, then presses one or writes what they do.
    const pickButton = async (asked) => {
        const prompt = [
            notYetRead(folder, await chatSince(false)),
            `(The chat shows the master's question: «${asked.question}», with these buttons: ${asked.labels.join(" · ")}. Press one, giving its text exactly, or write what you do instead.)`,
            pointsInWords(asked),
        ].filter(Boolean).join("\n\n");
        const points = asked.points === undefined ? {} : { points: { type: "integer", minimum: 0, maximum: asked.points.value, description: "how many points you add to the roll before pressing; 0 for none" } };
        const schema = { type: "object", required: ["answer"], properties: { answer: { type: "string", description: "one button's text exactly, or your own words" }, ...points } };
        const said = await askPlayer(prompt, schema);
        const given = said.answer.trim();
        const index = asked.labels.findIndex((label) => label.trim() === given);
        const spent = asked.points?.adds[index] === true ? Math.min(asked.points.value, Math.max(0, Math.trunc(Number(said.points) || 0))) : 0;
        return index >= 0 ? { index, label: asked.labels[index], ...(spent === 0 ? {} : { points: spent }) } : { words: given };
    };

    // Where the character goes: the map as the page draws it, in words, and the squares it can still reach in a fight.
    const pickSquare = async (asked) => {
        const map = (await getJson(`${state.link}api/view`))?.place?.map;
        const prompt = [
            notYetRead(folder, await chatSince(false)),
            `(The dashboard shows the master's question on the map: «${asked.question}». ${mapInWords(map)} Give the square where your character goes, such as E4, or press ${
                asked.labels.map((label) => `«${label}»`).join(" or ")
            }.)`,
        ].filter(Boolean).join("\n\n");
        const reach = map?.reach ?? [];
        const schema = { type: "object", required: ["answer"], properties: { answer: { type: "string", description: "a square such as E4, or the button's text exactly" } } };
        const given = (await askPlayer(prompt, schema)).answer.trim();
        const index = asked.labels.findIndex((label) => label.trim() === given);

        if (index >= 0) {
            return { index, label: asked.labels[index] };
        }

        const square = given.toUpperCase().replace(/\s+/g, "");
        return /^[A-Z]{1,3}\d{1,3}$/.test(square) && (reach.length === 0 || reach.includes(square)) ? { square } : { index: 0, label: asked.labels[0], refused: given };
    };

    const click = async (banner, asked, reply) => {
        const roll = banner.locator("button.dying-roll");

        if (await roll.count() > 0) {
            await roll.click();
            return true;
        }

        const buttons = banner.locator(".asked-buttons > button");
        // A package's card that draws its own roll, as a death save of a game system: its button, wherever the question shows too, as a player presses it.
        const own = state.page.locator("section.ask-card:not(.leaving) .ext-card button:not([aria-disabled=true])");

        if (await buttons.count() === 0 && await own.count() > 0) {
            await own.first().click();
            return true;
        }

        // A question on the map has its button first, before those of its labels.
        const first = (await buttons.count()) - asked.labels.length;

        // The player's own words: the banner's field, or, for a question in the chat, the chat's own, whose words then answer it.
        if (reply.words !== undefined) {
            const own = banner.locator("form.asked-own");

            if (await own.count() > 0) {
                await own.locator("input").fill(reply.words);
                await own.locator("button[type=submit]").click();
            } else {
                await writeAndSend(reply.words);
            }

            return true;
        }

        if (reply.square !== undefined && first > 0) {
            await buttons.nth(0).click();
            const sheet = state.page.locator("dialog.map-sheet");
            await sheet.locator("input").fill(reply.square);
            const go = sheet.locator("button.map-sheet-go");

            if (await go.isEnabled()) {
                await go.click();
                return true;
            }

            note(`run: ${reply.square} cannot be chosen on the map; the first button instead`);
            await sheet.locator("header button").click();
            reply.refused = reply.square;
            delete reply.square;
            reply.index = 0;
            reply.label = asked.labels[0];
        }

        // The points added to the roll before the dice, one press of the card's plus each (ASK-18).
        for (let count = 0; count < (reply.points ?? 0); count++) {
            await banner.locator(".asked-points-step").last().click();
        }

        await buttons.nth(Math.max(0, first) + (reply.index ?? 0)).click();
        return true;
    };

    // A rest's dice: the player reads the master's words and the dice left, says how many to spend, and each is rolled on the card, its roll awaited.
    const spendDice = async (asked, seen) => {
        const dice = asked.spend.dice.map((one) => `${one.value} of ${one.max} d${one.sides}${one.adds === 0 ? "" : ` (+${one.adds} each)`}`).join(", ");
        const { gives } = asked.spend;
        const prompt = [
            notYetRead(folder, await chatSince(false)),
            `(The dashboard shows the master's question: «${asked.question}». ${asked.spend.who} has ${gives.field} ${gives.value}${gives.max === undefined ? "" : ` of ${gives.max}`}, and hit dice to spend: ${dice}. You roll them one at a time on the page and stop when you like. How many do you spend? 0 for none.)`,
        ].filter(Boolean).join("\n\n");
        const schema = { type: "object", required: ["dice"], properties: { dice: { type: "integer", minimum: 0, description: "how many dice you spend, one at a time" } } };
        const wanted = await askPlayer(prompt, schema).then((given) => Math.max(0, Math.trunc(Number(given.dice) || 0))).catch((error) => {
            note(`run: the player gave no answer (${error.message}); no dice spent`);
            return 0;
        });
        const spent = [];

        for (let count = 0; count < wanted; count++) {
            const now = (await getJson(`${state.link}api/asked`))?.asked;
            const die = now?.spend?.dice.find((one) => one.value > 0);

            if (now?.id !== asked.id || die === undefined) {
                break;
            }

            const rolls = now.spend.rolls.length;
            const roll = state.page.locator("button.spend-roll:not([aria-disabled=true])").first();
            const clicked = await roll.click({ timeout: 2000 }).then(() => true, () => false);

            if (!clicked) {
                const sent = await post("/api/answer", { asked: asked.id, spend: die.field });

                if (!sent.startsWith("2")) {
                    note(`run: a die of "${asked.question}" not spent through /api/answer: ${sent}`);
                }
            }

            spent.push(await rolled(asked.id, rolls) ?? "no roll came back");
        }

        const ended = await state.page.locator("button.spend-done").first().click({ timeout: 2000 }).then(() => true, () => false);

        if (!ended) {
            note(`run: the rest of "${asked.question}" ended through /api/answer, not on the page`);
            await post("/api/answer", { asked: asked.id, choice: 0 });
        }

        appendFileSync(join(pageFolder, "asked.jsonl"), JSON.stringify({ asked: asked.id, title: asked.title, question: asked.question, spend: { wanted, spent }, answeredMs: Date.now() - seen }) + "\n");
        record(folder, "Page", `(${asked.title}: ${asked.question})\n\n${wanted === 0 ? "No dice spent" : `${wanted} dice to spend → ${spent.join("; ")}`}${ended ? "" : " (not on the page: see page/console.txt)"}`);
    };

    // A roll of a rest's die once the server has it: its face and total, or undefined after a few seconds.
    const rolled = async (id, before) => {
        for (let tries = 0; tries < 40; tries++) {
            const now = (await getJson(`${state.link}api/asked`))?.asked;

            // Another question in its place: this die's roll will never come.
            if (now?.id !== id) {
                return undefined;
            }

            const roll = now.spend?.rolls?.[before];

            if (roll !== undefined) {
                // The dice land on the page before the next is rolled.
                await state.page.waitForTimeout(drawWait);
                return `${roll.face} +${roll.adds} = ${roll.total}`;
            }

            await state.page.waitForTimeout(askedPoll);
        }

        return undefined;
    };

    // The choices the master prepared on the sheet, as a new level's (D-556): offered to the player once a turn until made, then picked, rolled and confirmed
    // on the page's own requests, as its panel sends them.
    const makeChoices = async () => {
        const waiting = ((await getJson(`${state.link}api/choices`).catch(() => undefined))?.sets ?? []).filter((set) => set.confirmed === undefined);

        for (const set of waiting) {
            const items = set.items.map((item, index) => {
                const pick = item.least === item.most ? `pick ${item.most}` : `pick ${item.least} to ${item.most}`;
                const options = item.options.map((option) => `«${option.label}»${option.notation === undefined ? "" : ` (rolls ${option.notation})`}`).join(" · ");
                return `${index + 1}. ${item.question} (${pick}): ${options}`;
            });
            const prompt = `(Your sheet on the dashboard shows the choices «${set.title}» for ${set.who}, waiting for you:\n${
                items.join("\n")
            }\nMake them now, as you would, or leave them for later. For each item, in order, give the options you pick by their exact text; one that rolls is rolled when you pick it. Then a sentence to the master, said when you confirm.)`;
            const schema = {
                type: "object",
                required: ["now", "picks", "said"],
                properties: {
                    now: { type: "boolean", description: "true to make them now, false to leave them for later" },
                    picks: { type: "array", items: { type: "array", items: { type: "string" } }, description: "for each item, in order, the options picked by their exact text" },
                    said: { type: "string" },
                },
            };
            const reply = await askPlayer(prompt, schema);

            if (!reply.now) {
                record(folder, "Page", `(Choices «${set.title}»: left for later)`);
                continue;
            }

            const results = [];

            for (const [index, item] of set.items.entries()) {
                const picked = (reply.picks[index] ?? []).map((given) => item.options.find((option) => option.label.trim() === given.trim() || option.text.trim() === given.trim())).filter(Boolean);
                const rolls = picked.find((option) => option.notation !== undefined);
                const body = rolls === undefined ? { id: set.id, item: index, answer: picked.map((option) => option.text) } : { id: set.id, item: index, roll: rolls.text };
                results.push(`${item.question}: ${picked.map((option) => option.label).join(", ") || "nothing"} → ${(await post("api/choices", body)).slice(0, 3)}`);
            }

            const confirmed = (await post("api/choices", { id: set.id, confirm: true, said: reply.said })).slice(0, 3);
            // The player's sentence goes to the master as a sentence said on the page does: the run waits for the turn the table starts with it.
            state.said ||= confirmed === "200" && reply.said.trim() !== "";
            record(folder, "Page", `(Choices «${set.title}», made on the sheet)\n\n${results.join("\n")}\nConfirmed → ${confirmed}, with «${reply.said}»`);
        }
    };

    const post = async (path, body) => {
        const response = await fetch(`${state.link}${path.replace(/^\//, "")}`, { method: "POST", headers: { "Content-Type": "application/json", Origin: state.link.replace(/\/$/, "") }, body: JSON.stringify(body) });
        return `${response.status} ${await response.text()}`;
    };

    const answerWithoutBanner = async (asked, reply) => {
        note(`run: the question "${asked.question}" answered through /api/answer, not on the page`);
        const body = reply.words !== undefined ? { asked: asked.id, text: reply.words } : reply.square !== undefined ? { asked: asked.id, square: reply.square } : { asked: asked.id, choice: reply.index };
        const response = await fetch(`${state.link}api/answer`, { method: "POST", headers: { "Content-Type": "application/json", Origin: state.link.replace(/\/$/, "") }, body: JSON.stringify(body) });
        return response.ok ? false : `HTTP ${response.status}`;
    };

    // Words written in the chat's field and sent with its button, as the player does; whether the table took them.
    const writeAndSend = async (text, wait = sayWait) => {
        await chatInSight();
        const field = state.page.locator(".chat-page textarea.chat-field").first();
        await field.waitFor({ state: "visible", timeout: controlWait });
        await field.fill(text);
        await state.page.locator(".chat-page button.chat-send").first().click();
        return until(async () => {
            const now = await getJson(`${state.link}api/master`).catch(() => undefined);
            return now?.chat?.state === "turn" || now?.messages?.findLast((message) => message.from === "player")?.text?.trim() === text.trim();
        }, wait);
    };

    // The files a moment attached, put in the chat's file picker as the paperclip does, and seen over the field before the words go; said where they are not.
    const attachFiles = async () => {
        const files = state.attaching;
        state.attaching = [];

        if (files.length === 0) {
            return false;
        }

        const shown = await state.page.locator(".chat-page input.chat-picker").first().setInputFiles(files)
            .then(() => state.page.locator(".chat-page .chat-attached .chat-file").nth(files.length - 1).waitFor({ state: "visible", timeout: controlWait }))
            .then(() => true, (error) => {
                note(`run: ${files.map((file) => basename(file)).join(", ")} not attached (${error.message})`);
                return false;
            });

        if (shown) {
            await keep(`M${state.turn}-attached`);
            record(folder, "Page", `Attached to the player's words: ${files.map((file) => basename(file)).join(", ")}`);
        }

        return shown;
    };

    // The turns of a fight the chat holds back (T-402), let through as a person does: Next while the page offers it; at the page's own pace, waited for, all
    // shown once they take longer than a person would wait.
    const releaseHeld = async () => {
        const since = Date.now();
        let next = 0;

        while (await state.page.locator(".chat-held").first().isVisible().catch(() => false)) {
            const held = state.page.locator(".chat-held").first();

            if (await held.locator("button.chat-next").isVisible().catch(() => false)) {
                await held.locator("button.chat-next").click();
                next += 1;
            } else if (Date.now() - since > heldWait) {
                await held.locator("button.chat-all").click();
                note(`run: the fight's turns still held after ${heldWait / 1000} s: Show all pressed`);
                break;
            }

            await state.page.waitForTimeout(statePoll);
        }

        if (next > 0) {
            note(`run: Next pressed ${next} times on the fight's turns`);
        }
    };

    const show = async (section) => {
        await state.page.evaluate((address) => {
            window.location.hash = address;
        }, `#/${section}`);
        await state.page.waitForTimeout(drawWait);
    };

    const keep = async (name) => {
        const path = join(pageFolder, `${name}.png`);
        await state.page.screenshot({ path });
        const tree = await state.page.locator("body").ariaSnapshot().catch((error) => `(no snapshot: ${error.message})`);
        writeFileSync(join(pageFolder, `${name}.aria.yaml`), tree);
        return { path, tree };
    };

    // A section's screenshot goes to the player when it differs from the last one they saw, up to the images a chat can hold.
    const sight = (section, kept) => {
        if (state.shown.get(section) === kept.tree) {
            return;
        }

        if (state.sent >= sightLimit) {
            note(`run: ${section} changed, but the player has seen ${sightLimit} images tonight and gets no more`);
            return;
        }

        state.shown.set(section, kept.tree);
        state.sent += 1;
        state.seen.push(kept.path);
    };

    // The app, the model and the effort chosen where a chat is opened, as the player chooses them, then a new chat opened.
    const chooseAndOpen = async ({ host, model, effort }) => {
        const start = state.page.locator(".chat-start").first();
        await start.waitFor({ state: "visible", timeout: controlWait });
        const app = await hostReady(host);
        const chosen = modelChoice(app.models, model);

        if (chosen === undefined) {
            throw new Error(`${app.name} lists no model ${model}: it lists ${app.models.map((one) => one.id).join(", ") || "none"}`);
        }

        const row = start.locator(".app-row").filter({ hasText: app.name }).first();

        if ((await row.getAttribute("aria-checked")) !== "true") {
            await row.click();
        }

        const button = start.locator("button#chat-model");
        await button.waitFor({ state: "visible", timeout: controlWait });
        await button.click();
        const pop = start.locator(".model-pop");
        await pop.locator(".model-option-name").filter({ hasText: exactly(chosen.name) }).first().click();

        if (effort !== undefined) {
            await button.click();
            await pop.locator(".model-thinking button[role=radio]").filter({ hasText: exactly(effort) }).first().click();
            await state.page.keyboard.press("Escape");
        }

        await keep("chat-start");
        // A campaign played before offers its last chat again: a new one, as each session is.
        const fresh = start.locator(".chat-buttons button.button:not(.gold)");
        await ((await fresh.count()) > 0 ? fresh.first() : start.locator(".chat-buttons button[type=submit]").first()).click();
        return chosen;
    };

    // The host as the page knows it once it said its models, as the page asks every app as it shows them.
    const hostReady = async (host) => {
        let app;
        await until(async () => {
            app = (await getJson(`${state.link}api/master`).catch(() => undefined))?.hosts?.find((one) => one.id === host);
            return app?.ready === true && app.models.length > 0;
        }, controlWait);

        if (app?.ready !== true) {
            throw new Error(`${app?.name ?? host} is not ready on this computer: ${JSON.stringify(app ?? "not listed")}`);
        }

        return app;
    };

    return {
        /** The table's page, opened in the Chrome installed at 1280 in the dark theme. */
        async open(link)
        {
            state.link = link;
            state.browser = await chromium.launch({ channel: "chrome" });
            state.page = await state.browser.newPage({ viewport: { width: 1280, height: 900 }, colorScheme: "dark" });
            state.page.on("console", (message) => ["error", "warning"].includes(message.type()) && note(`${message.type()}: ${message.text()}`));
            state.page.on("pageerror", (error) => note(`pageerror: ${error.message}`));
            // The table takes up the campaign's last chat as its page starts to listen: from then on openChat knows whether one is there.
            const listening = state.page.waitForResponse((response) => new URL(response.url()).pathname.endsWith("/events"), { timeout: controlWait });
            await state.page.goto(link);
            await listening;
            record(folder, "Page", `The dashboard is open at ${link}.`);
        },
        /**
         * Opens the chat from the page, as the player does: the app, the model and the effort chosen, then a new chat. Where a control of the page will not be
         * played, the chat is opened by the page's own request instead, and said in page/console.txt. The chat of the evening before, which the table took up
         * by itself, is closed first: each session is a new master chat.
         */
        async openChat({ host, model, effort })
        {
            const closed = await post("/api/master", { close: true });

            if (!closed.startsWith("2")) {
                throw new Error(`The chat of the evening before did not close: ${closed}`);
            }

            await chatInSight();
            const chosen = await chooseAndOpen({ host, model, effort }).catch(async (error) => {
                note(`run: the chat not opened from the page (${error.message}); opened through /api/master`);
                const app = await hostReady(host);
                const fallback = modelChoice(app.models, model) ?? { id: model };
                const sent = await post("/api/master", { open: { host, model: fallback.id, ...(effort === undefined ? {} : { effort }), fresh: true } });

                if (!sent.startsWith("2")) {
                    throw new Error(`The chat did not open through /api/master: ${sent}`);
                }

                return fallback;
            });
            let chat;
            await until(async () => {
                chat = await chatNow();
                return chat.state === "idle" || chat.state === "ended";
            }, openWait);

            if (chat.state !== "idle") {
                throw new Error(`The chat with the master did not open: ${chat.why ?? chat.state}`);
            }

            await state.page.waitForTimeout(drawWait);
            await keep("chat-opened");
            record(folder, "Page", `The chat is open on the page: ${chat.host}, ${chat.model}${chat.effort === undefined ? "" : `, ${chat.effort}`} (asked ${chosen.id}${effort === undefined ? "" : `, ${effort}`}).`);
        },
        /** The chat as the table shows it to the page: its state, idle, turn or ended, and why it ended. */
        chatNow,
        /** The player's words, written in the chat's field and sent with its button; through the page's own request where the table did not take them, and said. */
        async say(text)
        {
            await chatInSight();
            await releaseHeld();
            await markChat();
            // Words with a file wait longer to be taken, as the file goes first: sent again by the request, they would reach the master twice.
            const attached = await attachFiles();
            const taken = await writeAndSend(text, attached ? controlWait : sayWait).catch((error) => {
                note(`run: the words not sent from the chat's field (${error.message})`);
                return false;
            });

            if (!taken) {
                note("run: the player's words sent through /api/master, not from the chat's field");
                const sent = await post("/api/master", { say: text });

                if (!sent.startsWith("2")) {
                    throw new Error(`The table did not take the player's words: ${sent}`);
                }
            }
        },
        /** Waits for the master's turn to end, `wait` at most: the chat's state then, idle, or ended with why. */
        async turnOver(wait)
        {
            let chat;
            await until(async () => {
                chat = await chatNow();
                return chat.state !== "turn";
            }, wait);
            return chat;
        },
        /** Whether a turn of the master's began within `wait`, as one a sentence said on the page starts. */
        async turnBegun(wait)
        {
            await markChat();
            return until(async () => (await chatNow()).state === "turn", wait);
        },
        /**
         * What the player reads of the turn that ended, as the chat shows it: the fight's turns held back let through, then its messages since the player's words
         * as text; kept as `<label>-chat.png`.
         */
        async read(label)
        {
            await chatInSight();
            await releaseHeld();
            await state.page.waitForTimeout(drawWait);
            const text = await chatSince(true);
            await keep(`${label}-chat`);
            return text;
        },
        /** The master's turn `count` begins: the page is watched for its questions. */
        turnBegins(count)
        {
            state.turn = count;
            state.timer = setInterval(() => void poll(), askedPoll);
        },
        /** The master's turn ended: what the page shows now, in the sections the game has, is kept. */
        async turnEnds(count)
        {
            clearInterval(state.timer);

            if (state.page === undefined) {
                return;
            }

            const fight = (await getJson(`${state.link}api/view`).catch(() => undefined))?.openScene?.type === "combat";

            for (const section of ["party", "scene", ...(fight ? ["combat"] : [])]) {
                await show(section);

                if (section === "scene") {
                    // A player scrolls to the map: its last rows and who is where, below the fold beside the chat, are in the picture too.
                    await state.page.evaluate(() => document.querySelector(".lm-where")?.scrollIntoView({ block: "end" }));
                }

                sight(section, await keep(`M${count}-${section}`));
            }

            await makeChoices().catch((error) => note(`run: the choices not made: ${error.message}`));
        },
        /**
         * Before the player's message `count`: the scenario's moments for it, done on the page; returns what the player is told of them, and whether the
         * player said a sentence to the master on the page, or confirmed choices with one, which the table brings to the master as a turn of its own.
         */
        async momentsBefore(count)
        {
            const told = [];
            let said = false;

            for (const moment of moments.filter((one) => one.before === count)) {
                if (state.page !== undefined && (moment.setting || moment.note || moment.library)) {
                    const done = await act(moment);
                    record(folder, "Page", `Before P${count}: ${done}`);
                }

                if (state.page !== undefined && moment.talk) {
                    const done = await talk(moment);
                    record(folder, "Page", `Before P${count}: ${done.text}`);
                    said ||= done.said;
                }

                // A tab looked at on purpose: shown to the player even when unchanged, with what the scenario asks of it.
                if (state.page !== undefined && moment.look) {
                    await show(moment.look);
                    const kept = await keep(`P${count}-look-${moment.look.replaceAll("/", "-")}`);
                    state.shown.set(moment.look, kept.tree);
                    state.sent += 1;
                    state.seen.push(kept.path);
                    told.push(`(Organizer: you look at ${moment.look} on the dashboard, its image below. ${moment.ask ?? "Say in page what it tells you."})`);
                    record(folder, "Page", `Before P${count}: ${moment.look} shown to the player`);
                }

                // A file the player attaches: it goes with their next words, as the paperclip sends it.
                if (state.page !== undefined && moment.attach) {
                    state.attaching.push(moment.attach);
                    told.push(`(Organizer: you have attached the file «${basename(moment.attach)}» to your next message with the chat's paperclip: it goes to the master with your words.)`);
                    record(folder, "Page", `Before P${count}: ${basename(moment.attach)} to be attached to the player's words`);
                }

                if (moment.tell) {
                    told.push(`(Organizer: ${moment.tell})`);
                }
            }

            said ||= state.said;
            state.said = false;
            return { told, said };
        },
        /** The screenshots the player has not seen yet, taken once: called right before the player's message, after any turn the page started. */
        takeSeen()
        {
            const seen = state.seen;
            state.seen = [];
            return seen;
        },
        /** The session's end: what the Journal and the World show by then is kept, a tab each, before the page closes. */
        async close()
        {
            clearInterval(state.timer);

            if (state.page !== undefined) {
                for (const tab of ["journal/quests", "journal/story", "journal/companions", "journal/notes", "world/map", "world/lore", "world/documents", "world/calendar"]) {
                    await show(tab).then(() => keep(`end-${tab.replace("/", "-")}`)).catch((error) => note(`run: ${tab} not kept: ${error.message}`));
                }
            }

            await state.browser?.close();
        },
    };

    // A moment as the page's own sections do it: a setting by the request Settings sends, a note by the one Notes sends, shared when the moment says so.
    async function act(moment)
    {
        const send = (path, body) =>
            state.page.evaluate(async ([address, sent]) => {
                const response = await fetch(address, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(sent) });
                return `${response.status} ${await response.text()}`;
            }, [path, body]);

        if (moment.setting) {
            await show("settings");
            const answer = await send("/api/config", { setting: moment.setting.name, value: String(moment.setting.value) });
            await keep(`P${moment.before}-settings`);
            return `${moment.setting.name} set to ${moment.setting.value} in Settings (${answer.trim()})`;
        }

        // A folder already on this computer, turned on for the campaign as the Library tab does (D-491 (13)): no window asks again.
        if (moment.library) {
            await show("packages/library");
            const answer = await send("/api/library", { action: "add", path: moment.library });
            await state.page.waitForTimeout(drawWait);
            await keep(`P${moment.before}-library`);
            return `${moment.library} turned on in the Library of Packages (${answer.trim()})`;
        }

        await show("journal");
        const id = `${Date.now().toString(36)}-playtest`;
        const written = await send("/api/notes", { id, title: moment.note.title, text: moment.note.text });
        const shared = moment.note.share ? await send("/api/notes", { share: id }) : "";
        await keep(`P${moment.before}-journal`);
        return `a note «${moment.note.title}» written (${written.trim()})${moment.note.share ? `, shared with the master (${shared.trim()})` : ""}`;
    }

    // Talking to someone from the page (D-495): their name in Scene opens the sentence, the player writes the rest, and the page sends it to the table's chat.
    async function talk(moment)
    {
        await show("scene");
        const name = state.page.locator(`button.act.talk[data-name="${moment.talk.replaceAll('"', '\\"')}"]`).first();

        if (!(await name.isVisible().catch(() => false))) {
            note(`run: no «Talk to ${moment.talk}» on the page`);
            return { text: `no way to talk to ${moment.talk} on the page`, said: false };
        }

        await name.click();
        const sheet = state.page.locator("dialog.act-sheet");
        const field = sheet.locator("textarea.act-words");
        const start = await field.inputValue();
        const prompt = [
            notYetRead(folder, await chatSince(false)),
            `(${moment.ask ?? `On the dashboard you click ${moment.talk}'s name to talk to them.`} The page has written «${start.trim()}»: write what you say, as you would in the chat; it goes to the master as your words.)`,
        ].filter(Boolean).join("\n\n");
        const schema = { type: "object", required: ["words"], properties: { words: { type: "string", description: `what you say to ${moment.talk}` } } };
        const words = await askPlayer(prompt, schema).then((given) => String(given.words).trim()).catch(() => "");

        if (words === "") {
            await sheet.locator("button.act-cancel").click();
            return { text: `talking to ${moment.talk} on the page: the player said nothing`, said: false };
        }

        await field.fill(`${start}${words}`);
        const go = sheet.locator("button.act-go");
        const button = (await go.textContent())?.trim() ?? "";
        await go.click();
        await state.page.waitForTimeout(drawWait);
        await keep(`P${moment.before}-said`);
        const strip = (await state.page.locator(".act-strip").textContent().catch(() => ""))?.trim() ?? "";
        return { text: `«${start}${words}» said to the master on the page (${button}; ${strip || "no strip"})`, said: true };
    }
}

/**
 * The chat's messages after the one the run marked, all of them where none is marked, as the player reads them: each as its words in sight, what only a screen reader hears left out,
 * the player's own left out; a roll, a question and a line of the table's said for what they are. `waiting`, false, leaves out a question that waits.
 */
function chatText({ waiting })
{
    const all = [...document.querySelectorAll(".chat-log .chat-message")];
    const items = all.slice(all.findIndex((item) => item.hasAttribute("data-playtest-mark")) + 1);
    // Each copy measured out of sight, so that its words are those the page draws, without its hidden ones.
    const frame = document.createElement("div");
    frame.className = "chat-log";
    frame.style.cssText = "position: fixed; left: -20000px; top: 0; width: 640px;";
    const list = document.createElement("ol");
    list.className = "chat-messages";
    frame.append(list);
    document.body.append(frame);
    const kinds = [["from-roll", "Roll"], ["from-asked", "Question"], ["from-table", "Table"]];
    const texts = items.filter((item) => !item.classList.contains("from-player") && (waiting || !item.classList.contains("waiting"))).map((item) => {
        const copy = item.cloneNode(true);
        copy.querySelectorAll(".visually-hidden").forEach((hidden) => hidden.remove());
        // The italics the player sees, a thought or a letter, kept as marks: a plain text would lose who speaks.
        copy.querySelectorAll("em").forEach((words) => words.textContent.trim() !== "" && (words.prepend("*"), words.append("*")));
        list.append(copy);
        const words = copy.innerText.replace(/\n{3,}/g, "\n\n").trim();
        copy.remove();
        const kind = kinds.find(([name]) => item.classList.contains(name))?.[1];
        return words === "" ? "" : kind === undefined ? words : `(${kind}) ${words}`;
    });
    frame.remove();
    return texts.filter(Boolean).join("\n\n");
}

/** The model of the list the run asked: by its id, else the alias it stands under, as `haiku` for claude-haiku-5-5. */
function modelChoice(models, asked)
{
    return models.find((model) => model.id === asked) ?? models.find((model) => !/\d/.test(model.id) && asked.includes(model.id));
}

/** A pattern for a control's whole text, as written. */
function exactly(text)
{
    return new RegExp(`^\\s*${text.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`);
}

/** Asks `check` every half second until it is true or `wait` passes; whether it became true. */
async function until(check, wait)
{
    const end = Date.now() + wait;

    while (Date.now() < end) {
        if (await check()) {
            return true;
        }

        await new Promise((done) => setTimeout(done, statePoll));
    }

    return false;
}

/** The map of the place as the page draws it, in words: its rows with their letters and numbers, its legend, who stands where, and the squares in reach. */
function mapInWords(map)
{
    if (!map) {
        return "The page shows no map.";
    }

    const letters = Array.from({ length: map.columns }, (_, index) => String.fromCharCode(65 + index));
    const rows = map.lines.map((line, index) => `${String(index + 1).padStart(2)} ${[...line.padEnd(map.columns)].join(" ")}`);
    const legend = map.legend.map((entry) => `${entry.symbol} ${entry.name}`).join(", ");
    const standing = map.at.map((one) => `${one.name} ${one.square}`).join(", ");
    return [
        `The map, a square each (# a wall, . the floor, + a door):\n   ${letters.join(" ")}\n${rows.join("\n")}`,
        legend && `Legend: ${legend}.`,
        standing && `Who stands where: ${standing}.`,
        map.reach?.length ? `Squares you can still reach this turn: ${map.reach.join(", ")}.` : "",
    ].filter(Boolean).join("\n");
}

async function getJson(address)
{
    const response = await fetch(address);
    return response.ok ? await response.json() : undefined;
}

function record(folder, label, text)
{
    appendFileSync(join(folder, "dialogue.md"), `**${label}**\n\n${text}\n\n`);
}

/** The points of a counter the card of a roll lets the player add before the dice (ASK-18), in words; none when it shows none. */
function pointsInWords(asked)
{
    const { points } = asked;
    const which = asked.labels.filter((_, index) => points?.adds[index] === true);
    return points === undefined
        ? undefined
        : `(On the card you may also spend ${points.field} on ${which.join(" or ")}: you have ${points.value}${points.max === undefined ? "" : ` of ${points.max}`}, each adds 1 to the total, and they are gone once spent.)`;
}
