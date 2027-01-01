// The store of a call (D-137, D-194): each file read once and kept frozen, what a call writes kept, and the store of the running command reached with files().
import { appendFileSync, existsSync, mkdirSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Refusal } from "../src/core/refusal.ts";
import { allOrNothing, files, FileStore, isInside, withFiles, withOwnFiles } from "../src/core/store.ts";
import { makeTempFolder, removeFolder } from "./support.ts";

let folder: string;

beforeEach(() => {
    folder = makeTempFolder();
});

afterEach(() => removeFolder(folder));

describe("the files of the installed game systems (D-194)", () => {
    it("keeps them from one call to the next while they do not change, and reads again one that changed or is too new to trust", async () => {
        const path = join(folder, "Wolf.md");
        const old = (Date.now() - 60_000) / 1000;
        writeFileSync(path, "uno");
        utimesSync(path, old, old);
        // Put there well before it is read: the disk's clock and the process's may differ by a moment.
        await new Promise((done) => setTimeout(done, 50));
        let parsed = 0;
        const read = (store: FileStore): unknown => store.read(path, "test", (text) => (parsed++, text));
        expect(read(new FileStore([folder]))).toBe("uno");
        expect(read(new FileStore([folder]))).toBe("uno");
        expect(parsed).toBe(1);
        // Rewritten with the same size: its time of change says it.
        writeFileSync(path, "due");
        expect(read(new FileStore([folder]))).toBe("due");
        // Rewritten again at once: too close to its reading to trust, so read again.
        writeFileSync(path, "tre");
        expect(read(new FileStore([folder]))).toBe("tre");
        // A store without the systems' folders reads the disk, as before.
        expect(new FileStore().text(path)).toBe("tre");
    });

    it("reads again one put back as it was, whose copy keeps its old date, and all of a folder another program wrote in (T-683)", async () => {
        const path = join(folder, "system.yaml");
        const old = (Date.now() - 60_000) / 1000;

        const put = (text: string): void => {
            writeFileSync(path, text);
            utimesSync(path, old, old);
        };

        put("broken");
        expect(new FileStore([folder]).text(path)).toBe("broken");
        await new Promise((done) => setTimeout(done, 50));
        rmSync(path);
        put("mended");
        expect(new FileStore([folder]).text(path)).toBe("mended");
        // npm's own install, which the engine waits for: forgotten whatever its files' dates say.
        await new Promise((done) => setTimeout(done, 50));
        const store = new FileStore([folder]);
        store.text(path);
        store.refresh(folder);
        let parsed = 0;
        store.read(path, "test", (text) => (parsed++, text));
        new FileStore([folder]).read(path, "test", (text) => (parsed++, text));
        expect(parsed).toBe(1);
    });
});

