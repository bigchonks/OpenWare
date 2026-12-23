import { childElements, withChildren, type XmlElement } from "./xml.ts";

/** The formatting properties in force, by their elements' names, such as w:jc or w:sz. */
export type Properties = ReadonlyMap<string, XmlElement>;

const NONE: Properties = new Map();

/** The order the schema gives the children of w:pPr. */
const PARAGRAPH_ORDER =
	"pStyle keepNext keepLines pageBreakBefore framePr widowControl numPr suppressLineNumbers pBdr shd tabs suppressAutoHyphens kinsoku wordWrap overflowPunct topLinePunct autoSpaceDE autoSpaceDN bidi adjustRightInd snapToGrid spacing ind contextualSpacing mirrorIndents suppressOverlap jc textDirection textAlignment textboxTightWrap outlineLvl divId cnfStyle rPr sectPr pPrChange".split(
		" ",
	);

/** The order the schema gives the children of w:rPr. */
const TEXT_ORDER =
	"ins del moveFrom moveTo rStyle rFonts b bCs i iCs caps smallCaps strike dstrike outline shadow emboss imprint noProof snapToGrid vanish webHidden color spacing w kern position sz szCs highlight u effect bdr shd fitText vertAlign rtl cs em lang eastAsianLayout specVanish oMath".split(
		" ",
	);

/** The properties whose attributes a later layer changes one by one. */
const MERGED = new Set(["w:rFonts", "w:ind", "w:spacing", "w:lang"]);

/** The attributes that set the same thing, so that a later layer's takes the place of an earlier one's. */
const REPLACED: Readonly<Record<string, readonly string[]>> = {
	"w:ascii": ["w:asciiTheme"],
	"w:asciiTheme": ["w:ascii"],
	"w:hAnsi": ["w:hAnsiTheme"],
	"w:hAnsiTheme": ["w:hAnsi"],
	"w:hanging": ["w:firstLine"],
	"w:firstLine": ["w:hanging"],
	"w:left": ["w:start"],
	"w:start": ["w:left"],
	"w:right": ["w:end"],
	"w:end": ["w:right"],
};

/** The properties that a paragraph's and a character style's together turn off again. */
const TOGGLES = ["w:b", "w:i", "w:caps", "w:smallCaps", "w:strike", "w:dstrike", "w:vanish"];

/** The properties an element such as a w:pPr or w:rPr holds. */
export function propertiesOf(holder: XmlElement | undefined): Properties {
	if (holder === undefined) return NONE;
	return new Map(childElements(holder).map((each) => [each.name, each]));
}

/** Whether a property that is on or off is on. */
export function isOn(property: XmlElement | undefined): boolean {
	if (property === undefined) return false;
	return !["0", "false", "off", "none"].includes(property.attributes["w:val"] ?? "1");
}

function merge(before: XmlElement | undefined, after: XmlElement): XmlElement {
	if (before === undefined || !MERGED.has(after.name)) return after;
	const replaced = new Set(Object.keys(after.attributes).flatMap((name) => REPLACED[name] ?? []));
	const kept = Object.entries(before.attributes).filter(([name]) => !replaced.has(name));
	return { ...after, attributes: { ...Object.fromEntries(kept), ...after.attributes } };
}

/** Layers of properties put together, the last one strongest. */
export function layered(...layers: readonly Properties[]): Properties {
	const together = new Map<string, XmlElement>();
	for (const layer of layers) {
		for (const [name, property] of layer) together.set(name, merge(together.get(name), property));
	}
	return together;
}

/** A paragraph's character properties with those of a character style on them: what both turn on is off. */
export function toggled(paragraph: Properties, character: Properties): Properties {
	const both = TOGGLES.filter((name) => isOn(paragraph.get(name)) && isOn(character.get(name)));
	const off = both.map((name) => {
		const property: XmlElement = { name, attributes: { "w:val": "0" }, children: [] };
		return [name, property] as const;
	});
	return new Map([...layered(paragraph, character), ...off]);
}

/** A w:pPr or w:rPr with `property` in place of the one of its name, where the schema has it. */
export function withProperty(holder: XmlElement, property: XmlElement): XmlElement {
	const order = holder.name === "w:rPr" ? TEXT_ORDER : PARAGRAPH_ORDER;
	/** What the order does not name, such as w14:glow and w:rPrChange, comes last. */
	const place = (each: XmlElement) => {
		const at = order.indexOf(each.name.replace("w:", ""));
		return at < 0 ? order.length : at;
	};
	const others = childElements(holder).filter((each) => each.name !== property.name);
	const after = others.findIndex((each) => place(each) > place(property));
	const at = after < 0 ? others.length : after;
	return withChildren(holder, [...others.slice(0, at), property, ...others.slice(at)]);
}

/** A w:pPr or w:rPr without the properties named. */
export function withoutProperties(holder: XmlElement, ...names: readonly string[]): XmlElement {
	return withChildren(
		holder,
		childElements(holder).filter((each) => !names.includes(each.name)),
	);
}
