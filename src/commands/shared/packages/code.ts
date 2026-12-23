// The code of the campaign's packages, its game system's and its extensions', with one contract (D-63, D-428, D-436, D-514): their commands, what they do
// when time passes, and the game they reach it through.
import { join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { parse, stringify } from "yaml";
import { z } from "zod";
import { campaignFileName, campaignKind, findCampaign, readTextSetting, requireCampaign } from "../../../campaign/index.ts";
import type { CardAsked, Context } from "../../../core/context.ts";
import { installedFromFolder, realPath } from "../../../core/files.ts";
import { type Formula, parseFormula } from "../../../core/formula/index.ts";
import { appendLogEntry } from "../../../core/log.ts";
import type { Asked, Asking, ButtonWords, Game, GameMoment, GamePage, GameView, PackageCode, PackageCommand, PackageEntry, Rolled, RollFor, WidgetText, WidgetValue } from "../../../core/packages/api.ts";
import type { Problem } from "../../../core/problem.ts";
import { type Command, commandLineFieldProblem, defineCommand } from "../../../core/registry.ts";
import { importAnew } from "../../../core/reload.ts";
import { files, isInside } from "../../../core/store.ts";
import { sameName, sameWord, valueNamed } from "../../../core/text.ts";
import { getVersion } from "../../../core/version.ts";
import { readCounter } from "../../../counters/index.ts";
import { rollDice } from "../../../dice/index.ts";
import { withEffect } from "../../../effects/index.ts";
import { type CodePackage, type Extension, type ExtensionWords, wordIn } from "../../../extensions/index.ts";
import {
    carriesNamed,
    concernsPlayer,
    environmentAt,
    hidesSections,
    holdingFields,
    introductionText,
    isInParty,
    isPartyMember,
    isPlayerCharacter,
    locate,
    type Page,
    pagesWithName,
    pagesWithNameOrAlias,
    parsePageReference,
    playerCharacters,
    readEntry,
    systemPageNamed,
    textsIn,
    withLinksAsWords,
    withoutComments,
    withoutSecretBlocks,
    withoutUnreadSecrets,
    type World,
} from "../../../pages/index.ts";
import type { Scene } from "../../../scene/index.ts";
import { type GameSystem, givenCode, loadSystemCode, systemHasCode, systemPackage, systemPageModule } from "../../../systems/index.ts";
import { formatGameDate, type GameDate } from "../../../time/index.ts";
import { change } from "../../change/change.ts";
import { writePackageFields } from "../../write/write.ts";
import { isCheckDice } from "../asking/options.ts";
import { askedRoll } from "../asking/roll.ts";
import { type Button, type Told, tonesOf } from "../asking/told.ts";
import type { AskResult } from "../asking/types.ts";
import { playedOnly } from "../campaign/play-only.ts";
import { campaignSystem, campaignSystemWords, campaignWorld } from "../campaign/world.ts";
import { type Knowledge, knowsPage, playerKnowledge } from "../characters/knowledge.ts";
import { checkEffectsReadable, saveEffects } from "../scene/effects.ts";
import { behindTheScreen, sealHiddenRoll } from "../scene/master-rolls.ts";
import { keepingConditionNote } from "../scene/reminders.ts";
import { copyName, copyPage, copyPlace, readOpenScene, sceneMembers } from "../scene/scene.ts";
import { effectiveFields, effectsOf } from "../sheet/effect-layer.ts";
import { formulaValue } from "../sheet/formula-scope.ts";
import { hasSheet } from "../sheet/system-fields.ts";
import { calendarDayOf, newDatedLogEntry, presentDate } from "../time/time.ts";
import { campaignExtensions, packageWords, runsCode } from "./extensions.ts";
import { gated } from "./stops.ts";
import { widgetCard } from "./widgets.ts";

/** The folder of the campaign where a package keeps its own files, its state among them (D-433, D-436): an extension's, or its game system's. */
const extensionsFolderName = "extensions";

/** The longest description a command of a package may give the master, in words (D-441): it is read in every chat. */
const descriptionWords = 150;
// The longest a package's timePassed may take, a question to the player included: past it, or after the call is stopped, the time has passed all the same.
const longestPackageWait = 10 * 60 * 1000;

/** The packages that bring code to the campaign (D-514): its game system first, then its extensions in the order campaign.yaml lists them. */
export function campaignPackages(root: string, context: Context): CodePackage[]
{
    const system = campaignSystemPackage(root, context);
    return [...(system === undefined ? [] : [system]), ...campaignExtensions(root, context).extensions];
}

/** The campaign's game system as a package of the campaign (D-514): its package.json's name and version, or, for one that is data alone, its name and the engine's version. */
export function campaignSystemPackage(root: string, context: Context): CodePackage | undefined
{
    const system = campaignSystem(root, context);
    return system === undefined ? undefined : systemCodePackage(system);
}

/** A package as messages name it: the game system 5e, the extension weather. */
export function packageLabel(code: CodePackage): string
{
    return `${code.kind === "system" ? "game system" : "extension"} ${code.name}`;
}

/**
 * The commands of the campaign's packages whose code may run (D-63, D-428, D-441), as commands of rpg-engine: each runs with the game of D-436 and gives the
 * master its text; by name, the package and version that give it, so that a server knows when another takes its place.
 */
export async function packageCommands(root: string, context: Context): Promise<{ commands: Command[]; sources: Record<string, string>; problems: Problem[]; }>
{
    const taken = await engineCommandNames();
    const commands: Command[] = [];
    const sources: Record<string, string> = {};
    const problems: Problem[] = [];

    for (const code of campaignPackages(root, context)) {
        try {
            const own: Command[] = [];
            const given = await packageCode(code, context);

            for (const command of given?.commands ?? []) {
                own.push(asCommand(code, command, [...taken, ...commands.map((other) => other.name), ...own.map((other) => other.name)]));
            }

            commands.push(...own);
            own.forEach((command) => (sources[command.name] = `${code.package}@${code.version}#${installs}`));
            refused.delete(codeKey(code));
        } catch (error) {
            problems.push(codeProblem(code, error));
            refused.set(codeKey(code), firstLine(error));
        }
    }

    // A campaign for writing has no commands of its extensions, which play the game; their code's problems still show (D-627).
    return campaignKind(root) === "writing" ? { commands: [], sources: {}, problems } : { commands, sources, problems };
}

/** The names of a package's commands, its code loaded and checked as the campaign would use it; it throws what keeps it from being used. */
export async function packageCommandNames(code: CodePackage, context: Context): Promise<string[]>
{
    const taken = await engineCommandNames();
    const names: string[] = [];

    for (const command of (await packageCode(code, context))?.commands ?? []) {
        names.push(asCommand(code, command, [...taken, ...names]).name);
    }

    return names;
}

/** Tells the loader npm has just installed: code installed again at the same version is read anew. */
export function packagesInstalled(): void
{
    installs += 1;
}

/** What keeps the code of the campaign's packages from being used, for validate and status: it loads them. */
export async function packageCodeProblems(root: string, context: Context): Promise<Problem[]>
{
    return [...(await packageCommands(root, context)).problems, ...packageStateProblems(root, context)];
}

/**
 * What the campaign's packages say after time passed from one date to another, or as the game starts, when both are the same (D-436). The time has passed
 * whatever they do: one that fails says so in its line, never in place of the output.
 */
export async function timePassedLines(root: string, context: Context, from: GameDate, to: GameDate): Promise<string[]>
{
    const lines: string[] = [];

    for (const code of campaignPackages(root, context)) {
        try {
            const given = await packageCode(code, context);

            if (given?.timePassed !== undefined) {
                // Its own stop, which the cap and the call's own stop both give: past either, its game writes nothing more.
                const own = new AbortController();
                const signal = context.signal === undefined ? own.signal : AbortSignal.any([context.signal, own.signal]);
                const game = gameOf(root, { ...context, signal }, code);
                const said: unknown = await withinCall(given.timePassed({ from: momentOf(root, context, from), to: momentOf(root, context, to) }, game), signal, () => own.abort());

                if (said !== undefined && (!Array.isArray(said) || !said.every((line) => typeof line === "string"))) {
                    throw new Error("its timePassed gave no list of lines, which is what it gives");
                }

                lines.push(...cappedLines(code, (said ?? []) as string[]));
            }
        } catch (error) {
            // One line: the master reads it among others; a call the player stopped is no fault of the package's.
            lines.push(
                error instanceof StoppedCall
                    ? `The ${packageLabel(code)} gave nothing before the call was stopped. The time did pass: do not advance again.`
                    : `The ${packageLabel(code)} failed after the time passed: ${firstLine(error)}. The time did pass: do not advance again; validate says how to fix it.`,
            );
        }
    }

    return lines;
}

/**
 * The code of a package, when it may run (D-441, D-514): an extension's module's default export, given the kit, loaded as it is first needed; a game system's
 * as the engine loaded it when it started. It throws why a system's code is not there.
 */
export async function packageCode(code: CodePackage, context: Context): Promise<PackageCode | undefined>
{
    if (isExtension(code)) {
        return await extensionCode(code);
    }

    const loaded = context.systemCode?.[code.name];

    // What broke it, without the fix the master reads after a change: the problem says its own.
    if (loaded !== undefined && "problem" in loaded) {
        throw new Error(loaded.problem);
    }

    const state = systemCode(code, context);

    if (typeof state === "string") {
        throw new Error(`it ${state}`);
    }

    return state;
}

/**
 * A package's code as loaded already, for the hooks the commands call at once (D-448, D-514): its code, or why it is not there; undefined where it brings none
 * or does not run. An extension's is there once its import has ended, as an entry starts or as its commands were read; one whose commands are refused is not.
 */
export function loadedCode(code: CodePackage, context: Context): PackageCode | string | undefined
{
    if (!isExtension(code)) {
        return systemCode(code, context);
    }

    const url = extensionAddress(code);
    const left = refused.get(codeKey(code));

    if (url === undefined) {
        return undefined;
    }

    return left !== undefined ? `is left out (${left}): validate says how to fix it` : ready.get(url) ?? `is not loaded yet: ${loadAgain(context)}`;
}

/**
 * Loads the code of the campaign's packages, as an entry that calls their hooks starts (D-514), and again after package installs one: their hooks are called at
 * once, never waiting for an import. What keeps one from being used is kept for its hooks, and left to validate.
 */
export async function loadCampaignCode(context: Context): Promise<void>
{
    try {
        const root = findCampaign(context.folder);

        if (root !== undefined) {
            await packageCommands(root, context);
        }
    } catch {
        // A campaign that does not read loads nothing: the command says why.
    }
}

/**
 * The code of the campaign's game system when this process has not loaded it, as one installed in the chat that plays it (D-513 (1)): new to the process, it
 * is imported now, with the commands of the campaign's packages; a system loaded already, refused or broken, stays as it was.
 */
export async function loadNewSystemCode(context: Context): Promise<void>
{
    let system: GameSystem | undefined;

    // A campaign or a system that does not read loads nothing: the commands say why.
    try {
        const root = findCampaign(context.folder);
        system = root === undefined ? undefined : campaignSystem(root, context);
    } catch {
        return;
    }

    if (system === undefined || context.systemCode === undefined || context.systemCode[system.name] !== undefined || !systemHasCode(system.folder)) {
        return;
    }

    const loaded = (await loadSystemCode(context.systemFolders))[system.name];

    if (loaded !== undefined) {
        context.systemCode[system.name] = loaded;
        await loadCampaignCode(context);
    }
}

/** A package's lines for the master, cut at the most it may say in one call, with a line that says so. */
export function cappedLines(code: CodePackage, lines: string[]): string[]
{
    const kept: string[] = [];
    let length = 0;

    for (const line of lines) {
        if (kept.length === mostLines || length + line.length > mostCharacters) {
            return [...kept, `The ${packageLabel(code)} said more: cut.`];
        }

        kept.push(line);
        length += line.length;
    }

    return kept;
}

/**
 * The game as a package's code reaches it (D-436, D-505, D-514): what a widget reads, the dice, asking the player, its own state, the fields it may write and
 * the log; nothing else is written. A command's or time's game writes nothing once the call is stopped (ASK-9); a hook's finishes what the engine began.
 */
export function gameOf(root: string, context: Context, code: CodePackage, options: { asked?: AskedInCommand; hook?: boolean; } = {}): Game
{
    const view = gameViewOf(root, context, code);
    const asked = options.asked ?? {};

    const live = (): void => {
        if (options.hook !== true && context.signal?.aborted === true) {
            throw new Error("The call was stopped: nothing more is written.");
        }
    };

    return {
        ...view,
        roll: (notation, by) => {
            if (by !== undefined) {
                live();
                return rollFor(root, context, notation, by, (text) => packageText(root, code, text));
            }

            const rolled = rollDice(notation, { random: context.random });
            return { notation: rolled.notation, total: rolled.total, faces: rolled.faces, dice: rolled.dice, text: rolled.text };
        },
        set: (page, values, why) => {
            live();
            setPackageFields(root, context, code, page, values, why);
        },
        addEffect: (page, effect, why) => {
            live();
            return addEffect(root, context, page, effect, why);
        },
        endEffect: (page, effect, why) => {
            live();
            return endEffect(root, context, page, effect, why);
        },
        change: (page, field, amount, why) => {
            live();
            // By, to or spend alone, as the kit's types say: never a recipe or faces, which code written by hand could slip in.
            const { by, to, spend } = amount as { by?: unknown; to?: unknown; spend?: unknown; };
            const result = playedOnly(change).run(change.input.parse({ page, field, by, to, spend, why }), context);

            if (result instanceof Promise) {
                throw new Error("game.change changes a counter or money at once: give it by, to or spend. Nothing changed.");
            }

            return change.format(result);
        },
        ask: (wanted) => {
            // Refused at once, never as a promise a hook lets go.
            if (options.hook === true) {
                throw new Error("ask waits for the player, and a hook is called at once, never waiting: ask from a command of the package instead.");
            }

            return (async () => {
                live();
                const { who, question, check, notation, target } = wanted;
                const told = toldOf(root, context, code, wanted, who);
                asked.card = told.card ?? asked.card;
                const checks = [{ label: packageText(root, code, check.trim()), notation }];
                // Its own rolled hook knows the roll by its check as written here (D-505).
                const mine = { ...told, asker: { package: code.package, check } };
                const result = await askedRoll(root, context, askedQuestion(packageText(root, code, question), check, notation), checks, who, mine, target);

                // What the core's ask would tell the master after the roll, the hooks' lines too, for the command's text.
                if (result.kind === "roll") {
                    asked.notes = [...(asked.notes ?? []), ...[result.knowledge, ...(result.notes ?? [])].filter((line) => line !== undefined)];
                }

                return askedOf(result);
            })();
        },
        state: {
            read: view.state.read,
            write: (value) => {
                live();
                files().write(statePath(root, code), `# The state of the ${code.kind === "system" ? "game system" : "extension"} ${code.package}, kept by its code.\n${stringify(value, { lineWidth: 0 })}`);
            },
        },
        log: (text, visibility = "hidden") => {
            live();
            // An extension's line as it always was; a system's of its own kind.
            const entry = code.kind === "system" ? newDatedLogEntry(root, context, "system", visibility, { system: code.name, text }) : newDatedLogEntry(root, context, "extension", visibility, { extension: code.name, text });
            appendLogEntry(root, entry);
        },
    };
}

/**
 * The game as a widget of a package reads it (D-502, D-505): the time, where the party is and who is in it, a page, the scene, the campaign's settings and the
 * package's state.
 */
export function gameViewOf(root: string, context: Context, code: CodePackage): GameView
{
    return {
        now: () => {
            const now = presentDate(root);
            return now === undefined ? undefined : momentOf(root, context, now);
        },
        calendarDay: (day) => calendarDayOf(root, context, day),
        units: () => (readTextSetting(root, "units") === "imperial" ? "imperial" : "metric"),
        party: () => {
            const world = campaignWorld(root, context);
            const player = playerCharacters(world).find(isInParty);
            return player === undefined
                ? undefined
                : {
                    places: locate(world, player).chain.filter((page) => page.type === "place").map((page) => page.name),
                    environment: Object.fromEntries(environmentAt(world, player).map(({ entry }) => [entry.name, entry.value])),
                    members: world.pages.filter(isInParty).map((page) => ({ name: page.name, pc: isPlayerCharacter(page), sheet: hasSheet(world, page) })),
                };
        },
        page: (name) => {
            const world = campaignWorld(root, context);
            const scene = readOpenScene(root).scene;
            const copy = sceneCopyOf(world, scene, name);
            const found = copy === undefined ? pagesWithNameOrAlias(world, name) : [copy];
            // A page of the campaign wins over the system's by the same name.
            const system = found.length === 0 ? systemPageNamed(world, name) : undefined;
            const page = system ?? (found.length === 1 ? found[0] : undefined);
            return page === undefined ? undefined : gamePage(root, world, page, campaignSystemWords(root, context), page === copy ? scene : undefined);
        },
        scene: () => {
            const scene = readOpenScene(root).scene;
            return scene === undefined ? undefined : {
                title: scene.title,
                ...(scene.opened === undefined ? {} : { opened: scene.opened }),
                ...(scene.round === undefined ? {} : { round: scene.round }),
                ...(scene.turn === undefined ? {} : { turn: scene.turn }),
                with: sceneMembers(scene),
                ...(scene.order === undefined ? {} : { order: [...scene.order] }),
                ...(scene.hostile === undefined ? {} : { hostile: [...scene.hostile] }),
            };
        },
        setting: (name) => readTextSetting(root, name),
        // A name in the campaign's language is the system's by its words, Prono its Prone (D-403).
        sameName: (one, other) => sameWord(one, other, campaignSystemWords(root, context)),
        state: { read: () => readPackageState(root, code) },
    };
}

/**
 * How a package's code words a roll it asks (D-507): its buttons and its rule translated, what its faces mean and how they turned out, and the card of its
 * widget, read for its key and whose roll it is, refused when the package has no widget by that name.
 */
export function toldOf(root: string, context: Context, code: CodePackage, wanted: Asking, who?: string): Told
{
    const words = (text: WidgetText): string => packageText(root, code, text);
    const button = (given: ButtonWords): Button => (typeof given === "object" && "label" in given ? { name: words(given.label), note: words(given.note) } : { name: words(given) });
    const { roll, decline, rule, card, says, tones } = wanted;

    if (card !== undefined && !code.widgets.some((widget) => widget.name === card.widget)) {
        const its = code.widgets.length === 0 ? "it declares none" : `its own are ${code.widgets.map((widget) => widget.name).join(", ")}`;
        throw new Error(`The ${packageLabel(code)} asks in the card of a widget ${card.widget} it does not have: ${its}. Nothing was asked.`);
    }

    return {
        ...(roll === undefined ? {} : { roll: button(roll) }),
        ...(decline === undefined ? {} : { decline: decline === false ? false : button(decline) }),
        ...(rule === undefined ? {} : { rule: words(rule) }),
        ...(card === undefined ? {} : { card: { widget: `${code.name}.${card.widget}`, key: card.key, shows: () => widgetCard(root, context, code, card.widget, card.key, who) } }),
        ...(says === undefined ? {} : { says: (faces: number[]) => words(says(faces)) }),
        ...(tones === undefined ? {} : { tones }),
    };
}

/** The name a package's code gives a roll it would ask, as the player sees it: its roll button's words, else the title of the widget whose card asks it. */
export function askedName(root: string, code: CodePackage, wanted: Asking): string | undefined
{
    if (wanted.roll !== undefined) {
        return packageText(root, code, typeof wanted.roll === "object" && "label" in wanted.roll ? wanted.roll.label : wanted.roll);
    }

    const widget = wanted.card === undefined ? undefined : code.widgets.find((one) => one.name === wanted.card?.widget);
    return widget === undefined ? undefined : packageText(root, code, widget.title);
}

/** The first line of what went wrong, without its last stop, for a line among others. */
export function firstLine(error: unknown): string
{
    return (error instanceof Error ? error.message : String(error)).split("\n")[0].replace(/[:.]$/, "");
}

/**
 * A system's code as the engine loaded it, or why it is not there: not loaded, loaded at another version than the one installed now, refused or broken; undefined
 * when it brings none.
 */
/** Whether a package's code is refused, as another's without the player's yes, one made for another API or with commands refused: said once, not at each call. */
export function codeRefused(code: CodePackage, context: Context): boolean
{
    const loaded = context.systemCode?.[code.name];
    return isExtension(code) ? refused.has(codeKey(code)) : loaded !== undefined && "refused" in loaded;
}

/** Why an extension's code is left out, its commands refused or its import failed, once it was loaded; undefined when it is not, or not loaded yet. */
export function extensionCodeRefusal(extension: Extension): string | undefined
{
    return refused.get(codeKey(extension));
}

/** The names of rpg-engine's own commands, which no package's command may take; read when needed, as the list of commands holds this module. */
async function engineCommandNames(): Promise<string[]>
{
    return (await import("../../index.ts")).commands.map((command) => command.name);
}

/** The most a package says in one call, after the engine's writes or as time passes, in lines and in characters; what is more is cut, with a line. */
const mostLines = 5;

const mostCharacters = 600;

/** A package that is an extension. */
function isExtension(code: CodePackage): code is Extension
{
    return code.kind === "extension";
}

function systemCodePackage(system: GameSystem): CodePackage
{
    const own = systemPackage(system.folder);
    const page = systemPageModule(system.folder);
    return {
        kind: "system",
        package: own === undefined || own.package === "" ? system.name : own.package,
        name: system.name,
        version: own?.version ?? getVersion(),
        folder: system.folder,
        title: system.title,
        language: system.language,
        icons: system.icons,
        widgets: system.widgets,
        figures: system.figures,
        ...(page === undefined ? {} : { page: page.file }),
        linked: installedFromFolder(system.folder),
    };
}

/** A command of a package as a command of rpg-engine, refused when its name is not the package's or is taken, or its description is too long. */
function asCommand(code: CodePackage, command: PackageCommand, taken: string[]): Command
{
    checkCommandShape(command);
    const name = command.name.trim();
    const words = command.description.split(/\s+/).length;

    if (name !== code.name && !name.startsWith(`${code.name}-`)) {
        throw new Error(`its command ${name} must be named ${code.name}, or start with ${code.name}-`);
    }

    if (taken.includes(name)) {
        throw new Error(`its command ${name} has the name of another command`);
    }

    if (words > descriptionWords) {
        throw new Error(`its command ${name} has a description of ${words} words, and ${descriptionWords} at most are read`);
    }

    return gated(defineCommand({
        name,
        description: command.description,
        group: "game",
        input: command.input,
        readOnly: command.readOnly,
        positionals: command.positionals,
        waitsForPlayer: command.needsPlayer,
        forPlayer: command.player === true,
        async run(input, called)
        {
            const campaign = requireCampaign(called.folder);
            const asked: AskedInCommand = {};

            try {
                const text: unknown = await command.run(input, gameOf(campaign, called, code, { asked }));

                if (typeof text !== "string") {
                    throw new Error(`The extension ${code.package}'s command ${name} gave no text: a command gives the master its answer as text. Tell its author.`);
                }

                return { text: [text, ...(asked.notes ?? [])].join("\n") };
            } finally {
                // The card of its last question, as it is after the dice, read once the call ends, however it ends (D-507).
                if (asked.card !== undefined) {
                    called.page?.cardEnded?.(asked.card);
                }
            }
        },
        format: (result) => result.text,
    }));
}

/** What a command's game.ask left for after it: the card of its last question, and the lines the core's ask would add after each roll. */
export interface AskedInCommand
{
    card?: CardAsked;
    notes?: string[];
}

/** A call the player stopped while a package's code had not answered. */
class StoppedCall extends Error
{}

/** What a package's code gives, unless the call is stopped first or it takes longer than any answer of the player's should: then why not. */
async function withinCall<T>(work: T | Promise<T>, signal: AbortSignal | undefined, giveUp: () => void): Promise<T>
{
    // Never a rejection that nothing handles, when it ends after the call went on without it.
    Promise.resolve(work).catch(() => undefined);
    let timer: NodeJS.Timeout | undefined;
    let abort = (): void => undefined;
    const stopped = new Promise<never>((_, refuse) => {
        timer = setTimeout(() => {
            refuse(new Error(`it gave nothing for ${longestPackageWait / 60_000} minutes`));
            giveUp();
        }, longestPackageWait);
        abort = () => refuse(new StoppedCall("the call was stopped before it gave anything"));

        if (signal?.aborted === true) {
            abort();
        }

        signal?.addEventListener("abort", abort, { once: true });
    });

    try {
        return await Promise.race([Promise.resolve(work), stopped]);
    } finally {
        clearTimeout(timer);
        signal?.removeEventListener("abort", abort);
    }
}

/** A package's command as its code must give it, for an author who writes it by hand: refused with the shape it takes. */
function checkCommandShape(command: PackageCommand): void
{
    const given = command as Partial<Record<keyof PackageCommand, unknown>>;
    const name = typeof given.name === "string" ? given.name.trim() : "";

    if (name === "") {
        throw new Error("a command has no name: give each command a name, the package's or one starting with it");
    }

    if (typeof given.description !== "string" || given.description.trim() === "") {
        throw new Error(`its command ${name} has no description: give it one, written for an AI`);
    }

    if (!(given.input instanceof z.ZodObject)) {
        throw new Error(`its command ${name} gives its input in another shape: give it as z.object({...}), with the z the kit gives`);
    }

    if (typeof given.run !== "function") {
        throw new Error(`its command ${name} has no run: give it run(input, game), which gives its answer as text`);
    }

    // A field the command line would read as something else is refused at once, never lost when the command runs.
    const positionals = Array.isArray(given.positionals) ? given.positionals : [];
    const problem = Object.keys(given.input.shape).map((field) => commandLineFieldProblem(`its command ${name}`, field, positionals.includes(field))).find((found) => found !== undefined);

    if (problem !== undefined) {
        throw new Error(problem.replace(/: rename it\.$/, ": rename it"));
    }
}

// The code of each extension, by its file and version, loaded once for the process: an import is never undone, a new version is another. What each gave,
// once loaded, is kept apart too, for the hooks the commands call at once.
const loaded = new Map<string, Promise<PackageCode | undefined>>();

const ready = new Map<string, PackageCode>();

// Why the code of a package at a version and its installs is left out, as its commands are refused: its hooks are not called.
const refused = new Map<string, string>();

let installs = 0;

/** An extension's code, when it may run (D-441): its module's default export, given the kit; where the engine runs from its source, as in the tests, from its own. */
function extensionCode(extension: Extension): Promise<PackageCode | undefined>
{
    const url = extensionAddress(extension);

    if (url === undefined) {
        return Promise.resolve(undefined);
    }

    const code = loaded.get(url) ?? importAnew(url, realPath(extension.folder)).then((module: { default?: unknown; }) => {
        if (typeof module.default !== "function") {
            throw new Error(`its code, ${url.replace(/\?.*$/, "")}, has no default export that gives its commands`);
        }

        const given = givenCode((module.default as PackageEntry)({ z }), fileURLToPath(url.replace(/\?.*$/, "")));
        ready.set(url, given);
        return given;
    });
    loaded.set(url, code);
    return code;
}

/** A package at its version and the installs so far, as what is kept of its code is keyed. */
function codeKey(code: CodePackage): string
{
    return `${code.package}@${code.version}#${installs}`;
}

function systemCode(code: CodePackage, context: Context): PackageCode | string | undefined
{
    if (!systemHasCode(code.folder)) {
        return undefined;
    }

    const loaded = context.systemCode?.[code.name];

    if (loaded === undefined) {
        return `is not loaded: ${loadAgain(context)}`;
    }

    if (loaded.version !== undefined && loaded.version !== code.version) {
        return `is loaded at version ${loaded.version}, and ${code.version} is installed now: ${loadAgain(context)}`;
    }

    if ("refused" in loaded) {
        return loaded.refused;
    }

    if (!("problem" in loaded)) {
        return loaded.code as PackageCode;
    }

    // A table does not end for code that cannot load: started again before the fix, it would end again.
    const again = context.codeOutdated === undefined ? "start the MCP server again" : "start the campaign's table again once it ended, as it does after a while with no chat and no page";
    return `cannot load (${loaded.problem}): install it again with package install ${code.name}, or run npm run build in its repository, then ${again}`;
}

/**
 * What loads a package's code again, the code on disk being another than the one this process loaded: a new server, as for a new chat; at a campaign's table,
 * which keeps its code for every chat, the table started again, which it is told so that it ends once no call runs (D-582).
 */
function loadAgain(context: Context): string
{
    if (context.codeOutdated === undefined) {
        return "start the MCP server again (/mcp in Claude Code), or open a new chat";
    }

    context.codeOutdated();
    // The dashboard's chat sends the player nowhere: the page offers to open the campaign again once its table ended (D-658).
    return "the campaign's table ends by itself once no call is running, and its page then offers the player to open the campaign again, which loads it: "
        + "tell them so in one line out of the game, naming no command";
}

/** The address an extension's code is imported from, for its version and the installs so far; undefined when its code does not run. */
function extensionAddress(extension: Extension): string | undefined
{
    const source = join(extension.folder, "src", "index.ts");
    const entry = !runsCode(extension) ? undefined : import.meta.url.endsWith(".ts") && files().exists(source) ? source : extension.code;
    // By its real path, as Node would resolve it: a package linked from a folder of the player's is read from that folder, its own settings beside it.
    return entry === undefined ? undefined : `${pathToFileURL(realPath(entry)).href}?v=${encodeURIComponent(extension.version)}&installs=${installs}`;
}

/** A game date as the API gives it: as written, its day and minute, and its day of the calendar. */
function momentOf(root: string, context: Context, date: GameDate): GameMoment
{
    const calendar = calendarDayOf(root, context, date.day);
    return { date: formatGameDate(date), day: date.day, ...(date.minute === undefined ? {} : { minute: date.minute }), ...(calendar === undefined ? {} : { calendar }) };
}

function statePath(root: string, code: CodePackage): string
{
    return join(root, extensionsFolderName, code.name, "state.yaml");
}

/** A package's state as its code reads it; it throws, naming the file and how to fix it, when the file does not read. */
function readPackageState(root: string, code: CodePackage): unknown
{
    const read = parsedState(root, code);

    if (read.problem !== undefined) {
        throw new Error(`${read.problem.path} does not read: ${read.problem.message} Fix: ${read.problem.fix}.`);
    }

    return read.value;
}

/** The packages' state files that do not read, which only their code reads, for validate. */
function packageStateProblems(root: string, context: Context): Problem[]
{
    return campaignPackages(root, context).flatMap((code) => parsedState(root, code).problem ?? []);
}

function parsedState(root: string, code: CodePackage): { value: unknown; problem?: undefined; } | { problem: Required<Problem>; }
{
    try {
        return { value: parse(files().text(statePath(root, code)) ?? "null") as unknown };
    } catch (error) {
        const fix = `correct it by hand, or delete it for the ${packageLabel(code)} to start its state again`;
        return { problem: { path: `${extensionsFolderName}/${code.name}/state.yaml`, message: `${firstLine(error)}.`, fix } };
    }
}

/**
 * A page as a package reads it (D-505): in the party or not, the player's or not, its fields as show gives them, effects and what the system works out included;
 * an effect it has by the system's name or its word in the campaign's language (D-403); `copyIn`, the open scene, when the page is a copy in it.
 */
function gamePage(root: string, world: World, page: Page, words: Record<string, string> | undefined, copyIn?: Scene): GamePage
{
    const fields = effectiveFields(world, page);
    return {
        name: page.name,
        party: isPartyMember(page),
        pc: isPlayerCharacter(page),
        value: (field) => plainValue(valueNamed(fields, field)),
        counter: (field) => {
            const counter = readCounter(valueNamed(fields, field));
            return counter === undefined ? undefined : { value: counter.value, ...(counter.max === undefined ? {} : { max: counter.max }) };
        },
        has: (effect) => effectsOf(page).some((one) => sameWord(effect, one.name, words)),
        carries: (thing) => carriesNamed(world, page, thing, (one, other) => sameWord(one, other, words)),
        formula: (text) => {
            let formula: Formula;

            try {
                formula = parseFormula(text);
            } catch (error) {
                throw new Error(`The formula ${text} does not read: ${error instanceof Error ? error.message : String(error)} Write it as the game system's computed fields are written.`);
            }

            return formulaValue(world, fields, formula);
        },
        text: () => publicText(world, page),
        inside: () => (copyIn === undefined ? locate(world, page).chain : copyHolders(world, copyIn, page.name)).map((holder) => holder.name),
        holds: () => heldEntries(world, page),
        known: () => {
            const knowledge = playerKnowledgeOn(root, world);
            // A copy is known as the map names it: by its creature (D-325).
            const shown = copyIn === undefined ? page : pagesWithName(world, parsePageReference(copyIn.copies[page.name].creature).name)[0];
            return knowledge !== undefined && shown !== undefined && knowsPage(knowledge, shown);
        },
    };
}

/**
 * What the player characters know of this world (VIEW-2, VIEW-12), worked out once for it, as the store keeps the world: until a file of the campaign changes,
 * the log and the open scene among them, which the store forgets it at.
 */
function playerKnowledgeOn(root: string, world: World): Knowledge | undefined
{
    const campaign = resolve(root);
    const dependsOn = (path: string): boolean => path === campaign || isInside(campaign, path) || isInside(path, campaign);
    // By world: a page read before a write keeps the world it was read on, and the knowledge that names its pages.
    const known = files().remember(`player knowledge ${campaign}`, dependsOn, () => new WeakMap<World, { knowledge: Knowledge | undefined; }>());
    let kept = known.get(world);

    if (kept === undefined) {
        kept = { knowledge: playerKnowledge(root, world) };
        known.set(world, kept);
    }

    return kept.knowledge;
}

/** What holds a copy of the open scene (CON-3): the place it stands in, then the places that hold that one; none when the scene is in no place. */
function copyHolders(world: World, scene: Scene, copy: string): Page[]
{
    const place = copyPlace(world, scene, copy);
    return place === undefined ? [] : [place, ...locate(world, place).chain];
}

/**
 * A page's own text as anyone reading it sees it (D-542, LNK-2): translated where the system has it, without secrets, comments, or links but as their words; of
 * someone not of the party, the introduction alone (VIEW-3).
 */
function publicText(world: World, page: Page): string
{
    const text = page.translated ?? page.body;
    const shown = hidesSections(world, page) ? introductionText(text) : withoutSecretBlocks(text);
    return withLinksAsWords(withoutComments(withoutUnreadSecrets(shown)), () => false).trim();
}

/** The copy in the open scene a name gives, as a page that derives from its creature (INH-14); undefined for none, and for a copy a page shares its name with. */
function sceneCopyOf(world: World, scene: Scene | undefined, name: string): Page | undefined
{
    try {
        const copy = copyName(world, scene, name);
        return scene === undefined || copy === undefined ? undefined : copyPage(copy, scene.copies[copy]);
    } catch {
        return undefined;
    }
}

/** A field's value as the API gives it: a number, text, or a list as text; undefined for anything else, as a map. */
function plainValue(value: unknown): number | string | string[] | undefined
{
    if (typeof value === "number" || typeof value === "string") {
        return value;
    }

    if (typeof value === "boolean") {
        return String(value);
    }

    return Array.isArray(value) ? value.map((item) => (typeof item === "object" && item !== null ? JSON.stringify(item) : String(item))) : undefined;
}

/** What a page holds, as GamePage.holds gives it: its container field (CON-1), then its deep lists (SYS-15); each thing by name, a stack with its count. */
function heldEntries(world: World, page: Page): { name: string; count?: number; }[]
{
    return holdingFields(world, page).flatMap((field) => textsIn(page.fields[field])).flatMap((entry) => {
        const read = readEntry(entry);
        return read.shape === "stack" ? [{ name: read.page, count: read.count }] : read.shape === "link" && read.section === undefined ? [{ name: read.page }] : [];
    });
}

/** The page a name, or an alias, gives alone; it throws, with nothing changed, when none or more than one has it. */
function onePage(world: World, name: string): Page
{
    const found = pagesWithNameOrAlias(world, name);

    if (found.length !== 1) {
        throw new Error(`${found.length === 0 ? `No page alone is named ${name}` : `${found.length} pages are named ${name}`}: give the name of one page of the campaign. Nothing changed.`);
    }

    return found[0];
}

/**
 * Sets fields on a page for a package's code, any field of any page (D-505, D-511), as write --set does: each under the name the game system with its additions
 * gives it, whatever the case it came in.
 */
function setPackageFields(root: string, context: Context, code: CodePackage, name: string, values: Record<string, number | string>, why: string): void
{
    const odd = Object.entries(values).find(([, value]) => typeof value !== "string" && (typeof value !== "number" || !Number.isFinite(value)));

    if (odd !== undefined) {
        throw new Error(`The ${packageLabel(code)} gave ${odd[0]} the value ${String(odd[1])}: give a number or text. Nothing changed.`);
    }

    const world = campaignWorld(root, context);
    const declared = Object.keys(world.system?.fields ?? {});
    writePackageFields(root, context, world, onePage(world, name), Object.fromEntries(Object.entries(values).map(([field, value]) => [sameName(declared, field) ?? field, value])), why);
}

/**
 * Adds an effect without end, for a package's code: the engine's notes on what it breaks of what one keeps; undefined when the page has it already, maybe in the
 * campaign's language (D-403).
 */
function addEffect(root: string, context: Context, name: string, effect: string, why: string): string[] | undefined
{
    const world = campaignWorld(root, context);
    const page = onePage(world, name);
    const words = campaignSystemWords(root, context);
    // Effects written by hand that do not read are never written over (EFF-12).
    checkEffectsReadable(page);

    if (effectsOf(page).some((one) => sameWord(effect, one.name, words))) {
        return undefined;
    }

    const keeping = keepingConditionNote(world, readOpenScene(root).scene, campaignSystem(root, context), page.name, effect, words);
    saveEffects(root, context, world, { page, copy: false }, withEffect(effectsOf(page), { name: effect, values: [] }, words));
    appendLogEntry(root, newDatedLogEntry(root, context, "effect-added", concernsPlayer(world, page) ? "public" : "hidden", { page: page.name, effect, why }));
    return keeping === "" ? [] : [keeping];
}

/** Ends an effect, for a package's code, by its name or the system's word for it in the campaign's language (D-403); whether the page had it. */
function endEffect(root: string, context: Context, name: string, effect: string, why: string): boolean
{
    const world = campaignWorld(root, context);
    const page = onePage(world, name);
    const words = campaignSystemWords(root, context);
    checkEffectsReadable(page);
    const effects = effectsOf(page);
    const ended = effects.filter((one) => sameWord(effect, one.name, words));

    if (ended.length === 0) {
        return false;
    }

    saveEffects(root, context, world, { page, copy: false }, effects.filter((one) => !ended.includes(one)));
    // The log names what the page had, as it was written.
    const visibility = concernsPlayer(world, page) ? "public" : "hidden";
    ended.forEach((one) => appendLogEntry(root, newDatedLogEntry(root, context, "effect-ended", visibility, { page: page.name, effect: one.name, why })));
    return true;
}

/**
 * A roll for who, as the master's for them (D-287, D-505): a line in the log, in view for the party and behind the screen for anyone else as master-rolls says;
 * the player's physical dice, given as their faces, always in view.
 */
function rollFor(root: string, context: Context, notation: string, by: RollFor, words: (text: WidgetText) => string): Rolled
{
    const rolled = rollDice(notation, by.values === undefined ? { random: context.random } : { values: by.values });
    const physical = by.values !== undefined;
    const hidden = !physical && behindTheScreen(root, context, by.who);
    const checked = by.check === undefined ? {} : { check: by.check };
    const says = by.says === undefined ? {} : { says: words(by.says(rolled.faces)) };
    const tones = tonesOf(by.tones?.(rolled.faces), rolled.faces);
    const entry = newDatedLogEntry(root, context, "roll", hidden ? "hidden" : "public", {
        notation: rolled.notation,
        total: rolled.total,
        result: rolled.text,
        ...says,
        ...tones,
        why: by.why,
        who: by.who,
        ...checked,
        physical,
        dice: rolled.dice,
    });

    if (hidden) {
        sealHiddenRoll(entry, rolled.text, context);
    }

    appendLogEntry(root, entry);
    return { notation: rolled.notation, total: rolled.total, faces: rolled.faces, dice: rolled.dice, text: rolled.text, id: entry.id, hidden };
}

/** Words of a package in the campaign's language, by its words as a widget's are, with their {names} filled; as written where its words lack them. */
function packageText(root: string, code: CodePackage, text: WidgetText): string
{
    let words: ExtensionWords | undefined;

    try {
        words = packageWords(code, readTextSetting(root, "language") ?? code.language);
    } catch {
        // Words that do not read leave the text as written, as validate says.
    }

    const { text: written, values } = typeof text === "string" ? { text, values: {} as Record<string, WidgetValue> } : text;
    return wordIn(words, written).replace(/\{(\w+)\}/g, (whole, name: string) => (Object.hasOwn(values, name) ? valueText(values[name]) : whole));
}

/** A value as plain text in a line of the log. */
function valueText(value: WidgetValue): string
{
    const unit = (given: string | undefined): string => (given === undefined ? "" : ` ${given}`);
    return typeof value === "number" || typeof value === "string" ? String(value) : "number" in value ? `${value.number}${unit(value.unit)}` : `${value.from}–${value.to}${unit(value.unit)}`;
}

/** The question of a roll asked, refused without words, a check's name or dice (ASK-2). */
function askedQuestion(question: string, check: string, notation: string): string
{
    if (question.trim() === "" || check.trim() === "" || !isCheckDice(notation)) {
        const dice = isCheckDice(notation) ? "" : `: ${notation} are no dice`;
        throw new Error(`Give ask the question, what is at stake either way, the check's name, such as Stealth, and its dice, such as 2d6+1${dice}. Nothing was asked.`);
    }

    return question.trim();
}

/** What ask answered, as a package's code gets it. */
function askedOf(result: AskResult): Asked
{
    switch (result.kind) {
        case "roll": {
            // How it went against the target given, when one was (ASK-16).
            const reached = result.target === undefined ? {} : { met: result.target.met, ...(result.target.natural === undefined ? {} : { natural: result.target.natural }) };
            return { rolled: { id: result.id, total: result.total, faces: result.faces, text: result.text, ...reached } };
        }

        case "changed":
            return { declined: true };
        case "said":
            return { said: result.words };
        default:
            return { inWords: "asked" in result ? result.asked : "", physical: result.kind === "physical" || result.kind === "dice in words" };
    }
}

function codeProblem(code: CodePackage, error: unknown): Problem
{
    const why = error instanceof Error ? error.message : String(error);
    const kind = code.kind === "system" ? "game system" : "extension";
    // The engine brings no system with code (D-513 (1)): a system's comes back with its package, as an extension's.
    const fix = `install it again, or another version, with package install ${code.name}`;
    return { path: campaignFileName, message: `The code of the ${kind} ${code.package} cannot be used: ${why}. Its commands are left out.`, fix };
}
