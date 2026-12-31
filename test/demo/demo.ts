// The demo campaigns of the dashboard (D-272), made the first time, then kept, so that rpg can change them from their folder. Not part of the tests. One plays
// free, the engine's own system, in tmp/dashboard-demo; the other the 5e of its repository beside this one, in tmp/dashboard-demo-5e, for the 5e's cards:
// the death saves and the hit dice (D-513 (1)).
import { appendFileSync, copyFileSync, existsSync, lstatSync, mkdirSync, readFileSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { parseDocument } from "yaml";
import { chosenPictureMaker } from "../../src/campaign/index.ts";
import { runCommandLine } from "../../src/cli/command-line.ts";
import { ask } from "../../src/commands/ask/ask.ts";
import { readLibraryHere } from "../../src/commands/shared/books/library-reader.ts";
import { makeSave } from "../../src/commands/shared/campaign/saves.ts";
import { view } from "../../src/commands/view/view.ts";
import { systemConfirm } from "../../src/confirm/index.ts";
import { type Context, defaultContext, type ServiceSignIn } from "../../src/core/context.ts";
import { downloadBytes } from "../../src/core/download.ts";
import { SessionStore } from "../../src/core/session-store.ts";
import { withFiles } from "../../src/core/store.ts";
import { elevenLabsPictures, hostPictures, hostWriter, memoryStore } from "../../src/helpers/index.ts";
import { npmPackages } from "../../src/packages/index.ts";
import { writeNote } from "../../src/player-notes/index.ts";
import { type Dashboard, startDashboard, type TurnSight } from "../../src/server/dashboard/index.ts";
import { removeLauncher, writeLauncher } from "../../src/server/launcher/place.ts";
import { type ResolvedMarks, storyMarks, turnSight } from "../../src/server/table/marks.ts";
import { loadSystemCode } from "../../src/systems/index.ts";
import { inPlay } from "../support.ts";
import { demoHosts, type DemoHostsState } from "./hosts.ts";
import { serveDemoLauncher } from "./launcher.ts";
import { demoMaster } from "./master.ts";
import { demoRealCity, writeDemoRealCity } from "./real-city.ts";

/** The game systems a demo plays: free, which the engine brings, or the 5e of its repository. */
export type DemoSystem = "free" | "5e";

/** What a demo is served with: the chat with a master of the demo's own, and a campaign still in its setup in place of the one in play. */
export interface DemoOptions
{
    /**
     * In place of true, a chat the campaign has to take up, which the demo takes up as the page comes: "resumed", cut as the game was closed;
     * "taken-up", whole; "taken-up-empty", with no flow kept, as an old chat.
     */
    chat?: boolean | "resumed" | "taken-up" | "taken-up-empty";
    setup?: boolean;
    /** With the demo's own launcher beside it, listing some campaigns, or none ("empty"): the campaign's page has the chat too, as at a table. */
    launcher?: boolean | "empty";
    /** The folder of a page built apart, served in place of the one `npm run build` makes: to look at a change without building over a page that is being played. */
    page?: string;
    /** How the AI apps of the chat and the launcher start (test/demo/hosts.ts). */
    hosts?: DemoHostsState;
    /** The party in Vallerana, a town west of Guadoscuro, with its quarters and its streets (CIT-1 to CIT-8), in place of the fight at the inn. */
    town?: boolean;
    /** The party on a floor of a palace near Guadoscuro, a floor below it unknown down known stairs, and a network of levels with no place (LVL-1 to LVL-6). */
    levels?: boolean;
    /** The party at the inn with no fight: Oda's tarots, out of play, and a hand of cards against Bertoldo with the innkeeper's (D-670); in the 5e, the Deck of Many Things. */
    cards?: boolean;
    /** A campaign for writing an adventure (D-627), in place of the one in play: its author's page, with no party, scene nor dice (AUT-6). */
    writing?: boolean;
    /** The party on a street of Guadoscuro, of carts and lanterns or of cars and street lamps (D-660), with two brigands, in place of the fight at the inn. */
    street?: "fantasy" | "modern" | undefined;
}

/** The folder of each demo campaign; the one still in its setup has its own, the one with the party in a town, on a palace's floor, on a street, and the one for writing. */
export function demoFolderOf(system: DemoSystem, setup = false, town = false, writing = false, levels = false, street?: "fantasy" | "modern", cards = false): string
{
    const name = setup ? "dashboard-demo-setup" : system === "free" ? "dashboard-demo" : "dashboard-demo-5e";
    const where = writing ? "-writing" : town ? "-town" : levels ? "-levels" : cards ? "-cards" : street !== undefined ? `-street-${street}` : "";
    return join(import.meta.dirname, "..", "..", "tmp", setup ? name : `${name}${where}`);
}

/** The demo of free, the engine's own system. */
export const demoFolder = demoFolderOf("free");

/** The 5e's repository, beside the engine's (D-506, D-514). */
export const fifthEditionRepository = resolve(import.meta.dirname, "..", "..", "..", "rpg-engine-5e");

/** Why the demo of the 5e cannot be made here, with what to do; undefined when its repository is beside the engine, built. */
export function fifthEditionMissing(): string | undefined
{
    if (!existsSync(join(fifthEditionRepository, "system.yaml"))) {
        return `the 5e's repository is not beside the engine (${fifthEditionRepository}): clone rpg-engine-5e there`;
    }

    return existsSync(join(fifthEditionRepository, "dist", "index.js")) ? undefined : `the 5e's repository is not built: run npm run build in ${fifthEditionRepository}`;
}

/** A question the demo asks as the master does with ask: checks or answers, the dice of a rest (ASK-14), or an attempt on a lock with the lockpicking extension (D-507). */
export type DemoQuestion = { question: string; options: string[]; } | { question: string; recipe: string; } | { question: string; pick: { deck: string; [key: string]: unknown; }; first?: object[]; } | {
    question: string;
    lock: string;
    check: string;
};

/** The choices the demos ask alike: a way to jump, and four ways past the captain. */
const demoChoices: DemoQuestion[] = [
    { question: "La passerella si spezza sotto di te: da che parte salti?", options: ["Verso la riva", "Verso la barca"] },
    {
        question: "Il capitano delle guardie vi sbarra la strada del ponte",
        options: ["Gli mostro il sigillo del vescovo", "Provo a corromperlo con le monete d'argento", "Torniamo indietro e cerchiamo il guado", "Lo sfido a duello davanti ai suoi uomini"],
    },
];

/**
 * The checks and the choices the demo asks in turn, of Ettore. In free play a die when the player wants one (one, two with the better kept, rerolled); in the
 * 5e, of a cleric of the third level, with the hit dice of a short rest, and an attempt on Bertoldo's chest when the lockpicking extension is there.
 */
const demoQuestions: Record<DemoSystem, DemoQuestion[]> = {
    free: [
        { question: "Il guado è gonfio di pioggia: se scivoli, la corrente ti porta verso le rapide", options: ["Tira il dado 1d6"] },
        { question: "Lo spettro ti stringe la gola: se cedi, il gelo ti toglie le forze", options: ["Tira con la fede dalla tua 2d6kh1"] },
        demoChoices[0],
        { question: "La mazza cala sullo scheletro: quanto fa male?", options: ["Danni, rilanciando 1 e 2 una volta 2d6ro<=2+2"] },
        demoChoices[1],
    ],
    "5e": [
        { question: "Il guado è gonfio di pioggia: se scivoli, la corrente ti porta verso le rapide", options: ["Atletica 1d20+athletics", "Acrobazia 1d20+acrobatics"] },
        { question: "Lo spettro ti stringe la gola: se cedi, il gelo ti toglie le forze", options: ["Tiro salvezza Saggezza 2d20kh1+wis-save"] },
        { question: "Il mercante giura che il sigillo è autentico: se sbagli, perdi l'unico indizio", options: ["Intuizione 1d20+insight"] },
        demoChoices[0],
        { question: "La mazza cala sullo scheletro: quanto fa male?", options: ["Danni, rilanciando 1 e 2 una volta 2d6ro<=2+2"] },
        demoChoices[1],
        { question: "Riposo breve sotto il mulino, mentre la pioggia batte sulle pale: quanti dadi vita spendi?", recipe: "short rest" },
        { question: "Il forziere di Bertoldo, mentre i briganti rovesciano i tavoli: un 1 fa scattare la molla", lock: "Forziere di Bertoldo", check: "Scasso" },
    ],
};

/** The hand under way with the innkeeper's cards: three each, the trump, and Bertoldo's card on the table. */
const demoHand = [
    { do: "shuffle", from: "all" },
    { do: "deal", to: ["Ettore", "Bertoldo"], count: 3 },
    { do: "move", to: "table", slot: "briscola", up: true },
    { do: "move", from: "Bertoldo", count: 1, to: "table", slot: "Bertoldo", up: true },
];
const gathered = [{ do: "shuffle", from: "all" }];

/** The moves of `first` come before their question, so that no turn of the demo finds an empty hand or deck. What the demo of the cards asks: three from Oda's fan, one of Ettore's hand to play, one drawn, and as many as he likes to throw away. */
const cardQuestions: DemoQuestion[] = [
    { question: "Scegli tre carte dal ventaglio di Oda", pick: { deck: "Arcani di Oda", to: "table", up: true, count: 3 }, first: gathered },
    { question: "Bertoldo aspetta: che carta giochi?", pick: { deck: "Carte dell'oste", from: "Ettore", to: "table", slot: "Ettore", up: true }, first: demoHand },
    { question: "Pesca una carta", pick: { deck: "Carte dell'oste", to: "Ettore" } },
    { question: "Quali carte butti via?", pick: { deck: "Carte dell'oste", from: "Ettore", to: "discard", most: 3 } },
];

/** In the 5e, two from the Deck of Many Things too. */
const manyThings: DemoQuestion = { question: "Il mazzo freme tra le tue dita: ne avevi dichiarate due", pick: { deck: "Mazzo di Lupa", to: "table", up: true, count: 2 }, first: gathered };

/** What the co-author asks the author with buttons while the adventure is written (D-632): choices alone, never a roll. */
const writingQuestions: DemoQuestion[] = [
    { question: "Chi apre l'avventura al guado?", options: ["Bertoldo, l'oste che ha visto le luci", "Un pellegrino fradicio, l'unico tornato", "Il castellano, con la sua lettera"] },
    { question: "La torre senza porte: come ci si entra?", options: ["Dalle radici del grande tasso", "Con la parola incisa sul sigillo"] },
];

/**
 * Our extensions, in their repositories beside the engine's (D-506): the demo uses each that is there and built, as the player's own; the lockpicking needs
 * the 5e. On the street of cars, a package of the demo's own, whose page code paints each scooter (GRD-7).
 */
const demoExtensions: { name: string; folder: string; system?: DemoSystem; street?: "modern"; }[] = [
    { name: "@rpgengine/weather", folder: resolve(import.meta.dirname, "..", "..", "..", "rpg-engine-weather") },
    { name: "@rpgengine/lockpicking", folder: resolve(import.meta.dirname, "..", "..", "..", "rpg-engine-lockpicking"), system: "5e" },
    { name: "demo-street-paint", folder: resolve(import.meta.dirname, "street-paint"), street: "modern" },
];

/** The demo's three scenes told as a book (T-227), in two chapters: the last scene of each, its title, its prose. */
// Lupa's diary after each scene (D-497, T-491): a wolf writes none, so it is what she would say, if she had words (D-653).
const lupaDiary = [
    "L'uomo della Rocca odora di ferro e di cera. Ettore gli ha stretto la mano troppo a lungo: quando fa così, poi non dorme. Tre giorni, ha detto. Io conto le notti, non i giorni. Starò davanti alla sua porta.",
    "La cenere era ancora tiepida sotto la zampa. Qui qualcuno ha avuto paura: la paura sa di latte andato a male. Verso nord-est, sangue vecchio e un uomo che zoppica. Ettore prega a voce bassa, e non mi piace quando prega così piano.",
    "Troppa gente, troppo vino, troppe mani che vogliono toccarmi la testa. Il vecchio dietro il banco ha paura delle luci sulla torre e la nasconde ridendo. L'uomo col cappuccio, in fondo alla sala, non ride mai. Dormo con un occhio aperto e il muso verso la porta.",
];

const demoBook: [string, string, string][] = [
    [
        "2",
        "Tre giorni",
        "Il castellano non si alzò quando Ettore entrò. Restò seduto dietro il tavolo ingombro di carte, le mani intrecciate, e per un lungo momento guardò soltanto il fuoco.\n\n"
        + "«Sei pellegrini», disse alla fine. «Partiti da qui all'alba di quattro giorni fa, diretti al santuario oltre il guado. Al santuario non sono mai arrivati.»\n\n"
        + "Ettore aspettò. Aveva imparato da tempo che chi chiede aiuto dice sempre una cosa di troppo, se lo si lascia parlare.\n\n"
        + "«Tra loro c'era mia nipote.» Il castellano sollevò finalmente lo sguardo. «Ti do tre giorni. Dopo, manderò i miei uomini, e i miei uomini non sanno fare altro che bruciare.»\n\n"
        + "***\n\n"
        + "Fuori, Lupa lo aspettava accucciata contro il muro, il muso sulle zampe. Si alzò senza un suono e lo seguì giù per la Strada del Re, mentre il sole scendeva dietro le torri.\n\n"
        + "***\n\n"
        + "Il campo del viandante era un cerchio di pietre annerite e una tettoia che il vento aveva quasi strappato. Qualcuno ci aveva acceso un fuoco, e non da molto: la cenere era ancora tiepida sotto la crosta.\n\n"
        + "Ettore si chinò. Nel fango, tra le orme di stivali, correvano due solchi profondi, troppo larghi per un carretto da pellegrini. *Un carro pesante*, pensò. *E chi lo guidava aveva fretta.*\n\n"
        + "Accanto alle pietre trovò il sigillo. Cera rossa, spezzata in due, con l'impronta di una torre sottile. Lo rigirò tra le dita finché Lupa non gli spinse il muso contro il polso, impaziente, e poi si voltò verso nord-est, le orecchie tese.\n\n"
        + "Non abbaiò. Lupa non abbaiava mai, quando la cosa era seria.",
    ],
    [
        "3",
        "La locanda del Guado",
        "La pioggia li accompagnò fino alla porta. Dentro, la locanda del Guado era calda e quasi vuota, e Bertoldo asciugava lo stesso boccale da troppo tempo per non stare ascoltando.\n\n"
        + "«Luci sulla Torre dei Sussurri», disse quando Ettore posò il sigillo sul banco. «Tre notti di fila. E un mercante, la settimana scorsa, che chiedeva di comprare sigilli. Pagava bene. Troppo bene.»\n\n"
        + "Ettore guardò la torre impressa nella cera, poi la finestra, dove la pioggia rigava il buio.",
    ],
];

/**
 * The demo's dashboard, which can also ask the player on its page, as the master does with ask (D-279), where Ettore goes on the map (ASK-11), and roll as the
 * master: what they say to the master.
 */
export interface DemoDashboard extends Dashboard
{
    /** Its campaign's folder, and the game system it plays. */
    folder: string;
    system: DemoSystem;
    /** What the demo asks in turn: an attempt on a lock only with the lockpicking extension. */
    questions: DemoQuestion[];
    ask(asked: DemoQuestion): Promise<string>;
    askSquare(question: string): Promise<string>;
    roll(...args: string[]): Promise<string>;
    /** The link of the demo's launcher, when it was asked for. */
    launcher?: string;
    /** Ends the campaign's own server, as a table that ends by itself, the demo's launcher staying: its page then offers to have it opened again. */
    endTable(): Promise<void>;
}

/**
 * Serves the built dashboard of a demo campaign, free's unless the 5e is asked, making the campaign first when it is not there; on the dashboard's ports unless
 * others are given. The 5e's demo needs its repository beside the engine, built. With `chat`, the page has the chat with a master of the demo's own (D-582), as where a
 * campaign's table keeps it: no program started, nothing spent. With `setup`, the campaign is one just made, still in its setup, with no game system yet: made
 * anew each time it is served, as a campaign leaves its setup as its questions are answered. With `launcher`, a launcher of the demo's own is served too
 * (test/demo/launcher.ts), which opens this campaign's page, and the page finds it as a table's page finds the real one.
 */
export async function serveDemo(
    ports?: number[],
    system: DemoSystem = "free",
    { chat = false, setup = false, launcher = false, page, hosts, town = false, levels = false, cards = false, writing = false, street }: DemoOptions = {},
): Promise<DemoDashboard>
{
    const folder = demoFolderOf(system, setup, town, writing, levels, street, cards);
    const missing = system === "5e" ? fifthEditionMissing() : undefined;

    if (missing !== undefined) {
        throw new Error(`The demo of the 5e cannot be made: ${missing}.`);
    }

    // The pictures as the campaign chose, outside any chat, for Settings to say whether they can be made here (D-341, D-572); the demo never has one made.
    // And what translates the page into a language the package does not ship, with a data folder of the demo's own, never the player's (D-406).
    // And npm, the web and the window of the player's yes, for the Packages page's catalog to list, add and take away for real: in a folder of packages of the
    // demo's own, so that the player's campaigns never see what the demo installs (D-436, D-485).
    const own = defaultContext(folder);
    const packages = `${folder}-packages`;
    const linked = `${folder}-linked`;
    const context: Context = {
        ...own,
        // The 5e linked from its repository, as the player's own: the first folder by a name wins.
        systemFolders: [own.systemFolders[0], ...(system === "5e" ? [linkFifthEdition(`${folder}-systems`)] : []), join(packages, "node_modules")],
        extensionFolders: [linked, join(packages, "node_modules")],
        packages: npmPackages(packages),
        // The themes and languages of data alone, the demo's own too.
        unpacked: join(packages, "unpacked"),
        download: downloadBytes,
        confirm: systemConfirm(process.platform, process.env),
        pictures: hostPictures(() => undefined, () => chosenPictureMaker(folder), undefined, undefined, undefined, elevenLabsPictures(demoSecrets)),
        // ElevenLabs' sign-in of the demo's own, never the player's keychain nor ElevenLabs (D-645).
        elevenLabs: demoSignIn,
        writer: hostWriter(() => undefined),
        home: `${folder}-home`,
        // The library's books indexed in the demo's own folder, read here in the demo's process (D-491 (13)).
        bookIndex: join(`${folder}-home`, "library"),
        readLibrary: () => void readLibraryHere(join(`${folder}-home`, "library")),
        // An adventure's trials in the demo's own data folder (D-638): the page shows one written by hand in .trials/, and the demo never starts one.
        ...(writing ? { trials: { folder: join(`${folder}-home`, "trials"), models: () => Promise.resolve([]), account: () => Promise.resolve("in"), playerReady: () => false, start: () => ({ failed: "the demo starts no trial" }) } } : {}),
    };

    if (setup) {
        rmSync(folder, { recursive: true, force: true });
        mkdirSync(folder, { recursive: true });
        const made = await runCommandLine(["init", "--name", "Guadoscuro", "--language", "it"], context);

        if (made.exitCode !== 0) {
            throw new Error(`rpg init: ${made.output}`);
        }
    } else if (!existsSync(join(folder, "campaign.yaml"))) {
        // The 5e's code works out the sheet as Ettore is written.
        context.systemCode = await loadSystemCode(context.systemFolders);
        await (writing ? makeWritingDemo(context, folder, system) : makeDemo(context, folder, system, town ? "town" : levels ? "levels" : cards ? "cards" : street !== undefined ? `street-${street}` : "fight"));
    }

    // A campaign for writing has no extension's commands, so no lock to pick (AUT-2).
    const lockpicking = !writing && linkDemoExtensions(folder, linked, join(packages, "node_modules"), system, street).includes("@rpgengine/lockpicking");

    // The lock and the tools, written once, on a demo made before them too.
    if (lockpicking && !existsSync(join(folder, "world", "items", `${demoLock}.md`))) {
        await makeDemoLock(context);
    }

    // The clock the demo master's words mark (D-586), on a demo made before it too.
    if (!writing && !existsSync(join(folder, "world", "events", `${demoClock}.md`))) {
        await makeDemoClock(context);
    }

    // The systems' code, as the MCP server loads it, for what the demo asks to follow as in a game (D-448).
    context.systemCode = await loadSystemCode(context.systemFolders);

    // The game systems, and what this computer translated of them, as the MCP server keeps them (D-539).
    const session = new SessionStore({ systemFolders: [...context.systemFolders, join(`${folder}-home`, "systems")] });
    const home = `${folder}-home`;
    const apps = demoHosts(hosts);
    const fake = launcher === false ? undefined : await serveDemoLauncher(folder, launcher === "empty", page, apps);
    const takes = chat === "resumed" ? "cut" : chat === "taken-up" ? "whole" : chat === "taken-up-empty" ? "empty" : undefined;
    // The marks of the master's words resolved as the table resolves them, from the demo's campaign.
    const marks = (text: string): ResolvedMarks => withFiles(session, () => storyMarks(folder, { ...context, files: session }, text));

    // The player's view in the demo's fight, as the table reads it as a turn passes (T-408).
    const sight = (): TurnSight | undefined => {
        const kept = withFiles(session, () => turnSight(folder, { ...context, files: session }));
        return kept === undefined || dashboard === undefined ? kept : { ...kept, turn: dashboard.keepTurn() };
    };

    const master = chat !== false || fake !== undefined ? demoMaster({ hosts: apps, takes, marks, sight }) : undefined;
    // As a table, the door to the phone opens by itself where the demo's player left it on, kept in the demo's own data folder (D-597).
    const dashboard = await startDashboard({ ...context, files: session }, session, {
        ports,
        opensPhone: true,
        ...(page === undefined ? {} : { page }),
        ...(master === undefined ? {} : { master }),
        ...(fake === undefined ? {} : { launcher: { find: () => Promise.resolve({ url: fake.url }) } }),
    });

    if (dashboard === undefined) {
        throw new Error(
            ports === undefined
                ? "No port is free for the dashboard: close a chat that serves one, or the demo."
                : `The demo cannot have port ${ports.join(", ")}: another program has it, or Windows keeps it (netsh int ipv4 show excludedportrange protocol=tcp). Give another with --port.`,
        );
    }

    master?.onChange(() => dashboard.chatChanged());
    // The demo's launcher at its place in the demo's own data folder, where the page's server looks for it.
    const token = "demo";

    if (fake !== undefined) {
        mkdirSync(home, { recursive: true });
        writeLauncher(home, { pid: process.pid, version: fake.version, url: fake.url, token });
        fake.setCampaign(dashboard.url);
    }

    const questions = cards ? (system === "5e" ? [manyThings, ...cardQuestions] : cardQuestions) : writing ? writingQuestions : demoQuestions[system].filter((question) => !("lock" in question) || lockpicking);

    // The rolls the player may see made since the last look, told to the demo's master as the page's server tells the table's chat; the first look only
    // notes where the log stands.
    let seenRoll: string | undefined;

    const tellRolls = async (): Promise<void> => {
        const result = await withFiles(session, () => view.run(view.input.parse({ rolls: "5" }), { ...context, files: session }));
        const rolls = result.kind === "overview" ? result.rolls : [];
        const fresh = seenRoll === undefined ? [] : rolls.slice(rolls.findIndex((roll) => roll.id === seenRoll) + 1);
        seenRoll = rolls.at(-1)?.id ?? "";
        fresh.forEach((roll) => master?.rolled(roll.who === undefined ? roll.text : `${roll.who}: ${roll.text}`, roll));
    };

    const askPage = async (asked: DemoQuestion, signal?: AbortSignal): Promise<string> => {
        await session.ready();

        if ("lock" in asked) {
            return lockpicking ? pickDemoLock(asked, { ...context, files: session, page: dashboard.player, ...(signal === undefined ? {} : { signal }) }) : "The demo has no lockpicking: nothing asked.";
        }

        // Each rest of the demo starts from the same hit dice and hit points, so that it can be asked again and again.
        if ("recipe" in asked) {
            await runCommandLine(["change", "Ettore", "hit-dice-d8", "--to", "2"], { ...context, files: session });
            await runCommandLine(["change", "Ettore", "hp", "--to", "14"], { ...context, files: session });
        }

        if ("pick" in asked && asked.first !== undefined) {
            await runCommandLine(["cards", asked.pick.deck, "--moves", JSON.stringify(asked.first)], { ...context, files: session });
        }

        const { first: _, ...question } = { first: undefined, ...asked };
        const answered = await withFiles(session, async () => ask.format(await ask.run(ask.input.parse(question), { ...context, files: session, page: dashboard.player, ...(signal === undefined ? {} : { signal }) })));
        await tellRolls();
        return answered;
    };

    const rollAsMaster = async (...args: string[]): Promise<string> => {
        await session.ready();
        const rolled = (await runCommandLine(["roll", ...args], { ...context, files: session })).output;
        await tellRolls();
        return rolled;
    };

    // The demo's master asks the page one of the demo's questions, as a master does with ask, and rolls for Lupa where the player may see.
    master?.onAsk((question, stopped) => askPage(questions[question % questions.length], stopped));
    master?.onPass(async () => {
        await session.ready();
        await runCommandLine(["scene", "next"], { ...context, files: session });
    });
    master?.onAct(async (paragraph) => {
        await session.ready();

        for (const args of fightActs(system)[paragraph] ?? []) {
            await runCommandLine(args, { ...context, files: session });
        }
    });
    master?.onRoll(() => rollAsMaster(system === "5e" ? "1d20+4" : "1d6", "--who", "Lupa", "--check", "Fiuto", "--why", "il fiuto di Lupa"));
    await session.ready();
    await tellRolls();

    return {
        ...dashboard,
        folder,
        system,
        ...(fake === undefined ? {} : { launcher: fake.url }),
        questions,
        ask: askPage,
        askSquare: async (question) => {
            await session.ready();
            return withFiles(session, async () => ask.format(await ask.run(ask.input.parse({ question, square: true }), { ...context, files: session, page: dashboard.player })));
        },
        roll: rollAsMaster,
        endTable: () => dashboard.close(),
        close: async () => {
            removeLauncher(home, token);
            await fake?.close();
            await dashboard.close();
            session.close();
        },
    };
}

/** Links the 5e's repository into the demo's own folder of systems, as rpg-engine/testing does: by its package's name, so that it is the 5e. The folder. */
function linkFifthEdition(systems: string): string
{
    const link = join(systems, "@rpgengine", "system-5e");
    unlinkFolder(link);
    mkdirSync(join(systems, "@rpgengine"), { recursive: true });
    // A junction on Windows, which needs no rights; a link elsewhere.
    symlinkSync(fifthEditionRepository, link, "junction");
    return systems;
}

/**
 * Links our extensions that are beside the engine and built into the demo's own folder, as rpg-engine/testing does: installed from a folder, so never asked
 * the player's yes, and listed in campaign.yaml. One not there, or made for another system, is unlinked and left out, unless the Packages page installed it,
 * and the terminal says so. The packages linked, by name.
 */
function linkDemoExtensions(folder: string, linkedFolder: string, installed: string, system: DemoSystem, street: DemoOptions["street"]): string[]
{
    const linked: string[] = [];
    const listed: Record<string, string | undefined> = {};

    for (const extension of demoExtensions) {
        const repository = extension.folder;
        const manifest = readManifest(repository);
        const name = extension.name;
        const link = join(linkedFolder, name);
        unlinkFolder(link);

        if ((extension.system !== undefined && extension.system !== system) || (extension.street !== undefined && extension.street !== street)) {
            continue;
        }

        if (manifest === undefined || !existsSync(join(repository, manifest.main ?? manifest["rpg-engine"]?.page ?? "dist/index.js"))) {
            const why = manifest === undefined ? `not beside the engine (${repository})` : `not built: run npm run build in ${repository}`;
            console.log(`${name}: ${why}. The demo runs without it.`);
            listed[name] = readManifest(join(installed, name))?.version;
            continue;
        }

        mkdirSync(dirname(link), { recursive: true });
        // A junction on Windows, which needs no rights; a link elsewhere.
        symlinkSync(repository, link, "junction");
        listed[manifest.name] = manifest.version;
        linked.push(manifest.name);
    }

    listExtensions(folder, listed);
    return linked;
}

/** Sets the extensions campaign.yaml lists, by name, each to its version or left out when undefined; the others, its comments and the rest as written. */
function listExtensions(folder: string, listed: Record<string, string | undefined>): void
{
    const file = join(folder, "campaign.yaml");
    const written = readFileSync(file, "utf8");
    const document = parseDocument(written);
    const extensions = { ...(document.toJS() as { extensions?: Record<string, string>; }).extensions };

    for (const [name, version] of Object.entries(listed)) {
        if (version === undefined) {
            delete extensions[name];
        } else {
            extensions[name] = version;
        }
    }

    if (Object.keys(extensions).length === 0) {
        document.delete("extensions");
    } else {
        document.set("extensions", extensions);
    }

    if (document.toString() !== written) {
        writeFileSync(file, document.toString());
    }
}

function readManifest(folder: string): { name: string; version: string; main?: string; "rpg-engine"?: { page?: string; }; } | undefined
{
    try {
        return JSON.parse(readFileSync(join(folder, "package.json"), "utf8")) as { name: string; version: string; main?: string; "rpg-engine"?: { page?: string; }; };
    } catch {
        return undefined;
    }
}

/** Takes a link away, never what it leads to: a junction of Windows goes as an empty folder does. */
function unlinkFolder(link: string): void
{
    try {
        lstatSync(link);
    } catch {
        return;
    }

    try {
        unlinkSync(link);
    } catch {
        rmdirSync(link);
    }
}

/** The lock of the demo, under the inn's counter. */
const demoLock = "Forziere di Bertoldo";
const demoClock = "I briganti chiamano rinforzi";
/** The lord of the keep who gives the main quest: met, told of, his letter in Ettore's pack, a note of the player's about him (VIEW-14). */
const demoCastellan = "Il castellano di Rocca di Vetta";

/** An event whose clock the player sees, named for them, as the demo master's words mark it: the page's title stays the master's. */
// The demo's keychain, and a sign-in to ElevenLabs that gives a link at once and is done three seconds later, unless cancelled.
const demoSecrets = memoryStore();
const demoSignIn: ServiceSignIn = {
    state: () => (demoSecrets.get("elevenlabs") === undefined ? "out" : "in"),
    signIn: async (open, signal) => {
        await open("https://elevenlabs.io/app/oauth/authorize?client_id=demo");
        await new Promise<void>((done, fail) => {
            const timer = setTimeout(done, 6000);
            signal.addEventListener("abort", () => (clearTimeout(timer), fail(new Error("the sign-in was cancelled."))), { once: true });
        });
        demoSecrets.set("elevenlabs", JSON.stringify({ refresh: "demo", issuer: "https://elevenlabs.io/" }));
    },
    signOut: () => demoSecrets.remove("elevenlabs"),
    // The demo opens no browser: it signs in by itself a few seconds later.
    browse: () => Promise.resolve(true),
};

async function makeDemoClock(context: Context): Promise<void>
{
    const result = await runCommandLine(["write", demoClock, "--type", "event", "--set", "clock=1/4", "--set", "clock-name=Rinforzi in arrivo"], context);

    if (result.exitCode !== 0) {
        throw new Error(`rpg write ${demoClock}: ${result.output}`);
    }
}

/** Bertoldo's chest at the inn, a lock of DC 15 (6d6 for a cleric), and Ettore's thieves' tools with his proficiency in them: two rerolls at the third level. */
async function makeDemoLock(context: Context): Promise<void>
{
    const lines = [
        ["write", demoLock, "--type", "item", "--set", "lock-dc=15", "--text", "Un forziere ferrato sotto il bancone, dove Bertoldo tiene l'incasso e le chiavi di riserva."],
        ["write", "Locanda del Guado", "--add", `contains=[[${demoLock}]]`],
        ["write", "Ettore", "--add", "tool-proficiencies=thieves' tools", "--add", "inventory=[[Thieves' Tools|arnesi da scasso]] 1"],
    ];

    for (const line of lines) {
        const result = await runCommandLine(line, context);

        if (result.exitCode !== 0) {
            throw new Error(`rpg ${line.join(" ")}: ${result.output}`);
        }
    }
}

/** Oda's tarots and the innkeeper's cards, a hand of them under way: three cards each, the trump, and Bertoldo's card on the table; in the 5e, the Deck of Many Things too. */
async function makeDemoCards(rpg: (...args: string[]) => Promise<void>, system: DemoSystem): Promise<void>
{
    await rpg("write", "Oda", "--type", "character", "--set", "role=npc", "--text", "Una vecchia che legge le carte nella stanza sul retro.");

    for (const [name, kind] of [["Arcani di Oda", "tarot"], ["Carte dell'oste", "italian"]]) {
        await rpg("write", name, "--type", "item", "--set", `deck=${kind}`);
        await rpg("move", name, "--to", "Ettore");
    }

    await rpg("cards", "Carte dell'oste", "--moves", JSON.stringify(demoHand));

    if (system === "5e") {
        await rpg("write", "Mazzo di Lupa", "--type", "item", "--set", "item=[[Deck of Many Things]]");
        await rpg("move", "Mazzo di Lupa", "--to", "Ettore");
        await rpg("cards", "Mazzo di Lupa", "--moves", JSON.stringify(gathered));
    }
}

/**
 * An attempt of Ettore's on a lock, as the master makes it with lockpicking-pick: in the brawl, two dice at each of his actions, called again until it opens or
 * fails. A lock left open or jammed is locked again first, and the rerolls come back once they are spent, so that it can be asked again and again.
 */
async function pickDemoLock(asked: { question: string; lock: string; check: string; }, context: Context): Promise<string>
{
    const rpg = async (...args: string[]): Promise<string> => (await runCommandLine(args, context)).output;
    const before = await rpg("lockpicking", asked.lock);

    // One field at a time: write refuses to remove a field that is not there.
    if (before.includes("Nothing to pick.")) {
        for (const field of ["lock-failures", "lock-state", "lock-tampered", "lock-worn"]) {
            await rpg("write", asked.lock, "--unset", field);
        }
    }

    if (before.includes("with 0 rerolls")) {
        await rpg("change", "Ettore", "lockpicking-rerolls", "--to", "max");
    }

    const said: string[] = [];

    for (let call = 0; call < 10; call++) {
        said.push(await rpg("lockpicking-pick", asked.lock, "--question", asked.question, "--check", asked.check));

        // The attempt goes on at his next action: a moment to see the pins passed, as between two turns.
        if (!/ passes \d+ of the \d+ dice /.test(said.at(-1) ?? "")) {
            break;
        }

        await new Promise((done) => setTimeout(done, 2500));
    }

    return said.join("\n");
}

/** The inn's map as the master writes it (GRD-1, GRD-2). */
const innMap = [
    "##############",
    "#CC....#SS...#",
    "#CC.t..#....k#",
    "#......+....k#",
    "#.t..t.#BBBB.#",
    "#............#",
    "#..t...t.....#",
    "######+#######",
    "",
    "C camino: hearth, blocks",
    "t tavolo: table, difficult",
    "B bancone: counter, blocks",
    "S scala per le stanze: stairs",
    "k botti di vino: barrel, blocks",
    "G8 → [[Guadoscuro]]",
];

/** A square of Guadoscuro (D-325): blocks of houses as roofs, doors into other places, stalls, a fountain, a well; paved, as the village is. */
const squareMap = [
    "HHHHHH..HHHHHHHHHH",
    "HHHHHH..HHHHHHHHHH",
    "HHHH+H..HHHHH+HHHH",
    "..................",
    "......ss....ss....",
    "HHH.........FF..HH",
    "HHH+........FF..+H",
    "HHH.....ss......HH",
    "..................",
    "HHHHHHH...o...HHHH",
    "HHHHHHH......HHHHH",
    "HHHHHHH......HHHHH",
    "",
    "H case: building, blocks",
    "s bancarelle: stall, blocks",
    "F fontana: fountain, blocks",
    "o pozzo: well, blocks",
    "E3 → [[Locanda del Guado]]",
    "N3 → [[Bottega di Bertoldo]]",
    "G1 → [[Porta nord]]",
    "A4 → [[Strada del Re]]",
    "J12 → [[Ponte di Pietra]]",
];

/**
 * A street of carts (D-660): slabs along the houses, the floor paved, a cart, lanterns, a grate, a post, a fence with its gate, a courtyard and its lane; the
 * campaign's own things (GRD-7): a handcart, coils of rope drawn as barrels, a bench drawn its own way, a rope rack three squares long in the street.
 */
const cordaiMap = [
    "HHHHHHH++HHHHHHH",
    ",,l,oo,,,,,,l,,,",
    "................",
    "..vvvv......g.k.",
    "..vvvv........k.",
    "........xxx.....",
    ",,,,p,,,,,l,,,,,",
    "fffffffGffffffff",
    "::t:::::ss:::t::",
    "rrrrrrrrrrrrrrrr",
    ":::::::::::::::t",
    "",
    "H case dei cordai: building, blocks",
    "+ portone della corderia: door",
    ", lastricato: sidewalk",
    "v carro del cordaio: vehicle, blocks",
    "g grata della fogna: grate",
    "l lanterna su palo: lamp",
    "p palo per i cavalli: post",
    "f steccato: fence, blocks",
    "G cancello: door",
    ": cortile: ground",
    "t tiglio: tree, blocks",
    "s panca: seat",
    "r viottolo: road",
    "k carretto a mano: handcart, blocks",
    "o rotoli di corda: rope-coil, blocks",
    "x rastrelliera delle corde: rope-rack, blocks",
    "H1 → [[Locanda del Guado]]",
    "A3 → [[Piazza del Pozzo]]",
    "P3 → [[Ponte di Pietra]]",
];

/**
 * A street of cars (D-660): sidewalks, the asphalt, a zebra crossing, street lamps, a hydrant, a grate, three cars parked in a row, a fence with a double
 * gate, a car park of two rows of two, a warehouse's wall and its shutter; three scooters, the demo's package's (GRD-7), and the campaign's own bins, drawn as barrels, and planters.
 */
const banchinaMap = [
    "HHHHHHH++HHHHHHHHH",
    ",,l,,,,,,,,,l,vvv,",
    "aaaaaaaaa..xx.....",
    "...........xx.....",
    "...........xx.....",
    "...........xx...g.",
    ",,,,p,,,,,l,,,b,b,",
    "fffffffff==fffffff",
    "..cc..cc..mmm.....",
    "..cc..cc..........",
    "..cc..cc..........",
    "..................",
    "#######====#######",
    "",
    "H palazzi: building, blocks",
    "+ porta a vetri: door",
    ", marciapiede: sidewalk",
    ". asfalto: asphalt",
    "a auto in sosta: car, blocks",
    "c auto nel parcheggio: car, blocks",
    "x strisce pedonali: crossing",
    "l lampione: lamp",
    "p idrante: post",
    "g tombino: grate",
    "f rete del parcheggio: fence, blocks",
    "= cancello carrabile: door",
    "# muro del magazzino: wall",
    "m scooter: scooter, blocks",
    "b bidone: bin, blocks",
    "v fioriera: planter, blocks",
    "H1 → [[Locanda del Guado]]",
    "A4 → [[Piazza del Pozzo]]",
    "R4 → [[Ponte di Pietra]]",
];

/**
 * The campaign's own things on its streets' maps (GRD-7), drawn in the map's materials on a box 20 to a metre, front at the top: a handcart of
 * its size, one a footprint; coils of rope and bins drawn as the engine's barrels; the bench, an engine's thing, drawn as slats; a rope rack and a
 * planter of no size, one a square along their pieces.
 */
const streetKinds = `
square-kinds:
  handcart:
    like: vehicle
    size: {width: 1.2 m, length: 2.4 m}
    draw:
      - {d: "M0 27h4v12h-4zM20 27h4v12h-4z", material: ink}
      - {d: "M7 14L6 1M17 14L18 1M3 1h7M14 1h7", material: line}
      - {d: "M4 14h16v32h-16z", material: wood}
      - {d: "M4 22h16M4 30h16M4 38h16", material: line}
  rope-coil:
    like: barrel
  seat:
    draw:
      - {d: "M2 9h36v7h-36zM2 18h36v7h-36zM2 27h36v5h-36z", material: wood}
      - {d: "M8 9v23M32 9v23", material: line}
  rope-rack:
    like: counter
    draw:
      - {d: "M2 15h7v10h-7zM31 15h7v10h-7z", material: dark-wood}
      - {d: "M8 18h24v4h-24z", material: wood}
      - {d: "M12 22c0 9 5 9 5 0M20 22c0 12 5 12 5 0M14 18c0 -8 5 -8 5 0M23 18c0 -6 4 -6 4 0", material: line}
  bin:
    like: barrel
  planter:
    like: counter
    draw:
      - {d: "M3 5h34v30h-34z", material: stone}
      - {d: "M8 19a6 6 0 1 1 12 0a6 6 0 1 1 -12 0zM19 15a7 7 0 1 1 14 0a7 7 0 1 1 -14 0zM15 26a5 5 0 1 1 10 0a5 5 0 1 1 -10 0z", material: leaf}
`;

/** A clearing on a road in the fairies' wood (D-325): no walls, the ground of the forest it is in; trees, brush, a boulder, a pond, an overturned cart. */
const clearingMap = [
    "TT..TT...==....TT.TT",
    "T....,,..==..^...TTT",
    "..TT,~~,.==......T..",
    "...T,~~,..==.bbb....",
    ".T..,,,...==.bbb..T.",
    "...TT......==......T",
    "...........==..OO...",
    "TT...bb....==.....TT",
    "T...bbb.....==.TT...",
    "..T.........==.TT.T.",
    "TT...T......==....TT",
    ".TT.........==...TT.",
    "",
    "T alberi: tree, blocks",
    "b sottobosco: brush, difficult",
    "^ masso: rocks, blocks",
    "O carro rovesciato: vehicle, blocks",
    ", riva dello stagno: shallow-water, difficult",
    "~ stagno: deep-water, difficult",
    "= Strada del Re: road",
    "J1 → [[Ponte di Pietra]]",
    "M12 → [[Guadoscuro]]",
];

/** The dragon's cave (D-325): rock for walls, drawn round; water shallow and deep, rubble, pillars, a well, stalagmites, two passages out. */
const caveMap = [
    "  ##########",
    " ##...rr...###",
    "##..O..rr....##",
    "#.......,,,...##",
    "+......,,~~,,..#",
    "#...^..,~~~~,..#",
    "##.....,,~~,,..#",
    " #..o....,,....#",
    " ##.......O..###",
    "  ####.....###",
    "     ###+###",
    "",
    "# parete di roccia: rock",
    "+ cunicolo: opening",
    "O colonna: pillar, blocks",
    "r macerie: rubble, difficult",
    ", acqua bassa: shallow-water, difficult",
    "~ acqua profonda: deep-water, difficult",
    "o pozzo: well, blocks",
    "^ stalagmiti: rocks, blocks",
    "A5 → [[Gallerie Profonde]]",
    "I11 → [[Palude dei Lamenti]]",
];

/**
 * Ettore, hurt and with a blessing, and Lupa, a wolf at his side, at the inn, in the 5e under the rigor simulation; in free play a cleric of his own words, with the
 * coins of the campaign. In the 5e a cleric of the third level, whose chain mail and pack make him encumbered, a night at the camp eats a ration, and the
 * torch he lit on the road still burns; attuned to two of three things.
 */
async function makeDemo(context: Context, folder: string, system: DemoSystem, where: "fight" | "town" | "levels" | "cards" | "street-fantasy" | "street-modern"): Promise<void>
{
    const rpg = async (...args: string[]): Promise<void> => {
        const result = await runCommandLine(args, context);

        if (result.exitCode !== 0) {
            throw new Error(`rpg ${args.join(" ")}: ${result.output}`);
        }
    };

    await rpg("init", "--name", "Guadoscuro", "--language", "it", "--system", system, "--difficulty", "normal", "--lethality", "dice");
    inPlay(folder);

    // Free play has one rigor, smooth: the simulation is the 5e's.
    if (system === "5e") {
        await rpg("config", "rigor", "simulation");
    }

    // Free play gives no coins: the campaign does (MON-1).
    if (system === "free") {
        await rpg("config", "coins", "mo 100, ma 10, mr 1");
    }

    await rpg("advance", "--to", "day 1, 07:00");
    await rpg(
        "write",
        "Locanda del Guado",
        "--type",
        "place",
        "--text",
        "Una locanda bassa di pietra sul guado, col tetto che gocciola e un camino che non si spegne mai. Bertoldo tiene il vino buono sotto il bancone e le chiavi delle stanze al collo.",
    );
    // Its map (GRD-1, D-324): the hall with the hearth and the tables, the back room with the counter, the stairs and the barrels, the door to the village.
    await rpg("write", "Locanda del Guado#Pianta", "--text", ["```map", ...innMap, "```"].join("\n"));
    // Its picture (D-308), made once by Codex for the demo.
    mkdirSync(join(folder, "images"), { recursive: true });
    copyFileSync(join(import.meta.dirname, "locanda-del-guado.webp"), join(folder, "images", "Locanda del Guado.webp"));
    await rpg("write", "Locanda del Guado", "--set", "image=[[Locanda del Guado.webp]]");
    // Before session zero, the point to start over from with a new character (D-361).
    makeSave(folder, context, "session zero", "session zero");
    await (system === "free" ? makeFreeParty(rpg) : makeFifthEditionParty(rpg));

    // Their portraits (D-408), made once by Codex for the demo and cut to the face.
    for (const name of ["Ettore", "Lupa"]) {
        copyFileSync(join(import.meta.dirname, `${name.toLowerCase()}.webp`), join(folder, "images", `${name}.webp`));
        await rpg("write", name, "--set", `image=[[${name}.webp]]`);
    }

    // The torch he lights on the road: the 5e's, which burns down (UPK-3); in free play an effect of the campaign's words.
    await makeDemoWorld(rpg, (label, why) => makeSave(folder, context, label, why), system === "5e" ? "Torch" : "Torcia");
    await (where === "town"
        ? makeDemoTown(rpg, folder)
        : where === "levels"
        ? makeDemoLevels(rpg, folder, system)
        : where === "cards"
        ? makeDemoCards(rpg, system)
        : where === "fight"
        ? makeDemoFight(rpg, folder, system)
        : makeDemoStreet(rpg, folder, system, where === "street-modern" ? "modern" : "fantasy"));
    await rpg("effect", "add", "Ettore", "Benedizione", "--for", "1m");
    // A note of the player's written from the castellan's page in Lore, as the page writes it (D-371): notes have no command, the game never reads them.
    writeNote(folder, { id: "demo-castellano", title: "Agnese", text: "Non mi ha detto perché sua nipote viaggiava con i pellegrini.", at: "2026-12-12T10:00:00.000Z", page: demoCastellan, date: "day 1, 07:30" });
}

/**
 * A campaign for writing an adventure (D-627), as its author and the co-author leave it after a few talks: the premise; places with their positions, a
 * picture, roads and a forest; characters with secrets, one with how he speaks; a creature with its numbers; two planned quests with goals, a counter and a
 * deadline; an event with its clock, which names a place not written yet; a letter with a secret line; and the opening page, tagged so, which names where
 * the adventure starts and the pages to read first. What it still lacks is the adventure's document's to say (D-630).
 */
async function makeWritingDemo(context: Context, folder: string, system: DemoSystem): Promise<void>
{
    const rpg = async (...args: string[]): Promise<void> => {
        const result = await runCommandLine(args, context);

        if (result.exitCode !== 0) {
            throw new Error(`rpg ${args.join(" ")}: ${result.output}`);
        }
    };

    // A field to set, one to add to its list, or the text, as --text=…
    const place = (name: string, ...fields: string[]): Promise<void> =>
        rpg("write", name, "--type", "place", ...fields.flatMap((field) => (field.startsWith("--text=") ? ["--text", field.slice(7)] : [field.startsWith("contains=") ? "--add" : "--set", field])));
    await rpg("init", "--name", "La torre dei sussurri", "--language", "it", "--system", system, "--kind", "writing");
    await rpg("config", "premise", "Sei pellegrini spariscono sulla Strada del Re; una setta li vuole per un rito alla luna nuova, nella torre senza porte del Bosco delle Fate.");
    await place("Guadoscuro", "kind=village", "--text=Un villaggio di pietra sul guado del Fiume Scuro, dove la Strada del Re attraversa l'acqua.");
    await place("Locanda del Guado", "kind=inn", "--text=Una locanda bassa di pietra sul guado, col tetto che gocciola e un camino che non si spegne mai.");
    mkdirSync(join(folder, "images"), { recursive: true });
    copyFileSync(join(import.meta.dirname, "locanda-del-guado.webp"), join(folder, "images", "Locanda del Guado.webp"));
    await rpg("write", "Locanda del Guado", "--set", "image=[[Locanda del Guado.webp]]");
    await rpg("write", "Locanda del Guado#La cantina", "--secret", "--text", "Sotto la cantina un cunicolo porta al fiume: di là Bertoldo fa passare i sigilli.");
    await rpg("write", "Guadoscuro", "--add", "contains=[[Locanda del Guado]]");
    await place("Rocca di Vetta", "position=21 km N of [[Guadoscuro]]", "kind=castle");
    await place("Ponte di Pietra", "position=12 km E of [[Guadoscuro]]", "kind=bridge");
    await place("Torre dei Sussurri", "position=15 km NE of [[Guadoscuro]]", "kind=tower", "--text=Una torre senza porte, di pietra nera, nel cuore del Bosco delle Fate.");
    await rpg("write", "Torre dei Sussurri#La bocca", "--secret", "--text", "Alla luna nuova la pietra si apre a sud: è l'unico ingresso, e si richiude all'alba.");
    await place("Mulino Rosso", "position=16 km ESE of [[Guadoscuro]]", "kind=mill");
    await place("Bosco delle Fate", "position=15 km NE of [[Guadoscuro]]", "radius=8 km", "environment=biome: forest", "contains=[[Torre dei Sussurri]]");
    await place("Strada del Re", "stops=[[Rocca di Vetta]], 22 km, [[Guadoscuro]], 12 km, [[Ponte di Pietra]]");
    await place("Sentiero della Torre", "kind=path", "stops=[[Guadoscuro]], 17 km, [[Torre dei Sussurri]]");
    await place("Fiume Scuro", "kind=river", "stops=[[Ponte di Pietra]], 7 km, [[Mulino Rosso]]");
    // The adventure's area, with its own map apart from any world (D-636): the table that installs it plays it there.
    const held = ["Guadoscuro", "Rocca di Vetta", "Ponte di Pietra", "Mulino Rosso", "Bosco delle Fate", "Strada del Re", "Sentiero della Torre", "Fiume Scuro"];
    await place("Valle del Fiume Scuro", "map=own", "--text=La valle del Fiume Scuro, fra la Rocca di Vetta e il Bosco delle Fate.", ...held.map((name) => `contains=[[${name}]]`));

    const character = async (name: string, text: string, secret?: string): Promise<void> => {
        await rpg("write", name, "--type", "character", "--set", "role=npc", "--text", text);

        if (secret !== undefined) {
            await rpg("write", `${name}#Verità`, "--secret", "--text", secret);
        }
    };

    await character("Bertoldo", "L'oste della Locanda del Guado: grosso, calvo, con le chiavi delle stanze al collo e un'opinione su tutto.", "Compra di nascosto i sigilli spezzati che i pellegrini lasciano, e li rivende alla setta.");
    // How he speaks, which the adventure's document shows; the castellan and Ilde, who matter too, have none yet (D-629, D-630).
    await rpg("write", "Bertoldo", "--set", "voice=Parla troppo, di tutti tranne che di sé.");
    await character("Sorella Ilde", "La custode del santuario oltre il ponte, che cura i viandanti e non chiede mai da dove vengono.", "Era una dei Sussurranti, prima di fuggire: conosce la bocca della torre.");
    await character("Il castellano di Rocca di Vetta", "Ser Aldo di Vetta: vecchio, cortese, stanco. Sua nipote è fra i pellegrini scomparsi.");
    await rpg("write", "I Sussurranti", "--type", "faction", "--text", "Si dice che si incontrino alla torre nelle notti senza luna, e che parlino con chi non c'è più.");
    // A secret with a list in it, as the outcomes an author writes: the list is the text's, never the chapter's.
    await rpg(
        "write",
        "I Sussurranti#Il rito",
        "--secret",
        "--text",
        [
            "Rapiscono i pellegrini per un rito alla luna nuova: sei voci per aprire la torre.",
            "Esiti:",
            "- Il rito interrotto prima della sesta voce: i pellegrini tornano, la torre resta chiusa.",
            "- Il rito compiuto: la bocca si apre per sempre, e i Sussurranti escono dalla torre.",
        ].join("\n"),
    );
    // A creature with its numbers: the 5e's from its stat block, free play's in the campaign's own words.
    const numbers = system === "5e" ? ["--set", "creature=[[Bandit]]"] : ["--set", "hp=11/11"];
    await rpg("write", "Sussurrante", "--type", "creature", ...numbers, "--text", "Un cultista incappucciato, con un coltello ricurvo e una lanterna schermata.");
    // A thing whose numbers are one line, the 5e's weight: the document says them under its name, with no sheet to open.
    const weight = system === "5e" ? ["--set", "weight=0.1"] : [];
    await rpg("write", "Sigillo spezzato", "--type", "item", ...weight, "--text", "Un sigillo di cera nera spezzato in due, con l'impronta di una luna.");
    // A name with no page yet, which the document says is still to write.
    await rpg("write", "I rapitori chiamano rinforzi", "--type", "event", "--set", "clock=0/4", "--set", "clock-name=Rinforzi in arrivo", "--text", "Se la torre viene scoperta, la setta manda a chiamare i suoi da [[Porto Salso]].");

    const quest = (name: string, fields: string[], text: string): Promise<void> => rpg("write", name, "--type", "quest", ...fields.flatMap((field) => ["--set", field]), "--text", text);
    await quest(
        "Ritrovare i pellegrini",
        ["status=planned", "kind=main", "giver=[[Il castellano di Rocca di Vetta]]", "place=[[Torre dei Sussurri]]", "sigilli=0/3", "deadline=day 4, 06:00"],
        [
            "Sei pellegrini sono spariti sulla Strada del Re. Chi li ha presi lascia sigilli spezzati.",
            "",
            "- [ ] Ascoltare il castellano",
            "- [ ] Seguire le luci della torre",
            "- [ ] Riportare i pellegrini alla Rocca",
        ].join("\n"),
    );
    await quest("Il vino di Bertoldo", ["status=planned", "giver=[[Bertoldo]]", "place=[[Locanda del Guado]]"], "Il vino buono è finito, e le botti del mulino non arrivano.\n\n- [ ] Trovare tre botti al Mulino Rosso");
    await rpg(
        "write",
        "Lettera del castellano",
        "--type",
        "item",
        "--set",
        "document=letter",
        "--text",
        "Pergamena spessa, col sigillo azzurro della Rocca.\n\n*A chiunque incontri il latore: dategli acqua, fuoco e risposte.*\n\n— Ser Aldo di Vetta",
    );
    await rpg("write", "Lettera del castellano#Il poscritto", "--secret", "--text", "Scritto col succo di limone, si legge solo alla fiamma: «Non fidatevi dell'oste».");
    // A note with a picture wider than its paper, which the document draws as wide as the paper.
    copyFileSync(join(import.meta.dirname, "locanda-del-guado.webp"), join(folder, "images", "Biglietto sotto la porta.webp"));
    await rpg("write", "Biglietto sotto la porta", "--type", "item", "--set", "document=note", "--set", "image=[[Biglietto sotto la porta.webp]]", "--text", "*Stanotte, al guado.*");
    await rpg(
        "write",
        "Pioggia sul guado",
        "--type",
        "topic",
        "--add",
        "tags=opening",
        "--set",
        "start=[[Locanda del Guado]]",
        "--text",
        "Piove da nove giorni. Il castellano cerca chi ritrovi sei pellegrini ([[Ritrovare i pellegrini]]); [[Sorella Ilde]] sa più di quanto dice. Se nessuno interviene, alla luna nuova [[I Sussurranti]] aprono la torre.",
    );
}

/** Ettore and Lupa in free play: who they are and what they do well, in the player's words; what he carries, a pack with what it holds, and his coins. */
async function makeFreeParty(rpg: (...args: string[]) => Promise<void>): Promise<void>
{
    const ettore = [
        "role=pc",
        "concept=Un chierico nano della Rocca, che cura i viandanti e cita le scritture a ogni pasto",
        "abilities=[curare le ferite, leggere le persone, la mazza, le preghiere che scacciano i morti]",
        "money=15 mo 7 ma",
    ];
    await rpg("write", "Ettore", "--type", "character", ...ettore.flatMap((field) => ["--set", field]));

    // The kinds of goods are the campaign's own: a pouch in the pack, with something in it, two levels inside (STK-1).
    for (const kind of ["Gessetti", "Acciarino", "Razioni", "Torce", "Corda di canapa"]) {
        await rpg("write", kind, "--type", "item");
    }

    await rpg("write", "Borsa di Ettore", "--type", "item", "--add", "contains=[[Gessetti]] 3", "--add", "contains=[[Acciarino]] 1");
    await rpg("write", "Zaino di Ettore", "--type", "item", "--add", "contains=[[Razioni]] 5", "--add", "contains=[[Torce]] 6", "--add", "contains=[[Borsa di Ettore]]");

    // What he wears and wields, each a page written in his hands (CON-13).
    for (const thing of ["Mazza", "Cotta di maglia", "Scudo"]) {
        await rpg("write", thing, "--type", "item", "--in", "Ettore");
    }

    await rpg("write", "Ettore", "--add", "inventory=[[Zaino di Ettore]]", "--add", "inventory=[[Corda di canapa]] 1");
    await rpg("write", "Simbolo sacro d'argento", "--type", "item", "--in", "Ettore");
    await rpg("write", "Lupa", "--type", "character", "--set", "role=companion", "--set", "concept=Una lupa grigia che Ettore curò da cucciola", "--set", "abilities=[il fiuto, il morso]");
}

/** Ettore, a cleric of the third level of the 5e, with what he carries, the arms he wears and what he is attuned to, and Lupa, a wolf (D-431, D-429, BND-1). */
async function makeFifthEditionParty(rpg: (...args: string[]) => Promise<void>): Promise<void>
{
    const ettore = [
        "role=pc",
        "alignment=lawful good",
        "creature=[[Hill Dwarf]]",
        "classes=[[Cleric]] 3",
        "subclasses=[[Life Domain]]",
        "xp=1500",
        "str=14",
        "dex=8",
        "con=15",
        "int=10",
        "wis=16",
        "cha=12",
        "hp-base=18",
        "hp=14/27",
        "hit-dice-d8=2/3",
        "save-proficiencies=[wis, cha]",
        "skill-proficiencies=[Insight, Religion]",
        // The Life Domain's Bonus Proficiency: heavy armor too.
        "armor-proficiencies=[light armor, medium armor, heavy armor, shields]",
        "weapon-proficiencies=[simple weapons]",
        "languages=[Common, Dwarvish]",
        "personality-traits=Cito le scritture a ogni pasto, e trovo sempre il versetto giusto per farmi passare il vino.",
    ];
    await rpg("write", "Ettore", "--type", "character", ...ettore.flatMap((field) => ["--set", field]));
    await rpg("write", "Ettore", "--set", "prepared=[[Healing Word]], [[Guiding Bolt]]");
    // What a cleric carries: kinds of the system in stacks, a pack with what it holds, the arms worn, the coins. A pouch in the pack, with something in it:
    // two levels inside.
    await rpg("write", "Borsa di Ettore", "--type", "item", "--set", "item=[[Pouch]]", "--add", "contains=[[Chalk|gessetti]] 3", "--add", "contains=[[Tinderbox|acciarino]] 1");
    await rpg("write", "Zaino di Ettore", "--type", "item", "--set", "item=[[Backpack]]", "--add", "contains=[[Rations|razioni]] 5", "--add", "contains=[[Torch|torce]] 6", "--add", "contains=[[Borsa di Ettore]]");
    await rpg("write", "Ettore", "--add", "inventory=[[Mace]] 1", "--add", "inventory=[[Chain Mail]] 1", "--add", "inventory=[[Shield]] 1", "--add", "inventory=[[Zaino di Ettore]]");
    await rpg("write", "Ettore", "--add", "inventory=[[Hempen Rope|corda di canapa]] 1", "--set", "money=15 gp 7 sp");
    // His holy symbol, a thing of his own, written in his hands (CON-13).
    await rpg("write", "Simbolo sacro d'argento", "--type", "item", "--set", "item=[[Emblem]]", "--in", "Ettore");
    // Two things he is attuned to, of three at most: a pendant a life cleric would wear, and a ring against the mountains' cold.
    await rpg("write", "Ettore", "--add", "inventory=[[Periapt of Wound Closure|pendente della chiusura delle ferite]] 1", "--add", "inventory=[[Ring of Warmth|anello del calore]] 1");
    await rpg("write", "Ettore", "--set", "equipped=[[Mace]], [[Chain Mail]], [[Shield]], [[Periapt of Wound Closure]], [[Ring of Warmth]]");
    await rpg("write", "Ettore", "--set", "attuned=[[Periapt of Wound Closure]], [[Ring of Warmth]]");
    await rpg("write", "Lupa", "--type", "character", "--set", "role=companion", "--set", "creature=[[Wolf]]");
}

/**
 * The world around the inn, for the World map (D-318): Guadoscuro at the centre in its hills, a castle in the mountains to the north, a forest with a tower, a
 * marsh hiding a cave, a temple and a port heard of; the king's road, a path, and a river from a spring in the forest under the bridge to the port, with a
 * towpath along it from the bridge to the mill. Ettore
 * and Lupa came down the road from the castle, with a night at a camp: the trail, and a save at the castle, the start, at the camp and at the inn (D-359). The
 * cave and the spring stay unknown.
 */
async function makeDemoWorld(rpg: (...args: string[]) => Promise<void>, save: (label: string, why: string) => void, torch: string): Promise<void>
{
    const place = (name: string, ...fields: string[]): Promise<void> => rpg("write", name, "--type", "place", ...fields.flatMap((field) => [field.startsWith("environment=") || field.startsWith("contains=") ? "--add" : "--set", field]));
    await place("Guadoscuro", "kind=village", "contains=[[Locanda del Guado]]");
    await place("Rocca di Vetta", "position=21 km N of [[Guadoscuro]]", "kind=castle");
    await place("Campo del Viandante", "kind=camp");
    await place("Ponte di Pietra", "position=12 km E of [[Guadoscuro]]", "kind=bridge");
    await place("Santuario della Luce", "position=26 km E of [[Guadoscuro]]", "kind=temple");
    await place("Torre dei Sussurri", "position=15 km NE of [[Guadoscuro]]", "kind=tower");
    await place("Mulino Rosso", "position=16 km ESE of [[Guadoscuro]]", "kind=mill");
    await place("Porto Salso", "position=40 km SE of [[Guadoscuro]]", "kind=port");
    await place("Grotta del Drago", "position=17 km SW of [[Guadoscuro]]", "kind=cave");
    await place("Sorgente del Bosco", "position=20 km NE of [[Guadoscuro]]");
    await place("Colli del Guado", "position=2 km W of [[Guadoscuro]]", "radius=10 km", "environment=biome: hills", "contains=[[Guadoscuro]]");
    await place("Monti del Corvo", "position=33 km N of [[Guadoscuro]]", "radius=15 km", "environment=biome: mountains", "contains=[[Rocca di Vetta]]");
    await place("Bosco delle Fate", "position=15 km NE of [[Guadoscuro]]", "radius=8 km", "environment=biome: forest", "contains=[[Torre dei Sussurri]]", "contains=[[Sorgente del Bosco]]");
    await place("Palude dei Lamenti", "position=16 km SW of [[Guadoscuro]]", "radius=7 km", "environment=biome: swamp", "environment=terrain: difficult", "contains=[[Grotta del Drago]]");
    await place("Strada del Re", "stops=[[Rocca di Vetta]], 9 km, [[Campo del Viandante]], 13 km, [[Guadoscuro]], 12 km, [[Ponte di Pietra]], 15 km, [[Santuario della Luce]]");
    await place("Sentiero della Torre", "kind=path", "stops=[[Guadoscuro]], 17 km, [[Torre dei Sussurri]]");
    await place("Fiume Scuro", "kind=river", "stops=[[Sorgente del Bosco]], 15 km, [[Ponte di Pietra]], 7 km, [[Mulino Rosso]], 28 km, [[Porto Salso]]");
    await place("Alzaia del Mulino", "kind=path", "stops=[[Ponte di Pietra]], 7 km, [[Mulino Rosso]]");
    // Under the land, the Sottosuolo, with its own city and lake, which a well under the mill reaches; the Selva Fatata mirrors the land, and a ring of
    // mushrooms at the tower opens on it (D-320).
    await place("Città delle Radici", "position=14 km SE of [[Guadoscuro]]", "kind=city");
    await place("Forte del Fungo", "position=6 km W of [[Guadoscuro]]", "kind=castle");
    await place("Lago Nero", "position=8 km S of [[Guadoscuro]]", "radius=6 km", "environment=biome: water");
    await place("Gallerie Profonde", "position=4 km SE of [[Guadoscuro]]", "radius=14 km", "environment=biome: mountains", "contains=[[Città delle Radici]]", "contains=[[Forte del Fungo]]");
    await place("Sottosuolo", "map=under [[Guadoscuro]]", "contains=[[Gallerie Profonde]]", "contains=[[Lago Nero]]");
    await place("Strada Buia", "stops=[[Forte del Fungo]], 23 km, [[Città delle Radici]]");
    // The maps of a square, of a clearing on the road and of the cave (D-325): the village's square with the shop and the north gate it leads to.
    await place("Bottega di Bertoldo");
    await place("Porta nord");
    await place("Piazza del Pozzo", "contains=[[Bottega di Bertoldo]]", "contains=[[Porta nord]]");
    await rpg("write", "Piazza del Pozzo", "--text", ["```map", ...squareMap, "```"].join("\n"));
    await rpg("write", "Guadoscuro", "--add", "contains=[[Piazza del Pozzo]]");
    await place("Radura sulla Strada del Re");
    await rpg("write", "Radura sulla Strada del Re", "--text", ["```map", ...clearingMap, "```"].join("\n"));
    await rpg("write", "Bosco delle Fate", "--add", "contains=[[Radura sulla Strada del Re]]");
    await rpg("write", "Grotta del Drago", "--text", ["```map", ...caveMap, "```"].join("\n"));
    await place("Pozzo del Mulino", "kind=portal", "stops=[[Mulino Rosso]], 1 km, [[Città delle Radici]]");
    await place("Radura Splendente", "position=16 km NE of [[Guadoscuro]]", "kind=shrine");
    await place("Corte delle Lucciole", "position=24 km NNE of [[Guadoscuro]]", "kind=castle");
    await place("Bosco Incantato", "position=18 km NE of [[Guadoscuro]]", "radius=12 km", "environment=biome: forest", "contains=[[Radura Splendente]]", "contains=[[Corte delle Lucciole]]");
    await place("Selva Fatata", "map=mirror of [[Guadoscuro]]", "contains=[[Bosco Incantato]]");
    await place("Via delle Lucciole", "kind=path", "stops=[[Radura Splendente]], 13 km, [[Corte delle Lucciole]]");
    await place("Cerchio di Funghi", "kind=portal", "stops=[[Torre dei Sussurri]], 100 m, [[Radura Splendente]]");
    const known = [
        ...["Santuario della Luce", "Bosco delle Fate", "Torre dei Sussurri", "Sentiero della Torre", "Fiume Scuro", "Alzaia del Mulino", "Mulino Rosso", "Palude dei Lamenti", "Ponte di Pietra", "Porto Salso"],
        ...["Sottosuolo", "Gallerie Profonde", "Città delle Radici", "Forte del Fungo", "Lago Nero", "Strada Buia", "Pozzo del Mulino"],
        ...["Selva Fatata", "Bosco Incantato", "Radura Splendente", "Corte delle Lucciole", "Via delle Lucciole", "Cerchio di Funghi"],
    ];
    await rpg("write", "Ettore", ...known.flatMap((name) => ["--add", `knows=[[${name}]]`]));
    await rpg("write", "Rocca di Vetta", "--add", "contains=[[Ettore]]", "--add", "contains=[[Lupa]]");
    save("start", "start");
    await makeDemoQuests(rpg);
    await makeDemoLore(rpg);

    // Three scenes on the way, each a chapter of the story and a save at its end (D-367); who speaks in one is in it, and what the story tells there happens
    // inside it, as the master does: what the character learns, what changes hands (VIEW-14); someone only seen, by the words seen (VIEW-15).
    const scene = async (title: string, type: string, summary: string, others: string[] = [], told: string[][] = [], seen: string[] = []): Promise<void> => {
        await rpg(
            "scene",
            "open",
            "--title",
            title,
            "--type",
            type,
            ...(others.length === 0 ? [] : ["Ettore", "Lupa", ...others].flatMap((name) => ["--with", name])),
            ...seen.flatMap((words) => ["--seen", words]),
        );

        for (const line of told) {
            await rpg(...line);
        }

        await rpg("scene", "close", "--summary", summary);
    };

    // The castellan tells of his niece and gives his letter; at the inn Bertoldo lets slip the castellan's debts.
    await scene("Il commiato del castellano", "social", "Il castellano affida a Ettore i pellegrini scomparsi sulla Strada del Re, e gli dà tre giorni.", [demoCastellan], [
        ["reveal", `${demoCastellan}#La nipote`],
        ["move", "Lettera del castellano", "--to", "Zaino di Ettore"],
    ]);
    await rpg("thoughts", "Lupa", lupaDiary[0]);

    for (const stop of ["Strada del Re", "Campo del Viandante", "Strada del Re", "Guadoscuro", "Locanda del Guado"]) {
        await rpg("move", "Ettore", "Lupa", "--to", stop);

        // The evening and the night at the camp, out of any settlement: at midnight Ettore eats a ration from his pack (UPK-1).
        if (stop === "Campo del Viandante") {
            await rpg("advance", "--to", "day 1, 20:00");
            // A man in a black cloak watches the fire from the dark, never named; Ettore picks up the seal.
            await scene("La notte al campo", "exploration", "Tracce di carri e un sigillo spezzato accanto al fuoco spento; Lupa fiuta qualcosa verso nord-est.", ["Il Corvo"], [
                ["reveal", "Sigillo spezzato"],
                ["move", "Sigillo spezzato", "--to", "Zaino di Ettore"],
            ], ["Il Corvo=un uomo col mantello nero"]);
            await rpg("thoughts", "Lupa", lupaDiary[1]);
            await rpg("advance", "--to", "day 2, 07:00");
        }

        // Down to the ford at dusk, in the rain, with a torch lit (UPK-3): it still burns at the inn.
        if (stop === "Guadoscuro") {
            await rpg("advance", "--to", "day 2, 17:40");
            await rpg("effect", "add", "Ettore", torch);
            await rpg("advance", "--to", "day 2, 18:00");
        }
    }

    // Mastro Ivo dies on the road, far from Ettore; at the inn Bertoldo tells it, looks the seal over and gives it back.
    await rpg("write", "Mastro Ivo", "--set", "status=dead");
    await scene("Arrivo alla locanda", "social", "Bertoldo parla di luci sulla Torre dei Sussurri e di un mercante che compra sigilli.", ["Bertoldo"], [
        ["reveal", `${demoCastellan}#Il pegno di Porto Salso`],
        ["reveal", "Mastro Ivo", "--status"],
        ["move", "Sigillo spezzato", "--to", "Bertoldo"],
        ["move", "Sigillo spezzato", "--to", "Zaino di Ettore"],
    ]);
    await rpg("thoughts", "Lupa", lupaDiary[2]);

    // The three scenes told as a book, as the master writes them where the story turns (T-227).
    for (const [through, title, text] of demoBook) {
        await rpg("book", "--through", through, "--title", title, "--text", text);
    }

    // In from the village by the door, then by the fire.
    await rpg("move", "Ettore", "--at", "E6");
    await rpg("move", "Lupa", "--at", "F6");
}

/**
 * Vallerana, a town of 1.1 km 9 km west of Guadoscuro among the hills, built dense, its west on a bay: the Borgo Vecchio east, with its square and the gate the
 * road from Guadoscuro reaches; the Darsena west, of docks, along its canal; the Mercato Nuovo north; the Giardini south, a park the character has never seen;
 * the ways through their stops; the other places written as the master writes them, on a way, near a place or only in their quarter, for the engine to find
 * their point (CIT-3). The character knows half the town; the party at the inn on the square. Then Corvinia, a big modern city 30 km south, every street of
 * it known, as from a map: its weight on the page (CIT-8); and Altamarea, a real city of invented streets, 30 km north-east (CIT-12).
 */
async function makeDemoTown(rpg: (...args: string[]) => Promise<void>, folder: string): Promise<void>
{
    const place = (name: string, ...fields: string[]): Promise<void> =>
        rpg("write", name, "--type", "place", ...fields.flatMap((field) => field.startsWith("--") ? [field.slice(0, field.indexOf("=")), field.slice(field.indexOf("=") + 1)] : ["--set", field]));
    await place("Vallerana", "position=9 km W of [[Guadoscuro]]", "radius=1.1 km", "kind=town", 'environment=["fabric: dense", "biome: plains"]', "--in=Colli del Guado");
    await place("Baia di Vallerana", "position=1.6 km W of [[Vallerana]]", "radius=700 m", "environment=biome: water", "--in=Colli del Guado");
    await place("Borgo Vecchio", "position=450 m E of [[Vallerana]]", "radius=650 m", "--in=Vallerana");
    await place("Darsena", "position=500 m W of [[Vallerana]]", "radius=450 m", "--add=environment=fabric: docks", "--in=Vallerana");
    await place("Mercato Nuovo", "position=550 m N of [[Vallerana]]", "radius=350 m", "--add=environment=fabric: market", "--in=Vallerana");
    await place("Giardini", "position=600 m S of [[Vallerana]]", "radius=350 m", "--add=environment=fabric: park", "--in=Vallerana");
    await place("Porta del Guado", "position=1.08 km E of [[Vallerana]]", "kind=gate", "--in=Borgo Vecchio");
    await place("Piazza Grande", "position=300 m E of [[Vallerana]]", "kind=square", "--in=Borgo Vecchio");
    await place("Torre dell'Orologio", "position=250 m N of [[Piazza Grande]]", "kind=hall", "--in=Borgo Vecchio");
    await place("Molo Lungo", "position=850 m W of [[Vallerana]]", "kind=port", "--in=Darsena");
    await place("Bacino", "position=600 m SW of [[Vallerana]]", "--in=Darsena");
    await place("Chiusa", "position=900 m WSW of [[Vallerana]]", "--in=Darsena");
    await place("Piazza del Mercato", "position=600 m N of [[Vallerana]]", "kind=square", "--in=Mercato Nuovo");
    await place("Fontana Antica", "position=650 m S of [[Vallerana]]", "--in=Giardini");
    await place("Corso Maggiore", "kind=avenue", "stops=[[Porta del Guado]], [[Piazza Grande]], [[Molo Lungo]]");
    await place("Via dell'Orologio", "kind=street", "stops=[[Piazza Grande]], [[Torre dell'Orologio]]");
    await place("Via del Mercato", "kind=street", "stops=[[Piazza Grande]], [[Piazza del Mercato]]");
    await place("Scalinata della Torre", "kind=stairs", "stops=[[Torre dell'Orologio]], [[Piazza del Mercato]]");
    await place("Canale dei Pescatori", "kind=canal", "stops=[[Chiusa]], [[Bacino]], [[Molo Lungo]]");
    await place("Viale dei Giardini", "kind=avenue", "stops=[[Piazza Grande]], [[Fontana Antica]]");
    await place("Via del Guado", "stops=[[Guadoscuro]], [[Porta del Guado]]");
    // Written as the master writes them: on a way, near a place, or only in their quarter.
    await place("Locanda della Lanterna", "position=near [[Piazza Grande]]", "kind=inn", "--in=Borgo Vecchio");
    await place("Bottega del Cordaio", "position=on [[Corso Maggiore]]", "kind=shop", "--in=Borgo Vecchio");
    await place("Stazione delle Diligenze", "position=near [[Porta del Guado]]", "kind=station", "--in=Borgo Vecchio");
    await place("Casa del Console", "position=on [[Via dell'Orologio]]", "kind=house", "--in=Borgo Vecchio");
    await place("Tempio della Luce", "kind=temple", "--in=Borgo Vecchio");
    await place("Pescheria", "position=on [[Canale dei Pescatori]]", "kind=shop", "--in=Darsena");
    await place("Casa di Mira", "kind=house", "--in=Darsena");
    await place("Magazzini del Sale", "position=near [[Molo Lungo]]", "--in=Darsena");
    await place("Bottega dello Speziale", "position=on [[Via del Mercato]]", "kind=shop", "--in=Mercato Nuovo");
    await place("Banco dei Cambi", "position=near [[Piazza del Mercato]]", "kind=hall", "--in=Mercato Nuovo");
    await place("Serra", "position=near [[Fontana Antica]]", "--in=Giardini");
    const known = [
        ...["Vallerana", "Baia di Vallerana", "Borgo Vecchio", "Darsena", "Mercato Nuovo", "Porta del Guado", "Piazza Grande", "Torre dell'Orologio", "Molo Lungo"],
        ...["Bacino", "Chiusa", "Piazza del Mercato", "Corso Maggiore", "Via dell'Orologio", "Via del Mercato", "Scalinata della Torre", "Canale dei Pescatori"],
        ...["Via del Guado", "Locanda della Lanterna", "Bottega del Cordaio", "Stazione delle Diligenze", "Casa del Console", "Tempio della Luce", "Banco dei Cambi"],
    ];
    await rpg("write", "Ettore", ...known.flatMap((name) => ["--add", `knows=[[${name}]]`]));
    await makeDemoCity(place, rpg);
    await makeDemoRealCity(place, rpg, folder);

    for (const stop of ["Via del Guado", "Porta del Guado", "Locanda della Lanterna"]) {
        await rpg("move", "Ettore", "Lupa", "--to", stop);
    }
}

/**
 * Palazzo Corvi, a palace by Guadoscuro, for the strip of the levels (LVL-1 to LVL-6, D-641): the Soffitta, with no map, the Primo piano and the Piano terra with theirs, and
 * the Cantina, which the character has never seen, down the service stairs it knows; the grand stairs, the attic's ladder and a lift between the floors. Ettore
 * on the Primo piano, Lupa on the Piano terra. Then the Rete, levels down a descent with no place on the map, the first two known, for `move` to take them there;
 * a ship, its two decks under its map, and a third it does not know, with a cabin and a galley it knows; a dungeon it does not know, with a cell it knows; and a lighthouse
 * of ten levels. In the palace a scene with thugs, the count's steward and a veiled stranger, one thug out of the fight in the 5e, a guard dead.
 */
async function makeDemoLevels(rpg: (...args: string[]) => Promise<void>, folder: string, system: DemoSystem): Promise<void>
{
    const place = (name: string, ...fields: string[]): Promise<void> =>
        rpg("write", name, "--type", "place", ...fields.flatMap((field) => field.startsWith("--") ? [field.slice(0, field.indexOf("=")), field.slice(field.indexOf("=") + 1)] : ["--set", field]));
    await place("Palazzo Corvi", "position=400 m N of [[Guadoscuro]]", "--text=Il palazzo dei Corvi, tre piani di pietra grigia sopra una cantina che nessuno nomina.");
    await place("Cantina", "level=-1", "--in=Palazzo Corvi");
    await place("Piano terra", "level=0", "--in=Palazzo Corvi", "--text=L'atrio, le cucine, la porta sul cortile.");
    await place("Primo piano", "level=1", "--in=Palazzo Corvi", "--text=La galleria dei ritratti e lo studio del conte.");
    await place("Soffitta", "level=2", "--in=Palazzo Corvi");
    await rpg("write", "Primo piano#Pianta", "--text", ["```map", ...floorMap, "```"].join("\n"));
    await rpg("write", "Piano terra#Pianta", "--text", ["```map", ...groundMap, "```"].join("\n"));
    await place("Scalone", "kind=stairs", "stops=[[Piano terra]], 6 m, [[Primo piano]]");
    await place("Scala di servizio", "kind=stairs", "stops=[[Cantina]], 4 m, [[Piano terra]]");
    await place("Scala della soffitta", "kind=ladder", "stops=[[Primo piano]], 3 m, [[Soffitta]]");
    await place("Montacarichi", "kind=lift", "stops=[[Piano terra]], 6 m, [[Primo piano]]");
    await place("Rete");

    for (const level of [1, 2, 3, 4]) {
        await place(`Livello ${level}`, `level=${-level}`, "--in=Rete");
    }

    await place("Discesa", "kind=discesa", "stops=[[Livello 1]], 100 m, [[Livello 2]], 100 m, [[Livello 3]], 100 m, [[Livello 4]]");
    // A ship whose decks lie under its map, each a map of the World's, grouped under the ship.
    await place("Nave Corvina", "map=own");
    await place("Coperta", "level=1", "map=under [[Nave Corvina]]", "--in=Nave Corvina");
    await place("Stiva", "level=0", "map=under [[Nave Corvina]]", "--in=Nave Corvina");
    await place("Cassero", "position=0 km E, 0 km N", "--in=Coperta");
    await place("Deposito", "position=20 m N of [[Cassero]]", "--in=Stiva");
    await place("Boccaporto", "kind=trapdoor", "stops=[[Cassero]], 6 m, [[Deposito]]");
    // Maps the character does not know, with a place it knows on each (VIEW-7): a deck under the ship's, down a ladder it knows; a dungeon of its own.
    await place("Ponte inferiore", "level=-1", "map=under [[Nave Corvina]]", "--in=Nave Corvina");
    await place("Cabina del nostromo", "position=0 km E, 0 km N", "--in=Ponte inferiore");
    await place("Cambusa", "position=12 m E of [[Cabina del nostromo]]", "--in=Ponte inferiore");
    await place("Scaletta", "kind=ladder", "stops=[[Deposito]], 4 m, [[Cabina del nostromo]]");
    await place("Sotterraneo dei Corvi", "map=own");
    await place("Cella del monaco", "position=0 km E, 0 km N", "--in=Sotterraneo dei Corvi");
    // A lighthouse of ten levels, more than a strip shows at once, up one spiral stair, for `move` to take the party there.
    const lighthouse = ["Base del faro", ...[1, 2, 3, 4, 5, 6, 7, 8].map((level) => `Piano ${level} del faro`), "Lanterna del faro"];
    await place("Faro dei Corvi", "position=2 km W of [[Guadoscuro]]");

    for (const [level, name] of lighthouse.entries()) {
        await place(name, `level=${level}`, "--in=Faro dei Corvi");
    }

    await place("Scala a chiocciola", "kind=stairs", `stops=${lighthouse.map((name) => `[[${name}]]`).join(", 4 m, ")}`);
    const known = [
        ...["Palazzo Corvi", "Piano terra", "Primo piano", "Soffitta", "Scalone", "Scala di servizio", "Scala della soffitta", "Montacarichi", "Rete", "Livello 1", "Livello 2"],
        ...["Discesa", "Nave Corvina", "Coperta", "Stiva", "Cassero", "Deposito", "Boccaporto", "Cabina del nostromo", "Cambusa", "Scaletta", "Cella del monaco"],
        ...["Faro dei Corvi", ...lighthouse, "Scala a chiocciola"],
    ];
    await rpg("write", "Ettore", ...known.flatMap((name) => ["--add", `knows=[[${name}]]`]));
    await rpg("move", "Ettore", "Lupa", "--to", "Palazzo Corvi");
    await rpg("move", "Ettore", "--to", "Primo piano");
    await rpg("move", "Ettore", "--at", "D3");
    await rpg("move", "Lupa", "--to", "Piano terra");
    await rpg("move", "Lupa", "--at", "F4");
    // Four thugs of the scene in the palace (CON-3), as the character sees them: three on the Piano terra with Lupa, two of them hostile, one on the Primo piano;
    // in the 5e thugs of its own, with their hit points.
    await rpg("write", "Sgherro", "--type", "creature", ...(system === "5e" ? ["--set", "creature=[[Thug]]"] : []), "--text", "Uno sgherro del conte.");
    // Others of the scene with a page (VIEW-4): the count's steward, whom Ettore knows, with his picture, hostile on the Piano terra; a veiled woman he does not
    // know on the Primo piano, hostile; a guard of the palace, dead, whom the strip leaves out as the map does.
    copyFileSync(join(import.meta.dirname, "brigante.webp"), join(folder, "images", "Gaspare Corvi.webp"));
    await rpg("write", "Gaspare Corvi", "--type", "character", "--set", "role=npc", "--set", "image=[[Gaspare Corvi.webp]]", "--text", "Il castaldo del conte.");
    await rpg("write", "Donna velata", "--type", "character", "--set", "role=npc", "--text", "Nessuno sa chi sia.");
    await rpg("write", "Guardia del palazzo", "--type", "character", "--set", "role=npc", "--text", "Una guardia dei Corvi.");
    await rpg("write", "Ettore", "--add", "knows=[[Gaspare Corvi]]");
    await rpg("move", "Gaspare Corvi", "Guardia del palazzo", "--to", "Piano terra");
    await rpg("move", "Gaspare Corvi", "--at", "G3");
    await rpg("move", "Guardia del palazzo", "--at", "C5");
    await rpg("move", "Donna velata", "--to", "Primo piano");
    await rpg("move", "Donna velata", "--at", "N3");
    await rpg("scene", "open", "--title", "Ospiti indesiderati", "--type", "social", "--place", "Palazzo Corvi", "--with", "Ettore", "--with", "Lupa", "--creatures", "Sgherro=4", "--seen", "Sgherro=sgherro");
    await rpg("scene", "add", "--with", "Gaspare Corvi", "--with", "Donna velata", "--with", "Guardia del palazzo", "--seen", "Donna velata=donna velata");

    for (const [copy, deck, square] of [["Sgherro 1", "Piano terra", "D3"], ["Sgherro 2", "Piano terra", "E5"], ["Sgherro 3", "Piano terra", "K2"], ["Sgherro 4", "Primo piano", "J6"]]) {
        await rpg("move", copy, "--to", deck, "--at", square);
    }

    await rpg("scene", "hostile", "--who", "Sgherro 1", "--who", "Sgherro 2", "--who", "Gaspare Corvi", "--who", "Donna velata");
    await rpg("write", "Guardia del palazzo", "--set", "status=dead");

    // In the 5e a thug at 0, out of the fight: grey on the strip, as on the map and in Turns.
    if (system === "5e") {
        await rpg("change", "Sgherro 2", "hp", "--to", "0");
    }
}

/** The Piano terra of Palazzo Corvi: the hall, the kitchen with its hearth, the grand stairs and the service stairs down, the door to the yard. */
const groundMap = [
    "##############",
    "#SS.....#....#",
    "#SS.....+..CC#",
    "#.......#....#",
    "#.......#..r.#",
    "#d......+....#",
    "######+#######",
    "",
    "S scalone: stairs",
    "d scala di servizio: stairs",
    "C focolare: hearth, blocks",
    "r madia: crate, blocks",
    "G7 → [[Guadoscuro]]",
];

/** The Primo piano of Palazzo Corvi: the gallery, the count's study, the grand stairs and the attic's ladder. */
const floorMap = [
    "################",
    "#SS....#.......#",
    "#SS....+...tt..#",
    "#......#...tt..#",
    "###+####.......#",
    "#......+.......#",
    "#.L....#..cc...#",
    "################",
    "",
    "S scalone: stairs",
    "L scala della soffitta: ladder",
    "t scrittoio: table, difficult",
    "c cassapanca: crate, blocks",
];

/**
 * Corvinia, a big modern city 3 km wide in radius 30 km south of Guadoscuro: a centre and eight quarters round it, of every fabric; a grid of avenues and
 * streets through crossings, and places in each quarter; the character knows it all, as from a map, and the way from Guadoscuro.
 */
async function makeDemoCity(place: (name: string, ...fields: string[]) => Promise<void>, rpg: (...args: string[]) => Promise<void>): Promise<void>
{
    const [x0, y0] = [-10, -30];
    const at = (x: number, y: number): string => `position=${Math.abs(x0 + x).toFixed(3)} km ${x0 + x < 0 ? "W" : "E"}, ${Math.abs(y0 + y).toFixed(3)} km ${y0 + y < 0 ? "S" : "N"}`;
    const fabrics = ["industrial", "dense", "sparse", "park", "market", "docks", "slum", "ruins"];
    const quarters = fabrics.map((fabric, index) => ({ name: `Corvinia ${index + 1}`, fabric, x: 1.9 * Math.cos(index * Math.PI / 4), y: 1.9 * Math.sin(index * Math.PI / 4) }));
    const known = ["Corvinia", "Centro di Corvinia", ...quarters.map((quarter) => quarter.name)];
    await place("Corvinia", at(0, 0), "radius=3 km", "kind=city", 'environment=["fabric: dense", "biome: plains"]');
    await place("Centro di Corvinia", at(0, 0), "radius=1.1 km", "--in=Corvinia");

    for (const quarter of quarters) {
        await place(quarter.name, at(quarter.x, quarter.y), "radius=1.1 km", `--add=environment=fabric: ${quarter.fabric}`, "--in=Corvinia");
    }

    // The crossings of the grid, 600 m apart, each in the quarter whose centre is nearest, and the ways through them, a row or a column at a time.
    const holder = (x: number, y: number): string => [{ name: "Centro di Corvinia", x: 0, y: 0 }, ...quarters].sort((one, other) => Math.hypot(one.x - x, one.y - y) - Math.hypot(other.x - x, other.y - y))[0].name;
    const steps = [-2.4, -1.8, -1.2, -0.6, 0, 0.6, 1.2, 1.8, 2.4];
    const crossings = new Map<string, string>();

    for (const x of steps) {
        for (const y of steps) {
            if (Math.hypot(x, y) < 2.8) {
                const name = `Incrocio ${steps.indexOf(x) + 1}-${steps.indexOf(y) + 1}`;
                crossings.set(`${x} ${y}`, name);
                await place(name, at(x, y), `--in=${holder(x, y)}`);
                known.push(name);
            }
        }
    }

    for (const [index, value] of steps.entries()) {
        for (const [axis, kind] of [["row", index % 2 === 0 ? "avenue" : "street"], ["column", index % 2 === 0 ? "street" : "avenue"]] as const) {
            const stops = steps.map((other) => crossings.get(axis === "row" ? `${other} ${value}` : `${value} ${other}`)).filter((name) => name !== undefined);

            if (stops.length >= 2) {
                const name = `${kind === "avenue" ? "Viale" : "Via"} ${index + 1} di Corvinia`;
                await place(name, `kind=${kind}`, `stops=${stops.map((stop) => `[[${stop}]]`).join(", ")}`);
                known.push(name);
            }
        }
    }

    // A few places in each quarter, set by the engine on its ways.
    for (const [index, quarter] of quarters.entries()) {
        for (const [at, kind] of ["shop", "house", "hall", "station"].entries()) {
            const name = `${["Bottega", "Casa", "Sala", "Stazione"][at]} ${index + 1} di Corvinia`;
            await place(name, `kind=${kind}`, `--in=${quarter.name}`);
            known.push(name);
        }
    }

    await place("Strada di Corvinia", "stops=[[Guadoscuro]], [[Incrocio 5-1]]");
    known.push("Strada di Corvinia");
    await rpg("write", "Ettore", ...known.flatMap((name) => ["--add", `knows=[[${name}]]`]));
}

/**
 * Altamarea, a real city 30 km north-east of Guadoscuro (CIT-9–CIT-12), with no web: its file of invented streets first (test/demo/real-city.ts), so that
 * the engine finds its centre and its streets there; its places by their positions or beside a place or a real way, never searched; a street page with a
 * real street's name, and one of its own. The character knows it all.
 */
async function makeDemoRealCity(place: (name: string, ...fields: string[]) => Promise<void>, rpg: (...args: string[]) => Promise<void>, folder: string): Promise<void>
{
    const { name, real } = demoRealCity;
    writeDemoRealCity(folder);
    await place(name, "position=30 km NE of [[Guadoscuro]]", `radius=${demoRealCity.radius} m`, "kind=city", 'environment=["fabric: dense", "biome: plains"]', `real=${real}`);
    await place("Faro di Altamarea", `position=300 m E of [[${name}]]`, "kind=tower", `--in=${name}`);
    await place("Taverna della Marea", "position=near [[Faro di Altamarea]]", "kind=inn", `--in=${name}`);
    await place("Mercato del Pesce", `position=250 m W of [[${name}]]`, "kind=square", `--in=${name}`);
    await place("Stazione di Altamarea", "position=on [[Ferrovia Costiera]]", "kind=station", `--in=${name}`);
    await place("Casa della Vedova", "position=on [[Via del Vento]]", "kind=house", `--in=${name}`);
    await place("Vicolo dei Pescatori", "kind=alley", "stops=[[Stazione di Altamarea]], [[Mercato del Pesce]]");
    await place("Corso del Faro", "kind=avenue", "stops=[[Mercato del Pesce]], [[Faro di Altamarea]]");
    const known = [name, "Faro di Altamarea", "Taverna della Marea", "Mercato del Pesce", "Stazione di Altamarea", "Casa della Vedova", "Vicolo dei Pescatori", "Corso del Faro"];
    await rpg("write", "Ettore", ...known.flatMap((one) => ["--add", `knows=[[${one}]]`]));
}

/**
 * A brawl at the inn, so that Combat is always there to look at (D-314): two bandits the character does not know, as it sees them (D-416), marked hostile as
 * they attack (D-415), on the map, in the order of the turns, Ettore's first.
 */
async function makeDemoFight(rpg: (...args: string[]) => Promise<void>, folder: string, system: DemoSystem): Promise<void>
{
    const now = "Due incappucciati rovesciano i tavoli e sguainano i coltelli";
    // A creature of the campaign, over the system's in the 5e, with its mini (D-420), made once by Codex for the demo.
    copyFileSync(join(import.meta.dirname, "brigante.webp"), join(folder, "images", "Brigante.webp"));
    const base = system === "5e" ? ["--set", "creature=[[Bandit]]"] : [];
    await rpg("write", "Brigante", "--type", "creature", ...base, "--set", "image=[[Brigante.webp]]", "--text", "Un brigante della Strada del Re.");
    await rpg("scene", "open", "--title", "Rissa alla locanda", "--type", "combat", "--place", "Locanda del Guado", "--creatures", "Brigante=2", "--seen", "Brigante=brigante incappucciato", "--now", now);
    await rpg("move", "Brigante 1", "--at", "I4");
    await rpg("move", "Brigante 2", "--at", "G7");
    // The order the demo master's fight tells its turns in (test/demo/master.ts).
    await rpg("scene", "order", "--order", "Ettore", "--order", "Brigante 1", "--order", "Brigante 2", "--order", "Lupa");
    await rpg("scene", "hostile", "--who", "Brigante 1", "--who", "Brigante 2");

    // Ettore has swung once in the 5e: his action is used, the bonus action and the reaction free (D-453); free play counts no uses of a turn.
    if (system === "5e") {
        await rpg("scene", "use", "--who", "Ettore", "--uses", "attack");
    }
}

/**
 * Two streets of Guadoscuro (D-660), and the party on one of them with two brigands: the Via dei Cordai, of slabs along the houses, a cart, lanterns, a
 * grate, a hitching post and a fence with its gate before a courtyard crossed by a dirt lane; the Via della Banchina, of sidewalks with their kerb, asphalt,
 * a zebra crossing, street lamps, a hydrant, three cars parked in a row, a fence with a double gate before a car park of two rows, and a warehouse's shutter.
 */
async function makeDemoStreet(rpg: (...args: string[]) => Promise<void>, folder: string, system: DemoSystem, look: "fantasy" | "modern"): Promise<void>
{
    appendFileSync(join(folder, "campaign.yaml"), streetKinds);
    await rpg("write", "Via dei Cordai", "--type", "place", "--text", ["La via che scende dalla piazza al ponte, coi cordai sotto i portici.", "", "```map", ...cordaiMap, "```"].join("\n"));
    await rpg("write", "Via della Banchina", "--type", "place", "--text", ["La via del porto sotto le luci al sodio.", "", "```map", ...banchinaMap, "```"].join("\n"));
    await rpg("write", "Guadoscuro", "--add", "contains=[[Via dei Cordai]]", "--add", "contains=[[Via della Banchina]]");
    const street = look === "fantasy" ? "Via dei Cordai" : "Via della Banchina";
    await rpg("move", "Ettore", "Lupa", "--to", street);
    copyFileSync(join(import.meta.dirname, "brigante.webp"), join(folder, "images", "Brigante.webp"));
    const base = system === "5e" ? ["--set", "creature=[[Bandit]]"] : [];
    await rpg("write", "Brigante", "--type", "creature", ...base, "--set", "image=[[Brigante.webp]]", "--text", "Un brigante della Strada del Re.");
    await rpg("scene", "open", "--title", "Agguato in strada", "--type", "exploration", "--place", street, "--creatures", "Brigante=2", "--seen", "Brigante=brigante incappucciato", "--now", "Due incappucciati sbucano dal buio");
    const squares = look === "fantasy" ? { Ettore: "F6", Lupa: "G7", "Brigante 1": "J3", "Brigante 2": "L9" } : { Ettore: "J5", Lupa: "K2", "Brigante 1": "P6", "Brigante 2": "E10" };

    for (const [who, square] of Object.entries(squares)) {
        await rpg("move", who, "--at", square);
    }
}

/**
 * What each paragraph of the demo master's fight changes before its words (test/demo/master.ts), as a master's commands: Ettore's blow, which puts the
 * fight back as it began, so that it can be told again and again; the first brigand's charge, a token moved; his axe, Ettore hurt and the master's face;
 * the second brigand, a token moved; Lupa's bite, her token moved and, in the 5e, the brigand hurt.
 */
function fightActs(system: DemoSystem): string[][][]
{
    const fifth = system === "5e";
    return [
        [
            ["move", "Brigante 1", "--at", "I4"],
            ["move", "Brigante 2", "--at", "G7"],
            ["move", "Lupa", "--at", "F6"],
            ...(fifth ? [["change", "Ettore", "hp", "--to", "14"], ["change", "Brigante 1", "hp", "--to", "7"], ["change", "Brigante 2", "hp", "--to", "11"]] : [["effect", "end", "Ettore", "Spalla ferita"]]),
        ],
        [["move", "Brigante 1", "--at", "F5"]],
        [fifth ? ["change", "Ettore", "hp", "--to", "9"] : ["effect", "add", "Ettore", "Spalla ferita"], ["mood", "master", "worried", "--moment"]],
        [["move", "Brigante 2", "--at", "H6"]],
        [["move", "Lupa", "--at", "G7"], ...(fifth ? [["change", "Brigante 2", "hp", "--to", "4"]] : [])],
    ];
}

/**
 * What Ettore knows of the world besides its places, for World (VIEW-11): people, factions, a legend, a past event and a creature, some with a secret he has not
 * discovered; his documents; and the calendar, from a day of autumn (TIM-8).
 */
async function makeDemoLore(rpg: (...args: string[]) => Promise<void>): Promise<void>
{
    const page = async (name: string, type: string, text: string, secret?: string): Promise<void> => {
        await rpg("write", name, "--type", type, ...(type === "character" ? ["--set", "role=npc"] : []), "--text", text);

        if (secret !== undefined) {
            await rpg("write", `${name}#Verità`, "--secret", "--text", secret);
        }
    };

    await page(
        "Bertoldo",
        "character",
        "L'oste della Locanda del Guado: grosso, calvo, con le chiavi delle stanze al collo e un'opinione su tutto.\n\nHa servito trent'anni nella Guardia della Rocca prima di comprare la locanda.",
        "Compra di nascosto i sigilli spezzati che i pellegrini lasciano.",
    );
    await page(demoCastellan, "character", "Ser Aldo di Vetta, signore della Rocca: vecchio, cortese, stanco di una guerra che nessuno ricorda più.");
    // A section the character learns in the first scene, a secret at the inn (VIEW-14); his letter in his hands until he gives it.
    await rpg("write", `${demoCastellan}#La nipote`, "--text", "Tra i sei pellegrini scomparsi c'è sua nipote, Agnese. Davanti alla Guardia non ne parla.");
    await rpg("write", `${demoCastellan}#Il pegno di Porto Salso`, "--secret", "--text", "Deve trecento monete ai mercanti di Porto Salso: da un anno il suo sigillo lo tengono loro in pegno.");
    await page("Mastro Ivo", "character", "Un mercante di stoffe che fa la Strada del Re due volte al mese, col carro dipinto di giallo.");
    // Whom the character sees only once, by night, and never by name.
    await page("Il Corvo", "character", "Un predone che segue i pellegrini sulla Strada del Re e non si lascia mai vedere in faccia.");
    await page("Il traghettatore", "character", "Porta gente e bestie da una riva all'altra del Fiume Scuro, ma solo con la sua lanterna accesa.");
    await page("Sorella Ilde", "character", "La custode del Santuario della Luce, che cura i viandanti e non chiede mai da dove vengono.", "Era una dei Sussurranti, prima di fuggire.");
    await page("Guardia della Rocca", "faction", "I soldati del castellano: tengono la Strada del Re fino al Ponte di Pietra, e poco oltre.");
    await page("I Sussurranti", "faction", "Si dice che si incontrino alla Torre dei Sussurri nelle notti senza luna, e che parlino con chi non c'è più.", "Rapiscono i pellegrini per un rito alla luna nuova.");
    await page(
        "La leggenda della Torre",
        "topic",
        "Una torre senza porte nel Bosco delle Fate: chi ci passa accanto di notte sente il proprio nome sussurrato.\n\nI vecchi del villaggio dicono che la costruì un mago che voleva parlare coi morti.",
    );
    await page("L'inverno della Grande Piena", "event", "Vent'anni fa il Fiume Scuro si portò via il vecchio ponte e mezzo villaggio; il Mulino Rosso fu l'unico a restare in piedi.");
    await page("Spettro del guado", "creature", "Una figura pallida che sale dall'acqua nelle notti di nebbia. Il traghettatore giura di averla vista.", "È la figlia dell'alchimista, annegata nella Grande Piena.");
    const known = ["Bertoldo", "Il castellano di Rocca di Vetta", "Mastro Ivo", "Il traghettatore", "Sorella Ilde", "Guardia della Rocca", "I Sussurranti", "La leggenda della Torre", "L'inverno della Grande Piena", "Spettro del guado"];
    await rpg("write", "Ettore", ...known.flatMap((name) => ["--add", `knows=[[${name}]]`]));

    // The documents (VIEW-11): a letter and a torn page he carries, the page with a line he made out; a notice read at the inn.
    const document = (name: string, kind: string, text: string): Promise<void> => rpg("write", name, "--type", "item", "--set", `document=${kind}`, "--text", text);
    await document(
        "Lettera del castellano",
        "letter",
        "Pergamena spessa, col sigillo azzurro della Rocca.\n\n*A chiunque incontri il latore: Ettore di Pietrafonda viaggia per mio conto sulla Strada del Re. Dategli acqua, fuoco e risposte.*\n\n— Ser Aldo di Vetta, castellano",
    );
    await document("Pagina strappata", "book", "Un foglio strappato da un libro di preghiere, trovato accanto al fuoco spento del Campo del Viandante. Il margine è pieno di segni a carboncino.");
    await rpg("write", "Pagina strappata#Il margine", "--secret", "--text", "Fra i segni, una frase leggibile: «alla luna nuova la torre apre la bocca».");
    await document("Avviso della Guardia", "notice", "Inchiodato alla porta della locanda:\n\n**TAGLIA** — Dieci monete d'oro a chi porta notizie dei pellegrini scomparsi sulla Strada del Re. Rivolgersi alla Guardia della Rocca.");
    await rpg("write", demoCastellan, "--add", "inventory=[[Lettera del castellano]]");
    await rpg("write", "Zaino di Ettore", "--add", "contains=[[Pagina strappata]]");
    // A seal of the Rocca, broken, by the cold fire of the camp: the character finds it there (VIEW-14).
    await rpg("write", "Sigillo spezzato", "--type", "item", "--text", "Mezzo sigillo di ceralacca azzurra, col monte della Rocca di Vetta spaccato a metà.");
    await rpg("write", "Campo del Viandante", "--add", "contains=[[Sigillo spezzato]]");
    await rpg("write", "Ettore", "--add", "knows=[[Avviso della Guardia]]", "--add", "knows=[[Pagina strappata#Il margine]]");
    await rpg("config", "calendar-start", "28 October 1491");
}

/** The quests of the demo (D-367): the main one with goals, a counter, a clock and a deadline; two on the side; one done and one failed. */
async function makeDemoQuests(rpg: (...args: string[]) => Promise<void>): Promise<void>
{
    const quest = (name: string, fields: string[], text: string): Promise<void> => rpg("write", name, "--type", "quest", ...fields.flatMap((field) => ["--set", field]), "--text", text);
    await quest(
        "Ritrovare i pellegrini",
        ["status=open", "kind=main", "giver=Il castellano di Rocca di Vetta", "place=[[Torre dei Sussurri]]", "sigilli=1/3", "clock=2/6", "clock-name=I rapitori lasciano la torre", "deadline=day 4, 06:00"],
        [
            "Sei pellegrini sono spariti sulla Strada del Re, fra la Rocca e Guadoscuro. Chi li ha presi lascia sigilli spezzati.",
            "",
            "- [x] Ascoltare il castellano",
            "- [x] Cercare tracce al Campo del Viandante",
            "- [ ] Seguire le luci della Torre dei Sussurri",
            "- [ ] Riportare i pellegrini alla Rocca",
        ].join("\n"),
    );
    await quest(
        "Il vino di Bertoldo",
        ["status=open", "giver=Bertoldo", "place=[[Locanda del Guado]]", "botti=1/3"],
        [
            "Il vino buono di Bertoldo è finito, e le botti del mulino non arrivano.",
            "",
            "- [ ] Trovare tre botti al Mulino Rosso",
        ].join("\n"),
    );
    await quest(
        "La lanterna del traghettatore",
        ["status=open", "giver=Il traghettatore", "place=[[Locanda del Guado]]"],
        "Il traghettatore ha perso la sua lanterna nella rissa: senza, di notte non attraversa.\n\n- [ ] Ritrovare la lanterna nella locanda",
    );
    await quest("La scorta al mercato", ["status=done", "giver=Mastro Ivo"], "Ettore ha scortato il carro di Mastro Ivo fino al mercato della Rocca.\n\n- [x] Arrivare al mercato");
    await quest("Il carro rovesciato", ["status=failed"], "Il carro nella radura era vuoto quando Ettore è arrivato.\n\n- [ ] Trovare il carrettiere");
}
