// The lists read in depth (SYS-15, D-661): a deep list of the system is read by the formulas through the containers of its items, each entry then what its page
// holds, at any depth; the list as written stays as it is. On the fake system's grafts: an arm graft that holds a ring and a socket, the socket a chip and tallow.
import * as fc from "fast-check";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import { campaignWorld } from "../src/commands/shared/campaign/world.ts";
import { withEffectValues } from "../src/commands/shared/sheet/effect-values.ts";
import { formulaScope } from "../src/commands/shared/sheet/formula-scope.ts";
import { workedFields } from "../src/commands/shared/sheet/worked-out.ts";
import type { Context } from "../src/core/context.ts";
import { type FormulaRead, parseFormula, workOut } from "../src/core/formula/index.ts";
import { bonusPages, deepListValue, locate, type Page, type World } from "../src/pages/index.ts";
import { installedSystems } from "../src/systems/index.ts";
import { inPlay, makeTempFolder, testContext } from "./support.ts";

let folder: string;
let context: Context;

beforeEach(async () => {
    folder = makeTempFolder();
    context = testContext(folder);
    await ok("init", "--name", "Fenmarch", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);
    await ok("write", "Ettore", "--type", "character", "--set", "role=pc", "--text", "A shepherd.");
    // Each graft its own page, derived from an item of the system: the arm in Ettore's body, the socket in the arm, the chip in the socket.
    item("Arm Graft", 'item: "[[Hare\'s Foot]]"\ntoll: 2\ngraft-edge: 2\ncategory: limb\ncontains: ["[[Iron Ring]]", "[[Socket]]"]');
    item("Socket", 'item: "[[Coil of Rope]]"\ntoll: 1\ngraft-edge: 1\ncontains: ["[[Chip]]", "[[Tallow]] 3"]');
    item("Chip", 'item: "[[Iron Ring]]"\ntoll: 4\ngraft-edge: 3\ncategory: chip');
    character('grace: 3\ngrafts: ["[[Arm Graft]]"]');
});

