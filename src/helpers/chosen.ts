// Who makes the pictures (D-572), as the campaign chose: the chat in use, by its own means, as by default: in Codex, Codex; in Antigravity, the chat itself
// with its own tool, which the engine never starts (its terms); in Claude Code and on the command line, Claude's SVG, always on the player's own plan, never an
// API key (D-493); in any other chat, as OpenCode, the chat draws the SVG itself and hands it back with image, svg. Or Codex, or Antigravity's agy (T-251),
// or ElevenLabs, which the engine calls itself with the player's sign-in (D-645); where the one chosen cannot or refuses, no other makes the picture by
// itself: the player picks among the others on the page; or an image tool of the master's own, from the same brief as Antigravity's,
// never in a chat the table opened, which uses no tool of the master's. Without any, the page shows its own picture all the same (D-389). The text and the import outside the chat are Codex's and Claude's;
// in OpenCode, OpenCode's first, in Antigravity, its agy's first (D-579 (1)).
import type { DocumentReader, PictureMaker, PicturesReady, TextWriter } from "../core/context.ts";
import { type HostId, hostOfClient, hosts } from "../core/hosts.ts";
import { antigravityPainter, antigravityReader, antigravityWriter } from "./antigravity.ts";
import { antigravityBrief, chatBrief, drawnBrief } from "./briefs.ts";
import { claudePictures, claudeReader, claudeWriter } from "./claude.ts";
import { codexPictures, codexReader, codexWriter } from "./codex.ts";
import { elevenLabsPictures } from "./elevenlabs/index.ts";
import { openCodeReader, openCodeWriter } from "./opencode.ts";

/**
 * The pictures of this computer, by the campaign's choice, which `choice` reads when a picture is asked: unset or chat, the chat `host` names, by its own
 * means; codex or antigravity, a maker apart from the chat in use, or the chat's own in its own chat; elevenlabs, a maker apart the engine calls itself (D-645);
 * or the name of another image tool of the master's, from the brief, where `atTable` is not. A maker apart that refused is not asked again while the server
 * lives, until the choice changes or the player asks it again; the others the engine can start are offered for one picture.
 */
