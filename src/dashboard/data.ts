// What the page reads from view (D-272), as its JSON comes: test/dashboard.test.ts checks that what view gives fits these types.

/** A counter's value, with its limits. */

// What the page reads from view (D-272), as its JSON comes: test/dashboard.test.ts checks that what view gives fits these types.

/** A counter's value, with its limits. */
export interface Counter
{
    value: number;
    max?: number;
    min?: number;
}

/** A piece of the line under a character's name, with the icon of the value it shows when the system gives one, as an alignment's (D-643). */
export interface HeadlinePart
{
    text: string;
    icon?: string;
}

/** A value of a sheet or of someone's line: its text as the chat gives it, and what the widgets need. */
export interface SheetValue
{
    field: string;
    kind?: string;
    text: string;
    counter?: Counter;
    /** How the system says a counter is drawn, whatever its size: as marks, up to twenty, or as a bar. */
    look?: "marks" | "bar";
    /**
     * For a counter in a cell of an item's row that the game system draws with a figure of its page module (the module of kind system): its name there, and the
     * data the figure gets, the counter with the fields of the item's page. Without the module, or once the figure breaks, the cell shows the text.
     */
    figure?: { name: string; data: CounterFigureData; };
    items?: string[];
    /** For a list of things, the icon of each one's kind by value-icons, in the items' order, "" for none. */
    icons?: string[];
    /** The icon the system gives this value of a text field, as an alignment's (D-643): the d of a path on a grid of 24. */
    icon?: string;
    /** For a list of pages of the system, where each item leads, as Fighter#Second Wind, or "" for one that leads nowhere. */
    pages?: string[];
    always?: { from: string[]; items: string[]; pages?: string[]; };
    marks: number;
    /** For money, its coins from the largest, each with its metal when the game names it, as the dashboard draws them (D-431). */
    coins?: { coin: string; count: number; metal?: string; }[];
    beside?: string;
    /** The field shown beside it, such as str-mod by str, which a check may name (ASK-12). */
    besideField?: string;
    /** The free roll its explanation offers (D-280). */
    roll?: SheetRoll;
    /** For a list the system works out entry by entry, as languages: each entry with its number, its value, what it comes from, as [int 5, Streetslang 2 in languages], and its free roll. */
    entries?: { item: string; number?: number; value: number; text: string; from: string[]; roll?: SheetRoll; }[];
    /** Where it is between two marks, as the experience between its level and the next. */
    progress?: { value: number; from: number; to: number; };
    /** Beside the points, what they say of the levels (PRO-6): how many the next level needs, the level that is due, or the least the level needs. */
    levelNeed?: { needs: number; level: number; } | { due: number; } | { least: number; level: number; };
    /** For a list of bonds, as the attuned items, the most it may hold. */
    most?: number;
    /** For the load, what is carried and its limit, in the unit its text shows, and the heaviest of the system's stages it reaches, in the system's words, such as Encumbered. */
    load?: { value: number; limit?: number; stage?: string; };
    /** For the counter a fight follows, of one of the party: where the system's thresholds start on it, each with its rule, as 13 Seriously Wounded. */
    thresholds?: { value: number; rule: string; }[];
    /** For the counter a fight follows, of one of the party: how it stands in the system's words, as hurt; low past their half, down at the last. */
    state?: { word: string; wound?: "low" | "down"; };
}

/** A free roll of a number of the sheet: the dice, by their sides, the number added, and both as a notation, such as 1d20+5. */
export interface SheetRoll
{
    notation: string;
    dice: number[];
    modifier: number;
    /** Why it is better or worse, in the system's words, as Poisoned, even when the two cancel out. */
    odds?: { better: string[]; worse: string[]; };
    /** What its dice do past rolling, as keep the highest or explode once; none for dice that are only dice. */
    words?: NotationPart[];
}

/**
 * A group of a sheet: its icon, the d of an SVG path, its values, or each item of a list with its values, as the attacks; for what a character carries, each thing
 * with how deep inside another it is and whether it is equipped (D-431).
 */
export interface SheetGroup
{
    name: string;
    icon?: string;
    values: SheetValue[];
    /**
     * What a group's items are, as the things carried: each with its values, how deep inside another it is, whether equipped, the lists of bonds it is in, as
     * attuned, and the counters of its own page, as a car's structure.
     */
    items?: {
        item: string;
        values: SheetValue[];
        depth?: number;
        inside?: string;
        equipped?: boolean;
        bonds?: string[];
        image?: { file: string; version: number; };
        /** The icon of its kind, by value-icons. */
        icon?: string;
        layered?: true;
        document?: true;
        counters?: SheetValue[];
    }[];
}

/**
 * A package the campaign names that stops the game until it is fixed (D-613): its package name, its kind, the engine's words for what is wrong, what fixes
 * it, and `byHand` for a game system in a folder of its author's, fixed there by hand.
 */
export interface ShownStop
{
    package: string;
    kind: "system" | "extension";
    problem: string;
    remedy: "update-engine" | "update-package" | "install" | "reinstall" | "remove";
    byHand?: true;
}

/**
 * A page of the game system the campaign changed with a layer, as the page lists it: the fields it changes, each as the system gives it, none for one the
 * layer adds, and as the campaign has it; the sections it writes, by name, never a secret; and whether it writes the introduction. One the player may not
 * read, as a creature the character does not know, has its name and title alone: no type, no fields, no sections. The values are the engine's text, as a
 * sheet's value, their measures in the story's units. Taken off with POST /api/layer, { page: name }: 202, or an error with a code, no-layer or, while a scene is played, scene-open, and the page's name in its values.
 */
export interface ShownLayer
{
    name: string;
    /** Its name in the campaign's language, when the system's translation gives one. */
    title?: string;
    type?: string;
    fields: { field: string; system?: string; campaign: string; }[];
    sections: string[];
    introduction?: true;
}

/** One of the engine's verbs, attack, use, equip and unequip, or one the system declares (D-514). */
export type ActVerb = string;

/** A verb the system declares, in its language: its name alone, what it does with a thing, the player's sentence, and on whom when the player chooses (D-514). */
export interface SheetVerb
{
    label: string;
    title: string;
    says: string;
    on?: string;
    at?: string;
    self?: string;
}

/**
 * A sentence the player said on the page: waiting for the master, who may not have heard it yet, rung once the doorbell called them for it; and whether this
 * chat hears one at once (D-495).
 */
export interface ActsShown
{
    pending: { id: string; text: string; rung?: boolean; }[];
    heard: string[];
    bell: boolean;
}

/**
 * A model an AI app offers the master: its name in the app's own words, what the app says of it, and the efforts it takes, none for one that takes none;
 * `advised`, the one the app advises for the master; `metered`, likely paid apart for each answer, as guessed from who gives it; `group`, who gives it, in
 * an app that lists many.
 */
export interface ChatModel
{
    id: string;
    name: string;
    about?: string;
    efforts: string[];
    advised?: true;
    metered?: true;
    group?: string;
}

/**
 * An AI app the table's chat with the master may open in: whether the page can drive it yet, whether it is on this computer, the model it proposes, the
 * efforts it knows, and the models it offers, none until it has answered. `account`, whether the player is signed in to it, unknown when not said;
 * `signIn`, "page" where the page starts the sign-in, in the browser, none where the app signs in by itself; `signingIn` while a sign-in opened from the
 * page waits for the browser, with its link (`signInLink`) for when the browser did not open, `signInWhy` why the last one failed. `install`, where it is
 * installed from, `engine` when the engine installs it; `installing` while it does, `installWhy` why the last install failed. Each why is the engine's
 * words, with their code and its values beside them (`signInCode`, `signInValues`, `installCode`, `installValues`), which the page says in its own. With the
 * code `elsewhere` nothing failed: another window of RPG Engine has the sign-in, the install or the update under way. `version`, the one on this computer,
 * and `newer`, the one its maker published since, with who brings it (`update`, T-663): the engine at a click, the app's own desktop program, or the
 * player by hand, with the command where it is known; `updating` while the engine does, when the program may not be there for a moment. `metered`, signed in with an API key in place of
 * a plan: each answer is paid apart.
 */
export interface ChatHost
{
    id: string;
    name: string;
    ready: boolean;
    found: boolean;
    model: string;
    efforts: string[];
    models: ChatModel[];
    /** The player's memory counts in a chat of this app (D-646). */
    memory?: true;
    account?: "in" | "out" | "unknown";
    metered?: true;
    signIn?: "page";
    signingIn?: true;
    signInWhy?: string;
    signInCode?: string;
    signInValues?: Record<string, string>;
    /** The sign-in's own link, for when the browser did not open by itself. */
    signInLink?: string;
    install?: { page: string; engine?: true; };
    installing?: true;
    installWhy?: string;
    installCode?: string;
    installValues?: Record<string, string>;
    version?: string;
    newer?: string;
    update?: { by: "engine" | "app" | "hand"; command?: string; };
    updating?: true;
    updateWhy?: string;
    updateCode?: string;
    updateValues?: Record<string, string>;
}