describe("SYS-15: the formulas read a deep list through the containers", () => {
    it.each([
        // Every level: the arm, then the ring and the socket in it, then the chip and the stack of tallow in the socket.
        ["has(grafts, Chip)", 1],
        ["has(grafts, Tallow)", 1],
        ["has(grafts, Rushlight)", 0],
        // Every piece: the arm, the ring, the socket, the chip and three of tallow.
        ["count(grafts)", 7],
        ["count(grafts, category = chip)", 1],
        ["item(grafts, Tallow)", 3],
        ["sum(grafts)", 7],
        ["highest(grafts, toll)", 4],
        ["lowest(grafts, toll)", 1],
        // Through what the pages derive from: the ring's binding, the chip's by its ring; the coil's heft on the socket.
        ["count(grafts, binding = true)", 2],
        ["highest(grafts, heft)", 2],
    ])("%s is %s", (formula, expected) => {
        expect(worked(formula).value).toBe(expected);
    });

    it("gives the bonus fields of every level, as the bonus lists read it (FOR-5)", () => {
        // The arm by its hare's foot, the ring, the chip by its ring: 1 each.
        expect(field("guard").value).toBe(6 + 3);
    });

    it("works out an item formula of every level, each named (PRO-5)", () => {
        expect(field("graft-edge").value).toBe("Arm Graft 2, Socket 1, Chip 3");
    });

    it("names the inner entry the value comes from, in reads and in show", async () => {
        expect(worked("highest(grafts, toll)").reads).toEqual([{ list: "grafts", item: "Chip", value: 4 }]);
        const shown = JSON.parse(await ok("show", "Ettore", "--json")) as { worked: { line: string; }[]; };
        expect(shown.worked.map((one) => one.line)).toContain("worst-toll 4: Chip 4 in grafts");
    });

    it("stops counting what moves out of the container", async () => {
        await ok("move", "Chip", "--to", "Ettore");
        expect(worked("count(grafts)").value).toBe(6);
        expect(worked("has(grafts, Chip)").value).toBe(0);
        expect(field("guard").value).toBe(6 + 2);
    });

    it("keeps the list as written: show names only the arm, and write adds to it alone", async () => {
        expect(await ok("show", "Ettore")).toContain("Gear: grafts Arm Graft · worst-toll 4");
        await ok("write", "Ettore", "--add", "grafts=Rushlight");
        expect(ettore().fields.grafts).toEqual(["[[Arm Graft]]", "[[Rushlight]]"]);
    });

    it("counts the same item in two containers twice, as an option fitted in both eyes", () => {
        item("Eye Graft", 'contains: ["[[Iron Ring]]", "[[Tallow]] 2"]');
        const path = join(folder, "world", "characters", "Ettore.md");
        writeFileSync(path, readFileSync(path, "utf8").replace('grafts: ["[[Arm Graft]]"]', 'grafts: ["[[Arm Graft]]", "[[Eye Graft]]"]'));
        expect(worked("count(grafts)").value).toBe(11);
        expect(worked("count(grafts, binding = true)").value).toBe(3);
        expect(worked("sum(grafts)").value).toBe(11);
        expect(worked("item(grafts, Tallow)").value).toBe(5);
        expect(worked("has(grafts, Iron Ring)").value).toBe(1);
        // The ring of the eye adds its guard-bonus beside the arm's own.
        expect(field("guard").value).toBe(6 + 4);
    });

    // The same pieces, an eye graft and three iron rings, written three ways: a stack, three entries, in two containers.
    it.each([
        ["a stack", '["[[Eye Graft]]"]', '["[[Iron Ring]] 3"]'],
        ["three entries", '["[[Eye Graft]]"]', '["[[Iron Ring]]", "[[Iron Ring]]", "[[Iron Ring]]"]'],
        ["two containers", '["[[Eye Graft]]", "[[Iron Ring]] 2"]', '["[[Iron Ring]]"]'],
    ])("gives the same numbers for the same pieces written as %s", (_way, grafts, eye) => {
        item("Eye Graft", `contains: ${eye}`);
        const path = join(folder, "world", "characters", "Ettore.md");
        writeFileSync(path, readFileSync(path, "utf8").replace('grafts: ["[[Arm Graft]]"]', `grafts: ${grafts}`));
        const numbers = ["count(grafts)", "sum(grafts)", "item(grafts, Iron Ring)", "has(grafts, Iron Ring)", "count(grafts, binding = true)"].map((formula) => worked(formula).value);
        expect(numbers).toEqual([4, 4, 3, 1, 3]);
        // Each ring gives its guard-bonus of 1.
        expect(field("guard").value).toBe(6 + 3);
    });

    it("reads a field through what an entry derives from in a list that is not deep too, as before", () => {
        character('bound: ["[[Chip]]"]');
        expect(worked("count(bound, binding = true)").value).toBe(1);
        expect(worked("highest(bound, heft)").value).toBe(0.1);
    });
});