export function hostPictures(
    host: () => string | undefined,
    choice: () => string | undefined = () => undefined,
    codex: PictureMaker = codexPictures(),
    claude: PictureMaker = claudePictures(),
    antigravity: PictureMaker = antigravityPainter(),
    elevenlabs: PictureMaker = elevenLabsPictures(),
    atTable: () => boolean = () => false,
): PictureMaker
{
    // The makers the campaign may choose apart from the chat in use, by their values: each with its name, its own chat, and its refusal remembered.
    const makersApart: Record<string, Apart> = {
        [codexChoice]: { maker: codex, name: "Codex", chat: hosts.codex.client },
        [antigravityChoice]: { maker: antigravity, name: "Antigravity", chat: hosts.antigravity.client },
        [elevenlabsChoice]: { maker: elevenlabs, name: "ElevenLabs" },
    };
    let lastChoice: string | undefined;

    // The chat in use, by its own means: Claude's drawing in Claude Code, whose clients' names start with claude, and where no chat names itself.
    const chat = (): PictureMaker => {
        const name = host() ?? "";

        if (name === "" || name.toLowerCase().startsWith("claude")) {
            return claude;
        }

        return name === hosts.codex.client ? codex : name === hosts.antigravity.client ? antigravityPictures : chatDrawing(hostName(name));
    };

    // The maker the campaign chose, and the maker apart it is, which leaves the picture to the chat in use where it cannot; in its own chat, the chat's own.
    const chosen = (): { maker: PictureMaker; apart?: Apart; } => {
        const said = choice()?.trim();

        // The player chose again: every maker apart is asked again.
        if (said !== lastChoice) {
            Object.values(makersApart).forEach((one) => (one.refused = undefined));
            lastChoice = said;
        }

        const key = said?.toLowerCase();

        if (key === undefined || key === "" || key === chatChoice) {
            return { maker: chat() };
        }

        const apart = makersApart[key];

        if (apart !== undefined) {
            return apart.chat !== undefined && host() === apart.chat ? { maker: chat() } : { maker: apart.maker, apart };
        }

        // A chat the table opened uses no tool of the master's (D-645): the chat in use makes the pictures, saying why.
        if (atTable()) {
            const name = key === otherChoice ? "another image tool" : said ?? "";
            return { maker: noToolAtTable, apart: { maker: noToolAtTable, name } };
        }

        return { maker: key === otherChoice ? unnamedTool : masterTool(said ?? "") };
    };

    // A maker apart's record, as Codex is the chat's own in Codex too.
    const apartOf = (maker: PictureMaker): Apart | undefined => Object.values(makersApart).find((one) => one.maker === maker);

    // A maker's own answer, or its refusal remembered.
    const readyOf = (maker: PictureMaker, again?: boolean): PicturesReady => {
        const refused = apartOf(maker)?.refused;
        return refused === undefined ? maker.ready(again) : { ready: false, why: refused };
    };

    // The makers the engine can start itself in place of the chosen one, for this picture alone, as the player picks: the chat's own, then those apart.
    const others = (): { id: string; name: string; maker: PictureMaker; }[] => {
        const { maker } = chosen();
        const own = chat();
        const ownReady = own.ready();
        const candidates = [
            ...(own.brief === undefined && ownReady.ready ? [{ id: chatChoice, name: ownReady.maker ?? "", maker: own }] : []),
            ...Object.entries(makersApart).map(([id, apart]) => ({ id, name: apart.name, maker: apart.maker })),
        ];
        return candidates.filter((one, index) => one.maker !== maker && one.maker.brief === undefined && candidates.findIndex((other) => other.maker === one.maker) === index && readyOf(one.maker).ready);
    };

    return {
        ready: (again) => readyOf(chosen().maker, again),
        make: async (subject) => {
            const { maker } = chosen();
            const said = readyOf(maker);

            if (!said.ready) {
                return { refused: said.why };
            }

            const made = await maker.make(subject);
            const remembered = apartOf(maker);

            // A refusal of this one picture, as the safety check's, leaves the maker asked for the next.
            if ("refused" in made && made.onlyThis !== true && remembered !== undefined) {
                remembered.refused = made.refused;
            }

            return made;
        },
        brief: (subject) => {
            const { maker } = chosen();
            return readyOf(maker).ready ? maker.brief?.(subject) : undefined;
        },
        alternatives: () => others().map(({ id, name }) => ({ id, name })),
        makeWith: async (id, subject) => {
            // The chosen one again: its refusal forgotten, as the player asked for it.
            if (id === chosenAgain) {
                const apart = apartOf(chosen().maker);

                if (apart !== undefined) {
                    apart.refused = undefined;
                }

                return await chosen().maker.make(subject);
            }

            const other = others().find((one) => one.id === id);
            return other === undefined ? { refused: `${id} cannot make pictures on this computer now` } : await other.maker.make(subject);
        },
    };
}

/** A maker the campaign may choose apart from the chat in use: its name for the player, the chat where it is the chat's own, and its refusal remembered. */
interface Apart
{
    maker: PictureMaker;
    name: string;
    chat?: string;
    refused?: string;
}

// The values of the campaign's pictures-by setting the engine knows: the chat in use, Codex, ElevenLabs, another tool not named yet; any other names an
// image tool of the master's.
const chatChoice = "chat";
const codexChoice = "codex";
const antigravityChoice = "antigravity";
const elevenlabsChoice = "elevenlabs";
const otherChoice = "other";

/** The id of the maker chosen, asked again, among a picture's alternatives. */
export const chosenAgain = "again";

// Another image tool of the master's, which the player has not named yet: the master asks them which, from the same brief.
const unnamedTool: PictureMaker = {
    ready: () => ({ ready: true, maker: "another tool", askTool: true }),
    make: () => Promise.resolve({ refused: "the master makes the pictures with another tool, which the player has not named yet" }),
    brief: chatBrief,
};

// Antigravity paints in its own chat, from the brief the image command gives it, or draws the SVG where its tool fails: the engine starts nothing.
const antigravityPictures: PictureMaker = {
    ready: () => ({ ready: true, maker: "Antigravity" }),
    make: () => Promise.resolve({ refused: "Antigravity makes its pictures in its own chat" }),
    brief: antigravityBrief,
};

/** A chat that draws its pictures itself as SVG code (D-572), as OpenCode: from the SVG brief image gives it, handed back with image, svg; the engine starts nothing. */
export function chatDrawing(name: string): PictureMaker
{
    return {
        ready: () => ({ ready: true, maker: name, draws: true }),
        make: () => Promise.resolve({ refused: `${name} draws its pictures in its own chat` }),
        brief: drawnBrief,
    };
}

