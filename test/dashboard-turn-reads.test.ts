// The campaign as the turns of a fight left it (T-644): while the chat holds the turns the master already told, the page reads the sheet, the journal, the
// world, the decks and the packages' widgets as the turn in sight left them, on the fake system, whose widget says who is Down at 0 grit; no package knows of it.
import { get } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { readAsOfTurn, readDecks, readJournal, readLook, readMap, readStreets, readView, readWorld } from "../src/dashboard/api.ts";
import { readWidgetData, readWidgets } from "../src/dashboard/packages/api.ts";
import { type Dashboard, startDashboard } from "../src/server/dashboard/index.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

describe("what the server gives of a turn of a fight kept", () => {
    let folder: string;
    let context: Context;
    let session: SessionStore;
    let dashboard: Dashboard;

    beforeEach(async () => {
        folder = makeTempFolder();
        const own = testContext(folder);
        session = new SessionStore({ systemFolders: own.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        context = { ...own, files: session };
        await rpg("init", "--name", "Fenmoor", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
        await rpg("config", "harshness", "gentle");
        inPlay(folder);
        await session.ready(true);
        await rpg("write", "Tamsin", "--type", "character", "--set", "role=pc", "--set", "vocations=[[Warden]] 1", "--set", "might=5");
        await rpg("change", "Tamsin", "grit", "--to=2");
        dashboard = await startDashboard(context, session, { ports: [0], page: folder }) as Dashboard;
    });

    afterEach(async () => {
        await dashboard.close();
        session.close();
        removeFolder(folder);
    });

    it("gives the sheet and the widgets as each turn left them, whatever came after, and as they are now without a turn", async () => {
        const first = dashboard.keepTurn();
        await rpg("change", "Tamsin", "grit", "--to=0");
        const second = dashboard.keepTurn();
        await rpg("change", "Tamsin", "grit", "--to=4");
        expect(second).toBe(first + 1);
        expect([await grit(`&turn=${first}`), await grit(`&turn=${second}`), await grit("")]).toEqual([2, 0, 4]);
        expect([await down(`&turn=${first}`), await down(`&turn=${second}`), await down("")]).toEqual([false, true, false]);
        expect(JSON.stringify(await read(`/api/widgets?turn=${second}`))).toContain("is Down");
        expect(JSON.stringify(await read("/api/widgets"))).not.toContain("is Down");
    });

    it("gives the journal and the world as each turn left them: a quest done and a place found after it do not show", async () => {
        await rpg("write", "Fen", "--type", "place", "--set", "position=0 km E, 0 km N");
        await rpg("write", "Old mill", "--type", "place", "--set", "position=2 km N of [[Fen]]");
        await rpg("write", "The lost bell", "--type", "quest", "--set", "status=open");
        await rpg("reveal", "The lost bell");
        await rpg("reveal", "Fen");
        const turn = dashboard.keepTurn();
        await rpg("write", "The lost bell", "--set", "status=done");
        await rpg("reveal", "Old mill");

        const quest = async (asked: string): Promise<unknown> => (await read(`/api/view?journal=true${asked}`) as { quests: { status: string; }[]; }).quests.map((one) => one.status);
        const known = async (asked: string): Promise<string[]> => (await read(`/api/view?world=true${asked}`) as { known: { name: string; }[]; }).known.map((one) => one.name);
        const drawn = async (asked: string): Promise<string[]> => (await read(`/api/view?map=true${asked}`) as { places: { name: string; }[]; }).places.map((one) => one.name);
        expect([await quest(`&turn=${turn}`), await quest("")]).toEqual([["open"], ["done"]]);
        expect([(await known(`&turn=${turn}`)).includes("Old mill"), (await known("")).includes("Old mill")]).toEqual([false, true]);
        expect([await drawn(`&turn=${turn}`), await drawn("")]).toEqual([["Fen"], ["Fen", "Old mill"]]);
    });

    it("gives the place where the party stood as each turn left it, once the party went on to another", async () => {
        await rpg("write", "Cellar", "--type", "place");
        await rpg("write", "Yard", "--type", "place");
        await rpg("move", "Tamsin", "--to", "Cellar");
        const turn = dashboard.keepTurn();
        await rpg("move", "Tamsin", "--to", "Yard");
        const place = async (asked: string): Promise<unknown> => (await read(`/api/view${asked}`) as { place?: { name: string; }; }).place?.name;
        expect([await place(`?turn=${turn}`), await place("")]).toEqual(["Cellar", "Yard"]);
    });

    it("tells the master of the problems the files have now, never of one a turn kept still had", async () => {
        const told = (): boolean => dashboard.news?.(new Set()).lines.some((line) => line.includes("the campaign's files have")) === true;
        await rpg("write", "Omen", "--type", "topic", "--text", "It speaks of [[Nobody]].");
        const turn = dashboard.keepTurn();
        await rpg("write", "Nobody", "--type", "character");
        await read("/api/view");
        await read(`/api/view?turn=${turn}`);
        expect(told()).toBe(false);
        await rpg("write", "Omen", "--text", "It speaks of [[Someone else]].");
        await read("/api/view");
        await read(`/api/view?turn=${dashboard.keepTurn()}`);
        expect(told()).toBe(true);
    });

    it("keeps the last turns alone, and gives the campaign as it is now for one no longer kept", async () => {
        const first = dashboard.keepTurn();
        await rpg("change", "Tamsin", "grit", "--to=1");
        Array.from({ length: 16 }, () => dashboard.keepTurn());
        expect(await grit(`&turn=${first}`)).toBe(1);
    });

    const rpg = async (...args: string[]): Promise<void> => {
        const ran = await runCommandLine(args, context);
        expect(ran.exitCode, ran.output).toBe(0);
    };

    const read = (path: string): Promise<unknown> =>
        new Promise((done, fail) => {
            get(`${dashboard.url}${path}`, (response) => {
                let text = "";
                response.setEncoding("utf8").on("data", (chunk: string) => (text += chunk)).on("end", () => done(JSON.parse(text)));
            }).on("error", fail);
        });

    const grit = async (turn: string): Promise<unknown> => {
        const page = await read(`/api/view?page=Tamsin${turn}`) as { kind: string; sheet: { values: { field: string; counter?: { value: number; }; }[]; }[]; };
        expect(page.kind).toBe("page");
        return page.sheet.flatMap((group) => group.values).find((value) => value.field === "grit")?.counter?.value;
    };

    const down = async (turn: string): Promise<boolean> => JSON.stringify(await read(`/api/widget?package=%40rpgengine%2Fsystem-fake&widget=down&who=Tamsin${turn}`)).includes("is Down");
});

describe("what the page asks while the chat holds the turns after one", () => {
    it("shows the game's view as that turn left it with the rolls as they are now, which the chat holds by themselves", async () => {
        const view = (place: string, roll: string): object => ({ kind: "overview", party: [], place: { name: place }, rolls: [{ id: roll }], rollsTotal: 1 });
        vi.stubGlobal("fetch", (address: string) => Promise.resolve(new Response(JSON.stringify(address.includes("turn=") ? view("Cellar", "old") : view("Yard", "new")))));
        readAsOfTurn(3);
        expect(await readView(undefined, 20)).toMatchObject({ place: { name: "Cellar" }, rolls: [{ id: "new" }] });
        readAsOfTurn(undefined);
        expect(await readView(undefined, 20)).toMatchObject({ place: { name: "Yard" }, rolls: [{ id: "new" }] });
    });

    it("keeps as it is now what is no part of the fight: the language, the problems of the files, an import under way, one that ended too", async () => {
        const then = { kind: "overview", campaign: "Fen", language: "en", party: ["then"], problems: 1, importing: { title: "The King" }, rolls: [], rollsTotal: 0 };
        const now = { kind: "overview", campaign: "Fenmoor", language: "it", words: { fields: {} }, party: ["now"], problems: 0, rolls: [], rollsTotal: 0 };
        vi.stubGlobal("fetch", (address: string) => Promise.resolve(new Response(JSON.stringify(address.includes("turn=") ? then : now))));
        readAsOfTurn(3);
        expect(await readView(undefined, 20)).toEqual({ ...now, party: ["then"] });
    });

    afterEach(() => {
        readAsOfTurn(undefined);
        vi.unstubAllGlobals();
    });

    it("asks the game's view, a sheet, the journal, the world, the decks and the packages' widgets as that turn left them, the rolls as they are now, and all as it is now once none is held", async () => {
        const asked: string[] = [];
        vi.stubGlobal("fetch", (address: string) => {
            asked.push(address);
            return Promise.resolve(new Response(JSON.stringify({ widgets: [] })));
        });

        for (const turn of [7, undefined]) {
            readAsOfTurn(turn);
            await readView("Ettore");
            await readView(undefined, 20);
            await readJournal();
            await readWorld();
            await readMap().catch(() => undefined);
            await readStreets("Fenmoor");
            await readLook("Cellar");
            await readDecks();
            await readWidgets();
            await readWidgetData("weather", "today", "Ettore");
        }

        expect(asked).toEqual([
            "/api/view?page=Ettore&turn=7",
            "/api/view?rolls=20",
            "/api/view?turn=7",
            "/api/view?journal=true&turn=7",
            "/api/view?world=true&turn=7",
            "/api/view?map=true&turn=7",
            "/api/view?streets=Fenmoor&turn=7",
            "/api/view?look=Cellar&turn=7",
            "/api/view?decks=true&turn=7",
            "/api/widgets?turn=7",
            "/api/widget?package=weather&widget=today&who=Ettore&turn=7",
            "/api/view?page=Ettore",
            "/api/view?rolls=20",
            "/api/view?journal=true",
            "/api/view?world=true",
            "/api/view?map=true",
            "/api/view?streets=Fenmoor",
            "/api/view?look=Cellar",
            "/api/view?decks=true",
            "/api/widgets",
            "/api/widget?package=weather&widget=today&who=Ettore",
        ]);
    });
});
