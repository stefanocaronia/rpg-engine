// The master's avatar on the page (D-662): which one the player keeps for a campaign, and what of a living drawing the page builds, element by element, from
// what the server sent: nothing outside the lists of tags and attributes, no handler, no address that leads out of the avatar's own files.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import type { AvatarNode, ShownAvatar, ShownAvatars } from "../src/dashboard/data.ts";
import { breathesBy, planDrawing, type PlannedElement } from "../src/dashboard/shell/avatar-tree.ts";
import { avatarValue, campaignAvatarPref, chosenAvatar, takeAvatars } from "../src/dashboard/shell/avatars.ts";
import { takeSharedPrefs } from "../src/dashboard/shell/prefs.ts";

const living = (id: string): ShownAvatar => ({ id, name: id, form: "drawing", drawing: { root: { tag: "svg", attributes: { viewBox: "0 0 10 10" } }, css: "" } });
const read = (installed: string[], named?: string): ShownAvatars => ({
    campaign: "camp-a",
    ...(named === undefined ? {} : { default: named }),
    avatars: [living("robot"), ...installed.map(living)],
});

describe("the avatar the player keeps for a campaign (D-662)", () => {
    let kept: Map<string, string>;

    beforeEach(() => {
        kept = new Map();
        Object.assign(globalThis, { localStorage: { getItem: (key: string) => kept.get(key) ?? null, setItem: (key: string, value: string) => kept.set(key, value) } });
        takeSharedPrefs({ campaign: "camp-a", shared: [], prefs: {} });
    });

    afterEach(() => {
        Reflect.deleteProperty(globalThis, "localStorage");
    });

    it("is the system's default until the player chooses, when it is installed; else the robot, always first", () => {
        takeAvatars(read(["owl", "fox"], "owl"));
        expect(campaignAvatarPref("camp-a")).toEqual({ key: "rpg-engine.campaign-avatar.camp-a", initial: "avatar:owl", values: ["robot", "avatar:owl", "avatar:fox"] });
        expect(chosenAvatar()?.id).toBe("owl");
        // A default that is not installed is no choice.
        takeAvatars(read(["fox"], "owl"));
        expect(campaignAvatarPref("camp-a").initial).toBe("robot");
        expect(chosenAvatar()?.id).toBe("robot");
    });

    it("shows the one chosen while it is installed, the initial once it is gone, and the robot by its own value", () => {
        takeAvatars(read(["owl", "fox"], "owl"));
        kept.set("rpg-engine.campaign-avatar.camp-a", avatarValue("fox"));
        expect(chosenAvatar()?.id).toBe("fox");
        kept.set("rpg-engine.campaign-avatar.camp-a", avatarValue("robot"));
        expect(avatarValue("robot")).toBe("robot");
        expect(chosenAvatar()?.id).toBe("robot");
        kept.set("rpg-engine.campaign-avatar.camp-a", "avatar:gone");
        expect(chosenAvatar()?.id).toBe("owl");
    });
});

