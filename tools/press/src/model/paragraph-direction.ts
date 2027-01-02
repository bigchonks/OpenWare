import type { PressParagraph } from "@openware/tool-sdk/headless";
import { isOn, type Properties, withoutProperties, withProperty } from "./properties.ts";
import { element, type XmlElement } from "./xml.ts";

type Alignment = PressParagraph["align"];
type Indent = PressParagraph["indent"];

/** The direction that a paragraph runs in. */
export type Direction = PressParagraph["direction"];

/** The direction that paragraph properties in force give. */
export function directionOf(properties: Properties): Direction {
	return isOn(properties.get("w:bidi")) ? "right-to-left" : "left-to-right";
}

// A file counts left as the side that a paragraph starts at, which is the right one in a
// right-to-left paragraph. Each of these turns what it counts so into what is drawn, and back.

/** An alignment as it is drawn, from the one that a file has, or the other way round. */
export function turnedAlignment(align: Alignment, direction: Direction): Alignment {
	if (direction === "left-to-right") return align;
	if (align === "left") return "right";
	return align === "right" ? "left" : align;
}

/** Indents as they are drawn, from those that a file has, or the other way round. */
export function turnedIndent(indent: Indent, direction: Direction): Indent {
	if (direction === "left-to-right") return indent;
	return { left: indent.right, right: indent.left, firstLine: indent.firstLine };
}

/** A paragraph's own properties with a direction, `inherited` being the one it has without its own. */
export function withDirection(
	own: XmlElement,
	direction: Direction,
	inherited: Direction,
): XmlElement {
	if (direction === inherited) return withoutProperties(own, "w:bidi");
	const isOff = direction === "left-to-right";
	return withProperty(own, element("w:bidi", isOff ? { "w:val": 0 } : {}));
}
