import type { PressParagraph } from "@openware/tool-sdk/headless";
import { withoutProperties, withProperty } from "./properties.ts";
import { nextStop, previousStop } from "./tab-stops.ts";
import { twipsOf } from "./units.ts";
import { element, findChild, type XmlElement } from "./xml.ts";

/** How far a paragraph's sides stand in, in points; its first line from the others, less than 0 when it hangs. */
export type Indent = PressParagraph["indent"];

/** The furthest an indent goes to either side, in points. */
export const MOST_INDENT = 1584;

/** The deepest level of a list, from 0. */
const DEEPEST_LEVEL = 8;

const SIDES = ["left", "right", "firstLine"] as const;

/** The attributes of w:ind that set each side. Those in characters would be used in place of the lengths. */
const SIDE_ATTRIBUTES: Readonly<Record<keyof Indent, readonly string[]>> = {
	left: ["w:left", "w:start", "w:leftChars", "w:startChars"],
	right: ["w:right", "w:end", "w:rightChars", "w:endChars"],
	firstLine: ["w:firstLine", "w:hanging", "w:firstLineChars", "w:hangingChars"],
};

/** The attributes of w:ind for the sides given. */
export function writtenSides({ left, right, firstLine }: Partial<Indent>): Record<string, number> {
	const written: Record<string, number> = {};
	if (left !== undefined) written["w:left"] = twipsOf(left);
	if (right !== undefined) written["w:right"] = twipsOf(right);
	if (firstLine === undefined) return written;
	if (firstLine < 0) written["w:hanging"] = twipsOf(-firstLine);
	else written["w:firstLine"] = twipsOf(firstLine);
	return written;
}

/** The attributes of a paragraph's own w:ind that set none of the sides named. */
function otherAttributes(own: XmlElement, sides: readonly (keyof Indent)[]) {
	const { attributes = {} } = findChild(own, "w:ind") ?? {};
	const replaced = sides.flatMap((side) => SIDE_ATTRIBUTES[side]);
	return Object.fromEntries(
		Object.entries(attributes).filter(([name]) => !replaced.includes(name)),
	);
}

/** A paragraph's own properties with an indent for the sides given, the others staying as they are. */
export function withIndent(own: XmlElement, indent: Partial<Indent>): XmlElement {
	const sides = SIDES.filter((side) => indent[side] !== undefined);
	const attributes = { ...otherAttributes(own, sides), ...writtenSides(indent) };
	return withProperty(own, element("w:ind", attributes));
}

/** A paragraph's own properties without its own left and first line indents, which its list then gives. */
export function withListIndent(own: XmlElement): XmlElement {
	const kept = otherAttributes(own, ["left", "firstLine"]);
	if (Object.keys(kept).length === 0) return withoutProperties(own, "w:ind");
	return withProperty(own, element("w:ind", kept));
}

/** The place of a paragraph in a list, as its own property. */
export function listProperty(list: string, level: number): XmlElement {
	return element("w:numPr", {}, [
		element("w:ilvl", { "w:val": level }),
		element("w:numId", { "w:val": list }),
	]);
}

/** A list item's own properties `step` levels further in, with that level's indents; the same ones past the last level. */
export function withLevelMoved(
	own: XmlElement,
	{ list, level }: { readonly list: string; readonly level: number },
	step: 1 | -1,
): XmlElement {
	const next = Math.min(DEEPEST_LEVEL, Math.max(0, level + step));
	if (next === level) return own;
	return withProperty(withListIndent(own), listProperty(list, next));
}

/** A left indent moved in to the next default tab stop, `every` points apart. */
export function movedIn(left: number, every: number): number {
	return Math.max(left, Math.min(MOST_INDENT, nextStop(left, every)));
}

/** A left indent moved out to the previous default tab stop. One in the margin stays. */
export function movedOut(left: number, every: number): number {
	return Math.min(left, Math.max(0, previousStop(left, every)));
}

/** A paragraph's own properties with the sides that differ between two indents set to the second's, or the same ones. */
export function withIndentMoved(own: XmlElement, before: Indent, after: Indent): XmlElement {
	const moved = SIDES.filter((side) => twipsOf(after[side]) !== twipsOf(before[side]));
	if (moved.length === 0) return own;
	return withIndent(own, Object.fromEntries(moved.map((side) => [side, after[side]])));
}