/**
 * A message of the table's chat with the master: the player's words, the master's, as markdown, growing while they answer, or a word of the table itself; a
 * question of the master's and how it ended; a roll the player may see, as the Rolls card gets it.
 */
export type ChatMessage = ChatSaid | ChatAsked | ChatRoll;

/**
 * Words of the player's, the master's or the table's. A line of the table's about the master's model says it beside its English, for the page's own words:
 * `model`, the model changed to, by the name to show, with the effort it plays with, or `dropped` where an effort asked or held before does not hold, the
 * effort then the one still in force; `model-kept`, a change the app did not take, `asked` the model asked and `model` the one that stays. Any other
 * line of the table's has its code and the code's `values`, as a turn that failed with why.
 */
export interface ChatSaid
{
    id: number;
    from: "player" | "master" | "table";
    text: string;
    code?: string;
    values?: Record<string, string>;
    model?: string;
    asked?: string;
    effort?: string;
    dropped?: true;
    /** On a master's message once complete, what its marks of clocks and of the turns stood for then (D-586); a mark without data shows nothing. */
    marks?: StoryMarks;
    /** On the player's words, the files they attached, by their names in the campaign's inbox, as inbox/map.png (D-589 (4)). */
    files?: string[];
    /** On the player's words, the player character who said them, where more than one plays (T-273). */
    speaker?: string;
    /** On a master's message, words with a call after them: their work, no story (T-511). */
    work?: true;
    /** The character who wrote these words of the story in a chat of their own (D-681), by the name the player knows them by, where they do. */
    voice?: { shown?: string; };
    /** The first message of a fight's turn the master passed to after telling the one before (T-402). */
    fightTurn?: true;
    /** Beside `fightTurn`, the player's view as the turn before passed, which the page shows while it holds this one back (T-408). */
    sight?: TurnSight;
}

/** What the marks of a master's message stood for: each clock on the table, by the page as the mark names it, with the name written for the player; the turns. */
export interface StoryMarks
{
    clocks?: { page: string; name: string; value: number; max: number; }[];
    /** The turns as the player's view names them, with no round in a game without rounds. */
    turns?: { order: string[]; turn: string; round?: number; };
}

/**
 * A question of the master's in the chat: its text, the word for a roll or a choice when it has one, its answers as the buttons word them; waiting, answered
 * with the answer in words, or left without one. The one that waits is what the page is asked now, with all the rest of it.
 */
export interface ChatAsked
{
    id: number;
    from: "asked";
    text: string;
    title?: string;
    options: string[];
    state: "waiting" | "answered" | "left";
    answer?: string;
    fightTurn?: true;
    sight?: TurnSight;
}

/** A roll the player may see, in the chat: in words, and as the Rolls card gets it. */
export interface ChatRoll
{
    id: number;
    from: "roll";
    text: string;
    roll: ShownRoll;
    fightTurn?: true;
    sight?: TurnSight;
}

/**
 * The player's view as a turn of a fight passed (T-408): the party, the open scene, the master's face, and of the place who is there, where they stand on
 * its map and who is on each of its levels; the player character in the foreground, with more. `turn`, by which the sheet and the packages' widgets are read as that turn left them (T-644).
 */
export interface TurnSight
{
    turn?: number;
    master?: { mood: Mood; moment?: Moment; };
    party: Member[];
    foreground?: string;
    place?: Pick<ShownPlace, "name" | "here" | "levels"> & { at?: ShownGrid["at"]; reach?: string[]; };
    openScene?: ShownScene;
}

/** The app, model and effort a chat with the master plays with. */
export interface ChatChoice
{
    host: string;
    model: string;
    effort?: string;
}

/**
 * The table's chat with the master as the page shows it: the apps it may open in, the campaign's last choice and whether a chat of it can be taken up, the
 * open chat with how its turn stands, why it ended, the command the master uses now and whether the player's words now answer the question that waits, its
 * messages, and whether a chat opened by hand plays the campaign. The open chat's model is the one the player chose, `runs` the app's own name for the one
 * it runs, once the app said it; `cutShort` while the chat taken up was cut as the game was closed, until the next turn begins; `takenUp` while a chat
 * taken up from the app's own session has no words of the player's yet, never with `cutShort`. `changes` when its model can change while it is open;
 * `efforts`, the levels of thinking of the model it runs, where the app says them only once that model is chosen; beside `why`, the engine's words for
 * why it ended, their `code` and its `values`, "signin" when the app's sign-in ran out. `log`, the file of the table's log on the computer, where it keeps
 * one, which the page names for a report. Beside the command, `toolKind`, the kind of tool it is, and `action`, the one a command is called with; in a
 * turn, `writes` once the master wrote in it, missing from an older table.
 */
export interface MasterShown
{
    hosts: ChatHost[];
    /** The campaign's last choice, with the most tokens its model's context holds where its host said it (D-646). */
    last?: ChatChoice & { resumable: boolean; window?: number; };
    chat?: ChatChoice & {
        runs?: string;
        efforts?: string[];
        cutShort?: true;
        takenUp?: true;
        state: "idle" | "turn" | "ended";
        why?: string;
        code?: string;
        values?: Record<string, string>;
        tool?: string;
        toolKind?: string;
        action?: string;
        writes?: boolean;
        /** A character speaks for themselves now (D-681), by the name the player knows them by, where they do. */
        speaks?: { name?: string; };
        answers?: true;
        changes?: true;
        /** How much of the chat the master keeps in mind, in tokens, and the limit the host summarizes it at (D-618): none where the host says nothing. */
        memory?: { used: number; limit: number; };
        /** The master's last turn before a new chat, which the page does not show, is under way (D-618). */
        renewing?: true;
    };
    messages: ChatMessage[];
    /** The player's view as the master passed a fight's turn they go on to tell, until the turn's first message carries it (T-408). */
    passed?: TurnSight;
    elsewhere: boolean;
    log?: string;
}

/** What the page reads of the master's chat: nothing of it where no table keeps one, as when a chat serves the page. */
export type MasterNow = { table: false; } | ({ table: true; } & MasterShown);

/** Where the page puts the groups of a sheet: those of its rail, in order, and the order of the others (D-295); those at hand in a fight (D-315). */
export interface SheetCards
{
    rail: string[];
    order: string[];
    atHand: string[];
    /** The system's own page a group's card links to, by the group's name, as {Cyberware: tech}. */
    pages: Record<string, string>;
}

/** A mood of the master or of a character (MOOD-1, D-305): the engine's closed list, which the robot and the badges draw. */
export const moods = ["neutral", "happy", "delighted", "curious", "focused", "determined", "worried", "surprised", "afraid", "sad", "angry", "disgusted", "mischievous"] as const;

export type Mood = (typeof moods)[number];

/** A face the robot shows for a moment (MOOD-4, D-305): the master's, from the log, or a reaction to a roll; its id tells it from the one before. */
export interface Moment
{
    id: string;
    mood: Mood;
    /** When, in real time (ISO 8601): one older than a few seconds is not shown. A roll's reaction has none, being new by itself. */
    at?: string;
}

/** Someone at the place or in the scene as the player sees them (VIEW-6): a name, or someone; their role and picture; for copies of a creature, how many. */
export interface ShownPerson
{
    name: string;
    role: "pc" | "companion" | "other";
    image?: { file: string; version: number; };
    /** The icon on the token of one of the party, as their class (D-414). */
    icon?: string;
    /** In a fight, marked by the master as attacking the party (D-415): its token glows red. */
    hostile?: true;
    stranger?: true;
    count?: number;
    /** What is on them (D-419): the party's effects with their end, of others only the conditions anyone sees. */
    effects?: SeenEffect[];
    /** A condition keeps them from acting (D-314). */
    inactive?: true;
    /** At 0, as Combat tells it: the party at the down point, a foe down. */
    down?: true;
    /** When down, for one the system hears in other words (combat in-words-for), as a construct: their down mark's word and drawing. */
    downMark?: DownMark;
    dead?: true;
}

/** The down mark of one the system hears in other words than its own: the last of them, as broken, and its drawing if the system gives one. */
export interface DownMark
{
    word: string;
    icon?: string;
}

/** One place where some of the party stands, while it is split (D-651): its name and who is there, the player characters first. */
export interface PartyPlace
{
    place: string;
    who: string[];
}

