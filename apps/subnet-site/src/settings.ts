import { batch, createRoot, createSignal } from "solid-js";
import type { Connection } from "./errors.ts";

export const DEFAULT_COORDINATOR_URL =
	import.meta.env.VITE_COORDINATOR_URL ?? "http://127.0.0.1:8000";
export const DEFAULT_RELEASE_URL = import.meta.env.VITE_RELEASE_URL ?? "http://127.0.0.1:4176";

const KEYS = {
	coordinatorUrl: "subnet-site.coordinator-url",
	adminToken: "subnet-site.admin-token",
	releaseUrl: "subnet-site.release-url",
	releaseToken: "subnet-site.release-token",
};

function read(storage: () => Storage, key: string): string {
	try {
		return storage().getItem(key) ?? "";
	} catch {
		return "";
	}
}

function write(storage: () => Storage, key: string, value: string): void {
	try {
		if (value === "") storage().removeItem(key);
		else storage().setItem(key, value);
	} catch {
		return;
	}
}

export interface SavedSettings {
	coordinatorUrl: string;
	adminToken: string;
	releaseUrl: string;
	releaseToken: string;
}

/** URLs are kept in local storage; tokens only in this tab's session storage. */
export const settings = createRoot(() => {
	const [values, setValues] = createSignal<SavedSettings>({
		coordinatorUrl: read(() => localStorage, KEYS.coordinatorUrl),
		adminToken: read(() => sessionStorage, KEYS.adminToken),
		releaseUrl: read(() => localStorage, KEYS.releaseUrl),
		releaseToken: read(() => sessionStorage, KEYS.releaseToken),
	});

	return {
		values,
		coordinator: (): Connection => ({
			baseUrl: values().coordinatorUrl || DEFAULT_COORDINATOR_URL,
			token: values().adminToken,
			service: "coordinator",
		}),
		releases: (): Connection => ({
			baseUrl: values().releaseUrl || DEFAULT_RELEASE_URL,
			token: values().releaseToken,
			service: "release service",
		}),
		save(next: SavedSettings): void {
			const trimmed = {
				coordinatorUrl: next.coordinatorUrl.trim(),
				adminToken: next.adminToken.trim(),
				releaseUrl: next.releaseUrl.trim(),
				releaseToken: next.releaseToken.trim(),
			};
			write(() => localStorage, KEYS.coordinatorUrl, trimmed.coordinatorUrl);
			write(() => sessionStorage, KEYS.adminToken, trimmed.adminToken);
			write(() => localStorage, KEYS.releaseUrl, trimmed.releaseUrl);
			write(() => sessionStorage, KEYS.releaseToken, trimmed.releaseToken);
			batch(() => setValues(trimmed));
		},
	};
});
