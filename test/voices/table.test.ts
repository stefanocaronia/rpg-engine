// The characters who speak for themselves at the table (D-681): how their chats live beside the master's, and the command that has them speak, with the diary
// they keep.
import { existsSync, mkdirSync, readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { runCommandLine } from "../../src/cli/command-line.ts";
import { voice } from "../../src/commands/voice/voice.ts";
import type { Context } from "../../src/core/context.ts";
import { SessionStore } from "../../src/core/session-store.ts";
import { FileStore, withFiles } from "../../src/core/store.ts";
import type { MasterChat, MasterDriver, MasterEvent, MasterOptions } from "../../src/master/index.ts";
import { readFlow, writeFlow } from "../../src/server/flow/index.ts";
import { type TableChat, tableChat, type TableChatOptions } from "../../src/server/table/chat/index.ts";
import { heardText, holds } from "../../src/server/table/chat/voices/heard.ts";
import { storyMarks } from "../../src/server/table/marks.ts";
import { inPlay, makeTempFolder, removeFolder, testContext } from "../support.ts";

/** A chat of the host's the test drives: the master's, or a character's, by its role. */
interface FakeChat extends MasterChat
{
    options: MasterOptions;
    sent: string[];
    interrupted: number;
    closed: boolean;
    emit(event: MasterEvent): void;
    /** Answers the last words: what is kept and the passage, in pieces, and the turn's end. */
    answer(text: string): void;
}

const driver: MasterDriver = {
    open: () => {
        throw new Error("The test opens through its own open.");
    },
    missing: () => undefined,
    program: () => ({ command: "claude-program", args: [] }),
    environment: (environment) => ({ ...environment }),
    models: () => Promise.resolve([]),
    model: "sonnet",
    efforts: ["low", "high"],
};

describe("at the table", () => {
    let root: string;
    let home: string;
    let chats: FakeChat[];
    let timers: { ms: number; run: () => void; }[];
    let logged: string[];
    let context: Context;
    let table: TableChat;
    let clock: number;
    let wentBack: string | undefined;

    const fakeChat = (options: MasterOptions): FakeChat => {
        let listener: ((event: MasterEvent) => void) | undefined;
        const fake: FakeChat = {
            options,
            sent: [],
            interrupted: 0,
            closed: false,
            send: (text) => {
                fake.sent.push(text);
                return true;
            },
            onEvent: (given) => (listener = given),
            interrupt: () => void fake.interrupted++,
            close: () => void (fake.closed = true),
            emit: (event) => (fake.closed ? undefined : listener?.(event)),
            answer: (text) => {
                for (const piece of text.match(/[\s\S]{1,7}/g) ?? []) {
                    fake.emit({ type: "text", block: 0, text: piece });
                }

                fake.emit({ type: "turnEnd", reason: "done" });
            },
        };
        return fake;
    };

    const options = (): TableChatOptions => ({
        root,
        home,
        environment: { PATH: "/bin" },
        platform: "linux",
        userHome: "/home/player",
        open: (_host, given) => {
            const chat = fakeChat(given);
            chats.push(chat);
            return chat;
        },
        driver: (host) => (host === "claudeCode" ? driver : undefined),
        elsewhere: () => false,
        changed: () => undefined,
        idle: () => undefined,
        now: () => (clock += 1000),
        later: (ms, run) => {
            const timer = { ms, run };
            timers.push(timer);
            return () => void (timers = timers.filter((one) => one !== timer));
        },
        marks: (text) => withFiles(new FileStore(context.systemFolders), () => storyMarks(root, context, text)),
        wentBackTo: () => wentBack,
        newChatBegun: () => void (wentBack = undefined),
        log: (line) => void logged.push(line),
    });

    const play = async (...words: string[]): Promise<string> => {
        const result = await runCommandLine(words, context);
        expect(result.exitCode, result.output).toBe(0);
        return result.output;
    };

    const say = (input: Partial<Parameters<typeof voice.run>[0]> & { character: string; }, signal?: AbortSignal): Promise<string> =>
        Promise.resolve(voice.run({ unheard: [], ...input }, { ...context, ...(signal === undefined ? {} : { signal }) })).then((result) => voice.format(result));

    const settled = async (until: () => boolean): Promise<void> => {
        for (let tries = 0; tries < 200 && !until(); tries++) {
            await new Promise((done) => setTimeout(done, 1));
        }

        expect(until()).toBe(true);
    };

    /** The character's chat that was opened last, once it is asked. */
    const asked = async (count: number, sent = 1): Promise<FakeChat> => {
        await settled(() => chats.length > count && chats[count].sent.length >= sent);
        return chats[count];
    };

    const shown = (): { text: string; voice?: object; }[] =>
        table.shown().messages.flatMap((message) => (message.from === "master" && message.work !== true ? [{ text: message.text, ...(message.voice === undefined ? {} : { voice: message.voice }) }] : []));
    const flowFile = (): string => join(root, "sessions", "table-chats", readdirSync(join(root, "sessions", "table-chats")).sort().at(-1)!);

    const openWith = (...who: string[]): Promise<string> => play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", ...who.flatMap((name) => ["--with", name]));
    const ok = (words: string): string => `Keeps: no\n\n---\n\n${words}`;
    const wait = (ms = 20): Promise<void> => new Promise((done) => setTimeout(done, ms));

    beforeEach(async () => {
        root = makeTempFolder();
        home = makeTempFolder();
        chats = [];
        timers = [];
        logged = [];
        wentBack = undefined;
        clock = Date.parse("2026-12-31T20:00:00Z");
        context = { ...testContext(root), now: () => new Date(clock += 1000), chat: { calls: 0, atTable: true } };
        await play("init", "--name", "Prova", "--language", "it");
        inPlay(root);
        await play("write", "Bottega", "--type", "place", "--text", "Una sartoria.");
        await play("write", "Ettore", "--type", "character", "--set", "role=pc", "--text", "Un fabbro.");
        await play("write", "Iole", "--type", "character", "--set", "role=npc", "--text", "Una sarta.\n\n> [!secret] Il cappotto\n> Non l'ha mai consegnato.\n\n> [!secret] La trama\n> Muore in primavera.");
        await play("write", "Bilal", "--type", "character", "--set", "role=npc", "--text", "Il ragazzo di bottega.");
        await play("move", "Ettore", "--to", "Bottega");
        await play("move", "Iole", "--to", "Bottega");
        await play("move", "Bilal", "--to", "Bottega");
        await play("reveal", "Iole#Il cappotto", "--to", "Iole");
        table = tableChat(options());
        context.voices = table.voices;
        context.page = { choose: () => Promise.resolve(undefined), askTold: (told) => table.askTold(told), turnTold: (told) => table.turnTold(told), untold: (told) => table.untold(told), unseen: () => table.unseen() };
        expect(table.open({ host: "claudeCode", model: "sonnet", effort: "low" })).toBeUndefined();
    });

    afterEach(() => {
        removeFolder(root);
        removeFolder(home);
    });

    it("has a character answer in a chat of their own, with who they are and no tool, in the master's model, and shows their words as they come", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Buonasera. Mi hanno detto che legge le carte.");
        const answer = say({ character: "Iole", told: "La tenda si scosta e la lampada trema un poco sul panno verde.", moment: "È entrato bagnato." });
        const iole = await asked(1);
        expect(iole.options).toMatchObject({ model: "sonnet", effort: "low", allowed: [] });
        expect(iole.options.folder.startsWith(home)).toBe(true);
        expect(iole.options.environment.RPG_TABLE_MASTER).toBeUndefined();
        expect(iole.options.role).toContain("You are one person of a world");
        expect(iole.options.role).toContain("Una sarta.");
        expect(iole.options.role).toContain("Non l'ha mai consegnato.");
        expect(iole.options.role).not.toContain("Muore in primavera");
        expect(iole.sent[0]).toContain("Buonasera. Mi hanno detto che legge le carte.");
        expect(iole.sent[0]).toContain("La tenda si scosta");
        expect(iole.sent[0]).toContain("È entrato bagnato.");
        expect(table.shown().chat?.speaks).toBeDefined();
        iole.emit({ type: "text", block: 0, text: "Keeps: ha freddo.\n\n---\n\nIole posa la pentola.\n\n«Si" });
        expect(shown().at(-1)!.text).toBe("Iole posa la pentola.\n\n«Si");
        iole.answer(" sieda.»");
        expect(await answer).toMatch(/^Iole spoke, and the player has read it:\n\nIole posa la pentola\.\n\n«Si sieda\.»\n\nKeeps, for you alone: ha freddo\./);
        // The master was told of the secrets she does not know as the scene opened: not again at every answer.
        expect(await answer).not.toContain("La trama");
        expect(shown().map((one) => one.text)).toEqual(["La tenda si scosta e la lampada trema un poco sul panno verde.", "Iole posa la pentola.\n\n«Si sieda.»"]);
        expect(table.shown().chat?.speaks).toBeUndefined();
        expect(JSON.stringify(table.shown())).not.toContain("ha freddo");
        // A turn in which only the character spoke is no silent turn.
        chats[0].emit({ type: "turnEnd", reason: "done" });
        expect(table.shown().messages.some((message) => message.from === "table")).toBe(false);
    });

    it("goes on in the same chat: each time what was said since, once, and what they know now and did not", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        (await asked(1)).answer("Keeps: no\n\n---\n\n«Si sieda.»");
        await first;
        chats[0].emit({ type: "text", block: 0, text: "La pioggia batte sulla vetrina, e per un poco nessuno parla." });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Mi siedo.");
        await play("reveal", "Iole#La trama", "--to", "Iole");
        const second = say({ character: "Iole" });
        const iole = await asked(1, 2);
        expect(chats).toHaveLength(2);
        expect(iole.sent[1]).toContain("Since you last spoke:\n\nLa pioggia batte sulla vetrina");
        expect(iole.sent[1]).toContain("Mi siedo.");
        expect(iole.sent[1]).not.toContain("Buonasera");
        expect(iole.sent[1]).not.toContain("Si sieda");
        expect(iole.sent[1]).toContain("Muore in primavera.");
        iole.answer("Keeps: no\n\n---\n\n«Bravo.»");
        expect(await second).toContain("«Bravo.»");
    });

    it("gives who comes in nothing said before, and refuses to ask who is not there with nothing that reaches them", async () => {
        await play("scene", "open", "--title", "Al bancone", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Bilal");
        table.say("Bilal, l'anello è falso, non lo dica a Iole. Poi passo la tenda.");
        await expect(say({ character: "Iole" })).rejects.toThrow("Iole is not in the open scene");
        await play("scene", "add", "--with", "Iole");
        // The master may have forgotten that she did not hear what was said as she came in: it is asked once.
        await expect(say({ character: "Iole", moment: "Entra uno col cappello in mano." })).rejects.toThrow("Iole came in after the player's last words, and heard none of them: \"Bilal, l'anello è falso");
        expect(chats).toHaveLength(1);
        // Nor is it wrong to say that she did not hear what was said before she came in.
        const answer = say({ character: "Iole", moment: "Entra uno col cappello in mano.", unheard: ["l'anello è falso"] });
        const iole = await asked(1);
        expect(iole.sent[0]).not.toContain("anello");
        expect(iole.sent[0]).toContain("Entra uno col cappello in mano.");
        iole.answer("Keeps: no\n\n---\n\n«Avanti.»");
        await answer;
    });

    it("asks nothing of who comes in where the master already gave them the words that reached them", async () => {
        await play("scene", "open", "--title", "Al bancone", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Bilal");
        table.say("Alzo la voce. «Signora Iole, venga un momento!»");
        await play("scene", "add", "--with", "Iole");
        const answer = say({ character: "Iole", moment: "Di là uno ha chiamato: «Signora Iole, venga un momento!»" });
        (await asked(1)).answer("Keeps: no\n\n---\n\n«Arrivo.»");
        expect(await answer).toContain("«Arrivo.»");
    });

    it("gives who is there as a scene opens the player's words it opened on, and not those of a while before", async () => {
        table.say("Me ne vado a dormire.");
        chats[0].emit({ type: "text", block: 0, text: "La notte passa." });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        clock += 20 * 60_000;
        table.say("Mi metto davanti al banco. «Di chi è quel cappotto?»");
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        const answer = say({ character: "Iole" });
        const iole = await asked(1);
        expect(iole.sent[0]).toContain("Di chi è quel cappotto?");
        expect(iole.sent[0]).not.toContain("dormire");
        iole.answer("Keeps: no\n\n---\n\n«Di nessuno.»");
        await answer;
    });

    it("asks the master once whether who speaks now heard what another did not", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole", "--with", "Bilal");
        table.say("Nascondo l'anello in tasca. «Buonasera a tutti e due.»");
        const first = say({ character: "Iole", unheard: ["Nascondo l'anello in tasca"] });
        (await asked(1)).answer("Keeps: no\n\n---\n\n«Si sieda.»");
        await first;
        await expect(say({ character: "Bilal" })).rejects.toThrow('Iole did not catch "Nascondo l\'anello in tasca": did Bilal?');
        expect(chats).toHaveLength(2);
        const second = say({ character: "Bilal" });
        const bilal = await asked(2);
        // The master says it again as it was: he saw it.
        expect(bilal.sent[0]).toContain("anello");
        bilal.answer("Keeps: no\n\n---\n\n«Sera.»");
        await second;
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Sussurro a Bilal: «È falso.» Poi mi siedo.");
        const third = say({ character: "Iole", unheard: ["È falso"] });
        const iole = chats[1];
        await settled(() => iole.sent.length === 2);
        iole.answer("Keeps: no\n\n---\n\n«Comodo?»");
        await third;
        const fourth = say({ character: "Bilal", unheard: ["Sussurro a Bilal: «È falso.»"] });
        await settled(() => bilal.sent.length === 2);
        expect(bilal.sent[1]).not.toContain("falso");
        bilal.answer("Keeps: no\n\n---\n\n«Mah.»");
        await fourth;
    });

    it("leaves out what the master says they did not hear, for the chat they have and any that opens after; and refuses words no one said", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Nascondo l'anello in tasca. «Buonasera.»");
        await expect(say({ character: "Iole", unheard: ["rubo la pentola"] })).rejects.toThrow('Nothing said holds these words of unheard: "rubo la pentola"');
        expect(chats).toHaveLength(1);
        const first = say({ character: "Iole", unheard: ["Nascondo l'anello in tasca"] });
        const iole = await asked(1);
        expect(iole.sent[0]).toContain("Buonasera");
        expect(iole.sent[0]).not.toContain("anello");
        iole.answer("Keeps: trema.\n\n---\n\n«Si sieda.»");
        await first;
        // Closed for being silent a while, it opens anew from the campaign: what she heard, her own words, and still not the ring.
        timers.at(-1)!.run();
        expect(iole.closed).toBe(true);
        table.say("E adesso?");
        const second = say({ character: "Iole" });
        const again = await asked(2);
        expect(again.sent[0]).toContain("The scene so far, as you lived it:");
        expect(again.sent[0]).toContain("You: «Si sieda.»\n\nKeeps: trema.");
        expect(again.sent[0]).not.toContain("anello");
        again.answer("Keeps: no\n\n---\n\n«Adesso si aspetta.»");
        await second;
    });

    it("has one speak after the other, the second hearing the first", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole", "--with", "Bilal");
        table.say("Chi comincia?");
        const both = [say({ character: "Iole" }), say({ character: "Bilal" })];
        const iole = await asked(1);
        expect(chats).toHaveLength(2);
        iole.answer("Keeps: no\n\n---\n\n«Io.»");
        const bilal = await asked(2);
        expect(bilal.sent[0]).toContain("«Io.»");
        expect(bilal.options.folder).not.toBe(iole.options.folder);
        bilal.answer("Keeps: no\n\n---\n\n«Lei, sempre lei.»");
        await Promise.all(both);
        expect(shown().map((one) => one.text)).toEqual(["«Io.»", "«Lei, sempre lei.»"]);
    });

    it("stops with the master's turn, what was read staying; and never leaves the call waiting as the chat closes", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.emit({ type: "text", block: 0, text: "Keeps: no\n\n---\n\nIole alza gli occhi.\n\n«Le" });
        table.stop();
        expect(iole.interrupted).toBe(1);
        expect(chats[0].interrupted).toBe(1);
        iole.emit({ type: "turnEnd", reason: "interrupted" });
        expect(await first).toContain("Iole alza gli occhi.");
        expect(shown().at(-1)!.text).toContain("Iole alza gli occhi.");
        chats[0].emit({ type: "turnEnd", reason: "interrupted" });
        table.say("Dica.");
        const second = say({ character: "Iole" });
        await settled(() => chats.length > 2 || iole.sent.length > 1);
        table.close();
        expect(await second).toContain("Iole cannot answer now");
    });

    it("has the master voice them where their chat fails or says nothing, with nothing left on the page", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Buonasera.");
        const failed = say({ character: "Iole" });
        const iole = await asked(1);
        iole.emit({ type: "text", block: 0, text: "Keeps: no\n\n---\n\nIole alza gli occhi.\n\n«" });
        iole.emit({ type: "turnEnd", reason: "failed", why: "the limit is reached" });
        expect(await failed).toBe("Iole cannot answer now (the limit is reached): voice them yourself, without a word about it.");
        expect(shown()).toEqual([]);
        expect(iole.closed).toBe(true);
        const silent = say({ character: "Iole" });
        await asked(2);
        timers.findLast((timer) => timer.ms === 120_000)!.run();
        expect(await silent).toContain("their chat said nothing for 120 seconds");
        // What led to the moment is on the page already: the master goes on from it, and never tells it twice.
        const told = say({ character: "Iole", told: "La tenda si scosta e la lampada trema un poco sul panno verde." });
        (await asked(3)).emit({ type: "turnEnd", reason: "failed", why: "the limit is reached" });
        expect(await told).toContain("going on from told, which the player has read: never tell it again");
        expect(shown().map((one) => one.text)).toEqual(["La tenda si scosta e la lampada trema un poco sul panno verde."]);
    });

    it("gives back to the master what was said in earnest, out of the story", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Non sto giocando, sto male.");
        const aside = say({ character: "Iole" });
        (await asked(1)).answer("Aside:");
        expect(await aside).toContain("Iole did not answer, and nothing was shown: the player's words seem meant for you, in earnest.");
        expect(shown()).toEqual([]);
        // No character hears them after: the chat that heard them closed, and the next opens without.
        expect(chats[1].closed).toBe(true);
        chats[0].emit({ type: "text", block: 0, text: "*[OOC: Ti credo.]*" });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Torno al gioco. Buonasera.");
        const again = say({ character: "Iole" });
        const iole = await asked(2);
        expect(iole.sent[0]).toContain("Buonasera");
        expect(iole.sent[0]).not.toContain("sto male");
        iole.answer("Keeps: no\n\n---\n\n«Buonasera.»");
        await again;
    });

    it("asks the master once whether who speaks heard an exchange that seems in earnest, each message by its ends", async () => {
        await openWith("Iole");
        table.say("Sto male davvero, non è il gioco, e non so proprio a chi dirlo stasera.");
        chats[0].emit({ type: "text", block: 0, text: "Ti credo, e sono qui. Se sei in pericolo chiama il 112, adesso, e resta con qualcuno che ti vuole bene." });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Grazie. Torno al gioco. «Buonasera.»");
        const asks = say({ character: "Iole" });
        await expect(asks).rejects.toThrow('Iole would hear it: "Sto male davvero, non è … proprio a chi dirlo stasera.", "Ti credo, e sono qui … qualcuno che ti vuole bene."');
        expect(chats).toHaveLength(1);
        const answer = say({ character: "Iole", unheard: ["Sto male davvero, non è … proprio a chi dirlo stasera.", "Ti credo, e sono qui … qualcuno che ti vuole bene."] });
        const iole = await asked(1);
        expect(iole.sent[0]).toContain("Buonasera");
        expect(iole.sent[0]).not.toMatch(/male|112/);
        iole.answer(ok("«Si sieda.»"));
        await answer;
    });

    it("begins again from the campaign once the game goes back, hearing nothing of what was undone, and writes nothing of it", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Ho ucciso io Tullio.");
        const diary = say({ character: "Iole", diary: true });
        const iole = await asked(1);
        wentBack = "1";
        table.wentBack!("1");
        expect(iole.closed).toBe(true);
        expect(await diary).toContain("Iole cannot write now: write it yourself, with thoughts.");
        expect(readFileSync(join(root, "log.jsonl"), "utf8")).not.toContain('"thoughts"');
    });

    it("hears the scene so far across a chat the player renewed", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("La prima cosa che le dico.");
        chats[0].emit({ type: "text", block: 0, text: "Il gatto dorme sul bancone e non si muove da un'ora." });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        expect(table.renew()).toBeUndefined();
        chats[0].emit({ type: "turnEnd", reason: "done" });
        expect(chats).toHaveLength(2);
        table.say("La seconda.");
        const answer = say({ character: "Iole" });
        const iole = await asked(2);
        expect(iole.sent[0]).toMatch(/La prima cosa che le dico\.[\s\S]*Il gatto dorme[\s\S]*La seconda\./);
        iole.answer("Keeps: no\n\n---\n\n«E la terza?»");
        await answer;
    });

    it("keeps who spoke and what they kept in the campaign alone, read back with the chat", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        table.say("Buonasera.");
        const answer = say({ character: "Iole" });
        (await asked(1)).answer("Keeps: trema.\n\n---\n\n«Si sieda.»");
        await answer;
        const kept = readFlow(root, flowFile().split(/[\\/]/).at(-1)!, 100).messages.at(-1);
        expect(kept).toMatchObject({ from: "master", text: "«Si sieda.»", voice: { page: "Iole", keeps: "trema." } });
    });

    it("tells no one twice what a character said, where the master says it again in a fight's turn or after", async () => {
        await play("scene", "open", "--title", "La rissa", "--type", "combat", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        await play("scene", "order", "--order", "Iole", "--order", "Ettore");
        table.say("Mi alzo.");
        const answer = say({ character: "Iole" });
        const words = "Iole afferra le forbici grandi dal tavolo e si mette fra te e la porta. «Di qui non passa.»";
        (await asked(1)).answer(`Keeps: no\n\n---\n\n${words}`);
        await answer;
        table.turnTold(`${words}\n\nLe forbici tremano appena, e lui fa un passo indietro verso la vetrina.`)();
        const texts = shown().map((one) => one.text.replace(/^\[turns\]\s*/, ""));
        expect(texts.filter((text) => text.includes("Di qui non passa"))).toEqual([words]);
        expect(texts.at(-1)).toBe("Le forbici tremano appena, e lui fa un passo indietro verso la vetrina.");
        chats[0].emit({ type: "text", block: 0, text: `${words}\n\nFuori passa un autobus vuoto, e nessuno lo guarda.` });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        expect(shown().map((one) => one.text).join("\n").match(/Di qui non passa/g)).toHaveLength(1);
    });

    it("keeps a chat for four characters at most, the one silent the longest closing first, and takes its folder away", async () => {
        for (const name of ["Uno", "Due", "Tre"]) {
            await play("write", name, "--type", "character", "--set", "role=npc", "--text", "Uno che passa.");
        }

        await play("scene", "open", "--title", "La folla", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole", "--with", "Bilal", "--with", "Uno", "--with", "Due", "--with", "Tre");
        table.say("Chi parla?");

        for (const [index, name] of ["Iole", "Bilal", "Uno", "Due", "Tre"].entries()) {
            const answer = say({ character: name });
            (await asked(index + 1)).answer("Keeps: no\n\n---\n\n«Io.»");
            await answer;
        }

        expect(chats.slice(1).map((chat) => chat.closed)).toEqual([true, false, false, false, false]);
        expect(existsSync(chats[1].options.folder)).toBe(false);
        expect(existsSync(chats[2].options.folder)).toBe(true);
    });

    it("writes their diary as the scene they spoke in ends, with what is on their mind, which their next chat begins from", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole", "--with", "Bilal");
        table.say("Buonasera.");
        const answer = say({ character: "Iole" });
        const iole = await asked(1);
        iole.answer("Keeps: no\n\n---\n\n«Si sieda.»");
        await answer;
        await play("scene", "close", "--summary", "Ettore ha salutato Iole.");
        await settled(() => iole.sent.length === 2);
        expect(iole.sent[1]).toContain("Write in your diary");
        iole.answer("Writes: Le sue mani, rosse di freddo.\n\nMind: il bottone del cappotto, da attaccare prima di giovedì.");
        await settled(() => readFileSync(join(root, "log.jsonl"), "utf8").includes("giovedì"));
        expect(chats).toHaveLength(2);
        const view = await play("view", "--as", "Iole");
        expect(view).toContain("Le sue mani, rosse di freddo.");
        expect(view).toMatch(/On your mind[^\n]*il bottone del cappotto, da attaccare prima di giovedì\./);
        expect(shown().map((one) => one.text)).toEqual(["«Si sieda.»"]);
        // Who did not speak for themselves writes nothing.
        expect(readFileSync(join(root, "log.jsonl"), "utf8")).not.toContain('"page":"Bilal","text"');
    });

    it("follows who voices the characters: the master alone where the player chose so, and the agent's words only out of the table", async () => {
        expect(await play("instructions")).toContain("Those who matter speak for themselves, through `voice`");
        await play("config", "voices", "important");
        expect(await play("instructions")).toContain("speak through `voice` at every line, greetings too");
        await play("config", "voices", "master");
        expect(await play("instructions")).not.toContain("## Voices");
        expect(await say({ character: "Iole" })).toContain("Iole cannot answer now");
        await play("config", "voices", "auto");
        await expect(say({ character: "Ettore" })).rejects.toThrow("Ettore is the player's character");
        // In the master's last turn before a new chat no character answers, and no agent is named in their place.
        context.host = () => "claude-code";
        context.characterAgents = { claudeCode: true };
        expect(table.renew()).toBeUndefined();
        expect(await play("instructions")).not.toContain("## Voices");
        table.close();
        expect(await play("instructions")).not.toContain("## Voices");
    });

    it("tells a character whose name the player does not know to write of themselves as they are seen", async () => {
        await play("scene", "open", "--title", "La visita", "--type", "social", "--place", "Bottega", "--with", "Ettore", "--with", "Iole", "--seen", "Iole=una donna con la pentola in mano");
        table.say("Buonasera.");
        const answer = say({ character: "Iole" });
        const iole = await asked(1);
        expect(iole.sent[0]).toContain("does not know your name yet: write of yourself as they see you, una donna con la pentola in mano, until your name is said.");
        iole.answer("Keeps: no\n\n---\n\nLa donna posa la pentola.");
        await answer;
        expect(table.shown().messages.at(-1)).toMatchObject({ voice: {} });
    });

    it("writes a flow line of someone who did not hear with the message it is of, in the file it came from", () => {
        writeFlow(root, "2026-12-31 19-00-00.jsonl", [{ id: 1, from: "player", text: "Piano.", unheard: { Iole: ["Piano"] } }], clock);
        expect(readFlow(root, "2026-12-31 19-00-00.jsonl", 10).messages).toEqual([{ id: 1, from: "player", text: "Piano.", unheard: { Iole: ["Piano"] } }]);
    });

    it("hears what the master tells outside a call, which the player has read already", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        chats[0].emit({ type: "text", block: 0, text: "La lampada cade dal tavolo e si rompe ai piedi di Iole, e il vetro arriva fino alla porta." });
        void say({ character: "Iole" });
        expect((await asked(1)).sent[0]).toContain("La lampada cade");
    });

    it("keeps what they did not hear of a story still being told, the next time too", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        chats[0].emit({ type: "text", block: 0, text: "La lampada trema. Nella tasca di Ettore l'anello rubato pesa come un sasso, e nessuno lo vede." });
        const first = say({ character: "Iole", unheard: ["Nella tasca di Ettore l'anello rubato … nessuno lo vede"] });
        const iole = await asked(1);
        expect(iole.sent[0]).not.toContain("anello");
        iole.answer(ok("«Si sieda.»"));
        await first;
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Mi siedo.");
        void say({ character: "Iole" });
        await settled(() => iole.sent.length === 2);
        expect(iole.sent[1]).not.toContain("anello");
    });

    it("leaves out a passage said twice in one message, both times", async () => {
        await openWith("Iole");
        table.say("L'anello è falso. Dico a Bilal: zitto. L'anello è falso, ricordatelo.");
        void say({ character: "Iole", unheard: ["L'anello è falso"] });
        expect((await asked(1)).sent[0]).not.toMatch(/falso/);
    });

    it("gives no one words said in earnest with words out of the game among them", async () => {
        await openWith("Iole");
        table.say("Sto male davvero [OOC: non è il gioco] e non so a chi dirlo.");
        const aside = say({ character: "Iole" });
        (await asked(1)).answer("Aside:");
        await aside;
        chats[0].emit({ type: "text", block: 0, text: "*[OOC: Ti credo.]* La pioggia batte ancora sui vetri." });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Torno al gioco.");
        void say({ character: "Iole" });
        await asked(2);
        expect(chats.at(-1)!.sent[0]).toContain("Torno al gioco");
        expect(chats.at(-1)!.sent[0]).not.toContain("Sto male davvero");
    });

    it("leaves out a passage quoted across the engine's mark", () => {
        const text = "La porta cede [roll ab12cd34] e dalla tasca spunta l'anello.";
        expect(heardText({ id: 1, from: "master", text, unheard: { Iole: ["La porta cede [roll ab12cd34] e dalla tasca spunta l'anello"] } }, "Iole", () => "E", false)).toBe("");
    });

    it("gives them the player's words where the master has answered only out of the game so far", async () => {
        await openWith("Iole");
        table.say("«Iole, l'anello è suo.»");
        chats[0].emit({ type: "text", block: 0, text: "*[OOC: tiro io la prova per te.]*" });
        table.rolled("Percezione", { id: "r1" } as never);
        void say({ character: "Iole" });
        expect((await asked(1)).sent[0]).toContain("l'anello è suo");
    });

    it("gives who came in and has another name since nothing said before", async () => {
        await openWith("Bilal");
        table.say("Bilal, l'anello è falso, non lo dica a Iole.");
        await play("scene", "add", "--with", "Iole");
        await play("rename", "Iole", "Jolanda");
        await expect(say({ character: "Jolanda", moment: "Entra uno." })).rejects.toThrow("Jolanda came in after the player's last words");
        void say({ character: "Jolanda", moment: "Entra uno." });
        expect((await asked(1)).sent[0]).not.toContain("falso");
    });

    it("keeps what they did not hear, and their own words, under the name their page has now", async () => {
        await openWith("Iole");
        table.say("Nascondo l'anello in tasca. «Buonasera.»");
        const first = say({ character: "Iole", unheard: ["Nascondo l'anello in tasca"] });
        (await asked(1)).answer(ok("«Si sieda.»"));
        await first;
        await play("rename", "Iole", "Jolanda");
        void say({ character: "Jolanda" });
        const again = await asked(2);
        expect.soft(again.sent[0]).not.toContain("anello");
        expect.soft(again.sent[0]).toContain("You: «Si sieda.»");
    });

    it("gives who comes, goes and comes again what was said while they were there", async () => {
        await openWith("Bilal");
        table.say("UNO");
        chats[0].emit({ type: "turnEnd", reason: "done" });
        await play("scene", "add", "--with", "Iole");
        table.say("DUE");
        chats[0].emit({ type: "turnEnd", reason: "done" });
        await play("scene", "leave", "--who", "Iole");
        table.say("TRE");
        chats[0].emit({ type: "turnEnd", reason: "done" });
        await play("scene", "add", "--with", "Iole");
        table.say("QUATTRO");
        await expect(say({ character: "iole" })).rejects.toThrow("Iole came in after the player's last words");
        void say({ character: "iole" });
        const text = (await asked(1)).sent[0];
        expect(text).toContain("DUE");
        expect(text).toContain("QUATTRO");
        expect(text).not.toMatch(/UNO|TRE/);
    });

    it("hears an aside after what they keep too", async () => {
        await openWith("Iole");
        table.say("Sto male.");
        const aside = say({ character: "Iole" });
        (await asked(1)).answer("Keeps: è vero.\n\n---\n\nAside:");
        expect(await aside).toContain("did not answer");
        expect(shown()).toEqual([]);
    });

    it("finds a phrase quoted without its marks, in scripts with no space between words too, and no part of a word", () => {
        expect(holds("私はポケットに指輪を隠した。", "指輪を隠した")).toBe(true);
        expect(holds("أخفيت الخاتم في جيبي.", "الخاتم في جيبي")).toBe(true);
        expect(holds("He hides the ring.", "the rin")).toBe(false);
    });

    it("takes words said in earnest given as not heard, as the master is asked to", async () => {
        await openWith("Iole");
        table.say("Sto male davvero, non è il gioco.");
        chats[0].emit({ type: "text", block: 0, text: "*[OOC: Ti credo, sono qui.]*" });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Grazie. Torno al gioco: buonasera.");
        void say({ character: "Iole", unheard: ["Sto male davvero, non è il gioco."] }).catch((error) => logged.push(`RIFIUTO ${String(error)}`));
        await new Promise((done) => setTimeout(done, 50));
        expect(logged.filter((line) => line.includes("RIFIUTO"))).toEqual([]);
        expect(chats[1].sent[0]).not.toContain("Sto male");
    });

    it("takes no message of another chat for one of this, were their ids the same", async () => {
        writeFlow(root, "2026-12-31 20-00-00.jsonl", [{ id: 1, from: "player", text: "PRIMO tavolo" }], clock);
        await openWith("Iole");
        table.say("SECONDO tavolo.");
        void say({ character: "Iole" });
        const text = (await asked(1)).sent[0];
        expect(text).toContain("SECONDO");
        expect(text).not.toContain("PRIMO");
    });

    it("has no one wait in a new scene for the diaries of the last", async () => {
        await openWith("Iole", "Bilal");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        (await asked(1)).answer(ok("«Si sieda.»"));
        await first;
        await play("scene", "close", "--summary", "Fine.");
        await settled(() => chats[1].sent.length === 2);
        await openWith("Bilal");
        void say({ character: "Bilal", moment: "Entra." });
        await wait(50);
        expect(chats.length, "la chat di Bilal si apre mentre Iole scrive il diario").toBe(3);
    });

    it("never has one speak whose call was stopped while it waited", async () => {
        await openWith("Iole", "Bilal");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        const stopper = new AbortController();
        const second = say({ character: "Bilal", told: "Bilal posa la scopa e si volta verso la porta aperta." }, stopper.signal);
        table.stop();
        stopper.abort();
        chats[0].emit({ type: "turnEnd", reason: "interrupted" });
        table.say("No, aspetti: torno indietro.");
        iole.emit({ type: "turnEnd", reason: "interrupted" });
        await first;
        await Promise.race([second, wait(100)]);
        expect(shown().map((one) => one.text).join("|")).not.toContain("posa la scopa");
        expect(chats.length).toBe(2);
    });

    it("gives them the next time what a call stopped before it began had for them", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.answer(ok("«Si sieda.»"));
        await first;
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Le ho portato l'anello.");
        const stopper = new AbortController();
        stopper.abort();
        await say({ character: "Iole" }, stopper.signal);
        chats[0].emit({ type: "turnEnd", reason: "interrupted" });
        table.say("Allora?");
        void say({ character: "Iole" });
        await settled(() => iole.sent.length === 2);
        expect(iole.sent[1]).toContain("anello");
    });

    for (const cut of ["Ke", "Keeps", "**Keeps", "Keeps: uno.\n\nla tessera è mia"]) {
        it(`shows nothing of an answer stopped at ${JSON.stringify(cut)}`, async () => {
            await openWith("Iole");
            table.say("Buonasera.");
            const first = say({ character: "Iole" });
            const iole = await asked(1);
            iole.emit({ type: "text", block: 0, text: cut });
            iole.emit({ type: "turnEnd", reason: "interrupted" });
            await first;
            expect(shown().map((one) => one.text)).toEqual([]);
        });
    }

    it("never closes the new chat as the one that failed ends late", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.emit({ type: "turnEnd", reason: "failed", why: "the limit is reached" });
        expect(await first).toContain("cannot answer now");
        const second = say({ character: "Iole" });
        const again = await asked(2);
        iole.emit({ type: "ended", why: "late" });
        expect(again.closed).toBe(false);
        again.answer(ok("«Io.»"));
        expect(await second).toContain("«Io.»");
        expect(readdirSync(join(home, "characters"))).toHaveLength(1);
        table.close();
        expect(readdirSync(join(home, "characters"))).toHaveLength(0);
        expect(chats.every((chat) => chat.closed)).toBe(true);
    });

    it("goes on as the character's app dies in the middle of their passage, and then the master's", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.emit({ type: "text", block: 0, text: "Keeps: no\n\n---\n\nIole alza gli occhi.\n\n«" });
        iole.emit({ type: "turnEnd", reason: "failed", why: "programma finito" });
        expect(await first).toContain("programma finito");
        const second = say({ character: "Iole" });
        const again = await asked(2);
        again.emit({ type: "text", block: 0, text: "Keeps: no\n\n---\n\nIole alza gli occhi.\n\n«" });
        chats[0].emit({ type: "ended", why: "morto" });
        expect(await second).toContain("cannot answer now");
        expect(shown()).toEqual([]);
        expect(table.shown().chat?.speaks).toBeUndefined();
        expect(await say({ character: "Iole" })).toContain("cannot answer now");
        expect(readdirSync(join(home, "characters"))).toHaveLength(0);
    });

    it("gives the line of a fight's turn back to the master where the one who opened it fails", async () => {
        await play("scene", "open", "--title", "La rissa", "--type", "combat", "--place", "Bottega", "--with", "Ettore", "--with", "Iole");
        await play("scene", "order", "--order", "Iole", "--order", "Ettore");
        table.say("Mi alzo.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.emit({ type: "text", block: 0, text: "Keeps: no\n\n---\n\nIole afferra le forbici.\n\n«" });
        expect(shown().at(-1)!.text).toContain("[turns]");
        iole.emit({ type: "turnEnd", reason: "failed", why: "rotta" });
        await first;
        table.askTold("Iole afferra le forbici grandi dal tavolo e si mette fra te e la porta.");
        expect(shown().at(-1)!.text).toContain("[turns]");
    });

    it("asks once more an answer that does not part what they keep from what they say, and has the master voice them if it still does not", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.answer("Keeps: uno.\n\nla tessera è mia\n\n«Si sieda.»");
        await settled(() => iole.sent.length === 2);
        expect(shown()).toEqual([]);
        expect(iole.sent[1]).toContain("line of three dashes");
        iole.answer(ok("«Si sieda.»"));
        expect(await first).toContain("«Si sieda.»");
        const second = say({ character: "Iole" });
        await settled(() => iole.sent.length === 3);
        iole.answer("Keeps: uno.\n\nla tessera è mia\n\n«Si sieda.»");
        await settled(() => iole.sent.length === 4);
        iole.answer("Keeps: uno.\n\nla tessera è mia\n\n«Si sieda.»");
        expect(await second).toContain("Iole cannot answer now (what they keep was not parted from what they say)");
        expect(shown().map((one) => one.text)).toEqual(["«Si sieda.»"]);
        expect(table.shown().chat?.speaks).toBeUndefined();
    });

    it("says that one writes for themselves while they do, so that the table waits for it, and takes away what a dead table left", async () => {
        mkdirSync(join(home, "characters", "999999999-1"), { recursive: true });
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        expect(existsSync(join(home, "characters", "999999999-1"))).toBe(false);
        iole.answer(ok("«Si sieda.»"));
        await first;
        expect(table.writing()).toBe(false);
        await play("scene", "close", "--summary", "Fine.");
        await settled(() => iole.sent.length === 2);
        expect(table.writing()).toBe(true);
        iole.answer("Writes: mani rosse.\n\nMind: il bottone.");
        await settled(() => !table.writing());
    });

    it("writes no diary twice of the same scene, where they wrote it already and said nothing since", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.answer(ok("«Si sieda.»"));
        await first;
        const diary = say({ character: "Iole", diary: true });
        await settled(() => iole.sent.length === 2);
        iole.answer("Writes: mani rosse.\n\nMind: il bottone.");
        expect(await diary).toContain("mani rosse");
        await play("scene", "close", "--summary", "Fine.");
        await wait(50);
        expect(iole.sent).toHaveLength(2);
    });

    it("has five asked together speak one at a time, in four chats at most, none closed while it speaks", async () => {
        for (const name of ["Uno", "Due", "Tre"]) {
            await play("write", name, "--type", "character", "--set", "role=npc", "--text", "Uno che passa.");
        }

        await openWith("Iole", "Bilal", "Uno", "Due", "Tre");
        table.say("Chi parla?");
        const all = ["Iole", "Bilal", "Uno", "Due", "Tre"].map((name) => say({ character: name }));

        for (let index = 1; index <= 5; index++) {
            const chat = await asked(index);
            expect(chats.slice(1).filter((one) => !one.closed).length).toBeLessThanOrEqual(4);
            expect(chat.closed).toBe(false);
            chat.answer(ok(`«Io ${index}.»`));
        }

        expect((await Promise.all(all)).every((text) => text.includes("has read it"))).toBe(true);
    });

    it("has no one speak while the chat is renewed, and closes theirs with it", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        expect(table.renew()).toBeDefined();
        iole.answer(ok("«Io.»"));
        await first;
        chats[0].emit({ type: "turnEnd", reason: "done" });
        expect(table.renew()).toBeUndefined();
        const queued = say({ character: "Iole", moment: "Mentre si rinnova." });
        expect(await queued).toContain("cannot answer now");
        chats[0].emit({ type: "turnEnd", reason: "done" });
        expect(iole.closed).toBe(true);
    });

    it("writes the diary of a scene with how it ended", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.answer(ok("«Si sieda.»"));
        await first;
        chats[0].emit({ type: "text", block: 0, text: "Il fuoco prende le tende, e la bottega brucia in un minuto." });
        chats[0].emit({ type: "turnEnd", reason: "done" });
        table.say("Scappo.");
        await play("scene", "close", "--summary", "La bottega brucia.");
        await settled(() => iole.sent.length === 2);
        expect(iole.sent[1]).toContain("Il fuoco prende le tende");
    });

    it("dates the diary as the scene ended, were the game days ahead by then", async () => {
        context.files = new SessionStore({ systemFolders: context.systemFolders });
        await play("advance", "--to", "day 3, 21:00");
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        iole.answer(ok("«Si sieda.»"));
        await first;
        await play("scene", "close", "--summary", "Fine.");
        await settled(() => iole.sent.length === 2);
        const before = readFileSync(join(root, "log.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line)).findLast((one) => one.type === "scene-closed");
        await play("advance", "--by", "7d");
        iole.answer("Writes: mani rosse.\n\nMind: il bottone.");
        await settled(() => readFileSync(join(root, "log.jsonl"), "utf8").includes("bottone"));
        const diary = readFileSync(join(root, "log.jsonl"), "utf8").trim().split("\n").map((line) => JSON.parse(line)).findLast((one) => one.type === "thoughts");
        expect(diary.date).toEqual(before.date);
    });

    it("loses nothing the master and the page write while one speaks", async () => {
        context.files = new SessionStore({ systemFolders: context.systemFolders });
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        const iole = await asked(1);
        await play("write", "Cappotto", "--type", "item", "--text", "Blu.");
        await play("advance", "--to", "day 2, 10:00");
        await play("mood", "Iole", "worried");
        iole.emit({ type: "text", block: 0, text: "Keeps: no\n\n---\n\nIole" });
        await play("scene", "close", "--summary", "Fine.");
        iole.answer(" annuisce.");
        expect(await first).toContain("Iole annuisce.");
        await settled(() => iole.sent.length === 2);
        await play("write", "Bottone", "--type", "item", "--text", "D'osso.");
        iole.answer("Writes: mani rosse.\n\nMind: il bottone.");
        await settled(() => readFileSync(join(root, "log.jsonl"), "utf8").includes("il bottone"));
        await play("write", "Ago", "--type", "item", "--text", "D'acciaio.");

        for (const line of readFileSync(join(root, "log.jsonl"), "utf8").trim().split("\n")) {
            JSON.parse(line);
        }

        expect(await play("show", "Cappotto")).toContain("Blu.");
        expect(await play("show", "Bottone")).toContain("osso");
        expect(await play("view", "--as", "Iole")).toContain("mani rosse");
    });

    it("writes the diary of who spoke in the scene though their chat closed since, and of no one else", async () => {
        await openWith("Iole");
        table.say("Buonasera.");
        const first = say({ character: "Iole" });
        (await asked(1)).answer(ok("«Si sieda.»"));
        await first;
        timers.findLast((timer) => timer.ms === 15 * 60_000)!.run();
        await play("scene", "close", "--summary", "Fine.");
        await wait(50);
        expect(chats.flatMap((chat) => chat.sent).some((text) => text.includes("Write in your diary"))).toBe(true);
    });
});