/** Where the player character is, as it knows it (VIEW-6): the places that hold it, the outermost first; what holds there; its text; who is there. */
export interface ShownPlace
{
    name: string;
    image?: { file: string; version: number; };
    within: string[];
    /** What holds there: the environment's entries, then the places' effects with their end; each with its place. */
    around: ({ name: string; value: string; place?: string; } | { effect: string; end?: EffectEnd; place?: string; })[];
    text: string;
    /** Its secrets that only some of the player characters discovered, each with who (VIEW-12). */
    knownBy?: { secret: string; who: string[]; }[];
    here: ShownPerson[];
    /** Its map, when it has one (GRD-6). */
    map?: ShownGrid;
    /** On a level of a structure, the levels the character knows of it and the passages between them (LVL-4): the strip beside the map (D-641). */
    levels?: ShownLevels;
}

/**
 * The strip of the levels (LVL-4, D-641): of the structure where the player character stands, as a building, a ship or a network, the levels it knows and the
 * passages it knows between them. Never a level it does not know, by name or number, nor how many levels there are: where a known passage leads to one, the
 * passage alone, with that side left out (the strip's «?»).
 */
export interface ShownLevels
{
    /** The structure's name. */
    structure: string;
    /**
     * The levels it knows, the highest first: name, number (higher above, 0 the ground, -1 a cellar; the strip's mark when the page has no other), whether the
     * player character in the foreground stands on it, who of the living party is on it, by name, the copies of the open scene that stand on it (CON-3), and
     * the others of the scene with a page of their own, out of the party, as a foe's captain or a guard; never the dead, whom the map leaves out too.
     */
    levels: { name: string; number: number; here?: true; party?: string[]; copies?: ShownCopy[]; others?: ShownCopy[]; }[];
    /** The passages it knows, the highest first. */
    passages: ShownPassage[];
}

/**
 * A copy of the open scene on a level of the strip, or another of the scene with a page: by the name the character knows them by, as on the map and in the
 * scene's line, a stranger's as creature 2 or someone; hostile as the master marked them; out of the fight, dead, down or kept from acting by a condition, as
 * their token and Combat mark them.
 */
export interface ShownCopy
{
    name: string;
    /** One with a page: their picture, as on the map, and whether the character does not know them. */
    image?: { file: string; version: number; };
    stranger?: true;
    hostile?: true;
    out?: true;
}

/**
 * A passage between two levels (LVL-3): the road's name, its kind as the master wrote it (stairs, ladder, lift; road when none), the upper and the lower level
 * by name, as in ShownLevels.levels. At least one of the two is given: when one is left out, the passage leads to a level the character does not know, above
 * the lower or below the upper; the page draws its «?» there, with no name nor number. Two passages may leave from both sides toward the same unknown level.
 * One seen only on the map of the level where the character stands, as a trapdoor on the floor, by a road it does not know, has the name and the kind of its
 * square in the map's legend instead.
 */
export interface ShownPassage
{
    road: string;
    kind: string;
    upper?: string;
    lower?: string;
}

/** The map of the place where the party is (GRD-6, D-323): its rows of squares as written, its legend, where its squares lead, who stands where. */
export interface ShownGrid
{
    columns: number;
    rows: number;
    lines: string[];
    /**
     * A kind with a size gives the squares of one of it, across and along, as the engine counts them: its pieces are drawn one a footprint. A game's own kind
     * stands as the engine's thing `like`; a kind a game draws has its strokes, each in a material of the map, on a `box` 20 to a metre, front at the top;
     * `drawers` are the packages whose page code may draw it instead, the nearest to the campaign first (GRD-7).
     */
    legend: {
        symbol: string;
        name: string;
        kind: string;
        blocks?: true;
        difficult?: true;
        /** Not found yet: given to the author of an adventure alone (AUT-6). */
        hidden?: true;
        footprint?: [number, number];
        like?: string;
        draw?: { d: string; material: string; }[];
        box?: [number, number];
        drawers?: string[];
    }[];
    /** How its ground looks (D-325): floor, cave, paving, a biome, or plain. */
    ground: string;
    /** Where its ground is a floor and the legend names a ground, as the grass round a hut, how that looks (GRD-2). */
    openGround?: string;
    exits: { square: string; to?: string; }[];
    /** Who stands where: the side of what they fill, when more than a square, and how far from the player character (GRD-4, D-328). */
    at: (ShownPerson & { square: string; side?: number; distance?: string; })[];
    /** On the player character's turn in a fight, the squares it can still reach (D-328). */
    reach?: string[];
}

/** Someone in a fight as the player sees them (D-314): the party's counter as numbers, a foe's in words; what is on them; whether they act; what they keep; whether down. */
export interface Fighter
{
    name: string;
    role: "pc" | "companion" | "other";
    image?: { file: string; version: number; };
    /** The icon on the token of one of the party, as their class (D-414). */
    icon?: string;
    /** In a fight, marked by the master as attacking the party (D-415): its token glows red. */
    hostile?: true;
    stranger?: true;
    /** Whose turn it is, which the turn's name alone cannot tell between two strangers seen alike. */
    acting?: true;
    /** Who comes next, as the engine works it out (SCN-6): after an order set again mid-round, the first who has not acted. */
    next?: true;
    /** A foe's counter in the system's words, or anyone's as numbers. */
    health?: string;
    /** How hard a foe heard in words is hit: low in the lower half of the system's words, down at the last. */
    wound?: "low" | "down";
    effects: Member["effects"];
    inactive?: true;
    keeps?: string[];
    /** One of the party at the system's down point (D-516). */
    down?: true;
    /** When down, for one the system hears in other words, as a construct: their down mark's word and drawing. */
    downMark?: DownMark;
}

/** The open scene as the player sees it (VIEW-6). */
export interface ShownScene
{
    title: string;
    type: string;
    since?: string;
    /** What is happening now (SCN-11). */
    now?: string;
    place?: string;
    who: ShownPerson[];
    order?: string[];
    turn?: string;
    round?: number;
    /**
     * What who acts has used of the turn, by the game's names (TRN-4): the uses that stand alone; then those the system shows, each with the use it goes
     * within and, when the sheet gives it a most, how many are left of it.
     */
    marks?: { use: string; used: boolean; within?: string; left?: number; most?: number; }[];
    /** In a fight, each one in it, in the order of the turns (D-314). */
    fighters?: Fighter[];
}

/** Someone of the party. */
export interface Member
{
    name: string;
    role: "pc" | "companion";
    dead: boolean;
    /** Their picture's file, and when it last changed. */
    image?: { file: string; version: number; };
    /** The icon on their token, as their class (D-414). */
    icon?: string;
    /** Their gender, as their page says it; none when it does not say. */
    gender?: "male" | "female" | "other";
    /** Where they are: the places that hold them that the character knows, the nearest first; elsewhere, or in the open (D-254, TRV-13). */
    place?: string[] | "elsewhere" | "open";
    counters: SheetValue[];
    effects: SeenEffect[];
    /** Their mood, none when neutral or dead (MOOD-6). */
    mood?: Mood;
    /** At the system's down point, as hp 0 (D-516). */
    down?: true;
    /** What they are: Level 3 Cleric (D-409). */
    headline?: string;
}

/** An effect on someone, with its end when it has one, and as the chat writes it. */
export interface SeenEffect
{
    name: string;
    end?: EffectEnd;
    text: string;
    /** One of the system's conditions (D-419). */
    condition?: true;
    /** The condition's drawing, the d of an SVG path on a grid of 24, when the system gives one (D-419). */
    icon?: string;
    /** For something that burns, as a torch, what it spends and how many of it are still carried. */
    burns?: { fuel: string; left: number; };
}

/** When an effect ends (EFF-2): at a game date; at the start of someone's turn in a round; when the scene ends; at an occasion of the game system, as long rest. */
export type EffectEnd = { date: string; } | { round: number; turn: string; } | { scene: true; } | { occasion: string; };

/** A part of a notation, for the page to say in words (D-292): dice with what they do past rolling, or a number added, as +5. */
export type NotationPart = {
    dice: string;
    keep?: { which: "highest" | "lowest"; count: number; };
    drop?: { which: "highest" | "lowest"; count: number; };
    rerollOnce?: DiceCondition;
    explode?: { condition: DiceCondition; compound: boolean; once?: true; };
    implodeOnce?: DiceCondition;
    success?: DiceCondition;
} | { add: string; };

/** Which faces a rule of the dice takes: those equal to a value, or below or above it. */
export interface DiceCondition
{
    operator: "=" | "<" | "<=" | ">" | ">=";
    value: number;
}

