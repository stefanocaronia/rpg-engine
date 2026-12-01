// What a new game system and a new extension hold alike, as npm packages written in TypeScript: package.json, TypeScript's and vitest's settings, git's
// ignores, CI on three systems, a README and a licence to choose. The files of each kind come from its own module's template.
import { packageApi } from "./declarations.ts";

/** A new package's names: its title, its npm name, and the name a campaign gives it, which its commands start with. */
export interface NewPackage
{
    kind: "system" | "extension";
    title: string;
    /** Its npm name, as @me/system-starforged or tide-clock. */
    package: string;
    /** Its name without the scope, and for a system without system-: starforged, tide-clock. */
    name: string;
}

const docsSite = "https://stefanocaronia.github.io/rpg-engine/guides";
const docsRepository = "https://github.com/stefanocaronia/rpg-engine/blob/main/docs";

/** The files every new package has, each with its path from its folder: shipped, the paths npm publishes beside dist/, for this rpg-engine's version. */
export function packageSkeleton(made: NewPackage, shipped: string[], engineVersion: string): [string, string][]
{
    return [
        ["package.json", packageJson(made, shipped, engineVersion)],
        ["tsconfig.json", tsconfig],
        ["vitest.config.ts", vitestConfig],
        [".gitignore", "node_modules/\ndist/\n*.tgz\n"],
        [".github/workflows/ci.yml", ci],
        ["README.md", readme(made)],
        ["LICENSE.md", licence(made)],
    ];
}

function packageJson(made: NewPackage, shipped: string[], engineVersion: string): string
{
    const manifest = {
        name: made.package,
        version: "0.1.0",
        description: `${made.kind === "system" ? "A game system" : "An extension"} for RPG Engine: say here, in a line, what it brings to the game.`,
        type: "module",
        main: "dist/index.js",
        files: ["dist", ...shipped, "LICENSE.md", "README.md"],
        keywords: ["rpg-engine-package", "rpg-engine"],
        license: "MIT",
        "rpg-engine": { kind: made.kind, api: packageApi },
        engines: { node: ">=24" },
        scripts: { build: "tsc", test: "npm run build && vitest run" },
        // The versions our own packages build and test with, in npm's order.
        devDependencies: { "@types/node": "^24.19.2", "rpg-engine": `^${engineVersion}`, typescript: "^6.0.3", vitest: "^5.0.5" },
    };
    return `${JSON.stringify(manifest, null, 2)}\n`;
}

const tsconfig = `${
    JSON.stringify(
        {
            compilerOptions: {
                target: "ES2023",
                module: "NodeNext",
                moduleResolution: "NodeNext",
                rewriteRelativeImportExtensions: true,
                rootDir: "./src",
                outDir: "./dist",
                strict: true,
                noUnusedLocals: true,
                erasableSyntaxOnly: true,
                skipLibCheck: true,
                types: ["node"],
                newLine: "lf",
                lib: ["ES2023"],
            },
            include: ["src"],
        },
        null,
        2,
    )
}\n`;

const vitestConfig = `import { defineConfig } from "vitest/config";

// Each test runs the engine's commands in a campaign of its own: a longer limit than vitest's 5 s.
export default defineConfig({
    test: { include: ["test/**/*.test.ts"], testTimeout: 30_000, hookTimeout: 30_000 },
});
`;

const ci = `name: CI

on:
  push:
    branches: [main]
  pull_request:
    branches: [main]

jobs:
  test:
    strategy:
      matrix:
        os: [ubuntu-latest, windows-latest, macos-latest]
    runs-on: \${{ matrix.os }}
    steps:
      - uses: actions/checkout@v7
      - uses: actions/setup-node@v7
        with:
          node-version: 24
          cache: npm
      - run: npm ci
      - run: npm test
`;

function readme(made: NewPackage): string
{
    const system = made.kind === "system";
    const what = system ? "A game system" : "An extension";
    const data = system ? "`system.yaml`, its rules in `rules/` and its pages in `world/`" : "`extension.yaml`";
    const play = system
        ? `It is then on that computer for a new campaign: its setup offers it, or \`rpg init <folder> --system ${made.name}\` makes one that plays it.`
        : "The campaign uses it at once: its commands, its part of the master's instructions and its widget on the dashboard.";
    return `# ${made.title}

${what} for [RPG Engine](https://github.com/stefanocaronia/rpg-engine): write here, in two lines, what it brings to the game. Its data is ${data}; its code, in \`src/\`, does what data cannot; \`instructions/\` adds to the master's instructions.

## Build and test

\`\`\`sh
npm install
npm test        # builds dist/, then runs test/ with the engine's test kit, rpg-engine/testing
\`\`\`

## Try it

Build it first, then in a campaign's folder:

\`\`\`sh
rpg package install <this folder>
\`\`\`

${play} A package from a folder is not verified: the player says yes to its code in a window.

## Publish

Choose its licence (\`LICENSE.md\` and \`license\` in \`package.json\`), write its \`description\`, then \`npm publish\`, with \`--access public\` for a scoped name. \`rpg-engine.api\` in \`package.json\` is the version of the package API it is made for: raise it only when it uses what a newer API added.

## Docs

- The guide: ${docsSite}/${made.kind}.html
- ${system ? `[game-systems.md](${docsRepository}/game-systems.md): every key of \`system.yaml\`, pages, rules and words` : `[extensions.md](${docsRepository}/extensions.md): \`extension.yaml\`, its code, words and tests`}
- [extensions.md, Code](${docsRepository}/extensions.md#3-code) and [Tests](${docsRepository}/extensions.md#6-tests): the contract of a package's code and the test kit
`;
}

function licence(made: NewPackage): string
{
    return `# Licence

Choose a licence for ${made.title} and write it here, with the same name in \`license\` in \`package.json\` (MIT for now).

When its content comes from a game's own text, give the attribution that text's licence asks for, here and in \`attribution\` in \`${
        made.kind === "system" ? "system.yaml" : "extension.yaml"
    }\`, and ship only what that licence lets you share.
`;
}