describe("the store of a call", () => {
    it("reads a file once, and keeps what it reads as frozen, by kind of reading", () => {
        const path = join(folder, "a.md");
        writeFileSync(path, "uno");
        const store = new FileStore();
        let parsed = 0;
        const read = (): { text: string; } | undefined => store.read(path, "test", (text) => (parsed++, { text }));
        expect(read()).toEqual({ text: "uno" });
        writeFileSync(path, "due");
        expect(store.text(path)).toBe("uno");
        expect(read()).toEqual({ text: "uno" });
        expect(parsed).toBe(1);
        expect(Object.isFrozen(read())).toBe(true);
        expect(store.read(path, "other", (text) => text.length)).toBe(3);
        expect(new FileStore().text(path)).toBe("due");
    });

    it("gives its files as they are now for later: what changes after shows in neither their texts, their folders nor what was built from them (T-644)", () => {
        const path = join(folder, "a.md");
        writeFileSync(path, "uno");
        const store = new FileStore();
        const names = (from: FileStore): number => from.files(folder, () => true).length;
        const built = (from: FileStore): string => from.remember("built", (changed) => changed === path, () => `${from.text(path)}!`);
        expect([store.text(path), names(store), built(store)]).toEqual(["uno", 1, "uno!"]);
        const before = store.asNow();
        store.write(path, "due");
        store.write(join(folder, "b.md"), "nuovo");
        expect([store.text(path), names(store), built(store)]).toEqual(["due", 2, "due!"]);
        expect([before.text(path), names(before), built(before)]).toEqual(["uno", 1, "uno!"]);
    });

    it("says a file is missing, and fails a reading that failed again the same way", () => {
        const store = new FileStore();
        expect(store.text(join(folder, "nessuno.md"))).toBeUndefined();
        expect(store.exists(join(folder, "nessuno.md"))).toBe(false);
        expect(store.read(join(folder, "nessuno.md"), "test", (text) => text.length)).toBeUndefined();
        writeFileSync(join(folder, "rotto.md"), "x");
        let tries = 0;
        const broken = (): unknown =>
            store.read(join(folder, "rotto.md"), "test", () => {
                tries++;
                throw new Error("not valid");
            });
        expect(broken).toThrow("not valid");
        expect(broken).toThrow("not valid");
        expect(tries).toBe(1);
    });

    it("keeps what it writes, appends and removes, in the listings too", () => {
        mkdirSync(join(folder, "world", "places"), { recursive: true });
        writeFileSync(join(folder, "world", "places", "Mulino.md"), "mulino");
        const store = new FileStore();
        const pages = (): string[] => store.files(join(folder, "world"), (name) => name.endsWith(".md")).map((path) => path.slice(folder.length + 1).replaceAll("\\", "/"));
        expect(pages()).toEqual(["world/places/Mulino.md"]);
        store.write(join(folder, "world", "characters", "Ennio.md"), "ennio");
        expect(readFileSync(join(folder, "world", "characters", "Ennio.md"), "utf8")).toBe("ennio");
        expect(store.text(join(folder, "world", "characters", "Ennio.md"))).toBe("ennio");
        expect(pages().sort()).toEqual(["world/characters/Ennio.md", "world/places/Mulino.md"]);
        store.remove(join(folder, "world", "places", "Mulino.md"));
        expect(pages()).toEqual(["world/characters/Ennio.md"]);
        expect(store.exists(join(folder, "world", "places", "Mulino.md"))).toBe(false);
        expect(existsSync(join(folder, "world", "places", "Mulino.md"))).toBe(false);
        store.append(join(folder, "world", "places", "Note.md"), "nota\n");
        expect(pages().sort()).toEqual(["world/characters/Ennio.md", "world/places/Note.md"]);
        expect(store.text(join(folder, "log.jsonl"))).toBeUndefined();
        store.append(join(folder, "log.jsonl"), "a\n");
        store.append(join(folder, "log.jsonl"), "b\n");
        expect(store.text(join(folder, "log.jsonl"))).toBe("a\nb\n");
    });

    it("holds what a piece of work writes until it is done, reading it meanwhile, and leaves every file as it was when it throws", () => {
        const [page, made, log] = ["Ennio.md", "new/Lena.md", "log.jsonl"].map((name) => join(folder, name));
        writeFileSync(page, "uno");
        writeFileSync(log, "a\n");
        const store = new FileStore();
        const listed = (): number => store.files(folder, () => true).length;
        const onDisk = (): (string | undefined)[] => [page, made, log].map((path) => new FileStore().text(path));
        expect(listed()).toBe(2);

        const work = (): number => {
            store.append(log, "b\n");
            store.write(page, "due");
            store.write(page, "tre");
            store.write(made, "lena");
            store.append(log, "c\n");
            expect([page, made, log].map((path) => store.text(path))).toEqual(["tre", "lena", "a\nb\nc\n"]);
            expect(onDisk()).toEqual(["uno", undefined, "a\n"]);
            return listed();
        };

        expect(() =>
            store.allOrNothing(() => {
                work();
                throw new Error("stopped");
            })
        ).toThrow("stopped");
        expect(onDisk()).toEqual(["uno", undefined, "a\n"]);
        expect([page, made, log].map((path) => store.text(path))).toEqual(["uno", undefined, "a\n"]);
        expect(listed()).toBe(2);
        expect(store.allOrNothing(work)).toBe(3);
        expect(onDisk()).toEqual(["tre", "lena", "a\nb\nc\n"]);
        expect(store.text(log)).toBe("a\nb\nc\n");
    });

    it("puts back the files already written, the new ones too, when a later one cannot be", () => {
        const [page, made, log] = ["Ennio.md", "Lena.md", "log.jsonl"].map((name) => join(folder, name));
        writeFileSync(page, "uno");
        const store = new FileStore();
        expect(() =>
            store.allOrNothing(() => {
                store.append(log, "a\n");
                store.write(page, "due");
                store.write(made, "lena");
                // A folder in the place of the log: nothing can be added to it.
                mkdirSync(log);
            })
        ).toThrow(/EISDIR|EPERM|EACCES/);
        expect(readFileSync(page, "utf8")).toBe("uno");
        expect(store.text(page)).toBe("uno");
        expect(existsSync(made)).toBe(false);
    });

    it("says that nothing changed of a work that had begun to write, a refusal keeping its code, and leaves as it is what stops one before", () => {
        const store = new FileStore();

        const stopped = (write: boolean, error: Error): unknown => {
            try {
                store.allOrNothing(() => {
                    if (write) {
                        store.write(join(folder, "Ennio.md"), "due");
                    }

                    throw error;
                });
            } catch (thrown) {
                return thrown;
            }

            return undefined;
        };

        const plain = new Error("No such page.");
        expect(stopped(false, plain)).toBe(plain);
        expect(stopped(true, plain)).toMatchObject({ message: "No such page. Nothing changed.", cause: plain });
        expect(stopped(true, new Refusal("A scene is open.", "scene-open", { scene: "Guado" }))).toMatchObject({ message: "A scene is open. Nothing changed.", code: "scene-open", values: { scene: "Guado" } });
        expect(stopped(true, new Error("Too many. Nothing changed."))).toMatchObject({ message: "Too many. Nothing changed." });
        expect(() =>
            withFiles(store, () =>
                allOrNothing(() => {
                    throw plain;
                }))
        ).toThrow("No such page. Nothing changed.");
    });

    it("says in words what keeps a file from being written, and what to do, with the system's code", () => {
        const path = join(folder, "Ennio.md");
        mkdirSync(path);
        let thrown: unknown;

        try {
            new FileStore().write(path, "uno");
        } catch (error) {
            thrown = error;
        }

        expect(thrown).toMatchObject({ code: "EISDIR", message: `${path} is a folder where the engine writes a file: move the folder away, then try again (EISDIR)` });
    });

    it("lists a folder's files as a new store would after its writes: the nearer first, then by path", () => {
        mkdirSync(join(folder, "images", "sub"), { recursive: true });
        writeFileSync(join(folder, "images", "sub", "x.png"), "sub");
        writeFileSync(join(folder, "images", "b.png"), "b");
        const store = new FileStore();
        const listed = (from: FileStore): string[] => from.files(join(folder, "images"), () => true);
        expect(listed(store)).toEqual([join(folder, "images", "b.png"), join(folder, "images", "sub", "x.png")]);
        store.write(join(folder, "images", "x.png"), "x");
        store.write(join(folder, "images", "A.png"), "a");
        expect(listed(store)).toEqual(listed(new FileStore()));
        expect(listed(store)).toEqual([join(folder, "images", "A.png"), join(folder, "images", "b.png"), join(folder, "images", "x.png"), join(folder, "images", "sub", "x.png")]);
    });

    it("lists a folder once, as it was when first listed", () => {
        writeFileSync(join(folder, "a.md"), "uno");
        const store = new FileStore();
        const listed = (): number => store.files(folder, (name) => name.endsWith(".md")).length;
        expect(listed()).toBe(1);
        writeFileSync(join(folder, "b.md"), "due");
        expect(listed()).toBe(1);
        expect(new FileStore().files(folder, (name) => name.endsWith(".md")).length).toBe(2);
    });

    it("remembers a value until a file it is built from changes", () => {
        const store = new FileStore();
        let builds = 0;
        const value = (): object => store.remember("pages", (path) => isInside(join(folder, "world"), path), () => ({ build: ++builds }));
        const first = value();
        store.append(join(folder, "log.jsonl"), "{}\n");
        expect(value()).toBe(first);
        store.write(join(folder, "world", "Ennio.md"), "ennio");
        expect(value()).not.toBe(first);
        expect(builds).toBe(2);
    });

    it("reads a file appended to before it was read as the file is", () => {
        writeFileSync(join(folder, "log.jsonl"), "a\n");
        const store = new FileStore();
        store.append(join(folder, "log.jsonl"), "b\n");
        appendFileSync(join(folder, "log.jsonl"), "c\n");
        expect(store.text(join(folder, "log.jsonl"))).toBe("a\nb\nc\n");
    });

    it("tells a path inside a folder from the folder itself and from the paths beside and above it", () => {
        expect(isInside(folder, join(folder, "world", "a.md"))).toBe(true);
        expect(isInside(folder, join(folder, "..appunti", "a.md"))).toBe(true);
        expect(isInside(folder, folder)).toBe(false);
        expect(isInside(join(folder, "world"), join(folder, "world2", "a.md"))).toBe(false);
        expect(isInside(join(folder, "world"), folder)).toBe(false);
    });

    it("is the store of the running command, kept by a command run inside it but for work on files of its own, and a new one outside", () => {
        writeFileSync(join(folder, "a.md"), "uno");
        const store = new FileStore();
        withFiles(store, () => {
            expect(files()).toBe(store);
            withFiles(new FileStore(), () => expect(files()).toBe(store));
            const own = new FileStore();
            withOwnFiles(own, () => expect(files()).toBe(own));
        });
        expect(files()).not.toBe(store);
        expect(files()).not.toBe(files());
    });
});
