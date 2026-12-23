import type { RequestHandlerExtra } from "@modelcontextprotocol/sdk/shared/protocol.js";
import type { ServerNotification, ServerRequest } from "@modelcontextprotocol/sdk/types.js";
import type { Command } from "../../core/registry.ts";

export type AnyCommand = Command<any, any>;
export type ToolExtra = RequestHandlerExtra<ServerRequest, ServerNotification>;

/** How a server serves its chat: what runs before each call, and the refusal of every call but a character's view, for a server that only looks. */
export interface ServerOptions
{
    beforeCall?: () => Promise<void>;
    onlyLooks?: string;
}
