import type { PressThemeColours } from "@openware/tool-sdk/headless";
import type { FontFamily } from "@openware/typesetting";
import { type EffectScheme, effectFormats } from "./effect-formats.ts";
import { SCHEME_COLOURS, type Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

const DRAWING_NAMESPACE = "http://schemas.openxmlformats.org/drawingml/2006/main";

/** A theme of the tool's own. */
interface BuiltInTheme {
	/** Dark 1, Light 1, Dark 2, Light 2, Accent 1 to 6, Hyperlink and Followed Hyperlink, as RRGGBB. */
	readonly colours: string;
	readonly heading: FontFamily;
	readonly body: FontFamily;
	readonly effects: EffectScheme;
}

/** The built-in themes by their names, in the order that Design > Themes lists them. */
const THEMES = {
	Openware: {
		colours: "111827 FFFFFF 1E293B F1F5F9 2563EB EA580C 16A34A CA8A04 9333EA 0891B2 2563EB 7C3AED",
		heading: "Inter",
		body: "Inter",
		effects: "Flat",
	},
	Slate: {
		colours: "0F172A F8FAFC 334155 CBD5E1 475569 0284C7 D97706 059669 DC2626 7C3AED 0284C7 6D28D9",
		heading: "Montserrat",
		body: "Open Sans",
		effects: "Subtle Shadow",
	},
	Harbor: {
		colours: "0B1F33 FFFFFF 12395B E6EEF5 1D4E89 00A6A6 F2A541 E4572E 76B041 5C4D7D 1D4E89 5C4D7D",
		heading: "Source Serif 4",
		body: "Source Sans 3",
		effects: "Flat",
	},
	Meadow: {
		colours: "1B2E1F FFFFFF 2F4F2F EEF5E9 4D7C0F 65A30D CA8A04 B45309 15803D 0369A1 0369A1 6B21A8",
		heading: "Noto Serif",
		body: "Noto Sans",
		effects: "Subtle Shadow",
	},
	Ember: {
		colours: "1C1917 FFFBF5 7C2D12 FDE7D6 EA580C DC2626 F59E0B B91C1C A16207 78350F C2410C 9A3412",
		heading: "Playfair Display",
		body: "Source Sans 3",
		effects: "Raised",
	},
	Paper: {
		colours: "000000 FFFFFF 3F4A5A ECEAE6 3B6FB6 E07B39 9E9E9E F2B705 4E9AD1 6AA84F 1155CC 7B4F9E",
		heading: "Caladea",
		body: "Carlito",
		effects: "Flat",
	},
	Night: {
		colours: "0B1120 F8FAFC 1E293B CBD5E1 38BDF8 F472B6 A3E635 FACC15 FB923C C084FC 38BDF8 C084FC",
		heading: "Roboto",
		body: "Roboto",
		effects: "Glow",
	},
	Studio: {
		colours: "18181B FFFFFF 3F3F46 F4F4F5 E11D48 52525B F97316 0EA5E9 84CC16 A855F7 E11D48 9F1239",
		heading: "Playfair Display",
		body: "Lato",
		effects: "Bold Lines",
	},
	Mosaic: {
		colours: "1F2937 FFFFFF 374151 FEF3C7 DB2777 F59E0B 10B981 3B82F6 8B5CF6 EF4444 3B82F6 8B5CF6",
		heading: "Montserrat",
		body: "Roboto",
		effects: "Reflection",
	},
	Atlas: {
		colours: "1A1A1A FFFFFF 2C3E50 ECF0F1 2C7BB6 D7191C FDAE61 1A9641 ABD9E9 A6611A 2C7BB6 8E44AD",
		heading: "Liberation Serif",
		body: "Liberation Sans",
		effects: "Subtle Shadow",
	},
	Bloom: {
		colours: "3B0A2A FFFFFF 6B2150 FCE7F3 C026D3 F472B6 8B5CF6 F59E0B 10B981 0EA5E9 A21CAF 6B21A8",
		heading: "Merriweather",
		body: "Open Sans",
		effects: "Glow",
	},
	Prism: {
		colours: "111111 FFFFFF 312E81 EEF2FF 4F46E5 06B6D4 22C55E EAB308 F97316 EC4899 4F46E5 7E22CE",
		heading: "Open Sans",
		body: "Open Sans",
		effects: "Raised",
	},
} as const satisfies Readonly<Record<string, BuiltInTheme>>;

export type ThemeName = keyof typeof THEMES;

export const THEME_NAMES = Object.keys(THEMES) as ThemeName[];

/** The colours of a scheme, given as RRGGBB in the order that a:clrScheme and the themes above hold them. */
export function schemeColours(values: string): PressThemeColours {
	const hexes = values.split(" ");
	const colours = Object.values(SCHEME_COLOURS).map((key, at) => [key, `#${hexes[at]}`] as const);
	return Object.fromEntries(colours) as Record<keyof PressThemeColours, string>;
}

export function isThemeName(name: string): name is ThemeName {
	return Object.hasOwn(THEMES, name);
}

function fontElement(name: string, typeface: string): XmlElement {
	return element(name, {}, [
		element("a:latin", { typeface }),
		element("a:ea", { typeface: "" }),
		element("a:cs", { typeface: "" }),
	]);
}

/** The a:clrScheme of a colour scheme. */
export function colourScheme(name: string, colours: PressThemeColours): XmlElement {
	const scheme = Object.entries(SCHEME_COLOURS).map(([colour, key]) =>
		element(`a:${colour}`, {}, [element("a:srgbClr", { val: colours[key].slice(1) })]),
	);
	return element("a:clrScheme", { name }, scheme);
}

/** The a:fontScheme of a font scheme. */
export function fontScheme(name: string, { heading, body }: Theme["fonts"]): XmlElement {
	const fonts = [fontElement("a:majorFont", heading), fontElement("a:minorFont", body)];
	return element("a:fontScheme", { name }, fonts);
}

/** The twelve colours of a built-in theme. */
export function themeColours(name: ThemeName): PressThemeColours {
	return schemeColours(THEMES[name].colours);
}

/** The heading and the body font of a built-in theme. */
export function themeFonts(name: ThemeName): Theme["fonts"] {
	const { heading, body } = THEMES[name];
	return { heading, body };
}

/** The root of a built-in theme's part. */
export function builtInTheme(name: ThemeName): XmlElement {
	return element("a:theme", { "xmlns:a": DRAWING_NAMESPACE, name }, [
		element("a:themeElements", {}, [
			colourScheme(name, themeColours(name)),
			fontScheme(name, themeFonts(name)),
			effectFormats(THEMES[name].effects),
		]),
		element("a:objectDefaults"),
		element("a:extraClrSchemeLst"),
	]);
}
