// The pictures as the campaign chose, else by the chat in use (D-390, D-572): Codex where chosen, the chat in use where it cannot; the SVG cleaned from a white list (D-342).
import { describe, expect, it } from "vitest";
import type { DocumentReader, PictureMaker, PicturesReady, PictureSubject } from "../src/core/context.ts";
import { hosts } from "../src/core/hosts.ts";
import { chosenAgain, cleanSvg, hostPictures, hostReader, paintedBrief, svgBrief, svgIn } from "../src/helpers/index.ts";
import { approval } from "../src/server/approver.ts";

/** A maker that says whether it is ready and records what it was asked to make. */
function maker(said: PicturesReady): PictureMaker & { made: PictureSubject[]; }
{
    const made: PictureSubject[] = [];
    return { made, ready: () => said, make: (subject) => (made.push(subject), Promise.resolve({ refused: "a fake makes nothing" })) };
}

const bridge: PictureSubject = { kind: "place", name: "Ponte", seen: "un ponte di pietra", unseen: ["ragni"] };

describe("who makes the pictures, as the campaign chose, else by the chat in use (D-390, D-572)", () => {
    it("takes the chat in use where nothing is chosen, or chat is: Claude elsewhere, Codex in Codex", async () => {
        const codex = maker({ ready: true, maker: "Codex" });
        const claude = maker({ ready: true, maker: "Claude" });
        expect(hostPictures(() => "claude-code", () => undefined, codex, claude).ready()).toEqual({ ready: true, maker: "Claude" });
        expect(hostPictures(() => undefined, () => "chat", codex, claude).ready()).toEqual({ ready: true, maker: "Claude" });
        const pictures = hostPictures(() => "claude-code", () => undefined, codex, claude);
        await pictures.make(bridge);
        expect(claude.made).toEqual([bridge]);
        expect(codex.made).toEqual([]);
        expect(hostPictures(() => "codex-mcp-client", () => undefined, codex, claude).ready()).toEqual({ ready: true, maker: "Codex" });
        // In Codex, Codex is the chat: its no is the answer, with nothing in its place.
        const away = maker({ ready: false, why: "Codex is not installed on this computer" });
        expect(hostPictures(() => "codex-mcp-client", () => "codex", away, claude).ready()).toEqual({ ready: false, why: "Codex is not installed on this computer" });
    });

    it("takes Codex where chosen, and where it is not ready says why, with no other making the picture unasked", async () => {
        const codex = maker({ ready: true, maker: "Codex" });
        const claude = maker({ ready: true, maker: "Claude" });
        expect(hostPictures(() => "claude-code", () => "codex", codex, claude).ready()).toEqual({ ready: true, maker: "Codex" });
        const away = maker({ ready: false, why: "Codex is not logged in on this computer", fix: "1. Paste `codex login`." });
        const pictures = hostPictures(() => "claude-code", () => "codex", away, claude, maker({ ready: false, why: "no agy" }), maker({ ready: false, why: "not signed in" }));
        expect(pictures.ready()).toEqual({ ready: false, why: "Codex is not logged in on this computer", fix: "1. Paste `codex login`." });
        expect(await pictures.make(bridge)).toEqual({ refused: "Codex is not logged in on this computer" });
        expect(claude.made).toEqual([]);
        // The others the player may pick for this picture: the chat's own, and each maker apart that is ready.
        expect(pictures.alternatives?.()).toEqual([{ id: "chat", name: "Claude" }]);
        await pictures.makeWith?.("chat", bridge);
        expect(claude.made).toEqual([bridge]);
    });

    it("remembers a refusal of Codex until the choice changes or the player asks it again, and makes the picture the player picks for this one alone", async () => {
        let choice = "codex";
        const codex: PictureMaker & { asked: number; } = { asked: 0, ready: () => ({ ready: true, maker: "Codex" }), make: () => (codex.asked++, Promise.resolve({ refused: "your plan makes no pictures" })) };
        const claude: PictureMaker = { ready: () => ({ ready: true, maker: "Claude" }), make: () => Promise.resolve({ file: "drawn.svg", done: () => undefined }) };
        const elevenLabs = maker({ ready: true, maker: "ElevenLabs" });
        const pictures = hostPictures(() => "claude-code", () => choice, codex, claude, maker({ ready: false, why: "no agy" }), elevenLabs);
        expect(await pictures.make(bridge)).toEqual({ refused: "your plan makes no pictures" });
        expect(pictures.ready()).toEqual({ ready: false, why: "your plan makes no pictures" });
        expect(await pictures.make(bridge)).toEqual({ refused: "your plan makes no pictures" });
        expect(codex.asked).toBe(1);
        expect(pictures.alternatives?.()).toEqual([{ id: "chat", name: "Claude" }, { id: "elevenlabs", name: "ElevenLabs" }]);
        expect(await pictures.makeWith?.("chat", bridge)).toMatchObject({ file: "drawn.svg" });
        await pictures.makeWith?.("elevenlabs", bridge);
        expect(elevenLabs.made).toEqual([bridge]);
        expect(await pictures.makeWith?.("antigravity", bridge)).toEqual({ refused: "antigravity cannot make pictures on this computer now" });
        // Asked again by the player: its refusal is forgotten.
        await pictures.makeWith?.(chosenAgain, bridge);
        expect(codex.asked).toBe(2);
        // Chosen again: Codex is asked again.
        choice = "chat";
        pictures.ready();
        choice = "codex";
        expect(pictures.ready()).toEqual({ ready: true, maker: "Codex" });
    });

    it("asks Codex again after a refusal of that one picture, as the safety check's", async () => {
        const codex: PictureMaker & { asked: number; } = {
            asked: 0,
            ready: () => ({ ready: true, maker: "Codex" }),
            make: () => (codex.asked++, Promise.resolve({ refused: "the generator's safety check refused it", onlyThis: true as const })),
        };
        const pictures = hostPictures(() => "claude-code", () => "codex", codex, maker({ ready: true, maker: "Claude" }));
        expect(await pictures.make(bridge)).toEqual({ refused: "the generator's safety check refused it", onlyThis: true });
        expect(pictures.ready()).toEqual({ ready: true, maker: "Codex" });
        await pictures.make(bridge);
        expect(codex.asked).toBe(2);
    });

    it("takes Antigravity's painter where chosen in another chat, and the chat's own in Antigravity (T-251)", async () => {
        const codex = maker({ ready: true, maker: "Codex" });
        const claude = maker({ ready: true, maker: "Claude" });
        const painter = maker({ ready: true, maker: "Antigravity" });
        const pictures = hostPictures(() => "claude-code", () => "antigravity", codex, claude, painter);
        expect(pictures.ready()).toEqual({ ready: true, maker: "Antigravity" });
        expect(pictures.brief?.(bridge)).toBeUndefined();
        await pictures.make(bridge);
        expect(painter.made).toEqual([bridge]);
        // In Antigravity, the chat paints it itself: the painter is never started.
        const inAntigravity = hostPictures(() => hosts.antigravity.client, () => "antigravity", codex, claude, painter);
        expect(inAntigravity.ready()).toEqual({ ready: true, maker: "Antigravity" });
        expect(inAntigravity.brief?.(bridge)).toMatch(/^Make exactly one new image from the brief below/);
        expect(await inAntigravity.make(bridge)).toEqual({ refused: "Antigravity makes its pictures in its own chat" });
        expect(painter.made).toEqual([bridge]);
        expect(codex.made).toEqual([]);
    });

    it("says why where Antigravity's painter is not ready, as Codex's, and remembers its refusal apart from Codex's, until the choice changes (T-251)", async () => {
        const claude = maker({ ready: true, maker: "Claude" });
        const away = maker({ ready: false, why: "Antigravity's agy does not answer on this computer, or is not signed in" });
        const notReady = hostPictures(() => "claude-code", () => "antigravity", maker({ ready: true, maker: "Codex" }), claude, away);
        expect(notReady.ready()).toEqual({ ready: false, why: "Antigravity's agy does not answer on this computer, or is not signed in" });
        expect(await notReady.make(bridge)).toEqual({ refused: "Antigravity's agy does not answer on this computer, or is not signed in" });
        expect([...claude.made, ...away.made]).toEqual([]);
        let choice = "antigravity";
        const painter: PictureMaker & { asked: number; } = {
            asked: 0,
            ready: () => ({ ready: true, maker: "Antigravity" }),
            make: () => (painter.asked++, Promise.resolve({ refused: "Antigravity made no picture: the image tool failed" })),
        };
        const pictures = hostPictures(() => "claude-code", () => choice, maker({ ready: true, maker: "Codex" }), claude, painter);
        await pictures.make(bridge);
        expect(pictures.ready()).toEqual({ ready: false, why: "Antigravity made no picture: the image tool failed" });
        await pictures.make(bridge);
        expect(painter.asked).toBe(1);
        // Codex is not the one that refused.
        choice = "codex";
        expect(pictures.ready()).toEqual({ ready: true, maker: "Codex" });
        choice = "antigravity";
        expect(pictures.ready()).toEqual({ ready: true, maker: "Antigravity" });
    });

    it("has ElevenLabs make it for the engine, and says why where the player is not signed in; the master a tool the player named, never at the table (D-645)", () => {
        const codex = maker({ ready: true, maker: "Codex" });
        const claude = maker({ ready: true, maker: "Claude" });
        const antigravity = maker({ ready: true, maker: "Antigravity" });
        const signedIn = hostPictures(() => "claude-code", () => "elevenlabs", codex, claude, antigravity, maker({ ready: true, maker: "ElevenLabs" }));
        expect(signedIn.ready()).toEqual({ ready: true, maker: "ElevenLabs" });
        expect(signedIn.brief?.(bridge)).toBeUndefined();
        const out = hostPictures(() => "claude-code", () => "elevenlabs", codex, claude, antigravity, maker({ ready: false, why: "not signed in", fix: "Sign in." }));
        expect(out.ready()).toEqual({ ready: false, why: "not signed in", fix: "Sign in." });
        expect(hostPictures(() => "claude-code", () => "Pittore", codex, claude).ready()).toEqual({ ready: true, maker: "Pittore", tool: "Pittore" });
        const atTable = hostPictures(() => "claude-code", () => "Pittore", codex, claude, antigravity, maker({ ready: true, maker: "ElevenLabs" }), () => true);
        expect(atTable.ready()).toMatchObject({ ready: false, why: "a chat the dashboard opens uses no image tool of the master's own" });
        expect(atTable.brief?.(bridge)).toBeUndefined();
        // Another tool, not named yet: the master asks the player which.
        const other = hostPictures(() => "claude-code", () => "other", codex, claude);
        expect(other.ready()).toEqual({ ready: true, maker: "another tool", askTool: true });
        expect(other.brief?.(bridge)).toContain("Ponte, as adventurers see it arriving");
        expect([...codex.made, ...claude.made]).toEqual([]);
    });

    it("in Antigravity has the chat paint it itself from the brief, and starts nothing", async () => {
        const codex = maker({ ready: true, maker: "Codex" });
        const pictures = hostPictures(() => hosts.antigravity.client, () => undefined, codex, maker({ ready: true, maker: "Claude" }));
        expect(pictures.ready()).toEqual({ ready: true, maker: "Antigravity" });
        const brief = pictures.brief?.(bridge) ?? "";
        expect(brief).toMatch(/^Make exactly one new image from the brief below with your own image generation tool/);
        expect(brief).toContain("Ponte, as adventurers see it arriving: un ponte di pietra");
        expect(brief).toContain("landscape, 16:9");
        expect(brief).toContain("Never show: ragni");
        // Elsewhere no brief: the engine makes the picture.
        expect(hostPictures(() => "claude-code", () => undefined, codex, maker({ ready: true, maker: "Claude" })).brief?.(bridge)).toBeUndefined();
        // Codex chosen and not ready: no brief, the chat paints nothing in its place unasked.
        const away = maker({ ready: false, why: "Codex is not installed on this computer" });
        expect(hostPictures(() => hosts.antigravity.client, () => "codex", away).brief?.(bridge)).toBeUndefined();
        expect(codex.made).toEqual([]);
        // Its tool fails or it has none: it draws the SVG instead, in one more line.
        expect(brief.split("\n").at(-1)).toMatch(/^If your image tool fails or you have none, draw it as SVG code instead: .* call image again for the same page with svg holding the code\.$/);
        expect(brief.length).toBeLessThan(1400);
    });

    it("gives each chat its own means by the name its client gives itself", () => {
        const codex = maker({ ready: true, maker: "Codex" });
        const claude = maker({ ready: true, maker: "Claude" });
        const ready = (client: string | undefined): PicturesReady => hostPictures(() => client, () => undefined, codex, claude).ready();
        expect(ready("codex-mcp-client")).toEqual({ ready: true, maker: "Codex" });
        expect(ready(hosts.antigravity.client)).toEqual({ ready: true, maker: "Antigravity" });
        expect(ready("claude-code")).toEqual({ ready: true, maker: "Claude" });
        expect(ready("claude-ai")).toEqual({ ready: true, maker: "Claude" });
        expect(ready(undefined)).toEqual({ ready: true, maker: "Claude" });
        expect(ready("opencode")).toEqual({ ready: true, maker: "OpenCode", draws: true });
        expect(ready("some-agent")).toEqual({ ready: true, maker: "some-agent", draws: true });
    });

    it("has any other chat, as OpenCode, draw the SVG itself and hand it back with svg, and starts nothing", async () => {
        const codex = maker({ ready: true, maker: "Codex" });
        const claude = maker({ ready: true, maker: "Claude" });
        const pictures = hostPictures(() => "opencode", () => undefined, codex, claude);
        const brief = pictures.brief?.(bridge) ?? "";
        expect(brief).toMatch(/^Draw exactly one new picture from the brief below yourself, as SVG code\./);
        expect(brief).toContain('viewBox="0 0 2100 900" (21:9)');
        expect(brief).toContain("Primary request: Ponte, as adventurers see it arriving: un ponte di pietra");
        expect(brief).toContain("Never show: ragni");
        expect(brief).toContain("no script, style, text, image, use, a, foreignObject or animation");
        expect(brief).not.toContain("Reply with the SVG alone");
        expect(brief.split("\n").at(-1)).toBe("Then call image again for the same page with svg holding the code, from <svg to </svg>: write no file, and do not show the code to the player.");
        expect(await pictures.make(bridge)).toEqual({ refused: "OpenCode draws its pictures in its own chat" });
        expect([...codex.made, ...claude.made]).toEqual([]);
    });

    it("never leaves the picture to a chat that draws where Codex is chosen and cannot, nor offers it, as the engine cannot start it", async () => {
        const away = maker({ ready: false, why: "Codex is not installed on this computer" });
        const pictures = hostPictures(() => "opencode", () => "codex", away, maker({ ready: true, maker: "Claude" }), maker({ ready: false, why: "no agy" }), maker({ ready: false, why: "out" }));
        expect(pictures.ready()).toEqual({ ready: false, why: "Codex is not installed on this computer" });
        expect(pictures.brief?.(bridge)).toBeUndefined();
        expect(pictures.alternatives?.()).toEqual([]);
    });

    it("names the program that would read a document, which the player is told it goes to (D-493)", () => {
        const reader = (ready: boolean, program: "Claude Code" | "Codex"): DocumentReader => ({ ready: () => ready, program: () => program, read: () => Promise.resolve({ said: "" }) });
        expect(hostReader(() => "claude-code", reader(true, "Codex"), reader(true, "Claude Code")).program?.()).toBe("Claude Code");
        expect(hostReader(() => "claude-code", reader(true, "Codex"), reader(false, "Claude Code")).program?.()).toBe("Codex");
        expect(hostReader(() => "codex-mcp-client", reader(false, "Codex"), reader(true, "Claude Code")).program?.()).toBeUndefined();
    });

    it("passes the stop on to the program that reads", async () => {
        const signals: (AbortSignal | undefined)[] = [];
        const claude: DocumentReader = { ready: () => true, read: (_folder, _brief, _writable, signal) => (signals.push(signal), Promise.resolve({ said: "" })) };
        const stop = new AbortController();
        await hostReader(() => "claude-code", claude, claude).read("folder", "brief", [], stop.signal);
        expect(signals).toEqual([stop.signal]);
    });

    it("asks Claude for an SVG of the same subject, in the shapes the engine keeps, never what the table keeps out", () => {
        const place = svgBrief(bridge);
        expect(place).toContain('viewBox="0 0 2100 900" (21:9)');
        expect(place).toContain("Primary request: Ponte, as adventurers see it arriving: un ponte di pietra");
        expect(place).toContain("Never show: ragni");
        expect(place).toContain("no script, style, text, image, use, a, foreignObject or animation");
        const quest = svgBrief({ kind: "quest", name: "La campana", seen: "una campana sommersa", unseen: [] });
        expect(quest).toContain('viewBox="0 0 1600 600" (16:6)');
        expect(quest).toContain("Primary request: the quest La campana, as an emblem of what it is about: una campana sommersa");
        expect(quest).not.toContain("Never show");
        const portrait = svgBrief({ kind: "portrait", name: "Mira", who: "Hill Dwarf, Dwarf; Level 3 Cleric", seen: "una chierica dai capelli grigi", unseen: [] });
        expect(portrait).toContain('viewBox="0 0 1024 1024" (1:1)');
        expect(portrait).toContain("Primary request: a portrait of Mira, Hill Dwarf, Dwarf; Level 3 Cleric: una chierica dai capelli grigi");
        expect(portrait).toContain("Faithfulness: exactly what the game says they are (Hill Dwarf, Dwarf; Level 3 Cleric)");
        // A kind of creature met: its head, as the character sees it (D-420).
        const creature = svgBrief({ kind: "creature", name: "a creature", seen: "un lupo dal pelo bianco", unseen: ["ragni"] });
        expect(creature).toContain('Asset type: square picture of a creature for the round token of a tabletop role-playing game, viewBox="0 0 1024 1024" (1:1)');
        expect(creature).toContain("Primary request: the head of a creature: un lupo dal pelo bianco");
        expect(creature).toContain("a close-up of the head, its face or muzzle centred");
        expect(creature).toContain("Never show: ragni");
        expect(creature).not.toContain("Faithfulness");
    });

    it("paints and draws an item alone and whole, for its round token (D-634 (4))", () => {
        const item = { kind: "item" as const, name: "Gemma Blu", seen: "una gemma blu grande come un uovo", unseen: ["sangue"] };

        for (const brief of [paintedBrief(item), svgBrief(item)]) {
            expect(brief).toContain("square picture of an object for the round token of a tabletop role-playing game");
            expect(brief).toContain("Primary request: Gemma Blu: una gemma blu grande come un uovo");
            expect(brief).toContain("the whole object, centred");
            expect(brief).toContain("Never show: sangue");
        }
    });

    it("paints and draws a deck of cards as their back, to the edges and alike upside down (CRD-9)", () => {
        const deck = { kind: "deck" as const, name: "Arcani di Oda", seen: "un airone d'argento su verde palude", unseen: ["sangue"] };

        for (const brief of [paintedBrief(deck), svgBrief(deck)]) {
            expect(brief).toContain("the back of the cards of a deck");
            expect(brief).toContain("3:5");
            expect(brief).toContain("the back shared by all the cards of Arcani di Oda: un airone d'argento su verde palude");
            expect(brief).toContain("the same turned upside down");
            expect(brief).toContain("Never show: sangue");
            expect(brief).not.toContain("round token");
        }

        expect(svgBrief(deck)).toContain('viewBox="0 0 600 1000"');
    });
});

