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

export interface SessionContents {
	tool: string;
	title: string;
	state: JsonValue;
}

/** The accounts service's saved sessions. */
export interface WorkSessionsApi {
	list(): Promise<SavedSession[]>;
	read(id: string): Promise<SavedSession & { state: JsonValue }>;
	/** Creates or replaces a session. `keepalive` lets the request finish after the page goes. */
	write(id: string, contents: SessionContents, keepalive?: boolean): Promise<SavedSession>;
	remove(id: string): Promise<void>;
}

const path = (id: string) => `/work-sessions/${encodeURIComponent(id)}`;

export const workSessionsApi: WorkSessionsApi = {
	list: () => apiJson<SavedSession[]>("GET", "/work-sessions"),
	read: (id) => apiJson<SavedSession & { state: JsonValue }>("GET", path(id)),
	async write(id, contents, keepalive = false) {
		const response = await api("PUT", path(id), {
			body: JSON.stringify(contents),
			headers: { "Content-Type": "application/json" },
			keepalive,
		});
		return (await response.json()) as SavedSession;
	},
	async remove(id) {
		await apiJson("DELETE", path(id));
	},
};
