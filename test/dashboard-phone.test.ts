// The door to the player's phone on the home network (T-317, D-597): opened from the computer's page alone, it lets in only a device paired by its code, used
// once; the device stays paired, by a cookie for a year, until the player forgets it; the door keeps its port, and every table opens it once it was turned on.
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer, request } from "node:http";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { type Dashboard, startDashboard } from "../src/server/dashboard/index.ts";
import { deviceCookie, deviceName, doorPhrases } from "../src/server/dashboard/phone/index.ts";
import { campaignPrefId } from "../src/server/dashboard/prefs.ts";
import { pageHtml } from "../src/server/page/index.ts";
import { pageFolder } from "./i18n/phrases.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;
let session: SessionStore;
let dashboard: Dashboard;
let port: number;
// The player's data folder, where the door keeps what it remembers, and the time now, which a code of the QR code lasts by.
let home: string;
let now: Date;
// The home network of the tests: this computer's own address, which the door answers at as it would at 192.168.1.20.
let addresses: string[];

beforeEach(async () => {
    folder = makeTempFolder();
    home = makeTempFolder();
    now = new Date("2026-11-28T20:00:00Z");
    context = { ...testContext(folder), home, now: () => now };
    const made = await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
    expect(made.exitCode, made.output).toBe(0);
    inPlay(folder);
    session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
    addresses = ["127.0.0.1"];
    await start();
});

afterEach(async () => {
    await dashboard.close();
    session.close();
    removeFolder(folder);
    removeFolder(home);
});

/** Starts the dashboard, as a table does with `table`: the page's words from its sources, as they are before a build; the door at any free port the first time. */
async function start(table = false): Promise<void>
{
    const started = await startDashboard({ ...context, files: session }, session, { ports: [0], page: pageFolder, homeAddresses: () => addresses, phonePorts: [0], opensPhone: table });

    if (started === undefined) {
        throw new Error("The dashboard did not start.");
    }

    dashboard = started;
    port = Number(new URL(dashboard.url).port);
}

