// The window `rpg open` shows at once, as the icon is clicked: a page that says RPG Engine is opening, served by `rpg open` itself while it reaches the
// launcher, which then sends the window to the launcher's page, or says why it could not.
import { createHash } from "node:crypto";
import { createServer } from "node:http";
import { join } from "node:path";
import { codeAndBase } from "../../core/language.ts";
import type { RefusalBody } from "../../core/refusal.ts";
import { files } from "../../core/store.ts";
import { builtPage, loadingHtml, send, sendJson } from "../page/index.ts";

/** The page of the wait, served until its window took what it waited for. */
export interface WaitingPage
{
    url: string;
    /** The launcher's link, or why it was not reached: the window goes there, or says why in its language, `said` beside the refusal's words, code and values. */
    reached(answer: { url: string; } | RefusalBody): void;
    /** Done once the window took the answer, or after `keep` ms where none asked for it, as where no window opened; the page's server closed. */
    ended: Promise<void>;
}

// The window asks every fifth of a second; the server waits that long for it after the answer, at most.
const askEvery = 200;
const keepWait = 15_000;

// The languages the page ships that are written from right to left, and the two marks that set a value apart in them: U+2068 before it, U+2069 after.
const rightToLeft = ["ar", "he"];
const isolateStart = String.fromCodePoint(0x2068);
const isolateEnd = String.fromCodePoint(0x2069);

/** What the window of the wait says for each reason the launcher was not reached, by its code: the launcher's page's own phrases, which its translations hold. */
export const waitingRefusals = new Map([
    ["launcher-not-started", "RPG Engine did not start within {seconds} seconds: try again. If it happens again, type rpg launcher in a terminal to see why."],
    ["launcher-silent", "RPG Engine is already running, at {url}, but does not answer: end its process, {pid}, or restart the computer, then try again."],
    ["launcher-not-quit", "RPG Engine {version} is still running, at {url}, and did not close: end its process, {pid}, or restart the computer, then try again."],
]);

/** Serves the page of the wait on a port of this machine, in the language given, as the launcher's page would speak it, from the built page's words. */
export async function serveWaitingPage(language: string = systemLanguage(), keep = keepWait, built: string = builtPage): Promise<WaitingPage>
{
    const words = waitingWords(language, built);
    const page = waitingHtml(words.text, words.language, built);
    let answer: { url: string; } | (RefusalBody & { said: string; }) | undefined;
    let taken = (): void => undefined;
    const ended = new Promise<void>((done) => (taken = done));

    const server = createServer((request, response) => {
        if (request.url === "/ready") {
            sendJson(response, 200, answer ?? { waiting: true });

            if (answer !== undefined) {
                taken();
            }
        } else if (request.url === "/" || request.url?.startsWith("/?") === true) {
            send(response, 200, "text/html; charset=utf-8", page.html, page.policy);
        } else {
            send(response, 404, "text/plain; charset=utf-8", "Nothing here.");
        }
    });
    const port = await new Promise<number>((done, failed) => {
        server.once("error", failed);
        server.listen(0, "127.0.0.1", () => {
            const address = server.address();
            done(typeof address === "object" && address !== null ? address.port : 0);
        });
    });
    server.unref();

    const closed = ended.then(() => new Promise<void>((done) => server.close(() => done())));
    return {
        url: `http://127.0.0.1:${String(port)}/`,
        reached: (given) => {
            answer = "error" in given ? { ...given, said: waitingRefusal(given, words.language, built) } : given;
            setTimeout(taken, keep).unref();
        },
        ended: closed,
    };
}

/** The words of the wait in a language the page ships, its base language's, else English: the launcher's own phrase for a campaign being opened. */
export function waitingWords(language: string, built: string = builtPage): { text: string; language: string; }
{
    const phrase = "Opening {name}: it can take a few seconds…";
    const own = shippedPhrase(phrase, language, built);
    return { text: (own?.text ?? phrase).replace("{name}", "RPG Engine"), language: own?.code ?? "en" };
}

// Why the launcher was not reached, as its page says it by the refusal's code, in the window's language, else in the page's English; the engine's words
// for a code with no phrase here, or where a value of the phrase did not come.
function waitingRefusal(refusal: RefusalBody, language: string, built: string): string
{
    const phrase = waitingRefusals.get(refusal.code ?? "");
    const values = refusal.values ?? {};
    const names = phrase === undefined ? [] : [...phrase.matchAll(/\{(\w+)\}/g)].map((found) => found[1]);

    if (phrase === undefined || names.some((name) => values[name] === undefined)) {
        return refusal.error;
    }

    // As on the page, each value keeps its own order in a window written from right to left.
    const isolated = (value: string): string => (rightToLeft.includes(language) ? `${isolateStart}${value}${isolateEnd}` : value);
    return (shippedPhrase(phrase, language, built)?.text ?? phrase).replace(/\{(\w+)\}/g, (whole, name: string) => (values[name] === undefined ? whole : isolated(values[name])));
}

