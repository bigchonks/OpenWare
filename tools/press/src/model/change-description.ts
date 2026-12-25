import { t } from "../text.ts";
import { isOn, type Properties, propertiesOf } from "./properties.ts";
import { childElements, findChild, numberAttribute, type XmlElement } from "./xml.ts";

// What the state tells of tracked formatting: the values that are new, as the dialogs name them.

/** The names of the properties that are on or off. */
function switchNames(): Readonly<Record<string, string>> {
	return {
		"w:b": t("font.bold"),
		"w:i": t("font.italic"),
		"w:strike": t("font.strikethrough"),
	};
}

function alignmentName(value: string | undefined): string {
	switch (value) {
		case "center":
			return t("changes.centred");
		case "right":
		case "end":
			return t("changes.right");
		case "both":
			return t("changes.justified");
		case "distribute":
			return t("changes.distributed");
		default:
			return t("changes.left");
	}
}

function raisedName(value: string | undefined): string | undefined {
	if (value === "superscript") return t("font.superscript");
	return value === "subscript" ? t("font.subscript") : undefined;
}

/** What one new character property is called, or undefined for one that is not told of. */
function fontValue(property: XmlElement): string | undefined {
	const { name, attributes } = property;
	const value = attributes["w:val"];
	const label = switchNames()[name];
	if (label !== undefined) return isOn(property) ? label : t("changes.not", { value: label });
	switch (name) {
		case "w:u":
			return isOn(property)
				? t("font.underline")
				: t("changes.not", { value: t("font.underline") });
		case "w:vertAlign":
			return raisedName(value);
		case "w:rFonts":
			return attributes["w:ascii"];
		case "w:sz":
			return t("changes.points", { size: numberAttribute(property, "w:val", 0) / 2 });
		case "w:color":
			return t("font.colour");
		default:
			return undefined;
	}
}

/** The properties that a change of `name`, such as w:rPrChange, says were there before it. */
function propertiesBefore(record: XmlElement, name: string): Properties {
	return propertiesOf(findChild(record, name));
}

/** The properties of a holder that are not the same as before a change. */
function newProperties(holder: XmlElement, before: Properties): XmlElement[] {
	const written = (each: XmlElement | undefined) => JSON.stringify(each?.attributes);
	return childElements(holder).filter((each) => written(each) !== written(before.get(each.name)));
}

/** The names of the switches that a change took away from a holder. */
function switchedOff(holder: XmlElement, before: Properties): string[] {
	const after = propertiesOf(holder);
	return Object.entries(switchNames()).flatMap(([name, value]) =>
		isOn(before.get(name)) && !after.has(name) ? [t("changes.not", { value })] : [],
	);
}

/** The new formatting of text whose w:rPr holds the w:rPrChange `record`, such as Font: Bold, Italic. */
export function describeFont(properties: XmlElement, record: XmlElement): string {
	const before = propertiesBefore(record, "w:rPr");
	const values = newProperties(properties, before).flatMap((each) => fontValue(each) ?? []);
	const all = [...values, ...switchedOff(properties, before)];
	return all.length === 0 ? t("font.font") : t("changes.font", { values: all.join(", ") });
}

/** The new formatting of a paragraph whose w:pPr holds the w:pPrChange `record`, such as Centred. */
export function describeParagraph(properties: XmlElement, record: XmlElement): string {
	const alignment = findChild(properties, "w:jc")?.attributes["w:val"];
	const before = findChild(record, "w:pPr/w:jc")?.attributes["w:val"];
	return alignment === before ? t("changes.paragraph") : alignmentName(alignment);
}
