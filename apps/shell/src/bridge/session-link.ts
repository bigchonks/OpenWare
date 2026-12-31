import type { JsonValue, OtherPerson, SessionChange } from "@openware/tool-sdk";
import type { AskApp } from "./app-calls.ts";

/** Tells an app what other people do in its document. */
export interface TellApp {
	change(change: SessionChange): void;
	people(people: OtherPerson[]): void;
}

/** The session an app runs in: where its state comes from and goes to. */
export interface SessionLink {
	load(): Promise<JsonValue | null>;
	/** `version` is that of the shared document the state was made from, once the app knows one. */
	save(state: JsonValue, title: string | undefined, version?: number): void;
	/** A file of the session's state that this device lacks and the account has, or null. */
	file(path: string): Promise<ArrayBuffer | null>;
	/** Whether the session is the one on screen. Only that one is offered handed-over files. */
	shown(): boolean;
	/**
	 * The app's page connected, with the way to ask it things for the assistant: null for a build from
	 * before apps took calls, and undefined once the page has gone.
	 */
	connected(ask: AskApp | null | undefined): void;
	/** The way to tell the app what other people change, or undefined once its page has gone. */
	follows?(tell: TellApp | undefined): void;
	/** Shows the other people in the document where this one is. */
	showPlace?(place: JsonValue): void;
}

/** A session that keeps nothing, always on screen. */
export const NO_SESSION: SessionLink = {
	load: async () => null,
	save: () => {},
	file: async () => null,
	shown: () => true,
	connected: () => {},
};