describe("SYS-15, CON-3: a deep list holds its things", () => {
    beforeEach(async () => {
        await ok("write", "Fen Inn", "--type", "place", "--add", "contains=[[Ettore]]");
        await ok("write", "Bram", "--type", "character", "--text", "A smith.");
    });

    it("ends the chain of an option three levels down at the place of who it is fitted in", () => {
        const world = campaignWorld(folder, context);
        const chip = world.pages.find((page) => page.name === "Chip") as Page;
        expect(locate(world, chip).chain.map((page) => page.name)).toEqual(["Socket", "Arm Graft", "Ettore", "Fen Inn"]);
    });

    it("lets the player know a base fitted in their character and what it holds, and show tells no loot of it", async () => {
        expect(await ok("view", "Arm Graft")).toContain("Arm Graft: ");
        expect(await ok("view", "Chip")).toContain("Chip: ");
        const shown = await ok("show", "Arm Graft");
        expect(shown).toContain("Is in: Ettore");
        expect(shown).not.toContain("there to be found");
    });

    it("has move take a base out of the deep list, to a place or to someone's inventory", async () => {
        await ok("move", "Arm Graft", "--to", "Ettore");
        expect(ettore().fields.grafts).toBeUndefined();
        expect(ettore().fields.inventory).toEqual(["[[Arm Graft]]"]);
        await ok("write", "Ettore", "--remove", "inventory=[[Arm Graft]]", "--add", "grafts=[[Arm Graft]]");
        await ok("move", "Arm Graft", "--to", "Fen Inn");
        expect(ettore().fields.grafts).toBeUndefined();
        expect(readFileSync(join(folder, "world", "places", "Fen Inn.md"), "utf8")).toContain("[[Arm Graft]]");
    });

    it("refuses to fit with write a thing that is elsewhere, with the calls that take it out first", async () => {
        item("Spare Arm", 'item: "[[Hare\'s Foot]]"');
        await ok("write", "Bram", "--add", "inventory=[[Spare Arm]]");
        const refused = await rpg("write", "Ettore", "--add", "grafts=[[Spare Arm]]");
        expect(refused.output.trim()).toBe(
            "Spare Arm is already in Bram: a thing can be in one place only. To fit it, take it out first: write Bram, remove inventory=[[Spare Arm]]; then write Ettore, add grafts=[[Spare Arm]]. Nothing changed.",
        );
        await ok("move", "Spare Arm", "--to", "Ettore");
        expect((await rpg("write", "Ettore", "--add", "grafts=[[Spare Arm]]")).output).toContain("Spare Arm is already in inventory of Ettore: a thing can be in one place only.");
        // A kind of the system goes in many.
        await ok("write", "Ettore", "--add", "grafts=[[Iron Ring]]");
    });

    it("has validate flag a thing written by hand in a deep list and in an inventory", async () => {
        item("Spare Arm", 'item: "[[Hare\'s Foot]]"');
        await ok("write", "Bram", "--add", "inventory=[[Spare Arm]]");
        const path = join(folder, "world", "characters", "Ettore.md");
        writeFileSync(path, readFileSync(path, "utf8").replace('grafts: ["[[Arm Graft]]"]', 'grafts: ["[[Arm Graft]]", "[[Spare Arm]]"]'));
        const output = (await rpg("validate")).output;
        expect(output).toMatch(/Spare Arm is in (Bram \(inventory\) and in Ettore \(grafts\)|Ettore \(grafts\) and in Bram \(inventory\)); a thing is in one place only\./);
        expect(output).toMatch(/keep it in one: write (Ettore, remove grafts|Bram, remove inventory)=\[\[Spare Arm\]\]/);
    });
});

