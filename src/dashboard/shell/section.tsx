// The section the address names, in the page's main part.
import { PlayerActsContext } from "../acts/names.tsx";
import { sectionAddress } from "../address.ts";
import { AdventureView } from "../adventure/adventure.tsx";
import type { TrialView } from "../adventure/trial-line.tsx";
import type { WaysToMaster } from "../chat/ask-master.ts";
import type { ChatGame } from "../chat/log.tsx";
import type { MasterShown } from "../data.ts";
import { DecksView } from "../decks/decks.tsx";
import type { Game } from "../game/game.ts";
import { Help } from "../help/help.tsx";
import { JournalView } from "../journal/journal.tsx";
import { PackagesPage } from "../packages/packages.tsx";
import { PackagePage } from "../packages/page.tsx";
import type { PackageUpdates } from "../packages/updates.ts";
import { choicesOf, ChoicesPage, choicesWho } from "../play/choices.tsx";
import { SceneView } from "../play/scene.tsx";
import { SavesView } from "../settings/saves.tsx";
import { SettingsView } from "../settings/settings.tsx";
import { MemberSheet } from "../sheet/sheet.tsx";
import type { FreeRoll } from "../sheet/values.tsx";
import { WorldView } from "../world/world.tsx";
import type { Layout } from "./layout.ts";
import { About } from "./pages.tsx";
import { productName } from "./product.ts";

/** What the sections show besides the game: the chat's own, the updates of the packages, and what throws a number of a sheet for fun (D-280). */
export interface SectionsAround
{
    game: Game;
    layout: Layout;
    master: MasterShown | undefined;
    /** Whether a table keeps the chat. */
    table: boolean;
    ways: WaysToMaster;
    chatGame: ChatGame;
    trial: TrialView;
    updates: PackageUpdates;
    onRoll: FreeRoll;
    /** The player's own words answer the master's question where it is asked: no chat of the page takes them. */
    ownWords: boolean;
}

/** The sections the page keeps while packages stop the game too (D-613): those that say what the page is, or mend it. */
export function OpenSection({ game, master, table, updates }: SectionsAround)
{
    const { shown, cast, address } = game;

    switch (address.section) {
        case "about":
            return <About product={productName} system={shown.system} />;
        case "help":
            return <Help />;
        case "settings":
            return <SettingsView version={shown.version} tab={address.tab} several={cast.many} master={master} />;
        case "packages":
            return (
                <PackagesPage
                    version={shown.version}
                    tab={address.tab}
                    item={address.name}
                    layers={shown.layers}
                    sceneOpen={shown.openScene !== undefined}
                    table={table}
                    onChanged={() => void game.read()}
                    onUpdates={updates.onCount}
                />
            );
        default:
            return null;
    }
}

/** The sections of the game, and of an adventure while it is written. */
export function GameSection({ game, layout, ways, chatGame, trial, onRoll, ownWords }: SectionsAround)
{
    const { shown, cast, address } = game;

    switch (address.section) {
        case "scene":
            return (
                <SceneView
                    place={shown.place}
                    split={shown.split}
                    onLook={game.look}
                    scene={shown.openScene}
                    actor={cast.actor}
                    foreground={shown.foreground}
                    several={cast.several}
                    party={shown.party}
                    version={shown.version}
                    turnsBeside={layout.table === "column"}
                    {...(layout.phone ? { turnsWay: sectionAddress("table") } : {})}
                    onShowCard={game.hand}
                    own={{ sheet: shown.chosen === cast.actor?.name ? shown.sheet : [], cards: shown.cards, version: shown.version, onRoll }}
                />
            );
        case "adventure":
            return shown.writing === true ? <AdventureView version={shown.version} chapter={address.tab} entry={address.name} ask={ways.askCoauthor} trial={trial} /> : null;
        case "world":
            return <WorldView version={shown.version} lead={cast.lead} players={cast.many ? cast.players : undefined} tab={address.tab} item={address.name} />;
        case "decks":
            return <DecksView version={shown.version} deck={address.tab} asked={shown.asked} live={game.live} phone={layout.phone} who={cast.asker?.name} ownWords={ownWords} onAnswered={() => void game.read()} />;
        case "saves":
            return <SavesView version={shown.version} campaign={shown.campaign} several={cast.many} />;
        case "pkg":
            return <PackagePage name={address.tab} page={address.name} who={address.who} modulesRead={game.packages.modulesRead} />;

        case "choices": {
            const who = choicesWho(address.tab, shown.choices, shown.party);
            return (
                <ChoicesPage
                    who={who}
                    open={address.name}
                    choices={shown.choices}
                    member={shown.party.find((one) => one.name === who)}
                    version={shown.version}
                    flying={game.rolls.flying}
                    onChanged={game.setChoices}
                />
            );
        }

        case "journal":
            return <JournalView version={shown.version} campaign={shown.campaign} tab={address.tab} item={address.name} game={chatGame} />;
        case "party":
            return <PartySheet game={game} onRoll={onRoll} />;
        default:
            return null;
    }
}

/** The sheet of whom the address names. A companion's things are not the player's to act with: only the player character's sheet has its verbs (D-495). */
function PartySheet({ game: { shown, cast: { member }, acts: { playerActs } }, onRoll }: { game: Game; onRoll: FreeRoll; })
{
    return member === undefined ? null : (
        <PlayerActsContext.Provider value={member.role === "pc" || playerActs === undefined ? playerActs : { ...playerActs, actions: {} }}>
            <MemberSheet
                key={member.name}
                member={member}
                headline={shown.headline}
                headlineParts={shown.headlineParts}
                layered={shown.layered === true}
                sheet={shown.sheet}
                cards={shown.cards}
                text={shown.text}
                knownBy={shown.knownBy}
                story={shown.story}
                version={shown.version}
                onRoll={onRoll}
                scene={shown.openScene}
                choices={choicesOf(shown.choices, member.name)}
            />
        </PlayerActsContext.Provider>
    );
}
