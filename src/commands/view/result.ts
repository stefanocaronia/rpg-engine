// The shapes of what view returns
import type { Mood } from "../../core/mood.ts";
import type { CoinSide, NotationPart, ThrownDie } from "../../dice/index.ts";
import type { ActVerb, SheetVerb, SystemWords } from "../../systems/index.ts";
import type { CalendarDay } from "../../time/index.ts";
import type { PlayerSetting } from "../config/dashboard.ts";
import type { BookChapter } from "../shared/campaign/book.ts";
import type { Mode } from "../shared/campaign/mode.ts";
import type { ResetPoint, SaveMode } from "../shared/campaign/saves.ts";
import type { MoodMoment } from "../shared/characters/moods.ts";
import type { ShownImport } from "../shared/imports/progress.ts";
import type { SeenEffect } from "../shared/scene/effects.ts";
import type { HeadlinePart, SheetGroupData, SheetValue } from "../shared/sheet/shown/index.ts";
import type { AdventureDocument } from "./adventure.ts";
import type { ShownDeck } from "./decks.ts";
import type { ShownChapter, ShownDiarist, ShownQuest, ShownThought } from "./journal.ts";
import type { PersonKnown, PlaceKnown, Stranger, ThingKnown } from "./known/index.ts";
import type { ShownLayer } from "./layers.ts";
import type { ShownMap } from "./map.ts";
import type { PartyPlace, ShownPlace, ShownScene } from "./place/index.ts";
import type { AdventurePrint } from "./print.ts";
import type { StreetsShown } from "./streets.ts";
import type { KnownEntry, ShownCalendar, ShownDocument } from "./world.ts";

