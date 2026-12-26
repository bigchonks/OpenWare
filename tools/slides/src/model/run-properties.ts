import { FILL_ELEMENTS } from "./fill.ts";
import { emuOf } from "./units.ts";
import { childElements, element, findChild, withElements, type XmlElement } from "./xml.ts";

/** What a:rPr may hold, in the order Office Open XML wants it. */
const ORDER = [
	"a:ln",
	...FILL_ELEMENTS,
	"a:effectLst",
	"a:effectDag",
	"a:highlight",
	"a:uLnTx",
	"a:uLn",
	"a:uFillTx",
	"a:uFill",
	"a:latin",
	"a:ea",
	"a:cs",
	"a:sym",
	"a:hlinkClick",
	"a:hlinkMouseOver",
	"a:rtl",
	"a:extLst",
];

/** What a:rPr holds besides formatting: links, the direction of the text and what others add. */
const NO_FORMATTING: ReadonlySet<string> = new Set([
	"a:hlinkClick",
	"a:hlinkMouseOver",
	"a:rtl",
	"a:extLst",
]);

/** The attributes of a:rPr that format the text. */
const FORMATTING_ATTRIBUTES: ReadonlySet<string> = new Set([
	"sz",
	"b",
	"i",
	"u",
	"strike",
	"kern",
	"cap",
	"spc",
	"normalizeH",
	"baseline",
]);

/** The effects of a:effectLst, in the order Office Open XML wants them. */
const EFFECTS = [
	"a:blur",
	"a:fillOverlay",
	"a:glow",
	"a:innerShdw",
	"a:outerShdw",
	"a:prstShdw",
	"a:reflection",
	"a:softEdge",
];

/** The shadow that Text Shadow gives: black at 57 % transparency, 3 pt away at 45 degrees with a 3 pt blur. */
const TEXT_SHADOW = element(
	"a:outerShdw",
	{ blurRad: emuOf(3), dist: emuOf(3), dir: 45 * 60_000, algn: "tl" },
	[element("a:srgbClr", { val: "000000" }, [element("a:alpha", { val: "43137" })])],
);

/** Run properties without the formatting they give, so the text follows its placeholder, shape and theme. Its language and links stay. */
export function withoutFormatting(properties: XmlElement): XmlElement {
	const attributes = Object.entries(properties.attributes).filter(
		([name]) => !FORMATTING_ATTRIBUTES.has(name),
	);
	const children = childElements(properties).filter(({ name }) => NO_FORMATTING.has(name));
	return element(properties.name, Object.fromEntries(attributes), children);
}

/** Run properties for text filled with a colour element, such as a:srgbClr, or that has no fill of its own. */
export function withTextColour(properties: XmlElement, colour: XmlElement | null): XmlElement {
	const added = colour === null ? [] : [element("a:solidFill", {}, [colour])];
	return withElements(properties, { order: ORDER, replaced: FILL_ELEMENTS, added });
}

/** Run properties for text whose underline has a colour element's colour, such as a:srgbClr's, or the text's own. */
export function withUnderlineColour(properties: XmlElement, colour: XmlElement | null): XmlElement {
	const fill =
		colour === null
			? element("a:uFillTx")
			: element("a:uFill", {}, [element("a:solidFill", {}, [colour])]);
	const replaced = ["a:uFillTx", "a:uFill"];
	return withElements(properties, { order: ORDER, replaced, added: [fill] });
}

/** Run properties for text highlighted with a colour element, such as a:srgbClr, or that has no highlight of its own. */
export function withHighlight(properties: XmlElement, colour: XmlElement | null): XmlElement {
	const added = colour === null ? [] : [element("a:highlight", {}, [colour])];
	return withElements(properties, { order: ORDER, replaced: ["a:highlight"], added });
}

/** Run properties for text with a link, as its a:hlinkClick, or without one. */
export function withLink(properties: XmlElement, link: XmlElement | null): XmlElement {
	const added = link === null ? [] : [link];
	return withElements(properties, { order: ORDER, replaced: ["a:hlinkClick"], added });
}

/** Run properties for text with the shadow of Text Shadow, or without any. Its other effects stay. */
export function withTextShadow(properties: XmlElement, hasShadow: boolean): XmlElement {
	// An empty list also takes away the shadow that a placeholder's style gives.
	const effects = withElements(findChild(properties, "a:effectLst") ?? element("a:effectLst"), {
		order: EFFECTS,
		replaced: ["a:outerShdw"],
		added: hasShadow ? [TEXT_SHADOW] : [],
	});
	const replaced = ["a:effectLst", "a:effectDag"];
	return withElements(properties, { order: ORDER, replaced, added: [effects] });
}

/** Run properties for text in a font, or in the theme's font for headings or body text. */
export function withFont(
	properties: XmlElement,
	font: { readonly name: string } | { readonly theme: "mj" | "mn" },
): XmlElement {
	if ("name" in font) {
		const replaced = ["a:latin", "a:cs"];
		const added = replaced.map((script) => element(script, { typeface: font.name }));
		return withElements(properties, { order: ORDER, replaced, added });
	}
	const scripts = { "a:latin": "lt", "a:ea": "ea", "a:cs": "cs" };
	const added = Object.entries(scripts).map(([script, suffix]) =>
		element(script, { typeface: `+${font.theme}-${suffix}` }),
	);
	return withElements(properties, { order: ORDER, replaced: Object.keys(scripts), added });
}
