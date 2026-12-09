// RPG Engine as an OAuth client of ElevenLabs' hosted MCP server (D-645): who it is, as the document on the project's site says it, and where it is called
// back on this computer. Kept apart and with no imports, as the site's build writes the document from it.

/** ElevenLabs' hosted MCP server with its creative tools, pictures among them; the one of Claude's directory makes none. */
export const elevenLabsServer = "https://api.elevenlabs.io/v1/mcp-creative";

/** The address of the client's document, which is its id too: the site publishes it there (test/site/build.ts). */
export const clientDocumentAddress = "https://stefanocaronia.github.io/rpg-engine/oauth/client.json";

/** Where the browser comes back after the sign-in: a port of this computer's own, the same the document names. */
export const signInPort = 47395;
export const signInPath = "/elevenlabs/callback";
export const redirectAddress = `http://127.0.0.1:${signInPort}${signInPath}`;

/** Only what the pictures need: making them, and reading the generations back. */
export const elevenLabsScope = "image_video_generation flows";

/** The client's document (OAuth Client ID Metadata Document): a public client with no secret, which signs in with PKCE and keeps a refresh token. */
export const clientDocument = {
    client_id: clientDocumentAddress,
    client_name: "RPG Engine",
    client_uri: "https://stefanocaronia.github.io/rpg-engine/",
    logo_uri: "https://stefanocaronia.github.io/rpg-engine/logo.png",
    redirect_uris: [redirectAddress],
    grant_types: ["authorization_code", "refresh_token"],
    response_types: ["code"],
    token_endpoint_auth_method: "none",
};
