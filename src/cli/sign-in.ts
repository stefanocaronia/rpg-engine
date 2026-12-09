// "rpg sign-in elevenlabs" and "rpg sign-out elevenlabs" (D-645): the player's sign-in to a service the engine calls itself, kept in the keychain; the
// page's Settings do the same with a button.
import { openOutside } from "../desktop/index.ts";
import { osKeychain, signIn, signOut } from "../helpers/index.ts";

/** The services a player signs in to from the terminal. */
export const signInServices = ["elevenlabs"];

/** Signs in to, or out of, a service: the words of how it went, and the exit code. */
export async function runSignIn(act: "sign-in" | "sign-out", service: string | undefined): Promise<{ output: string; exitCode: number; }>
{
    if (service === undefined || !signInServices.includes(service)) {
        return { output: `rpg ${act} needs the service: rpg ${act} elevenlabs.`, exitCode: 1 };
    }

    if (act === "sign-out") {
        signOut(osKeychain());
        return { output: "Signed out of ElevenLabs on this computer: the chat in use makes the pictures where a campaign chose ElevenLabs.", exitCode: 0 };
    }

    try {
        return { output: await signIn(osKeychain(), openInBrowser), exitCode: 0 };
    } catch (error) {
        return { output: `Not signed in to ElevenLabs: ${error instanceof Error ? error.message : String(error)}`, exitCode: 1 };
    }
}

// ElevenLabs' page in the player's browser, and its address in the terminal for when none opens.
async function openInBrowser(address: string): Promise<void>
{
    console.log(`Sign in to ElevenLabs in your browser, and allow RPG Engine. If no page opened, open this address:\n${address}\n`);
    await openOutside(address, process.platform);
}
