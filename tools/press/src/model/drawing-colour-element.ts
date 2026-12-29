import { colourElement } from "./text-colour.ts";
import type { Theme } from "./theme.ts";
import { partKept } from "./written-colour.ts";
import { element, type XmlElement } from "./xml.ts";

/** The names that drawings have for the theme colours that text names otherwise. */
const SCHEME_NAMES: Readonly<Record<string, string>> = {
	text1: "tx1",
	background1: "bg1",
	text2: "tx2",
	background2: "bg2",
	hyperlink: "hlink",
	followedHyperlink: "folHlink",
};

/** The units of the whole of a colour's lightness. */
const WHOLE = 100_000;

function part(name: string, share: number): XmlElement {
	return element(name, { val: Math.round(share * 100) * (WHOLE / 100) });
}

/** What makes a theme colour lighter by a tint or darker by a shade. */
function variation({ attributes }: XmlElement): XmlElement[] {
	const tint = partKept(attributes["w:themeTint"]);
	const shade = partKept(attributes["w:themeShade"]);
	if (tint < 1) return [part("a:lumMod", tint), part("a:lumOff", 1 - tint)];
	return shade < 1 ? [part("a:lumMod", shade)] : [];
}

/** The colour of a drawing that a colour's name stands for, as the colour picker gives it, or #RRGGBB. Undefined for none. */
export function drawingColourElement(name: string, theme: Theme): XmlElement | undefined {
	const colour = colourElement(name, theme);
	const { "w:val": value = "auto", "w:themeColor": themed } = colour?.attributes ?? {};
	if (colour === undefined || value === "auto") return undefined;
	if (themed === undefined) return element("a:srgbClr", { val: value });
	return element("a:schemeClr", { val: SCHEME_NAMES[themed] ?? themed }, variation(colour));
}
