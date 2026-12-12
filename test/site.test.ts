// The project's site (test/site/build.ts): every page there, and no link that leads nowhere, to a file or to a heading.
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";
import { afterAll, describe, expect, it } from "vitest";
import { placeServerAddress } from "../src/campaign/servers.ts";
import { clientDocumentAddress } from "../src/helpers/elevenlabs/client.ts";
import { buildSite, headingSlug, siteAddress, sitePages } from "./site/build.ts";
import { makeTempFolder, removeFolder } from "./support.ts";

const folder = makeTempFolder();
const docWords = 2500;
const lineWords = 120;

afterAll(() => removeFolder(folder));

describe("the site", () => {
    it("publishes RPG Engine's OAuth client document at its own address, which is its id (D-645)", () => {
        buildSite(folder);
        const document = JSON.parse(readFileSync(join(folder, "oauth", "client.json"), "utf8")) as Record<string, unknown>;
        expect(clientDocumentAddress).toBe(`${siteAddress}oauth/client.json`);
        expect(document).toMatchObject({ client_id: clientDocumentAddress, token_endpoint_auth_method: "none", redirect_uris: ["http://127.0.0.1:47395/elevenlabs/callback"] });
    });

    it("publishes the geocoder the engine asks by default at the address the engine reads (CIT-13)", () => {
        buildSite(folder);
        const document = JSON.parse(readFileSync(join(folder, "place-server.json"), "utf8")) as Record<string, unknown>;
        expect(placeServerAddress).toBe(`${siteAddress}place-server.json`);
        expect(document).toEqual({ server: "https://nominatim.openstreetmap.org/search" });
    });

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

    it("has every public doc as a page", () => {
        const docs = readdirSync("docs", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".md")).map((file) => posix.join("docs", file.replaceAll("\\", "/")));
        const pages = new Set(sitePages.map((page) => page.from));

        for (const doc of ["README.md", "src/dashboard/guide/en.md", ...docs]) {
            expect(pages.has(doc), `${doc} is not on the site: add it to sitePages in test/site/build.ts`).toBe(true);
        }
    });

    // Every agent reads these docs before working: a map by points, never a wall of text (AGENTS.md).
    it("keeps every doc short, and every line of it", () => {
        const docs = readdirSync("docs", { recursive: true, encoding: "utf8" }).filter((file) => file.endsWith(".md") && file !== "commands.md");

        for (const doc of docs) {
            const lines = readFileSync(join("docs", doc), "utf8").split("\n");
            const words = (line: string) => line.split(/\s+/).filter((word) => /[\p{L}\p{N}]/u.test(word)).length;
            const total = lines.reduce((sum, line) => sum + words(line), 0);
            const longest = Math.max(...lines.map(words));
            expect(total, `docs/${doc} has ${total} words: trim it under ${docWords}, never raise the cap`).toBeLessThanOrEqual(docWords);
            expect(longest, `docs/${doc} has a line of ${longest} words: split it into points under ${lineWords}`).toBeLessThanOrEqual(lineWords);
        }
    });

    it("has the README link a page of the site on the site, not on GitHub", () => {
        const readme = readFileSync("README.md", "utf8");

        for (const page of sitePages.filter((one) => one.from !== undefined)) {
            const onSite = `${siteAddress}${page.to.replace(/index\.md$/, "").replace(/\.md$/, ".html")}`;
            const onGitHub = new RegExp(`/blob/main/${(page.from ?? "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}[)#]`);
            expect(readme, `README.md links ${page.from} on GitHub: link ${onSite}`).not.toMatch(onGitHub);
        }
    });

    it("names a heading as GitHub does", () => {
        expect(headingSlug("2.4 Connect your AI")).toBe("24-connect-your-ai");
        expect(headingSlug("Code in the dashboard's page")).toBe("code-in-the-dashboards-page");
        expect(headingSlug("`system.yaml`, the file")).toBe("systemyaml-the-file");
    });
});
