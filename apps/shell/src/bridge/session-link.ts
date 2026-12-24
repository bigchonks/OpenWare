import type { JsonValue } from "@openware/tool-sdk";
import type { AskApp } from "./app-calls.ts";

/** The session an app runs in: where its state comes from and goes to. */
export interface SessionLink {
	load(): Promise<JsonValue | null>;
	save(state: JsonValue, title: string | undefined): void;
	/** Whether the session is the one on screen. Only that one is offered handed-over files. */
	shown(): boolean;
	/**
	 * The app's page connected, with the way to ask it things for the assistant: null for a build from
	 * before apps took calls, and undefined once the page has gone.
	 */
	connected(ask: AskApp | null | undefined): void;
}

/** A session that keeps nothing, always on screen. */
export const NO_SESSION: SessionLink = {
	load: async () => null,
	save: () => {},
	shown: () => true,
	connected: () => {},
};
