// The chat's own commands (T-421): which words are one, which the menu offers, what /roll throws.
import { describe, expect, it } from "vitest";
import { chatCommands, commandsMatching, mostRolled, rollOf, typedCommand } from "../src/dashboard/chat/commands/list.ts";

const names = (writing: boolean, text: string): string[] | undefined => commandsMatching(text, writing)?.map((command) => command.name);

describe("the chat's commands (T-421)", () => {
    it("reads a slash and a letter at the start as a command, in any case, with the words after it", () => {
        expect(typedCommand("/roll 2d6+3", false)).toMatchObject({ kind: "command", command: { name: "roll" }, words: "2d6+3" });
        expect(typedCommand("  /SAVE  Before the dragon ", false)).toMatchObject({ kind: "command", command: { name: "save" }, words: "Before the dragon" });
        expect(typedCommand("/me draw my sword\nand wait", false)).toMatchObject({ kind: "command", command: { name: "me" }, words: "draw my sword\nand wait" });
        expect(typedCommand("/sheet", false)).toMatchObject({ kind: "command", command: { name: "sheet" }, words: "" });
    });

    it("leaves any other words to the master: a slash later, alone, or before no letter", () => {
        for (const words of ["I go to the door / window", "/", "/ 2", "/2d6", ":/ oh well", "[OOC: /roll?]"]) {
            expect(typedCommand(words, false)).toBeUndefined();
        }
    });

    it("tells a slash word it does not know, with the command it is a slip for where one is near", () => {
        expect(typedCommand("/clear", false)).toEqual({ kind: "unknown", name: "clear", near: undefined });
        expect(typedCommand("/rol 1d20", false)).toMatchObject({ kind: "unknown", name: "rol", near: { name: "roll" } });
        expect(typedCommand("/svae", false)).toMatchObject({ kind: "unknown", near: { name: "save" } });
        expect(typedCommand("/jour", false)).toMatchObject({ kind: "unknown", near: { name: "journal" } });
    });

    it("offers the commands that begin as typed, until a space; never /me", () => {
        expect(names(false, "/")).toEqual(["roll", "ooc", "save", "load", "new", "sheet", "map", "journal", "notes", "help"]);
        expect(names(false, "/s")).toEqual(["save", "sheet"]);
        expect(names(false, "/ME")).toEqual([]);
        expect(names(false, "/roll ")).toBeUndefined();
        expect(names(false, "hello")).toBeUndefined();
    });

    it("while an adventure is written, has only what opens a page or a new chat", () => {
        expect(chatCommands(true).map((command) => command.name)).toEqual(["new", "map", "journal", "notes", "help"]);
        expect(typedCommand("/roll 1d20", true)).toMatchObject({ kind: "unknown", name: "roll" });
    });

    it("rolls the tray's dice added together and a number, as the tray writes them", () => {
        expect(rollOf("2d6+3")).toEqual({ notation: "2d6+3", dice: [6, 6], modifier: 3 });
        expect(rollOf("d20")).toEqual({ notation: "1d20", dice: [20], modifier: 0 });
        expect(rollOf("1d8 + 1d6 - 1")).toEqual({ notation: "1d8+1d6-1", dice: [8, 6], modifier: -1 });
        expect(rollOf("d%")).toEqual({ notation: "1d100", dice: [100], modifier: 0 });
        expect(rollOf("1d6+1d6")).toEqual({ notation: "2d6", dice: [6, 6], modifier: 0 });
    });

    it("throws no dice for words that are none, a die the tray lacks, one taken away or too many", () => {
        for (const words of ["", "3", "fireball", "2d7", "1d20-1d4", "1d20+", `${mostRolled + 1}d6`, "0d6", "2d6 kh1"]) {
            expect(rollOf(words)).toBeUndefined();
        }

        expect(rollOf(`${mostRolled}d6`)?.dice).toHaveLength(mostRolled);
    });
});