/** A die as it was thrown: its sides, the face it shows, the faces that add up on it with explosions, the face before a reroll, dropped or a success. */
export interface ThrownDie
{
    sides: number | "F";
    value: number;
    faces?: number[];
    rerolledFrom?: number;
    /** Its second face is subtracted from the first. */
    imploded?: true;
    dropped?: boolean;
    success?: boolean;
}

/** A target as the page sees it before the roll (ASK-16): screened, or its comparison, number, natural faces and the field it was read from. */
export type AskedTarget = { screened: true; } | { operator: ">=" | ">" | "<" | "<="; value: number; faces: { face: number; succeeds: boolean; }[]; field?: string; };

/** How a roll went against its target, as a roll the player may see has it (ASK-16). */
export type RollTarget = NonNullable<ShownRoll["target"]>;

/** A roll the player may see (D-279): theirs, or one the master showed; never a hidden one, never the master's why. */
export interface ShownRoll
{
    id: string;
    /** The game date, as day 1, 18:00. */
    date?: string;
    /** When it was rolled, in real time. */
    at: string;
    by: "player" | "master";
    /** For whom, as the player's character knows them; creature or someone for one it does not know. */
    who?: string;
    /** What the roll is: the check the master asked of the player, a roll of the dashboard's dice, or what the master names a roll of theirs. */
    check?: string;
    /** The picture of whom it is for, as the player's character knows them. */
    image?: { file: string; version: number; };
    /** Whom it is for is someone the character does not know by name. */
    stranger?: true;
    /** The notation in parts, when it says more than its dice, for the page to say in words. */
    words?: NotationPart[];
    notation: string;
    total: number;
    /**
     * Whether the roll reached what it had to: met, and natural, the face that decided alone. Behind the screen only that, with screened; else the total against
     * value, the natural faces that decide alone, and the field of the sheet the number came from.
     */
    target?:
        | { met: boolean; natural?: number; screened: true; }
        | { met: boolean; natural?: number; operator: ">=" | ">" | "<" | "<="; value: number; faces: { face: number; succeeds: boolean; }[]; field?: string; };
    /** What the faces mean, in place of the total, when an extension's roll says it, in the campaign's language. */
    says?: string;
    /** How each die turned out, by its face in order, when an extension's roll says it: good, bad or none, for the page to colour it (D-507). */
    tones?: (Tone | null)[];
    /** The coins of a toss, each face in order, said in the page's language in place of the total; a toss has no dice to show. */
    toss?: ("heads" | "tails")[];
    /** An oracle's answer: the chance of a yes in a hundred, yes or no, and extreme when a double made it so. */
    oracle?: { chance: number; yes: boolean; extreme?: true; };
    /** Whether the master has it thrown in the tray too, or kept in the list alone (VIEW-13); left out, a toss flies and dice do not. */
    tray?: boolean;
    text: string;
    dice: ThrownDie[];
}

/**
 * The dice of a rest the player spends, as they stand (ASK-14, D-492): each counter of dice with its die and what a die adds, the counter they give to as it was
 * at the question and as it is, and the dice rolled so far, by the id of their roll.
 */
export interface RestDice
{
    who: string;
    dice: { field: string; sides: number; value: number; max: number; adds: number; }[];
    gives: { field: string; from: number; value: number; max?: number; };
    rolls: { id: string; field: string; face: number; adds: number; total: number; }[];
}

/** What the master asks the player now, with a button for each check or answer (D-279). */
export interface Asked
{
    id: string;
    question: string;
    /** The word for a roll, or for a choice, in the campaign's language. */
    title: string;
    labels: string[];
    /** By button, its dice in parts when they say more than their dice, as 2d20 keeping the highest, +5, for the page to say in words. */
    words?: (NotationPart[] | null)[];
    /** By button, the name the game gives its roll, in the campaign's language, as "with advantage" (D-399). */
    names?: (string | null)[];
    /** Whether it asks where the player's character moves on the map of its place, its one button the change of mind (ASK-11). */
    square?: true;
    /** The cards of a deck it asks the player to pick, its one button the change of mind (ASK-19). */
    pick?: CardsAsked;
    /** Whose sheet the checks read, and by button the field of the sheet it rolls, whose row answers it too (ASK-12). */
    who?: string;
    fields?: (string | null)[];
    /**
     * The dice a rest lets the player's character spend, one at a time until its one button (ASK-14, D-492): each counter of dice with what a die adds, the
     * counter they give to as it was at the question and as it is, and the dice rolled so far, by the id of their roll.
     */
    spend?: RestDice;
    /** A forced roll (D-507), as a death save: no button turns it down, and no words of the player's take its place. */
    forced?: true;
    /** A toss of coins (ASK-15): its button shows the coins, and the tray's coins answer it, as many as it asks. */
    toss?: true;
    /** By button, its name and the note under it when a package words it, as Reroll and 3 left, in place of the label's words (D-507). */
    buttons?: ({ name: string; note?: string; } | null)[];
    /** The rule under the buttons, in a line, as "A 1 resets the lock". */
    rule?: string;
    /** What the roll must reach (ASK-16): behind the screen only that there is one, unless the number is a field of who rolls (D-287). */
    target?: AskedTarget;
    /** The points of a counter the player may spend on the roll before the dice, 1 more each (ASK-18): how many they give now, and by button whether they add. */
    points?: { field: string; value: number; max?: number; given: number; adds: boolean[]; };
    /** The card of a package's widget it is asked in, as it shows before the dice; it comes a moment after the question, once the widget answers (D-507). */
    card?: AskedCard;
}

/** A card as the player may see it (CRD-5): its face, whose picture is an address among the pictures, only once they have seen it. */
export interface SeenCard
{
    title?: string;
    value?: number;
    picture?: string;
    reversed?: true;
    slot?: string;
    up?: true;
}

/** The cards the player picks from (ASK-19): their deck, the place, as "pile", or "hand" or "other hand" with which of the deck's hands, how many, and each card, at its place in its slot. */
export interface CardsAsked
{
    id: string;
    deck: string;
    back?: string;
    from: string;
    hand?: number;
    toTable?: true;
    least: number;
    most: number;
    cards: (SeenCard & { at?: number; })[];
}

/** The cards someone holds or won; own for a player's character; a stranger by what is seen of them. */
export interface ShownHand
{
    who: string;
    own?: true;
    stranger?: true;
    cards: SeenCard[];
}

/** Where the cards of a deck lie. */
export interface LyingCards
{
    count: number;
    looked: SeenCard[];
    /** Those of them that lie face up across under it, as a trump. */
    across: SeenCard[];
    table: { slot: string; cards: SeenCard[]; }[];
    hands: ShownHand[];
    /** The cards each one won, those face up across under the others. */
    piles: ShownHand[];
    discard: SeenCard[];
}

/** A deck of cards as the player sees it (VIEW-16). */
export interface ShownDeck extends LyingCards
{
    id: string;
    name: string;
    /** Its page, when the character knows it: whose picture is the back of its cards. */
    page?: string;
    back?: string;
    /** How its cards lay for a moment in the last moves, in order, where some came to the table and went at once, as a trick (CRD-11). */
    passed?: LyingCards[];
    /** Its cards, for the player to have fun with out of play (D-670 (2)); left out while they are a secret. */
    faces?: (Pick<SeenCard, "title" | "value" | "picture"> & { count: number; })[];
    reversible?: true;
}

/**
 * A package's card for its questions (D-507): its widget, as lockpicking.lock, whose side card it stands for; the attempt, the same for each question of it;
 * what it shows, in the widget's parts, none when the widget gave nothing in time; coming, while its widget has not answered yet; ended, as the call that
 * asked in it left it, after the last dice.
 */
export interface AskedCard
{
    widget: string;
    key: string;
    shows?: WidgetShows;
    coming?: true;
    /** Once its call ended, the first question of its attempt, for a page opened since. */
    question?: string;
    ended?: true;
}

/** What /api/asked gives: the question, or none; with none, the card a package's last question left, until another question comes (D-507). */
export interface AskedNow
{
    asked: Asked | null;
    card?: AskedCard;
}

/** An option of a choice waiting (D-556): the master's words, its label without dice, its dice when it is a roll, the pages it names with their titles and first sentences. */
export interface ShownOption
{
    text: string;
    label: string;
    notation?: string;
    pages?: OptionPage[];
}

/** A page an option names: its name, its title in the campaign's language, its first sentence as the character may read it. */
export interface OptionPage
{
    name: string;
    title: string;
    opening: string;
    /** It is, or derives from, a page of the game system the campaign changed with a layer. */
    layered?: true;
}

/** A choice of a set: its question, how many to pick, its options, the options picked so far, and the roll an option made. */
export interface ShownChoice
{
    question: string;
    least: number;
    most: number;
    options: ShownOption[];
    answer: string[];
    rolled?: string;
}

