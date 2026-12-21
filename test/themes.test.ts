// The dashboard's themes (D-527, D-528, D-639): packages of data, read and checked as the engine reads a game system, their CSS of custom properties
// written by the engine; the dashboard's server with a system's default theme; on the test theme Ledger and on copies of it made wrong.
import { zipSync } from "fflate";
import { cpSync, mkdirSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { request } from "node:http";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../src/cli/command-line.ts";
import type { Context } from "../src/core/context.ts";
import { folderPrint } from "../src/core/packages/linked.ts";
import { SessionStore } from "../src/core/session-store.ts";
import { startDashboard } from "../src/server/dashboard/index.ts";
import { contrast, drawnOrnament, drawnTexture, readTheme, themeCss, themeFile, themeFilesNamed, themeIconNames, themeKeys, themeTemplate } from "../src/themes/index.ts";
import { inPlay, makeTempFolder, testContext } from "./support.ts";

const fake = fileURLToPath(new URL("./systems/fake", import.meta.url));
const fakeTheme = fileURLToPath(new URL("./themes/ledger", import.meta.url));

/** A copy of the fake system's theme, its theme.yaml changed by this function, and files added by path; the folder. */
function themeLike(change: (yaml: string) => string, files: Record<string, string | Uint8Array> = {}): string
{
    const folder = join(makeTempFolder(), "theme");
    cpSync(fakeTheme, folder, { recursive: true });
    writeFileSync(join(folder, "theme.yaml"), change(readFileSync(join(fakeTheme, "theme.yaml"), "utf8")));

    for (const [path, content] of Object.entries(files)) {
        mkdirSync(join(folder, path, ".."), { recursive: true });
        writeFileSync(join(folder, path), content);
    }

    return folder;
}

describe("a theme as the engine reads it", () => {
    it("reads the fake system's, its icons as lines and the colours it left out derived", () => {
        const { theme, problems } = readTheme(fakeTheme);
        expect(problems).toEqual([]);
        expect(theme).toMatchObject({ name: "Ledger", corners: 4, titleCase: "small-capitals", titleSpacing: 0.02, innerLine: "dashed", ornament: "images/corner.svg" });
        expect(theme?.icons).toEqual({ party: "M5 4h14v16H5Z M9 9h6 M9 13h6" });
        expect(theme?.modes.light.colours).toMatchObject({ paper: "#efeee6", "gold-ink": "#2d5a3a", "on-low": "#ffffff" });
        expect(theme?.modes.light.cardEdge).toBe("#cfcbbb");
        expect(theme?.modes.dark.titleGlow).toBe("#2d5a3a");
    });

    it("reads the lowest rpg-engine it asks, which its install checks", () => {
        const { problems } = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", 'name: Ledger\nversion: 1.1.0\nengine: "0.22"')));
        expect(problems).toEqual([]);
        const unquoted = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\nengine: 0.30")));
        expect(unquoted.problems.join(" ")).toContain('engine: "0.22"');
        const range = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", 'name: Ledger\nengine: ">=0.22"')));
        expect(range.problems.join(" ")).toContain("not a range");
    });

    it("writes faces, then one layer of custom properties and nothing else, both modes by data-theme, its files at the address given", () => {
        const folder = themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\nfonts:\n  - {family: Plain Sans, file: fonts/plain.woff2, weight: 100 900, license: fonts/OFL.txt}\ntitle-font: Plain Sans"), {
            "fonts/plain.woff2": new Uint8Array([0x77, 0x4f, 0x46, 0x32]),
            "fonts/OFL.txt": "SIL Open Font License 1.1",
        });
        const { theme } = readTheme(folder);
        const css = themeCss(theme!, "/theme");
        const [faces, rest] = css.split("@layer theme {");
        const [layer, guarded] = rest.split("@layer guarantees {");
        expect(faces.trim()).toBe('@font-face { font-family: "Plain Sans"; src: url("/theme/fonts/plain.woff2"); font-weight: 100 900; font-display: swap; }');
        // Each block followed by the hooks a zone with the class retone works out anew, which it gives there too.
        expect(layer.match(/^ {4}\S.*\{$/gm)).toEqual([":root", ':root[data-theme="light"]', ':root[data-theme="dark"]'].flatMap((selector) => [`    ${selector} {`, `    ${selector} .retone {`]));
        // Inside the blocks, custom properties alone, and the scheme of colours of each mode.
        expect(layer.split("\n").filter((line) => line.startsWith("        ")).every((line) => /^ {8}(--[a-z0-9-]+|color-scheme): [^;{}]+;$/.test(line))).toBe(true);
        expect(css).toContain('--title-font: "Plain Sans", system-ui, -apple-system, "Segoe UI", sans-serif;');
        expect(css).toContain("--title-variant: small-caps;");
        expect(css).toContain('--page-texture: url("/theme/images/ruled.svg");');
        expect(css).toContain('--card-ornament: url("/theme/images/corner.svg?ink=%23cfcbbb");');
        expect(css).toContain('--card-ornament-mirrored: url("/theme/images/corner.svg?ink=%2333402f&mirrored");');
        expect(css).toContain("--dice-body: #9fd3a8;");
        // Then the colours the focus ring and the tooltip draw with, on every element and !important, which a theme's own style sheet cannot change (D-575).
        expect(guarded.match(/^ {4}\S.*\{$/gm)).toEqual(['    :root[data-theme="light"], :root[data-theme="light"] * {', '    :root[data-theme="dark"], :root[data-theme="dark"] * {']);
        expect(guarded.split("\n").filter((line) => line.startsWith("        ")).every((line) => /^ {8}--guard-[a-z]+: #[0-9a-f]{6} !important;$/.test(line))).toBe(true);
        expect(guarded).toContain(`--guard-accent: ${theme!.modes.dark.colours.accent} !important;`);
        expect(guarded).toContain(`--guard-ink: ${theme!.modes.light.colours.ink} !important;`);
    });

    it("keeps in the guarantees no value a theme's own style sheet could change: their colours their own, on every element, the tooltip's place set inline", () => {
        const style = (file: string): string => readFileSync(fileURLToPath(new URL(`../src/dashboard/style/${file}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");
        const guarantees = style("guarantees.css");
        const read = [...new Set([...guarantees.matchAll(/var\((--[a-z0-9-]+)/g)].map((match) => match[1]))];
        expect(read.filter((name) => !name.startsWith("--guard-"))).toEqual([]);

        for (const mode of ["light", "dark"]) {
            expect(guarantees).toContain(`:root[data-theme="${mode}"],\n    :root[data-theme="${mode}"] * {`);
        }

        // Their colours registered by the page, outside every layer, after the imports: an @property of the layer theme-style cannot make them invalid.
        const index = style("index.css");
        const lastImport = index.lastIndexOf("@import ");
        const guards = [...new Set([...guarantees.matchAll(/(--guard-[a-z]+):/g)].map((match) => match[1]))];
        expect(guards.length).toBeGreaterThan(0);

        for (const name of guards) {
            const at = index.indexOf(`\n@property ${name} {\n    syntax: "<color>";\n    inherits: true;\n    initial-value: #`);
            expect(at, name).toBeGreaterThan(lastImport);
            expect(index.slice(0, at).split("{").length, `${name} outside every block`).toBe(index.slice(0, at).split("}").length);
        }

        // The tooltip open: every property first to its initial value, then the page's; its pseudo-elements put out; no matter what a sheet says of it.
        const open = guarantees.match(/\n {4}\.page-tip:is\(:popover-open, :not\(\[popover\], \[hidden\]\)\) \{\n([^}]*)\}/)?.[1] ?? "";
        expect(open.trimStart().startsWith("all: initial !important;")).toBe(true);

        for (const property of ["display", "position", "inset", "background", "color", "font", "opacity", "transition", "scale", "translate", "rotate", "zoom"]) {
            expect(open, property).toMatch(new RegExp(`\\n {8}${property}: [^;]+ !important;`));
        }

        expect(guarantees).toMatch(/\.page-tip::before,\n {4}\.page-tip::after,\n {4}\.page-tip::backdrop \{\n {8}all: initial !important;\n {8}display: none !important;/);
        expect(guarantees).toMatch(/\.page-tip::first-line,\n {4}\.page-tip::first-letter \{\n {8}all: unset !important;/);

        const tooltip = readFileSync(fileURLToPath(new URL("../src/dashboard/shell/tooltip.ts", import.meta.url)), "utf8");
        expect(tooltip.match(/style\.setProperty\("(left|top)", [^;]+, "important"\)/g)).toHaveLength(2);
        expect(tooltip).not.toContain("--tip-");
    });

    it("refuses a theme with what to fix, each a line, and gives none (D-528 (1), (3))", () => {
        const cases: [string, (yaml: string) => string, string, Record<string, string | Uint8Array>?][] = [
            ["the dark mode left out", (yaml) => yaml.slice(0, yaml.indexOf("dark:")), "dark: missing; a theme gives both the light and the dark page"],
            ["a key it does not know", (yaml) => yaml.replace("cards:\n", "cards:\n  shadow: big\n"), 'cards: unknown key "shadow"; see what a theme gives in the game systems\' guide'],
            ["a colour not written #rrggbb", (yaml) => yaml.replace('paper: "#efeee6"', "paper: beige"), "light.paper: write it as #rrggbb"],
            [
                "an address of the web",
                (yaml) => yaml.replace("ornament: images/corner.svg", "ornament: https://example.com/corner.svg"),
                'cards.ornament: "https://example.com/corner.svg" must be a file of the theme\'s folder, such as images/ground.svg; a theme never reaches the web',
            ],
            [
                "a file outside its folder",
                (yaml) => yaml.replace("ornament: images/corner.svg", "ornament: ../system.yaml"),
                'cards.ornament: "../system.yaml" must be a file of the theme\'s folder, written from it, such as images/ground.svg',
            ],
            ["a file it does not have", (yaml) => yaml.replace("ornament: images/corner.svg", "ornament: images/thorn.svg"), 'cards.ornament: "images/thorn.svg" is not in the theme\'s folder'],
            ["a picture of another kind", (yaml) => yaml.replace("ruled.svg", "ruled.gif"), 'light.page-texture.picture: "images/ruled.gif" must be a file .svg, .png, .webp, .jpg, .jpeg'],
            [
                "a face without its license",
                (yaml) => yaml.replace("name: Ledger", "name: Ledger\nfonts:\n  - {family: Plain, file: fonts/plain.ttf, license: fonts/LICENSE.txt}"),
                'fonts.0.license: "fonts/LICENSE.txt" is not in the theme\'s folder',
                { "fonts/plain.ttf": "font" },
            ],
            [
                "a face it does not bring",
                (yaml) => yaml.replace("name: Ledger", "name: Ledger\ntext-font: Garamond"),
                'text-font: "Garamond" is none of the theme\'s fonts; add it to fonts with its file and license, or name one of none yet',
            ],
            ["an icon the page has not", (yaml) => yaml.replace("party: icons/party.svg", "dragon: icons/party.svg"), "icons.dragon: the page has no icon of that name"],
            [
                "an icon with a script among its paths",
                (yaml) => yaml,
                "icons.party: icons/party.svg must draw with paths alone, each a d of letters and numbers on a grid of 24, as M4 12h16; it has <script>",
                { "icons/party.svg": '<svg viewBox="0 0 24 24"><path d="M1 1h2"/><script>alert(1)</script><path d="M3 3h4"/></svg>' },
            ],
            [
                "an icon that draws a circle",
                (yaml) => yaml,
                "icons.party: icons/party.svg must draw with paths alone, each a d of letters and numbers on a grid of 24, as M4 12h16; it has <circle>",
                { "icons/party.svg": '<svg viewBox="0 0 24 24"><path d="M1 1h2"/><circle cx="12" cy="12" r="4"/></svg>' },
            ],
            ["a file named with other capitals than the disk's", (yaml) => yaml.replace("ornament: images/corner.svg", "ornament: Images/Corner.svg"), 'cards.ornament: "Images/Corner.svg" is not in the theme\'s folder'],
            ["a danger's button whose words do not read", (yaml) => yaml.replace('low: "#ff9a80"', 'low: "#ff9a80"\n  on-low: "#ffffff"'), "dark: on-low #ffffff does not read: on low #ff9a80 is 2.06:1, the page needs 4.5:1; "],
            ["a file over a megabyte", (yaml) => yaml, 'light.page-texture.picture: "images/ruled.svg" weighs 1001 KB; a theme\'s file weighs at most 1000 KB', { "images/ruled.svg": "x".repeat(1_001_000) }],
            [
                "muted text that does not read on the cards",
                (yaml) => yaml.replace('muted: "#a9b3a0"', 'muted: "#4a5245"'),
                "dark: muted #4a5245 does not read: on panel #18201a is 2.05:1, on cell #252c26 is 1.76:1, chip-muted on chip #334035 is 2.72:1, on open-row #232f25 is 1.71:1, on chat #070907 is 2.45:1, the page needs 4.5:1; ",
            ],
            [
                "muted text that reads on the cards but not on a list's open row nor the chat's ground",
                (yaml) => yaml.replace('muted: "#55604f"', 'muted: "#666666"'),
                "light: muted #666666 does not read: on open-row #d4d9ce is 3.99:1, on chat #d8dcd1 is 4.12:1",
            ],
            ["a focus ring that does not show on the page", (yaml) => yaml.replace('accent: "#2d5a3a"', 'accent: "#c9d3c0"'), "light: accent #c9d3c0 does not read: on panel"],
            ["friends and foes alike", (yaml) => yaml.replace('low: "#ff9a80"', 'low: "#9fd3a9"'), "dark: ally #9fd3a8 and low #9fd3a9 are too alike; friends and foes must not look the same"],
        ];

        for (const [what, change, said, files] of cases) {
            const reading = readTheme(themeLike(change, files));
            expect(reading.theme, what).toBeUndefined();
            expect(reading.problems.some((problem) => problem.startsWith(said)), `${what}: ${reading.problems.join(" | ")}`).toBe(true);
        }
    });

    it("gives the main action and the player's dice the gold unless a mode gives them apart, and measures their words then (D-528)", () => {
        const plain = readTheme(fakeTheme).theme!;
        const css = (theme: typeof plain): string => themeCss(theme, "/theme");
        // Left out, they are the gold and its words: a theme that does not give them looks as before.
        expect(plain.modes.dark.colours).toMatchObject({ action: "#9fd3a8", "on-action": "#0f1410", dice: "#9fd3a8", "on-dice": "#0f1410" });
        expect(css(plain)).toContain("--dice-body: #9fd3a8;\n        --dice-ink: #0f1410;");
        const apart = readTheme(themeLike((yaml) => yaml.replace('low: "#a3331f"', 'low: "#a3331f"\n  action: "#1f3f6b"\n  dice: "#e8e2c8"')));
        expect(apart.problems).toEqual([]);
        // Their words, when not given, the first that reads on them.
        expect(apart.theme!.modes.light.colours).toMatchObject({ action: "#1f3f6b", "on-action": "#ffffff", dice: "#e8e2c8", "on-dice": "#1f2a1f" });
        expect(css(apart.theme!)).toContain("--action: #1f3f6b;");
        expect(css(apart.theme!)).toContain("--dice-body: #e8e2c8;\n        --dice-ink: #1f2a1f;");
        const unreadable = readTheme(themeLike((yaml) => yaml.replace('low: "#a3331f"', 'low: "#a3331f"\n  action: "#1f3f6b"\n  on-action: "#2d5a3a"\n  dice: "#e8e2c8"\n  on-dice: "#fbfaf4"')));
        expect(unreadable.problems.map((problem) => problem.split(":1")[0])).toEqual(["light: on-action #2d5a3a does not read: on action #1f3f6b is 1.32", "light: on-dice #fbfaf4 does not read: on dice #e8e2c8 is 1.24"]);
    });

    it("colours the master's robot where a mode gives it, its face measured on the screen it is drawn on", () => {
        const plain = readTheme(fakeTheme).theme!;
        const css = (theme: typeof plain): string => themeCss(theme, "/theme");
        // Left out, the page's own robot: a theme that does not give it looks as before.
        expect(css(plain)).not.toContain("--robot-");
        const given = readTheme(themeLike((yaml) => yaml.replace('low: "#a3331f"', 'low: "#a3331f"\n  robot-body: "#9fd3a8"\n  robot-display: "#0f1410"\n  robot-face: "#9fd3a8"')));
        expect(given.problems).toEqual([]);
        expect(given.theme!.modes.light.robot).toEqual({ "robot-body": "#9fd3a8", "robot-display": "#0f1410", "robot-face": "#9fd3a8" });
        expect(given.theme!.modes.dark.robot).toBeUndefined();
        expect(css(given.theme!)).toContain("--robot-body: #9fd3a8;");
        // A face that does not show on the page's own screen, with the nearest that does; the screen measured as tokens.css gives it.
        const unread = readTheme(themeLike((yaml) => yaml.replace('low: "#a3331f"', 'low: "#a3331f"\n  robot-face: "#2a3a5a"')));
        expect(unread.problems).toEqual([expect.stringMatching(/^light: robot-face #2a3a5a does not read: on robot-display #192d4d is 1\.\d\d:1, the page needs 3:1; #[0-9a-f]{6} would do$/)]);
        const tokens = readFileSync(fileURLToPath(new URL("../src/dashboard/style/tokens.css", import.meta.url)), "utf8");
        expect(tokens).toContain("--robot-display: #192d4d;");
        expect(tokens).toContain("--robot-face: #fff4d5;");
    });

    it("says to change a ground when no one colour reads on all it sits on", () => {
        const problems = readTheme(themeLike((yaml) => yaml.replace('panel: "#18201a"', 'panel: "#5ede61"'))).problems;
        expect(problems.find((problem) => problem.startsWith("dark: ink #eef0e6 does not read: on panel #5ede61"))).toMatch(/; no one colour reads on paper and panel and float as they are: change one of those$/);
    });

    it("offers, on themes made at random, colours that read and leave the rest reading once written", () => {
        let seed = 7;
        const random = (): number => (seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648;
        const hex = (): string => `#${[0, 1, 2].map(() => Math.floor(random() * 256).toString(16).padStart(2, "0")).join("")}`;

        const written = (yaml: string, mode: string, token: string, value: string): string => {
            const [before, after] = [yaml.slice(0, yaml.indexOf("dark:")), yaml.slice(yaml.indexOf("dark:"))];
            const own = mode === "light" ? before : after;
            const line = new RegExp(`^  ${token}: .*$`, "m");
            const changed = line.test(own) ? own.replace(line, `  ${token}: "${value}"`) : own.replace(`${mode}:\n`, `${mode}:\n  ${token}: "${value}"\n`);
            return mode === "light" ? changed + after : before + changed;
        };

        let offers = 0;

        for (let round = 0; round < 40; round++) {
            let yaml = readFileSync(join(fakeTheme, "theme.yaml"), "utf8");

            for (const token of ["muted", "accent", "card-edge", "on-low"]) {
                yaml = written(yaml, random() < 0.5 ? "light" : "dark", token, hex());
            }

            for (const problem of readTheme(themeLike(() => yaml)).problems) {
                const offer = /^(light|dark): ([a-z-]+) #[0-9a-f]{6} does not read: .*; (#[0-9a-f]{6}) would do$/.exec(problem);

                if (offer === null) {
                    continue;
                }

                const [, mode, token, colour] = offer;
                const tokens = (problems: string[]): string[] => problems.flatMap((one) => /^(light|dark): ([a-z-]+) #/.exec(one)?.slice(1, 3).join(" ") ?? []);
                const before = tokens(readTheme(themeLike(() => yaml)).problems);
                const after = tokens(readTheme(themeLike(() => written(yaml, mode, token, colour))).problems);
                expect(after, `${problem} → ${after.join(", ")}`).not.toContain(`${mode} ${token}`);
                expect(after.every((one) => before.includes(one)), `${problem} → ${after.join(", ")}`).toBe(true);
                offers++;
            }
        }

        expect(offers).toBeGreaterThan(20);
    });

    it("offers, for a pair that does not read, the nearest colour that does", () => {
        const problems = readTheme(themeLike((yaml) => yaml.replace('muted: "#a9b3a0"', 'muted: "#4a5245"'))).problems;
        expect(problems).toHaveLength(1);
        const offered = /(#[0-9a-f]{6}) would do$/.exec(problems[0])?.[1] ?? "";
        expect(contrast(offered, "#18201a")).toBeGreaterThanOrEqual(4.5);
        expect(readTheme(themeLike((yaml) => yaml.replace('muted: "#a9b3a0"', `muted: "${offered}"`))).problems).toEqual([]);
    });

    it("gives a file only from inside the folder, and the ornament in a colour, turned right to left", () => {
        expect(themeFile(fakeTheme, "images/corner.svg")).toBe(join(fakeTheme, "images", "corner.svg"));
        expect(themeFile(fakeTheme, "../system.yaml")).toBeUndefined();
        expect(themeFile(fakeTheme, "IMAGES/corner.svg")).toBeUndefined();
        // A junction inside the folder that leads out of it.
        const folder = themeLike((yaml) => yaml);
        const outside = makeTempFolder();
        writeFileSync(join(outside, "secret.svg"), "<svg/>");
        symlinkSync(outside, join(folder, "images", "out"), "junction");
        expect(themeFile(folder, "images/out/secret.svg")).toBeUndefined();
        expect(themeFile(fakeTheme, "images")).toBeUndefined();
        const drawing = readFileSync(join(fakeTheme, "images", "corner.svg"), "utf8");
        expect(drawnOrnament(drawing, "#123456", false)).toContain('stroke="#123456"');
        expect(drawnOrnament(drawing, "#123456", true)).toContain('<g transform="translate(24 0) scale(-1 1)"><path d="M22 8v14H8"/></g></svg>');
    });
});

describe("the hooks a theme may give beyond colours and faces (D-575)", () => {
    const grain = '<svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 12 12"><path d="M0 0h1v1H0Z" fill="currentColor"/></svg>';
    const hooked = (yaml: string): string =>
        yaml
            .replace("cards:\n  inner-line: dashed\n", "cards:\n  inner-line: dashed\n  corner: cut\n  texture: {picture: images/grain.svg}\n")
            .replace("name: Ledger", 'name: Ledger\nbuttons: {shape: pill}\ntabs: {shape: cut}\nshadows: sharp\npapers: {maps: "#eef0e4", documents: "#f3f0e2"}\nportraits: {shape: square, frame: double}\nstyle: style.css')
            .replace(
                "  page-texture: {picture: images/ruled.svg, fit: tile}",
                '  page-texture: {picture: images/ruled.svg, fit: tile}\n  head-picture: {picture: images/ruled.svg}\n  card-grain: "#d9d4c0"\n  shadow: "#2d5a3a"\n  portrait-frame: "#2d5a3a"',
            );
    const files = { "images/grain.svg": grain, "style.css": ".band h2 { letter-spacing: 0.1em; background: url(images/ruled.svg); }\n" };

    it("reads them, and writes each as custom properties of the layer theme alone", () => {
        const { theme, problems } = readTheme(themeLike(hooked, files));
        expect(problems).toEqual([]);
        expect(theme).toMatchObject({ buttonShape: "pill", tabShape: "cut", cardCorner: "cut", cardTexture: { picture: "images/grain.svg", fit: "tile" }, shadows: "sharp", style: "style.css" });
        expect(theme).toMatchObject({ papers: { maps: "#eef0e4", documents: "#f3f0e2" }, portraitShape: "square", portraitFrame: "double" });
        expect(theme?.modes.light).toMatchObject({ cardGrain: "#d9d4c0", shadow: "#2d5a3a", portraitFrame: "#2d5a3a", headPicture: { picture: "images/ruled.svg", fit: "cover" } });
        // What the dark mode left out: the grain in the cards' edge, the frame in the strong colour, the page's shadows' colour.
        expect(theme?.modes.dark).toMatchObject({ cardGrain: "#33402f", portraitFrame: "#9fd3a8" });
        expect(theme?.modes.dark.shadow).toBeUndefined();

        const css = themeCss(theme!, "/theme");
        const layer = css.slice(css.indexOf("@layer theme {"));
        expect(layer.split("\n").filter((line) => line.startsWith("        ")).every((line) => /^ {8}(--[a-z0-9-]+|color-scheme): [^;{}]+;$/.test(line))).toBe(true);

        for (
            const line of [
                "--button-radius: 999px;",
                "--button-corner: round;",
                "--tab-radius: 8px;",
                "--tab-corner: bevel;",
                "--tab-chosen: color-mix(in srgb, var(--accent) 16%, var(--paper));",
                "--card-corner: bevel;",
                "--doc-paper: #f3f0e2;",
                "--m-land: #eef0e4;",
                "--portrait-radius: 4px;",
                "--portrait-rim: linear-gradient(transparent, transparent);",
                '--head-picture: url("/theme/images/ruled.svg");',
                '--head-picture-shown: "";',
                '--card-texture-layer: linear-gradient(color-mix(in srgb, var(--panel) 70%, transparent), color-mix(in srgb, var(--panel) 70%, transparent)), url("/theme/images/grain.svg?ink=%23d9d4c0&texture") 0 0 / auto repeat;',
                "--lift: 1px 1px 0 color-mix(in srgb, #2d5a3a 30%, transparent);",
                "--portrait-frame: inset 0 0 0 1.5px #2d5a3a, inset 0 0 0 3px rgb(0 0 0 / 0.55), inset 0 0 0 4.5px #2d5a3a;",
            ]
        ) {
            expect(css, line).toContain(line);
        }

        // The style sheet is no part of the CSS the engine writes: the page adds it by itself.
        expect(css).not.toContain("letter-spacing");
    });

    it("writes none of them for a theme that gives none, which looks as it did", () => {
        const css = themeCss(readTheme(fakeTheme).theme!, "/theme");

        for (const token of ["--button-", "--tab-", "--card-corner", "--card-texture-layer", "--head-picture", "--lift", "--raise", "--overlay", "--doc-", "--m-land", "--map-", "--portrait-"]) {
            expect(css, token).not.toContain(token);
        }
    });

    it("writes each kind of shadow, and none at all as shadows that cast nothing", () => {
        const of = (kind: string): string => themeCss(readTheme(themeLike((yaml) => yaml.replace("name: Ledger", `name: Ledger\nshadows: ${kind}`))).theme!, "/theme");
        expect(of("none")).toContain("--overlay: 0 0 0 transparent;");
        expect(of("glow")).toContain("--raise: 0 0 16px -4px color-mix(in srgb, #2d5a3a 55%, transparent);");
        // Soft with no colour of its own is the page's own.
        expect(of("soft")).not.toContain("--lift");
    });

    it("refuses what would break the page's reading, each with what to fix", () => {
        const cases: [string, (yaml: string) => string, string, Record<string, string>?][] = [
            ["a shape it does not know", (yaml) => yaml.replace("name: Ledger", "name: Ledger\nbuttons: {shape: round}"), "buttons.shape: "],
            ["a texture that is no SVG", (yaml) => hooked(yaml).replace("images/grain.svg", "images/grain.png"), 'cards.texture.picture: "images/grain.png" must be a file .svg', { ...files, "images/grain.png": "png" }],
            [
                "a texture with colours of its own",
                hooked,
                "cards.texture.picture: images/grain.svg must draw in currentColor alone, which the page paints in card-grain; it paints #000",
                { ...files, "images/grain.svg": '<svg viewBox="0 0 4 4"><path d="M0 0h1v1H0Z" style="fill:#000"/></svg>' },
            ],
            [
                "a texture with a picture in it",
                hooked,
                "cards.texture.picture: images/grain.svg must draw with shapes alone; it has <image>",
                { ...files, "images/grain.svg": '<svg viewBox="0 0 4 4"><image href="photo.png"/></svg>' },
            ],
            ["a grain that muddies the cards' words", (yaml) => hooked(yaml).replace('card-grain: "#d9d4c0"', 'card-grain: "#1f2a1f"'), "light: card-grain #1f2a1f does not read: muted on grain", files],
            ["a chosen tab whose accent does not read on its tint", (yaml) => hooked(yaml).replace('accent: "#9fd3a8"', 'accent: "#5f9a6a"'), "dark: accent #5f9a6a does not read:", files],
            ["a documents' paper too dark for their ink", (yaml) => hooked(yaml).replace('documents: "#f3f0e2"', 'documents: "#6b6455"'), "papers.documents #6b6455 does not read: the documents' ink #2f261b on it is", files],
            ["a portrait frame that looks like a foe's ring", (yaml) => hooked(yaml).replace('portrait-frame: "#2d5a3a"', 'portrait-frame: "#a5321f"'), "light: portrait-frame #a5321f and low #a3331f are too alike", files],
            ["a style sheet that imports another", hooked, "style: style.css must not @import", { ...files, "style.css": '@import "other.css";\n.band { color: red; }' }],
            ["a style sheet that reaches the web", hooked, "style: url(https://example.com/a.png) in style.css: a theme never reaches the web", { ...files, "style.css": ".band { background: url(https://example.com/a.png); }" }],
            ["a style sheet that climbs out of its folder", hooked, 'style: url(../../system.yaml) in style.css: "../../system.yaml" must be a file of the theme\'s folder', {
                ...files,
                "style.css": ".band { background: url('../../system.yaml'); }",
            }],
            ["a style sheet's picture it does not have", hooked, 'style: url(images/none.png) in style.css: "images/none.png" is not in the theme\'s folder', { ...files, "style.css": '.band { background: url("images/none.png"); }' }],
            ["a style sheet's face, which goes in fonts with its licence", hooked, "style: url(face.woff2) in style.css: ", { ...files, "style.css": "@font-face { font-family: X; src: url(face.woff2); }", "face.woff2": "x" }],
            ["a style sheet that is no CSS", (yaml) => hooked(yaml).replace("style: style.css", "style: style.txt"), 'style: "style.txt" must be a file .css', { ...files, "style.txt": "" }],
            [
                "a style sheet that names the page's own files",
                hooked,
                "style: url(/images/ruled.svg) in style.css: an address from / is the page's, not the theme's folder; write it from the sheet, such as images/ruled.svg",
                { ...files, "style.css": ".band { background: url(/images/ruled.svg); }" },
            ],
            [
                "a style sheet with a picture written in it",
                hooked,
                "style: url(data:image/svg+xml,<svg/>) in style.css: the page blocks a data: address; put the picture in the theme's folder",
                { ...files, "style.css": '.band { background: url("data:image/svg+xml,<svg/>"); }' },
            ],
            [
                "a texture that changes its colour as it is drawn",
                hooked,
                "cards.texture.picture: images/grain.svg must draw with shapes alone; it has <set>, <animate>",
                { ...files, "images/grain.svg": '<svg viewBox="0 0 4 4"><path d="M0 0h1"><set attributeName="fill" to="#ff0000"/><animate attributeName="fill" values="red;blue"/></path></svg>' },
            ],
            [
                "a maps' paper on which the regions' names do not read",
                (yaml) => hooked(yaml).replace('maps: "#eef0e4"', 'maps: "#a4a4a4"'),
                "papers.maps #a4a4a4 does not read: the regions' names #5a3f4f on it is 3.73:1, the page needs 4.5:1, the rivers #3a6d96 on it is 2.21:1, the page needs 3:1, the party's trail",
                files,
            ],
        ];

        for (const [what, change, said, given] of cases) {
            const reading = readTheme(themeLike(change, given));
            expect(reading.theme, what).toBeUndefined();
            expect(reading.problems.some((problem) => problem.startsWith(said)), `${what}: ${reading.problems.join(" | ")}`).toBe(true);
        }
    });

    it("takes a style sheet's url() from its own folder, its comments left out", () => {
        const folder = themeLike((yaml) => hooked(yaml).replace("style: style.css", "style: css/look.css"), {
            ...files,
            "css/look.css": "/* url(images/none.png) */ .band { background: url(../images/ruled.svg) } .top { background: url( 'paper.svg' ) }",
            "css/paper.svg": "<svg/>",
        });
        expect(readTheme(folder).problems).toEqual([]);
        expect(themeFilesNamed(readFileSync(join(folder, "theme.yaml"), "utf8"), (name) => readFileSync(join(folder, name), "utf8"))).toEqual(
            expect.arrayContaining(["css/look.css", "images/ruled.svg", "css/paper.svg", "images/grain.svg"]),
        );
    });

    it("takes a style sheet named from ./ as the file it is, and its url() as the browser reads them", () => {
        const folder = themeLike((yaml) => hooked(yaml).replace("style: style.css", "style: ./css/look.css"), {
            ...files,
            "css/look.css": ".band { filter: url(#glow); background: url(my%20paper.svg) } .top { background: url(../images/ruled.svg) }",
            "css/my paper.svg": "<svg/>",
        });
        const reading = readTheme(folder);
        expect(reading.problems).toEqual([]);
        expect(reading.theme?.style).toBe("css/look.css");
        const named = themeFilesNamed(readFileSync(join(folder, "theme.yaml"), "utf8"), (name) => readFileSync(join(folder, name), "utf8"));
        expect(named).toEqual(expect.arrayContaining(["css/look.css", "css/my paper.svg", "images/ruled.svg"]));
        // What the sheet names from the page's root, or as no file, the install never takes from the theme's folder.
        const rooted = themeFilesNamed("style: css/look.css\n", () => ".a { background: url(/images/x.png) } .b { filter: url(#glow) } .c { background: url(data:image/png,x) }");
        expect(rooted).toEqual(["css/look.css"]);
    });

    it("draws the cards' texture in one colour, what it fills without saying how included", () => {
        expect(drawnTexture(grain, "#123456")).toContain('<path d="M0 0h1v1H0Z" fill="#123456"/>');
        expect(drawnTexture('<svg viewBox="0 0 4 4"><path d="M0 0h1"/></svg>', "#123456")).toBe('<svg fill="#123456" viewBox="0 0 4 4"><path d="M0 0h1"/></svg>');
        expect(drawnTexture('<svg fill="none" viewBox="0 0 4 4"><path d="M0 0h1" stroke="currentColor"/></svg>', "#123456")).toBe('<svg fill="none" viewBox="0 0 4 4"><path d="M0 0h1" stroke="#123456"/></svg>');
    });

    it("sets only the hooks of tokens.css, never the page's own, and gives again in each zone with the class retone those the zone works out anew", () => {
        // tokens.css in its two parts, the page's own and the hooks; and the hooks it works out again in a zone with the class retone.
        const tokens = readFileSync(fileURLToPath(new URL("../src/dashboard/style/tokens.css", import.meta.url)), "utf8");
        const split = tokens.indexOf("/* The hooks:");
        const names = (text: string): string[] => [...text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/(--[a-z0-9-]+)\s*:/g)].map((match) => match[1]);
        const [own, hooks] = [names(tokens.slice(0, split)), names(tokens.slice(split))];
        const zoned = [...tokens.slice(split).replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/:root,\s*\.retone\s*\{([^}]*)\}/g)].flatMap((match) => names(match[1]));
        expect(split).toBeGreaterThan(0);
        expect(own.filter((name) => hooks.includes(name))).toEqual([]);

        // A theme with every hook: those of the test above, the maps, the faces, slanted bars and marks, a variant of other lines.
        const rust = '\nvariants:\n  - name: Ledger green\n  - name: Rust\n    light: {rule: "#b9a58a", accent: "#6b4410", gold: "#6b4410"}\n';
        const { theme, problems } = readTheme(themeLike((yaml) => `${hooked(yaml)}${rust}`.replace('  title-glow: "#2d5a3a"', '  title-glow: "#2d5a3a"\n  maps: {paper: "#0a0f0b", ink: "#9fd3a8"}'), files));
        expect(problems).toEqual([]);
        expect(theme?.variants.map((variant) => variant.name)).toEqual(["Ledger green", "Rust"]);
        const robot = { "robot-body": "#2d5a3a", "robot-trim": "#2d5a3a", "robot-display": "#0f1410", "robot-face": "#9fd3a8", "robot-screen": "#2d5a3a", "robot-screen-shade": "#1f2a1f" };
        const light = { ...theme!.modes.light, bar: "#2d5a3a", barTexture: { picture: "images/ruled.svg", fit: "tile" as const }, maps: theme!.modes.dark.maps, robot };
        const full = { ...theme!, textFont: "Face", titleFont: "Face", storyFont: "Face", storySize: 1.1, titleCase: "capitals" as const, barShape: "slanted" as const, pipShape: "slanted" as const, modes: { ...theme!.modes, light } };
        const css = themeCss(full, "/theme");
        const layer = css.slice(css.indexOf("@layer theme {"), css.indexOf("@layer guarantees"));
        expect([...new Set(names(layer))].filter((name) => !hooks.includes(name))).toEqual([]);

        // Each block of the theme is followed, for its zones, by the zoned hooks it gives, and by nothing where it gives none.
        const blocks = [...layer.matchAll(/^ {4}(\S[^{\n]*) \{\n([^}]*)\n {4}\}/gm)].map((match) => ({ selector: match[1], names: names(match[2]) }));
        const roots = blocks.filter((block) => !block.selector.endsWith(" .retone"));
        expect(roots.map((block) => block.selector)).toContain(':root[data-theme="light"][data-theme-variant="rust"]');

        for (const block of roots) {
            expect(blocks.find((zone) => zone.selector === `${block.selector} .retone`)?.names ?? [], block.selector).toEqual(block.names.filter((name) => zoned.includes(name)));
        }

        expect(blocks.find((zone) => zone.selector === ':root[data-theme="light"] .retone')?.names).toEqual(expect.arrayContaining(["--cell", "--card-edge"]));
    });
});

// Three variants of the fake theme's colours: the theme as written, one of ambers that puts the dark page's glow out, and one whose dark text does not read.
const variants = [
    "variants:",
    "  - name: Ledger green",
    "  - name: Amber Night",
    '    light: {accent: "#6b4410", gold: "#6b4410"}',
    '    dark: {accent: "#e0b45c", gold: "#e0b45c", title-glow: none}',
    "  - name: Dim",
    '    dark: {ink: "#3a4038"}',
    "",
].join("\n");

describe("the inks of a theme's pictures", () => {
    const crest = '<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24"><path d="M2 2h20" stroke="currentColor"/><path d="M2 12h20" stroke="var(--ink-2)"/></svg>';
    // The fake theme with a head picture in both modes, the dark one's in two inks and its page's texture in one; its light page's as their files are.
    const inked = (more = ""): string =>
        themeLike(
            (yaml) =>
                `${
                    yaml
                        .replace("  page-texture: {picture: images/ruled.svg, fit: tile}", "  page-texture: {picture: images/ruled.svg, fit: tile}\n  head-picture: {picture: images/crest.svg}")
                        .replace(
                            '  title-glow: "#2d5a3a"',
                            '  title-glow: "#2d5a3a"\n  page-texture: {picture: images/ruled.svg}\n  page-ink: "#33402f"\n  head-picture: {picture: images/crest.svg}\n  head-ink: "#9fd3a8"\n  head-ink-2: "#e0b45c"',
                        )
                }${more}`,
            { "images/crest.svg": crest, "images/photo.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]) },
        );

    it("draws the page's texture in one ink of the mode and the head's picture in two, which a variant may change; as their files are without", () => {
        const { theme, problems } = readTheme(inked('variants:\n  - name: Ledger green\n  - name: Amber\n    dark: {page-ink: "#5a4a20", head-ink: "#e0b45c", head-ink-2: "#9fd3a8"}\n'));
        expect(problems).toEqual([]);
        expect(theme?.modes.dark).toMatchObject({ pageInk: "#33402f", headInk: "#9fd3a8", headInk2: "#e0b45c" });
        const css = themeCss(theme!, "/theme");
        const dark = css.slice(css.indexOf('    :root[data-theme="dark"] {'), css.indexOf("[data-theme-variant"));
        expect(dark).toContain('--page-texture: url("/theme/images/ruled.svg?ink=%2333402f");');
        expect(dark).toContain('--head-picture: url("/theme/images/crest.svg?ink=%239fd3a8&ink2=%23e0b45c");');
        // The light page gives no ink: its pictures as their files are.
        expect(css).toContain('--page-texture: url("/theme/images/ruled.svg");');
        expect(css).toContain('--head-picture: url("/theme/images/crest.svg");');
        // The variant writes the pictures again in its own inks, and nothing else of them.
        const amber = css.slice(css.indexOf('[data-theme="dark"][data-theme-variant="amber"]'));
        expect(amber).toContain('--page-texture: url("/theme/images/ruled.svg?ink=%235a4a20");');
        expect(amber).toContain('--head-picture: url("/theme/images/crest.svg?ink=%23e0b45c&ink2=%239fd3a8");');
        expect(amber.split("\n    }")[0]).not.toContain("--page-texture-size");
    });

    it("refuses an ink with no picture to draw, or one that is no SVG, in a mode and in a variant", () => {
        const plain = (change: (yaml: string) => string): string[] => readTheme(themeLike(change, { "images/photo.png": new Uint8Array([0x89, 0x50, 0x4e, 0x47]) })).problems;
        expect(plain((yaml) => yaml.replace('  title-glow: "#2d5a3a"', '  title-glow: "#2d5a3a"\n  head-ink: "#9fd3a8"'))).toEqual([
            "dark.head-ink: the mode gives no head-picture to draw in it; give its head-picture, or take head-ink away",
        ]);
        expect(plain((yaml) => yaml.replace('  title-glow: "#2d5a3a"', '  title-glow: "#2d5a3a"\n  bar-texture: {picture: images/photo.png}\n  bar-ink: "#9fd3a8"'))).toEqual([
            "dark.bar-ink: bar-texture's picture images/photo.png is no SVG; an ink colours an SVG that draws in currentColor",
        ]);
        expect(plain((yaml) => `${yaml}variants:\n  - name: Odd\n    dark: {page-ink: "#5a4a20"}\n`)).toEqual(["variants.0.dark.page-ink: the mode gives no page-texture to draw in it; give its page-texture, or take page-ink away"]);
    });
});

describe("the size of the story's letters", () => {
    it("is the theme's where it gives one, a share of the page's own that the chat, the scene's line and the book follow together", () => {
        const sized = (size: string): ReturnType<typeof readTheme> => readTheme(themeLike((yaml) => yaml.replace("name: Ledger", `name: Ledger\nstory-size: ${size}`)));
        expect(sized("1.15").theme?.storySize).toBe(1.15);
        expect(themeCss(sized("1.15").theme!, "/theme")).toContain("--story-scale: 1.15;");
        expect(themeCss(readTheme(fakeTheme).theme!, "/theme")).not.toContain("--story-scale");
        expect(sized("2").problems).toEqual(["story-size: the story's letters as a share of the page's own, from 0.85 to 1.4"]);
        const style = (file: string): string => readFileSync(fileURLToPath(new URL(`../src/dashboard/style/${file}`, import.meta.url)), "utf8");
        expect(style("tokens.css")).toContain("--story-scale: 1;");
        expect(style("pages/chat.css")).toContain("font-size: calc(1.0625rem * var(--story-scale));");
        expect(style("pages/scene.css")).toContain("font-size: calc(1.1rem * var(--story-scale));");
        expect(style("pages/journal.css")).toContain("font-size: calc(1.125rem * var(--story-scale));");
    });
});

describe("the maps' own colours (D-603)", () => {
    // The fake theme with a dark map of light lines on its dark page; its light page keeps the page's own maps.
    const darkMaps = (maps = 'paper: "#0a0f0b", ink: "#9fd3a8"'): (yaml: string) => string => (yaml) => yaml.replace('  title-glow: "#2d5a3a"', `  title-glow: "#2d5a3a"\n  maps: {${maps}}`);
    const block = (css: string, selector: string): string[] => css.slice(css.indexOf(`    ${selector} {\n`)).split("\n    }")[0].split("\n").slice(1).map((line) => line.trim());

    it("works every colour of the place's map and of the world's out of a mode's paper and ink, and of the few others it may give", () => {
        const { theme, problems } = readTheme(themeLike(darkMaps()));
        expect(problems).toEqual([]);
        const maps = theme?.modes.dark.maps ?? {};
        // On a dark paper the floor is a little toward the ink, the land the paper; what stands on the map between ink and floor; a veil is the paper, the darker.
        expect(maps).toMatchObject({ "map-paper": "#0a0f0b", "map-ink": "#9fd3a8", "m-ink": "#9fd3a8", "m-land": "#0a0f0b", "map-halo": "#0a0f0b", "map-veil": "#0a0f0b", "map-way": "#9fd3a8" });
        expect(contrast(maps["map-floor"], "#ffffff")).toBeLessThan(contrast("#0a0f0b", "#ffffff"));
        expect(Object.values(maps).every((value) => /^#[0-9a-f]{6}$/.test(value))).toBe(true);
        // Each biome keeps a breath of its hue on the land, apart from the others.
        expect(new Set(["forest", "swamp", "moor", "hills", "mountains", "plains", "desert", "snow", "water"].map((biome) => maps[`bio-${biome}`])).size).toBe(9);
        expect(theme?.modes.light.maps).toBeUndefined();
        // A mode writes them among its values, and a theme without maps writes none.
        const css = themeCss(theme!, "/theme");
        expect(block(css, ':root[data-theme="dark"]')).toEqual(expect.arrayContaining(["--map-paper: #0a0f0b;", "--map-ink: #9fd3a8;", "--m-land: #0a0f0b;", `--bio-forest: ${maps["bio-forest"]};`]));
        expect(block(css, ':root[data-theme="light"]').filter((line) => /^--(map|m|bio)-/.test(line))).toEqual([]);
        expect(themeCss(readTheme(fakeTheme).theme!, "/theme")).not.toMatch(/--(map|bio)-/);
        // What it gives is taken as given: a floor, the things, the water, the land, the roads.
        const given = readTheme(themeLike(darkMaps('paper: "#0a0f0b", ink: "#9fd3a8", floor: "#141c15", things: "#4a6a50", water: "#1d4a66", land: "#0d140e", roads: "#e0b45c"'))).theme?.modes.dark.maps ?? {};
        expect(given).toMatchObject({ "map-floor": "#141c15", "map-wood": "#4a6a50", "map-water": "#1d4a66", "m-land": "#0d140e", "map-halo": "#0d140e", "map-way": "#e0b45c" });
    });

    it("marks a foe, a choice and the party's trail in the mode's colour where it reads on the map, else in the page's own", () => {
        // A light map on the dark page: the dark page's light red would not show on it.
        const light = readTheme(themeLike(darkMaps('paper: "#f1e6cc", ink: "#3f2f1f"'))).theme?.modes.dark.maps ?? {};
        expect(light).toMatchObject({ "map-foe-ring": "#b8321f", "map-trail": "#b8321f", "map-gold-edge": "#8a5a00", "map-veil": "#3f2f1f" });
        expect(contrast(light["map-on-foe"], light["map-foe"])).toBeGreaterThanOrEqual(4.5);
        const dark = readTheme(themeLike(darkMaps())).theme?.modes.dark.maps ?? {};
        expect(dark).toMatchObject({ "map-foe-ring": "#ff9a80", "map-trail": "#ff9a80" });
        expect(contrast(dark["map-on-foe"], dark["map-foe"])).toBeGreaterThanOrEqual(4.5);
    });

    it("keeps a dark map readable: the edge of a move in the accent, the walls' hatching quieter, the fog and the biomes fainter; a light map as it was", () => {
        const dark = readTheme(themeLike(darkMaps())).theme?.modes.dark.maps ?? {};
        // The floor is barely off the paper, so a veil of the paper hardly dims it: the move's edge reads on the floor instead.
        expect(dark["map-reach-edge"]).toBe(dark["map-accent"]);
        expect(contrast(dark["map-reach-edge"], dark["map-floor"])).toBeGreaterThanOrEqual(3);
        // The hatching at 55% of the ink, a biome at 15% of its hue, into the paper; the fog the land a little lit, never of a warm ink.
        expect(dark).toMatchObject({ "map-hatch": "#5c7b61", "map-fog": "#1e221f", "bio-hills": "#2b2d23" });
        const light = readTheme(themeLike(darkMaps('paper: "#f1e6cc", ink: "#3f2f1f"'))).theme?.modes.dark.maps ?? {};
        expect(Object.keys(light).filter((name) => ["map-reach-edge", "map-hatch"].includes(name))).toEqual([]);
        expect(light).toMatchObject({ "map-fog": "#d6cbb2", "bio-hills": "#ede2c1" });
    });

    it("measures the maps as the modes are: the ink on the paper, the floor and the land, a thing's mark on it, a river on the land", () => {
        const problems = (maps: string): string[] => readTheme(themeLike(darkMaps(maps))).problems;
        expect(problems('paper: "#0a0f0b", ink: "#2a3a2c"')[0]).toMatch(
            /^dark: maps\.ink #2a3a2c does not read: on maps\.paper #0a0f0b is \d\.\d\d:1, on maps\.floor #[0-9a-f]{6} is \d\.\d\d:1, on maps\.land #0a0f0b is \d\.\d\d:1, .*the page needs 4\.5:1; #[0-9a-f]{6} would do$/,
        );
        expect(problems('paper: "#0a0f0b", ink: "#9fd3a8", land: "#8fbf98"').join(" ")).toContain("dark: maps.ink #9fd3a8 does not read: on maps.land #8fbf98 is");
        expect(problems('paper: "#0a0f0b", ink: "#9fd3a8", water: "#9fd3a8", land: "#93c79c"').join(" ")).toContain("dark: maps.water #9fd3a8 does not read: map-river on maps.land");
        expect(problems('paper: "#0a0f0b", ink: "#9fd3a8", things: "#9fd3a8", floor: "#a5d9ae"').join(" ")).toContain("maps.things #9fd3a8 does not read: maps.ink on map-stone");
        // The paper and the ink are what a map is made of: a mode's maps without one are no maps.
        expect(problems('paper: "#0a0f0b"')).toEqual(["dark.maps.ink: missing"]);
        expect(problems('paper: "#0a0f0b", ink: "#9fd3a8", grid: "#ffffff"')).toEqual(['dark.maps: unknown key "grid"; see what a theme gives in the game systems\' guide']);
        // The one paper of both modes still stands, for a theme that gives it.
        expect(readTheme(themeLike((yaml) => yaml.replace("name: Ledger", 'name: Ledger\npapers: {maps: "#eef0e4"}'))).problems).toEqual([]);
    });

    it("lets a variant give its maps colours over the mode's, one by one, checked with it; and asks the paper and the ink where the mode gives none", () => {
        const amber = 'variants:\n  - name: Ledger green\n  - name: Amber\n    dark: {maps: {ink: "#e0b45c"}}\n  - name: Murk\n    dark: {maps: {ink: "#2a3a2c"}}\n';
        const reading = readTheme(themeLike((yaml) => `${darkMaps()(yaml)}${amber}`));
        expect(reading.problems).toEqual([]);
        expect(reading.theme?.variants.map((variant) => variant.id)).toEqual(["ledger-green", "amber"]);
        expect(reading.theme?.variants[1].modes.dark.maps).toMatchObject({ "map-paper": "#0a0f0b", "map-ink": "#e0b45c", "m-ink": "#e0b45c" });
        expect(reading.variantProblems[0]).toMatch(/^variants\.Murk: dark: maps\.ink #2a3a2c does not read: on maps\.paper #0a0f0b is/);
        const css = themeCss(reading.theme!, "/theme");
        const own = block(css, ':root[data-theme="dark"][data-theme-variant="amber"]');
        expect(own).toEqual(expect.arrayContaining(["--map-ink: #e0b45c;", "--m-ink: #e0b45c;"]));
        expect(own.some((line) => line.startsWith("--map-paper:") || line.startsWith("--accent:"))).toBe(false);
        // Where a mode gives its maps nothing, a variant's are whole or none.
        const light = 'variants:\n  - name: Sepia\n    light: {maps: {floor: "#ffffff"}}\n';
        expect(readTheme(themeLike((yaml) => `${yaml}${light}`)).problems).toEqual(["variants.0.light.maps: give paper and ink, which everything else on a map is made of: light gives its maps none to change"]);
        const whole = 'variants:\n  - name: Sepia\n    light: {maps: {paper: "#efe2c2", ink: "#3f2f1f"}}\n';
        expect(readTheme(themeLike((yaml) => `${yaml}${whole}`)).theme?.variants[0].modes.light.maps?.["map-paper"]).toBe("#efe2c2");
    });

    it("has the page's maps read every colour it writes, and write every colour they read, each with the page's own as its default", () => {
        const style = (file: string): string => readFileSync(fileURLToPath(new URL(`../src/dashboard/style/${file}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");
        const sheets = ["tokens.css", "pages/place-map.css", "pages/world.css"].map(style).join("\n");
        const written = Object.keys(readTheme(themeLike(darkMaps())).theme?.modes.dark.maps ?? {});
        expect(written.length).toBeGreaterThan(60);
        // A root token of the page, as --m-land, is set; a map's own, as --map-pit, is read with the page's colour after it.
        expect(written.filter((name) => !sheets.includes(`var(--${name}, `) && !new RegExp(`\\n {8}--${name}: `).test(sheets))).toEqual([]);
        // The map's width is a length, not a colour.
        const read = [...new Set([...sheets.matchAll(/var\(--(map-[a-z0-9-]+)/g)].map((match) => match[1]))].filter((name) => name !== "map-width");
        expect(read.filter((name) => !written.includes(name))).toEqual([]);
        // No colour of the place's ground, of what stands on it or of the world's edges is written without a name a theme reaches.
        const fixed = ["pages/place-map.css", "pages/world.css"].flatMap((file) =>
            [...style(file).matchAll(/\n {4}(\.(?:lm-(?:look|ground|pit|glass|tuft|paving|cobble|meadow|rockfloor|rut|roof|awning|wall-under|shade|hostile|out)|region-edge|tuft|river|passage|hex)[^\n{]*) \{\n([^}]*)\}/g)]
                .filter((rule) => /(fill|stroke|stop-color): (#|rgb)/.test(rule[2]))
                .map((rule) => `${file}: ${rule[1]}`)
        );
        expect(fixed).toEqual([]);
    });
});

describe("the shape of the counters (D-602)", () => {
    const shaped = (bars: string, pips: string): string => themeCss(readTheme(themeLike((yaml) => yaml.replace("name: Ledger", `name: Ledger\nbars: {shape: ${bars}}\npips: {shape: ${pips}}`))).theme!, "/theme");
    const common = (css: string): string[] => css.split("    :root {\n")[1].split("\n    }")[0].split("\n").map((line) => line.trim()).filter((line) => /^--(bar|pip)-/.test(line));

    it("reads the shape of the bars and of the marks, and writes each as custom properties of the layer theme, the same in both modes and in every variant", () => {
        const folder = themeLike((yaml) => `${yaml.replace("name: Ledger", "name: Ledger\nbars: {shape: slanted}\npips: {shape: square}")}${variants}`);
        const { theme, problems } = readTheme(folder);
        expect(problems).toEqual([]);
        expect(theme).toMatchObject({ barShape: "slanted", pipShape: "square" });
        const css = themeCss(theme!, "/theme");
        expect(common(css)).toEqual(["--bar-radius: 0;", "--bar-skew: skewX(-25deg);", "--bar-skew-rtl: skewX(25deg);", "--pip-radius: 0;", "--pip-bad-radius: 50%;"]);
        // A shape is no colour: no mode and no variant writes it again.
        expect(css.match(/--(bar|pip)-(radius|skew|bad-radius|skew-rtl):/g)).toHaveLength(5);
    });

    it("leans the marks too when asked, the other way right to left, and writes nothing for the page's own shapes", () => {
        expect(common(shaped("square", "slanted"))).toEqual([
            "--bar-radius: 0;",
            "--pip-radius: 0;",
            "--pip-bad-radius: 50%;",
            "--pip-skew: skewX(-12deg);",
            "--pip-skew-rtl: skewX(12deg);",
            "--pip-width: 10px;",
            "--pip-height: 14px;",
            "--pip-gap: 4px;",
        ]);
        expect(common(shaped("rounded", "round"))).toEqual([]);
        expect(common(themeCss(readTheme(fakeTheme).theme!, "/theme"))).toEqual([]);
        expect(readTheme(themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\nbars: {shape: pill}"))).problems.join(" ")).toContain("bars.shape: ");
        // A variant gives colours alone: never a shape.
        expect(readTheme(themeLike((yaml) => `${yaml}variants:\n  - name: Leaning\n    bars: {shape: slanted}\n`)).problems).toEqual(['variants.0: unknown key "bars"; see what a theme gives in the game systems\' guide']);
    });

    it("gives the counters of the sheet a colour of their own where a mode names one, measured on the card, which a variant may change; the turns and the party's strip keep the allies'", () => {
        const withBar = (bar: string, more = ""): (yaml: string) => string => (yaml) => `${yaml.replace('  title-glow: "#2d5a3a"', `  title-glow: "#2d5a3a"\n  bar: "${bar}"`)}${more}`;
        const { theme, problems } = readTheme(themeLike(withBar("#e0b45c", 'variants:\n  - name: Ledger green\n  - name: Rust\n    dark: {bar: "#c8643c"}\n')));
        expect(problems).toEqual([]);
        expect([theme?.modes.dark.bar, theme?.modes.light.bar, theme?.variants[1].modes.dark.bar]).toEqual(["#e0b45c", undefined, "#c8643c"]);
        const css = themeCss(theme!, "/theme");
        expect(css).toContain("--bar-fill: #e0b45c;");
        expect(css.slice(css.indexOf('[data-theme-variant="rust"]'))).toContain("--bar-fill: #c8643c;");
        expect(css.slice(css.indexOf(':root[data-theme="light"]'), css.indexOf(':root[data-theme="dark"]'))).not.toContain("--bar-fill");
        // One that does not show on the card is said, with the nearest that does.
        expect(readTheme(themeLike(withBar("#1c241d"))).problems[0]).toMatch(/^dark: bar #1c241d does not read: on panel #18201a is 1\.\d\d:1, the page needs 3:1; #[0-9a-f]{6} would do$/);
        const style = (file: string): string => readFileSync(fileURLToPath(new URL(`../src/dashboard/style/${file}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");
        expect(style("parts/strips.css")).toContain(".member .bar:not(.low, .progress) .fill {\n        background: var(--ally);");
        expect(style("pages/scene.css")).toContain(".turn-main .bar:not(.low, .progress) .fill {\n        background: var(--ally);");
    });

    it("has in the page's style sheet every bar and every row of marks read them, with the page's own shape as their default", () => {
        const style = (file: string): string => readFileSync(fileURLToPath(new URL(`../src/dashboard/style/${file}`, import.meta.url)), "utf8").replace(/\r\n/g, "\n");
        const values = style("parts/values.css");
        expect(values).toMatch(/\n {4}\.bar,\n {4}\.track \{\n[^}]*border-radius: var\(--bar-radius, var\(--radius-xs\)\);\n[^}]*transform: var\(--bar-skew\);\n {4}\}/);
        expect(values).toContain(":is(.bar, .track):dir(rtl) {\n        transform: var(--bar-skew-rtl);");
        expect(values).toMatch(/\n {4}\.pips \{\n[^}]*transform: var\(--pip-skew\);\n {4}\}/);
        expect(values).toContain(".pips:dir(rtl) {\n        transform: var(--pip-skew-rtl);");
        expect(values).toContain("border-radius: var(--pip-radius, 50%);");
        // A slanted mark is taller than wide, with more room between two; a bar's fill and a mark take the theme's colour for its counters where it gives one.
        expect(values).toContain("width: var(--pip-width);\n        height: var(--pip-height);");
        expect(values).toContain("gap: var(--pip-gap);");
        expect(values).toContain("background: var(--bar-fill, var(--ally));");
        expect(values).toContain("--count: var(--bar-fill, var(--accent));");
        expect(values).toContain("border-radius: var(--pip-bad-radius);");

        // The page's own shape, where a theme gives none: in tokens.css, once.
        for (const hook of ["--bar-skew: none;", "--bar-skew-rtl: none;", "--pip-skew: none;", "--pip-skew-rtl: none;", "--pip-width: 11px;", "--pip-height: 11px;", "--pip-gap: 3px;", "--pip-bad-radius: 18%;"]) {
            expect(style("tokens.css")).toContain(hook);
        }

        // The bad marks never lean, after the rule that leans the others, so that it wins right to left too.
        expect(values.indexOf(".pips.bad {\n        --mark: var(--low);\n        transform: none;")).toBeGreaterThan(values.indexOf(".pips:dir(rtl) {"));
        // No bar or mark of the page keeps a corner of its own, which a theme's shape would not reach; what is drawn on a mark, its cross and its ring, is not it.
        const own = ["parts/values.css", "parts/strips.css", "pages/scene.css", "pages/sheet.css", "parts/widgets.css", "parts/asked.css"].flatMap((file) =>
            [...style(file).matchAll(/\n {4,8}([^\n{}]*(?:\.bar|\.track|\.pip)\b[^\n{}]*) \{\n([^}]*)\}/g)]
                .filter((rule) => !rule[1].includes("::") && /border-radius: (?!var\(--(bar|pip))/.test(rule[2]))
                .map((rule) => `${file}: ${rule[1]}`)
        );
        expect(own).toEqual([]);
        expect(style("parts/notices.css")).toMatch(/\.notice \.bar \{\n[^}]*transform: none;/);
    });
});

describe("the variants of a theme's colours (D-601)", () => {
    it("reads each as the theme with its colours over each mode's, the others derived anew, the first the one shown; a name alone is the theme as written", () => {
        const { theme, problems } = readTheme(themeLike((yaml) => `${yaml}${variants}`));
        expect(problems).toEqual([]);
        expect(theme?.variants.map(({ id, name }) => [id, name])).toEqual([["ledger-green", "Ledger green"], ["amber-night", "Amber Night"]]);
        const [written, amber] = theme?.variants ?? [];
        expect(written.modes).toEqual(theme?.modes);
        // What the mode left out follows the variant's gold; what the variant leaves alone, and each picture, stays the mode's.
        expect(amber.modes.dark.colours).toMatchObject({ accent: "#e0b45c", gold: "#e0b45c", "gold-ink": "#e0b45c", dice: "#e0b45c", paper: "#0f1410" });
        expect(amber.modes.dark.portraitFrame).toBe("#e0b45c");
        expect(amber.modes.dark.titleGlow).toBeUndefined();
        expect(amber.modes.light).toMatchObject({ barEdge: "#2d5a3a", pageTexture: { picture: "images/ruled.svg", fit: "tile" } });
        expect(readTheme(fakeTheme).theme?.variants).toEqual([]);
    });

    it("leaves out a variant that does not read, and says why by its name, while the theme and its other variants stay", () => {
        const reading = readTheme(themeLike((yaml) => `${yaml}${variants}`));
        expect(reading.theme?.variants.map((variant) => variant.id)).not.toContain("dim");
        expect(reading.variantProblems.every((problem) => problem.startsWith("variants.Dim: dark: "))).toBe(true);
        expect(reading.variantProblems[0]).toMatch(/^variants\.Dim: dark: ink #3a4038 does not read: on paper #0f1410 is \d\.\d\d:1, .*the page needs 4\.5:1; #[0-9a-f]{6} would do$/);
        // A theme that does not pass says its own problems alone.
        const wrong = readTheme(themeLike((yaml) => `${yaml.replace('muted: "#a9b3a0"', 'muted: "#4a5245"')}${variants}`));
        expect(wrong.theme).toBeUndefined();
        expect(wrong.variantProblems).toEqual([]);
    });

    it("refuses the theme for a variant that gives more than colours, has no name, or the name of another", () => {
        const withVariants = (lines: string[]): string[] => readTheme(themeLike((yaml) => `${yaml}variants:\n${lines.join("\n")}\n`)).problems;
        expect(withVariants(["  - name: Paper", "    light: {page-texture: {picture: images/ruled.svg}}"])).toEqual([
            'variants.0.light: unknown key "page-texture"; a variant gives colours of the mode alone, never a picture, a face or a shape',
        ]);
        expect(withVariants(["  - name: Round", "    corners: 8"])).toEqual(['variants.0: unknown key "corners"; see what a theme gives in the game systems\' guide']);
        expect(withVariants(['  - dark: {ink: "#ffffff"}'])).toEqual(["variants.0.name: missing"]);
        expect(withVariants(['  - {name: Red, dark: {accent: "red"}}'])).toEqual(["variants.0.dark.accent: write it as #rrggbb"]);
        expect(withVariants(["  - name: Amber Night", "  - name: amber  night"])).toEqual(['variants: "amber  night" reads as the same name as "Amber Night"; give each variant a name of its own']);
        // A name without Latin letters has an id all the same, a print of it.
        expect(readTheme(themeLike((yaml) => `${yaml}variants:\n  - name: 琥珀\n`)).theme?.variants[0].id).toMatch(/^variant-[0-9a-f]{8}$/);
    });

    it("writes each where the page's root names it, in the layer theme: what it changes of its mode alone, a glow it puts out back to the page's, and its guarantees", () => {
        const { theme } = readTheme(themeLike((yaml) => `${yaml}${variants}`));
        const css = themeCss(theme!, "/theme");
        const [layer, guarded] = css.split("@layer theme {")[1].split("@layer guarantees {");
        const selectors = (text: string): string[] => (text.match(/^ {4}\S.*\{$/gm) ?? []).map((line) => line.trim().replace(/ \{$/, ""));
        const amber = (mode: string): string => `:root[data-theme="${mode}"][data-theme-variant="amber-night"]`;
        // The theme as written writes nothing of its own.
        expect(selectors(layer)).toEqual([...[":root", ':root[data-theme="light"]', ':root[data-theme="dark"]'].flatMap((selector) => [selector, `${selector} .retone`]), amber("light"), amber("dark")]);
        expect(selectors(guarded)).toEqual([...["light", "dark"].map((mode) => `:root[data-theme="${mode}"], :root[data-theme="${mode}"] *`), ...["light", "dark"].map((mode) => `${amber(mode)}, ${amber(mode)} *`)]);
        const block = (text: string, selector: string): string[] => text.slice(text.indexOf(`    ${selector} {\n`)).split("\n    }")[0].split("\n").slice(1).map((line) => line.trim());
        const dark = block(layer, amber("dark"));
        expect(dark).toEqual(expect.arrayContaining(["--accent: #e0b45c;", "--gold: #e0b45c;", "--gold-ink: #e0b45c;", "--dice-body: #e0b45c;", "--title-glow: revert-layer;"]));
        expect(dark.some((line) => line.startsWith("--paper:") || line.startsWith("--card-ornament:"))).toBe(false);
        expect(block(guarded, `${amber("dark")}, ${amber("dark")} *`)).toEqual(["--guard-accent: #e0b45c !important;", "--guard-gold: #e0b45c !important;"]);
        expect(layer.split("\n").filter((line) => line.startsWith("        ")).every((line) => /^ {8}(--[a-z0-9-]+|color-scheme): [^;{}]+;$/.test(line))).toBe(true);
        // Without variants, a theme's CSS names none.
        expect(themeCss(readTheme(fakeTheme).theme!, "/theme")).not.toContain("data-theme-variant");
    });
});

describe("a new theme's template", () => {
    /** The template's files written in a new folder; the folder. */
    function made(name: string): string
    {
        const folder = join(makeTempFolder(), "made");

        for (const [path, text] of themeTemplate(name, "0.24.1")) {
            mkdirSync(join(folder, path, ".."), { recursive: true });
            writeFileSync(join(folder, path), text);
        }

        return folder;
    }

    it("passes every check in both modes, its version and this engine's major and minor set", () => {
        const reading = readTheme(made("Old Parchment"));
        expect(reading.problems).toEqual([]);
        expect(reading.theme).toMatchObject({ name: "Old Parchment", version: "0.1.0" });
        expect(readFileSync(join(made("x"), "theme.yaml"), "utf8")).toContain('engine: "0.24"');
        // A name YAML would read as something else stays a name.
        expect(readTheme(made("yes: 1 # no")).theme?.name).toBe("yes: 1 # no");
    });

    it("shows variants of its colours in a comment, which pass every check once the # is off", () => {
        const folder = made("Old Parchment");
        const yaml = readFileSync(join(folder, "theme.yaml"), "utf8");
        const example = yaml.slice(yaml.indexOf("\n# variants:"));
        expect(example.split("\n").filter((line) => line !== "").every((line) => line.startsWith("# "))).toBe(true);
        writeFileSync(join(folder, "theme.yaml"), `${yaml.slice(0, yaml.indexOf("\n# variants:"))}${example.replace(/^# /gm, "")}`);
        const reading = readTheme(folder);
        expect([reading.problems, reading.variantProblems]).toEqual([[], []]);
        expect(reading.theme?.variants.map((variant) => variant.name)).toEqual(["As written", "Sea"]);
        expect(reading.theme?.variants[1].modes.dark.colours.accent).not.toBe(reading.theme?.modes.dark.colours.accent);
    });

    it("shows every key a theme may give, set or in a comment, each mode's in its own block", () => {
        const yaml = themeTemplate("Ledger", "0.24.1").find(([path]) => path === "theme.yaml")?.[1] ?? "";
        const [top, modes, variants] = [yaml.slice(0, yaml.indexOf("\nlight:")), yaml.slice(yaml.indexOf("\nlight:"), yaml.indexOf("\n# variants:")), yaml.slice(yaml.indexOf("\n# variants:"))];
        const blocks = { light: modes.slice(0, modes.indexOf("\ndark:")), dark: modes.slice(modes.indexOf("\ndark:")) };
        const shown = (text: string, key: string): boolean => new RegExp(`(^|[\\s{,#-])${key}:`, "m").test(text);
        const missing = themeKeys().filter((path) => {
            const [first, ...rest] = path.split(".");
            const last = path.split(".").at(-1) ?? path;

            // A variant's own keys in its block, after the modes; the colours it gives, each where its mode shows it.
            if (first === "variants") {
                return rest.length < 2 ? !shown(variants, last) : !shown(blocks[rest[0] === "dark" ? "dark" : "light"], last);
            }

            const block = first === "light" || first === "dark" ? blocks[first] : top;
            return rest.length === 0 && (first === "light" || first === "dark") ? !shown(modes, first) : !shown(block, last);
        });
        expect(themeKeys()).toEqual(expect.arrayContaining(["cards.texture.fit", "light.portrait-frame", "dark.paper", "fonts.license"]));
        expect(missing).toEqual([]);
        expect(themeTemplate("Ledger", "0.24.1").map(([path]) => path)).toEqual(["theme.yaml", "style.css", "README.md"]);
    });

    it("gives a print of a folder's files that changes when one is written or added, and nothing for no folder", () => {
        const folder = made("Print");
        const before = folderPrint([folder]);
        expect(folderPrint([folder])).toBe(before);
        writeFileSync(join(folder, "added.svg"), "<svg/>");
        expect(folderPrint([folder])).not.toBe(before);
        expect(folderPrint([])).toBe("");
    });
});

describe("the icons a theme draws anew", () => {
    it("are icons the page has, by its own names", () => {
        const page = readFileSync(fileURLToPath(new URL("../src/dashboard/parts/icons.tsx", import.meta.url)), "utf8");
        const paths = page.slice(page.indexOf("const iconPaths"));
        const names = [...paths.slice(0, paths.indexOf("\n};")).matchAll(/^ {4}([a-zA-Z]+):/gm)].map((match) => match[1]);
        expect(names.length).toBeGreaterThan(10);
        expect(themeIconNames.filter((name) => !names.includes(name))).toEqual([]);
    });
});

describe("a theme's preview (D-640)", () => {
    // The smallest PNG, a pixel.
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b2b1d60000000049454e44ae426082", "hex");

    it("is not required: a theme without one passes; a file alone is the picture of both modes, and one may be given for each", () => {
        expect(readTheme(fakeTheme).theme?.preview).toBeUndefined();
        const both = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\npreview:\n  dark: ./images/dark.png\n  light: images/light.png"), { "images/dark.png": png, "images/light.png": png }));
        expect(both.problems).toEqual([]);
        expect(both.theme?.preview).toEqual({ dark: "images/dark.png", light: "images/light.png" });
        const light = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\npreview: { light: light.png }"), { "light.png": png }));
        expect(light.theme?.preview).toEqual({ light: "light.png" });
        const alone = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\npreview: ./images/preview.png"), { "images/preview.png": png }));
        expect(alone.problems).toEqual([]);
        expect(alone.theme?.preview).toEqual({ light: "images/preview.png", dark: "images/preview.png" });
        expect(themeFilesNamed("name: Ledger\npreview: images/preview.png\n")).toEqual(["images/preview.png"]);
        expect(themeFilesNamed("name: Ledger\npreview: { dark: dark.png, light: light.png }\n")).toEqual(["light.png", "dark.png"]);
    });

    it("refuses one that is missing, too heavy, no picture a page shows, or a picture of another kind than its name says, saying what to give", () => {
        const problems = (file: string, bytes?: Uint8Array | string): string[] => readTheme(themeLike((yaml) => yaml.replace("name: Ledger", `name: Ledger\npreview: ${file}`), bytes === undefined ? {} : { [file]: bytes })).problems;
        const help = "give a picture of the dashboard in this theme, PNG, JPEG or WebP, up to 1 MB, 1280×800 best, or take it away";
        expect(problems("preview.png")[0]).toMatch(/^preview: "preview\.png" is not in the theme's folder .*; give a picture of the dashboard/);
        expect(problems("preview.png", Buffer.concat([png, Buffer.alloc(1_000_001)]))[0]).toBe(`preview: "preview.png" weighs 1000 KB; a theme's file weighs at most 1000 KB; ${help}`);
        expect(problems("preview.svg", "<svg/>")).toEqual([`preview: "preview.svg" must be a file .png, .webp, .jpg, .jpeg; ${help}`]);
        expect(problems("preview.png", "<svg/>")).toEqual([`preview: "preview.png" is no PNG, JPEG or WebP picture, whatever its name says; ${help}`]);
    });

    it("checks the picture of each mode, and refuses a preview that gives none", () => {
        const light = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\npreview: { dark: dark.png, light: light.png }"), { "dark.png": png, "light.png": "<svg/>" }));
        expect(light.problems).toEqual([
            'preview.light: "light.png" is no PNG, JPEG or WebP picture, whatever its name says; give a picture of the dashboard in this theme, PNG, JPEG or WebP, up to 1 MB, 1280×800 best, or take it away',
        ]);
        const none = readTheme(themeLike((yaml) => yaml.replace("name: Ledger", "name: Ledger\npreview: {}")));
        expect(none.problems.join("\n")).toContain("give the picture of one mode at least, as preview: { dark: preview-dark.png, light: preview-light.png }");
        expect(none.theme).toBeUndefined();
    });
});

describe("the themes on the dashboard of a campaign (D-639, D-640)", () => {
    let folder: string;
    let context: Context;
    const png = Buffer.from("89504e470d0a1a0a0000000d49484452000000010000000108060000001f15c4890000000d4944415478da63f8cfc0f01f0005000201a5b2b1d60000000049454e44ae426082", "hex");

    beforeEach(() => {
        folder = makeTempFolder();
        context = { ...testContext(folder), unpacked: join(makeTempFolder(), "unpacked") };
    });

    /** A campaign of the fake system, which names this theme, if any, as its default. */
    async function campaign(theme?: string): Promise<void>
    {
        const systems = makeTempFolder();
        cpSync(fake, join(systems, "fake"), { recursive: true });

        if (theme !== undefined) {
            const yaml = join(systems, "fake", "system.yaml");
            writeFileSync(yaml, readFileSync(yaml, "utf8").replace("language: en\n", `language: en\ntheme: ${theme}\n`));
        }

        context = { ...context, systemFolders: [systems, ...context.systemFolders] };
        const made = await runCommandLine(["init", "--name", "Ledger", "--language", "en", "--system", "fake", "--difficulty", "normal", "--lethality", "dice"], context);
        expect(made.exitCode, made.output).toBe(0);
        inPlay(folder);
    }

    /** The Ledger theme, with a preview and these variants, installed from its repository on GitHub, as package install takes a link. */
    async function installed(link: string, more = ""): Promise<void>
    {
        const theme = themeLike((yaml) => `${yaml.replace("name: Ledger", "name: Ledger\npreview: preview.png")}${more}`, { "preview.png": png });
        const files = ["theme.yaml", "preview.png", "icons/party.svg", "images/corner.svg", "images/ruled.svg"];
        const zip = zipSync(Object.fromEntries(files.map((path) => [`ledger-main/${path}`, readFileSync(join(theme, path))])));
        const added = await runCommandLine(["package", "install", link], { ...context, download: () => Promise.resolve(zip) });
        expect(added.exitCode, added.output).toBe(0);
    }

    async function served(call: (get: (path: string) => Promise<{ status: number; body: string; type: string; policy: string; }>) => Promise<void>): Promise<void>
    {
        const session = new SessionStore({ systemFolders: context.systemFolders, watchFolder: () => ({ close: () => undefined }) });
        const dashboard = await startDashboard({ ...context, files: session }, session, { ports: [0], page: folder });

        if (dashboard === undefined) {
            throw new Error("The dashboard did not start.");
        }

        const port = Number(new URL(dashboard.url).port);
        const get = (path: string) =>
            new Promise<{ status: number; body: string; type: string; policy: string; }>((done, fail) => {
                request({ host: "127.0.0.1", port, path }, (response) => {
                    let text = "";
                    response.setEncoding("utf8");
                    response.on("data", (chunk: string) => (text += chunk));
                    response.on("end", () => done({ status: response.statusCode ?? 0, body: text, type: String(response.headers["content-type"]), policy: String(response.headers["content-security-policy"]) }));
                }).on("error", fail).end();
            });

        try {
            await call(get);
        } finally {
            await dashboard.close();
            session.close();
        }
    }

    it("gives the themes installed, each with a sample's colours and its preview, the system's default among them, and Lantern's preview", async () => {
        await campaign("https://github.com/ada/ledger");
        await installed("https://github.com/ada/ledger", variants);
        await served(async (get) => {
            const given = JSON.parse((await get("/api/theme")).body) as { themes: { css: string; variants: { id: string; }[]; }[]; };
            expect(given).toMatchObject({
                system: "fake",
                default: "ledger",
                lantern: { preview: { light: "/assets/lantern-preview-light.png", dark: "/assets/lantern-preview-dark.png" } },
                themes: [{
                    id: "ledger",
                    name: "Ledger",
                    icons: { party: "M5 4h14v16H5Z M9 9h6 M9 13h6" },
                    sample: { light: { paper: "#efeee6", ink: "#1f2a1f" }, dark: { paper: "#0f1410", ink: "#eef0e6" } },
                    preview: { light: "/themes/ledger/preview.png", dark: "/themes/ledger/preview.png" },
                }],
            });
            // Its variants each with a sample, the one that does not read left out.
            expect(given.themes[0].variants.map((variant) => variant.id)).toEqual(["ledger-green", "amber-night"]);
            expect(given.themes[0].css).toContain(':root[data-theme="dark"][data-theme-variant="amber-night"] {');
            const preview = await get("/themes/ledger/preview.png");
            expect(preview).toMatchObject({ status: 200, type: "image/png" });
            expect(preview.policy).toContain("sandbox");
            // A game system's own theme is served no more.
            expect((await get("/theme/images/corner.svg")).status).toBe(404);
        });
    });

    it("gives no default when the system names none, or when its theme is not here; and Lantern's preview without a campaign", async () => {
        await served(async (get) => {
            expect(JSON.parse((await get("/api/theme")).body)).toEqual({ lantern: { preview: { light: "/assets/lantern-preview-light.png", dark: "/assets/lantern-preview-dark.png" } } });
        });
        await campaign("https://github.com/ada/ledger");
        await installed("https://github.com/eve/ledger");
        await served(async (get) => {
            const given = JSON.parse((await get("/api/theme")).body) as { default?: string; themes: { id: string; }[]; };
            expect(given.default).toBeUndefined();
            expect(given.themes.map((theme) => theme.id)).toEqual(["ledger"]);
        });
    });
});
