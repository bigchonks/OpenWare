import { createRoot, createSignal } from "solid-js";

const STORAGE_KEY = "openware.recent";
export const RECENT_LIMIT = 6;

type Store = Pick<Storage, "getItem" | "setItem">;

function browserStorage(): Store | undefined {
	try {
		return window.localStorage;
	} catch {
		return undefined;
	}
}

function read(storage: Store | undefined): string[] {
	try {
		const stored: unknown = JSON.parse(storage?.getItem(STORAGE_KEY) ?? "[]");
		if (!Array.isArray(stored)) return [];
		return stored.filter((id): id is string => typeof id === "string").slice(0, RECENT_LIMIT);
	} catch {
		return [];
	}
}

/** Recently opened app ids, newest first, kept in this browser. Storage errors are ignored. */
export function createRecent(storage: Store | undefined) {
	const [ids, setIds] = createSignal(read(storage));
	return {
		ids,
		record(id: string): void {
			const next = [id, ...ids().filter((known) => known !== id)].slice(0, RECENT_LIMIT);
			setIds(next);
			try {
				storage?.setItem(STORAGE_KEY, JSON.stringify(next));
			} catch {
				// Private windows and full storage keep the list for this page only.
			}
		},
	};
}

export const recent = createRoot(() => createRecent(browserStorage()));
