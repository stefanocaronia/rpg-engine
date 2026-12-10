// The companions' notebooks in the journal (T-491): each line with the scene of its game day it came after and the book's chapter that tells it, and who
// keeps a diary, with their mood.
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { thoughtStory } from "../src/commands/view/journal.ts";
import { type ViewResult } from "../src/commands/view/result.ts";
import { view } from "../src/commands/view/view.ts";
import type { Context } from "../src/core/context.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}

function journal(): Extract<ViewResult, { kind: "journal"; }>
{
    const result = view.run({ journal: true }, context) as ViewResult;

    if (result.kind !== "journal") {
        throw new Error(`The view is ${result.kind}, not the journal.`);
    }

    return result;
}

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Prova", "--language", "it", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Kira", "--type", "character", "--set", "role=pc");
    await ok("write", "Bran", "--type", "character", "--set", "role=companion");
    await ok("write", "Mira", "--type", "character", "--set", "role=companion");
    await ok("advance", "--to", "day 1, 08:00");
});

afterEach(() => removeFolder(folder));

describe("the story of a diary's line", () => {
    it("is the last scene of its day opened before it in the log, with the book's chapter that tells it once written", async () => {
        await ok("thoughts", "Bran", "Prima di tutto.");
        await ok("scene", "open", "--title", "Al pozzo", "--type", "social");
        await ok("scene", "close", "--summary", "Al pozzo.");
        await ok("thoughts", "Bran", "Dopo il pozzo.");
        // A scene opened at the same hour, after the line: not the one it came after.
        await ok("scene", "open", "--title", "La rissa", "--type", "combat");
        await ok("advance", "--to", "day 2, 07:00");
        await ok("thoughts", "Mira", "Un giorno nuovo.");
        expect(journal().thoughts.map((line) => [line.text, line.story])).toEqual([
            ["Un giorno nuovo.", undefined],
            ["Dopo il pozzo.", { scene: 1, title: "Al pozzo" }],
            ["Prima di tutto.", undefined],
        ]);
        await ok("scene", "close", "--summary", "La rissa.");
        await ok("book", "--through", "2", "--title", "Il pozzo e la rissa", "--text", "Era mattina.");
        expect(journal().thoughts[1]?.story).toEqual({ scene: 1, title: "Al pozzo", chapter: { number: 1, title: "Il pozzo e la rissa" } });
    });

    it("goes by the hour where the log does not say when the line was written", () => {
        const scenes = [{ number: 1, title: "Alba", date: "day 1, 06:00", from: "a", scene: "1" }, { number: 2, title: "Sera", date: "day 1, 20:00", from: "b", scene: "2" }];
        expect(thoughtStory("day 1, 12:00", undefined, scenes, [])).toEqual({ scene: 1, title: "Alba" });
        expect(thoughtStory("day 1", undefined, scenes, [])).toEqual({ scene: 2, title: "Sera" });
        expect(thoughtStory("day 2, 12:00", undefined, scenes, [])).toBeUndefined();
        expect(thoughtStory(undefined, undefined, scenes, [])).toBeUndefined();
    });
});

describe("who keeps a diary", () => {
    it("gives each companion who wrote once, with their mood, none when neutral", async () => {
        await ok("thoughts", "Bran", "Uno.");
        await ok("thoughts", "Bran", "Due.");
        await ok("thoughts", "Mira", "Tre.");
        await ok("mood", "Mira", "worried");
        expect(journal().diarists).toEqual([{ who: "Bran" }, { who: "Mira", mood: "worried" }]);
    });
});
