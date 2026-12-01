// A new extension's files, as an npm package in TypeScript: extension.yaml with an icon and a widget, the main other keys named in comments, a part of the
// master's instructions, code with two commands and the widget's hook, and tests on the engine's kit that pass as made.
import { stringify } from "yaml";
import { type NewPackage, packageSkeleton } from "../core/packages/skeleton.ts";
import { extensionFileName } from "./extension.ts";

/** The files of a new extension, each with its path from its folder, for this rpg-engine's version. */
export function extensionTemplate(made: NewPackage, engineVersion: string): [string, string][]
{
    return [
        ...packageSkeleton(made, [extensionFileName, "instructions"], engineVersion),
        [extensionFileName, extensionYaml(made)],
        ["instructions/play.md", play(made)],
        ["src/index.ts", code(made)],
        ["test/extension.test.ts", tests(made)],
    ];
}

function extensionYaml(made: NewPackage): string
{
    return `# ${made.title}: an extension of RPG Engine. title, about and language are required; every key is in docs/extensions.md of rpg-engine:
# https://github.com/stefanocaronia/rpg-engine/blob/main/docs/extensions.md
${stringify({ title: made.title }).trim()}
about: a clock of six steps the master fills as a danger draws near, shown beside the rolls   # the line the master reads, 40 words at most
language: en                     # the language its texts are written in
${stringify({ attribution: `${made.title}, by its author.` }, { lineWidth: 0 }).trim()}
# needs: {system: 5e}            # the game system it is made for, when it is made for one
# What it adds to the game system, as a campaign.yaml adds it: fields, tables, computed, counters, recipes, values.
# fields: {omen: text}
# calendar: {months: [...]}      # its months in place of the real ones
# The icons its widgets show: the path of an SVG drawn on 24 by 24.
icons:
  clock: "M12 3a9 9 0 1 0 0 18a9 9 0 1 0 0-18Z M12 7v5l3 2"
# Its widgets on the dashboard, at most 8, each filled by its code's hook of the same name: place top (a chip), side (a card beside the rolls),
# page (a card in scene, sheet, world or journal), person (on each of the party) or card (in the card of a roll its code asks).
widgets:
  clock: {title: Clock, icon: clock, place: side}
`;
}

function play(made: NewPackage): string
{
    return `When a danger draws near in the story, as a storm, a hunt or a ritual, fill a step of the clock with ${made.name}-advance; at six steps it comes. ${made.name} says how far it is.
`;
}

function code(made: NewPackage): string
{
    return `// ${made.title}'s code: a clock of steps the master fills as a danger draws near, kept in the extension's state and shown in a card beside the rolls. Its
// contract is in docs/extensions.md of rpg-engine, section 3.
import type { GameView, PackageEntry, Widget } from "rpg-engine";

const steps = 6;

const extension: PackageEntry = ({ z }) => ({
    commands: [
        {
            name: ${JSON.stringify(made.name)},
            description: "How many steps of the clock are filled, of six: at six the danger comes. Read-only.",
            input: z.object({}),
            readOnly: true,
            run: (_input, game) => clockText(filled(game)),
        },
        {
            name: ${JSON.stringify(`${made.name}-advance`)},
            description: "Fills steps of the clock as the danger draws near, one unless by says more; at six it comes. "
                + ${JSON.stringify(`Example: ${made.name}-advance --by 2.`)},
            input: z.object({ by: z.coerce.number().int().min(1).max(steps).optional().describe("how many steps to fill, 1 if left out") }),
            run: ({ by }, game) => {
                const now = Math.min(steps, filled(game) + (by ?? 1));
                game.state.write({ filled: now });
                game.log(\`The clock is at \${now} of \${steps}.\`);
                return clockText(now);
            },
        },
    ],
    // What the card beside the rolls shows, read each time the game changes.
    widgets: { clock: (game) => clockWidget(filled(game)) },
});

export default extension;

/** The steps filled, as the extension's state keeps them: none at first. */
function filled(game: GameView): number
{
    const state = game.state.read() as { filled?: unknown; } | undefined;
    return typeof state?.filled === "number" ? state.filled : 0;
}

function clockText(now: number): string
{
    return now >= steps ? \`The clock is full, \${steps} of \${steps}: the danger comes now.\` : \`The clock is at \${now} of \${steps}.\`;
}

function clockWidget(now: number): Widget
{
    return { parts: [{ track: { label: "Filled", value: now, max: steps } }] };
}
`;
}

function tests(made: NewPackage): string
{
    return `// The extension in a campaign of free play, made by the engine's test kit: its commands, and its widget as the dashboard shows it.
import { fileURLToPath } from "node:url";
import { type TestCampaign, testCampaign } from "rpg-engine/testing";
import { afterEach, beforeEach, describe, expect, it } from "vitest";

/** This repository's folder: the extension the tests use. */
const repository = fileURLToPath(new URL("..", import.meta.url));

let campaign: TestCampaign;

beforeEach(async () => {
    campaign = await testCampaign({ system: "free", extensions: [repository] });
});

afterEach(() => campaign.close());

describe("the clock", () => {
    it("fills its steps, never past six, and says so", async () => {
        expect(await campaign.ok(${JSON.stringify(made.name)})).toBe("The clock is at 0 of 6.");
        expect(await campaign.ok(${JSON.stringify(`${made.name}-advance`)})).toBe("The clock is at 1 of 6.");
        expect(await campaign.ok(${JSON.stringify(`${made.name}-advance`)}, "--by", "6")).toBe("The clock is full, 6 of 6: the danger comes now.");
    });

    it("shows the steps filled in its card beside the rolls", async () => {
        await campaign.ok(${JSON.stringify(`${made.name}-advance`)}, "--by", "2");
        const [clock] = await campaign.widgets(${JSON.stringify(made.name)});
        expect(clock.problem).toBeUndefined();
        expect(clock.shows).toEqual({ parts: [{ track: { label: "Filled", value: 2, max: 6 } }] });
    });
});
`;
}
