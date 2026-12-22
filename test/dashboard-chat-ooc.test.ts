// The words out of the game in the chat with the master, told from the story's: the master's, *[OOC: like this]*, and the player's, [OOC: like this] or in
// plain brackets; never the brackets of a link, of a page's name or of code.
import { describe, expect, it } from "vitest";
import { masterBlocks, playerRuns } from "../src/dashboard/chat/ooc.ts";

const story = (text: string): { ooc: boolean; text: string; } => ({ ooc: false, text });
const off = (text: string): { ooc: boolean; text: string; } => ({ ooc: true, text });

describe("the words out of the game in the chat", () => {
    it("leaves the master's text whole where nothing in it is out of the game", () => {
        const text = "The rain beats on the shutters.\n\n- a list\n- of two\n\nWhat do you do?";
        expect(masterBlocks(text)).toEqual([{ kind: "text", text }]);
        expect(masterBlocks("")).toEqual([{ kind: "text", text: "" }]);
        // The master's plain brackets are the story's: only those marked OOC are out of the game.
        expect(masterBlocks("The sign says [keep out].")).toEqual([{ kind: "text", text: "The sign says [keep out]." }]);
        // Brackets with the mark and nothing after it say nothing.
        expect(masterBlocks("Empty [OOC: ] here.")).toEqual([{ kind: "text", text: "Empty [OOC: ] here." }]);
    });

    it("takes a paragraph of the master's that is all out of the game apart, without its brackets, its mark and its italics", () => {
        expect(masterBlocks("*[OOC: shall I roll for the monsters?]*")).toEqual([{ kind: "ooc", text: "shall I roll for the monsters?" }]);
        expect(masterBlocks("[OOC: plain]")).toEqual([{ kind: "ooc", text: "plain" }]);
        expect(masterBlocks("  _[ooc : lower, with spaces]_  ")).toEqual([{ kind: "ooc", text: "lower, with spaces" }]);
        expect(masterBlocks("***[OOC: bold and italic]***")).toEqual([{ kind: "ooc", text: "bold and italic" }]);
        // Over two lines of one paragraph.
        expect(masterBlocks("*[OOC: one line\nand another]*")).toEqual([{ kind: "ooc", text: "one line\nand another" }]);
        // Among the story's paragraphs, which stay together where they follow each other.
        expect(masterBlocks("First.\n\nSecond.\n\n*[OOC: a word]*\n\nThird.")).toEqual([
            { kind: "text", text: "First.\n\nSecond." },
            { kind: "ooc", text: "a word" },
            { kind: "text", text: "Third." },
        ]);
    });

    it("tells the words out of the game inside a paragraph of the master's from the story's around them, several of them too", () => {
        expect(masterBlocks("The innkeeper looks at you *[OOC: a check comes]* and turns away.")).toEqual([
            { kind: "mixed", runs: [story("The innkeeper looks at you "), off("a check comes"), story(" and turns away.")] },
        ]);
        expect(masterBlocks("One [OOC: first] two [OOC: second] three.")).toEqual([
            { kind: "mixed", runs: [story("One "), off("first"), story(" two "), off("second"), story(" three.")] },
        ]);
        // At a sentence's end they stay in it: while the master writes, words out of the game in a sentence are at its end for a moment.
        expect(masterBlocks("The innkeeper looks at you *[OOC: a check comes]*")).toEqual([{ kind: "mixed", runs: [story("The innkeeper looks at you "), off("a check comes")] }]);
        // Emphasis on one side alone is the story's.
        expect(masterBlocks("So *[OOC: half] it goes.")).toEqual([{ kind: "mixed", runs: [story("So *"), off("half"), story(" it goes.")] }]);
    });

    it("takes the words out of the game that open a paragraph apart from the story after them, as a turn told in one line (T-499)", () => {
        expect(masterBlocks("*[OOC: the -3 is the room's.]* You flatten on the steel.\n\nThe door opens.")).toEqual([
            { kind: "ooc", text: "the -3 is the room's." },
            { kind: "text", text: "You flatten on the steel.\n\nThe door opens." },
        ]);
        // Two of them, then words out of the game among the story's, which stay in its runs.
        expect(masterBlocks("[OOC: first] [OOC: second] Then *[OOC: an aside]* she waits.")).toEqual([
            { kind: "ooc", text: "first" },
            { kind: "ooc", text: "second" },
            { kind: "mixed", runs: [story(" Then "), off("an aside"), story(" she waits.")] },
        ]);
        expect(masterBlocks("[OOC: first] [OOC: second]")).toEqual([{ kind: "ooc", text: "first" }, { kind: "ooc", text: "second" }]);
        // As the master writes it: a block of its own from its first word, never in the story's line and then out of it.
        expect(masterBlocks("*[OOC: the -3 is")).toEqual([{ kind: "ooc", text: "the -3 is" }]);
        expect(masterBlocks("*[OOC: the -3 is the room's.]* You")).toEqual([{ kind: "ooc", text: "the -3 is the room's." }, { kind: "text", text: "You" }]);
    });

    it("counts the brackets opened inside those out of the game, and leaves those that never close as they are", () => {
        expect(masterBlocks("[OOC: the roll [2d6] is yours]")).toEqual([{ kind: "ooc", text: "the roll [2d6] is yours" }]);
        expect(playerRuns("I wait [is it [really] night?] here")).toEqual({ runs: [story("I wait "), off("is it [really] night?"), story(" here")], whole: false });
        // Plain ones that never close are the story's, and so is what follows.
        expect(playerRuns("I open [the door")).toEqual({ runs: [story("I open [the door")], whole: false });
        expect(masterBlocks("The sign says [keep out.")).toEqual([{ kind: "text", text: "The sign says [keep out." }]);
        // One that never closes before one that does.
        expect(playerRuns("[ and then [aside]")).toEqual({ runs: [story("[ and then "), off("aside")], whole: false });
        // Never across a blank line.
        expect(playerRuns("[one\n\ntwo]")).toEqual({ runs: [story("[one\n\ntwo]")], whole: false });
        // A bracket written after a backslash is a character.
        expect(playerRuns("a \\[plain\\] bracket")).toEqual({ runs: [story("a \\[plain\\] bracket")], whole: false });
    });

    it("takes marked brackets that never close as out of the game to their paragraph's end, so that the master's mark never shows while they write", () => {
        expect(masterBlocks("An open [OOC: bracket and no end.")).toEqual([{ kind: "mixed", runs: [story("An open "), off("bracket and no end.")] }]);
        expect(masterBlocks("*[OOC: still being")).toEqual([{ kind: "ooc", text: "still being" }]);
        // Over a blank line only where they open a paragraph of the master's, as an aside in several.
        expect(masterBlocks("[OOC: one\n\ntwo]")).toEqual([{ kind: "ooc", text: "one\n\ntwo" }]);
        expect(masterBlocks("So [OOC: one\n\ntwo]")).toEqual([{ kind: "mixed", runs: [story("So "), off("one")] }, { kind: "text", text: "two]" }]);
        expect(masterBlocks("[OOC: the roll [2d6] is\nyours\n")).toEqual([{ kind: "ooc", text: "the roll [2d6] is\nyours" }]);
        expect(playerRuns("[OOC: sorry, I have to go")).toEqual({ runs: [off("sorry, I have to go")], whole: true });
        // The mark alone, with no word yet, is not.
        expect(masterBlocks("*[OOC:")).toEqual([{ kind: "text", text: "*[OOC:" }]);
        // The italics that close them not written yet, at the text's end; elsewhere, emphasis on one side alone is the story's.
        expect(masterBlocks("**[OOC: a word]*")).toEqual([{ kind: "ooc", text: "a word" }]);
        expect(masterBlocks("*[OOC: a word]\n\nAnd then.")).toEqual([{ kind: "mixed", runs: [story("*"), off("a word")] }, { kind: "text", text: "And then." }]);
        // As the master writes a message, piece by piece: once a word out of the game is there, never its brackets, its mark or its italics.
        const whole = "The rain beats.\n\n*[OOC: shall I roll for them?]*\n\nThe innkeeper *[OOC: a check comes]* turns away.";

        for (let length = 1; length <= whole.length; length++) {
            const written = masterBlocks(whole.slice(0, length)).map((block) => (block.kind === "mixed" ? block.runs.map((run) => run.text).join("") : block.text)).join("\n");
            // Only what opens them may show, at the text's end, until their first word comes.
            const marks = written.replace(/\*?(\[(O(O(C:?)?)?)?)?\s*$/i, "");
            expect(marks, whole.slice(0, length)).not.toMatch(/[[\]*]|OOC/);
        }

        expect(masterBlocks(whole)).toEqual([
            { kind: "text", text: "The rain beats." },
            { kind: "ooc", text: "shall I roll for them?" },
            { kind: "mixed", runs: [story("The innkeeper "), off("a check comes"), story(" turns away.")] },
        ]);
    });

    it("takes an aside of the master's in several paragraphs as one block, each paragraph without its italics, as it is written too (T-499)", () => {
        // As a master wrote it in a playtest, each paragraph in its italics.
        const aside = [
            "*[OOC: Fatto: la partita è tornata all'ultimo salvataggio. Spillo è viva e la morte non è più avvenuta.*",
            "*Sul Tiro della Morte: valeva il 9 fallito.*",
            "*Prima dell'iniziativa: i tuoi Punti Ferita li vedi sulla scheda.*",
            "*Per riprendere apri una nuova chat e scrivi «continua», prima di qualsiasi tiro.]*",
        ].join("\n\n");
        const words = [
            "Fatto: la partita è tornata all'ultimo salvataggio. Spillo è viva e la morte non è più avvenuta.",
            "Sul Tiro della Morte: valeva il 9 fallito.",
            "Prima dell'iniziativa: i tuoi Punti Ferita li vedi sulla scheda.",
            "Per riprendere apri una nuova chat e scrivi «continua», prima di qualsiasi tiro.",
        ].join("\n\n");
        expect(masterBlocks(aside)).toEqual([{ kind: "ooc", text: words }]);
        // Among the story's paragraphs, and with the story going on in its last paragraph.
        expect(masterBlocks(`The rain.\n\n${aside}\n\nThe door opens.`)).toEqual([
            { kind: "text", text: "The rain." },
            { kind: "ooc", text: words },
            { kind: "text", text: "The door opens." },
        ]);
        expect(masterBlocks("*[OOC: one.*\n\n*two.]* The door opens.")).toEqual([{ kind: "ooc", text: "one.\n\ntwo." }, { kind: "text", text: "The door opens." }]);
        // Bold inside a paragraph is not the italics that wrap it.
        expect(masterBlocks("*[OOC: one.*\n\n**two** words.]*")).toEqual([{ kind: "ooc", text: "one.\n\n**two** words." }]);
        // Italics of its own within a paragraph that has none around it stay.
        expect(masterBlocks("*[OOC: one.*\n\n*a* and *b*.]*")).toEqual([{ kind: "ooc", text: "one.\n\n*a* and *b*." }]);
        // A list in it, each item in its italics, stays a list for markdown to read, as it is written too.
        const list = "*[OOC: one.*\n\n*Your questions:*\n- *the door is at the end.*\n- *the crates cover you.]*";
        const listed = "one.\n\nYour questions:\n- the door is at the end.\n- the crates cover you.";
        expect(masterBlocks(list)).toEqual([{ kind: "ooc", text: listed }]);

        for (let length = "*[OOC: o".length; length <= list.length; length++) {
            const blocks = masterBlocks(list.slice(0, length));
            expect(blocks.length === 1 && blocks[0].kind === "ooc" && listed.startsWith(blocks[0].text), list.slice(0, length)).toBe(true);
        }

        // As the master writes it, piece by piece: one block from its first word to its end, never a paragraph out of it, never a bracket, a mark or italics.
        for (let length = "*[OOC: F".length; length <= aside.length; length++) {
            const blocks = masterBlocks(aside.slice(0, length));
            expect(blocks.map((block) => block.kind), aside.slice(0, length)).toEqual(["ooc"]);
            expect(blocks[0].kind === "ooc" && blocks[0].text, aside.slice(0, length)).not.toMatch(/[[\]*]|OOC/);
            expect(words.startsWith(blocks[0].kind === "ooc" ? blocks[0].text : ""), aside.slice(0, length)).toBe(true);
        }

        // One that never closes, finished: the paragraphs after it that are not in its italics are the story's.
        expect(masterBlocks("*[OOC: a note.*\n\nThe door opens.")).toEqual([{ kind: "ooc", text: "a note." }, { kind: "text", text: "The door opens." }]);
        expect(masterBlocks("[OOC: a note.\n\nThe door opens.")).toEqual([{ kind: "ooc", text: "a note." }, { kind: "text", text: "The door opens." }]);
    });

    it("takes an aside of the master's in several lines as one block, each line without its italics, bold words that open or close it kept (T-581)", () => {
        expect(masterBlocks("The net closes.\n\n*[OOC: We stop here.*\n*It is worth **60 points**.*\n*We start from the arm.]*")).toEqual([
            { kind: "text", text: "The net closes." },
            { kind: "ooc", text: "We stop here.\nIt is worth **60 points**.\nWe start from the arm." },
        ]);
        // A list right under the first line, with no blank line between; and one whose own italics are not the aside's.
        expect(masterBlocks("*[OOC: today is **Saturday**. Still open:*\n- *Fausto brings the 100.*\n- *Ada waits for the bottle.]*")).toEqual([
            { kind: "ooc", text: "today is **Saturday**. Still open:\n- Fausto brings the 100.\n- Ada waits for the bottle." },
        ]);
        expect(masterBlocks("*[OOC: Take one:\n- *the rope*\n- *the lamp*]*")).toEqual([{ kind: "ooc", text: "Take one:\n- *the rope*\n- *the lamp*" }]);
        // Italics and bold that open together, at the head of an item, or close together at its end.
        expect(masterBlocks("*[OOC: It is a check.*\n\n- ***Roll:** 1d10 + 16.*\n- *Time: **two hours***\n\n1. ***The range.** Short.*\n\n*How do you want it?]*")).toEqual([
            { kind: "ooc", text: "It is a check.\n\n- **Roll:** 1d10 + 16.\n- Time: **two hours**\n\n1. **The range.** Short.\n\nHow do you want it?" },
        ]);
    });

    it("never takes the brackets of a link, of a picture, of a page's name or of code for words out of the game", () => {
        const link = "Read [OOC: the rules](https://example.org/rules) first.";
        expect(masterBlocks(link)).toEqual([{ kind: "text", text: link }]);
        expect(playerRuns("see [the map](maps/town.png) and ![a picture] and [[Whispering Tower]]")).toEqual({
            runs: [story("see [the map](maps/town.png) and ![a picture] and [[Whispering Tower]]")],
            whole: false,
        });
        expect(playerRuns("[[Page]] [aside] [[Never closed")).toEqual({ runs: [story("[[Page]] "), off("aside"), story(" [[Never closed")], whole: false });
        // Inline code, with one backtick or more, and a fenced block, with blank lines in it.
        expect(playerRuns("type `[OOC: this]` or ``[that]`` then [aside]")).toEqual({ runs: [story("type `[OOC: this]` or ``[that]`` then "), off("aside")], whole: false });
        const fenced = "Before.\n\n```\n[OOC: in a block]\n\n[still in it]\n```\n\n*[OOC: after it]*";
        expect(masterBlocks(fenced)).toEqual([{ kind: "text", text: "Before.\n\n```\n[OOC: in a block]\n\n[still in it]\n```" }, { kind: "ooc", text: "after it" }]);
        expect(playerRuns("```\n[in a block]\n```")).toEqual({ runs: [story("```\n[in a block]\n```")], whole: false });
        // A backtick that never closes on its line is a character.
        expect(playerRuns("a ` alone [aside]")).toEqual({ runs: [story("a ` alone "), off("aside")], whole: false });
    });

    it("reads the player's brackets, marked or plain, as out of the game, and says when a message is all of them", () => {
        expect(playerRuns("[OOC: can we stop at ten?]")).toEqual({ runs: [off("can we stop at ten?")], whole: true });
        expect(playerRuns("  [a break?]  ")).toEqual({ runs: [off("a break?")], whole: true });
        expect(playerRuns("[one] [two]")).toEqual({ runs: [off("one"), off("two")], whole: true });
        expect(playerRuns("*[OOC: as the master writes]*")).toEqual({ runs: [off("as the master writes")], whole: true });
        expect(playerRuns("I draw my sword [softly] and wait [ooc: brb]")).toEqual({ runs: [story("I draw my sword "), off("softly"), story(" and wait "), off("brb")], whole: false });
        expect(playerRuns("I draw my sword.")).toEqual({ runs: [story("I draw my sword.")], whole: false });
        expect(playerRuns("[] and [ ]")).toEqual({ runs: [story("[] and [ ]")], whole: false });
        expect(playerRuns("")).toEqual({ runs: [], whole: false });
    });
});
