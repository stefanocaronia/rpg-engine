// Run by vitest before each test file: the temporary folders its tests made go when the file's tests end, those that failed included; and no test starts an
// AI host's real program, which would act on the player's own accounts, nor writes Codex's settings of the developer, where an engine started by a test
// would trust its campaign's hook (T-256): Codex's home is a folder that is not there.
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterAll, afterEach, expect } from "vitest";
import { refuseRealHosts, takeRefused } from "./no-real-hosts.ts";
import { removeMadeFolders } from "./support.ts";

refuseRealHosts();
process.env.CODEX_HOME = join(tmpdir(), "rpg-test-no-codex-home");

afterEach(() => {
    expect(takeRefused(), "a test started an AI host's real program").toEqual([]);
});

afterAll(() => {
    removeMadeFolders();
    expect(takeRefused(), "an AI host's real program was started after a test ended").toEqual([]);
});