describe("SYS-15: the laws of a deep list, on lists made at random", () => {
    const names = ["Arm Graft", "Socket", "Chip", "Iron Ring", "Tallow", "Nowhere"];
    const entries = fc.tuple(fc.constantFrom(...names), fc.option(fc.integer({ min: 1, max: 5 }), { nil: undefined }), fc.boolean()).map(([name, count, linked]) => linked ? `[[${name}]]${count === undefined ? "" : ` ${count}`}` : name);
    const formulas = ["count(grafts)", "sum(grafts)", "has(grafts, Chip)", "item(grafts, Tallow)", "highest(grafts, toll)", "lowest(grafts, toll)", "count(grafts, category = chip)"];

    it("reads a list not declared deep by its entries, as before: count the entries, item the number after the first, sum the numbers written (FOR-2)", async () => {
        const world = campaignWorld(folder, context);
        const shallow = { ...world, system: world.system === undefined ? undefined : { ...world.system, deepLists: [] } };
        await fc.assert(
            fc.property(fc.array(entries, { maxLength: 6 }), (list) => {
                const read = list.map((entry) => ({ name: /^\[\[([^\]]+)\]\]/.exec(entry)?.[1] ?? entry, number: Number(/\]\] (\d+)$/.exec(entry)?.[1] ?? Number.NaN) }));
                const tallow = read.find((entry) => entry.name === "Tallow");
                const value = (formula: string): number | undefined => workOut(parseFormula(formula), formulaScope(shallow, { grafts: list })).value;
                expect(value("count(grafts)")).toBe(list.length);
                expect(value("item(grafts, Tallow)")).toBe(tallow === undefined || Number.isNaN(tallow.number) ? 0 : tallow.number);
                expect(value("sum(grafts)")).toBe(read.reduce((total, entry) => total + (Number.isNaN(entry.number) ? 0 : entry.number), 0));
            }),
        );
    });

    it("with no container and no stack among the entries, reads exactly as the same list not declared deep", async () => {
        const world = campaignWorld(folder, context);
        const flatWorld = withPages(world, (page) => ({ ...page, fields: Object.fromEntries(Object.entries(page.fields).filter(([field]) => field !== "contains")) }));
        const shallow = { ...flatWorld, system: flatWorld.system === undefined ? undefined : { ...flatWorld.system, deepLists: [] } };
        const single = fc.tuple(fc.constantFrom(...names), fc.boolean()).map(([name, linked]) => (linked ? `[[${name}]]` : name));
        await fc.assert(
            fc.property(fc.array(single, { maxLength: 6 }), (list) => {
                expect(deepListValue(flatWorld, "grafts", list)).toBe(list);

                for (const formula of formulas.filter((one) => !one.startsWith("item") && !one.startsWith("sum"))) {
                    expect(workOut(parseFormula(formula), formulaScope(flatWorld, { grafts: list })), formula).toEqual(workOut(parseFormula(formula), formulaScope(shallow, { grafts: list })));
                }
            }),
        );
    });

    it("gives the same numbers for the same pieces however they are written: stacks, entries, in the list or in a container", async () => {
        const world = campaignWorld(folder, context);
        const kinds = ["Iron Ring", "Tallow"];
        // Each piece: its kind, whether it sits in the list or in the eye graft, and the stack it joins there.
        const pieces = fc.array(fc.tuple(fc.constantFrom(...kinds), fc.boolean(), fc.integer({ min: 0, max: 2 })), { maxLength: 8 });
        await fc.assert(
            fc.property(pieces, fc.boolean(), (written, bare) => {
                const stacks = new Map<string, { kind: string; inList: boolean; count: number; }>();
                written.forEach(([kind, inList, group]) => {
                    const key = `${kind} ${String(inList)} ${String(group)}`;
                    stacks.set(key, { kind, inList, count: (stacks.get(key)?.count ?? 0) + 1 });
                });
                const entry = (stack: { kind: string; count: number; }): string => (bare && stack.count === 1 ? `[[${stack.kind}]]` : `[[${stack.kind}]] ${String(stack.count)}`);
                const all = [...stacks.values()];
                const eye = { name: "Eye Graft", type: "item" as const, path: "world/items/Eye Graft.md", fields: { contains: all.filter((stack) => !stack.inList).map(entry) }, body: "" };
                const shaped = { ...world, pages: [...world.pages, eye] };
                const list = ["[[Eye Graft]]", ...all.filter((stack) => stack.inList).map(entry)];
                const value = (formula: string): number | undefined => workOut(parseFormula(formula), formulaScope(shaped, { grafts: list })).value;
                const rings = written.filter(([kind]) => kind === "Iron Ring").length;
                expect([value("count(grafts)"), value("sum(grafts)"), value("item(grafts, Iron Ring)"), value("item(grafts, Tallow)"), value("has(grafts, Iron Ring)")]).toEqual([
                    1 + written.length,
                    1 + written.length,
                    rings,
                    written.length - rings,
                    rings > 0 ? 1 : 0,
                ]);
                expect(bonusPages(shaped, { grafts: list }).filter((page) => page.name === "Iron Ring")).toHaveLength(rings);
            }),
        );
    });

    it("never hangs on a chain written by hand that comes back: each container is opened once, each entry of it counted", async () => {
        const world = campaignWorld(folder, context);
        const pairs = fc.array(fc.tuple(fc.constantFrom(0, 1, 2), fc.constantFrom(0, 1, 2)), { maxLength: 6 });
        const grafts = ["Arm Graft", "Socket", "Chip"];
        await fc.assert(
            fc.property(pairs, fc.subarray(grafts, { minLength: 1 }), (links, written) => {
                const holds = grafts.map((_, index) => links.filter(([from]) => from === index).map(([, to]) => `[[${grafts[to]}]]`));
                const ringed = withPages(world, (page) => (grafts.includes(page.name) ? { ...page, fields: { ...page.fields, contains: holds[grafts.indexOf(page.name)] } } : page));
                const read = deepListValue(ringed, "grafts", written.map((name) => `[[${name}]]`)) as string[];
                // The model: the containers reached from what is written, each opened once.
                const reached = new Set<number>();

                const reach = (index: number): void => {
                    if (!reached.has(index)) {
                        reached.add(index);
                        links.filter(([from]) => from === index).forEach(([, to]) => reach(to));
                    }
                };

                written.forEach((name) => reach(grafts.indexOf(name)));
                expect(read.slice(0, 1)).toEqual([`[[${written[0]}]]`]);
                expect(read.length).toBe(written.length + [...reached].reduce((total, index) => total + holds[index].length, 0));
            }),
        );
    });
});