/** A set of choices the master prepared for one of the party, as a new level; confirmed, it waits for the master to write it. */
export interface ShownChoices
{
    id: string;
    title: string;
    who: string;
    made: string;
    confirmed?: string;
    items: ShownChoice[];
}

/** What /api/choices gives: the sets of choices, and whether the player rolls their own dice. */
export interface ChoicesNow
{
    sets: ShownChoices[];
    physical: boolean;
}

/** How a die, or a part of a card, turned out for the one who rolls. */
export type Tone = "good" | "bad";

/** A point of the world map, in km east and north of its centre; with its map, by the place that holds it, none for the main map (POS-8). */
export interface MapPoint
{
    x: number;
    y: number;
    map?: string;
}

/** A place the character knows on the map (VIEW-7): its kind, its point when it is drawn, the known places that hold it, a region's radius, biome, fabric and terrain, where it is from the party. */
export interface MapPlace
{
    name: string;
    kind?: string;
    x?: number;
    y?: number;
    map?: string;
    within: string[];
    radius?: number;
    biome?: string;
    fabric?: string;
    /** A quarter's cell among its sisters, cut to its town's circle (CIT-8): the corners in km, as x and y. */
    cell?: { x: number; y: number; }[];
    /** The hexes a region paints on its map (POS-9, D-637): column and row of the 6 km grid, as hexCentre takes them; with a radius too, its circle stays the shore beside a town (CIT-3). */
    hexes?: { column: number; row: number; }[];
    terrain?: string;
    /** Where it is from the party: the km and the point of the compass; none for the party's place and those that hold it. */
    from?: { km: number; direction?: string; };
    image?: { file: string; version: number; };
}

/** A known road from its first known stop to its last (VIEW-7): a stop the character does not know is a point without a name; beyond, a beginning toward the next. */
export interface MapRoad
{
    name: string;
    kind: string;
    points: (MapPoint & { name?: string; km: number; })[];
    before?: MapPoint;
    after?: MapPoint;
}

/**
 * A map on the character's world map (POS-8, D-320, VIEW-7, D-641): one it knows has its name, the main map's being the campaign's; one it does not know, with a
 * place, a road's point or the trail it knows on it, has no name but an opaque id, "?1", "?2", shown as "? Elsewhere": never a page's name, and never a count of
 * the maps it does not know. The points' map, under and mirror give a map by its key, its name or its id. Under or mirror: the map it shares its coordinates with.
 */
export interface KnownMap
{
    name?: string;
    /** The key of a map the character does not know, in place of its name; a page name never starts with "?". */
    id?: string;
    main?: true;
    under?: string;
    mirror?: string;
    /** A level's map, as a ship's deck under the ship's (LVL-4): its structure, known; the level's number only when the level is known, so never for one with an id. */
    level?: { structure: string; number?: number; };
}

/** The world map as the character knows it (VIEW-7, D-318): the player's unit and its km, the maps it knows, the places nearest the party first, the roads, the party and its trail. */
export interface WorldMap
{
    unit: { name: "km" | "mi"; km: number; foot?: number; };
    maps: KnownMap[];
    places: MapPlace[];
    roads: MapRoad[];
    party?: MapPoint & { place?: string; };
    /** Where the party has been; in a real city, a point with the walk along the streets from the point before, in km, which the trail follows (CIT-12). */
    trail: (MapPoint & { via?: { x: number; y: number; }[]; })[];
    /** The real cities the character knows (CIT-12): the version of their streets, asked apart with view streets=<town> when it changes, and their credit. */
    real?: { town: string; version: string; credit: string; }[];
}

/** A real city's streets the character sees (CIT-12), cut to what it knows, in km of the map, with their credit. */
export interface RealStreets
{
    town: string;
    version: string;
    credit: string;
    /** `hole`: a ring of the area before it, as an island in a lake, which is ground. */
    lines: { kind: string; name?: string; closed: boolean; hole?: true; points: MapPoint[]; }[];
}

/**
 * An import under way (D-491 (11)): its document opened, its pages read from their pictures, its parts read outside the chat or in it, the start the player
 * chooses, the world written; or stopped.
 */
export interface ShownImport
{
    title: string;
    step: "opening" | "pictures" | "reading" | "chat" | "choosing" | "writing" | "waiting" | "stopped";
    done?: number;
    of?: number;
}

/** What view gives: the party, a page with its sheet, one section, the world map, or nothing. */
export type View =
    | {
        kind: "none";
        language?: string;
        /** The game system's words, as in play: they name its own questions of the setup (D-403). */
        words?: SystemWords;
        importing?: ShownImport;
        /** The packages that stop the game (D-613), with the view that leaves no parameter out. */
        stops?: ShownStop[];
    }
    | {
        kind: "overview";
        campaign: string;
        /** The campaign's language, in which the page writes its own words. */
        language?: string;
        /** The game system's words in that language, when it has them (D-403). */
        words?: SystemWords;
        /** The game system's own verbs of the sheet (D-514). */
        verbs?: Record<string, SheetVerb>;
        /** The game system: its name, what it is, and what its source asks to say. */
        system?: { name: string; title: string; attribution?: string; };
        now?: string;
        /** The day of the calendar it is now, when the campaign has one (TIM-8). */
        calendar?: CalendarDay;
        /** The game runs in real time: now is the player's own clock (TIM-9). */
        real?: true;
        /** The master's mood, and their last moment (MOOD-6). */
        master?: { mood: Mood; moment?: Moment; };
        party: Member[];
        /** With more than one player character, the one in the foreground, whose place, map and squares the view gives (VIEW-12). */
        foreground?: string;
        place?: ShownPlace;
        /** With the living party split among places (D-651): each place with who of the party is there, the Scene's tabs. */
        split?: PartyPlace[];
        openScene?: ShownScene;
        quests: string[];
        scene?: string;
        diary: string[];
        total: number;
        rolls: ShownRoll[];
        /** There are decks of cards for the player to see (VIEW-16). */
        decks?: true;
        /** How many public rolls the log has. */
        rollsTotal?: number;
        /** How many problems the campaign's files have, which the master fixes. */
        problems?: number;
        /** An import under way, which the page tells (D-491 (11)). */
        importing?: ShownImport;
        /** The campaign's language, when this computer is translating the game system's pages into it (D-539). */
        textsTranslating?: string;
        /** The pages of the game system the campaign changed with a layer, one the player may not read by its name alone; left out when there are none. */
        layers?: ShownLayer[];
        /** The packages that stop the game (D-613), with the view that leaves no parameter out. */
        stops?: ShownStop[];
        /** The view of a campaign for writing, its author's (AUT-6): no party, place, scene, diary nor rolls. */
        writing?: true;
    }
    // layered: what the page shows comes from a page of the game system the campaign changed with a layer, itself or one it derives from.
    | {
        kind: "page";
        title: string;
        layered?: true;
        headline?: string;
        headlineParts?: HeadlinePart[];
        sheet: SheetGroup[];
        cards?: SheetCards;
        actions?: Partial<Record<string, ActVerb[]>>;
        text: string;
        story?: string;
        knownBy?: { secret: string; who: string[]; }[];
        /** Of someone outside the party, what the character knows of them (T-505); none for the author, or from a server older than the page. */
        person?: PersonKnown;
        /** Of a place, the same; of a thing, the same. */
        place?: PlaceKnown;
        thing?: ThingKnown;
    }
    | { kind: "section"; title: string; lines: string[]; text: string; }
    | ({ kind: "map"; } & WorldMap)
    | ({ kind: "streets"; } & RealStreets)
    // look=<level>: a level the character knows of the structure it stands in, looked at from the strip, with the party alone on its map (LVL-4).
    | { kind: "look"; place: ShownPlace; }
    | { kind: "decks"; decks: ShownDeck[]; }
    | { kind: "settings"; settings: PlayerSetting[]; }
    | { kind: "saves"; mode: string; rule: string; saves: ShownSave[]; make: boolean; reset: ResetPoint[]; wentBack?: string; }
    // thoughts may be missing from a server older than the page, as a chat started before an update (D-497).
    | { kind: "journal"; now?: string; quests: ShownQuest[]; chapters: ShownChapter[]; thoughts?: ShownThought[]; diarists?: ShownDiarist[]; book?: BookChapter[]; }
    // strangers: whom the character knows only by sight (T-505), left out when none.
    | { kind: "world"; known: KnownEntry[]; documents: ShownDocument[]; calendar: ShownCalendar; strangers?: Stranger[]; }
    | { kind: "setup"; mode?: string; name: string; folderName: boolean; missing: string[]; questions: PlayerSetting[]; left?: string[]; }
    | ({ kind: "adventure"; } & AdventureDocument)
    | ({ kind: "print"; } & AdventurePrint)
    | { kind: "unknown"; text: string; };

