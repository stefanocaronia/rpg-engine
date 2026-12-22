import { describe, expect, it } from "vitest";
import { type PackageCame, packageOrigin } from "../src/packages/index.ts";

describe("whose a package is, as the Packages page says it", () => {
    const cases: [string, PackageCame, ReturnType<typeof packageOrigin>][] = [
        ["a system the engine ships", { by: "engine" }, { from: "engine" }],
        ["npm's in our scope", { by: "npm", name: "@rpgengine/weather", linked: false, author: "Ada" }, { from: "engine", author: "Ada" }],
        ["npm's by someone else", { by: "npm", name: "@ada/tides", linked: false, author: { name: "Ada" } }, { from: "community", author: "Ada" }],
        ["npm's with no author", { by: "npm", name: "tides", linked: false }, { from: "community" }],
        ["a scope that only begins as ours", { by: "npm", name: "@rpgengine-pro/tides", linked: false }, { from: "community" }],
        ["one in our scope, from a folder or a .tgz", { by: "npm", name: "@rpgengine/system-mine", linked: true }, { from: "local" }],
        ["data from a repository of the engine's owner", { by: "data", source: "https://github.com/StefanoCaronia/rpg-engine-theme-crypt/" }, { from: "engine", author: "StefanoCaronia" }],
        ["data from another's repository", { by: "data", source: "https://github.com/ada/wizard" }, { from: "community", author: "ada" }],
        ["data from a branch of it, with the author it names", { by: "data", source: "https://github.com/ada/wizard/tree/v2", author: "Ada Rossi" }, { from: "community", author: "Ada Rossi" }],
        ["one commit of our repository, which may be a fork's", { by: "data", source: "https://github.com/stefanocaronia/rpg-engine-theme-crypt/tree/0123abc" }, { from: "community", author: "stefanocaronia" }],
        ["a file another put in our repository's issues", { by: "data", source: "https://github.com/stefanocaronia/rpg-engine/files/1/theme.zip" }, { from: "community" }],
        ["a site that only looks like GitHub", { by: "data", source: "https://github.com.example.org/stefanocaronia/crypt" }, { from: "community" }],
        ["data from a link of the web", { by: "data", source: "https://example.org/crypt.zip" }, { from: "community" }],
        ["data whose source was not kept", { by: "data", source: undefined }, { from: "community" }],
        ["data from a folder of Windows", { by: "data", source: "C:\\themes\\crypt" }, { from: "local" }],
        ["data from a .zip elsewhere", { by: "data", source: "/home/ada/crypt.zip" }, { from: "local" }],
        ["a .zip given on the page, by its name", { by: "data", source: "crypt.zip" }, { from: "local" }],
        ["a folder that reads as a repository's short name", { by: "data", source: "stefanocaronia/crypt" }, { from: "local" }],
    ];

    it.each(cases)("%s", (_what, came, origin) => expect(packageOrigin(came)).toEqual(origin));

    it("keeps an author's name alone, without the email and the site of a package.json", () => {
        const authorOf = (author: unknown): string | undefined => packageOrigin({ by: "npm", name: "tides", linked: false, author }).author;
        expect(authorOf("Ada Rossi <ada@example.org> (https://example.org)")).toBe("Ada Rossi");
        expect(authorOf("<ada@example.org>")).toBeUndefined();
        expect(authorOf({ email: "ada@example.org" })).toBeUndefined();
        expect(authorOf(7)).toBeUndefined();
        // Nothing that turns or hides the words the page writes after it, nor a name as long as a sentence.
        expect(authorOf("Ada\u202E\n\nRossi")).toBe("Ada Rossi");
        expect(authorOf("Ada ".repeat(100))).toHaveLength(60);
    });
});