describe("what of a living drawing the page builds (D-662)", () => {
    const node = (tag: string, attributes: Record<string, string> = {}, children: AvatarNode["children"] = []): AvatarNode => ({ tag, attributes, children });
    const svg = (...children: unknown[]): unknown => ({ tag: "svg", attributes: { viewBox: "0 0 10 10" }, children });
    const tags = (element: PlannedElement | undefined): string[] => element === undefined ? [] : [element.tag, ...element.children.flatMap((child) => ("text" in child ? [] : tags(child)))];

    it("builds the tags and attributes of its lists, with the marks of moods, blink and breath", () => {
        const plan = planDrawing({
            ...node("svg", { viewBox: "0 0 10 10" }),
            children: [
                { ...node("g", { class: "face mood-happy" }), marks: ["mood-happy", "blink"] },
                { ...node("g", { class: "head" }), marks: ["breathe"] },
                node("text", { x: "1", y: "9" }, [{ text: "hi" }]),
            ],
        });
        expect(plan.refused).toEqual([]);
        const [face, head, words] = plan.root?.children ?? [];
        expect(face).toMatchObject({ tag: "g", moods: ["happy"], blink: true, breathe: false });
        expect(head).toMatchObject({ tag: "g", moods: [], blink: false, breathe: true });
        expect(words).toMatchObject({ tag: "text", children: [{ text: "hi" }] });
    });

    it("breathes by transform, but by translate where the drawing has a transform of its own", () => {
        const headOf = (...head: Parameters<typeof node>): PlannedElement => planDrawing(svg({ ...node(...head), marks: ["breathe"] })).root?.children[0] as PlannedElement;
        const robot = ".head { transform-box: view-box; transform-origin: 1px 1px; } [data-mood=curious] .head { rotate: -7deg; }";
        expect(breathesBy(headOf("g", { class: "head" }), robot)).toBe("transform");
        expect(breathesBy(headOf("g", { transform: "scale(2)" }), robot)).toBe("translate");
        expect(breathesBy(headOf("g", {}, [node("animateTransform", { attributeName: "transform", type: "rotate" })]), robot)).toBe("translate");
        expect(breathesBy(headOf("g", {}), "[data-mood=sad] .head{transform:scale(.9)}")).toBe("translate");
    });

    it("leaves out a tag outside its list, and an element whose attribute is outside it or runs code, with all it holds", () => {
        const plan = planDrawing(svg(
            node("script", {}, [{ text: "alert(1)" }]),
            node("foreignObject", {}, [node("rect")]),
            node("rect", { onload: "alert(1)" }),
            node("circle", { onclick: "alert(1)", r: "1" }),
            node("g", { "data-anything": "1" }, [node("rect")]),
            node("rect", { width: "1" }),
        ));
        expect(tags(plan.root)).toEqual(["svg", "rect"]);
        expect(plan.refused).toEqual(["<script>", "<foreignObject>", "onload on <rect>", "onclick on <circle>", "data-anything on <g>"]);
    });

    it("keeps an address only to a part of the drawing, or on an image to the avatar's own files", () => {
        const plan = planDrawing(svg(
            node("use", { href: "#eye" }),
            node("image", { href: "/avatars/owl.abc/face.png" }),
            node("use", { href: "javascript:alert(1)" }),
            node("use", { href: "/avatars/owl.abc/face.png" }),
            node("image", { href: "https://example.org/track.png" }),
            node("image", { href: "/avatars/../api/state" }),
            node("image", { href: "data:image/png;base64,AAAA" }),
        ));
        expect(plan.root?.children.map((child) => ("text" in child ? "" : child.attributes.find(([name]) => name === "href")?.[1]))).toEqual(["#eye", "/avatars/owl.abc/face.png"]);
        expect(plan.refused).toHaveLength(5);
    });

    it("never animates an attribute that runs code or leads out", () => {
        const plan = planDrawing(svg(
            node("animate", { attributeName: "r", values: "1;2" }),
            node("set", { attributeName: "href", to: "javascript:alert(1)" }),
            node("animate", { attributeName: "onclick", to: "alert(1)" }),
            node("rect", { attributeName: "x" }),
        ));
        expect(tags(plan.root)).toEqual(["svg", "animate"]);
        expect(plan.refused).toEqual(['attributeName="href" on <set>', 'attributeName="onclick" on <animate>', 'attributeName="x" on <rect>']);
    });

    it("writes words only in a text, leaving the element that held them, leaves a title out silently, and refuses a root that is no svg or what is no element", () => {
        const plan = planDrawing(svg(node("g", {}, [{ text: "loose" }]), node("title", {}, [{ text: "a tooltip" }]), "not a node", { tag: 3 }));
        expect(tags(plan.root)).toEqual(["svg", "g"]);
        expect(plan.root?.children[0]).toMatchObject({ tag: "g", children: [] });
        expect(plan.refused).toEqual(["words in <g>", "an element that is not one"]);
        expect(planDrawing(node("g")).root).toBeUndefined();
        expect(planDrawing(null).root).toBeUndefined();
    });
});