/**
 * What an adventure being written still lacks (D-629), by a code the page says in its own words; the engine's sentence is the co-author's, shown only for a code
 * the page does not know yet. The same codes as the engine's, which a test checks.
 */
export type GapCode =
    | "no-opening"
    | "opening-no-start"
    | "start-not-a-place"
    | "two-openings"
    | "opening-no-text"
    | "opening-no-links"
    | "opening-no-secret"
    | "no-quest"
    | "quest-no-steps"
    | "no-page"
    | "creature-no-numbers"
    | "fighter-no-numbers"
    | "no-voice"
    | "no-secret"
    | "place-no-text"
    | "no-area"
    | "place-no-position"
    | "place-no-map"
    | "unsaid";

/** Something the adventure lacks: its code and values, the page it is of, the chapter it shows in, whether it stops the export. */
export interface Gap
{
    code: GapCode;
    values?: Record<string, string>;
    page?: string;
    chapter?: AdventureChapter["id"];
    stops?: true;
    certain?: true;
    text: string;
}

/**
 * A page of the adventure's document as the author's view gives it (AUT-6): its text whole, its type (none for a free page), its numbers, its picture, a
 * character's voice, an event's clock as a quest's.
 */
export type PageEntry = Extract<View, { kind: "page"; }> & {
    name: string;
    type?: string;
    picture?: { file: string; version: number; };
    voice?: string;
    matters?: true;
    clock?: ShownQuest["clock"];
    gaps: Gap[];
};

/** A road the map draws, with its stops and the km between them. */
export type RoadEntry = MapRoad & { road: true; gaps: Gap[]; };

/** A place as the world's list gives it, its page whole as the author reads it, whether it has a map, which look gives, whether the adventure starts there. */
export type PlaceEntry = KnownEntry & { text: string; mapped?: true; start?: true; gaps: Gap[]; };

/** A chapter of the adventure's document (D-630), in its order; other only with entries. */
export type AdventureChapter =
    | { id: "opening"; entries: (PageEntry & { start?: string; readFirst: string[]; })[]; gaps: Gap[]; }
    | { id: "quests"; entries: (ShownQuest & { gaps: Gap[]; })[]; gaps: Gap[]; }
    | { id: "people" | "events" | "creatures" | "items" | "other"; entries: PageEntry[]; gaps: Gap[]; }
    | { id: "places"; entries: (PlaceEntry | RoadEntry)[]; gaps: Gap[]; }
    | { id: "documents"; entries: (ShownDocument & { gaps: Gap[]; })[]; gaps: Gap[]; }
    | { id: "secrets"; entries: { page: string; name: string; text: string; gaps: Gap[]; }[]; gaps: Gap[]; };

/** The adventure's document (D-630): its title, premise and the data for whoever runs it, what of those is not said yet, and its chapters. */
export interface AdventureDocument
{
    title: string;
    premise?: string;
    data: { levels?: { from: number; to: number; }; party?: string; length?: string; content?: string[]; author?: string; license?: string; version?: string; };
    gaps: Gap[];
    chapters: AdventureChapter[];
}

/** A page of the adventure as its print lays it, its texts with their links as the page writes them, its maps for the master and for the players. */
export interface PrintEntry
{
    name: string;
    type?: string;
    kind?: string;
    within?: string;
    text: string;
    picture?: { file: string; version: number; };
    voice?: string;
    /** Where the adventure starts, by the opening page; or that this place is the one. */
    start?: string | true;
    main?: true;
    deadline?: string;
    clock?: { value: number; max: number; name?: string; };
    giver?: string;
    place?: string;
    by?: string[];
    holds?: string[];
    around?: string[];
    coins?: string;
    more?: { name: string; value: string; }[];
    /** Who may come to blows in a place, with the values the game system keeps at hand in a fight and the page that has all their numbers. */
    fighters?: { name: string; values: SheetValue[]; sheet: string; }[];
    stops?: { name?: string; km: number; }[];
    /** Its own numbers; without any, the page whose numbers it takes. */
    numbers?: SheetGroup[];
    numbersOf?: string;
    map?: ShownGrid;
    playersMap?: ShownGrid;
    playersText?: string;
}

/** A page of the game system the adventure uses, printed once, with who uses it. */
export interface PrintUsed
{
    name: string;
    type?: string;
    by: string[];
    sheet: SheetGroup[];
    text: string;
}

/** The adventure as its print lays it: its chapters without the empty ones, the secrets a link may lead to, the system's pages it uses, what it owes to others. */
export interface AdventurePrint
{
    title: string;
    premise?: string;
    data: AdventureDocument["data"];
    chapters: { id: Exclude<AdventureChapter["id"], "secrets">; entries: PrintEntry[]; }[];
    secrets: { page: string; name: string; }[];
    used: PrintUsed[];
    credits: { system?: string; brought: string[]; sourced: boolean; };
    /** The campaign's language, while the system's pages are being translated into it. */
    translating?: string;
}

/**
 * A save as the Saves section shows it (D-359): the words that name it and the game date, when it was made in real time, the place the party was in with its
 * kind and picture, the point of a reset it is, and whether the player may go back to it (D-361).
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

/** A quest as the journal shows it (D-367): its goals, its counters, its clock and its deadline, with the minutes still to come. */
export interface ShownQuest
{
    name: string;
    status: "open" | "planned" | "done" | "failed";
    main: boolean;
    giver?: string;
    place?: string;
    text: string;
    knownBy?: { secret: string; who: string[]; }[];
    goals: { text: string; done: boolean; }[];
    counters: { field: string; value: number; max: number; }[];
    clock?: { value: number; max: number; name?: string; };
    deadline?: { date: string; minutes?: number; };
    /** Its picture (D-388), and its place's picture and kind, for its card when it has none (D-389). */
    picture?: { file: string; version: number; };
    placePicture?: { file: string; version: number; };
    placeKind?: string;
}

/** A line of a companion's diary (D-497): who wrote it, when in the game, and what. */
export interface ShownThought
{
    who: string;
    date?: string;
    text: string;
    /** The scene it was written after on its game day, with the book's chapter that tells it (T-491). */
    story?: { scene: number; title: string; chapter?: { number: number; title: string; }; };
}

/** A companion whose diary the journal shows (T-491): their name, picture and mood, none when neutral, and whether they died. */
export interface ShownDiarist
{
    who: string;
    image?: { file: string; version: number; };
    mood?: Mood;
    dead?: true;
}

/** A scene of the story's timeline (D-367); without a title, what happened between scenes; its number, and its place's kind and picture (D-384). */
/** A chapter of the story told as a book, in the master's prose (T-227), telling a few scenes: its number in the book, its title, its markdown. */
export interface BookChapter
{
    number: number;
    title: string;
    text: string;
}

export interface ShownChapter
{
    title?: string;
    number?: number;
    type?: string;
    place?: string;
    kind?: string;
    picture?: { file: string; version: number; };
    date?: string;
    summary?: string;
    open: boolean;
    facts: JournalFact[];
}

/** A fact of the story (VIEW-9), with its game date: who and where as the character knows them, someone, creature and somewhere for those it does not. */
export type JournalFact =
    & { date?: string; }
    & (
        | { kind: "counter"; who: string; field: string; before: string; after: string; stack?: boolean; upkeep?: true; }
        | { kind: "time"; from?: string; to: string; }
        | { kind: "moved"; who: string[]; to?: string; }
        // status: how pages stand now, learned with reveal's status: the Raven, dead.
        | { kind: "learned"; who: string; what: string[]; status?: { who: string; status: string; }[]; }
        | ({ kind: "effect"; who: string; } & SeenEffect)
        | { kind: "effect-ended"; who: string; effect: string; }
        | { kind: "back"; save: string; }
        | { kind: "quest"; status: "open" | "done" | "failed"; quest: string; }
    );

/** Where the campaign starts over from (D-361): the start of play, with the same character, or before session zero, to make one again. */
export type ResetPoint = "start" | "session zero";

