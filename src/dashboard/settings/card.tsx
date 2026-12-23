// A card of the Settings section.
import type { ComponentChildren } from "preact";
import { CardHead } from "../parts/card.tsx";

/** A card of settings, always open: its picture and its title, then its rows, a rule between them. */
export function SettingsCard({ name, icon, title, children }: { name: string; icon: string; title: string; children: ComponentChildren; })
{
    const id = `settings-${name}`;
    return (
        <section class="card" aria-labelledby={id}>
            <CardHead icon={icon} title={<h3 id={id}>{title}</h3>} />
            <div class="card-body settings-body">{children}</div>
        </section>
    );
}

/** A name as a part of an element's id, without spaces: "dice sound" is dice-sound. */
export function idOf(name: string): string
{
    return name.toLowerCase().replace(/[^a-z0-9]+/g, "-");
}
