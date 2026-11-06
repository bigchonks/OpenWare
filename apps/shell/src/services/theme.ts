import type { Theme } from "@suite/tool-sdk";
import { applyTheme, themeFor } from "@suite/tool-sdk";
import { createEffect, createRoot, createSignal } from "solid-js";

export type ThemePreference = "system" | "light" | "dark";

const STORAGE_KEY = "suite.theme";

function readPreference(): ThemePreference {
	try {
		const stored = localStorage.getItem(STORAGE_KEY);
		return stored === "system" || stored === "light" ? stored : "dark";
	} catch {
		return "dark";
	}
}

const media = window.matchMedia("(prefers-color-scheme: dark)");

export const themeState = createRoot(() => {
	const [preference, setPreference] = createSignal<ThemePreference>(readPreference());
	const [systemDark, setSystemDark] = createSignal(media.matches);
	media.addEventListener("change", (event) => setSystemDark(event.matches));

	const theme = (): Theme => {
		const choice = preference();
		return themeFor(choice === "system" ? (systemDark() ? "dark" : "light") : choice);
	};

	createEffect(() => {
		const current = theme();
		applyTheme(current, document.documentElement);
		document
			.querySelector('meta[name="theme-color"]')
			?.setAttribute("content", current.tokens.bg ?? "");
	});

	return {
		preference,
		theme,
		setPreference(next: ThemePreference): void {
			setPreference(next);
			try {
				localStorage.setItem(STORAGE_KEY, next);
			} catch {
				// Storage can be unavailable in private windows; the choice then lasts for this page only.
			}
		},
	};
});
