import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { splashCommand } from "../src/desktop/index.ts";

const picture = (name: string): string => readFileSync(new URL(`../src/dashboard/assets/${name}`, import.meta.url), "utf8");
const pictures = { robot: picture("master.svg"), die: picture("loading-die.svg") };

describe("the splash of rpg open on Windows", () => {
    const command = splashCommand(pictures, "C:\\Windows", 42);
    const input = command?.input ?? "";

    it("is drawn by the system's own PowerShell, its script on the input in one block of plain ASCII, the process it ends with in the environment", () => {
        expect(command).toMatchObject({ file: "C:\\Windows\\System32\\WindowsPowerShell\\v1.0\\powershell.exe", env: { RPG_SPLASH_OWNER: "42" } });
        expect(command?.args.at(-1)).toBe("-");
        expect(input).toMatch(/^& \{\n[\s\S]*\n\}\n\n$/);
        expect(input).not.toMatch(/[^\n\x20-\x7e]/);
        // No blank line inside the block, where PowerShell would run what came so far.
        expect(input.slice(0, -2)).not.toContain("\n\n");
    });

    it("draws the robot of the loading screen in its neutral mood alone, without the die it holds, and the turning die frame by frame", () => {
        const drawn = [...input.matchAll(/'(<DrawingGroup .*?<\/DrawingGroup>)'/g)].map((found) => found[1]);
        expect(drawn).toHaveLength(26);
        const [robot, blinking, ...frames] = drawn;
        // Two of the antenna, two ears, the head and its display, two eyes and a mouth, the screen's two parts.
        expect(robot.match(/<GeometryDrawing Brush="#/g)).toHaveLength(11);
        expect(robot).toContain('<EllipseGeometry Center="224,208" RadiusX="16" RadiusY="16"/>');
        expect(robot).not.toContain("M256 313");
        // Shut for a blink, the eyes alone change.
        expect(blinking).toBe(robot.replaceAll('RadiusX="16" RadiusY="16"', 'RadiusX="16" RadiusY="1.6"'));
        expect(blinking).not.toBe(robot);
        expect(new Set(frames).size).toBe(24);
        frames.forEach((frame) => expect(frame).toMatch(/Geometry="M-?[\d.]+,-?[\d.]+L-?[\d.]+,-?[\d.]+ -?[\d.]+,-?[\d.]+Z"/));
    });

    it("is none where its pictures do not read, and never lets one write into the script", () => {
        expect(splashCommand({ robot: "", die: pictures.die }, "C:\\Windows", 1)).toBeUndefined();
        expect(splashCommand({ robot: pictures.robot, die: "<svg/>" }, "C:\\Windows", 1)).toBeUndefined();
        const sly = splashCommand({ robot: `<svg><path fill="#FFFFFF" d="M0 0'; calc; '"/><rect fill="#123456" x="1'" y="2" width="3" height="4"/></svg>`, die: pictures.die }, "C:\\Windows", 1);
        expect(sly?.input).not.toContain("calc");
        expect(sly?.input).toContain('Rect="0,2,3,4"');
    });
});
