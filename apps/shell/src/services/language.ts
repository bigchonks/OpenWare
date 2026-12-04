import { isLanguage, LANGUAGES, SOURCE } from "@openware/tool-sdk/text";
import { createRoot, createSignal } from "solid-js";

const STORAGE_KEY = "openware.language";

/** Openware's language closest to one of the browser's: `pt-PT` gives `pt-BR`, `zh-TW` gives
 * `zh-Hant`, and a language Openware does not have gives none. */
export function closest(wanted: string): string | undefined {
	const codes = LANGUAGES.map((each) => each.code);
	const [base, ...rest] = wanted.split("-");
	if (base === "zh") {
		const traditional = rest.some((part) => ["Hant", "TW", "HK", "MO"].includes(part));
		return traditional ? "zh-Hant" : "zh-Hans";
	}
	return (
		codes.find((code) => code.toLowerCase() === wanted.toLowerCase()) ??
		codes.find((code) => code.split("-")[0] === base)
	);
}

/** The language the person chose, or else the first of the browser's that Openware has. */
function readLanguage(): string {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		if (stored !== null && isLanguage(stored)) return stored;
	} catch {
		// Storage can be unavailable in private windows; the browser's languages decide then.
	}
	for (const wanted of navigator.languages) {
		const found = closest(wanted);
		if (found !== undefined) return found;
	}
	return SOURCE;
}

/** The language the apps are shown in. */
export const languageState = createRoot(() => {
	const [language, setLanguage] = createSignal(readLanguage());
	return {
		language,
		setLanguage(next: string): void {
			if (!isLanguage(next)) return;
			setLanguage(next);
			try {
				localStorage.setItem(STORAGE_KEY, next);
			} catch {
				// The choice then lasts for this page only.
			}
		},
	};
});
