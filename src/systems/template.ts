// A new game system's files, as an npm package in TypeScript: a small system.yaml that works, with the main other keys named in comments, a chapter of rules,
// a page, a part of the master's instructions, a command of its code, and tests on the engine's kit that pass as made.
import { stringify } from "yaml";
import { type NewPackage, packageSkeleton } from "../core/packages/skeleton.ts";
import { systemFileName } from "./game-system.ts";

/** The files of a new game system, each with its path from its folder, for this rpg-engine's version. */
export function systemTemplate(made: NewPackage, engineVersion: string): [string, string][]
{
    return [
        ...packageSkeleton(made, [systemFileName, "rules", "world", "instructions"], engineVersion),
        [systemFileName, systemYaml(made)],
        ["rules/Basics.md", rules],
        ["world/creatures/Wolf.md", wolf],
        ["instructions/play.md", play(made)],
        ["src/index.ts", code(made)],
        ["test/system.test.ts", tests(made)],
    ];
}

function systemYaml(made: NewPackage): string
{
    return `# ${made.title}: a game system of RPG Engine. Only title and language are required; every key is in docs/game-systems.md of rpg-engine:
# https://github.com/stefanocaronia/rpg-engine/blob/main/docs/game-systems.md
${stringify({ title: made.title }).trim()}
language: en                     # the language its pages and words are written in
${stringify({ attribution: `${made.title}, by its author: write here the credit its text needs, as its licence asks.` }, { lineWidth: 0 }).trim()}
# The kind of each field the pages hold: counter, number, modifier, text, list and more.
fields:
  concept: text
  body: number
  mind: number
  luck: counter
  defense: number
# Fields worked out by a formula, never written by hand. One whose formula reads no field of who has it names one: {needs: body, formula: ...}.
computed:
  defense: 5 + body
# A counter's limits and when it comes back: luck, full again after a rest.
counters:
  luck: {max: "3", refill: rest}
# What a rest does: the counters it sets, the occasions it ends, and the rules it leaves to the master.
recipes:
  rest: {set: {luck: max}, ends: [rest], rules: [Rest]}
# The character's sheet: groups of fields in order, as the dashboard shows them; field? only when it has a value.
sheet:
  Character: [concept]
  Abilities: [body, mind, defense]
  Fortune: [luck]
status-line: [luck, defense]
# Other keys, each in docs/game-systems.md:
# coins: gold 100, silver 10, copper 1       # money and its coins
# settings: {...}                            # the choices a campaign's setup asks
# thresholds, conditions, combat, down       # what a counter's value means, effects, fights, falling
# progression, tables, values                # levels, tables formulas read, closed lists
# sheet-dice, sheet-actions, sheet-verbs     # the dashboard's free rolls and the player's actions
# theme: https://github.com/you/your-theme   # its default theme of the dashboard, a theme's repository
# avatar: https://github.com/you/your-avatar # its default avatar of the game master, an avatar's repository
# icons, widgets, figures                    # its widgets on the dashboard, which its code's hooks fill
`;
}

const rules = `# Basics

## Rolls

When the outcome is uncertain, roll two six-sided dice and add the ability that fits, body or mind: 7 or more succeeds, 10 or more succeeds with something more.

## Luck

Spend a luck to roll again and keep the better roll.

## Rest

A night's rest brings luck back to 3.
`;

const wolf = `---
body: 2
mind: 0
---

A grey hunter of the woods, in packs of three to six.
`;

function play(made: NewPackage): string
{
    return `### ${made.title}

- When the outcome of what a character tries is uncertain, call ${made.name}-roll with them and the ability that fits; say what comes of it, by rules Rolls.
- A character spends a luck with change, to roll again; a rest brings luck back.
`;
}

function code(made: NewPackage): string
{
    const command = `${made.name}-roll`;
    return `// ${made.title}'s code: what its data cannot do. Here a command, the roll of its rules, which the master calls by its name; the engine rolls the
// dice and logs the roll. Its contract is in docs/extensions.md of rpg-engine, section 3.
import type { PackageEntry } from "rpg-engine";

// The abilities a roll adds, as system.yaml declares them.
const abilities = ["body", "mind"] as const;

const system: PackageEntry = ({ z }) => ({
    commands: [
        {
            name: ${JSON.stringify(command)},
            description: "Rolls 2d6 plus an ability of someone's sheet, body or mind, as rules Rolls say, and logs it for them: you say what comes of it. "
                + ${JSON.stringify(`Example: ${command} Kira body.`)},
            input: z.object({ who: z.string().trim().min(1), ability: z.enum(abilities) }),
            positionals: ["who", "ability"],
            run: ({ who, ability }, game) => {
                const page = game.page(who);

                if (page === undefined) {
                    throw new Error(\`\${who} is no page of the campaign: give the name of a character.\`);
                }

                const value = page.value(ability);
                const bonus = typeof value === "number" ? value : 0;
                const rolled = game.roll(bonus === 0 ? "2d6" : \`2d6\${bonus > 0 ? "+" : ""}\${bonus}\`, { who: page.name, why: \`\${ability} roll\`, check: ability });
                return \`\${page.name} rolls \${ability}: \${rolled.text}, \${outcome(rolled.total)}.\`;
            },
        },
    ],
});

export default system;

/** What a total means by rules Rolls. */
export function outcome(total: number): string
{
    return total >= 10 ? "a success with something more" : total >= 7 ? "a success" : "a miss";
}
`;
}

function tests(made: NewPackage): string
{
    return `// The system as the engine reads it, and its roll in a campaign that plays it, made by the engine's test kit.
import { fileURLToPath } from "node:url";
import { systemChecks, testCampaign } from "rpg-engine/testing";
import { describe, expect, it } from "vitest";

/** This repository's folder: the system the tests play. */
const repository = fileURLToPath(new URL("..", import.meta.url));

describe("the system's data", () => {
    it("reads as the engine reads every game system: its pages, fields, rules and attribution", () => {
        const checks = systemChecks(repository);
        expect(checks.name).toBe(${JSON.stringify(made.name)});
        expect(checks.chapters).toBeGreaterThan(0);
        expect(checks.attribution).toBeDefined();

        for (const found of [checks.unread, checks.names, checks.unquoted, checks.bases, checks.declarations, checks.rules, checks.values, checks.undeclared, checks.pictures]) {
            expect(found).toEqual([]);
        }
    });
});

describe("the roll", () => {
    it("rolls 2d6 plus the ability, logs it for who rolls, and says what the total means", async () => {
        const campaign = await testCampaign({ system: ${JSON.stringify(made.name)}, systems: [repository] });

        try {
            await campaign.ok("write", "Kira", "--type", "character", "--set", "role=pc", "--set", "body=2", "--set", "mind=0");
            expect(await campaign.ok("show", "Kira")).toContain("defense 7");
            campaign.dice(5, 4);
            expect(await campaign.ok(${JSON.stringify(`${made.name}-roll`)}, "Kira", "body")).toBe("Kira rolls body: 2d6+2 = 11 [5, 4] + 2, a success with something more.");
            campaign.dice(2, 3);
            expect(await campaign.ok(${JSON.stringify(`${made.name}-roll`)}, "Kira", "mind")).toBe("Kira rolls mind: 2d6 = 5 [2, 3], a miss.");
            expect(campaign.log().filter((line) => line.type === "roll")).toHaveLength(2);
        } finally {
            await campaign.close();
        }
    });
});
`;
}
