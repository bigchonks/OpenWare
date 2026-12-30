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
}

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

/** The accounts service's saved sessions. */
export interface WorkSessionsApi {
	list(): Promise<SavedSession[]>;
	read(id: string): Promise<SavedSession & { state: JsonValue; files: SessionFile[] }>;
	/** Creates or replaces a session. `keepalive` lets the request finish after the page goes. */
	write(id: string, contents: SessionContents, keepalive?: boolean): Promise<SaveAnswer>;
	/** Changes a session. Answers 409 when the account has another state than the changes are for. */
	change(id: string, changes: SessionChanges, keepalive?: boolean): Promise<SaveAnswer>;
	/** Stores a file that is at `paths` of a session's state. */
	addFile(id: string, hash: string, paths: string[], data: ArrayBuffer): Promise<void>;
	readFile(hash: string): Promise<ArrayBuffer>;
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

export const workSessionsApi: WorkSessionsApi = {
	list: () => apiJson<SavedSession[]>("GET", "/work-sessions"),
	read: (id) => apiJson("GET", path(id)),
	write: (id, contents, keepalive = false) => send("PUT", id, contents, keepalive),
	change: (id, changes, keepalive = false) => send("PATCH", id, changes, keepalive),
	async addFile(id, hash, paths, data) {
		const query = new URLSearchParams([["session", id], ...paths.map((at) => ["path", at])]);
		await api("PUT", `/session-files/${hash}?${query}`, { body: new Blob([data]) });
	},
	async readFile(hash) {
		return (await api("GET", `/session-files/${hash}`)).arrayBuffer();
	},
	async remove(id) {
		await apiJson("DELETE", path(id));
	},
};
