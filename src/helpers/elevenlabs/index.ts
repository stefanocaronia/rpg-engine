// ElevenLabs as a service the engine calls itself (D-645): the player's sign-in, kept in the keychain, and the pictures it makes with it.
export { clientDocument, clientDocumentAddress, elevenLabsServer } from "./client.ts";
export { elevenLabsPictures, type ElevenLabsPlaces, elevenLabsSays, type ElevenLabsTools } from "./pictures.ts";
export { elevenLabsSignIn, signedIn, signIn, signInName, signInState, signOut } from "./sign-in.ts";
