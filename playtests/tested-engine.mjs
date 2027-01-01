// The engine a run tests: a copy of the checkout as it is when the run starts, kept and built beside the results, so that what another session writes or
// builds in the checkout meanwhile never changes the run, nor the run anyone's build. How to run a playtest: README.md in this folder.
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, realpathSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { delimiter, join, resolve } from "node:path";

// What the build reads and the engine needs once built.
const engineFiles = ["package.json", "tsconfig.json", "src", "systems", "avatars", "decks", "instructions", "plugins"];
const outputLimit = 256 * 1024 * 1024;

/**
 * The code of `repo` under test, so the report can name exactly what it tested: the commit and its files as a git tree. Uncommitted changes are refused,
 * unless `uncommitted`: then the tree is the working tree's, untracked files included, with the list of the files changed, whoever changed them, and the
 * diff against the commit. Made through an index of its own, so that the repo's stays as it is.
 */
export function testedCode(repo, { uncommitted, environment })
{
    const commit = git(repo, environment, "rev-parse", "HEAD");
    const changes = git(repo, environment, "status", "--porcelain", "--untracked-files=all");

    if (changes && !uncommitted) {
        throw new Error(`The repo has uncommitted changes, so the run could not name the commit it tests. Commit them, or pass --uncommitted, then run again:\n${changes}`);
    }

    return withIndex(repo, environment, (own) => {
        if (changes) {
            git(repo, own, "add", "--all");
        }

        const code = { commit, tree: git(repo, own, "write-tree") };
        return changes
            ? { ...code, uncommitted: git(repo, own, "diff", "--cached", "--name-status", "--no-renames", commit).split("\n"), diff: git(repo, own, "diff", "--cached", "--binary", commit) + "\n" }
            : code;
    });
}

/**
 * The files of `code` copied from `repo` into `<out>/engine/<tree>` and built there, once for every session of a run that tests the same: gives its folder,
 * its cli.js, and `environment` with a `rpg` command that is this copy first on its PATH, as the campaign's files start it.
 */
export function builtEngine(repo, code, out, environment)
{
    const folder = join(out, "engine", code.tree.slice(0, 12));
    const cli = join(folder, "dist", "cli", "cli.js");
    // Written last: a copy without it was cut short, and is made again.
    const finished = join(folder, "built.txt");

    if (!existsSync(finished)) {
        rmSync(folder, { recursive: true, force: true });
        mkdirSync(folder, { recursive: true });
        copyFiles(repo, code, folder, environment);
        symlinkSync(realpathSync(join(repo, "node_modules")), join(folder, "node_modules"), "junction");
        const build = spawnSync(process.execPath, ["--run", "build"], { cwd: folder, encoding: "utf8", env: environment, maxBuffer: outputLimit });

        if (build.status !== 0) {
            const changed = code.uncommitted === undefined ? "" : ` The checkout had uncommitted changes, maybe another session's, half written:\n${code.uncommitted.join("\n")}\n`;
            throw new Error(`The build of the code under test failed in ${folder}: fix it in ${repo} and run again.${changed}\n${build.stdout}${build.stderr}`);
        }

        writeCommand(join(folder, "bin"), cli);
        writeFileSync(finished, `${code.commit}\n${code.tree}\n`);
    }

    return { folder, cli, environment: firstOnPath(environment, join(folder, "bin")) };
}

function copyFiles(repo, code, folder, environment)
{
    withIndex(repo, environment, (own) => {
        git(repo, own, "read-tree", code.tree);
        const names = run(repo, own, ["ls-files", "-z", "--", ...engineFiles]).stdout;
        run(repo, own, ["checkout-index", "-z", "--stdin", `--prefix=${folder.replaceAll("\\", "/")}/`], names);
    });
}

/** The rpg command that starts `cli`, for Windows's shells and for the others. */
function writeCommand(folder, cli)
{
    mkdirSync(folder, { recursive: true });
    writeFileSync(join(folder, "rpg.cmd"), `@"${process.execPath}" "${cli}" %*\r\n`);
    writeFileSync(join(folder, "rpg"), `#!/bin/sh\nexec "${process.execPath}" "${cli}" "$@"\n`, { mode: 0o755 });
}

/** `environment` with `folder` first on its PATH, whatever the case of its name, as Windows has Path. */
function firstOnPath(environment, folder)
{
    const name = Object.keys(environment).find((one) => one.toUpperCase() === "PATH") ?? "PATH";
    return { ...environment, [name]: [folder, environment[name]].filter(Boolean).join(delimiter) };
}

/** `work` with an environment whose git index is a copy of the repo's, thrown away after. */
function withIndex(repo, environment, work)
{
    const folder = mkdtempSync(join(tmpdir(), "rpg-tested-"));

    try {
        const own = { ...environment, GIT_INDEX_FILE: join(folder, "index") };
        copyFileSync(resolve(repo, git(repo, environment, "rev-parse", "--git-path", "index")), own.GIT_INDEX_FILE);
        return work(own);
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
}

function git(repo, environment, ...args)
{
    return run(repo, environment, args).stdout.trim();
}

function run(repo, environment, args, input)
{
    const ended = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8", env: environment, input, maxBuffer: outputLimit });

    if (ended.status !== 0) {
        throw new Error(`git ${args.join(" ")} failed in ${repo}: ${ended.stderr || ended.error?.message}`);
    }

    return ended;
}
