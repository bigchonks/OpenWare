import type { EffectScheme } from "./effect-formats.ts";

/** The names of the built-in themes. The catalogs translate them for the interface. */
type ThemeName =
	| "Openware"
	| "Slate"
	| "Harbor"
	| "Meadow"
	| "Ember"
	| "Paper"
	| "Night"
	| "Studio"
	| "Mosaic"
	| "Atlas"
	| "Bloom"
	| "Prism";

/** A theme of the tool's own. Its colours are written as RRGGBB. */
export interface BuiltInTheme {
	readonly name: ThemeName;
	/** Dark 1 and Dark 2. */
	readonly dark: readonly [string, string];
	/** Light 1 and Light 2. */
	readonly light: readonly [string, string];
	/** Accent 1 to Accent 6. */
	readonly accents: readonly [string, string, string, string, string, string];
	/** Hyperlink and Followed Hyperlink. */
	readonly links: readonly [string, string];
	readonly fonts: { readonly heading: string; readonly body: string };
	readonly effects: EffectScheme;
	/** Whether its slides have light text on a dark background. */
	readonly isDark?: boolean;
}

/** The theme that a new presentation has. */
export const OPENWARE: BuiltInTheme = {
	name: "Openware",
	dark: ["111827", "1E293B"],
	light: ["FFFFFF", "F1F5F9"],
	accents: ["2563EB", "EA580C", "16A34A", "CA8A04", "9333EA", "0891B2"],
	links: ["2563EB", "7C3AED"],
	fonts: { heading: "Inter", body: "Inter" },
	effects: "Flat",
};

/** The built-in themes, in the order that Design > Themes lists them. */
export const BUILT_IN_THEMES: readonly BuiltInTheme[] = [
	OPENWARE,
	{
		name: "Slate",
		dark: ["0F172A", "334155"],
		light: ["F8FAFC", "CBD5E1"],
		accents: ["475569", "0284C7", "D97706", "059669", "DC2626", "7C3AED"],
		links: ["0284C7", "6D28D9"],
		fonts: { heading: "Montserrat", body: "Open Sans" },
		effects: "Subtle Shadow",
	},
	{
		name: "Harbor",
		dark: ["0B1F33", "12395B"],
		light: ["FFFFFF", "E6EEF5"],
		accents: ["1D4E89", "00A6A6", "F2A541", "E4572E", "76B041", "5C4D7D"],
		links: ["1D4E89", "5C4D7D"],
		fonts: { heading: "Source Serif 4", body: "Source Sans 3" },
		effects: "Flat",
	},
	{
		name: "Meadow",
		dark: ["1B2E1F", "2F4F2F"],
		light: ["FFFFFF", "EEF5E9"],
		accents: ["4D7C0F", "65A30D", "CA8A04", "B45309", "15803D", "0369A1"],
		links: ["0369A1", "6B21A8"],
		fonts: { heading: "Noto Serif", body: "Noto Sans" },
		effects: "Subtle Shadow",
	},
	{
		name: "Ember",
		dark: ["1C1917", "7C2D12"],
		light: ["FFFBF5", "FDE7D6"],
		accents: ["EA580C", "DC2626", "F59E0B", "B91C1C", "A16207", "78350F"],
		links: ["C2410C", "9A3412"],
		fonts: { heading: "Playfair Display", body: "Source Sans 3" },
		effects: "Raised",
	},
	{
		name: "Paper",
		dark: ["000000", "3F4A5A"],
		light: ["FFFFFF", "ECEAE6"],
		accents: ["3B6FB6", "E07B39", "9E9E9E", "F2B705", "4E9AD1", "6AA84F"],
		links: ["1155CC", "7B4F9E"],
		fonts: { heading: "Caladea", body: "Carlito" },
		effects: "Flat",
	},
	{
		name: "Night",
		dark: ["0B1120", "1E293B"],
		light: ["F8FAFC", "CBD5E1"],
		accents: ["38BDF8", "F472B6", "A3E635", "FACC15", "FB923C", "C084FC"],
		links: ["38BDF8", "C084FC"],
		fonts: { heading: "Roboto", body: "Roboto" },
		effects: "Glow",
		isDark: true,
	},
	{
		name: "Studio",
		dark: ["18181B", "3F3F46"],
		light: ["FFFFFF", "F4F4F5"],
		accents: ["E11D48", "52525B", "F97316", "0EA5E9", "84CC16", "A855F7"],
		links: ["E11D48", "9F1239"],
		fonts: { heading: "Playfair Display", body: "Lato" },
		effects: "Bold Lines",
	},
	{
		name: "Mosaic",
		dark: ["1F2937", "374151"],
		light: ["FFFFFF", "FEF3C7"],
		accents: ["DB2777", "F59E0B", "10B981", "3B82F6", "8B5CF6", "EF4444"],
		links: ["3B82F6", "8B5CF6"],
		fonts: { heading: "Montserrat", body: "Roboto" },
		effects: "Reflection",
	},
	{
		name: "Atlas",
		dark: ["1A1A1A", "2C3E50"],
		light: ["FFFFFF", "ECF0F1"],
		accents: ["2C7BB6", "D7191C", "FDAE61", "1A9641", "ABD9E9", "A6611A"],
		links: ["2C7BB6", "8E44AD"],
		fonts: { heading: "Liberation Serif", body: "Liberation Sans" },
		effects: "Subtle Shadow",
	},
	{
		name: "Bloom",
		dark: ["3B0A2A", "6B2150"],
		light: ["FFFFFF", "FCE7F3"],
		accents: ["C026D3", "F472B6", "8B5CF6", "F59E0B", "10B981", "0EA5E9"],
		links: ["A21CAF", "6B21A8"],
		fonts: { heading: "Merriweather", body: "Open Sans" },
		effects: "Glow",
	},
	{
		name: "Prism",
		dark: ["111111", "312E81"],
		light: ["FFFFFF", "EEF2FF"],
		accents: ["4F46E5", "06B6D4", "22C55E", "EAB308", "F97316", "EC4899"],
		links: ["4F46E5", "7E22CE"],
		fonts: { heading: "Open Sans", body: "Open Sans" },
		effects: "Raised",
	},
];
