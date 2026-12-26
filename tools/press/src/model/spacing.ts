import { withProperty } from "./properties.ts";
import { twipsOf } from "./units.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

type SpacingAttributes = Readonly<Record<string, string | number>>;

/** The value that w:line has for a multiple of single spacing. */
export function writtenLines(lines: number): number {
	return Math.round(lines * 240);
}

/** A paragraph's own properties with some attributes of its w:spacing set and the others kept. */
export function withSpacing(own: XmlElement, set: SpacingAttributes): XmlElement {
	const { attributes = {} } = findChild(own, "w:spacing") ?? {};
	return withProperty(own, element("w:spacing", { ...attributes, ...set }));
}

/**
 * The attributes of w:spacing for the points of space on a side. Space counted in lines and automatic
 * space, which a style may set too, would be used in place of the points, so both are switched off.
 */
export function spaceBeside(side: "before" | "after", points: number): SpacingAttributes {
	return {
		[`w:${side}`]: twipsOf(points),
		[`w:${side}Lines`]: 0,
		[`w:${side}Autospacing`]: 0,
	};
}
