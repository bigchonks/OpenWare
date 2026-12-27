import { batch, createRoot, createSignal } from "solid-js";
import type { Connection } from "./errors.ts";

const COORDINATOR_URL = import.meta.env.VITE_COORDINATOR_URL ?? "http://127.0.0.1:8000";
const RELEASE_URL = import.meta.env.VITE_RELEASE_URL ?? "http://127.0.0.1:4176";
const OWNER_KEY = "subnet-site.owner-key";

const STORES = [() => sessionStorage, () => localStorage];

function stored(): { key: string; onDevice: boolean } | null {
	for (const store of STORES) {
		try {
			const key = store().getItem(OWNER_KEY);
			if (key !== null) return { key, onDevice: store() === localStorage };
		} catch {}
	}
	return null;
}

function forget(): void {
	for (const store of STORES) {
		try {
			store().removeItem(OWNER_KEY);
		} catch {}
	}
}

function keep(key: string, onDevice: boolean): void {
	forget();
	try {
		(onDevice ? localStorage : sessionStorage).setItem(OWNER_KEY, key);
	} catch {}
}

/**
 * Where the site's requests go, and the owner's session. The owner key is kept for this tab, or
 * on this device when the owner asks for it; the release service's token only in memory.
 */
export const settings = createRoot(() => {
	const [ownerKey, setOwnerKey] = createSignal("");
	const [releaseToken, setReleaseToken] = createSignal("");

	return {
		coordinator: (): Connection => ({
			baseUrl: COORDINATOR_URL,
			token: ownerKey(),
			service: "coordinator",
		}),
		releases: (): Connection => ({
			baseUrl: RELEASE_URL,
			token: releaseToken(),
			service: "release service",
		}),
		signedIn: () => ownerKey() !== "",
		/** The key of an earlier visit, still to be checked. */
		stored,
		start(session: { ownerKey: string; releaseToken: string | null }, onDevice = false): void {
			keep(session.ownerKey, onDevice);
			batch(() => {
				setOwnerKey(session.ownerKey);
				setReleaseToken(session.releaseToken ?? "");
			});
		},
		signOut(): void {
			forget();
			batch(() => {
				setOwnerKey("");
				setReleaseToken("");
			});
		},
	};
});