/** A setting of the player's, as the Settings section shows it (D-341): what it is, its value or a list's items, and its values with what each means. */
export interface PlayerSetting
{
    name: string;
    about: string;
    value?: string;
    items?: string[];
    /**
     * Its values, each with what it means to the player, and in the setup the words that answer its question, as a little for hints (D-370); for the
     * master's memory, its size in tokens (D-646).
     */
    choices?: { value: string; means?: string; label?: string; tokens?: number; }[];
    /** In the setup, the value the game suggests, never chosen for the player (D-370). */
    suggested?: string;
    /** In the setup, the player's choice in their last campaign on this computer, which is the one suggested (T-134). */
    last?: string;
    /** In the setup, the question its card asks in place of its name, as how well the player knows the game (D-347). */
    question?: string;
    /** In the setup, the game system its question names as {game}, by its name (T-211). */
    game?: string;
    /**
     * What the player should know of it on this computer, as whether pictures can be made here; fix when it says how to have what is missing; the values its
     * {names} take, as a maker's own words; and a line after it.
     */
    note?: { text: string; fix?: true; values?: Record<string, string>; also?: string[]; };
    /** A setting of the player's own words, as the author the master writes like, the longest its text may be (D-395); for a list, each item's (D-563). */
    most?: number;
    /** The parts of a custom difficulty or rigor, each with its level, one of the choices (T-132). */
    entries?: { name: string; value: string; }[];
    /** The extension that adds it, by its name, which its card is named after (DAT-19). */
    from?: string;
}

/** When the character learned something: a game date, or before the story began. */
export type Learned = { date: string; } | { before: true; };

/**
 * What the character knows of someone outside the party (T-505), as their page in Lore shows it: when it came to know them or they joined, their death if the
 * character lived it, what it knows of them (the opening first, without a name, then the sections and the secrets found out), the quests they gave or are in,
 * the scenes they shared, the oldest first, and the things of theirs the party has. Never where they are now, nor what they think of the character.
 */
export interface PersonKnown
{
    since?: Learned;
    joined?: Learned;
    death?: KnownDeath;
    parts: KnownPart[];
    quests: (KnownQuest & { gave: boolean; })[];
    /** seenAs: in that scene they were only seen, the words the player had for them then. */
    scenes: (KnownScene & { seenAs?: string; })[];
    fromThem: { name: string; date?: string; }[];
    /** The ids they had as strangers before a scene gave their name (VIEW-15), for the notes written then. */
    strangers?: string[];
}

/** A part of a page's text as the character reads it: the opening has no name; when it learned it, where the game knows. */
export interface KnownPart
{
    name?: string;
    secret: boolean;
    text: string;
    learned?: Learned;
}

/** A quest the character knows that names a page: its goals done, and when it closed. */
export interface KnownQuest
{
    name: string;
    status: "open" | "done" | "failed";
    goals: { done: number; all: number; };
    closed?: Learned;
}

/** A scene as the Timeline numbers it, with the Story's chapter that tells it once written; open while it lasts. */
export interface KnownScene
{
    number: number;
    title: string;
    type?: string;
    date?: string;
    place?: string;
    summary?: string;
    chapter?: { number: number; title: string; };
    open?: true;
}

/** A death as the character knows it: lived in a scene, with its date and place; or learned later (`told`), with when it learned it and no place. */
export interface KnownDeath
{
    date?: string;
    place?: string;
    told?: true;
}

/**
 * What the character knows and lived of a place (T-505): since when, its parts, the quests about it, the scenes there, `inside` the place within it where one
 * was held, and whom it met there, each with the last such scene. Never who is there now.
 */
export interface PlaceKnown
{
    since?: Learned;
    parts: KnownPart[];
    quests: KnownQuest[];
    scenes: (KnownScene & { inside?: string; })[];
    met: { name: string; scene: number; }[];
}

/**
 * What the character knows of a thing (T-505): since when, its parts and quests, who of the party holds it and since when, and its moves the oldest first,
 * `from` or `to` left out where the character does not know them. Without `held`, nothing says where it is.
 */
export interface ThingKnown
{
    since?: Learned;
    parts: KnownPart[];
    quests: KnownQuest[];
    held?: { by: string; since?: Learned; };
    moves: { date?: string; from?: string; to?: string; }[];
}

/** Someone the character knows only by sight (T-505): an id that never comes from their name, the words seen then, the picture of their rolls, the scenes, a death lived. */
export interface Stranger
{
    id: string;
    words: string;
    picture?: { file: string; version: number; };
    scenes: KnownScene[];
    death?: KnownDeath;
}

/** A page the character knows, as World lists it (VIEW-11): its type, a place's kind and the places that hold it, the opening of its text, its picture. */
export interface KnownEntry
{
    name: string;
    type: string;
    kind?: string;
    within?: string[];
    summary: string;
    picture?: { file: string; version: number; };
    companion?: true;
    /** With more than one player character, those who know it, when not all of them do (VIEW-12). */
    knownBy?: string[];
    /** In the author's list (AUT-6), the adventure's opening page. */
    opening?: true;
}

/** A document the character has or read (VIEW-11): what it is (letter, notice, map…), its text as the character knows it, its picture, and whether it carries it. */
export interface ShownDocument
{
    name: string;
    document: string;
    text: string;
    picture?: { file: string; version: number; };
    carried: boolean;
    /** With more than one player character, the one who carries it, and those who know it when not all of them do (VIEW-12). */
    carrier?: string;
    knownBy?: string[];
}

/** The calendar as the character knows it (VIEW-11): now, today's game day, the months and today's day of them when the story has a calendar, the deadlines and the scenes by day. */
export interface ShownCalendar
{
    now?: string;
    today?: number;
    months?: { name: string; days: number; season?: string; }[];
    date?: { day: number; month: number; season?: string; year?: number; };
    deadlines: { quest: string; main: boolean; date: string; day: number; minutes?: number; }[];
    scenes: { day: number; number: number; title: string; place?: string; }[];
}

/** A day of the game's calendar: the day of its month, the month, its season and its year, when the calendar has them (TIM-8). */
export interface CalendarDay
{
    day: number;
    month: string;
    season?: string;
    year?: number;
}

/** A game system's words in the campaign's language (D-403): its groups by their names, its fields' labels by their ids, other words and texts by their English. */
export interface SystemWords
{
    groups: Record<string, string>;
    fields: Record<string, string>;
    words: Record<string, string>;
    /** A field's name in full where its label is short, as a roll says it: Charisma for CHA, Charisma saving throw for CHA save. */
    names?: Record<string, string>;
    headline?: string;
}

/** A widget of an extension (D-502): which it is, whose, its title, where it stands and where its extension puts it, its icon's path, and what it shows now. */
export interface ShownWidget extends WidgetSpot
{
    /** As campaign.yaml names it: weather.today. */
    id: string;
    extension: string;
    /** The extension's title, as Settings names whose it is. */
    from: string;
    title: string;
    own: WidgetSpot;
    /** Where its chip stands: in the row of the world under the sections, unless its package says the top. */
    where?: "row" | "top";
    icon?: string;
    shows?: WidgetShows;
    /** In place person, what it shows on each of the party, by their name: only those it shows something on (D-514). */
    people?: Record<string, WidgetShows>;
    /** Why it shows nothing, for whoever made it. */
    problem?: string;
    /** Its extension's version, which an error of its page code names (D-510). */
    version?: string;
    /** The address of its extension's page module, when its code runs (D-510): it draws this widget, its card of a roll, or a figure in them. */
    module?: string;
    /** The figures its extension draws, by name, with the room each takes, kept while its module comes; mirror: turned right to left, as it holds no words. */
    figures?: Record<string, FigureSize>;
    /** Its extension's words in the campaign's language, by their English, for its page code's own words; none when it is written in that language. */
    words?: Record<string, string>;
}

/** A package whose code draws in the page (D-510, D-511), as a widget or a module knows it: its name, version, module, figures and words. */
export type PackageCode = Pick<ShownWidget, "extension" | "version" | "module" | "figures" | "words">;

/**
 * The themes the page may wear as /api/theme gives them (D-574, D-639, D-640): the campaign's system, the id of its default theme when it is installed, the
 * themes installed that pass their checks, and the picture of the page's own look, Lantern.
 */
export interface ShownTheme
{
    campaign?: string;
    system?: string;
    default?: string;
    themes?: OfferedTheme[];
    lantern?: { preview: PreviewByMode; };
}

/** The addresses of the pictures of the page dressed by a theme, one for each mode it gives (D-640): the page shows the one of its mode, or the other. */
export interface PreviewByMode
{
    light?: string;
    dark?: string;
}

/** A theme installed on this computer, as the page wears it. */
export interface OfferedTheme
{
    id: string;
    name: string;
    /** Its CSS: faces, and custom properties in the layer theme. */
    css: string;
    /** The lines of the page's icons it draws anew, by name. */
    icons: Record<string, string>;
    /** The address of the sheet of one line that brings its own style sheet into its layer, which changes with what that holds: the page links it last, unless the player shows Settings (D-575). */
    style?: string;
    /** Its variants of colours, the first the one shown until the player chooses (D-601); none when it gives none. */
    variants?: ShownVariant[];
    /** The colours of a sample of it in each mode, shown where it has no preview. */
    sample: Record<"light" | "dark", VariantSample>;
    /** The addresses of pictures of the page in it, by mode, when it gives one (D-640). */
    preview?: PreviewByMode;
}