describe("the door to the phone", () => {
    it("is closed at the start, and opens from the computer's page with the link of its QR code", async () => {
        expect(await call(port, "GET", "/api/phone")).toMatchObject({ status: 200, body: { phone: false, open: false } });

        const door = await openDoor();
        expect(door.port).not.toBe(port);
        expect((await call(port, "GET", "/api/phone")).body).toEqual({ phone: false, open: true, link: door.link, address: `http://127.0.0.1:${door.port}`, devices: [] });

        const code = await call(port, "GET", "/api/phone/code");
        expect(code.status).toBe(200);
        expect(code.type).toBe("image/svg+xml");
        expect(code.text).toContain("<svg");
    });

    it("lets in nothing without the pairing, nor a wrong code", async () => {
        const door = await openDoor();

        for (const path of ["/", "/api/asked", "/api/phone", "/style.css"]) {
            expect((await call(door.port, "GET", path)).status, path).toBe(403);
        }

        const wrong = await call(door.port, "GET", `/pair?code=${"x".repeat(door.code.length)}`);
        expect(wrong.status).toBe(403);
        expect(wrong.cookie).toBeUndefined();
    });

    it("says why it lets nothing in in the campaign's language, as the page behind it would, with no page around the words", async () => {
        const door = await openDoor();
        const unpaired = await call(door.port, "GET", "/");
        expect(unpaired).toMatchObject({ status: 403, type: "text/html; charset=utf-8" });
        expect(said(unpaired)).toBe("Questo telefono non è abbinato: inquadra il codice QR nelle Impostazioni del gioco, sul computer.");
        expect(said(await call(door.port, "GET", "/", { host: `evil.example:${door.port}` }))).toBe("L'accesso dal telefono risponde solo all'indirizzo del suo codice QR.");

        // The language of the campaign now, not the one it had as the door opened; English for one nobody translated, as the page.
        expect((await runCommandLine(["config", "language", "en"], { ...context, files: session })).exitCode).toBe(0);
        expect(said(await call(door.port, "GET", "/"))).toBe(doorPhrases.unpaired);
        await runCommandLine(["config", "language", "it-CH"], { ...context, files: session });
        expect(said(await call(door.port, "GET", "/"))).toContain("Questo telefono non è abbinato");
        await runCommandLine(["config", "language", "tlh"], { ...context, files: session });
        expect(said(await call(door.port, "GET", "/", { host: "elsewhere" }))).toBe(doorPhrases.elsewhere);

        // A campaign.yaml written by hand that says no language, or does not read: English, and still nothing let in.
        const file = join(folder, "campaign.yaml");
        const written = session.text(file) ?? "";
        session.write(file, written.replace(/^language:.*\n/m, ""));
        expect(said(await call(door.port, "GET", "/"))).toBe(doorPhrases.unpaired);
        session.write(file, "language: [it\n");
        expect(said(await call(door.port, "GET", "/api/asked"))).toBe(doorPhrases.unpaired);
        session.write(file, written);
    });

    it("says it in English where the page's words in the campaign's language do not read, and never what went wrong", async () => {
        const page = makeTempFolder();
        mkdirSync(join(page, "i18n"));
        // A file that holds no phrases at all, as one cut short and written again by hand.
        writeFileSync(join(page, "i18n", "it.json"), "null");
        const other = await startDashboard({ ...context, files: session }, session, { ports: [0], page, homeAddresses: () => addresses, phonePorts: [0] });

        try {
            const at = Number(new URL(other?.url ?? "").port);
            const link = new URL(((await call(at, "POST", "/api/phone", { origin: `http://127.0.0.1:${at}` }, { open: true })).body as { link: string; }).link);
            expect(said(await call(Number(link.port), "GET", "/"))).toBe(doorPhrases.unpaired);
        } finally {
            await other?.close();
            removeFolder(page);
        }
    });

    it("pairs a phone by its code, which then plays the page but neither closes the door nor reads its code", async () => {
        const door = await openDoor();
        const paired = await call(door.port, "GET", `/pair?code=${door.code}`);
        expect(paired.status).toBe(303);
        // To the door's plain address, which the phone keeps among its bookmarks, with a key for a year.
        expect(paired.location).toBe("/");
        expect(paired.cookie).toMatch(new RegExp(`^${deviceCookie}=[\\w-]{43}; Max-Age=31536000; HttpOnly; SameSite=Lax; Path=/$`));

        const cookie = cookieOf(paired);
        expect((await call(door.port, "GET", "/api/asked", { cookie })).status).toBe(200);
        expect((await call(door.port, "GET", "/api/phone", { cookie })).body).toEqual({ phone: true, open: true });
        expect((await call(door.port, "GET", "/api/phone/code", { cookie })).status).toBe(404);
        expect((await call(door.port, "POST", "/api/phone", { cookie, origin: `http://127.0.0.1:${door.port}` }, { open: false })).status).toBe(403);
        expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ open: true });
    });

    it("refuses a paired phone's cookie sent by another site, or at another name", async () => {
        const door = await openDoor();
        const cookie = await pair(door);

        expect((await call(door.port, "GET", "/api/asked", { cookie, "sec-fetch-site": "cross-site" })).status).toBe(403);
        expect((await call(door.port, "POST", "/api/notes", { cookie, origin: "http://evil.example" }, {})).status).toBe(403);
        expect((await call(door.port, "GET", "/api/asked", { cookie, host: `evil.example:${door.port}` })).status).toBe(403);
        // Another site may open the page, as a link does; never read the API.
        expect((await call(door.port, "GET", "/", { cookie, "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" })).status).not.toBe(403);
    });

    it("refuses the cookie from another service at the same address, and reads past one more it set", async () => {
        const door = await openDoor();
        const cookie = await pair(door);
        const key = cookie.split("=")[1];

        expect((await call(door.port, "GET", "/api/asked", { cookie, "sec-fetch-site": "same-site" })).status).toBe(403);
        expect((await call(door.port, "GET", "/api/asked", { cookie: `${deviceCookie}=junk; ${cookie}` })).status).toBe(200);
        expect((await call(door.port, "GET", "/api/asked", { cookie: `other-service=${key}` })).status).toBe(403);
        // The code of the QR code is no key.
        expect((await call(door.port, "GET", "/api/asked", { cookie: `${deviceCookie}=${door.code}` })).status).toBe(403);
    });

    it("keeps the phone away from the campaigns, which open on the computer", async () => {
        const door = await openDoor();
        const cookie = await pair(door);

        expect((await call(door.port, "GET", "/api/home", { cookie })).body).toEqual({ phone: true });
        expect((await call(door.port, "POST", "/api/home", { cookie, origin: `http://127.0.0.1:${door.port}` }, { start: true })).status).toBe(405);
    });

    it("says why when it cannot listen at the address", async () => {
        addresses = ["192.0.2.250"];
        expect(await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: true })).toMatchObject({ status: 409, body: { code: "listen" } });
        expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ open: false });
    });

    it("ends the phone's news as the door closes", async () => {
        const door = await openDoor();
        const news = await listen(door.port, await pair(door), "/events");
        expect(await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: false })).toMatchObject({ status: 200 });
        await news.ended;
    });

    it("never keeps the game going: it ends with the computer's last window", async () => {
        const door = await openDoor();
        const news = await listen(door.port, await pair(door), "/events?page=phone-1");
        expect(dashboard.pages()).toBe(0);

        await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: false });
        await news.ended;
    });

    it("closes from the computer's page, and opens again at the same address, the devices paired still in", async () => {
        const first = await openDoor();
        const cookie = await pair(first);
        expect(await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: false })).toMatchObject({ status: 200, body: { open: false } });
        await expect(call(first.port, "GET", "/")).rejects.toThrow();

        const second = await openDoor();
        expect(second.port).toBe(first.port);
        expect(second.code).not.toBe(first.code);
        expect((await call(second.port, "GET", "/api/asked", { cookie })).status).toBe(200);
    });

    it("pairs by a code used once, which lasts ten minutes, and gives the next device a new one", async () => {
        const door = await openDoor();
        await pair(door);
        const reused = await call(door.port, "GET", `/pair?code=${door.code}`);
        expect(reused.status).toBe(403);
        expect(reused.cookie).toBeUndefined();

        // The computer's page shows a new code, and the picture with it.
        const next = codeOf((await call(port, "GET", "/api/phone")).body);
        expect(next).not.toBe(door.code);
        now = new Date(now.getTime() + 10 * 60_000);
        expect((await call(door.port, "GET", `/pair?code=${next}`)).status).toBe(403);
        const later = codeOf((await call(port, "GET", "/api/phone")).body);
        expect(later).not.toBe(next);
        expect((await call(door.port, "GET", `/pair?code=${later}`)).status).toBe(303);
    });

    it("sends a device paired already that scans the code again to the page, leaving the code for another", async () => {
        const door = await openDoor();
        const cookie = await pair(door);
        const code = codeOf((await call(port, "GET", "/api/phone")).body);
        const again = await call(door.port, "GET", `/pair?code=${code}`, { cookie });
        expect(again).toMatchObject({ status: 303, location: "/" });
        expect(again.cookie).toBeUndefined();
        expect((await call(door.port, "GET", `/pair?code=${code}`)).status).toBe(303);
    });

    it("renews a paired device's cookie for a year at each visit of the page, and lists the devices to the computer alone", async () => {
        const door = await openDoor();
        const cookie = await pair(door, iPhone);
        const visit = { cookie, "sec-fetch-mode": "navigate", "sec-fetch-dest": "document" };
        expect((await call(door.port, "GET", "/", visit)).cookie).toBe(`${cookie}; Max-Age=31536000; HttpOnly; SameSite=Lax; Path=/`);
        expect((await call(door.port, "GET", "/api/asked", { cookie })).cookie).toBeUndefined();

        const paired = now.toISOString();
        expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ devices: [{ name: "iPhone · Safari", paired, seen: paired }] });
        expect((await call(door.port, "GET", "/api/phone", { cookie })).body).toEqual({ phone: true, open: true });

        // Seen again after an hour, written as its last.
        now = new Date(now.getTime() + 60 * 60_000);
        await call(door.port, "GET", "/", visit);
        expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ devices: [{ paired, seen: now.toISOString() }] });
    });

    it("keeps what it remembers in the player's data folder, the keys only as their digests", async () => {
        const door = await openDoor();
        const cookie = await pair(door);
        const kept = JSON.parse(readFileSync(join(home, "phone.json"), "utf8")) as { open: boolean; ports: Record<string, number>; devices: { key: string; }[]; };
        expect(kept.open).toBe(true);
        expect(Object.values(kept.ports)).toEqual([door.port]);
        expect(kept.devices).toHaveLength(1);
        expect(kept.devices[0].key).toMatch(/^[0-9a-f]{64}$/);
        expect(JSON.stringify(kept)).not.toContain(cookie.split("=")[1]);
    });

    it("forgets the devices from the computer's page alone: their pages end, and the door then lets them in no more", async () => {
        const door = await openDoor();
        const cookie = await pair(door);
        const news = await listen(door.port, cookie, "/events");
        expect((await call(door.port, "POST", "/api/phone", { cookie, origin: `http://127.0.0.1:${door.port}` }, { forget: true })).status).toBe(403);

        expect(await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { forget: true })).toMatchObject({ status: 200, body: { open: true, devices: [] } });
        await news.ended;
        expect(said(await call(door.port, "GET", "/api/asked", { cookie }))).toBe("Questo telefono non è abbinato: inquadra il codice QR nelle Impostazioni del gioco, sul computer.");
    });

    it("opens by itself as a table starts, where the player left it on, at the same address: a device paired plays at once", async () => {
        const door = await openDoor();
        const cookie = await pair(door);
        await dashboard.close();

        await start(true);
        expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ open: true, address: `http://127.0.0.1:${door.port}` });
        expect((await call(door.port, "GET", "/api/asked", { cookie })).status).toBe(200);
        await dashboard.close();

        // A chat's own server leaves it closed; turned off, so does the next table.
        await start();
        expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ open: false });
        expect(await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: false })).toMatchObject({ status: 200 });
        await dashboard.close();
        await start(true);
        expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ open: false, devices: [{ name: "" }] });
    });

    it("opens at another port for this time where its own is taken, and says so; its own stays kept", async () => {
        const door = await openDoor();
        await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: false });
        const other = createServer();
        await new Promise<void>((done) => other.listen(door.port, "127.0.0.1", () => done()));

        try {
            const moved = await openDoor();
            expect(moved.port).not.toBe(door.port);
            expect((await call(port, "GET", "/api/phone")).body).toMatchObject({ open: true, moved: true });
            const kept = JSON.parse(readFileSync(join(home, "phone.json"), "utf8")) as { ports: Record<string, number>; };
            expect(Object.values(kept.ports)).toEqual([door.port]);
        } finally {
            await new Promise<void>((done) => other.close(() => done()));
        }
    });

    it("names a device as its browser does", () => {
        expect(deviceName(iPhone)).toBe("iPhone · Safari");
        expect(deviceName("Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Mobile Safari/537.36")).toBe("Android · Chrome");
        expect(deviceName("Mozilla/5.0 (Linux; Android 14; SM-S918B) AppleWebKit/537.36 (KHTML, like Gecko) SamsungBrowser/26.0 Chrome/122.0.0.0 Mobile Safari/537.36")).toBe("Android · Samsung Internet");
        expect(deviceName("Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36 Edg/131.0.0.0")).toBe("Windows · Edge");
        expect(deviceName("Mozilla/5.0 (Macintosh; Intel Mac OS X 10.15; rv:133.0) Gecko/20100101 Firefox/133.0")).toBe("Mac · Firefox");
        expect(deviceName("curl/8.0")).toBe("");
    });

    it("says so when the computer is on no home network", async () => {
        addresses = [];
        expect((await call(port, "GET", "/api/phone")).body).toEqual({ phone: false, open: false, offline: true, devices: [] });
        expect(await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: true })).toMatchObject({ status: 409, body: { code: "offline" } });
    });

    it("closes with the dashboard", async () => {
        const door = await openDoor();
        await dashboard.close();
        await expect(call(door.port, "GET", "/")).rejects.toThrow();
        dashboard = { close: () => Promise.resolve() } as Dashboard;
    });
});

