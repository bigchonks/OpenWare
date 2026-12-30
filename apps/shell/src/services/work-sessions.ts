import type { ShareRole } from "@openware/platform/live-messages";
import type { Edit } from "@openware/platform/state-edits";
import type { JsonValue } from "@openware/tool-sdk";
import { api, apiJson } from "./api.ts";

/** A session kept in the account: its app, its name and when its state last changed. */
export interface SavedSession {
	id: string;
	tool: string;
	title: string;
	size: number;
	createdAt: number;
	modifiedAt: number;
	/** Whether anyone else can open it. */
	shared?: boolean;
}

/** Whose document one is that another person shares. The address is there for invited people. */
export interface Owner {
	name: string;
	email?: string;
}

/** What opens a document of another person's: the token of its link, or an invitation. */
export const INVITED = "invite";

/** The session's document as it is read, with its owner unless it is the person's own. */
export type OpenedSession = SavedSession & {
	state: JsonValue;
	files: SessionFile[];
	owner?: Owner;
	/** What the person may do with it. */
	role?: ShareRole;
};

/** A file inside a session's document: where the state has it, and what it holds. */
export interface SessionFile {
	path: string;
	/** The SHA-256 of its contents, in hexadecimal. */
	hash: string;
	size: number;
}

interface About {
	tool: string;
	title: string;
	/** The state's files. Left out, those the account has for the session stay. */
	files?: SessionFile[];
}

export interface SessionContents extends About {
	state: JsonValue;
}

/** What changed in a session since the state whose SHA-256 is `base`. */
export interface SessionChanges extends About {
	base: string;
	edits: Edit[];
}

/** A saved session, with the hashes of its files that the account does not have. */
export type SaveAnswer = SavedSession & { missing: string[] };

/** Where a file goes: the session, the paths its state has it at, and what opens it when shared. */
export interface FilePlace {
	id: string;
	paths: string[];
	shared?: string | undefined;
}

/** The accounts service's saved sessions. */
export interface WorkSessionsApi {
	list(): Promise<SavedSession[]>;
	/** Reads a session, one that another person shares by what they shared: a link or INVITED. */
	read(id: string, shared?: string): Promise<OpenedSession>;
	/** Creates or replaces a session. `keepalive` lets the request finish after the page goes. */
	write(id: string, contents: SessionContents, keepalive?: boolean): Promise<SaveAnswer>;
	/** Changes a session. Answers 409 when the account has another state than the changes are for. */
	change(id: string, changes: SessionChanges, keepalive?: boolean): Promise<SaveAnswer>;
	/** Stores a file of a session's state, in the account of the session's owner. */
	addFile(place: FilePlace, hash: string, data: ArrayBuffer): Promise<void>;
	readFile(hash: string): Promise<ArrayBuffer>;
	/** Reads a file of a session that another person shares. */
	readSharedFile(hash: string, id: string, shared: string): Promise<ArrayBuffer>;
	/** Joins those who have the session's document open. */
	connect(id: string, shared?: string): WebSocket;
	remove(id: string): Promise<void>;
}

const path = (id: string) => `/work-sessions/${encodeURIComponent(id)}`;

async function send(
	method: "PUT" | "PATCH",
	id: string,
	body: SessionContents | SessionChanges,
	keepalive: boolean,
): Promise<SaveAnswer> {
	const response = await api(method, path(id), {
		body: JSON.stringify(body),
		headers: { "Content-Type": "application/json" },
		keepalive,
	});
	return (await response.json()) as SaveAnswer;
}

const byLink = (shared: string | undefined): RequestInit =>
	shared === undefined || shared === INVITED ? {} : { headers: { "X-Share-Link": shared } };

export const workSessionsApi: WorkSessionsApi = {
	list: () => apiJson<SavedSession[]>("GET", "/work-sessions"),
	async read(id, shared) {
		return (await (await api("GET", path(id), byLink(shared))).json()) as OpenedSession;
	},
	write: (id, contents, keepalive = false) => send("PUT", id, contents, keepalive),
	change: (id, changes, keepalive = false) => send("PATCH", id, changes, keepalive),
	async addFile({ id, paths, shared }, hash, data) {
		const query = new URLSearchParams([["session", id], ...paths.map((at) => ["path", at])]);
		await api("PUT", `/session-files/${hash}?${query}`, {
			body: new Blob([data]),
			...byLink(shared),
		});
	},
	async readFile(hash) {
		return (await api("GET", `/session-files/${hash}`)).arrayBuffer();
	},
	async readSharedFile(hash, id, shared) {
		const from = new URLSearchParams({ session: id });
		return (await api("GET", `/session-files/${hash}?${from}`, byLink(shared))).arrayBuffer();
	},
	connect(id, shared) {
		const query = shared === undefined ? "" : `?${new URLSearchParams({ shared })}`;
		const address = new URL(`/api/live/${encodeURIComponent(id)}${query}`, location.href);
		address.protocol = address.protocol === "https:" ? "wss:" : "ws:";
		return new WebSocket(address);
	},
	async remove(id) {
		await apiJson("DELETE", path(id));
	},
};