/** What the player may see: the party, the open quests and scene and the diary; a page as the player character knows it, whole or one section; or nothing. */
export type ViewResult =
    | {
        kind: "none";
        language?: string;
        /** The game system's words in the campaign's language, as in play: they name the system's own questions of the setup (D-403). */
        words?: SystemWords;
        importing?: ShownImport;
    }
    | {
        kind: "overview";
        campaign: string;
        /** The campaign's language, in which the dashboard writes its own words (D-394). */
        language?: string;
        /** The game system's words in the campaign's language, when it has them (D-403). */
        words?: SystemWords;
        /** The game system's own verbs of the sheet, beside the engine's, which its words translate (D-514). */
        verbs?: Record<string, SheetVerb>;
        /** The game system the campaign plays, for the dashboard: its name, what it is, and what its source asks a work that uses it to say (D-284). */
        system?: { name: string; title: string; attribution?: string; };
        now?: string;
        /** The day of the calendar it is now, when the campaign has one (TIM-8). */
        calendar?: CalendarDay;
        /** The game runs in real time: now is the player's own clock (TIM-9). */
        real?: true;
        /** The master's mood, which the robot shows, and their last moment, which the dashboard shows for a few seconds when it is new (MOOD-4, MOOD-6). */
        master: { mood: Mood; moment?: MoodMoment; };
        party: PartyMember[];
        /** With more than one living player character, the one in the foreground, whose place the view gives (VIEW-12). */
        foreground?: string;
        /** Where the player character is, or the one the view stands with (D-651), and the open scene, as data for the dashboard (VIEW-6). */
        place?: ShownPlace;
        /** With the living party split among places (D-651): each place with who of the party is there, which the Scene offers to look at. */
        split?: PartyPlace[];
        openScene?: ShownScene;
        quests: string[];
        scene?: string;
        diary: string[];
        total: number;
        rolls: ShownRoll[];
        /** How many public rolls the log has, for the dashboard to offer more (D-302). */
        rollsTotal: number;
        /** How many problems the campaign's files have, which the dashboard tells the player the master fixes (validate). */
        problems: number;
        /** An import under way, which the dashboard tells the player (D-491 (11)). */
        importing?: ShownImport;
        /** The campaign's language, when this computer is translating the game system's pages into it, which the dashboard tells the player (D-539). */
        textsTranslating?: string;
        /** The pages of the game system the campaign changed with a layer, one the player may not read by its name alone, which the dashboard lists and the player takes off (SYS-11); left out when there are none. */
        layers?: ShownLayer[];
        /** There are decks of cards for the player to see, which the decks' view gives (VIEW-16). */
        decks?: true;
        /** The view of a campaign for writing, its author's (AUT-6): no party, place, scene, diary nor rolls, as nothing is played there. */
        writing?: true;
    }
    | {
        kind: "page";
        title: string;
        /** What the page shows comes from a page of the game system the campaign changed with a layer, itself or one it derives from (SYS-11). */
        layered?: true;
        /** The line under the character's name on the dashboard (D-288). */
        headline?: string;
        /** The same line in pieces, when a value in it has an icon of the system, as an alignment (D-643). */
        headlineParts?: HeadlinePart[];
        sheet: SheetGroupData[];
        /** Where the dashboard puts the groups of the sheet, as the system says (D-295), those at hand in a fight (D-315), and the system's page a card links to. */
        cards?: { rail: string[]; order: string[]; atHand: string[]; pages: Record<string, string>; };
        /** The fields whose items the player acts with, each with its verbs, as the system says (D-495). */
        actions?: Record<string, ActVerb[]>;
        text: string;
        /** With more than one player character, the secrets the text shows that only some of them discovered, by the name the text gives them, and who (VIEW-12). */
        knownBy?: { secret: string; who: string[]; }[];
        /** With more than one player character, who knows the page, when not all of them do (VIEW-12). */
        whoKnows?: string[];
        /** With who knows, the living player characters who do not, played as not knowing it. */
        unaware?: string[];
        /** The player character's opening text, which the player may propose on the dashboard (D-373, D-386); left out on other pages. */
        story?: string;
        /** Of someone outside the player characters, what they know and lived of them, for the dashboard (VIEW-14); never in the chat's text. */
        person?: PersonKnown;
        /** Of a place, the same (VIEW-14). */
        place?: PlaceKnown;
        /** Of a thing, documents too, the same (VIEW-14). */
        thing?: ThingKnown;
    }
    | {
        kind: "section";
        title: string;
        lines: string[];
        text: string;
        /** With more than one player character, who knows it, when not all of them do (VIEW-12). */
        knownBy?: string[];
    }
    /** What another character knows and lived, for the character agent voicing them (VIEW-10): their own page as they know it, now, the pages they know, the secrets, the scenes. */
    | {
        kind: "memory";
        title: string;
        sheet: SheetGroupData[];
        text: string;
        now?: string;
        /** The places that hold them, the nearest first, those they know. */
        place: string[];
        /** The open scene, when they are in it, as they see it. */
        scene?: string;
        /** "Marta (character): A shepherd's widow of Whitecrag.": each page they know, in a line. */
        known: string[];
        /** "Piet#Fate: Killed by orcs.": the secrets of other pages they discovered. */
        discovered: string[];
        /** "day 3, 19:05 · Ambush at Mill Ford: Four orcs ambushed the party.": the scenes they were in. */
        lived: string[];
        /** A character's last lines of their diary, with their dates (DIA-3); none for the player's. */
        thoughts?: string[];
        /** What they write in their diary: a companion's rule or another character's (DIA-3). */
        thoughtsRule?: string;
        /** What was on their mind the last time they said it, and when (D-681); none for who never did. */
        mind?: { date?: string; text: string; };
        /** For a living player character played while their player is away (D-480 (4)), the prudence it is played with. */
        away?: string;
        /** For a living companion, or a player character played while its player is away, the player's standing orders to the companions (D-563). */
        orders?: string[];
    }
    /** The decks of cards as the player sees them (VIEW-16). */
    | { kind: "decks"; decks: ShownDeck[]; }
    /** The world map as the player character knows it (VIEW-7). */
    | ({ kind: "map"; } & ShownMap)
    | ({ kind: "streets"; } & StreetsShown)
    /** A level the character knows of the structure where it stands, looked at from the strip (LVL-4): as its place would be, with the party alone on it. */
    | { kind: "look"; place: ShownPlace; }
    /** The player's settings, which the dashboard changes (D-341). */
    | { kind: "settings"; settings: PlayerSetting[]; }
    /**
     * The setup (D-370): the mode, the campaign's name and whether it is still its folder's, what the next mode still needs, and the setup's questions; in a
     * campaign for writing, which has no mode, its name alone (AUT-6).
     */
    | { kind: "setup"; mode?: Mode; writing?: true; name: string; folderName: boolean; missing: string[]; questions: PlayerSetting[]; }
    /** The journal (D-367): the quests the player character knows, and the story by scenes. */
    | { kind: "journal"; now?: string; quests: ShownQuest[]; chapters: ShownChapter[]; thoughts: ShownThought[]; diarists: ShownDiarist[]; book: BookChapter[]; }
    /** The World section but the map (VIEW-11): the pages the character knows, each as it knows it, the documents it has or read, and the calendar. */
    | {
        kind: "world";
        known: KnownEntry[];
        documents: ShownDocument[];
        calendar: ShownCalendar;
        /** Whom the player characters know only by sight, for the dashboard (VIEW-15); left out when none. */
        strangers?: Stranger[];
    }
    /** The adventure's document of a campaign for writing (D-630): by chapters, every page whole, with what each part still lacks. */
    | ({ kind: "adventure"; } & AdventureDocument)
    /** The same adventure as its print lays it: the maps, the game system's pages it uses and the credits too. */
    | ({ kind: "print"; } & AdventurePrint)
    /** The saves and what the mode allows (D-359): make one, go back to some, start over from the first. */
    | { kind: "saves"; mode: SaveMode; rule: string; saves: ShownSave[]; make: boolean; reset: ResetPoint[]; wentBack?: string; }
    | { kind: "unknown"; text: string; };

