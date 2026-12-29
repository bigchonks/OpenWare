import { concreteProperty } from "./concrete-properties.ts";
import { isOn, type Properties } from "./properties.ts";
import { switchElement } from "./text-properties.ts";
import type { Theme } from "./theme.ts";
import { element, type XmlElement } from "./xml.ts";

/** Properties in force, with the theme that they take fonts and colours from. */
export interface ThemedProperties {
	readonly properties: Properties;
	readonly theme: Theme;
}

/** The properties that are on or off, off where nothing sets them. */
const SWITCHES = new Set([
	...["w:b", "w:i", "w:caps", "w:smallCaps", "w:strike", "w:dstrike", "w:vanish"],
	...["w:outline", "w:shadow", "w:emboss", "w:imprint"],
	...["w:keepNext", "w:keepLines", "w:pageBreakBefore", "w:contextualSpacing"],
	...["w:mirrorIndents", "w:suppressLineNumbers", "w:suppressAutoHyphens"],
]);

/** The properties that are no look of their own: names of styles and lists, languages, and those for complex scripts. */
const NO_LOOK = new Set([
	...["w:pStyle", "w:rStyle", "w:numPr", "w:outlineLvl", "w:tabs", "w:cnfStyle"],
	...["w:sectPr", "w:rPr", "w:lang", "w:noProof", "w:szCs", "w:bCs", "w:iCs"],
]);

const NO_BORDERS = ["w:top", "w:left", "w:bottom", "w:right"].map((side) =>
	element(side, { "w:val": "nil" }),
);

/** What text has of each property that nothing sets. */
const PLAIN_TEXT: readonly XmlElement[] = [
	element("w:color", { "w:val": "auto" }),
	element("w:spacing", { "w:val": 0 }),
	element("w:w", { "w:val": 100 }),
	element("w:kern", { "w:val": 0 }),
	element("w:position", { "w:val": 0 }),
	element("w:sz", { "w:val": 20 }),
	element("w:highlight", { "w:val": "none" }),
	element("w:u", { "w:val": "none", "w:color": "auto" }),
	element("w:shd", { "w:val": "clear", "w:color": "auto", "w:fill": "auto" }),
	element("w:vertAlign", { "w:val": "baseline" }),
];

/** What a paragraph has of each property that nothing sets. */
const PLAIN_PARAGRAPH: readonly XmlElement[] = [
	element("w:widowControl", { "w:val": 1 }),
	element("w:pBdr", {}, NO_BORDERS),
	element("w:shd", { "w:val": "clear", "w:color": "auto", "w:fill": "auto" }),
	element("w:spacing", {
		...{ "w:before": 0, "w:beforeAutospacing": 0, "w:after": 0, "w:afterAutospacing": 0 },
		...{ "w:line": 240, "w:lineRule": "auto" },
	}),
	element("w:ind", { "w:left": 0, "w:right": 0, "w:firstLine": 0 }),
	element("w:jc", { "w:val": "left" }),
];

/** What each property is where nothing sets it, for text and for paragraphs. */
export const PLAIN = {
	text: new Map(PLAIN_TEXT.map((each) => [each.name, each])),
	paragraph: new Map(PLAIN_PARAGRAPH.map((each) => [each.name, each])),
} as const;

/** An indent with its sides named left and right, and only one of the two for its first line. */
function plainIndent({ attributes }: XmlElement): XmlElement {
	const { "w:start": start, "w:end": end, "w:hanging": hanging } = attributes;
	const { "w:left": left = start, "w:right": right = end, "w:firstLine": first } = attributes;
	const line = hanging === undefined ? { "w:firstLine": first ?? 0 } : { "w:hanging": hanging };
	return element("w:ind", { "w:left": left ?? 0, "w:right": right ?? 0, ...line });
}

/** A property written in full, so that two that look the same are the same. Undefined where nothing sets it and it has no usual value. */
function inFull(
	name: string,
	{ properties, theme }: ThemedProperties,
	plain: Properties,
): XmlElement | undefined {
	const set = properties.get(name);
	if (SWITCHES.has(name)) return switchElement(name, isOn(set));
	const usual = plain.get(name);
	if (set === undefined) return usual;
	const property = concreteProperty(set, theme);
	if (name === "w:ind") return plainIndent(property);
	if (name === "w:widowControl") return element(name, { "w:val": Number(isOn(set)) });
	return { ...property, attributes: { ...usual?.attributes, ...property.attributes } };
}

function lookOf(property: XmlElement | undefined): string {
	const attributes = Object.entries(property?.attributes ?? {}).toSorted();
	return JSON.stringify([attributes, property?.children]);
}

/** The properties that make what has the look of `now` look as `wanted` does. */
export function differingProperties(
	wanted: ThemedProperties,
	now: ThemedProperties,
	plain: Properties,
): XmlElement[] {
	const names = new Set([...wanted.properties.keys(), ...now.properties.keys()]);
	return [...names].flatMap((name) => {
		if (NO_LOOK.has(name)) return [];
		const property = inFull(name, wanted, plain);
		const isSame = lookOf(property) === lookOf(inFull(name, now, plain));
		return property === undefined || isSame ? [] : [property];
	});
}