// A phrase in the first file of the page's words for a language that has it, with that file's code: the language's own, then its base language's where
// written in the same script, as the page reads them; undefined where none has it, or reads.
function shippedPhrase(phrase: string, language: string, built: string): { text: string; code: string; } | undefined
{
    const codes = codeAndBase(language);

    for (const code of [...codes, codes.at(-1) === "no" ? "nb" : ""].filter((one) => /^[a-z]{2,3}(-[a-z0-9]{2,8})*$/.test(one))) {
        try {
            const read: unknown = JSON.parse(files().text(join(built, "i18n", `${code}.json`)) ?? "null");
            const text = typeof read === "object" && read !== null && Object.hasOwn(read, phrase) ? (read as Record<string, unknown>)[phrase] : undefined;

            if (typeof text === "string" && text !== "") {
                return { text, code };
            }
        } catch {
            // A file that does not read: the next, else English.
        }
    }

    return undefined;
}

// The language this computer speaks, as the browser would take it.
function systemLanguage(): string
{
    return Intl.DateTimeFormat().resolvedOptions().locale;
}

// The page: the launcher's colours and title, its loading screen, where the launcher's own takes over without a move, its words under it, and the few
// lines that ask whether the launcher was reached, then go there with what the address asked, or say why not. Its policy runs only that script, by its hash.
function waitingHtml(text: string, language: string, built: string): { html: string; policy: string; }
{
    const script = [
        `const ask = () => fetch("/ready").then((r) => r.json()).then((a) => {`,
        `  if (a.url) { location.replace(a.url.replace(/\\/$/, "") + "/" + location.search); }`,
        `  else if (a.error) { document.querySelector("p").textContent = a.said || a.error; document.body.classList.add("failed"); }`,
        `  else { setTimeout(ask, ${String(askEvery)}); }`,
        `}, () => setTimeout(ask, ${String(askEvery)}));`,
        "ask();",
    ].join("\n");
    const hash = createHash("sha256").update(script).digest("base64");
    const html = [
        "<!doctype html>",
        `<html lang="${language}" translate="no"${rightToLeft.includes(language) ? ' dir="rtl"' : ""}>`,
        '<meta charset="utf-8">',
        '<meta name="color-scheme" content="light dark">',
        "<title>RPG Engine</title>",
        "<style>",
        // The page's ground and the rules of its loading screen (parts/loading.css), the same sizes and place, with the page's colours as values.
        "body { margin: 0; font: 1.05rem system-ui, sans-serif; color: light-dark(#182c4c, #eff0fa);",
        "  background: radial-gradient(1200px 400px at 50% -200px, light-dark(rgb(66 104 178 / 0.1), rgb(66 104 178 / 0.22)), transparent), light-dark(#f3ede2, #06132b); }",
        ".loading { position: fixed; inset: 0; display: grid; place-items: center; }",
        ".loading-art { position: relative; width: 192px; }",
        ".loading-art .robot { display: block; width: 100%; height: auto; }",
        ".loading-art .robot-die { display: none; }",
        ".loading-die { position: absolute; inset-inline: 30%; top: 54%; aspect-ratio: 1; overflow: hidden; }",
        ".loading-frames { display: block; width: 100%; height: auto; }",
        ".loading-frames .shade { fill: light-dark(#7a4a00, #6e4c0c); }",
        ".loading-frames .face { fill: #f5c63e; stroke: #4268b2; stroke-width: 0.45; stroke-linejoin: round; }",
        "@media (prefers-reduced-motion: no-preference) { .loading-frames { animation: loading-spin 960ms steps(24) infinite; } }",
        ".failed .loading-frames { animation: none; }",
        "@keyframes loading-spin { to { transform: translateY(-100%); } }",
        // The words under the robot, which stays where the launcher's page shows it.
        "p { position: fixed; inset-inline: 0; top: calc(50% + 96px + 1.5rem); margin: 0 auto; max-width: 32rem; text-align: center; padding: 0 1.5rem; }",
        "@media (max-width: 600px) { .loading-art { width: 136px; } p { top: calc(50% + 68px + 1.5rem); } }",
        "</style>",
        `<body>${loadingHtml(built)}`,
        `<p role="status">${escaped(text)}</p>`,
        `<script>${script}</script>`,
        "",
    ].join("\n");
    return { html, policy: `default-src 'none'; script-src 'sha256-${hash}'; style-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'` };
}

function escaped(text: string): string
{
    return text.replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll(">", "&gt;");
}
