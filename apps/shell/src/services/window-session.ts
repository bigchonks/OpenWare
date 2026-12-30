import type { JsonValue } from "@openware/tool-sdk";
import { createSignal } from "solid-js";
import type { AskApp } from "../bridge/app-calls.ts";
import type { SessionLink } from "../bridge/session-link.ts";

const DB_NAME = "openware-window-session";
const STATES = "states";

let database: Promise<IDBDatabase> | undefined;

function open(): Promise<IDBDatabase> {
	database ??= new Promise<IDBDatabase>((resolve, reject) => {
		const request = indexedDB.open(DB_NAME, 1);
		request.onupgradeneeded = () => request.result.createObjectStore(STATES);
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	}).catch((error: unknown) => {
		database = undefined;
		throw error;
	});
	return database;
}

async function run<T>(mode: IDBTransactionMode, act: (store: IDBObjectStore) => IDBRequest<T>) {
	const db = await open();
	return new Promise<T>((resolve, reject) => {
		const request = act(db.transaction(STATES, mode).objectStore(STATES));
		request.onsuccess = () => resolve(request.result);
		request.onerror = () => reject(request.error);
	});
}

/** The way to ask the window's app things for the assistant, once its page has connected. */
export const [windowAsk, setWindowAsk] = createSignal<AskApp | null | undefined>();

let fresh = Promise.resolve(false);
/** Whether the window opened without earlier work. */
export const windowFresh = (): Promise<boolean> => fresh;

/**
 * A desktop window's one session: the app's state stays on the computer, so the installed app
 * opens where it was left, also without a connection. Storage errors leave the app a new session.
 */
export function windowSession(tool: string): SessionLink {
	// Read before the app can save anything, and also for an app that never asks for its state.
	fresh = run("readonly", (store) => store.get(tool)).then(
		(kept) => kept === undefined,
		() => false,
	);
	return {
		async load() {
			try {
				return (
					((await run("readonly", (store) => store.get(tool))) as JsonValue | undefined) ?? null
				);
			} catch {
				return null;
			}
		},
		save(state) {
			run("readwrite", (store) => store.put(state, tool)).catch(() => {});
		},
		file: async () => null,
		shown: () => true,
		connected: (ask) => setWindowAsk(() => ask),
	};
}