describe("the player's preferences, the same on every device (D-605)", () => {
    const own = (): Record<string, string> => ({ origin: `http://127.0.0.1:${port}` });
    const readPrefs = async (at: number, headers: Record<string, string> = {}) => (await call(at, "GET", "/api/prefs", headers)).body as { campaign?: string; prefs?: unknown; };
    const prefs = async (at: number, headers: Record<string, string> = {}): Promise<unknown> => (await readPrefs(at, headers)).prefs;

    it("keeps them in the player's data folder, and gives them to the computer and to the phone, before the page's first drawing too", async () => {
        const campaign = campaignPrefId(folder);
        expect(campaign).toMatch(/^[0-9a-f]{16}$/);
        expect(await readPrefs(port)).toMatchObject({ campaign, prefs: {} });
        expect((await call(port, "POST", "/api/prefs", own(), { key: `rpg-engine.campaign-theme.${campaign}`, value: "theme:phosphor" })).status).toBe(202);
        expect((await call(port, "POST", "/api/prefs", own(), { key: "rpg-engine.theme", value: "light" })).status).toBe(202);
        expect(await prefs(port)).toEqual({ [`rpg-engine.campaign-theme.${campaign}`]: "theme:phosphor", "rpg-engine.theme": "light" });
        expect(JSON.parse(readFileSync(join(home, "page-prefs.json"), "utf8"))).toEqual({ [`rpg-engine.campaign-theme.${campaign}`]: "theme:phosphor", "rpg-engine.theme": "light" });

        // The phone reads them, and chooses the dice, the colours and the quest it follows, which the computer then reads.
        const door = await openDoor();
        const cookie = await pair(door);
        const fromPhone = { cookie, origin: `http://127.0.0.1:${door.port}` };
        expect(await prefs(door.port, { cookie })).toEqual({ [`rpg-engine.campaign-theme.${campaign}`]: "theme:phosphor", "rpg-engine.theme": "light" });
        expect((await call(door.port, "POST", "/api/prefs", fromPhone, { key: `rpg-engine.campaign-variant.${campaign}.phosphor`, value: "amber" })).status).toBe(202);
        expect((await call(door.port, "POST", "/api/prefs", fromPhone, { key: `rpg-engine.dice-set.${campaign}`, value: "obsidian" })).status).toBe(202);
        expect((await call(door.port, "POST", "/api/prefs", fromPhone, { key: "rpg-engine.followed-quest.Guadoscuro", value: "Find the lost pilgrims" })).status).toBe(202);
        const all = {
            [`rpg-engine.campaign-theme.${campaign}`]: "theme:phosphor",
            "rpg-engine.theme": "light",
            [`rpg-engine.campaign-variant.${campaign}.phosphor`]: "amber",
            [`rpg-engine.dice-set.${campaign}`]: "obsidian",
            "rpg-engine.followed-quest.Guadoscuro": "Find the lost pilgrims",
        };
        expect(await prefs(port)).toEqual(all);

        // What the page's head runs before its first drawing, on the phone too, after which the page's own script reads them.
        const script = await call(door.port, "GET", "/prefs.js", { cookie });
        expect(script.type).toBe("text/javascript; charset=utf-8");
        const given = JSON.parse(/^window\.rpgEnginePrefs = (.*);\n$/.exec(script.text)?.[1] ?? "null") as { campaign?: string; shared: string[]; prefs: Record<string, string>; };
        expect(given.campaign).toBe(campaign);
        expect(given.prefs).toEqual(all);
        expect(given.shared).toEqual(expect.arrayContaining(["rpg-engine.theme", "rpg-engine.campaign-theme.", "rpg-engine.dice-sound"]));
        expect(given.shared).not.toContain("rpg-engine.chat-side");
        expect(pageHtml.indexOf('<script src="/prefs.js"></script>')).toBeLessThan(pageHtml.indexOf('<script src="/boot.js"></script>'));

        // A dashboard started again, as the next evening, still has them.
        await dashboard.close();
        await start();
        expect(await prefs(port)).toEqual(all);
    });

    it("tells the pages open, so that each shows the change", async () => {
        const notice = new Promise<string>((done, fail) => {
            request({ host: "127.0.0.1", port, path: "/events", headers: { host: `127.0.0.1:${port}` } }, (response) => {
                let text = "";
                response.setEncoding("utf8");
                response.on("data", (chunk: string) => {
                    text += chunk;

                    if (text.includes("event: changed")) {
                        response.destroy();
                        done(text);
                    }
                });
            }).on("error", fail).end();
        });
        await new Promise((ready) => setTimeout(ready, 100));
        await call(port, "POST", "/api/prefs", own(), { key: "rpg-engine.dice-sound", value: "off" });
        expect(await notice).toContain("event: changed");
    });

    it("refuses what stays each screen's own, as where the chat stands, and what is no preference", async () => {
        for (
            const sent of [
                { key: "rpg-engine.chat-side", value: "left" },
                { key: "rpg-engine.chat-width", value: "420" },
                { key: "rpg-engine.style-shown", value: "{}" },
                { key: "rpg-group:Inventory", value: "open" },
                { key: "rpg-engine.campaign-theme.", value: "page" },
                { key: "rpg-engine.game-style.fake", value: "theme:phosphor" },
                { key: "rpg-engine.dice-set", value: "obsidian" },
                { key: "rpg-engine.rolls-by-hand", value: "on" },
                { key: "rpg-engine.themes", value: "dark" },
                { key: "rpg-engine.theme", value: "x".repeat(501) },
                { key: "rpg-engine.theme", value: "dark\n" },
                { key: "rpg-engine.theme", value: "dark", more: true },
            ]
        ) {
            expect((await call(port, "POST", "/api/prefs", own(), sent)).status, JSON.stringify(sent)).toBe(400);
        }

        expect(await prefs(port)).toEqual({});
        // A file written by hand keeps only what reads as a preference for every device.
        writeFileSync(join(home, "page-prefs.json"), JSON.stringify({ "rpg-engine.chat-side": "left", "rpg-engine.theme": "dark", "rpg-engine.campaign-variant.camp.sea": 3 }));
        expect(await prefs(port)).toEqual({ "rpg-engine.theme": "dark" });
    });
});