/** Why a chat the table opened makes no picture with an image tool of the master's (D-645), and what the player can choose instead. */
export const toolAtTableSays = {
    why: "a chat the dashboard opens uses no image tool of the master's own",
    fix: "The chats the dashboard opens use no image tool of your AI app. Choose who makes the pictures among the others here: RPG Engine calls ElevenLabs itself.",
};

// An image tool of the master's in a chat the table opened: never used.
const noToolAtTable: PictureMaker = {
    ready: () => ({ ready: false, ...toolAtTableSays }),
    make: () => Promise.resolve({ refused: toolAtTableSays.why }),
};

// An image tool of the master's own, by its name: the same brief, and the engine starts nothing.
function masterTool(name: string): PictureMaker
{
    return {
        ready: () => ({ ready: true, maker: name, tool: name }),
        make: () => Promise.resolve({ refused: `the master makes the pictures with ${name}` }),
        brief: chatBrief,
    };
}

/** The writer of text of this computer for the chat `host` names (D-406): Codex first, then Claude; in OpenCode, OpenCode before them, in Antigravity, its agy (D-579 (1)). */
export function hostWriter(
    host: () => string | undefined,
    codex: TextWriter = codexWriter(),
    claude: TextWriter = claudeWriter(),
    openCode: TextWriter = openCodeWriter(),
    antigravity: TextWriter = antigravityWriter(),
): TextWriter
{
    const writers = (): TextWriter[] => {
        const chat = host();
        return chat === hosts.codex.client ? [codex] : chat === hosts.openCode.client ? [openCode, codex, claude] : chat === hosts.antigravity.client ? [antigravity, codex, claude] : [codex, claude];
    };

    return {
        ready: () => writers().some((writer) => writer.ready()),
        write: (brief) => (writers().find((writer) => writer.ready()) ?? codex).write(brief),
    };
}

/**
 * The simulated player of an adventure's trial (D-638): the program of `host` with the model given, as Claude Code, Codex and OpenCode take one for a single
 * answer with no tool; none for another host, as Antigravity, whose writer plays the model chosen in it. It throws for a model the shell would not read as a word.
 */
export function playerWriter(host: HostId, model: string): TextWriter | undefined
{
    const writers: Partial<Record<HostId, () => TextWriter>> = {
        claudeCode: () => claudeWriter(claudePictures(), model),
        codex: () => codexWriter(codexPictures(), model),
        openCode: () => openCodeWriter(undefined, model),
    };
    return writers[host]?.();
}

/** The hosts whose program plays a trial's party with a model given (D-638), as playerWriter makes it. */
export const playerHosts: HostId[] = ["claudeCode", "codex", "openCode"];

/**
 * The importer of this computer for the chat `host` names (D-489 (1)): Codex in Codex, else Claude first, which Elena's probe measured, then Codex; in OpenCode,
 * OpenCode before them, in Antigravity, its agy (D-579 (1)).
 */
export function hostReader(
    host: () => string | undefined,
    codex: DocumentReader = codexReader(),
    claude: DocumentReader = claudeReader(),
    openCode: DocumentReader = openCodeReader(),
    antigravity: DocumentReader = antigravityReader(),
): DocumentReader
{
    const readers = (): DocumentReader[] => {
        const chat = host();
        return chat === hosts.codex.client ? [codex] : chat === hosts.openCode.client ? [openCode, claude, codex] : chat === hosts.antigravity.client ? [antigravity, claude, codex] : [claude, codex];
    };

    return {
        ready: () => readers().some((reader) => reader.ready()),
        program: () => readers().find((reader) => reader.ready())?.program?.(),
        model: () => readers().find((reader) => reader.ready())?.model?.(),
        clean: () => [codex, claude, openCode, antigravity].forEach((reader) => reader.clean?.()),
        read: (folder, brief, writable, signal) => (readers().find((reader) => reader.ready()) ?? claude).read(folder, brief, writable, signal),
    };
}

/** A chat's name for the player, by the name its MCP client gives itself; any other is shown as it comes. */
function hostName(client: string): string
{
    const host = hostOfClient(client);
    return host === undefined ? client : hosts[host].name;
}
