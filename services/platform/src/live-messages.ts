import type { Edit, Json } from "./state-edits.ts";

// What the shell and a document's live room say to each other over their WebSocket, as JSON. The
// room has the document everybody works on; each change makes its next version.

/** What a person may do with a document that is shared with them. */
export type ShareRole = "view" | "edit";

/** One version of the document. The mark tells apart two that came to have the same number. */
export interface Version {
	version: number;
	mark: string;
}

/** A file in the document: where the state has it, and what it holds. */
export interface LiveFile {
	path: string;
	hash: string;
	size: number;
}

/** Someone who has the document open. */
export interface LivePerson {
	/** One for each page that is open. */
	id: string;
	/** The same for all the pages of one person. */
	person: string;
	name: string;
	role: ShareRole;
	/** The number of their colour (personColour), which nobody else in the room has. */
	colour: number;
}

export type ToRoom =
	/**
	 * First, with the version the page has, if any, and the mark of a change it sent and heard nothing
	 * of before the connection was lost.
	 */
	| { type: "hello"; have?: Version; sent?: string }
	/** A change to version `base`, which makes the next one, with `mark`. The room takes it when `base` is the latest. */
	| { type: "edit"; base: number; mark: string; edits: Edit[]; title: string; files: LiveFile[] }
	/** The document as the page has it, when the room asked with `send`. */
	| ({ type: "whole"; state: Json; title: string } & Version)
	/** Where in the document the person is, as their app describes it. Nothing keeps it. */
	| { type: "place"; place: Json };

export type FromRoom =
	| ({
			type: "welcome";
			you: string;
			role: ShareRole;
			title: string;
			files: LiveFile[];
			people: LivePerson[];
			/** Left out when the page has this version. */
			state?: Json;
			/** The version that the change the page asked about made, if the room took it. */
			took?: number;
	  } & Version)
	/** Somebody else's change. */
	| ({ type: "edit"; edits: Edit[]; title: string; files: LiveFile[] } & Version)
	/** The page's own change is now this version. */
	| ({ type: "taken" } & Version)
	| { type: "people"; people: LivePerson[] }
	/** Where the page `id` is now. A page that comes in hears it from everyone anew. */
	| { type: "place"; id: string; place: Json }
	/** The room lost its last changes, and the page has them. */
	| { type: "send" }
	/** Why the document cannot be saved to its owner's account, or null once it can. */
	| { type: "problem"; message: string | null };

/** What a page sends now and then, and the answer, which does not wake the room. */
export const PING = "ping";
export const PONG = "pong";

/** Why the room ended a connection. After any other code the page connects again. */
export const CLOSED = {
	/** The document was deleted. */
	gone: 4004,
	/** What the person may do changed, so the page asks again. */
	access: 4001,
	/** The room holds no more people. */
	full: 4003,
	/** The page sent what the room does not take. */
	refused: 4000,
} as const;

/** The longest description of a place, as JSON. */
export const PLACE_LIMIT = 4_000;

/** People one room holds. */
export const ROOM_SIZE = 50;
