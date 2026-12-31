// What an account's hub and the pages the person has open say to each other, as JSON. A person's AI
// app, such as Claude Code, asks the hub, and the hub asks the page that has the document (D90).

/** A document open in a page. */
export interface PageDocument {
	id: string;
	title: string;
	/** The name of its app. */
	app: string;
}

export type ToHub =
	/** The answer to `who`: what the page has open, and when the person last used it. */
	| { type: "here"; id: string; seen: number; open: PageDocument[] }
	/** What came of a call: the text for the AI app, which is a problem when `ok` is false. */
	| { type: "answer"; id: string; ok: boolean; text: string };

export type FromHub =
	/** The AI apps that may work here, and whether the person paused them all. */
	| { type: "apps"; names: string[]; paused: boolean }
	| { type: "who"; id: string }
	/** `app` is the name of the AI app, and `connection` tells two of one name apart. */
	| {
			type: "call";
			id: string;
			app: string;
			connection: string;
			tool: string;
			args: Record<string, unknown>;
	  }
	/** The AI app no longer waits for this call. */
	| { type: "cancel"; id: string };

/** An AI app the person let into their documents. */
export interface AgentConnection {
	id: string;
	name: string;
	/** When it was let in and last asked for something, in milliseconds. */
	created: number;
	used: number;
}

/** Why the hub ended a page's connection. After any other code the page connects again. */
export const HUB_CLOSED = {
	/** No AI app is let in, so there is nothing to wait for. */
	none: 4010,
	/** The page sent what the hub does not take. */
	refused: 4000,
} as const;

/** The largest file an AI app can send or fetch. */
export const AGENT_FILE_LIMIT = 25 * 1024 * 1024;