const iPhone = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Mobile/15E148 Safari/604.1";

/** Pairs a device by the door's code: the cookie it then sends. */
async function pair(door: { port: number; code: string; }, userAgent?: string): Promise<string>
{
    const paired = await call(door.port, "GET", `/pair?code=${door.code}`, userAgent === undefined ? {} : { "user-agent": userAgent });
    expect(paired.status).toBe(303);
    return cookieOf(paired);
}

/** The cookie an answer sets, as the browser sends it back. */
function cookieOf(answer: Answer): string
{
    return (answer.cookie ?? "").split(";")[0];
}

/** The code of the link the computer's page shows. */
function codeOf(body: unknown): string
{
    return new URL((body as { link: string; }).link).searchParams.get("code") ?? "";
}

/** The words of the door's invitation, out of its page. */
function said(answer: Answer): string
{
    return /<p[^>]*>(.*)<\/p>/.exec(answer.text)?.[1] ?? answer.text;
}

/** Opens the door from the computer's page: its port and code, from the link its QR code gives. */
async function openDoor(): Promise<{ port: number; code: string; link: string; }>
{
    const opened = await call(port, "POST", "/api/phone", { origin: `http://127.0.0.1:${port}` }, { open: true });
    expect(opened.status).toBe(200);
    const link = (opened.body as { link: string; }).link;
    const url = new URL(link);
    return { port: Number(url.port), code: url.searchParams.get("code") ?? "", link };
}