describe("SYS-15: a system declares deep only a page list of items", () => {
    const base = "title: one of our own\nlanguage: en\nfields: { hp: counter, gifts: list, lore: list }\n";

    function load(yaml: string): () => unknown
    {
        const systems = makeTempFolder();
        mkdirSync(join(systems, "own"));
        writeFileSync(join(systems, "own", "system.yaml"), yaml);
        return () => installedSystems([systems]);
    }

    it("loads a deep page list of items, and refuses a list of no pages or of other pages, with the fix", () => {
        expect(load(`${base}page-lists: {gifts: item}\ndeep-lists: [gifts]\n`)).not.toThrow();
        expect(load(`${base}deep-lists: [gifts]\n`)).toThrow("deep-lists: gifts is read through the containers of its items, so it must be a page list of items; declare it in page-lists as gifts: item, or leave it out.");
        expect(load(`${base}page-lists: {lore: topic}\ndeep-lists: [lore]\n`)).toThrow("deep-lists: lore is read through the containers of its items");
    });
});

function item(name: string, frontmatter: string): void
{
    const items = join(folder, "world", "items");
    mkdirSync(items, { recursive: true });
    writeFileSync(join(items, `${name}.md`), `---\n${frontmatter}\n---\n\n${name}.\n`);
}

function character(line: string): void
{
    const path = join(folder, "world", "characters", "Ettore.md");
    writeFileSync(path, readFileSync(path, "utf8").replace(/^---\n/, `---\n${line}\n`));
}

function ettore(): Page
{
    const page = campaignWorld(folder, context).pages.find((one) => one.name === "Ettore");
    expect(page).toBeDefined();
    return page as Page;
}

function worked(formula: string): { value: number | undefined; reads: FormulaRead[]; }
{
    const world = campaignWorld(folder, context);
    return workOut(parseFormula(formula), formulaScope(world, withEffectValues(world, ettore())));
}

function field(name: string): { value: number | string; }
{
    const world = campaignWorld(folder, context);
    const found = workedFields(world, withEffectValues(world, ettore())).find((one) => one.field === name);
    expect(found, name).toBeDefined();
    return found as { value: number | string; };
}

function withPages(world: World, change: (page: Page) => Page): World
{
    return { ...world, pages: world.pages.map(change) };
}

async function rpg(...args: string[]): Promise<{ exitCode: number; output: string; }>
{
    return runCommandLine(args, context);
}

async function ok(...args: string[]): Promise<string>
{
    const result = await runCommandLine(args, context);
    expect(result.exitCode, result.output).toBe(0);
    return result.output;
}
