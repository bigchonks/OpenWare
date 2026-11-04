import { batch, createRoot, createSignal } from "solid-js";
import type { Connection } from "./api.ts";

export const DEFAULT_COORDINATOR_URL =
	import.meta.env.VITE_COORDINATOR_URL ?? "http://127.0.0.1:8000";

const URL_KEY = "dashboard.coordinator-url";
const TOKEN_KEY = "dashboard.admin-token";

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

export const settings = createRoot(() => {
	const [url, setUrl] = createSignal(read(() => localStorage, URL_KEY));
	const [token, setToken] = createSignal(read(() => sessionStorage, TOKEN_KEY));

	const connection = (): Connection => ({
		baseUrl: url() || DEFAULT_COORDINATOR_URL,
		token: token(),
	});

	return {
		url,
		token,
		connection,
		save(nextUrl: string, nextToken: string): void {
			const trimmedUrl = nextUrl.trim();
			const trimmedToken = nextToken.trim();
			write(() => localStorage, URL_KEY, trimmedUrl);
			write(() => sessionStorage, TOKEN_KEY, trimmedToken);
			batch(() => {
				setUrl(trimmedUrl);
				setToken(trimmedToken);
			});
		},
	};
});
