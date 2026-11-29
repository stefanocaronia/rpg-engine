// A clock as a game draws one, wherever the page shows one: a quest's in the Journal, one on the table in the master's words in the chat. A circle in as many
// slices as it has, those filled in gold, and its words: its name and how full it is.
import { t } from "../text.ts";

/** A clock's count, and the name it has for the player when it has one. */
export interface ClockCount
{
    value: number;
    max: number;
    name?: string | undefined;
}

/** A clock in words, its name and how full it is: «Reinforcements: 1 of 4». */
export function clockLabel(clock: ClockCount): string
{
    return `${clock.name ?? t("Clock")}: ${t("{value} of {max}", { value: clock.value, max: clock.max })}`;
}

/** A clock drawn, `size` pixels across: hidden from a screen reader where its words say it, else an image named by them. */
export function ClockFace({ clock, size = 34, hidden = false }: { clock: ClockCount; size?: number; hidden?: boolean; })
{
    const slices = Math.max(1, Math.min(clock.max, 24));
    const filled = Math.max(0, Math.min(clock.value, slices));
    const radius = size / 2 - 1.5;
    const centre = size / 2;

    const point = (index: number): string => {
        const angle = (index / slices) * 2 * Math.PI - Math.PI / 2;
        return `${centre + radius * Math.cos(angle)} ${centre + radius * Math.sin(angle)}`;
    };

    return (
        <svg class="clock-face" width={size} height={size} viewBox={`0 0 ${size} ${size}`} {...(hidden ? { "aria-hidden": "true" } : { role: "img", "aria-label": clockLabel(clock) })}>
            {Array.from({ length: slices }, (_, index) => (
                <path
                    key={index}
                    class={index < filled ? "clock-slice filled" : "clock-slice"}
                    d={slices === 1
                        ? `M ${centre} ${centre - radius} A ${radius} ${radius} 0 1 1 ${centre - 0.01} ${centre - radius} Z`
                        : `M ${centre} ${centre} L ${point(index)} A ${radius} ${radius} 0 0 1 ${point(index + 1)} Z`}
                />
            ))}
        </svg>
    );
}