/** The phone's news, open at the door: `ended` settled once the door ends it. */
function listen(at: number, cookie: string, path: string): Promise<{ ended: Promise<void>; }>
{
    return new Promise((opened, fail) => {
        request({ host: "127.0.0.1", port: at, path, headers: { host: `127.0.0.1:${at}`, cookie } }, (response) => {
            expect(response.statusCode).toBe(200);
            response.resume();
            opened({ ended: new Promise((ended) => response.on("close", () => ended())) });
        }).on("error", fail).end();
    });
}

interface Answer
{
    status: number;
    type?: string;
    text: string;
    body: unknown;
    cookie?: string;
    location?: string;
}

/** A request to 127.0.0.1 at `at`, by default at its own name there, as the phone's browser sends it. */
function call(at: number, method: string, path: string, headers: Record<string, string> = {}, body?: unknown): Promise<Answer>
{
    const sent = { host: `127.0.0.1:${at}`, ...(body === undefined ? {} : { "content-type": "application/json" }), ...headers };
    return new Promise((done, fail) => {
        request({ host: "127.0.0.1", port: at, path, method, headers: sent }, (response) => {
            let text = "";
            response.setEncoding("utf8");
            response.on("data", (chunk: string) => (text += chunk));
            response.on("end", () => {
                const type = response.headers["content-type"];
                done({
                    status: response.statusCode ?? 0,
                    text,
                    body: type?.startsWith("application/json") === true ? JSON.parse(text) as unknown : undefined,
                    ...(type === undefined ? {} : { type }),
                    ...(response.headers["set-cookie"] === undefined ? {} : { cookie: response.headers["set-cookie"][0] }),
                    ...(response.headers.location === undefined ? {} : { location: response.headers.location }),
                });
            });
        }).on("error", fail).end(body === undefined ? undefined : JSON.stringify(body));
    });
}
