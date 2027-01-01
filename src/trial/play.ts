// A trial played (D-638): the master of the copy opens it unseen, then at each turn the simulated player answers what the master said, and the master answers
// them, until the master closes the part, the player's turns run out, someone stops it, or something fails. Every turn goes into the dialogue as it comes.
import { hostName } from "../core/hosts.ts";
import { type RefusalBody, refusalWords } from "../core/refusal.ts";
import { addToTranscript, mostTurns, stopAsked, type TrialEnd, type TrialState, writeTrial } from "./state.ts";
import { choiceText, openingText, playerBrief } from "./words.ts";

/** A master's turn: its words, the table's lines and the tools it used, with its questions and the player's choices; or why it failed. */
export type MasterTurn = (TurnSoFar & { tools: string[]; }) | { failed: RefusalBody; };

/** What the player has read of a master's turn: its words, the table's lines, and the questions answered. */
export interface TurnSoFar
{
    said: string;
    lines: string[];
    asked: { question: string; chose: string; }[];
}

/** The player's answer to a question with buttons, by the button's index, given what they have read of the turn it is asked in. */
export type Choose = (question: string, labels: string[], sofar: TurnSoFar) => Promise<number>;

/** The copy's table as a trial plays at it. */
export interface TrialTable
{
    /** The master's turn for these words, quiet ones unseen by the player, each question with buttons answered by `choose` with the button's index. */
    turn(text: string, quiet: boolean, choose: Choose): Promise<MasterTurn>;
    /** Whether the master closed the part: a scene closed in the copy. */
    closed(): boolean;
    /** The player's characters as the copy has them now, for the player's brief. */
    characters(): string;
}

/** What plays the party: an AI app's answer to a brief, none where it gave none. */
export interface TrialPlayer
{
    write(brief: string): Promise<string | undefined>;
}

export interface TrialPlay
{
    folder: string;
    state: TrialState;
    table: TrialTable;
    player: TrialPlayer;
    /** The name of the adventure's language, in English, and the line of the table the adventure is written for, empty where it says none. */
    language: string;
    tableLine: string;
    now: () => Date;
}

/** How a step ended the trial, and why where it failed. */
type Ending = { how: TrialEnd; why?: RefusalBody; };

/** Why a trial failed, as its state keeps it: the engine's words, with their code and values. */
export function whyFailed({ error, code, values }: RefusalBody): Pick<TrialState, "why" | "code" | "values">
{
    return { why: error, ...(code === undefined ? {} : { code }), ...(values === undefined ? {} : { values }) };
}

/** Plays the trial to its end, writing how it stands after each step; how it ended. */
export async function playTrial(play: TrialPlay): Promise<TrialState>
{
    const { folder, table } = play;
    let state: TrialState = { ...play.state, phase: "play" };
    // What the player has seen, as they read it at each turn: never the master's opening.
    const seen: string[] = [];

    const end = (ending: Ending): TrialState => {
        state = { ...state, phase: "done", end: ending.how, ended: play.now().toISOString(), ...(ending.why === undefined ? {} : whyFailed(ending.why)) };
        writeTrial(folder, state);
        return state;
    };

    const brief = (now: string[] = []): string => {
        const read = [...seen, ...now];
        const game = read.length === 0 ? "(The game starts now.)" : read.join("\n\n");
        return `${playerBrief(play.language, table.characters(), play.tableLine)}\n\n## The game so far\n\n${game}`;
    };

    const choose: Choose = async (question, labels, sofar) => {
        const said = await play.player.write(`${brief(readIn(sofar))}\n\n${choiceText(question, labels)}`);
        const number = Number(/\d+/.exec(said ?? "")?.[0] ?? "0");
        return number < labels.length ? number : 0;
    };

    const masterTurn = async (text: string, quiet: boolean): Promise<Ending | undefined> => {
        const turn = await table.turn(text, quiet, choose);

        if ("failed" in turn) {
            return { how: "failed", why: turn.failed };
        }

        addToTranscript(folder, masterBlock(state.turn, turn));
        seen.push(...readIn(turn));
        return table.closed() ? { how: "closed" } : stopAsked(folder) ? { how: "stopped" } : undefined;
    };

    writeTrial(folder, state);
    const opened = await masterTurn(openingText(state.part, state.at, state.party, mostTurns), true);

    if (opened !== undefined) {
        return end(opened);
    }

    while (state.turn < mostTurns) {
        const said = (await play.player.write(`${brief()}\n\n## Your next message\n`))?.trim();

        if (stopAsked(folder)) {
            return end({ how: "stopped" });
        }

        if (said === undefined || said === "") {
            const values = { host: hostName(state.player.host), model: state.player.model };
            return end({ how: "failed", why: refusalWords(`the player's app, ${values.host} with ${values.model}, gave no answer`, "trial-player-silent", values) });
        }

        state = { ...state, turn: state.turn + 1 };
        writeTrial(folder, state);
        addToTranscript(folder, `## Turn ${state.turn} · Player\n\n${said}`);
        seen.push(`You: ${said}`);
        const answered = await masterTurn(said, false);

        if (answered !== undefined) {
            return end(answered);
        }
    }

    return end({ how: "turns" });
}

// What the player reads of a master's turn: the questions with their answers, the table's lines, as the rolls, and the master's words.
function readIn(turn: TurnSoFar): string[]
{
    return [
        ...turn.asked.map((one) => `The master asked: ${one.question}\nYou chose: ${one.chose}`),
        ...turn.lines.map((line) => `Table: ${line}`),
        ...(turn.said === "" ? [] : [`Master: ${turn.said}`]),
    ];
}

// A master's turn in the dialogue: its questions and the choices made, its words, the table's lines and the tools it used.
function masterBlock(turn: number, said: Extract<MasterTurn, { said: string; }>): string
{
    const asked = said.asked.map((one) => `> Asked: ${one.question} · chosen: ${one.chose}`);
    const lines = said.lines.map((line) => `> Table: ${line}`);
    const tools = said.tools.length === 0 ? [] : [`> Tools: ${said.tools.join(", ")}`];
    return [`## Turn ${turn} · Master`, ...asked, said.said === "" ? "(no words)" : said.said, ...lines, ...tools].join("\n\n");
}