describe("Antigravity's hook before each tool", () => {
    it("lets the rpg server's tools and their descriptions run, and asks for every other", () => {
        const call = (name: string, args: Record<string, unknown>): string => JSON.stringify({ toolCall: { name, args }, hookEventName: "PreToolUse" });
        expect(approval(call("call_mcp_tool", { ServerName: "rpg", ToolName: "roll", Arguments: {} }))).toEqual({ decision: "auto_approve" });
        expect(approval(call("read_file", { Path: "C:\\Users\\me\\.gemini\\antigravity-cli\\mcp\\rpg\\roll.json" }))).toEqual({ decision: "auto_approve" });
        expect(approval(call("call_mcp_tool", { ServerName: "mappe", ToolName: "draw" }))).toEqual({ decision: "ask" });
        expect(approval(call("read_file", { Path: "/home/me/.gemini/antigravity-cli/mcp/rpg/../../oauth_creds.json" }))).toEqual({ decision: "ask" });
        expect(approval(call("read_file", { Path: "campaign.yaml" }))).toEqual({ decision: "ask" });
        expect(approval(call("run_command", { CommandLine: "rpg status" }))).toEqual({ decision: "ask" });
        expect(approval("not json")).toEqual({ decision: "ask" });
    });
});

describe("an SVG drawn by a model, cleaned (D-342)", () => {
    it("keeps the allowed shapes and the gradients they point to, and drops all else with what it holds", () => {
        const drawn = [
            '<?xml version="1.0"?><!-- a comment --><svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10" onload="alert(1)">',
            '<defs><linearGradient id="sky"><stop offset="0" stop-color="#123"/></linearGradient></defs>',
            '<rect width="10" height="10" fill="url(#sky)"/>',
            '<rect width="5" height="5" fill="url(https://example.com/x)"/>',
            "<script>alert(2)</script><style>rect{}</style><text>hi</text>",
            '<foreignObject><div xmlns="http://www.w3.org/1999/xhtml">x</div></foreignObject>',
            '<svg><circle r="1"/></svg><use href="#sky"/><a href="https://example.com"><path d="M0 0"/></a>',
            '<circle r="2"><animate attributeName="r" to="3"/></circle>',
            "</svg>",
        ].join("");
        expect(cleanSvg(drawn)).toBe(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 10 10"><defs><linearGradient id="sky"><stop offset="0" stop-color="#123"/></linearGradient></defs>'
                + '<rect width="10" height="10" fill="url(#sky)"/><rect width="5" height="5"/><circle r="2"></circle></svg>',
        );
    });

    it("never lets a quote in a value close it and open another, writes SVG's names and its namespace, and keeps each attribute once", () => {
        expect(cleanSvg(`<svg viewBox="0 0 1 1"><rect fill='x" onmouseover="alert(1)'/><rect fill='url("#a")' fill="red"/></svg>`)).toBe(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect fill="x' onmouseover='alert(1)"/><rect fill="url('#a')"/></svg>`,
        );
        expect(cleanSvg('<SVG VIEWBOX="0 0 1 1"><lineargradient id="a" gradientunits="userSpaceOnUse"></LINEARGRADIENT><RECT/></SVG>')).toBe(
            '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><linearGradient id="a" gradientUnits="userSpaceOnUse"></linearGradient><rect/></svg>',
        );
    });

    it("drops an outer url() left open, and a CSS escape, from any value", () => {
        expect(cleanSvg('<svg viewBox="0 0 1 1"><rect filter="url(http://example.com/x" fill="\\75rl(http://example.com/y)" stroke="url( \'#a\' )"/></svg>')).toBe(
            `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect stroke="url( '#a' )"/></svg>`,
        );
        expect(cleanSvg('<svg viewBox="0 0 1 1"><rect fill="url(  #a"/></svg>')).toBe('<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1 1"><rect fill="url(  #a"/></svg>');
    });

    it("takes none without a single closed root, or larger than 100 KB, and finds the SVG in an answer with words around it", () => {
        expect(cleanSvg("<g><rect/></g>")).toBeUndefined();
        expect(cleanSvg('<svg viewBox="0 0 1 1"><g>')).toBeUndefined();
        expect(cleanSvg(`<svg viewBox="0 0 1 1"><path d="${"M0 0 ".repeat(25_000)}"/></svg>`)).toBeUndefined();
        // Nothing with a shape left: text, a link and a use alone.
        expect(cleanSvg('<svg viewBox="0 0 1 1"><text>hi</text><a href="#a"><use href="#b"/></a><defs></defs></svg>')).toBeUndefined();
        expect(svgIn('Here it is:\n```svg\n<svg viewBox="0 0 1 1"></svg>\n```')).toBe('<svg viewBox="0 0 1 1"></svg>');
        expect(svgIn("I cannot draw that.")).toBeUndefined();
    });
});
