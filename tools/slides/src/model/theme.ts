import type { SlidesThemeColours } from "@openware/tool-sdk/headless";
import { themeVariant, type Variant } from "./theme-variant.ts";
import { childElements, findChild, type XmlElement } from "./xml.ts";

/** A theme part: what the state tells of it, and the formats its style references name. */
export interface Theme {
	readonly name: string;
	readonly colours: SlidesThemeColours;
	readonly fonts: { readonly heading: string; readonly body: string };
	/** The names of its colour, font and effect schemes, as the Design menu checks them. */
	readonly schemes: {
		readonly colours: string;
		readonly fonts: string;
		readonly effects: string;
	};
	/** Which of its variants it is. */
	readonly variant: Variant;
	/** The theme's a:fmtScheme, which holds the fills, lines and backgrounds that shape styles name by number. */
	readonly formats: XmlElement | undefined;
}

/** The theme colours by the names a:clrScheme gives their elements. */
export const SCHEME_COLOURS = {
	dk1: "dark1",
	lt1: "light1",
	dk2: "dark2",
	lt2: "light2",
	accent1: "accent1",
	accent2: "accent2",
	accent3: "accent3",
	accent4: "accent4",
	accent5: "accent5",
	accent6: "accent6",
	hlink: "hyperlink",
	folHlink: "followedHyperlink",
} as const satisfies Readonly<Record<string, keyof SlidesThemeColours>>;

export type SchemeColour = keyof typeof SCHEME_COLOURS;

export function isSchemeColour(name: string): name is SchemeColour {
	return Object.hasOwn(SCHEME_COLOURS, name);
}

/** A scheme colour's value as #RRGGBB: its own, or the system colour's as it last was. */
function schemeValue(scheme: XmlElement | undefined, name: string): string {
	const [colour] = childElements(findChild(scheme, `a:${name}`));
	const hex = colour?.attributes.lastClr ?? colour?.attributes.val ?? "";
	return /^[0-9a-f]{6}$/i.test(hex) ? `#${hex.toUpperCase()}` : "#000000";
}

function readFont(root: XmlElement, kind: "major" | "minor"): string {
	const path = `a:themeElements/a:fontScheme/a:${kind}Font/a:latin`;
	return findChild(root, path)?.attributes.typeface ?? "";
}

/** A theme font's name behind +mj-lt or +mn-lt; any other typeface is the font's own name. */
export function fontName(typeface: string, theme: Theme): string {
	if (typeface.startsWith("+mj")) return theme.fonts.heading;
	return typeface.startsWith("+mn") ? theme.fonts.body : typeface;
}

function schemeName(root: XmlElement, scheme: string): string {
	return findChild(root, `a:themeElements/${scheme}`)?.attributes.name ?? "";
}

const themes = new WeakMap<XmlElement, Theme>();

/** Reads a theme part's root element. */
export function readTheme(root: XmlElement): Theme {
	const known = themes.get(root);
	if (known !== undefined) return known;
	const scheme = findChild(root, "a:themeElements/a:clrScheme");
	const colours = Object.entries(SCHEME_COLOURS).map(
		([name, key]) => [key, schemeValue(scheme, name)] as const,
	);
	const theme: Theme = {
		name: root.attributes.name ?? "",
		colours: Object.fromEntries(colours) as Record<keyof SlidesThemeColours, string>,
		fonts: { heading: readFont(root, "major"), body: readFont(root, "minor") },
		schemes: {
			colours: schemeName(root, "a:clrScheme"),
			fonts: schemeName(root, "a:fontScheme"),
			effects: schemeName(root, "a:fmtScheme"),
		},
		variant: themeVariant(root),
		formats: findChild(root, "a:themeElements/a:fmtScheme"),
	};
	themes.set(root, theme);
	return theme;
}
