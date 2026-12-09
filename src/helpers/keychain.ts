// The keychain of the operating system, where the engine keeps a credential of the player's, never in a file (D-645): Windows' Credential Manager, macOS'
// Keychain, the Secret Service on Linux, through @napi-rs/keyring, loaded only when a credential is read or written.
import { createRequire } from "node:module";

/** A store of secrets by name; undefined where none is kept. */
export interface SecretStore
{
    get(name: string): string | undefined;
    set(name: string, secret: string): void;
    remove(name: string): void;
}

/** The keychain of this computer, under RPG Engine's own service. Reading where it cannot be read gives undefined; writing there throws, with why. */
export function osKeychain(service = "rpg-engine"): SecretStore
{
    const entry = (name: string): KeyringEntry => new (keyring().Entry)(service, name);
    return {
        get: (name) => {
            try {
                return entry(name).getPassword() ?? undefined;
            } catch {
                return undefined;
            }
        },
        set: (name, secret) => entry(name).setPassword(secret),
        remove: (name) => {
            try {
                entry(name).deletePassword();
            } catch {
                // Nothing kept, or nothing to take away.
            }
        },
    };
}

/** A store held in memory, for the tests. */
export function memoryStore(secrets = new Map<string, string>()): SecretStore
{
    return { get: (name) => secrets.get(name), set: (name, secret) => void secrets.set(name, secret), remove: (name) => void secrets.delete(name) };
}

interface KeyringEntry
{
    getPassword(): string | null;
    setPassword(secret: string): void;
    deletePassword(): boolean;
}

// The native module, loaded at the first credential: every other command starts without it.
function keyring(): { Entry: new(service: string, name: string) => KeyringEntry; }
{
    return createRequire(import.meta.url)("@napi-rs/keyring") as { Entry: new(service: string, name: string) => KeyringEntry; };
}
