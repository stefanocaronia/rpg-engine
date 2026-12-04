// The page's loading screen (T-409): the master's die of the chat, spinning, written into the served page with the robot, so that it shows before the page's code.
import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { loadingHtml } from "../src/server/page/index.ts";
import { loadingDie, loadingDiePath } from "./demo/loading-die.ts";
import { pageFolder } from "./i18n/phrases.ts";
import { makeTempFolder } from "./support.ts";

describe("the loading screen", () => {
    it("spins the chat's own die: its picture is what the die's code draws", () => {
        // When the die changes: node --experimental-strip-types test/demo/loading-die.ts
        expect(readFileSync(loadingDiePath, "utf8")).toBe(loadingDie());
    });

    it("shows the robot with the die on its screen, hidden from a screen reader, and nothing where the pictures are missing", () => {
        const screen = loadingHtml(pageFolder);
        expect(screen).toMatch(/^<div id="loading" class="loading" aria-hidden="true"><div class="loading-art">/);
        expect(screen).toContain('<svg class="robot"');
        expect(screen).toContain('<div class="loading-die">');
        expect(screen).toContain('class="loading-frames"');
        expect(screen).not.toMatch(/<title>|<p[ >]|<script/);
        expect(loadingHtml(makeTempFolder())).toBe("");
    });
});
