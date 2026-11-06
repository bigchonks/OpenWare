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
	bg: "#1b1b1b",
	surface: "#232323",
	"surface-raised": "#2c2c2c",
	"surface-sunken": "#161616",
	"surface-hover": "#333333",
	"surface-active": "#3a3a3a",
	overlay: "rgb(0 0 0 / 0.6)",
	text: "#ebebeb",
	"text-muted": "#b0b0b0",
	"text-subtle": "#949494",
	"text-inverse": "#121212",
	border: "#383838",
	"border-strong": "#808080",
	accent: "#5ba0f8",
	"accent-text": "#121212",
	"accent-hover": "#76aff9",
	"accent-active": "#93c0fb",
	"accent-subtle": "#142843",
	"accent-fill": "#1a6ae0",
	"accent-fill-hover": "#155dc7",
	"accent-fill-active": "#1250ad",
	"accent-fill-text": "#ffffff",
	focus: "#5ba0f8",
	danger: "#f4766c",
	"danger-subtle": "#371715",
	"danger-fill": "#d32f2f",
	"danger-fill-hover": "#bf2a2a",
	"danger-fill-active": "#a82525",
	"danger-fill-text": "#ffffff",
	success: "#4dcb82",
	"success-subtle": "#153221",
	warning: "#eaab3e",
	"warning-subtle": "#362812",
	info: "#51abec",
	"info-subtle": "#152937",
	"shadow-small": "0 1px 2px rgb(0 0 0 / 0.4)",
	shadow: "0 4px 16px rgb(0 0 0 / 0.5)",
	"shadow-large": "0 12px 32px rgb(0 0 0 / 0.6)",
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
	accent: "#0b5ecb",
	"accent-text": "#ffffff",
	"accent-hover": "#0951ae",
	"accent-active": "#084391",
	"accent-subtle": "#e7f1fe",
	"accent-fill": "#0b5ecb",
	"accent-fill-hover": "#0951ae",
	"accent-fill-active": "#084391",
	"accent-fill-text": "#ffffff",
	focus: "#0b5ecb",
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
