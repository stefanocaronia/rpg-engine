// Why a turn of the master's failed or their chat ended, as the AI app's driver tells it by a code (T-267): said for who plays, the app by its name
// (`host`, which the page gives where the driver does not), never in the driver's words. Whole sentences, which stand alone as a line of the table and after
// «The chat ended:». What the app said itself stays as it came, in a sentence of its own after the page's.
import { writing } from "../../kind.ts";
import { t } from "../../text.ts";
import { realTimeLabel } from "../labels.ts";
import type { Phrases, Values } from "./phrases.ts";

export const failures: Phrases = {
    // The app's program, and how the table talks with it.
    "signin": (values) => withSaid(t("{host} asks you to sign in again.", values), values),
    "program-ended": (values) => withSaid(t("{host} stopped working ({reason}).", values), values),
    "not-stopped": (values) => t("{host} did not stop the turn when asked, so the chat was closed.", values),
    "not-ready": (values) => t("{host} took more than {seconds} seconds to get ready to play with {model}.", values),
    "no-protocol": (values) => withSaid(t("{host} did not answer as RPG Engine expects.", values), values),
    "chat-not-opened": (values) => withSaid(t("{host} did not open the chat.", values), values),
    "chat-not-resumed": (values) => withSaid(t("{host} did not take up the chat again.", values), values),
    "no-resume": (values) => t("{host} cannot take up a chat again. Open a new one.", values),
    "server-failed": (values) => {
        const failed = named(values.command)
            ? t("{host} could not start the game's server with {command}, as the campaign's {file} tells it to.", values)
            : t("{host} could not start the game's server as the campaign's {file} tells it to.", values);
        const remedy = t("Remove the rpg server from {file}, or the whole file if it names no other server; then open a terminal in the campaign's folder, type rpg init, and open the chat again.", values);
        return withSaid(`${failed} ${remedy}`, values);
    },
    "context-full": (values) =>
        named(values.servers)
            ? (writing()
                ? t(
                    "The tools of {servers} fill more than half of the co-author's memory before the first word, so {host} would sum up the chat at every turn and it could not go on. Remove those servers from the adventure's {file}, then open the chat again.",
                    values,
                )
                : t(
                    "The tools of {servers} fill more than half of the master's memory before the first word, so {host} would sum up the chat at every turn and it could not go on. Remove those servers from the campaign's {file}, then open the chat again.",
                    values,
                ))
            : writing()
            ? t(
                "What {host} loads before the first word fills more than half of the co-author's memory, so it would sum up the chat at every turn and the chat could not go on. Make the adventure's {file} and CLAUDE.md lighter, then open the chat again.",
                values,
            )
            : t(
                "What {host} loads before the first word fills more than half of the master's memory, so it would sum up the chat at every turn and the chat could not go on. Make the campaign's {file} and CLAUDE.md lighter, then open the chat again.",
                values,
            ),
    // The model and the level of thinking asked.
    "model-not-taken": (values) => withSaid(t("{host} did not take the model {model}.", values), values),
    "model-not-confirmed": (values) => t("{host} did not confirm the model {model} within {seconds} seconds.", values),
    "model-stayed": (values) => t("{host} was asked for the model {asked}, and kept {model}.", values),
    "model-other": (values) => named(values.model) ? t("{host} was asked for the model {asked}, and plays with {model}.", values) : t("{host} was asked for the model {asked}, and plays with another.", values),
    "model-switched": (values) => named(values.model) ? t("{host} plays with the model {model} instead of {asked}.", values) : t("{host} no longer plays with the model {asked}.", values),
    "effort-not-taken": (values) => withSaid(t("{host} did not take the level of thinking {effort}.", values), values),
    "effort-other": (values) => named(values.effort) ? t("{host} was asked for the level of thinking {asked}, and plays with {effort}.", values) : t("{host} was asked for the level of thinking {asked}, and plays with another.", values),
    "effort-switched": (values) => t("{host} plays with the level of thinking {effort} instead of {asked}.", values),
    // A turn the app ended.
    "host-said": (values) => t("{host} said: {why}", values),
    "model-failed": (values) => t("The model of {host} did not answer ({why}).", values),
    "words-not-taken": (values) => withSaid(t("{host} did not take your words.", values), values),
    "turn-stopped": (values) => t("{host} ended the turn without finishing it ({why}).", values),
    "answer-too-long": () =>
        writing()
            ? t("The co-author's answer reached the longest its model can write. Ask them to go on.")
            : t("The master's answer reached the longest its model can write. Ask them to go on."),
    "too-many-steps": () => writing() ? t("The co-author took more steps than one turn allows. Ask them to go on.") : t("The master took more steps than one turn allows. Ask them to go on."),
    "model-refused": () => t("The model refused to go on. Try saying it another way."),
    "free-limit": (values) => {
        const back = realTimeLabel(values.until ?? "");
        const used = back === undefined
            ? t("The free models of {host} are used up for now, and {host} did not say when they come back.", values)
            : t("The free models of {host} are used up for now: they come back {when}.", { ...values, when: back.short });
        return `${used} ${writing() ? t("Until then, choose another model for the co-author.") : t("Until then, choose another model for the master.")}`;
    },
    // What the master, or the co-author in a campaign for writing, may not use at the table.
    "tool-unasked": (values) =>
        writing()
            ? t("The co-author used {tool}, which they may not use here, so the turn was stopped.", values)
            : t("The master used {tool}, which they may not use here, so the turn was stopped.", values),
    "read-outside": (values) =>
        writing()
            ? t("The co-author read {path} with {tool}, and here they read only the adventure's folder, so the turn was stopped.", values)
            : t("The master read {path} with {tool}, and here they read only the campaign's folder, so the turn was stopped.", values),
    "read-unsaid": (values) =>
        writing()
            ? t("The co-author read a file with {tool} without saying which, and here they read only the adventure's folder, so the turn was stopped.", values)
            : t("The master read a file with {tool} without saying which, and here they read only the campaign's folder, so the turn was stopped.", values),
    "agent-unknown": () =>
        writing()
            ? t("The co-author started a helper without saying which, and here they may start only the one that plays a character, so the turn was stopped.")
            : t("The master started a helper without saying which, and here they may start only the one that plays a character, so the turn was stopped."),
    "agent-other": () =>
        writing()
            ? t("The co-author started a helper of their own, and here they may start only the one that plays a character, so the turn was stopped.")
            : t("The master started a helper of their own, and here they may start only the one that plays a character, so the turn was stopped."),
    "agent-unasked": () => writing() ? t("The co-author started a helper they may not start here, so the turn was stopped.") : t("The master started a helper they may not start here, so the turn was stopped."),
};

/** A sentence, then what the app said itself, where it said something. */
function withSaid(sentence: string, values: Values): string
{
    return named(values.why) ? `${sentence} ${t("{host} said: {why}", values)}` : sentence;
}

/** Whether a value that may be left out came with something in it. */
function named(value: string | undefined): boolean
{
    return value !== undefined && value !== "";
}