/** Someone of the party as the player sees them (VIEW-1): the dashboard draws them (D-272), the chat reads them as a line. */
export interface PartyMember
{
    name: string;
    role: "pc" | "companion";
    dead: boolean;
    /** Their picture, their own or from a base the player character knows (D-267, D-277): its file, and when it last changed. */
    image?: { file: string; version: number; };
    /** The icon on their token, as their class, when the system gives one (D-414). */
    icon?: string;
    /** Their gender, as their page says it, for what a game system draws of them; none when it does not say. */
    gender?: "male" | "female" | "other";
    /** Where they are, as far as the player character knows the places: the places that hold them, the nearest first; elsewhere, or in the open (D-254, TRV-13). */
    place?: string[] | "elsewhere" | "open";
    /** The numbers of their line, in its order (DAT-2). */
    counters: SheetValue[];
    /** Their effects, each with its end when it has one, and as the line writes it. */
    effects: SeenEffect[];
    /** Their mood (MOOD-6); none when neutral, or dead. */
    mood?: Mood;
    /** What they are, as the line under a sheet's name says it in the campaign's language: Level 3 Cleric (D-288, D-409). */
    headline?: string;
    /** At the system's down point, as hp 0 (D-516). */
    down?: true;
}

/**
 * How a roll went against its target (ASK-16): met, and natural, the face that decided alone, when one did. Behind the screen (D-287) only that, marked
 * screened; else the total against value, at least, more than, less than or at most, the natural faces that decide alone, and the field of the sheet the
 * number came from, which is always shown.
 */
export type ShownTarget =
    | { met: boolean; natural?: number; screened: true; }
    | { met: boolean; natural?: number; operator: ">=" | ">" | "<" | "<="; value: number; faces: { face: number; succeeds: boolean; }[]; field?: string; };

/** A roll the player may see (D-279): theirs, or one the master showed; never a hidden one. */
export interface ShownRoll
{
    id: string;
    /** The game date, when there is one. */
    date?: string;
    /** When it was rolled, in real time: ISO 8601 (D-299). */
    at: string;
    /** Who rolled it: the player, or the master. */
    by: "player" | "master";
    /** For whom, as the player character knows them: Ettore, Lupa; creature or someone for one it does not know. */
    who?: string;
    /** What the roll is, as the player sees it: the check the master asked, or what the master names a roll of theirs, such as Bite (D-292). */
    check?: string;
    /** The picture of whom it is for, when the player character knows them and they have one (D-286). */
    image?: { file: string; version: number; };
    /** Whom it is for is someone the player character does not know by name: a creature, someone (D-286). */
    stranger?: true;
    /** The notation in parts, for the dashboard to say in words when it does more than add its dice, as 2d20 keeping the highest, +5 (D-292). */
    words?: NotationPart[];
    notation: string;
    total: number;
    /** Whether the roll reached what it had to (ASK-16), and against what when the player may see it. */
    target?: ShownTarget;
    /** What the faces mean, in place of the total, when an extension's roll says it: 4 pins, no 1 (D-505). */
    says?: string;
    /** How each die turned out, by its face in order, when an extension's roll says it: good, bad or none (D-507). */
    tones?: ("good" | "bad" | null)[];
    /** The coins of a toss, each face in order, which the page says in its language in place of the total; a toss shows no dice (COIN-3). */
    toss?: CoinSide[];
    /** An oracle's answer (D-503): the chance of a yes in a hundred, yes or no, and extreme when a double made it so. */
    oracle?: { chance: number; yes: boolean; extreme?: true; };
    /** Whether the page throws it in its tray too, or keeps it in the list alone, when the master says so (VIEW-13). */
    tray?: boolean;
    text: string;
    dice: ThrownDie[];
}

/**
 * A save as the dashboard shows it (D-359): its number and label, the words that name it and the game date, when it was made in real time, the place the party
 * was in with its kind and picture, the point of a reset it is, and whether the player may go back to it, never to such a point, which is a reset's (D-361).
 */
export interface ShownSave
{
    number: number;
    label: string;
    name?: string;
    date?: string;
    at?: string;
    place?: string;
    kind?: string;
    picture?: { file: string; version: number; };
    point?: ResetPoint;
    load: boolean;
}
