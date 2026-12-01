// The project's site (test/site/build.ts): every page there, and no link that leads nowhere, to a file or to a heading.
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { buildSite, headingSlug, sitePages } from "./site/build.ts";
import { makeTempFolder, removeFolder } from "./support.ts";

const folder = makeTempFolder();

afterAll(() => removeFolder(folder));

describe("the site", () => {
    it("has every page, and no link that leads nowhere", () => {
        expect(buildSite(folder)).toEqual([]);

        for (const page of sitePages) {
            const text = readFileSync(join(folder, page.to), "utf8");
            expect(text).toMatch(new RegExp(`^---\\ntitle: ${JSON.stringify(page.title).replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\n`));

            // A link between the site's pages names a page of the site.
            for (const link of text.matchAll(/\]\(([^)\s#:]+\.html)(?:#[^)]*)?\)/g)) {
                const target = posix.join(posix.dirname(page.to), link[1]).replace(/\.html$/, ".md");
                expect(existsSync(join(folder, target)), `${page.to} links ${link[1]}`).toBe(true);
            }
        }

        expect(existsSync(join(folder, "_config.yml"))).toBe(true);
        expect(readFileSync(join(folder, "_includes", "components", "aux_nav.html"), "utf8")).toContain('id="rpg-theme"');
        expect(readFileSync(join(folder, "_includes", "head_custom.html"), "utf8")).toContain("rpgToggleTheme");
        expect(existsSync(join(folder, "logo.png"))).toBe(true);
        expect(existsSync(join(dirname(join(folder, "index.md")), "screenshots"))).toBe(true);
    });

    it("names a heading as GitHub does", () => {
        expect(headingSlug("2.4 Connect your AI")).toBe("24-connect-your-ai");
        expect(headingSlug("Code in the dashboard's page")).toBe("code-in-the-dashboards-page");
        expect(headingSlug("`system.yaml`, the file")).toBe("systemyaml-the-file");
    });
});
