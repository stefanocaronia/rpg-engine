// What the game refuses its own page (T-267): a setting, the saves, a note, the character's story, the questions at the start, the way in for the phone.
import { writing } from "../../kind.ts";
import { t } from "../../text.ts";
import { settingLabel } from "../labels.ts";
import type { Phrases } from "./phrases.ts";

export const gameRefusals: Phrases = {
    // The settings and the questions at the start; a setting by the name the page shows it with.
    "masters-setting": ({ setting }) =>
        writing() ? t("{setting} is the co-author's to change: ask them in the chat.", { setting: settingLabel(setting) }) : t("{setting} is the master's to change: ask them in the chat.", { setting: settingLabel(setting) }),
    "no-setting": (values) => t("The setting “{setting}” is no longer there: reload the page.", { setting: settingLabel(values.setting) }),
    "no-setup-question": () => t("The questions at the start no longer ask that: reload the page."),
    // The saves.
    "start-over-name": (values) => t("Write the campaign's name, {name}, to start it over. Nothing changed.", values),
    "go-back-question": () => writing() ? t("The co-author is asking you something: answer it first, then go back.") : t("The master is asking you something: answer it first, then go back."),
    "go-back-working": () => writing() ? t("The co-author is working on the adventure now: go back once they have answered.") : t("The master is working on the game now: go back once they have answered."),
    "go-back-answering": () => writing() ? t("The co-author is answering: go back to a save once they have finished.") : t("The master is answering: go back to a save once they have finished."),
    // A page its author writes by hand while the co-author wrote on it (D-642).
    "page-changed": (values) => t("{page} changed after you opened it, as the co-author wrote on it: its text now is below. Your words stay in the box: save to write them over it.", values),
    // The player's notes and their character's story.
    "note-not-whole": () => t("The note did not arrive whole: it may be too long, so shorten it."),
    "no-note": () => t("That note is no longer there: reload the page."),
    "story-not-whole": () => t("The story did not arrive whole: it may be too long, so shorten it."),
    "no-character": () => t("There is no player character yet: make one with the master first."),
    "story-whose": (values) => t("Your characters are now {names}: reload the page.", values),
    // A package of the campaign that cannot be used as it is stops the game until it is fixed (D-613).
    "packages-incompatible": (values) => t("The game is stopped until {packages} are fixed: fix them in Packages.", values),
    // The way in for the phone.
    "listen": (values) => t("Phone access could not open at {address} ({why}): check this computer's network, then try again.", values),
};
