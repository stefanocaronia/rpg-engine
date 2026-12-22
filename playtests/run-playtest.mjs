// Plays one session of a playtest: an AI master that knows only the campaign, played in Claude Code by the campaign's table, and an AI player that plays
// from the dashboard's chat as a person does and reads only what the page shows (D-658). How to prepare and run it: README.md in this folder.
import { spawn, spawnSync } from "node:child_process";
import { randomUUID } from "node:crypto";
import { appendFileSync, copyFileSync, cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, realpathSync, rmSync, statSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { basename, dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parseArgs } from "node:util";
import { acpReader } from "./acp-turn.mjs";
import { codexTurn, codexVersion } from "./codex-master.mjs";
import { codexReader } from "./codex-turn.mjs";
import { notYetRead, turnBegins } from "./one-answer.mjs";
import { pagePlayer, readMoments } from "./page-player.mjs";
import { tableChat } from "./table-chat.mjs";

const usage = [
    "Usage, from the repo (see playtests/README.md):",
    '  node playtests/run-playtest.mjs --campaign <folder> --profile <player.md> --out <folder> --session 1 --first "<the player\'s first message>" [--prepared <brief.md>] [--max 50] [--hard 60] [--budget 15]',
    '  node playtests/run-playtest.mjs --from <an earlier run\'s session-N folder> --campaign <new folder> --profile <player.md> --out <new folder> --first "<the player\'s first message>" [--prepared <brief.md>] [--max 50]',
    "  node playtests/run-playtest.mjs --profile <player.md> --out <folder> --questionnaire <questionnaire.md>",
    "  Either of the first two may add --moments <moments.yaml>, the scenario's moments on the page; --uncommitted, to test the working tree as it is; --master-model and --master-effort low|medium|high|xhigh|max, chosen on the page; --master-host antigravity or codex, Antigravity or Codex as the master at the table, with a --master-model the host lists, such as gemini-4-neon or gpt-6.2-astra; with --master-host codex, --codex-home <folder> for a Codex home other than the player's own, signed in there, and --master-oss <model> plays a local model of Ollama instead, through codex exec and with no page (CODEX_OSS_BASE_URL for another server).",
    "  The first may add --check: the checks before the first turn, /context included for Claude Code, and nothing played; with Antigravity or Codex, nothing of it started.",
].join("\n");
const options = readOptions();
const repo = fileURLToPath(new URL("..", import.meta.url));
const out = resolve(options.out);
const playerFolder = join(out, "player");
const playerChatFile = join(out, "player-session.txt");
// Never an API key, which pays by the call: the master and the player run on the user's plan (D-493).
const environment = Object.fromEntries(Object.entries(process.env).filter(([name]) => !/^(CLAUDE|ANTHROPIC)/i.test(name)));
// Antigravity and Codex play the master at the table, as Claude Code does (acp-turn.mjs, codex-turn.mjs); a local model of Ollama plays it through Codex's
// exec, with no page (codex-master.mjs), as the table offers only the models Codex lists.
const codexHost = options["master-host"] === "codex";
const codexExec = codexHost && options["master-oss"] !== undefined;
const antigravityHost = options["master-host"] === "antigravity";
const hostName = antigravityHost ? "Antigravity" : codexHost ? "Codex" : "Claude Code";
// The character agent, which a campaign with voices: master lacks (D-490), and the files of the host's own folder, as rpg init writes them.
const characterAgent = antigravityHost
    ? join(".agents", "agents", "rpg-character.md")
    : codexHost
    ? join(".codex", "agents", "rpg-character.toml")
    : join(".claude", "agents", "rpg-character.md");
const hostFolder = antigravityHost ? ".agents" : codexHost ? ".codex" : ".claude";
const hostFolderFiles = antigravityHost
    ? [join(".agents", "mcp_config.json"), join(".agents", "hooks.json")]
    : codexHost
    ? [join(".codex", "config.toml"), join(".codex", "hooks.json")]
    : [join(".claude", "settings.json")];
// Codex at the table runs in the player's own Codex home, signed in, never a copy of a login; --codex-home names another one signed in.
const codexHomeUsed = codexHost ? resolve(options["codex-home"] ?? process.env.CODEX_HOME ?? join(homedir(), ".codex")) : undefined;
// The host's own instructions beside the campaign's, which rpg init never writes.
const localFile = antigravityHost ? "GEMINI.md" : codexHost ? "AGENTS.override.md" : "CLAUDE.local.md";
// What an AI host reads in a campaign, as rpg init writes it: the master must find exactly these.
const hostFileNames = ["AGENTS.md", "CLAUDE.md", ...hostFolderFiles, characterAgent];
const playerSchema = JSON.stringify({
    type: "object",
    required: ["message", "endSession"],
    properties: {
        message: { type: "string", description: "what you write to the master" },
        endSession: { type: "boolean", description: "true when you are ending the evening with this message" },
        page: { type: "string", description: "with the dashboard open: what its images show that matters to you, disagrees with the master or confuses you, in a sentence or two; empty when nothing" },
    },
});

try {
    if (options.questionnaire) {
        await askQuestionnaire();
    } else {
        await playSession();
    }
} catch (error) {
    fail(error.message);
}

/** Checks the repo, the build, the folders and the campaign, then alternates player and master; end.json and the campaign's copy are written however it ends. */
async function playSession()
{
    const tested = testedCode();
    const moments = codexExec ? [] : readMoments(options.moments);
    const campaign = resolve(options.campaign);
    const folder = join(out, `session-${Number(options.session)}`);
    checkFolders(campaign);
    const memory = [options.prepared ? readFileSync(options.prepared, "utf8").trim() : "", options.from ? earlierEvenings() : ""].filter(Boolean).join("\n\n");
    const rpg = checkBuild();
    // How the table starts Claude Code, from the build just made, so that /context is asked as the master will start.
    const program = await import(pathToFileURL(join(repo, "dist", "master", "claude-code", "program.js")).href);
    const hostFiles = initHostFiles(rpg);

    if (options.from) {
        copySave(campaign, hostFiles);
    }

    checkCampaign(campaign, hostFiles);
    checkRestart(folder, campaign);

    if (options.check) {
        mkdirSync(out, { recursive: true });
        await checkMaster(campaign, join(out, "check-context.md"), program);
        console.log(`Checked: ${campaign} is ready for session ${options.session}, the master isolated (${join(out, "check-context.md")}). Nothing was played.`);
        return;
    }

    mkdirSync(join(folder, "turns"), { recursive: true });
    mkdirSync(playerFolder, { recursive: true });

    if (tested.diff !== undefined) {
        writeFileSync(join(folder, "tested.diff"), tested.diff);
    }

    const masterSession = { id: randomUUID(), started: false };
    const claudeVersion = claude(["--version"], out, "").stdout.trim();
    const host = codexExec ? { codex: codexVersion(environment), home: codexHomeUsed } : undefined;
    const code = { commit: tested.commit, ...(tested.tree === undefined ? {} : { tree: tested.tree, uncommitted: "the working tree, as tested.diff shows it against the commit" }) };
    writeJson(join(folder, "meta.json"), {
        started: new Date().toISOString(),
        ...code,
        rpg,
        claude: claudeVersion,
        node: process.version,
        campaign,
        ...(host === undefined ? {} : { masterSession: masterSession.id }),
        ...(codexHost ? { codex: host?.codex ?? codexVersion(environment) } : {}),
        options,
    });

    if (host === undefined) {
        await checkMaster(campaign, join(folder, "context.md"), program);
    } else {
        writeFileSync(join(folder, "context.md"), `Codex ${host.codex}, with CODEX_HOME ${host.home}, signed in there by the player, the campaign trusted for the run, so it reads the campaign's AGENTS.md and .codex/config.toml (the rpg server).\n`);
    }

    const progress = { stop: "error", count: 0, masterCost: 0, playerRunCost: 0 };
    // Antigravity's lines read as the table reads its calls, by the build's own reading; Codex's by its protocol's items.
    const reader = antigravityHost
        ? { name: "acp", read: acpReader((await import(pathToFileURL(join(repo, "dist", "master", "antigravity", "tools.js")).href)).toolOf) }
        : codexHost && !codexExec
        ? { name: "codex", read: codexReader(options["master-model"]) }
        : undefined;

    try {
        await playTurns({ campaign, folder, rpg, masterSession, progress, memory, moments, host, reader });

        if (progress.stop === "isolation" || progress.stop === "error") {
            throw new Error(`Master turn M${progress.count}: ${progress.detail}. ${progress.stop === "isolation" ? "The run is void: fix the setup and start a new run." : "See the turn in turns/."}`);
        }
    } catch (error) {
        progress.detail = error.message;
        throw error;
    } finally {
        writeJson(join(folder, "end.json"), { at: new Date().toISOString(), ...progress });
        cpSync(campaign, join(folder, "campaign-after"), { recursive: true });
    }

    console.log(`Session ${options.session} ended (${progress.stop}) after ${progress.count} player messages; master $${progress.masterCost.toFixed(2)}, player $${progress.playerRunCost.toFixed(2)} since the run began. Output: ${folder}`);
}

/** After the last session played the player answers the questionnaire in its own chat, which the master never sees; the answers go in that session's folder. */
async function askQuestionnaire()
{
    checkFolders();

    if (!existsSync(playerChatFile)) {
        throw new Error(`${out} holds no player's chat: play the sessions first, with the same --out.`);
    }

    const answersFile = join(out, lastSessionFolder(), "questionnaire-answers.md");

    if (existsSync(answersFile)) {
        throw new Error(`${answersFile} already exists: the questionnaire is asked once after a session.`);
    }

    const answers = await playerTurn(readFileSync(options.questionnaire, "utf8"), false);
    writeFileSync(answersFile, answers.message + "\n");
}

/** The folder of the last session played in this run, such as session-2. */
function lastSessionFolder()
{
    const numbers = readdirSync(out).filter((name) => existsSync(join(out, name, "end.json"))).map((name) => Number(name.match(/^session-(\d+)$/)?.[1])).filter((number) => number > 0);

    if (numbers.length === 0) {
        throw new Error(`${out} holds no session that ended: play the sessions first, with the same --out.`);
    }

    return `session-${Math.max(...numbers)}`;
}

/**
 * Master and player take turns until the player ends the evening or a limit stops the session; `progress` says how far it got and why it stopped. A new player of a
 * run from a save gets `memory` with its first turn. At the table, with Claude Code or another host (`reader`, its trace's reader), the table and its page
 * live for the whole session, and the player plays from the page's chat; `host`, Codex's exec, plays with no page.
 */
async function playTurns({ campaign, folder, rpg, masterSession, progress, memory, moments, host, reader })
{
    const max = Number(options.max);
    const hard = Number(options.hard ?? max + 10);
    const lateNote = "(Organizer: it is getting late. End the evening at the next good point, in your own words.)";
    const earlyNote = "(Organizer: it is still early, and the evening goes on. Write your last message again, without ending the evening: the master has not read it.)";
    const dashboardNote =
        "(Organizer: tonight you play from the game's dashboard, in the browser: your messages go in its chat, and the master's come to you as its chat shows them. When the master asks you a roll or a choice there, you get its buttons here, and press one. With the master's messages you see images of the dashboard, its parts that changed: glance at them as a player does, and say in page what matters to you, disagrees with the master or confuses you.)";
    let note = [`(Organizer: a new evening begins. You open it by writing «${options.first}»; the master's answer follows.)`, host === undefined ? dashboardNote : ""].filter(Boolean).join("\n");
    let player = { message: options.first, endSession: false };
    const page = host === undefined ? pagePlayer({ folder, askPlayer: async (prompt, schema) => (await askPlayer(prompt, schema)).answer, moments }) : undefined;
    let chat;

    try {
        const tableHost = antigravityHost ? "antigravity" : codexHost ? "codex" : "claudeCode";
        chat = page === undefined ? undefined : await tableChat({ cli: rpg, campaign, environment, folder, page, host: tableHost, reader, model: options["master-model"], effort: options["master-effort"], codexHome: codexHomeUsed });

        for (let count = 1;; count++) {
            progress.count = count;
            record(folder, `P${count}`, player.message);
            turnBegins(folder);
            page?.turnBegins(count);
            const streamFile = join(folder, "turns", `M${count}.jsonl`);
            const master = chat ? await chat.turn(player.message, streamFile) : hostTurn(campaign, host, masterSession, player.message, streamFile);
            await page?.turnEnds(count);
            record(folder, `M${count}`, master.text);
            progress.masterCost = master.cost;
            const stop = stopReason(master, player.endSession, count >= hard);

            if (stop) {
                progress.stop = stop;
                progress.detail = master.isolation || master.error || undefined;
                return;
            }

            const { told, said } = (await page?.momentsBefore(count + 1)) ?? { told: [], said: false };
            note = [note, ...told, count === max ? lateNote : ""].filter(Boolean).join("\n");

            if (note) {
                record(folder, "Organizer", note);
            }

            // The rest of the master's message: what a question in this turn already showed the player is not sent again.
            const rest = notYetRead(folder, master.text);
            const woken = said && chat ? await pageTurn(chat, page, folder, `${count}-bell`) : undefined;
            progress.masterCost = woken?.cost ?? progress.masterCost;
            const unread = [rest, woken === undefined ? "" : notYetRead(folder, woken.text)].filter(Boolean).join("\n\n") || "(The master's message ends there.)";
            // The page as it is after the turn the page started, if any.
            const seen = page?.takeSeen() ?? [];
            player = await playerTurn([count === 1 ? memory : "", note, unread].filter(Boolean).join("\n\n"), true, seen);

            if (player.page?.trim()) {
                record(folder, "Page seen", `${player.page.trim()}\n\n(${seen.map((path) => basename(path)).join(", ") || "no new image"})`);
            }

            // A goodbye before the late note, as when the characters go to sleep (playtests 05b and 06), is written again once.
            if (player.endSession && count < max) {
                record(folder, `P${count + 1}, ended early`, player.message);
                record(folder, "Organizer", earlyNote);
                player = await playerTurn(earlyNote, true);
            }

            progress.playerRunCost = player.cost;
            note = "";
        }
    } finally {
        // The page first: closed after the chat, it would only report the server gone.
        await page?.close();
        await chat?.close();
    }
}

/**
 * The master's turn a sentence said on the page starts, as the table gives it to the master by itself, its page watched as any turn's; undefined, and said,
 * when none begins.
 */
async function pageTurn(chat, page, folder, label)
{
    turnBegins(folder);
    page.turnBegins(label);
    const woken = await chat.pageTurn(join(folder, "turns", `M${label}.jsonl`));
    await page.turnEnds(label);
    record(folder, `M${label}, started from the dashboard`, woken?.text ?? "(No turn began: the sentence did not reach the master.)");
    return woken;
}

/** Why the session ends after this master turn, if it does: a broken isolation voids the run; then errors, the budget, the player's goodbye, the hard cap. */
function stopReason(master, playerEnded, atHardCap)
{
    if (master.isolation) {
        return "isolation";
    }

    if (master.error) {
        return "error";
    }

    if (master.cost > Number(options.budget)) {
        return "budget";
    }

    if (playerEnded) {
        return "player";
    }

    return atHardCap ? "hard cap" : "";
}

/** One master turn by Codex's exec, for a local model: its own events beside the turn, and in the turn's file the same in Claude Code's shape, for the counts. */
function hostTurn(campaign, host, session, prompt, streamFile)
{
    const turn = codexTurn({ campaign, home: host.home, environment, session, prompt, oss: options["master-oss"] });
    const lines = (events) => events.map((event) => JSON.stringify(event)).join("\n") + "\n";
    writeFileSync(streamFile.replace(/\.jsonl$/, ".codex.jsonl"), lines(turn.raw));
    writeFileSync(streamFile, lines(turn.events));
    return turn;
}

/**
 * One player turn: the player sees only the text and the dashboard's screenshots given here, and answers with its message and, in play, whether it ends the
 * evening and what the dashboard showed.
 */
async function playerTurn(prompt, inPlay, images = [])
{
    const { answer, cost } = await askPlayer(prompt, inPlay ? playerSchema : undefined, images);
    const turn = inPlay ? answer : { message: answer };

    if (!turn?.message) {
        throw new Error(`The player did not answer: ${JSON.stringify(answer)}`);
    }

    return { ...turn, cost };
}

/**
 * A turn of the player's chat, which sees only the text and the images given here: its answer as `schema` asks, or its text without one, and the run's cost so
 * far. The buttons on the dashboard are answered in the same chat, so that the player remembers them. Images go as a message of Claude Code's stream.
 * Asked once more when no answer comes, as when Claude Code ends before it asks its model (T-520): one lost answer never ends the evening.
 */
async function askPlayer(prompt, schema, images = [])
{
    const first = await playerAnswer(prompt, schema, images);

    if (first.answer) {
        return first;
    }

    console.error(`The player did not answer and is asked again: ${first.problem}`);
    const second = await playerAnswer(prompt, schema, images);

    if (!second.answer) {
        throw new Error(`The player did not answer, asked twice: ${second.problem}`);
    }

    return second;
}

/** One run of the player's chat: its answer and cost, or why there is no answer. */
async function playerAnswer(prompt, schema, images)
{
    const resume = existsSync(playerChatFile);
    const id = resume ? readFileSync(playerChatFile, "utf8").trim() : randomUUID();
    const isolation = ["--tools", "", "--setting-sources", "project,local", "--strict-mcp-config"];
    const stream = images.length > 0;
    const format = stream ? ["--input-format", "stream-json", "--output-format", "stream-json", "--verbose"] : ["--output-format", "json"];
    const answerFormat = [...format, ...(schema === undefined ? [] : ["--json-schema", typeof schema === "string" ? schema : JSON.stringify(schema)])];
    const chat = resume ? ["--resume", id] : ["--session-id", id];
    // Claude Code would keep the profile a chat began with; with no snapshot, a profile changed between sessions reaches the player.
    const profile = ["--system-prompt-file", resolve(options.profile), "--system-prompt-snapshot", "off"];
    const args = ["-p", "--model", options["player-model"], ...profile, ...isolation, ...answerFormat, ...chat];
    const run = await claudeAsync(args, playerFolder, stream ? withImages(prompt, images) : prompt);
    writeFileSync(playerChatFile, id);
    // From a stream, its last event, the result, which has the same fields as the plain JSON answer.
    const output = stream ? run.stdout.trim().split("\n").filter((line) => line.includes('"type":"result"')).at(-1) ?? run.stdout : run.stdout;
    appendFileSync(join(out, "player-turns.jsonl"), output.trim() + "\n");
    const result = parseJson(output);
    const answer = schema === undefined ? result?.result : result?.structured_output;

    if (!result || result.is_error || !answer) {
        const said = [run.stderr.trim(), typeof result?.result === "string" ? result.result : output.trim().slice(-500)].filter(Boolean).join("\n");
        return { problem: `Claude Code ended with code ${run.status}. ${said}` };
    }

    return { answer, cost: result.total_cost_usd ?? 0 };
}

/** The player's message with the dashboard's screenshots, as one user message of Claude Code's input stream. */
function withImages(prompt, images)
{
    const pictures = images.map((path) => ({ type: "image", source: { type: "base64", media_type: "image/png", data: readFileSync(path).toString("base64") } }));
    return JSON.stringify({ type: "user", message: { role: "user", content: [{ type: "text", text: prompt }, ...pictures] } }) + "\n";
}

/**
 * The code under test, so the report can name exactly what it tested: the commit, refusing uncommitted changes; with --uncommitted, the commit and the working
 * tree as a git tree, untracked files included, with its diff against the commit, made through an index of its own so that the repo's stays as it is.
 */
function testedCode()
{
    const commit = git("rev-parse", "HEAD");
    const changes = git("status", "--porcelain");

    if (!changes) {
        return { commit };
    }

    if (!options.uncommitted) {
        throw new Error(`The repo has uncommitted changes, so the run could not name the commit it tests. Commit them, or pass --uncommitted, then run again:\n${changes}`);
    }

    const folder = mkdtempSync(join(tmpdir(), "rpg-tested-"));

    try {
        const index = { GIT_INDEX_FILE: join(folder, "index") };
        copyFileSync(resolve(repo, git("rev-parse", "--git-path", "index")), index.GIT_INDEX_FILE);
        gitWith(index, "add", "--all");
        return { commit, tree: gitWith(index, "write-tree"), diff: gitWith(index, "diff", "--cached", "--binary", commit) + "\n" };
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
}

/** Builds dist/ from the commit and checks that the rpg command the campaign's .mcp.json starts is this build; returns its cli.js. */
function checkBuild()
{
    const build = spawnSync("npm run build", { cwd: repo, shell: true, encoding: "utf8", env: environment });

    if (build.status !== 0) {
        throw new Error(`npm run build failed in ${repo}: fix the build, commit, and run again.\n${build.stdout}${build.stderr}`);
    }

    const linked = join(npmText("root -g"), "rpg-engine");

    if (!existsSync(linked) || !isSame(realpathSync(linked), repo)) {
        throw new Error(`The global rpg is not this repo's build: run npm link in ${repo}.`);
    }

    const onPath = (spawnSync(process.platform === "win32" ? "where" : "which", ["rpg"], { encoding: "utf8", env: environment }).stdout ?? "").split(/\r?\n/)[0].trim();
    const npmBin = process.platform === "win32" ? npmText("prefix -g") : join(npmText("prefix -g"), "bin");

    if (!onPath || !isSame(dirname(onPath), npmBin)) {
        throw new Error(`The rpg command on the PATH is ${onPath || "missing"}, not npm's global one in ${npmBin}: run npm link in ${repo} and remove any other rpg from the PATH.`);
    }

    return realpathSync(join(linked, "dist", "cli", "cli.js"));
}

/** The output, and the campaign when given, sit outside the home folder and the repo and apart from each other: Claude Code loads the instructions of every folder above its own. */
function checkFolders(campaign)
{
    for (const folder of [out, campaign].filter(Boolean)) {
        if (isInside(folder, homedir()) || isInside(folder, repo)) {
            throw new Error(`${folder} is inside ${isInside(folder, repo) ? "the repo" : "the home folder"}, whose instructions Claude Code would load too: use a folder outside both.`);
        }
    }

    if (campaign && (isInside(out, campaign) || isInside(campaign, out))) {
        throw new Error(`${out} and ${campaign} must not hold each other: the master would see the transcripts, or the copy would hold itself.`);
    }
}

/** A run only goes forward: each session is played once; session 1 starts a new player's chat on a campaign never played, later sessions continue the chat and the campaign of the session before. */
function checkRestart(folder, campaign)
{
    if (existsSync(folder)) {
        throw new Error(`${folder} already exists: a session is played once. To play it again, start a new run, with a new campaign and a new --out.`);
    }

    if (options.from) {
        return;
    }

    if (Number(options.session) === 1) {
        checkUnplayed(campaign);
    } else {
        checkPreviousSession(campaign);
    }
}

/**
 * Session 1 starts from the campaign as the scenario makes it: a new player's chat, nothing logged after the campaign's creation, and no player's character;
 * a campaign the scenario prepared (--prepared) has its settings and characters, but no scene opened and no roll.
 */
function checkUnplayed(campaign)
{
    if (existsSync(playerChatFile)) {
        throw new Error(`${playerChatFile} is the player's chat of an earlier run: start session 1 with a new --out.`);
    }

    const log = join(campaign, "log.jsonl");
    const played = (type) => options.prepared ? ["scene-opened", "roll"].includes(type) : type !== "campaign-created";
    const logged = (existsSync(log) ? readFileSync(log, "utf8") : "").split("\n").filter((line) => line.trim() !== "" && played(parseJson(line)?.type));
    const playerCharacters = options.prepared ? [] : worldPages(campaign).filter((page) => /^role:[ \t]*["']?pc["']?[ \t]*(#.*)?$/m.test(frontmatter(readFileSync(page, "utf8"))));
    const signs = [
        ...(logged.length > 0 ? [`log.jsonl has ${options.prepared ? "scenes or rolls" : "entries after campaign-created"} (${logged.length})`] : []),
        ...playerCharacters.map((page) => `${page} has role: pc`),
    ];

    if (signs.length > 0) {
        throw new Error(`${campaign} has been played already (${signs.join("; ")}): every run starts from a new campaign, made as the scenario's start.md says.`);
    }
}

/** A later session continues the player's chat and the campaign of the session before, which must have ended in play, not on an error or a broken isolation. */
function checkPreviousSession(campaign)
{
    const previous = Number(options.session) - 1;
    const metaFile = join(out, `session-${previous}`, "meta.json");
    const endFile = join(out, `session-${previous}`, "end.json");
    const stop = existsSync(endFile) ? parseJson(readFileSync(endFile, "utf8"))?.stop : undefined;

    if (existsSync(endFile) && !["player", "hard cap", "budget"].includes(stop)) {
        throw new Error(`Session ${previous} stopped on ${JSON.stringify(stop) ?? "nothing readable"} (${endFile}), not in play, so the run cannot go on: start a new run, with a new campaign and a new --out.`);
    }

    const missing = [playerChatFile, metaFile, endFile].filter((file) => !existsSync(file));

    if (missing.length > 0) {
        throw new Error(`Session ${options.session} continues session ${previous}, but ${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} missing: play session ${previous} first, with the same --out.`);
    }

    const playedCampaign = parseJson(readFileSync(metaFile, "utf8"))?.campaign;

    if (!playedCampaign || !isSame(playedCampaign, campaign)) {
        throw new Error(`Session ${options.session} must continue the campaign of session ${previous}, ${playedCampaign ?? `unreadable in ${metaFile}`}, not ${campaign}.`);
    }
}

/** A run from a save (--from) starts with a new player and a new campaign folder, from a session of an earlier run that stopped in play: its campaign-after, with this commit's host files. */
function copySave(campaign, hostFiles)
{
    const save = resolve(options.from);
    const stop = existsSync(join(save, "end.json")) ? parseJson(readFileSync(join(save, "end.json"), "utf8"))?.stop : undefined;

    if (!["player", "hard cap", "budget"].includes(stop) || !existsSync(join(save, "campaign-after"))) {
        throw new Error(`${save} is not a session that stopped in play, with its campaign-after: give the session-N folder of an earlier run.`);
    }

    if (existsSync(playerChatFile)) {
        throw new Error(`${playerChatFile} is the player's chat of an earlier run: a run from a save starts with a new --out.`);
    }

    if (existsSync(campaign)) {
        throw new Error(`${campaign} already exists: a run from a save copies the saved campaign into a new folder.`);
    }

    cpSync(join(save, "campaign-after"), campaign, { recursive: true });

    for (const [name, text] of Object.entries(hostFiles)) {
        // With voices: master the campaign has no character agent (D-490).
        if (name === characterAgent && voicedByMaster(campaign)) {
            continue;
        }

        mkdirSync(dirname(join(campaign, name)), { recursive: true });
        writeFileSync(join(campaign, name), text);
    }
}

/** What the new player of a run from a save remembers: the evenings of the earlier run up to the save, as they were written. */
function earlierEvenings()
{
    const save = resolve(options.from);
    const last = Number(options.session) - 1;
    const files = Array.from({ length: last }, (_, index) => eveningFile(save, index + 1));
    const missing = files.filter((file) => !existsSync(file));

    if (missing.length > 0) {
        throw new Error(`The player of a run from a save remembers the earlier evenings, but ${missing.join(", ")} ${missing.length > 1 ? "are" : "is"} missing.`);
    }

    const evenings = files.map((file, index) => `## Evening ${index + 1}\n\n${readFileSync(file, "utf8").trim()}`);
    return [`(Organizer: you have already played ${last} ${last > 1 ? "evenings" : "evening"} with this master. Here is what was written in them, as you remember it: P are your messages, M the master's.)`, ...evenings].join("\n\n");
}

/** The dialogue of evening `number` before `save`: in the save's run, or, when that run itself started from a save, in the run it came from. */
function eveningFile(save, number)
{
    const file = join(dirname(save), `session-${number}`, "dialogue.md");
    const meta = join(save, "meta.json");
    const from = existsSync(file) || !existsSync(meta) ? undefined : parseJson(readFileSync(meta, "utf8"))?.options?.from;
    return from && number <= Number(basename(from).match(/^session-(\d+)$/)?.[1]) ? eveningFile(from, number) : file;
}

/** The page files of a campaign's world, where the engine reads pages from. */
function worldPages(campaign)
{
    const world = join(campaign, "world");
    const entries = existsSync(world) ? readdirSync(world, { recursive: true, withFileTypes: true }) : [];
    return entries.filter((entry) => entry.isFile() && /\.md$/i.test(entry.name)).map((entry) => join(entry.parentPath, entry.name));
}

/** The YAML between the first two --- lines of a page, or "" if it has none. */
function frontmatter(text)
{
    return text.replace(/\r\n/g, "\n").match(/^\uFEFF?---[ \t]*\n([\s\S]*?)\n---[ \t]*(?:\n|$)/)?.[1] ?? "";
}

/** The files an AI host reads in a campaign, as this commit's rpg init writes them: AGENTS.md with the start lines, CLAUDE.md, Claude Code's settings. */
function initHostFiles(rpg)
{
    const folder = mkdtempSync(join(tmpdir(), "rpg-host-files-"));

    try {
        // A Codex home of its own, never the developer's: rpg init trusts Codex's fence there, and writes the character agent only where Codex trusts it.
        const codexHome = join(folder, "codex-home");
        mkdirSync(codexHome);
        const init = spawnSync(process.execPath, [rpg, "init", join(folder, "campaign")], { encoding: "utf8", env: { ...environment, CODEX_HOME: codexHome } });

        if (init.status !== 0) {
            throw new Error(`rpg init failed in ${folder}: ${init.stdout}${init.stderr}`);
        }

        return Object.fromEntries(hostFileNames.map((name) => [name, readFileSync(join(folder, "campaign", name), "utf8")]));
    } finally {
        rmSync(folder, { recursive: true, force: true });
    }
}

/** The campaign's instructions are this commit's start lines and nothing else: the host files are as rpg init writes them, and no other Claude Code settings or local instructions sit beside them. */
function checkCampaign(campaign, hostFiles)
{
    const text = (name) => existsSync(join(campaign, name)) ? readFileSync(join(campaign, name), "utf8") : undefined;

    if (text("campaign.yaml") === undefined) {
        throw new Error(`${campaign} is not a campaign: make it as the scenario's start.md says.`);
    }

    for (const [name, wanted] of Object.entries(hostFiles)) {
        // With voices: master the campaign has no character agent (D-490).
        const expected = name === characterAgent && voicedByMaster(campaign) ? undefined : wanted;

        if (text(name) !== expected) {
            throw new Error(`${join(campaign, name)} is not what this commit's rpg init writes: copy it from a campaign made now with rpg init, or start a new run.`);
        }
    }

    // Every file under the host's folder, the character agent among them (D-490), not only those at its top: Antigravity's rules, workflows and skills too.
    const ownFiles = readdirSync(join(campaign, hostFolder), { recursive: true, withFileTypes: true }).filter((entry) => entry.isFile()).map((entry) => relative(campaign, join(entry.parentPath, entry.name)));
    const extras = [
        ...ownFiles.filter((name) => !hostFileNames.includes(name)).map((name) => join(campaign, name)),
        ...(existsSync(join(campaign, localFile)) ? [join(campaign, localFile)] : []),
    ];

    if (extras.length > 0) {
        throw new Error(`The campaign holds ${extras.join(" and ")}, which ${hostName} would load: remove it.`);
    }
}

/**
 * What Antigravity will load as the master, found without starting it: its program, the campaign's server file, and the player's own servers, which it starts
 * beside the campaign's (D-578); a tool of one of them called in play voids the run (acp-turn.mjs). Written to `contextFile`.
 */
async function checkAntigravity(campaign, contextFile)
{
    const { antigravity } = await import(pathToFileURL(join(repo, "dist", "master", "antigravity", "index.js")).href);
    const found = antigravity.program(environment, process.platform, homedir());

    if (found === undefined) {
        throw new Error("Antigravity's agy is not on this computer: install it, sign in once in its app, and run again.");
    }

    const lacking = antigravity.missing(campaign);

    if (lacking !== undefined) {
        throw new Error(`${campaign}: ${lacking}`);
    }

    const ownFile = join(homedir(), ".gemini", "config", "mcp_config.json");
    const own = existsSync(ownFile) ? Object.keys(parseJson(readFileSync(ownFile, "utf8"))?.mcpServers ?? {}) : [];
    const others = own.filter((name) => name !== "rpg");
    writeFileSync(
        contextFile,
        [
            `Antigravity: ${found.command}, by the table's own way (src/master/antigravity), its MCP servers from ${join(campaign, ".agents", "mcp_config.json")} and the player's ${ownFile}.`,
            `The player's own servers: ${own.join(", ") || "none"}.${others.length > 0 ? ` The master sees the tools of ${others.join(", ")} too; a call of one voids the run.` : ""}`,
            "",
        ].join("\n"),
    );
}

/**
 * What Codex will load as the master, found without starting it but to ask its sign-in: its program, the campaign's server file, the Codex home it runs in,
 * signed in, and what of that home reaches the master beside the campaign: its own AGENTS.md, which no setting of Codex leaves out. Its MCP servers, apps,
 * plugins, skills, rules, personality, notify and memories the table leaves out (src/master/codex); a server of the player's started voids the run
 * (codex-turn.mjs). Written to `contextFile`.
 */
async function checkCodex(campaign, contextFile)
{
    const { codex } = await import(pathToFileURL(join(repo, "dist", "master", "codex", "index.js")).href);
    const found = codex.program(environment, process.platform, homedir());

    if (found === undefined) {
        throw new Error("Codex's program is not on this computer: install it with npm install -g @openai/codex, sign in once, and run again.");
    }

    const lacking = codex.missing(campaign);

    if (lacking !== undefined) {
        throw new Error(`${campaign}: ${lacking}`);
    }

    const status = spawnSync(found.command, [...found.args, "login", "status"], { encoding: "utf8", env: { ...environment, CODEX_HOME: codexHomeUsed }, timeout: 60_000 });

    if (status.status !== 0) {
        throw new Error(`Codex is not signed in with the Codex home ${codexHomeUsed}: sign in there yourself (CODEX_HOME=<that folder> codex login), then run again.`);
    }

    const own = join(codexHomeUsed, "AGENTS.md");
    writeFileSync(
        contextFile,
        [
            `Codex: ${found.command}, by the table's own way (src/master/codex), the campaign's folder trusted by the table, so that it reads the campaign's AGENTS.md and .codex/ files.`,
            `Its home: ${codexHomeUsed}, ${options["codex-home"] === undefined ? "the player's own" : "given with --codex-home"}, signed in (${(status.stdout || status.stderr).trim()}); the table leaves its MCP servers, apps, plugins, skills, rules, personality, notify and memories out.`,
            `Beside the campaign the master also gets: ${existsSync(own) ? `${own} (${statSync(own).size} bytes)` : "no AGENTS.md of the home"}.`,
            "",
        ].join("\n"),
    );
}

/** Whether the campaign wants the master to voice every character, with no character agent (D-490). */
function voicedByMaster(campaign)
{
    return /^voices:\s*master\s*$/m.test(readFileSync(join(campaign, "campaign.yaml"), "utf8"));
}

/** The checks of the master the table will start: Claude Code's /context, or what Antigravity or Codex will load. */
async function checkMaster(campaign, contextFile, program)
{
    if (antigravityHost) {
        await checkAntigravity(campaign, contextFile);
    } else if (codexHost) {
        await checkCodex(campaign, contextFile);
    } else {
        checkIsolation(campaign, contextFile, program);
    }
}

/**
 * Stops unless the master would load exactly the campaign's CLAUDE.md and AGENTS.md and only the rpg server, with the settings and the servers the table
 * starts Claude Code with (`program`, its module in the build); /context costs nothing.
 */
function checkIsolation(campaign, contextFile, program)
{
    const table = ["--model", options["master-model"], ...program.settingArguments, "--mcp-config", program.serverConfig(campaign)];
    const run = claude(["-p", "/context", "--output-format", "json", "--no-session-persistence", ...table], campaign, "");
    const context = parseJson(run.stdout)?.result;

    if (typeof context !== "string") {
        throw new Error(`Claude Code did not answer /context in ${campaign}: ${run.stderr || run.stdout}`);
    }

    writeFileSync(contextFile, context);
    const memoryFiles = memoryFilesOf(context);
    const servers = new Set([...context.matchAll(/\| mcp__(.+?)__/g)].map((match) => match[1]));
    const expected = ["CLAUDE.md", "AGENTS.md"].map((name) => join(campaign, name));
    const problems = [
        ...memoryFiles.filter((file) => !expected.some((path) => isSame(file, path))),
        ...expected.filter((path) => !memoryFiles.some((file) => isSame(file, path))).map((path) => `${path} not loaded`),
        ...[...servers].filter((server) => server !== "rpg"),
        ...(servers.has("rpg") ? [] : ["the rpg server is missing"]),
        ...agentsOf(context).filter((agent) => agent !== "rpg-character" || voicedByMaster(campaign)).map((agent) => `the agent ${agent}`),
        ...(agentsOf(context).includes("rpg-character") || voicedByMaster(campaign) ? [] : ["the rpg-character agent is missing"]),
    ];

    if (problems.length > 0) {
        throw new Error(`The master is not isolated: ${problems.join(", ")}. See ${contextFile}; fix the setup, delete ${dirname(contextFile)} and run again.`);
    }
}

/** The agent type of every row of /context's "Custom Agents" table: the campaign's character agent (D-490), and any other the master must not have. */
function agentsOf(context)
{
    const table = context.replace(/\r\n/g, "\n").split(/^### Custom Agents[ \t]*$/m)[1]?.split(/\n#/)[0] ?? "";
    const rows = table.split("\n").filter((line) => line.startsWith("|") && !/^\|[\s:|-]*$/.test(line)).slice(1);
    return rows.map((row) => row.split("|")[1]?.trim() || row);
}

/** The path of every row of /context's "Memory Files" table, whatever its type: user, project, local, auto memory or any other. */
function memoryFilesOf(context)
{
    const table = context.replace(/\r\n/g, "\n").split(/^### Memory Files[ \t]*$/m)[1]?.split(/\n#/)[0] ?? "";
    const rows = table.split("\n").filter((line) => line.startsWith("|") && !/^\|[\s:|-]*$/.test(line)).slice(1);
    return rows.map((row) => row.split("|")[2]?.trim() || row);
}

/** Runs Claude Code without the CLAUDE* variables of the shell it was started from, so a session it runs in cannot leak into the playtest. */
function claude(args, cwd, input)
{
    const run = spawnSync("claude", args, { cwd, input, encoding: "utf8", env: environment, maxBuffer: 256 * 1024 * 1024 });

    if (run.error) {
        throw new Error(`Could not start claude (${run.error.message}): install Claude Code and log in.`);
    }

    return { status: run.status, stdout: run.stdout ?? "", stderr: run.stderr ?? "" };
}

/** claude as above, without holding the run: the dashboard's page keeps going while the player thinks. */
function claudeAsync(args, cwd, input)
{
    return new Promise((done, failed) => {
        const child = spawn("claude", args, { cwd, env: environment, stdio: ["pipe", "pipe", "pipe"] });
        let stdout = "";
        let stderr = "";
        child.stdout.on("data", (data) => stdout += data);
        child.stderr.on("data", (data) => stderr += data);
        child.on("error", (error) => failed(new Error(`Could not start claude (${error.message}): install Claude Code and log in.`)));
        child.on("close", (status) => done({ status, stdout, stderr }));
        child.stdin.end(input);
    });
}

function readOptions()
{
    try {
        const { values } = parseArgs({
            options: {
                campaign: { type: "string" },
                profile: { type: "string" },
                out: { type: "string" },
                session: { type: "string" },
                from: { type: "string" },
                first: { type: "string" },
                max: { type: "string", default: "50" },
                hard: { type: "string" },
                budget: { type: "string", default: "15" },
                questionnaire: { type: "string" },
                prepared: { type: "string" },
                moments: { type: "string" },
                uncommitted: { type: "boolean" },
                check: { type: "boolean" },
                "master-model": { type: "string" },
                "master-host": { type: "string", default: "claude" },
                "player-model": { type: "string", default: "claude-sonnet-5-5" },
                "master-effort": { type: "string" },
                "master-oss": { type: "string" },
                "codex-home": { type: "string" },
            },
        });
        const required = values.questionnaire ? ["profile", "out"] : ["campaign", "profile", "out", "first"];
        const missing = required.filter((name) => !values[name]);
        const notCounts = ["session", "max", "hard"].filter((name) => values[name] !== undefined && !(Number.isInteger(Number(values[name])) && Number(values[name]) > 0));
        const notFiles = ["profile", "questionnaire", "prepared", "moments"].filter((name) => values[name] && !existsSync(values[name]));

        if (values["master-effort"] !== undefined && !["low", "medium", "high", "xhigh", "max"].includes(values["master-effort"])) {
            throw new Error(`--master-effort is low, medium, high, xhigh or max, not ${values["master-effort"]}.`);
        }

        if (!["claude", "codex", "antigravity"].includes(values["master-host"])) {
            throw new Error(`--master-host is claude, codex or antigravity, not ${values["master-host"]}.`);
        }

        // Antigravity offers Claude's models too, from the player's Google plan, and Codex those of the player's account: the model is always named, never
        // Claude Code's default.
        if (values["master-host"] === "antigravity" && values["master-model"] === undefined) {
            throw new Error("--master-host antigravity needs --master-model, one of the models Antigravity lists on the page, such as gemini-4-neon.");
        }

        if (values["master-host"] === "codex" && values["master-oss"] === undefined && values["master-model"] === undefined) {
            throw new Error("--master-host codex needs --master-model, one of the models Codex lists on the page, such as gpt-6.2-astra, or --master-oss for a local model.");
        }

        values["master-model"] ??= "claude-opus-5-5";

        if (values["master-oss"] !== undefined && values["master-host"] !== "codex") {
            throw new Error("--master-oss names a local model for Codex: add --master-host codex.");
        }

        if (values["codex-home"] !== undefined && (values["master-host"] !== "codex" || !existsSync(values["codex-home"]))) {
            throw new Error("--codex-home names a Codex home that exists, signed in, for Codex as the master: add --master-host codex.");
        }

        if (values["master-oss"] !== undefined && values.moments) {
            throw new Error("With --master-oss each turn starts a new rpg server, with no page to do the moments on: leave --moments out.");
        }

        if (values.check && (values.from || values.questionnaire || values["master-oss"] !== undefined)) {
            throw new Error("--check looks at a campaign made by hand, for the table's master: leave out --from, --questionnaire and --master-oss.");
        }

        if (missing.length > 0) {
            throw new Error(`Missing ${missing.map((name) => `--${name}`).join(", ")}.`);
        }

        if (notCounts.length > 0 || !(Number(values.budget) > 0)) {
            throw new Error("--session, --max and --hard take a whole number from 1, --budget a number of dollars above 0.");
        }

        if (notFiles.length > 0) {
            throw new Error(notFiles.map((name) => `--${name} ${values[name]}: no such file.`).join(" "));
        }

        values.session = values.from === undefined ? values.session ?? "1" : String(savedSession(values) + 1);
        values.from &&= resolve(values.from);
        return values;
    } catch (error) {
        fail(`${error.message}\n\n${usage}`);
    }
}

/** The number of the session a run from a save starts after, from its folder's name, such as 2 for session-2. */
function savedSession(values)
{
    const saved = Number(basename(resolve(values.from)).match(/^session-(\d+)$/)?.[1]);

    if (!(saved > 0) || !existsSync(values.from)) {
        throw new Error(`--from ${values.from}: give the session-N folder of an earlier run.`);
    }

    if (values.session !== undefined && Number(values.session) !== saved + 1) {
        throw new Error(`--from ${values.from} plays session ${saved + 1}: leave out --session.`);
    }

    return saved;
}

function record(folder, label, text)
{
    appendFileSync(join(folder, "dialogue.md"), `**${label}**\n\n${text}\n\n`);
}

function git(...args)
{
    return gitWith({}, ...args);
}

/** git with some variables of its own, such as another index. */
function gitWith(variables, ...args)
{
    const run = spawnSync("git", ["-C", repo, ...args], { encoding: "utf8", env: { ...environment, ...variables }, maxBuffer: 256 * 1024 * 1024 });

    if (run.status !== 0) {
        throw new Error(`git ${args.join(" ")} failed in ${repo}: ${run.stderr || run.error?.message}`);
    }

    return run.stdout.trim();
}

function npmText(command)
{
    const run = spawnSync(`npm ${command}`, { shell: true, encoding: "utf8", env: environment });

    if (run.status !== 0 || !run.stdout.trim()) {
        throw new Error(`npm ${command} failed: ${run.stderr || run.error?.message}`);
    }

    return run.stdout.trim();
}

function writeJson(path, value)
{
    writeFileSync(path, JSON.stringify(value, null, 2) + "\n");
}

function parseJson(text)
{
    try {
        return JSON.parse(text);
    } catch {
        return undefined;
    }
}

function isInside(path, folder)
{
    const fromFolder = relative(folder, path);
    return fromFolder === "" || (!fromFolder.startsWith("..") && !isAbsolute(fromFolder));
}

function isSame(path, other)
{
    return relative(path, other) === "";
}

function fail(message)
{
    console.error(`run-playtest: ${message}`);
    process.exit(1);
}
