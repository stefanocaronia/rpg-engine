// The table's chat with the master (T-267): the table's own lines among its messages, and what it refuses the page, as a chat that does not open, the
// player's words while the master answers, another model. An opening refused as the player is not signed in has no words here: the page shows the app to
// set up in their place.
import { writing } from "../../kind.ts";
import { t } from "../../text.ts";
import type { Phrases } from "./phrases.ts";

/** The lines the table writes among the chat's messages. */
export const tableLines: Phrases = {
    "turn-silent": () => writing() ? t("The co-author ended their turn without writing anything: write to them again.") : t("The master ended their turn without writing anything: write to them again."),
    "turn-silent-tool": (values) =>
        writing()
            ? t("The co-author ended their turn without writing anything, after trying to use {tool}, which they may not use here: write to them again.", values)
            : t("The master ended their turn without writing anything, after trying to use {tool}, which they may not use here: write to them again.", values),
    "turn-failed": () => writing() ? t("The co-author's turn failed: write to them again.") : t("The master's turn failed: write to them again."),
    // A picture asked from the page (T-328): the page says it, the master makes it without a word.
    "picture-asked": (values) => t("You asked for a picture of {page}: it shows on the dashboard as soon as it is ready.", values),
    // What the adventure lacks, asked of the co-author from its document: of a page, or of the whole.
    "lack-asked": (values) => values.page === undefined ? t("You asked the co-author what the adventure lacks.") : t("You asked the co-author what {page} lacks.", values),
    // A page the author wrote by hand, given the co-author to check (D-642).
    "check-asked": (values) => t("You asked the co-author to check {page}.", values),
    "picture-ready": (values) => t("The picture of {page} is ready.", values),
    "picture-refused": (values) => t("The picture of {page} could not be made: {why}", values),
    // The game went back to a save: the table opened a new chat itself, where the master goes on from there (T-512).
    "went-back": (values) => writing() ? t("The adventure went back to save {save}: the writing goes on from there in a new chat.", values) : t("The game went back to save {save}: the story goes on from there in a new chat.", values),
};

export const chatRefusals: Phrases = {
    // The player's words.
    "no-table": () =>
        writing()
            ? t("The chat with the co-author is here only when the adventure is opened from RPG Engine: open it from there.")
            : t("The chat with the master is here only when the campaign is opened from RPG Engine: open it from there."),
    "master-answering": () => writing() ? t("The co-author is still answering: wait, or stop the turn.") : t("The master is still answering: wait, or stop the turn."),
    "host-command": (values) => t("/{name} is not a command of the chat: type / to see them.", values),
    "question-waits": () => writing() ? t("The co-author's question has its own buttons: answer it there.") : t("The master's question has its own buttons: answer it there."),
    // Who speaks, where more than one character plays (T-273): one no longer of the party.
    "speaker-unknown": (values) => t("{name} is not among the characters who play: choose who speaks among {names}.", values),
    "no-chat": () => writing() ? t("No chat with the co-author is open: open one first.") : t("No chat with the master is open: open one first."),
    // The files attached to them.
    "attach-big": (values) => t("{name} is more than {size} MB: attach a smaller file.", values),
    "attach-kind": (values) => t("{name} cannot be attached: attach a picture or a document, such as a PDF.", values),
    "attach-gone": (values) => t("{name} is no longer among the files you attached: attach it again.", values),
    // Opening a chat.
    "chat-open": () => writing() ? t("A chat with the co-author is already open: close it first.") : t("A chat with the master is already open: close it first."),
    "chat-by-hand": () => writing() ? t("A chat you opened yourself is writing this adventure: go on there, or close it to write here.") : t("A chat you opened yourself is playing this campaign: go on there, or close it to play here."),
    "host-not-yet": (values) => t("The page cannot open a chat with {host} yet: choose another app.", values),
    "app-missing": (values) => t("{host} is not on this computer: install it, then try again.", values),
    "model-needed": (values) => writing() ? t("Choose the model {host} writes with.", values) : t("Choose the model {host} plays the master with.", values),
    "model-no-name": (values) => t("{model} is not the name of a model: choose one from the list of {host}.", values),
    "host-not-started": (values) => t("{host} could not be started: {why}", values),
    "no-server-file": (values) => t("This campaign lacks {file}, the file that tells {host} how to reach the game: open a terminal in the campaign's folder and type rpg init, then try again.", values),
    "effort-unknown": (values) => t("{host} has no level of thinking {effort}: choose one of {efforts}.", values),
    "effort-none": (values) => t("{model} takes no level of thinking in {host}: choose the model again.", values),
    "effort-not-of-model": (values) => t("{model} has no level of thinking {effort} in {host}: choose one of {efforts}.", values),
    // Another model for the open chat.
    "model-while-answering": () => writing() ? t("The co-author is answering: change the model when they have finished.") : t("The master is answering: change the model when they have finished."),
    "no-model-change": (values) => t("{host} cannot change model in an open chat: disconnect it, then open the chat with another model.", values),
    "no-model-change-page": (values) => t("The model cannot be changed in an open chat here: disconnect {host}, then open the chat with another model.", values),
    "master-getting-ready": () => writing() ? t("The co-author is getting ready: change the model in a moment.") : t("The master is getting ready: change the model in a moment."),
    // A new chat for the open one.
    "renew-while-answering": () => writing() ? t("The co-author is answering: start a new chat when they have finished.") : t("The master is answering: start a new chat when they have finished."),
    "no-renew": () => t("A new chat cannot be started here: close the chat, then open a new one."),
};
