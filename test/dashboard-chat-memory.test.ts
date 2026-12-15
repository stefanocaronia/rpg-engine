// How much of the open chat the master keeps in mind (D-618, T-277): the ring fills towards the table's limit, almost full at 80%; at a turn's end, then,
// the line over the words offers a new chat; nothing where the table gives no numbers.
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import type { MasterShown } from "../src/dashboard/data.ts";
import { setLanguage } from "../src/dashboard/text.ts";
import { pageFolder } from "./i18n/phrases.ts";

interface MemoryShown
{
    used: number;
    limit: number;
    share: number;
    full: boolean;
}

// The page's .tsx modules are typed by the page's own tsconfig, which has JSX, not by the tests': loaded by their address, with their functions' types.
interface VNodeLike
{
    type: unknown;
    props: Record<string, unknown>;
}

const { MemoryFigure, memoryOf, memoryTip, renewDue, tokensShort } = await import(new URL("../src/dashboard/chat/memory.tsx", import.meta.url).href) as {
    MemoryFigure: (props: { share: number; }) => VNodeLike;
    memoryOf: (chat: MasterShown["chat"]) => MemoryShown | undefined;
    memoryTip: (memory: MemoryShown) => string;
    renewDue: (shown: MasterShown) => boolean;
    tokensShort: (count: number) => string;
};

const italian = (): Promise<Record<string, string>> => Promise.resolve(JSON.parse(readFileSync(join(pageFolder, "i18n", "it.json"), "utf8")) as Record<string, string>);
type Chat = NonNullable<MasterShown["chat"]>;
const chat = (more: Partial<Chat> = {}): Chat => ({ host: "claudeCode", model: "sonnet", state: "idle", ...more });
const shown = (more: Partial<Chat> = {}, messages: MasterShown["messages"] = [{ id: 1, from: "master", text: "The door creaks." }]): MasterShown => ({
    hosts: [],
    chat: chat(more),
    messages,
    elsewhere: false,
});

describe("the master's memory in the chat (D-618)", () => {
    afterAll(async () => {
        await setLanguage("en");
    });

    it("fills towards the table's limit, almost full from 80%, and shows nothing without numbers", () => {
        expect(memoryOf(chat({ memory: { used: 140_000, limit: 200_000 } }))).toEqual({ used: 140_000, limit: 200_000, share: 70, full: false });
        expect(memoryOf(chat({ memory: { used: 160_000, limit: 200_000 } }))?.full).toBe(true);
        expect(memoryOf(chat({ memory: { used: 159_999, limit: 200_000 } }))?.full).toBe(false);
        expect(memoryOf(chat({ memory: { used: 260_000, limit: 200_000 } }))?.share).toBe(100);
        expect([memoryOf(chat()), memoryOf(undefined), memoryOf(chat({ memory: { used: 10, limit: 0 } }))]).toEqual([undefined, undefined, undefined]);
    });

    it("offers a new chat only at a turn's end, almost full, with nothing asked of the player and none on its way", () => {
        const full = { memory: { used: 170_000, limit: 200_000 } };
        expect(renewDue(shown(full))).toBe(true);
        expect(renewDue(shown({ memory: { used: 100_000, limit: 200_000 } }))).toBe(false);
        expect(renewDue(shown({ ...full, state: "turn" }))).toBe(false);
        expect(renewDue(shown({ ...full, renewing: true }))).toBe(false);
        expect(renewDue(shown())).toBe(false);
        expect(renewDue(shown(full, [{ id: 1, from: "asked", text: "Do you parry?", options: ["Yes", "No"], state: "waiting" }]))).toBe(false);
    });

    it("says the numbers short, as AI apps do, in the page's language", async () => {
        await setLanguage("en");
        expect([tokensShort(800), tokensShort(140_400), tokensShort(1_000_000), tokensShort(1_500_000)]).toEqual(["800", "140K", "1M", "1.5M"]);
        expect(memoryTip({ used: 140_000, limit: 200_000, share: 70, full: false })).toBe("How much chat the master has in front of them: 140K of 200K tokens (70%). Past that, they summarize it.");
        expect(memoryTip({ used: 172_000, limit: 200_000, share: 86, full: true })).toBe("The chat is nearly at its limit: 172K of 200K tokens (86%); the master will summarize it soon.");
        await setLanguage("it", italian);
        expect(tokensShort(1_500_000)).toBe("1,5M");
        expect(memoryTip({ used: 140_000, limit: 200_000, share: 70, full: false })).toBe("Quanta chat il master ha davanti: 140K di 200K token (70%). Oltre, la riassume.");
    });

    it("draws its ring with classes of its own, which no other part of the page styles: a theme's slanted bars never bend it", () => {
        const figure = MemoryFigure({ share: 30 });
        const circles = (figure.props.children as (VNodeLike | false)[]).filter((child): child is VNodeLike => child !== false && child.type === "circle");
        const classes = circles.map((circle) => String(circle.props.class));
        expect(classes).toHaveLength(2);
        const folder = join(pageFolder, "style");
        const sheets = (readdirSync(folder, { recursive: true }) as string[]).filter((file) => file.endsWith(".css")).map((file) => readFileSync(join(folder, file), "utf8"));
        // Every selector that names one of them names it inside the ring (playtest of 13 Dec: Phosphor's slanted bars skewed the track, the ring in two).
        const outside = classes.flatMap((name) =>
            sheets.flatMap((sheet) => [...sheet.matchAll(/([^{}]+)\{/g)].flatMap((rule) => rule[1].split(",")).filter((selector) => new RegExp(`\\.${name}(?![\\w-])`).test(selector) && !selector.includes(".memory-ring")))
        );
        expect(outside).toEqual([]);
    });
});