/** The player's preferences the computer keeps for every device (D-605), by the key the page keeps each by; and those keys, whole or the start of keys ending with a dot. */
export interface SharedPrefs
{
    campaign?: string;
    shared: string[];
    prefs: Record<string, string>;
}

/** A variant of a theme's colours as Settings offers it: its id, which the page's root names, its name as its author wrote it, and a sample's colours in each mode. */
export interface ShownVariant
{
    id: string;
    name: string;
    sample: Record<"light" | "dark", VariantSample>;
}

/** The colours that tell a variant from another at a glance: the page's ground, its text, the accent and the strong colour. */
export interface VariantSample
{
    paper: string;
    ink: string;
    accent: string;
    gold: string;
}

/** A page module of the campaign's system or one of its extensions whose code runs, as /api/modules lists it (D-511). */
export interface ShownModule
{
    package: string;
    kind: "system" | "extension";
    version: string;
    address: string;
    figures: Record<string, FigureSize>;
    /** Its words in the campaign's language, by their English, for its page code's own words; none when it is written in that language. */
    words?: Record<string, string>;
}

/** The room of a figure an extension draws (D-510), in CSS pixels on a wide screen; on a phone it shrinks to the width there is, keeping its shape. */
export interface FigureSize
{
    width: number;
    height: number;
    mirror?: boolean;
}

/** What a system's figure gets when it draws a counter of an item's row: its field, its text, its value and limits, and the fields of the item's page. */
export interface CounterFigureData
{
    field: string;
    text: string;
    value: number;
    max?: number;
    min?: number;
    fields: Record<string, unknown>;
}

/** Where a widget stands: a chip in the top, a card in the table's column, a card in a page, on each of the party, or nowhere; its order among the cards there. */
export interface WidgetSpot
{
    place: "top" | "side" | "page" | "person" | "card" | "off";
    page?: WidgetPage;
    order: number;
}

/** The pages a widget's card may stand in, as src/page.ts declares them (test/dashboard-ask-card.test.ts checks it). */
export type WidgetPage = "scene" | "sheet" | "world" | "journal";

/** What a widget shows: its icon's path, a chip's few words, what it says whole, a note, and a card's parts; words already in the campaign's language. */
export interface WidgetShows
{
    icon?: string;
    chip?: WidgetText;
    /** On someone of the party, dead by the package's rules though not marked so (D-516). */
    dead?: true;
    /** In the card of a question, the colour of its moment, by the page's token (D-517). */
    tint?: "low" | "ally" | "gold" | "muted";
    says?: WidgetText;
    note?: WidgetText;
    parts?: WidgetPart[];
    /** What only its page code draws (D-510), as the pins of a lock: JSON as its hook gave it, never read by the master. */
    data?: unknown;
    /** The figure of its page code that draws the whole inside of its card of a roll (D-510), the page keeping the question and the field for words. */
    body?: string;
    /** Its marks on the map of the open scene's place, to draw on that map only (API 21). */
    map?: WidgetMapShows;
}

/**
 * A widget's marks on the map of a place, by its name (API 21), each with its label for the map's legend, its squares as the map names them, all on the map:
 * a ring on a square, solid unless dashed, good or bad; an area, the squares within its reach of the square around which it is, worked out by the server.
 */
export interface WidgetMapShows
{
    place: string;
    marks?: { square: string; label: WidgetText; line?: "solid" | "dashed"; tone?: Tone; }[];
    areas?: { around: string; label: WidgetText; squares: string[]; }[];
}

/** Words of an extension, or a phrase whose {names} are values the page writes in its language. */
export type WidgetText = string | { text: string; values: Record<string, WidgetValue>; };

/** A number, a word, a number with its unit, a range. */
export type WidgetValue = number | string | { number: number; unit?: string; } | { from: number; to: number; unit?: string; };

/**
 * A count (D-507): its value lit; after them, those held but not sure, those marked, as a die that failed, those the roll asked may light; each already cut to
 * the maximum. As pips, a bar, or steps of a progress; in an ask's card, where it stands on the stage, and whether it is good or bad to have.
 */
export interface WidgetTrack
{
    label: WidgetText;
    value: number;
    max: number;
    look?: "pips" | "bar" | "steps";
    held?: number;
    marked?: number;
    coming?: number;
    stage?: "start" | "center" | "end";
    tone?: Tone;
    /** The figure of its extension's page code that draws it (D-510), as tumblers; its label and value still name it for a screen reader. */
    figure?: string;
    /** The counter of the sheet it counts, which leaves the line under the name while a widget on the party shows it (D-514). */
    field?: string;
}

/** A part of a widget's card, drawn with the page's own parts. */
export type WidgetPart =
    /** With backdrop, its figure fills its card behind the head and parts, which the page writes over it on a veil (API 26). */
    | { lead: WidgetText; icon?: string; value?: WidgetValue; tone?: Tone; figure?: string; backdrop?: true; }
    /** A figure of its extension's page code alone, the card's width and as tall as it draws; says is what a screen reader hears in its place. */
    | { figure: string; says?: WidgetText; }
    | { who: string; does?: WidgetText; }
    | { text: WidgetText; }
    | { credit: WidgetText; href: string; }
    | { facts: WidgetText[]; }
    | { values: { label: WidgetText; value: WidgetValue; }[]; }
    | { track: WidgetTrack; }
    | { rows: { label: WidgetText; value?: WidgetValue; note?: WidgetText; }[]; }
    | { table: { head: WidgetText[]; rows: WidgetValue[][]; }; }
    | { image: { extension: string; file: string; version: number; }; alt: WidgetText; };

/**
 * The avatars of the game master the page may show, as /api/avatar gives them (D-662): the engine's robot first, then those installed on this computer that
 * pass their checks; the campaign, its system and the avatar that system names, for the page to show until the player chooses another in Settings.
 */
export interface ShownAvatars
{
    /** The campaign's id among the player's preferences, which keep the avatar chosen for it; none outside a campaign. */
    campaign?: string;
    /** The name of the game system the campaign plays; none before it has one. */
    system?: string;
    /** The id of the avatar the campaign's system names as its default, when it is installed and passes its checks; else none, and the robot stands. */
    default?: string;
    /** Every avatar the page may show, the robot first, its id robot. */
    avatars: ShownAvatar[];
}

/** An avatar as the page shows it: its id, its name, its version and description, and what the page draws, by its form. */
export type ShownAvatar = {
    /** Its id: robot for the engine's own, else the folder it is installed in, from its name; what the player's choice keeps. */
    id: string;
    /** Its name, as Settings shows it. */
    name: string;
    version?: string;
    /** A line saying what it is, as Settings shows it. */
    description?: string;
} & (LivingShownAvatar | PicturesShownAvatar);

/** A living drawing: its tree and CSS, which the page builds element by element in a shadow root, and its small one. */
export interface LivingShownAvatar
{
    form: "drawing";
    drawing: AvatarDrawing;
    /** Its small one, a drawing without moods or the address of a picture; none when it gives none, and the drawing stands, in its neutral mood, still. */
    small?: AvatarDrawing | { picture: string; };
}

/** A picture for each mood, by their addresses, which the page shows as images: they run nothing. */
export interface PicturesShownAvatar
{
    form: "pictures";
    /** The address of each mood's picture; two moods may share one. */
    moods: Record<Mood, string>;
    /** The address of its small picture; none, and its neutral one stands, scaled. */
    small?: string;
    /** The address of its picture for the master away; none, and its neutral one stands, dimmed. */
    asleep?: string;
}

/**
 * A living drawing as the server sends it: never markup, a tree whose names are all on avatarTags and avatarAttributes, and its own CSS, the text of a
 * sheet the page adopts in the drawing's shadow root alone. Its <style> comes in the layer drawing; each style attribute as a rule keyed by its element's
 * data-avatar-style, outside any layer.
 */
export interface AvatarDrawing
{
    root: AvatarNode;
    css: string;
}

/** An element of a living drawing: its name, its attributes, its marks, and what it holds; an <image>'s href is the address the server serves its picture at. */
export interface AvatarNode
{
    tag: string;
    attributes: Record<string, string>;
    /** What the page moves it by: the group of a mood, mood-<name>, the part that blinks, blink, the part that breathes, breathe. */
    marks?: AvatarMark[];
    children?: (AvatarNode | { text: string; })[];
}

/** A mark of a living drawing's element: the group of a mood, the part that blinks, the part that breathes. */
export type AvatarMark = `mood-${Mood}` | "blink" | "breathe";
