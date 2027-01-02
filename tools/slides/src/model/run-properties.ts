import { withEffect } from "./effect-list.ts";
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

/** The names of the elements of a:rPr that format the text and say the same, of which it has one at most. */
const FORMATTING_PARTS = [
	["a:ln"],
	FILL_ELEMENTS,
	["a:effectLst", "a:effectDag"],
	["a:highlight"],
	["a:uLnTx", "a:uLn"],
	["a:uFillTx", "a:uFill"],
	["a:latin"],
	["a:ea"],
	["a:cs"],
	["a:sym"],
];

/** The formatting of text that nothing gives any. */
const PLAIN = element(
	"a:rPr",
	{
		sz: 1800,
		b: 0,
		i: 0,
		u: "none",
		strike: "noStrike",
		kern: 0,
		cap: "none",
		spc: 0,
		normalizeH: 0,
		baseline: 0,
	},
	[
		element("a:solidFill", {}, [element("a:schemeClr", { val: "tx1" })]),
		element("a:effectLst"),
		element("a:uFillTx"),
		element("a:latin", { typeface: "+mn-lt" }),
	],
);

/** The shadow that Text Shadow gives: black at 57 % transparency, 3 pt away at 45 degrees with a 3 pt blur. */
const TEXT_SHADOW = element(
	"a:outerShdw",
	{ blurRad: emuOf(3), dist: emuOf(3), dir: 45 * 60_000, algn: "tl" },
	[element("a:srgbClr", { val: "000000" }, [element("a:alpha", { val: "43137" })])],
);

/** The attributes of run properties that format the text, or those that do not. */
function attributesOf(
	{ attributes }: XmlElement,
	are: "formatting" | "others",
): Record<string, string> {
	const kept = Object.entries(attributes).filter(
		([name]) => FORMATTING_ATTRIBUTES.has(name) === (are === "formatting"),
	);
	return Object.fromEntries(kept);
}

/** Run properties without the formatting they give, so the text follows its placeholder, shape and theme. Its language and links stay. */
export function withoutFormatting(properties: XmlElement): XmlElement {
	const children = childElements(properties).filter(({ name }) => NO_FORMATTING.has(name));
	return element(properties.name, attributesOf(properties, "others"), children);
}

/** Only the formatting that run properties give, as an element named `name`, such as an a:defRPr. */
export function formattingAs(name: string, properties: XmlElement | undefined): XmlElement {
	if (properties === undefined) return element(name);
	const children = childElements(properties).filter((each) => !NO_FORMATTING.has(each.name));
	return element(name, attributesOf(properties, "formatting"), children);
}

/** Run properties that give all of a text's formatting, wherever the text is: what the first of `given` that says it does, the closest first. */
export function completeFormatting(given: readonly XmlElement[]): XmlElement {
	const sources = [...given, PLAIN];
	const attributes = sources.toReversed().map((source) => attributesOf(source, "formatting"));
	const children = FORMATTING_PARTS.flatMap((names) => {
		const found = sources.flatMap(childElements).find(({ name }) => names.includes(name));
		return found === undefined ? [] : [found];
	});
	return element("a:rPr", Object.assign({}, ...attributes), children);
}

/** Run properties with the formatting of others, `formatting`, in place of their own. Their language and links stay. */
export function withFormatting(properties: XmlElement, formatting: XmlElement): XmlElement {
	const { name, attributes, children } = withoutFormatting(properties);
	const plain = element(name, { ...attributes, ...formatting.attributes }, children);
	return withElements(plain, { order: ORDER, replaced: [], added: childElements(formatting) });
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
	const effects = withEffect(
		findChild(properties, "a:effectLst"),
		["a:outerShdw"],
		hasShadow ? TEXT_SHADOW : null,
	);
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
