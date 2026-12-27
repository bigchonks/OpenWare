import type { SlidesThemeColours } from "@openware/tool-sdk/headless";
import { BUILT_IN_THEMES, type BuiltInTheme } from "./built-in-themes.ts";
import { type EffectScheme, withEffects } from "./effect-formats.ts";
import { SCHEME_COLOURS } from "./theme.ts";
import { withAccentsInPlace } from "./theme-variant.ts";
import { element, findChild, withElements, type XmlElement } from "./xml.ts";

/** The colours that a theme can have, under their name. Each is #RRGGBB. */
export type ColourScheme = {
	readonly name: string;
	readonly colours: Readonly<Record<keyof SlidesThemeColours, string>>;
};

/** The heading and body fonts that a theme can have, under their name. */
export type FontScheme = {
	readonly name: string;
	readonly heading: string;
	readonly body: string;
};

/** The twelve colours of a theme by name, in the order that a:clrScheme holds them. */
export const COLOUR_NAMES: readonly (keyof SlidesThemeColours)[] = Object.values(SCHEME_COLOURS);

/** The order of the schemes in a:themeElements. */
const SCHEME_ORDER = ["a:clrScheme", "a:fontScheme", "a:fmtScheme"];

/** The order of a theme's children, which starts with its schemes. */
const THEME_ORDER = ["a:themeElements"];

// The schemes of the tool's own

type Palette = Pick<BuiltInTheme, "dark" | "light" | "accents" | "links">;

/** The colours of a built-in theme by their names. */
export function coloursOf({ dark, light, accents, links }: Palette): SlidesThemeColours {
	return {
		dark1: `#${dark[0]}`,
		light1: `#${light[0]}`,
		dark2: `#${dark[1]}`,
		light2: `#${light[1]}`,
		accent1: `#${accents[0]}`,
		accent2: `#${accents[1]}`,
		accent3: `#${accents[2]}`,
		accent4: `#${accents[3]}`,
		accent5: `#${accents[4]}`,
		accent6: `#${accents[5]}`,
		hyperlink: `#${links[0]}`,
		followedHyperlink: `#${links[1]}`,
	};
}

const GREYSCALE: Palette = {
	dark: ["000000", "212121"],
	light: ["FFFFFF", "F5F5F5"],
	accents: ["E0E0E0", "BDBDBD", "9E9E9E", "757575", "616161", "424242"],
	links: ["616161", "9E9E9E"],
};

function colourSchemeOf(theme: BuiltInTheme): ColourScheme & Pick<BuiltInTheme, "name"> {
	return { name: theme.name, colours: coloursOf(theme) };
}

function fontSchemeOf({ name, fonts }: BuiltInTheme): FontScheme & Pick<BuiltInTheme, "name"> {
	return { name, heading: fonts.heading, body: fonts.body };
}

/** The colour schemes that Design > Colours always lists, in its order: those of the built-in themes, then Greyscale. */
export const COLOUR_SCHEMES = [
	...BUILT_IN_THEMES.map(colourSchemeOf),
	{ name: "Greyscale" as const, colours: coloursOf(GREYSCALE) },
];

/** The font schemes that Design > Fonts always lists: those of the built-in themes, in their order. */
export const FONT_SCHEMES = BUILT_IN_THEMES.map(fontSchemeOf);

// Their elements

function colourElement({ name, colours }: ColourScheme): XmlElement {
	const children = Object.entries(SCHEME_COLOURS).map(([scheme, key]) =>
		element(`a:${scheme}`, {}, [element("a:srgbClr", { val: colours[key].slice(1) })]),
	);
	return element("a:clrScheme", { name }, children);
}

function fontElement({ name, heading, body }: FontScheme): XmlElement {
	const fonts = (kind: string, typeface: string) =>
		element(kind, {}, [
			element("a:latin", { typeface }),
			element("a:ea", { typeface: "" }),
			element("a:cs", { typeface: "" }),
		]);
	return element("a:fontScheme", { name }, [
		fonts("a:majorFont", heading),
		fonts("a:minorFont", body),
	]);
}

/** The a:clrScheme and a:fontScheme of a built-in theme. */
export function schemeElements(theme: BuiltInTheme): [XmlElement, XmlElement] {
	return [colourElement(colourSchemeOf(theme)), fontElement(fontSchemeOf(theme))];
}

// Changing a theme

/** A theme part with `scheme` in place of its scheme of the same kind. */
function withScheme(root: XmlElement, scheme: XmlElement): XmlElement {
	const elements = findChild(root, "a:themeElements") ?? element("a:themeElements");
	const changed = withElements(elements, {
		order: SCHEME_ORDER,
		replaced: [scheme.name],
		added: [scheme],
	});
	return withElements(root, {
		order: THEME_ORDER,
		replaced: [changed.name],
		added: [changed],
	});
}

/** A theme part with the colours of a scheme, each in its own place whichever variant the theme was. */
export function withColourScheme(root: XmlElement, scheme: ColourScheme): XmlElement {
	return withScheme(withAccentsInPlace(root), colourElement(scheme));
}

/** A theme part with the heading and body fonts of a scheme. */
export function withFontScheme(root: XmlElement, scheme: FontScheme): XmlElement {
	return withScheme(root, fontElement(scheme));
}

/** A theme part with the lines and effects of a scheme. */
export function withEffectScheme(root: XmlElement, scheme: EffectScheme): XmlElement {
	return withScheme(root, withEffects(findChild(root, "a:themeElements/a:fmtScheme"), scheme));
}
