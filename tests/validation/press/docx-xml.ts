import { darker, lighter } from "../../harness/office/colour.ts";
import { NS, tag } from "../../harness/office/package.ts";
import type { Theme, ThemeColours } from "../../harness/office/theme.ts";

// WordprocessingML written piece by piece: namespaces, elements and colours for the files the tests make.

export const W = {
	w: "http://schemas.openxmlformats.org/wordprocessingml/2006/main",
	w14: "http://schemas.microsoft.com/office/word/2010/wordml",
	w15: "http://schemas.microsoft.com/office/word/2012/wordml",
	wp: "http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing",
	wp14: "http://schemas.microsoft.com/office/word/2010/wordprocessingDrawing",
	wps: "http://schemas.microsoft.com/office/word/2010/wordprocessingShape",
	mc: "http://schemas.openxmlformats.org/markup-compatibility/2006",
	m: "http://schemas.openxmlformats.org/officeDocument/2006/math",
	v: "urn:schemas-microsoft-com:vml",
	o: "urn:schemas-microsoft-com:office:office",
} as const;

/** An element with w: attributes, those undefined left out: w("sz", {val: 24}) is <w:sz w:val="24"/>. */
export function w(
	name: string,
	attributes: Readonly<Record<string, string | number | undefined>> = {},
	...content: string[]
): string {
	const prefixed = Object.entries(attributes).map(([key, value]) => [
		key.includes(":") ? key : `w:${key}`,
		value,
	]);
	return tag(`w:${name}`, Object.fromEntries(prefixed), ...content);
}

/** Points as twentieths of a point. */
export const twips = (points: number): number => Math.round(points * 20);

const THEME_KEYS: Record<string, keyof ThemeColours> = { text1: "dark1", text2: "dark2" };

/** A w:color: a theme colour by its w:themeColor name, made lighter or darker as `part` of it stays (BF, A6), or #RRGGBB. */
export function colourXml(
	theme: Theme,
	colour: string,
	change: { tint?: string; shade?: string } = {},
) {
	if (colour.startsWith("#")) return w("color", { val: colour.slice(1).toUpperCase() });
	const base = theme.colours[THEME_KEYS[colour] ?? (colour as keyof ThemeColours)];
	if (base === undefined) throw new Error(`There is no theme colour named ${colour}`);
	const part = (hex: string) => Number.parseInt(hex, 16) / 255;
	const tinted = change.tint === undefined ? base : lighter(base, part(change.tint));
	const drawn = change.shade === undefined ? tinted : darker(tinted, part(change.shade));
	return w("color", {
		val: drawn.slice(1),
		themeColor: colour,
		themeTint: change.tint,
		themeShade: change.shade,
	});
}

/** The namespaces of a WordprocessingML part's root element. */
export const ROOT = {
	...{
		"xmlns:w": W.w,
		"xmlns:r": NS.r,
		"xmlns:wp": W.wp,
		"xmlns:wp14": W.wp14,
		"xmlns:wps": W.wps,
	},
	...{ "xmlns:w14": W.w14, "xmlns:w15": W.w15, "xmlns:mc": W.mc, "xmlns:m": W.m },
	...{ "xmlns:v": W.v, "xmlns:o": W.o, "mc:Ignorable": "w14 w15 wp14" },
};

/** The date of every comment and tracked change the tests make. */
export const DATE = "2026-01-01T09:00:00Z";

/** `elements` in the schema's order; those it does not name, such as w14 ones, go last. */
export function ordered(elements: readonly string[], order: readonly string[]): string {
	const place = (element: string) => {
		const found = order.indexOf(element.match(/^<w:(\w+)/)?.[1] ?? "");
		return found < 0 ? order.length : found;
	};
	return elements
		.filter((element) => element !== "")
		.map((element, index) => ({ element, index, at: place(element) }))
		.sort((one, other) => one.at - other.at || one.index - other.index)
		.map(({ element }) => element)
		.join("");
}
