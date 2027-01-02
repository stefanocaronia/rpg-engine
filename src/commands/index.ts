import type { Command } from "../core/registry.ts";
import { advance } from "./advance.ts";
import { ask } from "./ask/ask.ts";
import { book } from "./book.ts";
import { cards } from "./cards/cards.ts";
import { change } from "./change/change.ts";
import { chats } from "./chats.ts";
import { choices } from "./choices.ts";
import { config } from "./config/config.ts";
import { effect } from "./effect.ts";
import { find } from "./find.ts";
import { image } from "./image.ts";
import { importCommand } from "./import/import.ts";
import { inbox } from "./inbox.ts";
import { init } from "./init.ts";
import { install } from "./install.ts";
import { instructions } from "./instructions.ts";
import { mode } from "./mode.ts";
import { mood } from "./mood.ts";
import { move } from "./move/move.ts";
import { packageCommand } from "./package/package.ts";
import { rename } from "./rename.ts";
import { reveal } from "./reveal.ts";
import { roll } from "./roll/roll.ts";
import { rules } from "./rules.ts";
import { save } from "./save.ts";
import { scene } from "./scene/scene.ts";
import { playedOnly } from "./shared/campaign/play-only.ts";
import { gated } from "./shared/packages/stops.ts";
import { show } from "./show.ts";
import { status } from "./status.ts";
import { thoughts } from "./thoughts.ts";
import { trade } from "./trade.ts";
import { translate } from "./translate.ts";
import { route } from "./travel/route.ts";
import { travel } from "./travel/travel.ts";
import { trial } from "./trial/trial.ts";
import { validate } from "./validate.ts";
import { view } from "./view/view.ts";
import { voice } from "./voice/voice.ts";
import { write } from "./write/write.ts";

/** Every command of rpg-engine; those of the game refused while the campaign's packages stop it (D-613), and those that play in a campaign for writing (D-627). */
export const commands: Command<any, any>[] = ([
    init,
    config,
    instructions,
    status,
    mode,
    validate,
    write,
    rename,
    move,
    trade,
    reveal,
    image,
    importCommand,
    inbox,
    show,
    view,
    find,
    chats,
    book,
    rules,
    roll,
    ask,
    choices,
    cards,
    change,
    effect,
    mood,
    voice,
    thoughts,
    advance,
    travel,
    route,
    scene,
    save,
    translate,
    install,
    packageCommand,
    trial,
] as Command<any, any>[]).map((command) => playedOnly(gated(command)));
