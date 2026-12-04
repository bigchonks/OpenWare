import type { Theme, ThemeMode } from "./types.ts";

export type { Theme, ThemeMode };

const SHARED = {
	"font-sans": 'system-ui, -apple-system, "Segoe UI", Roboto, sans-serif',
	"font-mono": 'ui-monospace, "SF Mono", Menlo, Consolas, monospace',
	"font-size-xs": "11px",
	"font-size-sm": "12px",
	"font-size-md": "14px",
	"font-size-lg": "16px",
	"font-size-xl": "20px",
	"font-size-2xl": "24px",
	"font-size-3xl": "32px",
	"font-size-4xl": "44px",
	"font-weight-regular": "400",
	"font-weight-medium": "500",
	"font-weight-bold": "700",
	"line-height-tight": "1.2",
	"line-height": "1.5",
	"radius-small": "4px",
	radius: "8px",
	"radius-large": "12px",
	"radius-full": "999px",
	"space-1": "4px",
	"space-2": "8px",
	"space-3": "12px",
	"space-4": "16px",
	"space-5": "20px",
	"space-6": "24px",
	"space-8": "32px",
	"space-10": "40px",
	"space-12": "48px",
	"space-16": "64px",
	"control-height-small": "24px",
	"control-height": "32px",
	"control-height-large": "40px",
	"duration-fast": "120ms",
	duration: "200ms",
	easing: "cubic-bezier(0, 0, 0.2, 1)",
	"z-header": "100",
	"z-modal": "200",
	"z-toast": "300",
} as const;

const DARK = {
	bg: "#0c0d12",
	surface: "#13151c",
	"surface-raised": "#1a1d27",
	"surface-sunken": "#08090d",
	"surface-hover": "#222633",
	"surface-active": "#2b3040",
	overlay: "rgb(3 4 8 / 0.7)",
	text: "#eef0f7",
	"text-muted": "#a8aec2",
	"text-subtle": "#8b92a8",
	"text-inverse": "#0c0d12",
	border: "#252a37",
	"border-strong": "#717a94",
	accent: "#a497ff",
	"accent-text": "#0c0d12",
	"accent-hover": "#b8adff",
	"accent-active": "#cbc3ff",
	"accent-subtle": "#1d1a3d",
	"accent-fill": "#6652f0",
	"accent-fill-hover": "#5a45e0",
	"accent-fill-active": "#4d3acb",
	"accent-fill-text": "#ffffff",
	focus: "#a497ff",
	danger: "#f8807a",
	"danger-subtle": "#3a1618",
	"danger-fill": "#d6323a",
	"danger-fill-hover": "#c12b33",
	"danger-fill-active": "#aa252c",
	"danger-fill-text": "#ffffff",
	success: "#56d695",
	"success-subtle": "#10301f",
	warning: "#f0b54c",
	"warning-subtle": "#362710",
	info: "#5cb8f5",
	"info-subtle": "#10293b",
	"shadow-small": "0 1px 2px rgb(0 0 0 / 0.5)",
	shadow: "0 8px 24px rgb(0 0 0 / 0.55)",
	"shadow-large": "0 20px 48px rgb(0 0 0 / 0.65)",
} as const;

const LIGHT: Record<keyof typeof DARK, string> = {
	bg: "#f4f4f4",
	surface: "#ffffff",
	"surface-raised": "#ffffff",
	"surface-sunken": "#f0f0f0",
	"surface-hover": "#ebebeb",
	"surface-active": "#e1e1e1",
	overlay: "rgb(0 0 0 / 0.4)",
	text: "#1f1f1f",
	"text-muted": "#5c5c5c",
	"text-subtle": "#6b6b6b",
	"text-inverse": "#ffffff",
	border: "#dadada",
	"border-strong": "#828282",
	accent: "#5341d6",
	"accent-text": "#ffffff",
	"accent-hover": "#4534bd",
	"accent-active": "#3829a0",
	"accent-subtle": "#eeebff",
	"accent-fill": "#5b47e0",
	"accent-fill-hover": "#4d3acb",
	"accent-fill-active": "#4130b0",
	"accent-fill-text": "#ffffff",
	focus: "#5341d6",
	danger: "#c12115",
	"danger-subtle": "#fde9e7",
	"danger-fill": "#c12115",
	"danger-fill-hover": "#a81c12",
	"danger-fill-active": "#8f180f",
	"danger-fill-text": "#ffffff",
	success: "#0a7637",
	"success-subtle": "#e2f8eb",
	warning: "#84580b",
	"warning-subtle": "#fdf1dd",
	info: "#0e59af",
	"info-subtle": "#e7f2fd",
	"shadow-small": "0 1px 2px rgb(0 0 0 / 0.08)",
	shadow: "0 4px 16px rgb(0 0 0 / 0.12)",
	"shadow-large": "0 12px 32px rgb(0 0 0 / 0.16)",
};

const PALETTES: Record<ThemeMode, Record<keyof typeof DARK, string>> = { light: LIGHT, dark: DARK };

export const TOKEN_PREFIX = "--openware-";

export function themeFor(mode: ThemeMode): Theme {
	return { mode, tokens: { ...SHARED, ...PALETTES[mode] } };
}

/** Sets every token as a `--openware-<name>` custom property and the `color-scheme` on `root`. */
export function applyTheme(theme: Theme, root: HTMLElement): void {
	for (const [name, value] of Object.entries(theme.tokens)) {
		root.style.setProperty(`${TOKEN_PREFIX}${name}`, value);
	}
	root.style.colorScheme = theme.mode;
	root.dataset.theme = theme.mode;
}
