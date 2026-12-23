// Whose place and whose sheet the page reads next, from one reading to the next (D-480 (7), D-651), who is who in what it shows, and what reading it again the same leaves as it was.
import { describe, expect, it } from "vitest";
import type { Asked, Member, View } from "../src/dashboard/data.ts";
import { makeFocus } from "../src/dashboard/game/focus.ts";
import { castOf, nothingRead } from "../src/dashboard/game/shown.ts";
import { unlessSame } from "../src/dashboard/game/unchanged.ts";

const member = (name: string, role: "pc" | "companion" = "pc"): Member => ({ name, role }) as Member;
const party = [member("Ada"), member("Bruno"), member("Lupa", "companion")];
const split = [{ place: "Mill", who: ["Ada", "Lupa"] }, { place: "Tower", who: ["Bruno"] }];
const overview = (more: object = {}): View => ({ kind: "overview", party, rolls: [], foreground: "Ada", place: { name: "Mill", here: [{ name: "Ada" }, { name: "Lupa" }] }, split, ...more }) as unknown as View;
const fight = (turn: string, round = 1): object => ({ openScene: { title: "Ambush", since: "10:00", round, turn, order: ["Ada", "Bruno"], fighters: [{ name: "Ada" }, { name: "Bruno" }] } });
const partyPage = { section: "party" } as const;
const scenePage = { section: "scene" } as const;

describe("whose place the page asks for", () => {
    it("is the view's own until the player looks at another's, and their own leads back", () => {
        const focus = makeFocus();
        expect(focus.placeOf(overview(), undefined, scenePage)).toBeUndefined();
        focus.look(split[1]);
        expect(focus.placeOf(overview(), undefined, scenePage)).toBe("Bruno");
        focus.look(split[0]);
        expect(focus.placeOf(overview(), undefined, scenePage)).toBeUndefined();
    });

    it("is the place of whom the master asks elsewhere, before the one looked at", () => {
        const focus = makeFocus();
        expect(focus.placeOf(overview(), { who: "Bruno" } as Asked, scenePage)).toBe("Bruno");
        expect(focus.placeOf(overview(), { who: "Lupa" } as Asked, scenePage)).toBeUndefined();
    });

    it("is the engine's while the scene goes by turns, the one looked at forgotten", () => {
        const focus = makeFocus();
        focus.look(split[1]);
        expect(focus.placeOf(overview(fight("Ada")), undefined, scenePage)).toBeUndefined();
        expect(focus.placeOf(overview(), undefined, scenePage)).toBeUndefined();
    });
});

describe("whose sheet the page shows", () => {
    it("stays the one the Party section opened by itself, until the address changes", () => {
        const focus = makeFocus();
        expect(focus.sheetOf(overview(), undefined, partyPage)?.name).toBe("Ada");
        expect(focus.sheetOf(overview({ foreground: "Bruno" }), undefined, partyPage)?.name).toBe("Ada");
        focus.leave();
        expect(focus.sheetOf(overview({ foreground: "Bruno" }), undefined, partyPage)?.name).toBe("Bruno");
        expect(focus.sheetOf(overview(), undefined, { section: "party", name: "Lupa" })?.name).toBe("Lupa");
    });

    it("is the one at hand in a fight through that turn alone", () => {
        const focus = makeFocus();
        const scene = (view: View): Parameters<typeof focus.hand>[2] => (view.kind === "overview" ? view.openScene : undefined);
        focus.hand("Bruno", party, scene(overview(fight("Ada"))));
        expect(focus.sheetOf(overview(fight("Ada")), undefined, scenePage)?.name).toBe("Bruno");
        expect(focus.sheetOf(overview(fight("Ada", 2)), undefined, scenePage)?.name).toBe("Ada");
        expect(focus.sheetOf(overview(fight("Ada")), undefined, scenePage)?.name).toBe("Ada");
    });

    it("is no one's where no character is", () => {
        expect(makeFocus().sheetOf({ kind: "none" } as View, undefined, partyPage)).toBeUndefined();
    });
});

describe("who is who on the page", () => {
    it("names whose turn it is only with more than one living player character", () => {
        const view = overview(fight("Bruno"));
        const scene = view.kind === "overview" ? view.openScene : undefined;
        const shown = { ...nothingRead, party, chosen: "Lupa", ...(scene === undefined ? {} : { openScene: scene }) };
        expect(castOf({ ...shown, foreground: "Ada" })).toMatchObject({ several: true, many: true, turnName: "Bruno", lead: { name: "Ada" }, actor: { name: "Ada" }, member: { name: "Lupa" } });
        expect(castOf(shown)).toMatchObject({ several: false, turnName: undefined, turnOf: { name: "Bruno" } });
    });
});

describe("what is read again", () => {
    it("stays the one held where it says the same, so that nothing is drawn anew, and takes its place where it changed", () => {
        const held = { read: { quests: ["Il vino"] }, done: true };
        expect(unlessSame({ read: { quests: ["Il vino"] }, done: true })(held)).toBe(held);
        const changed = { read: { quests: [] as string[] }, done: true };
        expect(unlessSame(changed)(held)).toBe(changed);
        expect(unlessSame<object | undefined>(undefined)(held)).toBeUndefined();
    });
});
