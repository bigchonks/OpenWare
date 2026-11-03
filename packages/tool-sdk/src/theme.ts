import type { Theme, ThemeMode } from "./types.ts";

export type { Theme, ThemeMode };

const SHARED = {
	"font-sans": 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
	"font-mono": 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
	"radius-small": "4px",
	radius: "8px",
	"space-1": "4px",
	"space-2": "8px",
	"space-3": "12px",
	"space-4": "16px",
	"space-6": "24px",
} as const;

const PALETTES: Record<ThemeMode, Record<string, string>> = {
	light: {
		bg: "#f7f7f8",
		surface: "#ffffff",
		"surface-raised": "#ffffff",
		text: "#18181b",
		"text-muted": "#52525b",
		border: "#d4d4d8",
		accent: "#2453d6",
		"accent-text": "#ffffff",
		danger: "#b42318",
		success: "#067647",
		focus: "#2453d6",
		shadow: "0 4px 16px rgb(0 0 0 / 0.12)",
	},
	dark: {
		bg: "#111113",
		surface: "#1b1b1f",
		"surface-raised": "#242429",
		text: "#ededef",
		"text-muted": "#a1a1aa",
		border: "#3f3f46",
		accent: "#7b9cff",
		"accent-text": "#0b1023",
		danger: "#ff8a80",
		success: "#6ce9a6",
		focus: "#7b9cff",
		shadow: "0 4px 16px rgb(0 0 0 / 0.5)",
	},
};

export const TOKEN_PREFIX = "--suite-";

export function themeFor(mode: ThemeMode): Theme {
	return { mode, tokens: { ...SHARED, ...PALETTES[mode] } };
}

/** Sets every token as a `--suite-<name>` custom property and the `color-scheme` on `root`. */
export function applyTheme(theme: Theme, root: HTMLElement): void {
	for (const [name, value] of Object.entries(theme.tokens)) {
		root.style.setProperty(`${TOKEN_PREFIX}${name}`, value);
	}
	root.style.colorScheme = theme.mode;
	root.dataset.theme = theme.mode;
}
