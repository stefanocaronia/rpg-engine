// Looks at the dashboard in Chrome as a player would (D-272): a screenshot, what the console said (errors of the page and of its policy included), and with --aria
// the page as a screen reader reads it. `npm run build`, then, for one:
//   node --experimental-strip-types test/demo/look.ts --system 5e --width 360 --theme light --click "text=Combat" --click ".rows >> text=insight" --out tmp/look/combat.png
// --click takes a Playwright selector, --dblclick one clicked twice in a row on the same point, --press a key (Tab, ArrowRight), --type words for what has the focus, --wait milliseconds, --wheel notches over the map
// (in above 0; "12@.party-mark" over what a selector finds), --pinch a spread of two fingers on it (nearer above 1), in the order given; --full takes the whole page, --scale the pixels of the screen per pixel of the page (1.25 for a screen scaled to 125%), --still reduces
// motion; --ask 1 has the demo ask the page the first of its questions (D-279), as with --ask 1 --click ".asked-check" --wait 900 for a die in the air.
// --chat gives the page the chat with a master of the demo's own (test/demo/master.ts), which answers each sentence typed; --resumed, a chat the campaign
// takes up, cut as the game was closed; --taken-up, one taken up whole, and --taken-up-empty, one with no flow kept; --section opens the page at a
// section, as --chat --section chat, or --section world/lore; --setup serves a campaign just made, still in its setup, anew each time;
// --launcher opens the launcher's page, served by a launcher of the demo's own (test/demo/launcher.ts) with a few campaigns, or none with --empty: opening
// one leads to the demo's campaign, whose page leads back; --query adds what the address asks, as --query "opened=1"; --locale sets the browser's language, which the launcher's page writes in, as --locale it-IT; --page serves a page built apart, in that folder, in place of dist/dashboard.
// --hosts none or --hosts out starts the AI apps not installed, or not signed in to (test/demo/hosts.ts), which the page installs and signs in to;
// --hosts key, Claude Code signed in with an API key; --hosts busy, as none, with Claude Code's first install and sign-in under way in another window,
// which looking again finds done. --touch looks under a finger, as a phone does: the page's manners of a touch screen, with --width 375.
// Without --url it serves the demo campaign of tmp/dashboard-demo on a free port, of free play, or with --system 5e the 5e's of tmp/dashboard-demo-5e, with
// the 5e's repository beside this one; with --town, the one of tmp/dashboard-demo-town, the party in a town (CIT-7); with --writing, the one of tmp/dashboard-demo-writing, a campaign for writing an adventure (D-627);
// with --levels, the one of tmp/dashboard-demo-levels, the party on a floor of a palace (LVL-4); with --cards, the one of tmp/dashboard-demo-cards, with two decks (D-670), as --cards --ask 1 --section decks; with --street fantasy or --street modern, the one of
// tmp/dashboard-demo-street-fantasy or -modern, the party on a street of carts or of cars (D-660). It uses the Chrome installed. Not part of the tests.
import { mkdirSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { parseArgs } from "node:util";
import { chromium, type Page } from "playwright-core";
import { serveDemo } from "./demo.ts";
import { hostsState } from "./hosts.ts";

const { values, tokens } = parseArgs({
    options: {
        url: { type: "string" },
        width: { type: "string", default: "1280" },
        height: { type: "string", default: "900" },
        scale: { type: "string", default: "1" },
        theme: { type: "string", default: "dark" },
        click: { type: "string", multiple: true },
        dblclick: { type: "string", multiple: true },
        press: { type: "string", multiple: true },
        type: { type: "string", multiple: true },
        wait: { type: "string", multiple: true },
        wheel: { type: "string", multiple: true },
        pinch: { type: "string", multiple: true },
        out: { type: "string", default: "tmp/look/page.png" },
        full: { type: "boolean" },
        still: { type: "boolean" },
        aria: { type: "boolean" },
        ask: { type: "string" },
        system: { type: "string", default: "free" },
        chat: { type: "boolean" },
        resumed: { type: "boolean" },
        "taken-up": { type: "boolean" },
        "taken-up-empty": { type: "boolean" },
        setup: { type: "boolean" },
        launcher: { type: "boolean" },
        empty: { type: "boolean" },
        query: { type: "string" },
        locale: { type: "string" },
        page: { type: "string" },
        section: { type: "string" },
        hosts: { type: "string" },
        touch: { type: "boolean" },
        town: { type: "boolean" },
        writing: { type: "boolean" },
        levels: { type: "boolean" },
        cards: { type: "boolean" },
        street: { type: "string" },
    },
    tokens: true,
});

const steps = tokens.flatMap((token) => (token.kind === "option" && ["click", "dblclick", "press", "type", "wait", "wheel", "pinch"].includes(token.name) ? [{ name: token.name, value: token.value ?? "" }] : []));
const demo = values.url === undefined
    ? await serveDemo([0], values.system === "5e" ? "5e" : "free", {
        chat: values.resumed === true ? "resumed" : values["taken-up"] === true ? "taken-up" : values["taken-up-empty"] === true ? "taken-up-empty" : values.chat === true,
        setup: values.setup === true,
        launcher: values.launcher === true ? (values.empty === true ? "empty" : true) : false,
        ...(values.page === undefined ? {} : { page: resolve(values.page) }),
        hosts: hostsState(values.hosts),
        town: values.town === true,
        levels: values.levels === true,
        cards: values.cards === true,
        writing: values.writing === true,
        street: values.street === "modern" ? "modern" : values.street === "fantasy" ? "fantasy" : undefined,
    })
    : undefined;
const browser = await chromium.launch({ channel: "chrome" });

try {
    const page = await browser.newPage({
        viewport: { width: Number(values.width), height: Number(values.height) },
        deviceScaleFactor: Number(values.scale),
        colorScheme: values.theme === "light" ? "light" : "dark",
        reducedMotion: values.still ? "reduce" : "no-preference",
        ...(values.locale === undefined ? {} : { locale: values.locale }),
        ...(values.touch === true || values.pinch !== undefined ? { hasTouch: true } : {}),
    });
    const said: string[] = [];
    page.on("console", (message) => said.push(`${message.type()}: ${message.text()}`));
    page.on("pageerror", (error) => said.push(`error: ${error.message}`));
    const start = values.url ?? (values.launcher === true ? demo?.launcher : demo?.url) ?? "";
    await page.goto(`${start}${values.query === undefined ? "" : `/?${values.query}`}${values.section === undefined ? "" : `#/${values.section}`}`);
    // The page has read view when it shows a sheet, or the section asked, or says why not.
    await page.waitForSelector(".band, .notice, .setup, main > *", { timeout: 10_000 });
    // The served page's loading screen covers it until the page's code takes it away, once faded (shell/loading.ts).
    await page.waitForSelector("#loading", { state: "detached", timeout: 10_000 });

    // The demo asks on the page, and the call waits for the click of the steps: what it said comes at the end.
    const question = values.ask === undefined || demo === undefined ? undefined : demo.questions[(Number(values.ask) - 1) % demo.questions.length];
    const asking = question === undefined ? undefined : demo?.ask(question);

    if (asking !== undefined) {
        await page.waitForSelector(".asked, .asked-notice", { timeout: 5_000 });
    }

    for (const step of steps) {
        if (step.name === "click") {
            await page.locator(step.value).first().click();
        } else if (step.name === "dblclick") {
            await page.locator(step.value).first().dblclick();
        } else if (step.name === "press") {
            await page.keyboard.press(step.value);
        } else if (step.name === "type") {
            await page.keyboard.type(step.value);
        } else if (step.name === "wheel") {
            await wheel(page, Number(step.value.split("@")[0]), step.value.split("@")[1]);
        } else if (step.name === "pinch") {
            await pinch(page, Number(step.value));
        } else {
            await page.waitForTimeout(Number(step.value));
        }

        // What a click asks the server for, and a flash, take a moment.
        await page.waitForTimeout(400);
    }

    // A lazy picture out of sight, as a row of a list hidden behind its reader on a phone, never loads: it is not waited for.
    await page.waitForFunction(() => [...document.images].every((image) => image.complete || (image.loading === "lazy" && image.getClientRects().length === 0)));
    mkdirSync(dirname(resolve(values.out)), { recursive: true });
    await page.screenshot({ path: values.out, fullPage: values.full === true });
    console.log(`Screenshot: ${resolve(values.out)}`);
    console.log(said.length === 0 ? "Console: nothing." : `Console:\n${said.join("\n")}`);

    if (values.aria) {
        console.log(`\n${await page.locator("body").ariaSnapshot()}`);
    }

    if (asking !== undefined) {
        await page.close();
        console.log(`The master heard: ${await asking}`);
    }
} finally {
    await browser.close();
    await demo?.close();
}

/** Turns the wheel over the middle of the map, or of what `over` selects on it: each notch in when the count is above 0, out below it. */
async function wheel(page: Page, notches: number, over = ".map-svg"): Promise<void>
{
    const box = await page.locator(over).first().boundingBox();

    if (box === null) {
        throw new Error("No map to turn the wheel over: open the World section first (--section world).");
    }

    await page.mouse.move(box.x + box.width / 2, box.y + box.height / 2);

    for (let notch = 0; notch < Math.abs(notches); notch++) {
        await page.mouse.wheel(0, notches > 0 ? -100 : 100);
        await page.waitForTimeout(30);
    }
}

/** Two fingers on the middle of the map, spread apart by the factor (above 1 nearer, below farther), as a phone's pinch. */
async function pinch(page: Page, factor: number): Promise<void>
{
    const box = await page.locator(".map-svg").first().boundingBox();

    if (box === null) {
        throw new Error("No map to pinch: open the World section first (--section world).");
    }

    const session = await page.context().newCDPSession(page);
    const [x, y, from] = [box.x + box.width / 2, box.y + box.height / 2, 30];
    const fingers = (spread: number) => [{ x: x - spread, y, id: 0 }, { x: x + spread, y, id: 1 }];
    await session.send("Input.dispatchTouchEvent", { type: "touchStart", touchPoints: fingers(from) });

    for (let step = 1; step <= 10; step++) {
        await session.send("Input.dispatchTouchEvent", { type: "touchMove", touchPoints: fingers(from * (1 + (factor - 1) * step / 10)) });
        await page.waitForTimeout(20);
    }

    await session.send("Input.dispatchTouchEvent", { type: "touchEnd", touchPoints: [] });
}
