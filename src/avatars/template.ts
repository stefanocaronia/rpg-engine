// A new avatar's files, made from the engine's robot so that it passes every check from its first line: a living drawing, the robot's own drawings; or a
// picture for each mood, the robot's mood groups each drawn alone. With avatar.yaml and a README for its author and their AI.
import { join } from "node:path";
import { stringify } from "yaml";
import { moods } from "../core/mood.ts";
import { files } from "../core/store.ts";
import { avatarFileName } from "./avatar.ts";
import { robotFolder } from "./installed.ts";

/** How a new avatar is drawn: one living drawing, or a picture for each mood. */
export type AvatarForm = "drawing" | "pictures";

/** The files of a new avatar by this name, in this form, for this rpg-engine's version, each with its path from the avatar's folder. */
export function avatarTemplate(name: string, form: AvatarForm, engineVersion: string): [string, string][]
{
    const engine = engineVersion.split(".").slice(0, 2).join(".");
    const drawing = robotText("avatar.svg");
    // Among pictures the small one is a picture too: without the <style> that reads the page's colours, its fills colour it.
    const small: [string, string] = ["small.svg", form === "drawing" ? robotText("small.svg") : withoutStyle(robotText("small.svg"))];
    const drawn: [string, string][] = form === "drawing" ? [["avatar.svg", drawing], small] : [...moods.map((mood): [string, string] => [`moods/${mood}.svg`, moodPicture(drawing, mood)]), small];
    return [[avatarFileName, avatarYaml(name, form, engine)], ...drawn, ["README.md", readme(name, form)]];
}

function robotText(file: string): string
{
    const text = files().text(join(robotFolder, file));

    if (text === undefined) {
        throw new Error(`The engine's robot avatar has no ${file} in ${robotFolder}: install rpg-engine again.`);
    }

    return text;
}

/** The robot drawn in one mood alone: the other moods' groups taken out, that one shown; a picture, which the page shows as an image. */
function moodPicture(drawing: string, mood: string): string
{
    const others = moods.filter((other) => other !== mood).map((other) => new RegExp(`\\n *<g class="robot-mood robot-mood-${other} mood-${other}"[^>]*>[\\s\\S]*?\\n *</g>`));
    // A picture cannot read the page's colours nor be moved by its marks: the drawing's own <style> goes, and its fills colour it.
    const alone = others.reduce((text, pattern) => text.replace(pattern, ""), withoutStyle(drawing));
    return alone.replace(`<g class="robot-mood robot-mood-${mood} mood-${mood}" display="none">`, `<g class="robot-mood robot-mood-${mood} mood-${mood}">`);
}

/** A drawing without its own style sheet, as a picture is. */
function withoutStyle(drawing: string): string
{
    return drawing.replace(/\n *<style>[\s\S]*?<\/style>/, "");
}

/** avatar.yaml: its name, version and engine, a line saying what it is, and its drawing or its moods' pictures. */
function avatarYaml(name: string, form: AvatarForm, engine: string): string
{
    const head = `# An avatar of RPG Engine's game master: how the master looks on the dashboard, in each of its 13 moods.
# Each file it names is one of this folder, written from it as on disk, capitals too, and weighs at most 1000 KB.
${stringify({ name }).trim()}
version: 0.1.0
engine: "${engine}"               # the lowest rpg-engine that reads this avatar, in quotes
# description: An old wizard with a long beard   # one line on who this master is: Settings and the Packages page show it
`;

    if (form === "drawing") {
        return `${head}
# One SVG the page animates: a group for each mood, marked by an id or a class mood-<name>; blink marks what shuts for a blink
# (the eyes), breathe what rises and falls slowly. Its own <style> may read the page's colours, as var(--robot-body).
drawing: avatar.svg
small: small.svg                 # the avatar at 20 to 32 pixels, a head alone; living too when it is an SVG
`;
    }

    return `${head}
# A picture for each mood: svg, png or webp, square, a png or webp at least 256 pixels a side (512 is good). Two moods may name the same file.
moods:
${moods.map((mood) => `  ${mood}: moods/${mood}.svg`).join("\n")}
small: small.svg                 # the avatar at 20 to 32 pixels, a head alone
# asleep: moods/asleep.png       # the master away; else the neutral picture, dimmed
`;
}

/** The README of a new avatar: what it is, how its author sees it, how it is shared. */
function readme(name: string, form: AvatarForm): string
{
    const what = form === "drawing"
        ? "A living drawing: `avatar.svg`, with a group for each mood marked `mood-<name>`, `blink` on what shuts for a blink and `breathe` on what rises and falls."
        : "A picture for each mood, in `moods/`, as `avatar.yaml` names them; swap each for your own, svg, png or webp, square.";
    return `# ${name}

An avatar of RPG Engine's game master: how the master looks on the dashboard, in each of its 13 moods. ${what}

It starts as the engine's robot: draw over it.

## See it

Choose it in the Settings of the dashboard of any campaign on this computer, under Avatar. \`rpg package new\` linked it already: it is read from this
folder, and the dashboard shows each change you save. While it fails a check it is not offered, and \`rpg package list\` says why and what to do.

After moving or cloning this folder, link it again:

\`\`\`
rpg package install <this folder> --link
\`\`\`

## Share it

Put this folder in a GitHub repository with the topic \`rpg-engine-avatar\`: the dashboard's Packages page finds it there. Add a licence for the drawing.
`;
}
