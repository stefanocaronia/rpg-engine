// The campaign as the turns of a fight left it (T-644): while the chat holds the turns the master already told, the page reads the sheet and the packages'
// widgets as the turn in sight left them, on the fake system, whose widget says who is Down at 0 grit; no package knows of it.
import { get } from "node:http";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { readAsOfTurn, readView } from "../src/dashboard/api.ts";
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
    afterEach(() => {
        readAsOfTurn(undefined);
        vi.unstubAllGlobals();
    });

    it("asks a sheet and the packages' widgets as that turn left them, never the game's own view, and all as it is now once none is held", async () => {
        const asked: string[] = [];
        vi.stubGlobal("fetch", (address: string) => {
            asked.push(address);
            return Promise.resolve(new Response(JSON.stringify({ widgets: [] })));
        });

        for (const turn of [7, undefined]) {
            readAsOfTurn(turn);
            await readView("Ettore");
            await readView(undefined, 20);
            await readWidgets();
            await readWidgetData("weather", "today", "Ettore");
        }

        expect(asked).toEqual([
            "/api/view?page=Ettore&turn=7",
            "/api/view?rolls=20",
            "/api/widgets?turn=7",
            "/api/widget?package=weather&widget=today&who=Ettore&turn=7",
            "/api/view?page=Ettore",
            "/api/view?rolls=20",
            "/api/widgets",
            "/api/widget?package=weather&widget=today&who=Ettore",
        ]);
    });
});
