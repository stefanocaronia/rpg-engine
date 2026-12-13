// The chat's commands offered as the player types a slash (T-421): a list over the field, each command with what follows it and what it does, the one
// Enter or Tab takes lit. The field keeps the focus and says which is lit, as a list that completes a field does.
import type { ChatCommand } from "./list.ts";

/** The id of the menu's list, which the field names as what it controls, and of each command in it. */
export const commandMenuId = "chat-commands";

export function commandOptionId(command: ChatCommand): string
{
    return `${commandMenuId}-${command.name}`;
}

export function CommandMenu({ commands, lit, onPick }: { commands: ChatCommand[]; lit: number; onPick(command: ChatCommand): void; })
{
    return (
        <ul id={commandMenuId} class="chat-commands" role="listbox">
            {commands.map((command, index) => (
                <li
                    key={command.name}
                    id={commandOptionId(command)}
                    class="chat-command"
                    role="option"
                    aria-selected={index === lit}
                    // The field keeps the focus: a click takes the command, as Enter does.
                    onMouseDown={(event) => {
                        event.preventDefault();
                        onPick(command);
                    }}
                >
                    <span class="chat-command-name" dir="ltr">
                        /{command.name}
                        {command.words !== undefined && <span class="chat-command-words">{command.words()}</span>}
                    </span>
                    <span class="chat-command-about">{command.about()}</span>
                </li>
            ))}
        </ul>
    );
}
